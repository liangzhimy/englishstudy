import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getConfig, getImageCache, saveImageCache, listCachedImages, IMAGES_DIR } from './storage.mjs';
import { callLLM } from './ai-engine.mjs';

const IMAGE_TIMEOUT_MS = 60_000;
const inFlightRequests = new Map();

function createHttpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isTransientStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

export function computeImageKeyHash({ cacheKey, kind = 'word', target = '' }) {
  const normalized = String(cacheKey || `${kind}:${target}`).trim().toLowerCase();
  return crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 16);
}

async function callImageGen({ prompt, model, apiKey, baseUrl, size = '1024x1024', timeoutMs = IMAGE_TIMEOUT_MS, retries = 1 }) {
  const cfg = getConfig();
  const key = apiKey || cfg.imageApiKey;
  const base = (baseUrl || cfg.imageBaseUrl).replace(/\/+$/, '');
  const mdl = model || cfg.imageModel;
  if (!key) throw createHttpError('未配置生图模型 API Key', 503);

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Image generation timed out')), timeoutMs);

    try {
      const res = await fetch(`${base}/v1/images/generations`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`
        },
        body: JSON.stringify({
          model: mdl,
          prompt,
          size
        })
      });

      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        const err = new Error(`Image API HTTP ${res.status}: ${errTxt.slice(0, 220)}`);
        err.statusCode = res.status >= 400 && res.status < 500 ? res.status : 502;
        if (attempt < retries && isTransientStatus(res.status)) {
          lastError = err;
          await sleep(800 * (attempt + 1));
          continue;
        }
        throw err;
      }

      const data = await res.json().catch(() => null);
      const item = data?.data?.[0];
      if (!item) throw createHttpError('生图接口返回数据为空，请稍后重试', 502);

      if (item.b64_json) {
        const buffer = Buffer.from(item.b64_json, 'base64');
        if (!buffer.length) throw createHttpError('生图接口返回了无效的图片内容', 502);
        return { buffer, ext: 'png', model: mdl };
      }
      if (item.url) {
        const imgRes = await fetch(item.url, { signal: controller.signal });
        if (!imgRes.ok) throw createHttpError(`拉取生成图片失败（HTTP ${imgRes.status}）`, 502);
        const arr = await imgRes.arrayBuffer();
        const buffer = Buffer.from(arr);
        if (!buffer.length) throw createHttpError('拉取到的图片内容为空', 502);
        return { buffer, ext: 'png', model: mdl };
      }
      throw createHttpError('不支持的图片返回格式', 502);
    } catch (err) {
      lastError = err?.name === 'AbortError'
        ? createHttpError(`生图请求超时（>${Math.round(timeoutMs / 1000)}s）`, 504)
        : err;

      const isNonRetryable4xx =
        typeof err?.statusCode === 'number' &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        !isTransientStatus(err.statusCode);

      if (attempt < retries && !isNonRetryable4xx) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || createHttpError('生图请求失败，请稍后重试', 502);
}

const SUNLIGHT_GARDEN_STYLE =
  'warm Sunlight Garden editorial storybook illustration style, bright golden morning daylight, tactile gouache and crisp ink linework, warm ivory, coral terracotta, and botanical sage palette, clear unforgettable visual metaphor, clean airy composition, strictly zero text, no letters, no words, no numbers, no watermarks';

async function craftMnemonicPrompt({ target, meaning, formula, imageHint, kind, override }) {
  let finalPrompt = String(imageHint || '').trim();
  if (finalPrompt.length < 24) {
    try {
      const { content } = await callLLM({
        systemPrompt:
          'You design ultra-memorable visual mnemonic illustrations for English vocabulary learners. Given a word/root, its etymology formula, and meaning, output ONLY a single concise English image generation prompt (40-65 words). Art direction: warm Sunlight Garden editorial storybook illustration, bright warm morning daylight, crisp visual metaphor that makes the meaning instantly unforgettable, inviting botanical & sunlit pastel palette (ivory, coral, sage, warm amber). CRITICAL: explicitly forbid any text, letters, numbers, words, or watermarks in the image.',
        userPrompt: `Type: ${kind}\nTarget: ${target}\nEtymology: ${formula || 'N/A'}\nMeaning: ${meaning || ''}`,
        model: override?.model,
        apiKey: override?.apiKey,
        baseUrl: override?.baseUrl,
        maxTokens: 160,
        timeoutMs: 20_000,
        retries: 0
      });
      finalPrompt = content.trim().replace(/^["']|["']$/g, '');
    } catch {
      finalPrompt = `A sunlit editorial storybook illustration visualizing the concept of "${target}" (${meaning || ''}) through a crisp, clever visual metaphor, ${SUNLIGHT_GARDEN_STYLE}.`;
    }
  }

  if (!/sunlight garden|storybook/i.test(finalPrompt)) {
    finalPrompt += ', warm Sunlight Garden editorial storybook illustration, bright warm daylight, crisp visual metaphor';
  }
  if (!/no text|zero text/i.test(finalPrompt)) {
    finalPrompt += ', strictly zero text, no letters, no words, no watermarks in the image';
  }
  return finalPrompt;
}

/**
 * Generates (or returns cached) mnemonic PNG image with concurrency-safe
 * in-flight deduplication so simultaneous requests for the same word/root
 * share one upstream generation call.
 */
export async function generateMnemonicImage(params = {}) {
  const safeParams = params && typeof params === 'object' ? params : {};
  const {
    cacheKey,
    target,
    meaning = '',
    formula = '',
    imageHint = '',
    kind = 'word',
    triggerReason = 'manual',
    override = {}
  } = safeParams;
  const safeOverride = override && typeof override === 'object' ? override : {};

  if (!target || !String(target).trim()) {
    throw createHttpError('缺少生图目标词', 400);
  }

  const keyHash = computeImageKeyHash({ cacheKey, kind, target });
  const cache = getImageCache();
  const existing = cache[keyHash];

  if (existing && existing.filename) {
    const safeName = path.basename(existing.filename);
    if (fs.existsSync(path.join(IMAGES_DIR, safeName))) {
      return {
        url: `/images/${safeName}`,
        prompt: existing.prompt,
        cached: true,
        triggerReason: existing.triggerReason || triggerReason
      };
    }
  }

  // Concurrency-safe deduplication: await existing in-flight generation for the same keyHash
  if (inFlightRequests.has(keyHash)) {
    const sharedResult = await inFlightRequests.get(keyHash);
    return { ...sharedResult, deduplicated: true };
  }

  const taskPromise = (async () => {
    const finalPrompt = await craftMnemonicPrompt({
      target: String(target).trim(),
      meaning,
      formula,
      imageHint,
      kind,
      override: safeOverride
    });

    const { buffer, ext, model } = await callImageGen({
      prompt: finalPrompt,
      model: safeOverride.imageModel,
      apiKey: safeOverride.imageApiKey,
      baseUrl: safeOverride.imageBaseUrl,
      size: safeOverride.imageSize || '1024x1024'
    });

    fs.mkdirSync(IMAGES_DIR, { recursive: true });
    const filename = `${keyHash}.${ext}`;
    fs.writeFileSync(path.join(IMAGES_DIR, filename), buffer);

    const latestCache = getImageCache();
    latestCache[keyHash] = {
      filename,
      target: String(target).trim(),
      kind,
      prompt: finalPrompt,
      triggerReason,
      model,
      createdAt: Date.now()
    };
    saveImageCache(latestCache);

    return {
      url: `/images/${filename}`,
      prompt: finalPrompt,
      cached: false,
      triggerReason
    };
  })();

  inFlightRequests.set(keyHash, taskPromise);
  try {
    return await taskPromise;
  } finally {
    inFlightRequests.delete(keyHash);
  }
}

export function listImages() {
  return listCachedImages();
}

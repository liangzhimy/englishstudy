import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const IMAGES_DIR = path.join(DATA_DIR, 'images');
const CACHE_FILE = path.join(DATA_DIR, 'image_cache.json');

fs.mkdirSync(IMAGES_DIR, { recursive: true });

// Load .env cleanly without external dependencies
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnv();

const PORT = Number(process.env.PORT || 3456);
const LLM_BASE_URL = (process.env.LLM_BASE_URL || 'https://beeapi.ai').replace(/\/+$/, '');
const LLM_API_KEY = process.env.LLM_API_KEY || '';
const LLM_MODEL = process.env.LLM_MODEL || 'gpt-6-sol';

const IMAGE_BASE_URL = (process.env.IMAGE_BASE_URL || 'https://beeapi.ai').replace(/\/+$/, '');
const IMAGE_API_KEY = process.env.IMAGE_API_KEY || '';
const IMAGE_MODEL = process.env.IMAGE_MODEL || 'gpt-image-2.5';

// Persistent disk cache for generated mnemonic images (never pay twice for the same word/root!)
let imageCache = {};
try {
  if (fs.existsSync(CACHE_FILE)) imageCache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
} catch { imageCache = {}; }

function saveImageCache() {
  try { fs.writeFileSync(CACHE_FILE, JSON.stringify(imageCache, null, 2)); } catch {}
}

// Helpers
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function extractJsonFromText(text) {
  const trimmed = (text || '').trim();
  // Strip markdown code fences if present
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : trimmed;
  const firstBrace = candidate.search(/[\{\[]/);
  if (firstBrace === -1) throw new Error('Model did not return JSON');
  const openCh = candidate[firstBrace];
  const closeCh = openCh === '{' ? '}' : ']';
  const lastBrace = candidate.lastIndexOf(closeCh);
  if (lastBrace === -1) throw new Error('Incomplete JSON from model');
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

async function callLLM({ systemPrompt, userPrompt, model, apiKey, baseUrl, maxTokens = 2600 }) {
  const key = apiKey || LLM_API_KEY;
  const base = (baseUrl || LLM_BASE_URL).replace(/\/+$/, '');
  const mdl = model || LLM_MODEL;
  if (!key) throw new Error('未配置大模型 API Key');

  const res = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`
    },
    body: JSON.stringify({
      model: mdl,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.3,
      max_tokens: maxTokens
    })
  });

  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`LLM HTTP ${res.status}: ${errTxt.slice(0, 220)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '';
  return { content, model: data?.model || mdl, usage: data?.usage || null };
}

async function callImageGen({ prompt, model, apiKey, baseUrl, size = '1024x1024' }) {
  const key = apiKey || IMAGE_API_KEY;
  const base = (baseUrl || IMAGE_BASE_URL).replace(/\/+$/, '');
  const mdl = model || IMAGE_MODEL;
  if (!key) throw new Error('未配置生图模型 API Key');

  const res = await fetch(`${base}/v1/images/generations`, {
    method: 'POST',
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
    const errTxt = await res.text();
    throw new Error(`Image API HTTP ${res.status}: ${errTxt.slice(0, 220)}`);
  }
  const data = await res.json();
  const item = data?.data?.[0];
  if (!item) throw new Error('Image API returned empty data');

  if (item.b64_json) {
    return { buffer: Buffer.from(item.b64_json, 'base64'), ext: 'png' };
  }
  if (item.url) {
    const imgRes = await fetch(item.url);
    if (!imgRes.ok) throw new Error('Failed to fetch generated image URL');
    const arr = await imgRes.arrayBuffer();
    return { buffer: Buffer.from(arr), ext: 'png' };
  }
  throw new Error('Unsupported image payload format');
}

// ============================================================================
// API ROUTES
// ============================================================================

async function handleAnalyzePassage(body) {
  const { text, threshold = 'B2', knownWords = [], override = {} } = body;
  if (!text || text.trim().length < 10) throw new Error('请输入至少一句英文材料');

  const systemPrompt = `你是顶级英语词源学与语块教学专家。用户会给你一段英文材料，请你做精准提纯并严格返回纯 JSON（不要额外解释）：
要求：
1. 自动过滤普通基础词（A1-B1简单词）以及用户已掌握的熟词，仅提取难度 >= ${threshold} 的高价值核心词（最多 8 个）。
2. 为每个提取出的难词：拆解词根词缀（parts 数组中标出 root:true），给出精准中文释义、简洁英文释义、高频搭配 usage、原句 sourceSentence、2个带细微差别的近义词、反义词，以及 3~4 个同根衍生家族词（siblings）方便生成词根树！同时给出一段简短英文视觉助记画面描述（imageHint，用于后续按需生图，画面具象无文字）。
3. 提取材料中有价值的 Chunk 地道词组（2~5 个），并为每个 Chunk 联想出：同义升级替换（synonyms）、反义对立（antonyms）、同结构衍生（cousins），方便一次记住一串词组。
4. 提取值得仿写的高分句型（1~3 个）。
5. 标记材料中哪些句子属于“低信息密度/简单无重点句”（lowValueIndices，从0开始的句子序号数组）。

严格按以下 JSON Schema 返回：
{
  "lowValueIndices": [1],
  "roots": [
    {
      "id": "spect",
      "root": "-spect- / -spic-",
      "origin": "拉丁语 specere",
      "meaning": "看、审视",
      "metaphor": "一句生动的核心意象记忆法",
      "imageHint": "Minimalist editorial illustration of a glowing beam of light revealing hidden layers, clean soft studio aesthetic, no text"
    }
  ],
  "words": [
    {
      "word": "introspection",
      "ipa": "/ˌɪntrəˈspekʃn/",
      "pos": "n.",
      "level": "C2",
      "rootId": "spect",
      "parts": [{"t":"intro-","m":"向内"},{"t":"spect","m":"看","root":true},{"t":"-ion","m":"名词"}],
      "formula": "intro- (向内) + spect (看) + -ion",
      "zh": "内省；自我反省",
      "en": "Examining one's own thoughts and feelings.",
      "usage": "deep introspection · engage in introspection",
      "sourceSentence": "原文包含该词的完整句子",
      "examples": [{"en": "地道例句", "zh": "中文翻译"}],
      "synonyms": [{"w": "self-reflection", "note": "偏日常反思"}],
      "antonyms": ["extroversion"],
      "siblings": [
        {"word": "retrospective", "zh": "回顾的；追溯的", "formula": "retro-(向后)+spect(看)+-ive", "level": "C1"}
      ],
      "imageHint": "Minimalist warm editorial illustration of a person gazing into a calm mirror reflecting a starry inner cosmos, clean modern book cover style, no text"
    }
  ],
  "chunks": [
    {
      "id": "chunk_unique_id",
      "phrase": "be conducive to",
      "matchedText": "原文匹配到的片段",
      "zh": "有助于……",
      "register": "学术写作",
      "example": "原文或地道例句",
      "exampleZh": "中文翻译",
      "synonyms": [{"phrase": "pave the way for", "zh": "为……铺平道路", "level": "C1"}],
      "antonyms": [{"phrase": "be detrimental to", "zh": "对……有害"}],
      "cousins": [{"phrase": "be amenable to", "zh": "乐于接受……的"}]
    }
  ],
  "patterns": [
    {
      "id": "pat_unique_id",
      "name": "Far from + V-ing, S + V",
      "tag": "先破后立",
      "template": "Far from [myth], [Subject] [truth].",
      "why": "修辞亮点简析",
      "prompt": "给用户的仿写题目",
      "sourceSentence": "原文句子"
    }
  ]
}`;

  const userPrompt = `过滤门槛：${threshold}\n用户已认识的熟词（请跳过）：${knownWords.slice(0, 60).join(', ')}\n\n英文材料：\n${text}`;
  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 3200
  });
  const parsed = extractJsonFromText(content);
  return { ...parsed, _meta: { model, poweredBy: 'live_llm' } };
}

async function handleExpandRoot(body) {
  const { query, override = {} } = body;
  if (!query || !query.trim()) throw new Error('请输入要联想的单词或词根');

  const systemPrompt = `你是顶级英语词源学大师。用户输入一个英文单词或词根，请你深度剖析其核心词根，并联想出 5~6 个最有学习价值（B2-C2/GRE/雅思高频）的同根衍生词，组成一棵完整的词根记忆树。严格返回纯 JSON：
{
  "root": {
    "id": "英文小写词根ID",
    "root": "-xxx- / -yyy-",
    "origin": "拉丁语/希腊语词源",
    "meaning": "核心含义（中文）",
    "metaphor": "画面感极强的核心意象记忆法",
    "imageHint": "Clean editorial illustration depicting the core root metaphor visually, studio lighting, minimalist modern art, strictly no text or letters"
  },
  "words": [
    {
      "word": "单词",
      "ipa": "/音标/",
      "pos": "词性",
      "level": "C1",
      "rootId": "与上面root.id一致",
      "parts": [{"t":"前缀","m":"含义"},{"t":"词根","m":"含义","root":true},{"t":"后缀","m":"词性"}],
      "formula": "构词公式",
      "zh": "精准中文释义",
      "en": "简明英文释义",
      "usage": "高频搭配",
      "examples": [{"en": "地道英文例句", "zh": "中文翻译"}],
      "synonyms": [{"w": "近义词", "note": "细微语义区别"}],
      "antonyms": ["反义词"],
      "imageHint": "Minimalist visual mnemonic scene for this word, soft modern editorial illustration, strictly no text"
    }
  ]
}`;

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt: `请为「${query.trim()}」生成深度词根解析与同根衍生记忆树。`,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 2800
  });
  const parsed = extractJsonFromText(content);
  return { ...parsed, _meta: { model } };
}

async function handleGenerateQuiz(body) {
  const { words = [], chunks = [], focus = 'mixed', count = 5, override = {} } = body;

  const systemPrompt = `你是专业英语精学教练。请根据用户当前正在学习的词汇和 Chunk 词组，生成 ${count} 道高质量、有区分度的互动练习题，帮助用户真正掌握词根构词逻辑与 Chunk 语境运用。
题型涵盖（按 focus="${focus}" 分配）：
- "root_build"：词根构词推义题（给出构词拆解线索或同根生词，4选1选出精准语义）
- "root_nuance"：同根形近词/近义词辨析题（在真实外刊语境中选最贴切的词）
- "chunk_upgrade"：Chunk 语块地道升级/语境填空题（给出中文或平庸表达，选出最地道精准的 Chunk）

严格返回纯 JSON：
{
  "title": "本组练习标题",
  "questions": [
    {
      "id": "q1",
      "type": "root_build | root_nuance | chunk_upgrade",
      "tag": "词根推义 | 语境辨析 | Chunk 升级",
      "targetWord": "对应的目标词或Chunk",
      "stem": "清晰的英文语境题干（挖空处用 _____ 表示）",
      "hint": "简短中文提示或词根线索",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "answerIndex": 0,
      "explanation": "一针见血的解析：说明词根逻辑或为什么其他干扰项不合适"
    }
  ]
}`;

  const wSummary = words.slice(0, 10).map(w => `${w.word} (${w.formula || ''}: ${w.zh})`).join('\n');
  const cSummary = chunks.slice(0, 8).map(c => `${c.phrase} (${c.zh})`).join('\n');
  const userPrompt = `练习方向：${focus}\n用户正在学的词根词汇：\n${wSummary || 'introspection, conducive, proliferate, exacerbate, resilient'}\n\n用户正在学的 Chunk 词组：\n${cSummary || 'be conducive to, at the expense of, shed light on, far from'}\n\n请生成 ${count} 道高质量选择题。`;

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 2200
  });
  const parsed = extractJsonFromText(content);
  return { ...parsed, _meta: { model } };
}

async function handleGenerateImage(body) {
  const { cacheKey, target, meaning, formula, imageHint, kind = 'word', triggerReason = 'manual', override = {} } = body;
  if (!target) throw new Error('缺少生图目标词');

  const keyHash = crypto.createHash('sha1').update((cacheKey || `${kind}:${target}`).toLowerCase()).digest('hex').slice(0, 16);
  const existing = imageCache[keyHash];
  if (existing && fs.existsSync(path.join(IMAGES_DIR, existing.filename))) {
    return {
      url: `/images/${existing.filename}`,
      prompt: existing.prompt,
      cached: true,
      triggerReason: existing.triggerReason
    };
  }

  // Step 1: Craft a clean, memorable, text-free visual mnemonic prompt
  let finalPrompt = imageHint || '';
  if (!finalPrompt || finalPrompt.length < 24) {
    try {
      const { content } = await callLLM({
        systemPrompt: 'You design ultra-memorable visual mnemonic illustrations for English vocabulary learners. Given a word/root, its etymology formula, and meaning, output ONLY a single concise English image generation prompt (40-65 words). Style: warm minimalist editorial illustration, crisp visual metaphor that makes the meaning instantly unforgettable, soft studio lighting, harmonious colors. CRITICAL: explicitly forbid any text, letters, words, or watermarks in the image.',
        userPrompt: `Type: ${kind}\nTarget: ${target}\nEtymology: ${formula || 'N/A'}\nMeaning: ${meaning || ''}`,
        maxTokens: 160
      });
      finalPrompt = content.trim().replace(/^["']|["']$/g, '');
    } catch {
      finalPrompt = `Minimalist modern editorial illustration visualizing the concept of "${target}" (${meaning || ''}), clever symbolic visual metaphor, warm balanced lighting, clean composition, strictly no text, no letters, no words.`;
    }
  }
  if (!/no text/i.test(finalPrompt)) {
    finalPrompt += ', minimalist editorial illustration style, clean visual metaphor, strictly no text or letters in the image';
  }

  // Step 2: Generate real image via beeapi.ai gpt-image-2.5
  const { buffer, ext } = await callImageGen({
    prompt: finalPrompt,
    model: override.imageModel,
    apiKey: override.imageApiKey,
    baseUrl: override.imageBaseUrl,
    size: '1024x1024'
  });

  const filename = `${keyHash}.${ext}`;
  fs.writeFileSync(path.join(IMAGES_DIR, filename), buffer);
  imageCache[keyHash] = {
    filename,
    target,
    kind,
    prompt: finalPrompt,
    triggerReason,
    createdAt: Date.now()
  };
  saveImageCache();

  return {
    url: `/images/${filename}`,
    prompt: finalPrompt,
    cached: false,
    triggerReason
  };
}

// ============================================================================
// HTTP SERVER (Static PWA + Disk Cached Images + AI Proxy APIs)
// ============================================================================

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.css': 'text/css; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    res.end();
    return;
  }

  // Health & capabilities endpoint
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      llmReady: Boolean(LLM_API_KEY),
      llmModel: LLM_MODEL,
      imageReady: Boolean(IMAGE_API_KEY),
      imageModel: IMAGE_MODEL,
      cachedImages: Object.keys(imageCache).length
    });
  }

  // AI Endpoints
  if (req.method === 'POST' && pathname.startsWith('/api/ai/')) {
    try {
      const body = await readJsonBody(req);
      if (pathname === '/api/ai/analyze') return sendJson(res, 200, await handleAnalyzePassage(body));
      if (pathname === '/api/ai/expand-root') return sendJson(res, 200, await handleExpandRoot(body));
      if (pathname === '/api/ai/generate-quiz') return sendJson(res, 200, await handleGenerateQuiz(body));
      if (pathname === '/api/ai/generate-image') return sendJson(res, 200, await handleGenerateImage(body));
      return sendJson(res, 404, { error: 'Unknown AI route' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'AI request failed' });
    }
  }

  // Serve cached mnemonic images
  if (req.method === 'GET' && pathname.startsWith('/images/')) {
    const safeName = path.basename(pathname);
    const imgPath = path.join(IMAGES_DIR, safeName);
    if (fs.existsSync(imgPath)) {
      const ext = path.extname(safeName).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'image/png',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*'
      });
      fs.createReadStream(imgPath).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('Image not found');
    return;
  }

  // Serve Mobile PWA static assets
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, relPath);
  if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`LexiRoot AI Mobile Server running on http://localhost:${PORT}`);
  console.log(`LLM: ${LLM_BASE_URL} (${LLM_MODEL}) | Image: ${IMAGE_BASE_URL} (${IMAGE_MODEL})`);
});

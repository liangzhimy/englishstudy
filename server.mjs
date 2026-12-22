import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  PUBLIC_DIR,
  IMAGES_DIR,
  getConfig,
  getUserState,
  saveUserState,
  getAiCacheStats
} from './backend/storage.mjs';
import {
  analyzePassage,
  expandRoot,
  expandChunk,
  generateQuiz,
  reviewWriting,
  fetchReadableUrl,
  translatePassage,
  roleplayChat,
  generateStoryRadio
} from './backend/ai-engine.mjs';
import {
  generateMnemonicImage,
  listImages
} from './backend/image-pipeline.mjs';
import {
  ensureStarterPack,
  enqueueFeedPrepJob,
  getPreparedFeedSnapshot,
  updateDailyPrepPlan
} from './backend/feed-prep-worker.mjs';

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const GZIP_MIN_BYTES = 512;
const DEFAULT_RATE_LIMIT_MAX = 60;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function acceptsGzip(req) {
  const header = String(req?.headers?.['accept-encoding'] || '');
  return /\bgzip\b/i.test(header);
}

function sendBuffer(req, res, status, buffer, contentType, extraHeaders = {}, compressible = true) {
  const headers = {
    'Content-Type': contentType,
    ...extraHeaders
  };

  if (compressible && acceptsGzip(req) && buffer.length >= GZIP_MIN_BYTES) {
    const zipped = zlib.gzipSync(buffer);
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
    headers['Content-Length'] = zipped.length;
    res.writeHead(status, headers);
    res.end(zipped);
    return;
  }

  if (compressible) {
    headers['Vary'] = 'Accept-Encoding';
  }
  headers['Content-Length'] = buffer.length;
  res.writeHead(status, headers);
  res.end(buffer);
}

function sendJson(req, res, status, data, extraHeaders = {}) {
  const bodyBuf = Buffer.from(JSON.stringify(data), 'utf8');
  sendBuffer(
    req,
    res,
    status,
    bodyBuf,
    'application/json; charset=utf-8',
    { ...CORS_HEADERS, ...extraHeaders },
    true
  );
}

function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || 'unknown';
}

function createSlidingWindowLimiter({ maxRequests, windowMs }) {
  const hitsByIp = new Map();

  return function checkLimit(ip) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const prev = hitsByIp.get(ip) || [];
    const recent = prev.filter(ts => ts > cutoff);

    if (recent.length >= maxRequests) {
      hitsByIp.set(ip, recent);
      const retryAfterMs = Math.max(1000, recent[0] + windowMs - now);
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000))
      };
    }

    recent.push(now);
    hitsByIp.set(ip, recent);

    // Opportunistic cleanup so memory stays bounded
    if (hitsByIp.size > 500) {
      for (const [k, list] of hitsByIp.entries()) {
        if (!list.length || list[list.length - 1] <= cutoff) {
          hitsByIp.delete(k);
        }
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', chunk => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', reject);
  });
}

function resolvePublicFile(pathname) {
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolvedPublic = path.resolve(PUBLIC_DIR);
  const candidate = path.resolve(resolvedPublic, relPath);
  if (candidate !== resolvedPublic && !candidate.startsWith(resolvedPublic + path.sep)) {
    return null;
  }
  return candidate;
}

const AI_ROUTES = {
  '/api/ai/analyze': analyzePassage,
  '/api/ai/expand-root': expandRoot,
  '/api/ai/expand-chunk': expandChunk,
  '/api/ai/generate-quiz': generateQuiz,
  '/api/ai/review-writing': reviewWriting,
  '/api/ai/fetch-url': fetchReadableUrl,
  '/api/ai/generate-image': generateMnemonicImage,
  '/api/ai/translate-passage': translatePassage,
  '/api/ai/roleplay-chat': roleplayChat,
  '/api/ai/story-radio': generateStoryRadio
};

export function createServer(options = {}) {
  try { ensureStarterPack(); } catch {}
  const rateLimitMax = Number.isFinite(Number(options?.rateLimitMax)) && Number(options.rateLimitMax) > 0
    ? Math.floor(Number(options.rateLimitMax))
    : DEFAULT_RATE_LIMIT_MAX;
  const rateLimitWindowMs = Number.isFinite(Number(options?.rateLimitWindowMs)) && Number(options.rateLimitWindowMs) > 0
    ? Math.floor(Number(options.rateLimitWindowMs))
    : DEFAULT_RATE_LIMIT_WINDOW_MS;

  const checkAiRateLimit = createSlidingWindowLimiter({
    maxRequests: rateLimitMax,
    windowMs: rateLimitWindowMs
  });

  return http.createServer(async (req, res) => {
    const cfg = getConfig();

    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    let pathname;
    try {
      const urlObj = new URL(req.url || '/', `http://localhost:${cfg.port}`);
      pathname = decodeURIComponent(urlObj.pathname);
    } catch {
      return sendJson(req, res, 400, { error: 'Malformed URL' });
    }

    // Health & capabilities
    if (req.method === 'GET' && pathname === '/api/health') {
      const images = listImages();
      const saved = getUserState();
      const aiStats = getAiCacheStats();
      const prepared = getPreparedFeedSnapshot();
      return sendJson(req, res, 200, {
        ok: true,
        v3Ready: true,
        llmReady: Boolean(cfg.llmApiKey),
        llmModel: cfg.llmModel,
        imageReady: Boolean(cfg.imageApiKey),
        imageModel: cfg.imageModel,
        cachedImages: images.length,
        aiCacheCount: aiStats.total,
        preparedPacksCount: prepared.packs.length,
        hasSyncedState: Boolean(saved && saved.state)
      });
    }

    // Background Prepared Feed API: fetch starter + prepared packs + active background jobs
    if (req.method === 'GET' && pathname === '/api/feed/prepared') {
      return sendJson(req, res, 200, getPreparedFeedSnapshot());
    }

    // Background Prepared Feed API: enqueue async LLM curation + visual art generation
    if (req.method === 'POST' && pathname === '/api/feed/prepare') {
      try {
        const body = await readJsonBody(req);
        const job = enqueueFeedPrepJob({
          sourceText: body?.sourceText || body?.text || '',
          topic: body?.topic || '',
          level: body?.level || 'B1',
          knownWords: Array.isArray(body?.knownWords) ? body.knownWords : [],
          painWords: Array.isArray(body?.painWords) ? body.painWords : []
        });
        return sendJson(req, res, 200, { ok: true, job });
      } catch (err) {
        return sendJson(req, res, err?.statusCode || 500, { error: err?.message || 'Failed to enqueue feed prep job' });
      }
    }

    // Background Prepared Feed API: update daily auto-prep plan & optionally trigger immediately
    if (req.method === 'POST' && pathname === '/api/feed/daily-plan') {
      try {
        const body = await readJsonBody(req);
        const result = updateDailyPrepPlan({
          topic: body?.topic,
          level: body?.level,
          autoPrep: body?.autoPrep,
          triggerNow: Boolean(body?.triggerNow),
          knownWords: Array.isArray(body?.knownWords) ? body.knownWords : [],
          painWords: Array.isArray(body?.painWords) ? body.painWords : []
        });
        return sendJson(req, res, 200, result);
      } catch (err) {
        return sendJson(req, res, err?.statusCode || 500, { error: err?.message || 'Failed to update daily plan' });
      }
    }

    // List permanently cached mnemonic images
    if (req.method === 'GET' && pathname === '/api/images') {
      const images = listImages();
      return sendJson(req, res, 200, { images, count: images.length });
    }

    // Server-side user learning state sync (GET)
    if (req.method === 'GET' && pathname === '/api/sync/state') {
      const saved = getUserState();
      if (!saved) {
        return sendJson(req, res, 200, { ok: true, state: null, updatedAt: null });
      }
      return sendJson(req, res, 200, { ok: true, state: saved.state, updatedAt: saved.updatedAt });
    }

    // Server-side user learning state sync (POST)
    if (req.method === 'POST' && pathname === '/api/sync/state') {
      try {
        const body = await readJsonBody(req);
        const statePayload = body && typeof body === 'object' && 'state' in body ? body.state : body;
        const saved = saveUserState(statePayload);
        return sendJson(req, res, 200, { ok: true, updatedAt: saved.updatedAt });
      } catch (err) {
        return sendJson(req, res, err?.statusCode || 500, { error: err?.message || 'Failed to save state' });
      }
    }

    // AI Endpoints (with sliding-window rate limiter)
    if (req.method === 'POST' && pathname.startsWith('/api/ai/')) {
      const handler = AI_ROUTES[pathname];
      if (!handler) {
        return sendJson(req, res, 404, { error: 'Unknown AI route' });
      }

      const limit = checkAiRateLimit(getClientIp(req));
      if (!limit.allowed) {
        return sendJson(
          req,
          res,
          429,
          { error: 'AI 请求过于频繁，请稍后再试' },
          { 'Retry-After': String(limit.retryAfterSec) }
        );
      }

      try {
        const body = await readJsonBody(req);
        const result = await handler(body);
        return sendJson(req, res, 200, result);
      } catch (err) {
        const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
        return sendJson(req, res, status, { error: err?.message || 'AI request failed' });
      }
    }

    // Serve disk-cached mnemonic images
    if (req.method === 'GET' && pathname.startsWith('/images/')) {
      const safeName = path.basename(pathname);
      const imgPath = path.join(IMAGES_DIR, safeName);
      if (safeName && fs.existsSync(imgPath) && fs.statSync(imgPath).isFile()) {
        const ext = path.extname(safeName).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'image/png',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*'
        });
        fs.createReadStream(imgPath).pipe(res);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Image not found');
      return;
    }

    // Serve Mobile PWA static assets (with gzip for compressible text assets >= 512 bytes)
    if (req.method === 'GET') {
      const filePath = resolvePublicFile(pathname);
      if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME[ext] || 'application/octet-stream';
        if (COMPRESSIBLE_EXTS.has(ext)) {
          try {
            const fileBuf = fs.readFileSync(filePath);
            sendBuffer(req, res, 200, fileBuf, contentType, {}, true);
            return;
          } catch {
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Failed to read static asset');
            return;
          }
        }
        res.writeHead(200, { 'Content-Type': contentType });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const cfg = getConfig();
  const server = createServer();
  server.listen(cfg.port, () => {
    console.log(`LexiRoot AI Mobile Server running on http://localhost:${cfg.port}`);
    console.log(`LLM: ${cfg.llmBaseUrl} (${cfg.llmModel}) | Image: ${cfg.imageBaseUrl} (${cfg.imageModel})`);
  });
}

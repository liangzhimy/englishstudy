import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PUBLIC_DIR,
  IMAGES_DIR,
  getConfig,
  getUserState,
  saveUserState
} from './backend/storage.mjs';
import {
  analyzePassage,
  expandRoot,
  expandChunk,
  generateQuiz,
  reviewWriting,
  fetchReadableUrl
} from './backend/ai-engine.mjs';
import {
  generateMnemonicImage,
  listImages
} from './backend/image-pipeline.mjs';

const MAX_BODY_BYTES = 5 * 1024 * 1024;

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

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...CORS_HEADERS
  });
  res.end(body);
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
  '/api/ai/generate-image': generateMnemonicImage
};

export function createServer() {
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
      return sendJson(res, 400, { error: 'Malformed URL' });
    }

    // Health & capabilities
    if (req.method === 'GET' && pathname === '/api/health') {
      const images = listImages();
      const saved = getUserState();
      return sendJson(res, 200, {
        ok: true,
        llmReady: Boolean(cfg.llmApiKey),
        llmModel: cfg.llmModel,
        imageReady: Boolean(cfg.imageApiKey),
        imageModel: cfg.imageModel,
        cachedImages: images.length,
        hasSyncedState: Boolean(saved && saved.state)
      });
    }

    // List permanently cached mnemonic images
    if (req.method === 'GET' && pathname === '/api/images') {
      const images = listImages();
      return sendJson(res, 200, { images, count: images.length });
    }

    // Server-side user learning state sync (GET)
    if (req.method === 'GET' && pathname === '/api/sync/state') {
      const saved = getUserState();
      if (!saved) {
        return sendJson(res, 200, { ok: true, state: null, updatedAt: null });
      }
      return sendJson(res, 200, { ok: true, state: saved.state, updatedAt: saved.updatedAt });
    }

    // Server-side user learning state sync (POST)
    if (req.method === 'POST' && pathname === '/api/sync/state') {
      try {
        const body = await readJsonBody(req);
        const statePayload = body && typeof body === 'object' && 'state' in body ? body.state : body;
        const saved = saveUserState(statePayload);
        return sendJson(res, 200, { ok: true, updatedAt: saved.updatedAt });
      } catch (err) {
        return sendJson(res, err?.statusCode || 500, { error: err?.message || 'Failed to save state' });
      }
    }

    // AI Endpoints
    if (req.method === 'POST' && pathname.startsWith('/api/ai/')) {
      const handler = AI_ROUTES[pathname];
      if (!handler) {
        return sendJson(res, 404, { error: 'Unknown AI route' });
      }
      try {
        const body = await readJsonBody(req);
        const result = await handler(body);
        return sendJson(res, 200, result);
      } catch (err) {
        const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
        return sendJson(res, status, { error: err?.message || 'AI request failed' });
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

    // Serve Mobile PWA static assets
    if (req.method === 'GET') {
      const filePath = resolvePublicFile(pathname);
      if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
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

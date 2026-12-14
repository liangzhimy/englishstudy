import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const IMAGES_DIR = path.join(DATA_DIR, 'images');
export const CACHE_FILE = path.join(DATA_DIR, 'image_cache.json');
export const USER_STATE_FILE = path.join(DATA_DIR, 'user_state.json');

let envLoaded = false;
let imageCacheMemory = null;

function ensureDataDirs() {
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
}

function writeJsonAtomic(filePath, data) {
  ensureDataDirs();
  const payload = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    fs.writeFileSync(filePath, payload, 'utf8');
  }
}

/**
 * Loads KEY=VALUE pairs from repo root .env without overwriting existing
 * process.env entries and without logging any secret values.
 */
export function loadEnv(customEnvPath) {
  const envPath = customEnvPath || path.join(ROOT_DIR, '.env');
  if (!customEnvPath && envLoaded) return false;
  if (!fs.existsSync(envPath)) {
    if (!customEnvPath) envLoaded = true;
    return false;
  }

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eq = normalized.indexOf('=');
    if (eq === -1) continue;

    const key = normalized.slice(0, eq).trim();
    if (!key) continue;
    let val = normalized.slice(eq + 1).trim();

    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else {
      const commentIdx = val.indexOf(' #');
      if (commentIdx !== -1) val = val.slice(0, commentIdx).trim();
    }

    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = val;
    }
  }

  if (!customEnvPath) envLoaded = true;
  return true;
}

loadEnv();

export function getConfig() {
  const llmBaseUrl = (process.env.LLM_BASE_URL || 'https://beeapi.ai').replace(/\/+$/, '');
  const imageBaseUrl = (process.env.IMAGE_BASE_URL || llmBaseUrl || 'https://beeapi.ai').replace(/\/+$/, '');

  return {
    port: Number(process.env.PORT || 3456),
    llmBaseUrl,
    llmApiKey: process.env.LLM_API_KEY || '',
    llmModel: process.env.LLM_MODEL || 'gpt-6-sol',
    imageBaseUrl,
    imageApiKey: process.env.IMAGE_API_KEY || '',
    imageModel: process.env.IMAGE_MODEL || 'gpt-image-2.5'
  };
}

export function getImageCache(forceReload = false) {
  if (imageCacheMemory !== null && !forceReload) {
    return imageCacheMemory;
  }
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      imageCacheMemory = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } else {
      imageCacheMemory = {};
    }
  } catch {
    imageCacheMemory = {};
  }
  return imageCacheMemory;
}

export function saveImageCache(nextCache) {
  if (nextCache && typeof nextCache === 'object' && !Array.isArray(nextCache)) {
    imageCacheMemory = nextCache;
  }
  const cacheToPersist = imageCacheMemory || getImageCache();
  writeJsonAtomic(CACHE_FILE, cacheToPersist);
  return cacheToPersist;
}

export function listCachedImages() {
  const cache = getImageCache();
  const list = [];
  for (const [keyHash, entry] of Object.entries(cache)) {
    if (!entry || !entry.filename) continue;
    const safeName = path.basename(entry.filename);
    const fullPath = path.join(IMAGES_DIR, safeName);
    if (!fs.existsSync(fullPath)) continue;
    list.push({
      keyHash,
      url: `/images/${safeName}`,
      filename: safeName,
      target: entry.target || '',
      kind: entry.kind || 'word',
      prompt: entry.prompt || '',
      triggerReason: entry.triggerReason || 'manual',
      createdAt: entry.createdAt || 0
    });
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return list;
}

export function getUserState() {
  try {
    if (!fs.existsSync(USER_STATE_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(USER_STATE_FILE, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    if ('state' in raw) {
      return {
        state: raw.state,
        updatedAt: raw.updatedAt || null
      };
    }
    return {
      state: raw,
      updatedAt: null
    };
  } catch {
    return null;
  }
}

export function saveUserState(stateObj) {
  if (!stateObj || typeof stateObj !== 'object' || Array.isArray(stateObj)) {
    const err = new Error('Invalid user state payload');
    err.statusCode = 400;
    throw err;
  }
  const record = {
    state: stateObj,
    updatedAt: Date.now()
  };
  writeJsonAtomic(USER_STATE_FILE, record);
  return record;
}

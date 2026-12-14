import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DATA_DIR,
  IMAGES_DIR,
  CACHE_FILE,
  USER_STATE_FILE,
  loadEnv,
  getConfig,
  getImageCache,
  saveImageCache,
  listCachedImages,
  getUserState,
  saveUserState
} from '../backend/storage.mjs';
import {
  callLLM,
  extractJsonFromText,
  analyzePassage,
  expandRoot,
  expandChunk,
  generateQuiz,
  reviewWriting,
  fetchReadableUrl
} from '../backend/ai-engine.mjs';
import {
  generateMnemonicImage,
  listImages
} from '../backend/image-pipeline.mjs';
import { createServer } from '../server.mjs';
import {
  DAY_MS,
  computeRetention,
  isDue,
  getStage,
  previewSchedule,
  applyReview,
  computeWorkloadForecast,
  computeXpAndLevel,
  buildDailyPrescription
} from '../public/js/core/srs-fsrs.js';

let passed = 0;

async function runTest(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

function snapshotFile(filePath) {
  if (!fs.existsSync(filePath)) return { existed: false, content: null };
  return { existed: true, content: fs.readFileSync(filePath) };
}

function restoreFile(filePath, snap) {
  if (snap.existed) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, snap.content);
  } else if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

async function main() {
  console.log('Running LexiRoot WT-5 backend & integration smoke tests...');

  const dataDirExisted = fs.existsSync(DATA_DIR);
  const cacheSnap = snapshotFile(CACHE_FILE);
  const stateSnap = snapshotFile(USER_STATE_FILE);
  const tempImagePath = path.join(IMAGES_DIR, '__smoke_test_img.png');

  let server = null;

  try {
    // 1. Module exports verification
    await runTest('Backend module exports & signatures', async () => {
      assert.equal(typeof loadEnv, 'function');
      assert.equal(typeof getConfig, 'function');
      assert.equal(typeof getImageCache, 'function');
      assert.equal(typeof saveImageCache, 'function');
      assert.equal(typeof listCachedImages, 'function');
      assert.equal(typeof getUserState, 'function');
      assert.equal(typeof saveUserState, 'function');
      assert.equal(typeof IMAGES_DIR, 'string');

      assert.equal(typeof callLLM, 'function');
      assert.equal(typeof extractJsonFromText, 'function');
      assert.equal(typeof analyzePassage, 'function');
      assert.equal(typeof expandRoot, 'function');
      assert.equal(typeof expandChunk, 'function');
      assert.equal(typeof generateQuiz, 'function');
      assert.equal(typeof reviewWriting, 'function');
      assert.equal(typeof fetchReadableUrl, 'function');

      assert.equal(typeof generateMnemonicImage, 'function');
      assert.equal(typeof listImages, 'function');
      assert.equal(typeof createServer, 'function');
    });

    // 2. JSON extraction & config helpers
    await runTest('extractJsonFromText handles fences, prose wrappers & trailing commas', async () => {
      const a = extractJsonFromText('```json\n{"score": 92, "fixes": []}\n```');
      assert.equal(a.score, 92);

      const b = extractJsonFromText('Here is your result:\n{"phrase": "shed light on", "synonyms": ["clarify",]}\nHope that helps!');
      assert.equal(b.phrase, 'shed light on');
      assert.deepEqual(b.synonyms, ['clarify']);

      assert.throws(() => extractJsonFromText('No json here at all'));
    });

    await runTest('Storage config, image cache & user state helpers', async () => {
      const cfg = getConfig();
      assert.ok(cfg.llmBaseUrl.startsWith('http'));
      assert.ok(cfg.llmModel.length > 0);
      assert.ok(cfg.imageModel.length > 0);
      assert.ok(Number.isFinite(cfg.port));

      // Verify image cache + listCachedImages filters by existing files
      fs.mkdirSync(IMAGES_DIR, { recursive: true });
      fs.writeFileSync(tempImagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

      const originalCache = { ...getImageCache(true) };
      const testCache = {
        ...originalCache,
        smoke_existing: {
          filename: '__smoke_test_img.png',
          target: 'introspection',
          kind: 'word',
          prompt: 'minimalist mirror illustration, no text',
          triggerReason: 'smoke_test',
          createdAt: Date.now()
        },
        smoke_missing: {
          filename: '__does_not_exist.png',
          target: 'ghost',
          kind: 'word',
          prompt: 'missing file',
          createdAt: Date.now() - 1000
        }
      };
      saveImageCache(testCache);

      const listed = listCachedImages();
      assert.ok(listed.some(item => item.keyHash === 'smoke_existing' && item.url === '/images/__smoke_test_img.png'));
      assert.ok(!listed.some(item => item.keyHash === 'smoke_missing'));

      const viaPipeline = listImages();
      assert.equal(viaPipeline.length, listed.length);

      // Verify user state round-trip
      const sampleState = { deckWords: { resilient: { word: 'resilient', reps: 2 } }, xp: 140 };
      const saved = saveUserState(sampleState);
      assert.ok(saved.updatedAt > 0);
      const loaded = getUserState();
      assert.deepEqual(loaded.state, sampleState);
    });

    // 3. SSRF guard verification
    await runTest('SSRF guard in fetchReadableUrl rejects private, loopback & non-http URLs', async () => {
      const blockedUrls = [
        'http://127.0.0.1',
        'http://127.0.0.1:3456/api/health',
        'http://localhost/secret',
        'http://localhost:8080',
        'http://sub.localhost/test',
        'http://[::1]/',
        'http://169.254.169.254/latest/meta-data/',
        'http://10.0.0.1/admin',
        'http://172.16.5.4/',
        'http://192.168.1.1/',
        'http://0.0.0.0/',
        'http://2130706433/',
        'http://user:pass@example.com/',
        'file:///etc/passwd',
        'ftp://example.com/resource'
      ];

      for (const badUrl of blockedUrls) {
        await assert.rejects(
          () => fetchReadableUrl({ url: badUrl }),
          err => {
            assert.equal(err.statusCode, 400, `Expected 400 for ${badUrl}, got ${err.statusCode}`);
            return true;
          },
          `Expected SSRF guard to reject ${badUrl}`
        );
      }
    });

    // 4. FSRS math module basic invariants
    await runTest('FSRS math module invariants (public/js/core/srs-fsrs.js)', async () => {
      const baseTime = 1_750_000_000_000;
      const freshCard = { word: 'introspection', reps: 0, stability: 0.6, difficulty: 5.0, ease: 2.5, lapses: 0 };

      // Retention bounds & monotonic decay
      assert.equal(computeRetention({ word: 'new' }, baseTime), 0.92);
      const r0 = computeRetention({ lastReviewed: baseTime, stability: 4 }, baseTime);
      const r2 = computeRetention({ lastReviewed: baseTime, stability: 4 }, baseTime + 2 * DAY_MS);
      const r20 = computeRetention({ lastReviewed: baseTime, stability: 4 }, baseTime + 20 * DAY_MS);
      assert.equal(r0, 1);
      assert.ok(r2 < r0 && r20 < r2);
      assert.ok(r20 >= 0.05 && r20 <= 1);

      // Due checks & stages
      assert.equal(isDue({ nextReview: baseTime - 1000 }, baseTime), true);
      assert.equal(isDue({ nextReview: baseTime + 60_000 }, baseTime), false);
      assert.equal(getStage(freshCard).label, '新学');

      // Schedule interval monotonicity across ratings 1 < 2 < 3 < 4
      const s1 = previewSchedule(freshCard, 1);
      const s2 = previewSchedule(freshCard, 2);
      const s3 = previewSchedule(freshCard, 3);
      const s4 = previewSchedule(freshCard, 4);
      assert.ok(s1.intervalMs < s2.intervalMs);
      assert.ok(s2.intervalMs < s3.intervalMs);
      assert.ok(s3.intervalMs < s4.intervalMs);

      // Apply review updates state properly
      const card = { ...freshCard };
      applyReview(card, 3, baseTime);
      assert.equal(card.reps, 1);
      assert.ok(card.nextReview > baseTime);
      assert.equal(card.lapses, 0);

      applyReview(card, 1, baseTime + DAY_MS);
      assert.equal(card.reps, 0);
      assert.equal(card.lapses, 1);

      // Forecast, XP, and daily prescription
      const forecast = computeWorkloadForecast([card], 7);
      assert.equal(forecast.length, 7);
      const xpInfo = computeXpAndLevel({ xp: 520 });
      assert.equal(xpInfo.level, 3);
      assert.equal(xpInfo.inLevelXp, 20);

      const rx = buildDailyPrescription({ deckWords: { introspection: card }, deckChunks: {} });
      assert.ok(typeof rx.headline === 'string' && rx.headline.length > 0);
      assert.ok(Array.isArray(rx.steps) && rx.steps.length === 3);
    });

    // 5. Ephemeral HTTP server spin-up on random port (0)
    server = createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    await runTest('HTTP GET /api/health & /api/images', async () => {
      const hRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(hRes.status, 200);
      const health = await hRes.json();
      assert.equal(health.ok, true);
      assert.equal(typeof health.llmModel, 'string');
      assert.equal(typeof health.imageModel, 'string');
      assert.equal(typeof health.cachedImages, 'number');

      const iRes = await fetch(`${baseUrl}/api/images`);
      assert.equal(iRes.status, 200);
      const imgs = await iRes.json();
      assert.ok(Array.isArray(imgs.images));
      assert.equal(imgs.count, imgs.images.length);
    });

    await runTest('HTTP /api/sync/state POST -> GET round-trip', async () => {
      const payload = {
        deckWords: {
          conducive: { word: 'conducive', zh: '有助于……的', reps: 3, stability: 6.5 }
        },
        deckChunks: {
          chunk_conducive: { id: 'chunk_conducive', phrase: 'be conducive to', zh: '有助于' }
        },
        xp: 310
      };

      const postRes = await fetch(`${baseUrl}/api/sync/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: payload })
      });
      assert.equal(postRes.status, 200);
      const postJson = await postRes.json();
      assert.equal(postJson.ok, true);
      assert.ok(postJson.updatedAt > 0);

      const getRes = await fetch(`${baseUrl}/api/sync/state`);
      assert.equal(getRes.status, 200);
      const getJson = await getRes.json();
      assert.equal(getJson.ok, true);
      assert.deepEqual(getJson.state, payload);
      assert.equal(getJson.updatedAt, postJson.updatedAt);
    });

    await runTest('HTTP /api/ai/fetch-url enforces SSRF guard & unknown routes return 404', async () => {
      const ssrfRes = await fetch(`${baseUrl}/api/ai/fetch-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: `http://127.0.0.1:${port}/api/health` })
      });
      assert.equal(ssrfRes.status, 400);
      const ssrfJson = await ssrfRes.json();
      assert.ok(typeof ssrfJson.error === 'string' && ssrfJson.error.length > 0);

      const notFoundRes = await fetch(`${baseUrl}/api/ai/non-existent-route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.equal(notFoundRes.status, 404);
    });

    await runTest('Static asset serving (/, /styles/design-system.css, /js/app.js) & traversal guard', async () => {
      const indexRes = await fetch(`${baseUrl}/`);
      assert.equal(indexRes.status, 200);
      assert.ok((indexRes.headers.get('content-type') || '').includes('text/html'));
      const html = await indexRes.text();
      assert.ok(html.includes('<!DOCTYPE html>') || html.includes('<html'));

      const cssRes = await fetch(`${baseUrl}/styles/design-system.css`);
      assert.equal(cssRes.status, 200);
      assert.ok((cssRes.headers.get('content-type') || '').includes('text/css'));
      assert.ok((await cssRes.text()).length > 50);

      const jsRes = await fetch(`${baseUrl}/js/app.js`);
      assert.equal(jsRes.status, 200);
      assert.ok((jsRes.headers.get('content-type') || '').includes('application/javascript'));
      assert.ok((await jsRes.text()).includes('checkBackendHealth'));

      const traversalRes = await fetch(`${baseUrl}/%2e%2e/server.mjs`);
      assert.equal(traversalRes.status, 404);
    });

    console.log(`\nAll ${passed} smoke tests passed!`);
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    if (fs.existsSync(tempImagePath)) {
      fs.unlinkSync(tempImagePath);
    }
    restoreFile(CACHE_FILE, cacheSnap);
    restoreFile(USER_STATE_FILE, stateSnap);
    getImageCache(true);

    // If data/ did not exist before smoke tests, remove empty dirs created during test
    if (!dataDirExisted) {
      try {
        if (fs.existsSync(IMAGES_DIR) && fs.readdirSync(IMAGES_DIR).length === 0) fs.rmdirSync(IMAGES_DIR);
        if (fs.existsSync(DATA_DIR) && fs.readdirSync(DATA_DIR).length === 0) fs.rmdirSync(DATA_DIR);
      } catch {}
    }
  }
}

main().catch(err => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});

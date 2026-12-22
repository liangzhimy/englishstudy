import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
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

function listDataDirFiles() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .map(name => path.join(DATA_DIR, name))
    .filter(p => {
      try { return fs.statSync(p).isFile(); } catch { return false; }
    });
}

/**
 * Low-level HTTP helper that returns raw body bytes & headers without automatic decompression,
 * allowing strict verification of Content-Encoding: gzip and zlib.gunzipSync().
 */
function rawHttpRequest({ port, method = 'GET', reqPath = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path: reqPath,
        headers
      },
      res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            rawBody: Buffer.concat(chunks)
          });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  console.log('Running LexiRoot AI v3 Layer-1 backend & integration smoke tests...');

  const dataDirExisted = fs.existsSync(DATA_DIR);
  const initialDataFiles = new Map();
  for (const fp of listDataDirFiles()) {
    initialDataFiles.set(fp, snapshotFile(fp));
  }
  const cacheSnap = snapshotFile(CACHE_FILE);
  const stateSnap = snapshotFile(USER_STATE_FILE);
  const tempImagePath = path.join(IMAGES_DIR, '__smoke_test_img.png');

  let server = null;
  let rateLimitServer = null;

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

      assert.equal(computeRetention({ word: 'new' }, baseTime), 0.92);
      const r0 = computeRetention({ lastReviewed: baseTime, stability: 4 }, baseTime);
      const r2 = computeRetention({ lastReviewed: baseTime, stability: 4 }, baseTime + 2 * DAY_MS);
      const r20 = computeRetention({ lastReviewed: baseTime, stability: 4 }, baseTime + 20 * DAY_MS);
      assert.equal(r0, 1);
      assert.ok(r2 < r0 && r20 < r2);
      assert.ok(r20 >= 0.05 && r20 <= 1);

      assert.equal(isDue({ nextReview: baseTime - 1000 }, baseTime), true);
      assert.equal(isDue({ nextReview: baseTime + 60_000 }, baseTime), false);
      assert.equal(getStage(freshCard).label, '新学');

      const s1 = previewSchedule(freshCard, 1);
      const s2 = previewSchedule(freshCard, 2);
      const s3 = previewSchedule(freshCard, 3);
      const s4 = previewSchedule(freshCard, 4);
      assert.ok(s1.intervalMs < s2.intervalMs);
      assert.ok(s2.intervalMs < s3.intervalMs);
      assert.ok(s3.intervalMs < s4.intervalMs);

      const card = { ...freshCard };
      applyReview(card, 3, baseTime);
      assert.equal(card.reps, 1);
      assert.ok(card.nextReview > baseTime);
      assert.equal(card.lapses, 0);

      applyReview(card, 1, baseTime + DAY_MS);
      assert.equal(card.reps, 0);
      assert.equal(card.lapses, 1);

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
          conducive: { word: 'conducive', zh: '有助于……的', reps: 3, stability: 6.5 },
          introspection: { word: 'introspection', zh: '内省；自我反省', reps: 2, stability: 3.4 },
          proliferate: { word: 'proliferate', zh: '激增；大量繁殖', reps: 1, stability: 1.5 },
          resilient: { word: 'resilient', zh: '有韧性的；能迅速恢复的', reps: 4, stability: 18.0 }
        },
        deckChunks: {
          chunk_conducive: {
            id: 'chunk_conducive',
            phrase: 'be conducive to',
            zh: '有助于',
            example: 'Quiet study spaces are conducive to sustained introspection and deep reading.'
          },
          chunk_expense: {
            id: 'chunk_expense',
            phrase: 'at the expense of',
            zh: '以……为代价',
            example: 'Chasing speed often comes at the expense of long-term cognitive clarity.'
          }
        },
        xp: 310,
        notes: 'A sufficiently long state payload to exceed 512 bytes for gzip compression smoke verification across /api/sync/state.'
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

    // 6. v3 AI Endpoints + Persistent Disk Cache Verification
    await runTest('v3 POST /api/ai/translate-passage returns valid schema & hits disk cache on 2nd call', async () => {
      const payload = {
        passageId: '__smoke_v3_translate',
        sentences: [
          'Incessant notifications are rarely conducive to sustained introspection.',
          'Tenacious learners deconstruct unfamiliar ideas systematically.'
        ],
        text: 'Incessant notifications are rarely conducive to sustained introspection. Tenacious learners deconstruct unfamiliar ideas systematically.'
      };

      const res1 = await fetch(`${baseUrl}/api/ai/translate-passage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res1.status, 200, `Expected 200 from /api/ai/translate-passage, got ${res1.status}`);
      const d1 = await res1.json();
      const sents1 = d1.sentences || d1.translations;
      assert.ok(Array.isArray(sents1) && sents1.length >= 1, 'Expected non-empty sentences array');

      const res2 = await fetch(`${baseUrl}/api/ai/translate-passage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res2.status, 200);
      const d2 = await res2.json();
      const sents2 = d2.sentences || d2.translations;
      assert.equal(d2.cached, true, 'Expected second identical /api/ai/translate-passage call to hit disk cache (cached: true)');
      assert.deepEqual(sents2, sents1);
    });

    await runTest('v3 POST /api/ai/roleplay-chat returns valid schema & hits disk cache on 2nd call', async () => {
      const payload = {
        scenario: 'coffee_chat',
        targetWords: ['introspection', 'conducive'],
        targetChunks: ['be conducive to'],
        history: [
          { role: 'assistant', content: 'Morning! What kind of environment helps you concentrate best?' }
        ],
        message: 'Quiet mornings are really conducive to deep introspection.',
        userMessage: 'Quiet mornings are really conducive to deep introspection.'
      };

      const res1 = await fetch(`${baseUrl}/api/ai/roleplay-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res1.status, 200, `Expected 200 from /api/ai/roleplay-chat, got ${res1.status}`);
      const d1 = await res1.json();
      const replyText = d1.reply ?? d1.assistantReply ?? d1.message;
      assert.ok(typeof replyText === 'string' && replyText.trim().length > 0, 'Expected non-empty reply string');

      const res2 = await fetch(`${baseUrl}/api/ai/roleplay-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res2.status, 200);
      const d2 = await res2.json();
      assert.equal(d2.cached, true, 'Expected second identical /api/ai/roleplay-chat call to hit disk cache (cached: true)');
    });

    await runTest('v3 POST /api/ai/story-radio returns valid schema & hits disk cache on 2nd call', async () => {
      const payload = {
        words: [
          { word: 'introspection', zh: '内省' },
          { word: 'conducive', zh: '有助于……的' },
          { word: 'resilient', zh: '有韧性的' }
        ],
        chunks: [
          { phrase: 'be conducive to', zh: '有助于' }
        ],
        topic: 'calm botanical morning study'
      };

      const res1 = await fetch(`${baseUrl}/api/ai/story-radio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res1.status, 200, `Expected 200 from /api/ai/story-radio, got ${res1.status}`);
      const d1 = await res1.json();
      assert.ok(typeof d1.title === 'string' && d1.title.trim().length > 0, 'Expected non-empty story title');
      const hasBody =
        (Array.isArray(d1.sentences) && d1.sentences.length > 0) ||
        (Array.isArray(d1.segments) && d1.segments.length > 0) ||
        (typeof d1.story === 'string' && d1.story.trim().length > 0);
      assert.ok(hasBody, 'Expected story-radio response to include sentences, segments, or story text');

      const res2 = await fetch(`${baseUrl}/api/ai/story-radio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res2.status, 200);
      const d2 = await res2.json();
      assert.equal(d2.cached, true, 'Expected second identical /api/ai/story-radio call to hit disk cache (cached: true)');
    });

    // 7. Gzip compression verification on static CSS and JSON >= 512 bytes
    await runTest('Gzip compression on /styles/design-system.css and JSON responses >= 512 bytes', async () => {
      const cssResp = await rawHttpRequest({
        port,
        method: 'GET',
        reqPath: '/styles/design-system.css',
        headers: { 'Accept-Encoding': 'gzip' }
      });
      assert.equal(cssResp.status, 200);
      assert.equal(
        cssResp.headers['content-encoding'],
        'gzip',
        'Expected Content-Encoding: gzip on /styles/design-system.css'
      );
      const cssDecompressed = zlib.gunzipSync(cssResp.rawBody).toString('utf8');
      assert.ok(cssDecompressed.length > 50, 'Expected valid decompressed CSS content');

      const jsonResp = await rawHttpRequest({
        port,
        method: 'GET',
        reqPath: '/api/sync/state',
        headers: { 'Accept-Encoding': 'gzip' }
      });
      assert.equal(jsonResp.status, 200);
      assert.equal(
        jsonResp.headers['content-encoding'],
        'gzip',
        'Expected Content-Encoding: gzip on /api/sync/state JSON >= 512 bytes'
      );
      const jsonDecompressed = zlib.gunzipSync(jsonResp.rawBody).toString('utf8');
      assert.ok(Buffer.byteLength(jsonDecompressed, 'utf8') >= 512);
      const parsed = JSON.parse(jsonDecompressed);
      assert.equal(parsed.ok, true);
      assert.equal(parsed.state?.xp, 310);
    });

    // 8. Rate-limiting verification on ephemeral server instance
    await runTest('Per-IP AI rate limiting returns HTTP 429 once limit is exceeded', async () => {
      rateLimitServer = createServer({ rateLimitMax: 3, rateLimitWindowMs: 60_000 });
      await new Promise(resolve => rateLimitServer.listen(0, '127.0.0.1', resolve));
      const rlPort = rateLimitServer.address().port;
      const rlBaseUrl = `http://127.0.0.1:${rlPort}`;

      const statuses = [];
      for (let i = 1; i <= 4; i++) {
        const r = await fetch(`${rlBaseUrl}/api/ai/translate-passage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            passageId: `__smoke_rl_${i}`,
            sentences: [`Rate limit verification sentence number ${i} for LexiRoot.`],
            text: `Rate limit verification sentence number ${i} for LexiRoot.`
          })
        });
        statuses.push(r.status);
      }

      assert.equal(statuses[0], 200, `Request 1 should pass (got ${statuses[0]})`);
      assert.equal(statuses[1], 200, `Request 2 should pass (got ${statuses[1]})`);
      assert.equal(statuses[2], 200, `Request 3 should pass (got ${statuses[2]})`);
      assert.equal(statuses[3], 429, `Request 4 should be rate-limited with 429 (got ${statuses[3]})`);
    });

    // 9. Background Feed Prep Factory (/api/feed/prepared, /api/feed/prepare, /api/feed/daily-plan)
    await runTest('Background Feed Prep Factory seeds B1-B2 starter pack, prepares async custom packs & serves real photos', async () => {
      const initRes = await fetch(`${baseUrl}/api/feed/prepared`);
      assert.equal(initRes.status, 200);
      const initData = await initRes.json();
      assert.equal(initData.ok, true);
      assert.ok(Array.isArray(initData.packs) && initData.packs.length >= 1, 'Expected starter prepared pack');
      const starter = initData.packs.find(p => p.isStarter) || initData.packs[0];
      assert.ok(starter.cards.length >= 8, 'Expected rich starter pack cards');
      const cardTypes = new Set(starter.cards.map(c => c.type));
      assert.ok(cardTypes.has('upgrade') && cardTypes.has('collocation') && cardTypes.has('deconstruct') && cardTypes.has('trap'));

      // Verify every starter card real photo serves HTTP 200 (JPEG/PNG/WebP, never vector SVG!)
      const visualCards = starter.cards.filter(c => c.imageUrl);
      assert.ok(visualCards.length >= 4, 'Expected photo cards in starter pack');
      for (const vc of visualCards) {
        const imgRes = await fetch(`${baseUrl}${vc.imageUrl}`);
        assert.equal(imgRes.status, 200, `Expected 200 for ${vc.imageUrl}`);
        const ct = imgRes.headers.get('content-type') || '';
        assert.ok(/image\/(jpeg|png|webp)/i.test(ct), `Expected real raster photo MIME for ${vc.imageUrl}, got ${ct}`);
      }

      // Enqueue custom background prep job and verify async completion
      const prepRes = await fetch(`${baseUrl}/api/feed/prepare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceText: 'Sleep is far from a passive shutdown. Deep sleep helps your brain consolidate new memories and stay resilient.',
          level: 'B1'
        })
      });
      assert.equal(prepRes.status, 200);
      const prepJson = await prepRes.json();
      assert.equal(prepJson.ok, true);
      assert.ok(prepJson.job?.id);

      // Poll briefly until async worker finishes
      let doneJob = null;
      let latestSnap = null;
      for (let attempt = 0; attempt < 25; attempt++) {
        await new Promise(r => setTimeout(r, 120));
        const pollRes = await fetch(`${baseUrl}/api/feed/prepared`);
        latestSnap = await pollRes.json();
        doneJob = (latestSnap.jobs || []).find(j => j.id === prepJson.job.id && j.status === 'ready');
        if (doneJob) break;
      }
      assert.ok(doneJob, 'Expected background prep job to reach ready status');
      const builtPack = (latestSnap.packs || []).find(p => p.id === doneJob.packId);
      assert.ok(builtPack && builtPack.cards.length >= 3, 'Expected built pack with rich cards');
      assert.ok(!JSON.stringify(builtPack).includes('连接 AI 可补全'), 'Prepared pack must never contain placeholder copy');

      // Verify daily-plan endpoint
      const planRes = await fetch(`${baseUrl}/api/feed/daily-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'workplace', level: 'B1', autoPrep: true, triggerNow: true })
      });
      assert.equal(planRes.status, 200);
      const planJson = await planRes.json();
      assert.equal(planJson.ok, true);
      assert.equal(planJson.plan.topic, 'workplace');
      assert.ok(planJson.job?.id);
    });

    console.log(`\nAll ${passed} smoke tests passed!`);
  } finally {
    if (rateLimitServer) {
      await new Promise(resolve => rateLimitServer.close(resolve));
    }
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    if (fs.existsSync(tempImagePath)) {
      fs.unlinkSync(tempImagePath);
    }

    // Restore original snapshots and clean up any newly created cache/temp files in DATA_DIR
    restoreFile(CACHE_FILE, cacheSnap);
    restoreFile(USER_STATE_FILE, stateSnap);
    for (const [fp, snap] of initialDataFiles.entries()) {
      restoreFile(fp, snap);
    }
    for (const fp of listDataDirFiles()) {
      if (!initialDataFiles.has(fp) && fp !== CACHE_FILE && fp !== USER_STATE_FILE) {
        try { fs.unlinkSync(fp); } catch {}
      }
    }
    getImageCache(true);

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

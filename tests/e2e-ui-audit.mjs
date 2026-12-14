import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PUBLIC_JS_DIR = path.join(PUBLIC_DIR, 'js');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');

// ============================================================================
// Lightweight Node DOM Shim (installed BEFORE dynamic ESM UI imports)
// ============================================================================
function installDomShim() {
  const storageMap = new Map();
  const localStorageShim = {
    getItem(k) { return storageMap.has(String(k)) ? storageMap.get(String(k)) : null; },
    setItem(k, v) { storageMap.set(String(k), String(v)); },
    removeItem(k) { storageMap.delete(String(k)); },
    clear() { storageMap.clear(); }
  };

  function createFakeElement(tagName = 'div') {
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    const children = [];
    const el = {
      tagName: String(tagName).toUpperCase(),
      id: '',
      innerHTML: '',
      textContent: '',
      value: '',
      checked: false,
      style: { cssText: '' },
      dataset: {},
      parentNode: null,
      children,
      classList: {
        add: (...names) => names.forEach(n => classes.add(n)),
        remove: (...names) => names.forEach(n => classes.delete(n)),
        contains: (n) => classes.has(n),
        toggle: (n) => (classes.has(n) ? (classes.delete(n), false) : (classes.add(n), true))
      },
      setAttribute(name, val) {
        const s = String(val);
        attrs.set(name, s);
        if (name === 'id') el.id = s;
        if (name.startsWith('data-')) {
          const camel = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          el.dataset[camel] = s;
        }
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name) : null;
      },
      removeAttribute(name) {
        attrs.delete(name);
      },
      appendChild(child) {
        if (child) {
          child.parentNode = el;
          children.push(child);
        }
        return child;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        if (child) child.parentNode = null;
        return child;
      },
      remove() {
        if (el.parentNode) el.parentNode.removeChild(el);
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        const list = listeners.get(ev?.type);
        if (list) list.forEach(fn => fn(ev));
        return true;
      },
      click() {
        el.dispatchEvent({ type: 'click', target: el, preventDefault() {} });
      },
      closest() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      focus() {},
      scrollIntoView() {}
    };
    return el;
  }

  const docEl = createFakeElement('html');
  const headEl = createFakeElement('head');
  const bodyEl = createFakeElement('body');
  const appRootEl = createFakeElement('div');
  appRootEl.id = 'app-root';
  const toastEl = createFakeElement('div');
  toastEl.id = 'toast';
  bodyEl.appendChild(appRootEl);
  bodyEl.appendChild(toastEl);

  const byId = new Map([
    ['app-root', appRootEl],
    ['toast', toastEl]
  ]);

  const docListeners = new Map();
  const documentShim = {
    documentElement: docEl,
    head: headEl,
    body: bodyEl,
    createElement(tag) {
      const el = createFakeElement(tag);
      const origSet = el.setAttribute;
      el.setAttribute = (k, v) => {
        origSet(k, v);
        if (k === 'id') byId.set(String(v), el);
      };
      return el;
    },
    getElementById(id) {
      if (byId.has(id)) return byId.get(id);
      for (const container of [headEl, bodyEl]) {
        const found = container.children.find(c => c.id === id);
        if (found) return found;
      }
      return null;
    },
    querySelector(sel) {
      if (sel === 'meta[name="theme-color"]') {
        const meta = createFakeElement('meta');
        meta.setAttribute('name', 'theme-color');
        return meta;
      }
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      const list = docListeners.get(ev?.type);
      if (list) list.forEach(fn => fn(ev));
      return true;
    }
  };

  const winListeners = new Map();
  const windowShim = {
    document: documentShim,
    localStorage: localStorageShim,
    location: { protocol: 'http:', search: '', href: 'http://localhost:3456/' },
    navigator: { userAgent: 'LexiRootAudit/3.0' },
    matchMedia(query) {
      return {
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {}
      };
    },
    speechSynthesis: {
      cancel() {},
      speak() {},
      getVoices() { return []; }
    },
    requestAnimationFrame(cb) { return setTimeout(cb, 0); },
    cancelAnimationFrame(id) { clearTimeout(id); },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      const list = winListeners.get(ev?.type);
      if (list) list.forEach(fn => fn(ev));
      return true;
    }
  };

  globalThis.localStorage = localStorageShim;
  globalThis.document = documentShim;
  globalThis.window = windowShim;
  globalThis.location = windowShim.location;
  globalThis.requestAnimationFrame = windowShim.requestAnimationFrame;
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) { this.text = text; this.lang = 'en-US'; this.rate = 1.0; }
  };

  return { appRootEl, documentShim, windowShim };
}

function collectFilesRecursive(dir, exts = null) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(full, exts));
    } else if (entry.isFile()) {
      if (!exts || exts.includes(path.extname(entry.name).toLowerCase())) {
        out.push(full);
      }
    }
  }
  return out;
}

function extractActionsFromHtml(html) {
  const actions = new Set();
  const re = /data-action=["']([a-z0-9_-]+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    actions.add(m[1]);
  }
  return actions;
}

function extractHandledActionsFromSource(code) {
  const handled = new Set();
  const prefixes = [];

  // 1. switch case 'action-name':
  const caseRe = /case\s+['"]([a-z0-9_-]+)['"]\s*:/g;
  let m;
  while ((m = caseRe.exec(code)) !== null) handled.add(m[1]);

  // 2. act === 'action-name' or action === 'action-name' (either side)
  const eqRe1 = /\b(?:act|action)\s*===?\s*['"]([a-z0-9_-]+)['"]/g;
  while ((m = eqRe1.exec(code)) !== null) handled.add(m[1]);

  const eqRe2 = /['"]([a-z0-9_-]+)['"]\s*===?\s*\b(?:act|action)\b/g;
  while ((m = eqRe2.exec(code)) !== null) handled.add(m[1]);

  // 3. ['a', 'b'].includes(act)
  const incRe = /\[([^\]]+)\]\.includes\(\s*(?:act|action)\s*\)/g;
  while ((m = incRe.exec(code)) !== null) {
    const itemRe = /['"]([a-z0-9_-]+)['"]/g;
    let im;
    while ((im = itemRe.exec(m[1])) !== null) handled.add(im[1]);
  }

  // 4. act.startsWith('prefix-')
  const swRe = /\b(?:act|action)\.startsWith\(\s*['"]([a-z0-9_-]+)['"]\s*\)/g;
  while ((m = swRe.exec(code)) !== null) prefixes.push(m[1]);

  return { handled, prefixes };
}

function findSub12pxViolationsInText(text, sourceLabel) {
  const violations = [];
  const lines = String(text || '').split(/\r?\n/);

  const patterns = [
    {
      name: 'Tailwind arbitrary micro-font',
      re: /text-\[(\d+(?:\.\d+)?)px\]/g
    },
    {
      name: 'SVG font-size attribute < 12',
      re: /font-size\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/gi
    },
    {
      name: 'Inline CSS font-size < 12px',
      re: /font-size\s*:\s*(\d+(?:\.\d+)?)px/gi
    }
  ];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    // Skip pure JS single-line comment lines
    if (trimmed.startsWith('//')) return;

    for (const { name, re } of patterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        const size = parseFloat(m[1]);
        if (Number.isFinite(size) && size < 12) {
          violations.push({
            source: sourceLabel,
            line: idx + 1,
            match: m[0],
            kind: name
          });
        }
      }
    }
  });

  return violations;
}

async function main() {
  console.log('Running LexiRoot AI v3 Layer-3 E2E UI Render, Dead-Link, Font-Size & Security Audit...\n');

  const { appRootEl } = installDomShim();
  const auditResults = [];
  let totalFailures = 0;

  const recordAudit = (name, ok, details = []) => {
    auditResults.push({ name, ok, details });
    if (ok) {
      console.log(`  PASS  ${name}`);
    } else {
      totalFailures++;
      console.error(`  FAIL  ${name}`);
      for (const d of details.slice(0, 30)) {
        console.error(`        - ${d}`);
      }
      if (details.length > 30) {
        console.error(`        ... and ${details.length - 30} more`);
      }
    }
  };

  // Dynamic ESM imports AFTER DOM shim is active
  const storeMod = await import('../public/js/core/store.js');
  const apiMod = await import('../public/js/core/api.js');
  const a11yMod = await import('../public/js/core/a11y-perf.js');
  const uiKitMod = await import('../public/js/features/ui-kit.js');
  const mascotMod = await import('../public/js/features/mascot-delight.js');
  const todayMod = await import('../public/js/features/today-view.js');
  const readerMod = await import('../public/js/features/reader-view.js');
  const speakingMod = await import('../public/js/features/speaking-coach.js');
  const treeMod = await import('../public/js/features/etymology-tree.js');
  const curveMod = await import('../public/js/features/curve-view.js');
  const studyMod = await import('../public/js/features/study-deck.js');
  const quizOutputMod = await import('../public/js/features/quiz-output.js');

  const { state, ui, esc, saveState, showToast, speakText, stopSpeaking } = storeMod;
  const { aiStatus } = apiMod;

  const renderedViews = [];
  let toastLog = [];

  const ctx = {
    state,
    ui,
    aiStatus,
    render: () => {},
    saveState,
    showToast: (msg) => { toastLog.push(msg); showToast(msg); },
    speakText,
    stopSpeaking,
    esc,
    apiPost: async () => ({}),
    translatePassage: async () => ({ translations: [] }),
    roleplayChat: async () => ({ reply: 'Great sentence!' }),
    generateStoryRadio: async () => ({ title: 'Demo Story', sentences: [] }),
    requestMnemonicImage: async () => null,
    maybeAutoTriggerImage: () => {},
    runAiPassageAnalysis: async () => {},
    startStudy: (mode, filter, focusWord) => studyMod.startStudy(ctx, mode, filter, focusWord),
    launchAiQuiz: (focus) => quizOutputMod.launchAiQuiz(ctx, focus),
    openSpeakingCoach: (mode) => speakingMod.openSpeakingCoach(ctx, mode),
    playSound: (type, combo = 1) => mascotMod.playSound(type, false, combo),
    launchConfetti: (opts) => mascotMod.launchConfetti(opts)
  };

  // ==========================================================================
  // AUDIT 1: Zero-Crash Render Coverage across ALL tabs, modes & overlays
  // ==========================================================================
  const renderErrors = [];
  const captureRender = (viewName, fn, { allowEmptyStub = false } = {}) => {
    try {
      const html = fn();
      if (typeof html !== 'string') {
        renderErrors.push(`${viewName}: expected string HTML, got ${typeof html}`);
        return;
      }
      if (!allowEmptyStub && (html.trim().length < 20 || !html.includes('<'))) {
        renderErrors.push(`${viewName}: returned unexpectedly short/empty HTML (${html.length} chars)`);
        return;
      }
      if (html.trim().length > 0) {
        renderedViews.push({ viewName, html });
      }
    } catch (err) {
      renderErrors.push(`${viewName}: threw ${err?.message || err}`);
    }
  };

  // 1a. A11y & Error Boundary lifecycle + safeRender recovery
  try {
    assert.equal(typeof a11yMod.prefersReducedMotion(), 'boolean');
    a11yMod.initA11yAndErrorBoundary(ctx);
    a11yMod.initA11yAndErrorBoundary(ctx); // Idempotency check
    assert.equal(globalThis.document.documentElement.getAttribute('data-reduced-motion'), 'false');

    ui.lastError = 'Simulated render failure for recovery audit';
    captureRender('a11y:error-banner', () => a11yMod.renderErrorBanner(ctx));

    // safeRender must catch thrown errors and produce zero-dependency recovery UI
    const ok = a11yMod.safeRender(() => { throw new Error('Boom in renderApp'); }, appRootEl, ctx);
    assert.equal(ok, false);
    assert.ok(appRootEl.innerHTML.includes('data-action="recover-app"'), 'safeRender fallback must include recover-app button');
    renderedViews.push({ viewName: 'a11y:safeRender-fallback', html: appRootEl.innerHTML });

    // Test handleA11yAction recovery clears overlays and resets to today
    ui.sheet = { type: 'settings' };
    ui.lightbox = { url: '/x.png' };
    ui.studyOpen = true;
    ui.quizOpen = true;
    ui.speakingOpen = true;
    ui.morphemeOpen = true;
    ui.tab = 'curve';
    assert.equal(a11yMod.handleA11yAction('recover-app', null, ctx), true);
    assert.equal(ui.lastError, null);
    assert.equal(ui.sheet, null);
    assert.equal(ui.lightbox, null);
    assert.equal(ui.studyOpen, false);
    assert.equal(ui.quizOpen, false);
    assert.equal(ui.speakingOpen, false);
    assert.equal(ui.morphemeOpen, false);
    assert.equal(ui.tab, 'today');

    ui.lastError = 'Dismiss me';
    assert.equal(a11yMod.handleA11yAction('dismiss-error', null, ctx), true);
    assert.equal(ui.lastError, null);
    assert.equal(a11yMod.renderErrorBanner(ctx), '');
  } catch (err) {
    renderErrors.push(`a11y-perf lifecycle: ${err?.message || err}`);
  }

  // 1b. UI Kit helpers & 4 themes
  for (const theme of ['sunlight', 'coral', 'paper', 'aurora']) {
    try { uiKitMod.applyTheme(theme); } catch (err) { renderErrors.push(`applyTheme(${theme}): ${err.message}`); }
  }
  const sampleWord = Object.values(state.deckWords)[0];
  captureRender('ui-kit:morphemes', () => uiKitMod.renderMorphemes(sampleWord));
  captureRender('ui-kit:progress-ring', () => uiKitMod.renderProgressRing(5, 12, 4));
  captureRender('ui-kit:bottom-sheet', () => uiKitMod.renderBottomSheetFrame('<div>Sheet body</div>'));
  captureRender('ui-kit:busy-overlay', () => uiKitMod.renderBusyOverlay('AI 正在思考…', '请稍候'));

  // 1c. Mascot & Onboarding screens (steps 0..2)
  for (const mood of ['welcome', 'celebrate', 'encourage', 'thinking']) {
    captureRender(`mascot:${mood}`, () => mascotMod.renderMascot(mood), { allowEmptyStub: true });
  }
  state.onboardingDone = false;
  for (const step of [0, 1, 2]) {
    ui.onboardingStep = step;
    captureRender(`onboarding:step-${step}`, () => mascotMod.renderOnboarding(ctx), { allowEmptyStub: true });
  }
  state.onboardingDone = true;

  // 1d. Today tab
  ui.tab = 'today';
  captureRender('tab:today', () => todayMod.renderTodayTab(ctx));

  // 1e. Reader tab (normal, bilingual, show-all, shadowing active)
  ui.tab = 'read';
  ui.readerHideLow = true;
  ui.readerBilingual = false;
  captureRender('tab:read:default', () => readerMod.renderReadTab(ctx));
  ui.readerHideLow = false;
  ui.readerBilingual = true;
  ui.shadowingActive = true;
  ui.shadowingIdx = 0;
  captureRender('tab:read:bilingual-shadowing', () => readerMod.renderReadTab(ctx));
  ui.shadowingActive = false;
  ui.shadowingIdx = -1;
  ui.readerBilingual = false;

  // 1f. Etymology Tree tab (roots & chunks sub-tabs)
  ui.tab = 'tree';
  ui.treeSub = 'roots';
  captureRender('tab:tree:roots', () => treeMod.renderTreeTab(ctx));
  ui.treeSub = 'chunks';
  captureRender('tab:tree:chunks', () => treeMod.renderTreeTab(ctx));

  // 1g. Curve tab (chart, ledger, gallery, output)
  ui.tab = 'curve';
  for (const sub of ['chart', 'ledger', 'gallery', 'output']) {
    ui.curveSub = sub;
    captureRender(`tab:curve:${sub}`, () => curveMod.renderCurveTab(ctx));
  }

  // 1h. Output studio with simulated AI review
  ui.outputText = 'Quiet mornings are conducive to sustained introspection.';
  ui.outputReview = {
    score: 90,
    cefr: 'C1',
    praise: '准确运用了目标语块与词根词！',
    fixes: [{ original: 'Quiet mornings', improved: 'Uninterrupted early mornings', reason: '更具外刊张力' }],
    polished: 'Uninterrupted early mornings are remarkably conducive to sustained introspection.',
    nativeTip: '可用 remarkably 修饰 conducive 提升学术语气。'
  };
  captureRender('feature:output-studio-reviewed', () => quizOutputMod.renderOutputStudio(ctx));
  ui.outputReview = null;

  // 1i. Study Deck modes (mixed, cloze, etymology, chunk, spelling — front, back tabs & complete)
  for (const mode of ['mixed', 'cloze', 'etymology', 'chunk', 'spelling']) {
    studyMod.startStudy(ctx, mode, 'all');
    ui.fcFlipped = false;
    captureRender(`study:${mode}:front`, () => studyMod.renderStudyScreen(ctx));
    ui.fcFlipped = true;
    for (const backTab of ['core', 'family', 'nuance']) {
      ui.fcBackTab = backTab;
      captureRender(`study:${mode}:back-${backTab}`, () => studyMod.renderStudyScreen(ctx));
    }
  }
  // Completion screen
  ui.fcIndex = ui.fcQueue.length;
  captureRender('study:complete', () => studyMod.renderStudyScreen(ctx));
  ui.studyOpen = false;

  // 1j. Quiz & Morpheme screen (loading, active unanswered, answered, completed, morpheme)
  ui.quizOpen = true;
  ui.quizLoading = true;
  captureRender('quiz:loading', () => quizOutputMod.renderQuizScreen(ctx));
  ui.quizLoading = false;
  ui.quizTitle = '词根与 Chunk 专项演练';
  ui.quizQuestions = [
    {
      id: 'q1',
      type: 'root_build',
      tag: '词根推义',
      targetWord: 'introspection',
      stem: 'Sustained _____ helps thinkers detect hidden assumptions.',
      hint: 'intro-(向内) + spect(看)',
      options: ['introspection', 'proliferate', 'exacerbate', 'mitigate'],
      answerIndex: 0,
      explanation: 'intro- + spect 表示向内审视，即内省。'
    }
  ];
  ui.quizIdx = 0;
  ui.quizSelected = null;
  captureRender('quiz:active', () => quizOutputMod.renderQuizScreen(ctx));
  ui.quizSelected = 0;
  captureRender('quiz:answered', () => quizOutputMod.renderQuizScreen(ctx));
  ui.quizIdx = 1;
  captureRender('quiz:complete', () => quizOutputMod.renderQuizScreen(ctx));
  ui.quizOpen = false;

  // Morpheme builder mode (if implemented post-merge)
  ui.morphemeOpen = true;
  ui.morphemeBank = [
    { word: 'introspection', zh: '内省', parts: [{ t: 'intro-', m: '向内' }, { t: 'spect', m: '看', root: true }, { t: '-ion', m: '名词' }] }
  ];
  ui.morphemeIdx = 0;
  ui.morphemePool = [{ t: 'intro-', m: '向内' }, { t: 'spect', m: '看', root: true }, { t: '-ion', m: '名词' }];
  ui.morphemePicked = [];
  captureRender('quiz:morpheme', () => quizOutputMod.renderQuizScreen(ctx));
  ui.morphemeOpen = false;

  // 1k. Speaking Coach & Story Radio modes
  speakingMod.openSpeakingCoach(ctx, 'roleplay');
  captureRender('speaking:roleplay', () => speakingMod.renderSpeakingScreen(ctx), { allowEmptyStub: true });
  speakingMod.openSpeakingCoach(ctx, 'radio');
  captureRender('speaking:radio', () => speakingMod.renderSpeakingScreen(ctx), { allowEmptyStub: true });
  ui.speakingOpen = false;

  recordAudit(
    `Audit 1 — Zero-Crash Render Coverage (${renderedViews.length} rendered views verified)`,
    renderErrors.length === 0,
    renderErrors
  );

  // ==========================================================================
  // AUDIT 2: Zero Dead-Link `data-action` Check (Static + Rendered)
  // ==========================================================================
  const jsFiles = collectFilesRecursive(PUBLIC_JS_DIR, ['.js', '.mjs']);
  const emittedMap = new Map(); // action -> Set<source>
  const handledActions = new Set();
  const handledPrefixes = [];

  for (const filePath of jsFiles) {
    const rel = path.relative(ROOT_DIR, filePath);
    const content = fs.readFileSync(filePath, 'utf8');

    // Collect emitted data-action="..."
    const actionsInFile = extractActionsFromHtml(content);
    for (const act of actionsInFile) {
      if (!emittedMap.has(act)) emittedMap.set(act, new Set());
      emittedMap.get(act).add(rel);
    }

    // Collect handled actions across app.js, features/*.js, and core/a11y-perf.js
    if (
      rel === 'public/js/app.js' ||
      rel.startsWith('public/js/features/') ||
      rel === 'public/js/core/a11y-perf.js'
    ) {
      const { handled, prefixes } = extractHandledActionsFromSource(content);
      handled.forEach(a => handledActions.add(a));
      prefixes.forEach(p => handledPrefixes.push(p));
    }
  }

  // Also check all dynamically rendered HTML views
  for (const { viewName, html } of renderedViews) {
    for (const act of extractActionsFromHtml(html)) {
      if (!emittedMap.has(act)) emittedMap.set(act, new Set());
      emittedMap.get(act).add(`rendered:${viewName}`);
    }
  }

  const deadActions = [];
  for (const [act, sources] of Array.from(emittedMap.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const isHandled =
      handledActions.has(act) ||
      handledPrefixes.some(prefix => act.startsWith(prefix));
    if (!isHandled) {
      deadActions.push(`data-action="${act}" emitted in [${Array.from(sources).join(', ')}] has NO handler`);
    }
  }

  recordAudit(
    `Audit 2 — Zero Dead-Link data-action Check (${emittedMap.size} emitted actions vs ${handledActions.size} handlers)`,
    deadActions.length === 0,
    deadActions
  );

  // ==========================================================================
  // AUDIT 3: Minimum Font Size >= 12px Audit (Source JS + Rendered HTML)
  // ==========================================================================
  const fontViolations = [];
  for (const filePath of jsFiles) {
    const rel = path.relative(ROOT_DIR, filePath);
    const content = fs.readFileSync(filePath, 'utf8');
    const found = findSub12pxViolationsInText(content, rel);
    for (const v of found) {
      fontViolations.push(`${v.source}:${v.line} — forbidden micro-font "${v.match}" (${v.kind})`);
    }
  }

  for (const { viewName, html } of renderedViews) {
    const found = findSub12pxViolationsInText(html, `rendered:${viewName}`);
    for (const v of found) {
      fontViolations.push(`${v.source} — forbidden micro-font "${v.match}" (${v.kind})`);
    }
  }

  recordAudit(
    'Audit 3 — Minimum Font Size >= 12px Audit (no sub-12px Tailwind/SVG/CSS font sizes)',
    fontViolations.length === 0,
    fontViolations
  );

  // ==========================================================================
  // AUDIT 4: Security & Secret Hygiene Check
  // ==========================================================================
  const securityFiles = [
    ...collectFilesRecursive(PUBLIC_DIR, ['.js', '.mjs', '.html', '.css', '.json']),
    ...collectFilesRecursive(BACKEND_DIR, ['.js', '.mjs', '.json']),
    path.join(ROOT_DIR, 'server.mjs')
  ].filter(fp => fs.existsSync(fp));

  const secretViolations = [];
  const keyRe = /\bsk-[A-Za-z0-9_-]{12,}\b/g;

  for (const filePath of securityFiles) {
    const rel = path.relative(ROOT_DIR, filePath);
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      keyRe.lastIndex = 0;
      const m = keyRe.exec(line);
      if (m) {
        secretViolations.push(`${rel}:${idx + 1} — detected potential API key literal (${m[0].slice(0, 7)}...)`);
      }
    });
  }

  recordAudit(
    `Audit 4 — Security & Hygiene Check (${securityFiles.length} files scanned, zero leaked sk- keys)`,
    secretViolations.length === 0,
    secretViolations
  );

  // Summary
  console.log('\n--- E2E UI Audit Summary ---');
  console.log(`  Audits Passed : ${auditResults.filter(r => r.ok).length} / ${auditResults.length}`);
  console.log(`  Views Rendered: ${renderedViews.length}`);
  console.log(`  Actions Audited: ${emittedMap.size}`);

  if (totalFailures > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('E2E UI Audit crashed:', err);
  process.exit(1);
});

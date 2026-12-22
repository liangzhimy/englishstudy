import { BASIC_STOP_WORDS, DEFAULT_ROOTS, DEFAULT_WORDS, DEFAULT_CHUNKS, SAMPLE_PASSAGES } from './data-seed.js';
import { HOUR_MS, DAY_MS, nowMs, isDue } from './srs-fsrs.js';

export const STORAGE_KEY = 'lexiroot_ai_mobile_v6';

export const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const normalizeWord = w => String(w || '').toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');

export function buildInitialState() {
  const t = nowMs();
  const starters = [
    { k: 'introspection', reps: 2, s: 2.0, d: 5.8, lr: t - 2.6 * DAY_MS, nr: t - 4 * HOUR_MS, lapses: 1, src: 'Incessant notifications and algorithmic feeds are rarely conducive to sustained introspection; instead, chasing instant convenience often comes at the expense of deep cognitive stamina.' },
    { k: 'conducive', reps: 1, s: 1.0, d: 5.5, lr: t - 1.3 * DAY_MS, nr: t - 5 * HOUR_MS, lapses: 1, src: 'Incessant notifications and algorithmic feeds are rarely conducive to sustained introspection.' },
    { k: 'proliferate', reps: 1, s: 1.2, d: 5.2, lr: t - 1.4 * DAY_MS, nr: t - 2 * HOUR_MS, lapses: 0, src: 'We live in an era where generative algorithms proliferate at an unprecedented pace.' },
    { k: 'ambivalent', reps: 0, s: 0.6, d: 5.6, lr: t - 15 * HOUR_MS, nr: t - HOUR_MS, lapses: 0, src: 'Yet cognitive scientists remain ambivalent about offloading too much thinking to machines.' },
    { k: 'deconstruct', reps: 1, s: 1.3, d: 4.9, lr: t - 1.4 * DAY_MS, nr: t - 25 * 60000, lapses: 0, src: 'Tenacious learners deconstruct unfamiliar ideas rather than memorizing isolated fragments.' },
    { k: 'exacerbate', reps: 2, s: 4.5, d: 6.0, lr: t - 2.0 * DAY_MS, nr: t + 2.5 * DAY_MS, lapses: 0, src: 'Protracted delays only exacerbate existing vulnerabilities rather than solving them.' },
    { k: 'mitigate', reps: 3, s: 9.0, d: 4.5, lr: t - 2.5 * DAY_MS, nr: t + 6.5 * DAY_MS, lapses: 0, src: 'Urban tree canopies substantially mitigate extreme heat waves.' },
    { k: 'resilient', reps: 4, s: 18.0, d: 3.8, lr: t - 3.0 * DAY_MS, nr: t + 15 * DAY_MS, lapses: 0, src: 'Biodiverse ecosystems are markedly more resilient to climate swings.' }
  ];
  const deckWords = {};
  starters.forEach(sw => {
    const b = DEFAULT_WORDS[sw.k];
    if (b) deckWords[sw.k] = { ...b, reps: sw.reps, stability: sw.s, difficulty: sw.d, ease: 2.5, lastReviewed: sw.lr, nextReview: sw.nr, lapses: sw.lapses, sourceSentence: sw.src };
  });
  const deckChunks = {};
  DEFAULT_CHUNKS.forEach((c, i) => {
    deckChunks[c.id] = { ...c, reps: i < 2 ? 0 : i, stability: i < 2 ? 0.8 : i * 2.4, difficulty: 5.0, ease: 2.5, lastReviewed: t - (i < 2 ? 1.1 : 1.4) * DAY_MS, nextReview: i < 2 ? t - 2 * HOUR_MS : t + i * DAY_MS };
  });
  const history = {};
  [9, 14, 12, 0, 16, 20, 11, 15, 19, 22, 13, 17, 21, 8, 15, 10, 0, 14, 18, 12, 16, 20, 11, 19, 22, 13, 17].forEach((v, idx) => {
    history[new Date(t - (27 - idx) * DAY_MS).toISOString().slice(0, 10)] = v;
  });
  history[new Date(t).toISOString().slice(0, 10)] = 4;

  return {
    rootsDb: JSON.parse(JSON.stringify(DEFAULT_ROOTS)),
    wordsDb: JSON.parse(JSON.stringify(DEFAULT_WORDS)),
    chunksDb: JSON.parse(JSON.stringify(DEFAULT_CHUNKS)),
    deckWords,
    deckChunks,
    deckPatterns: [
      { id: 'pat_far_from', name: 'Far from + V-ing, Subject + Verb', tag: '先破后立', template: 'Far from [common myth], [Subject] actively [true insight].', why: '先干脆否定常见误解再亮核心观点。', prompt: '用 Far from ... 写一句关于记忆方法的句子：', sourceSentence: 'Far from being a passive warehouse, human memory actively reconstructs knowledge each time we struggle to retrieve it.', reps: 0, stability: 1.0, difficulty: 5.0, ease: 2.5, lastReviewed: t - DAY_MS, nextReview: t - HOUR_MS }
    ],
    knownWords: ['algorithms', 'scientists', 'machines', 'warehouse', 'convenience'],
    passages: SAMPLE_PASSAGES.map((p, i) => ({ ...p, importedAt: t - (i + 1) * DAY_MS, aiResult: null })),
    images: {},
    history,
    xp: 480,
    dailyGoal: 12,
    onboardingDone: true,
    streakFreezes: 2,
    streakFreezeUsedDates: [],
    unlockedBadges: [],
    speakingSessions: 0,
    passageTranslations: {},
    storyRadioCache: {},
    outputDrafts: [],
    settings: {
      theme: 'sunlight', // 'sunlight' | 'coral' | 'paper' | 'aurora'
      soundEnabled: true,
      fontSize: 'md', // 'sm' | 'md' | 'lg'
      difficultyThreshold: 'B2',
      voiceAccent: 'en-US',
      voiceRate: 1.0,
      autoPlayAudio: false,
      imagePolicy: 'pain_point',
      apiBase: ''
    }
  };
}

function hydrateState(loaded) {
  const base = buildInitialState();
  const merged = {
    ...base,
    ...loaded,
    settings: {
      ...base.settings,
      ...(loaded.settings || {})
    }
  };
  // Migrate legacy v2 themes cleanly to v3 equivalents
  if (merged.settings.theme === 'light') merged.settings.theme = 'sunlight';
  if (merged.settings.theme === 'dark') merged.settings.theme = 'aurora';
  if (!['sunlight', 'coral', 'paper', 'aurora'].includes(merged.settings.theme)) {
    merged.settings.theme = 'sunlight';
  }
  if (typeof merged.settings.soundEnabled !== 'boolean') merged.settings.soundEnabled = true;
  if (typeof merged.onboardingDone !== 'boolean') merged.onboardingDone = true;
  if (!Number.isFinite(Number(merged.streakFreezes))) merged.streakFreezes = 2;
  if (!Array.isArray(merged.streakFreezeUsedDates)) merged.streakFreezeUsedDates = [];
  if (!Array.isArray(merged.unlockedBadges)) merged.unlockedBadges = [];
  if (!merged.passageTranslations || typeof merged.passageTranslations !== 'object') merged.passageTranslations = {};
  if (!merged.storyRadioCache || typeof merged.storyRadioCache !== 'object') merged.storyRadioCache = {};
  return merged;
}

function loadInitial() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    const p = raw ? JSON.parse(raw) : null;
    return (p && p.deckWords && p.rootsDb) ? hydrateState(p) : buildInitialState();
  } catch {
    return buildInitialState();
  }
}

export const state = loadInitial();

export function saveState() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {}
}

export function resetState() {
  const fresh = buildInitialState();
  Object.keys(state).forEach(k => delete state[k]);
  Object.assign(state, fresh);
  saveState();
}

export const ui = {
  tab: 'today',
  onboardingStep: 0,
  mascotMood: 'welcome',
  mascotMessage: '',
  // Vertical Swipe Feed ("刷" main screen) state
  feedFilter: 'all', // 'all' | 'passage' | 'challenge' | 'audio'
  feedPassageId: null,
  feedDeck: [],
  feedActiveIdx: 0,
  feedCardStates: {},
  feedCombo: 0,
  feedRecentMissed: [],
  feedScrollPending: null,
  // Reader ("读") state
  activePassageId: state.passages[0]?.id || 'p_cognition',
  readerHideLow: true,
  readerBilingual: false,
  readerTranslating: false,
  shadowingActive: false,
  shadowingIdx: -1,
  shadowingLoop: false,
  micActiveIdx: -1,
  micTranscript: '',
  micScores: {},
  // Garden ("树") state
  gardenSub: 'roots', // 'roots' | 'chunks' | 'curve' | 'gallery'
  treeSub: 'roots',
  selectedRootId: 'spect',
  rootQuery: '',
  chunkQuery: '',
  chunkReg: '全部',
  chunkCloze: false,
  flippedChunks: {},
  curveSub: 'chart',
  ledgerFilter: 'all',
  lightbox: null,
  outputTargets: [],
  outputChunkTargets: [],
  outputText: '',
  outputReview: null,
  outputLoading: false,
  sheet: null,
  importMode: 'text', // 'text' | 'url'
  importTitle: '',
  importText: '',
  importUrl: '',
  settingsTab: 'image',
  studyOpen: false,
  fcMode: 'mixed',
  fcFilter: 'due',
  fcQueue: [],
  fcIndex: 0,
  fcFlipped: false,
  fcBackTab: 'core',
  fcTyped: '',
  fcCheck: null,
  fcDone: 0,
  fcGood: 0,
  fcCombo: 0,
  fcMaxCombo: 0,
  quizOpen: false,
  quizFocus: 'mixed',
  quizTitle: '',
  quizQuestions: [],
  quizIdx: 0,
  quizSelected: null,
  quizScore: 0,
  quizLoading: false,
  morphemeOpen: false,
  morphemeIdx: 0,
  morphemeBank: [],
  morphemePool: [],
  morphemePicked: [],
  morphemeResult: null,
  morphemeScore: 0,
  speakingOpen: false,
  speakingMode: 'roleplay', // 'roleplay' | 'radio'
  speakingScenario: 'coffee_chat',
  speakingTargetWords: [],
  speakingTargetChunks: [],
  speakingMessages: [],
  speakingInput: '',
  speakingLoading: false,
  speakingListening: false,
  storyRadio: null,
  storyRadioLoading: false,
  storyRadioPlaying: false,
  storyRadioSentenceIdx: -1,
  storyRadioRate: 1.0,
  lastError: null
};

let toastTimer = null;
export function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

export function speakText(text, opts = {}) {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = opts.lang || state.settings.voiceAccent || 'en-US';
    u.rate = opts.rate || state.settings.voiceRate || 1.0;
    const v = window.speechSynthesis.getVoices().find(x => x.lang && x.lang.startsWith(u.lang));
    if (v) u.voice = v;
    if (opts.onend) u.onend = opts.onend;
    if (opts.onerror) u.onerror = opts.onerror;
    window.speechSynthesis.speak(u);
  } catch {}
}

export const getTodayCount = () => state.history[new Date(nowMs()).toISOString().slice(0, 10)] || 0;

export function recordTodayReview(xpDelta = 15) {
  const d = new Date(nowMs()).toISOString().slice(0, 10);
  state.history[d] = (state.history[d] || 0) + 1;
  state.xp = (state.xp || 0) + xpDelta;
}

export function getDueItems() {
  return [
    ...Object.values(state.deckWords).filter(w => isDue(w)).map(w => ({ kind: 'word', id: w.word, item: w })),
    ...Object.values(state.deckChunks).filter(c => isDue(c)).map(c => ({ kind: 'chunk', id: c.id, item: c })),
    ...state.deckPatterns.filter(p => isDue(p)).map(p => ({ kind: 'pattern', id: p.id, item: p }))
  ].sort((a, b) => (a.item.nextReview || 0) - (b.item.nextReview || 0));
}

export function getWordsForRoot(rootId) {
  const map = new Map();
  const r = state.rootsDb[rootId];
  if (r && r.derivatives) {
    r.derivatives.forEach(wk => {
      const base = state.deckWords[wk] || state.wordsDb[wk];
      if (base) map.set(wk, { ...base, inDeck: !!state.deckWords[wk] });
    });
  }
  Object.values(state.wordsDb).forEach(w => { if (w.rootId === rootId && !map.has(w.word)) map.set(w.word, { ...w, inDeck: !!state.deckWords[w.word] }); });
  Object.values(state.deckWords).forEach(w => { if (w.rootId === rootId) map.set(w.word, { ...w, inDeck: true }); });
  return Array.from(map.values());
}

export function findWord(wordKey) {
  return state.deckWords[wordKey] || state.wordsDb[wordKey] || { word: wordKey, ipa: '', pos: '', level: 'C1', rootId: 'spect', formula: wordKey, zh: '待 AI 解析', en: '', usage: '', examples: [], synonyms: [], antonyms: [] };
}

export function getCachedImage(kind, target) {
  if (!target) return null;
  const k = `${kind}:${String(target).toLowerCase()}`;
  return state.images[k] || null;
}

export function localAnalyzePassage(text) {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  const sentences = cleaned ? (cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned]).map(s => s.trim()).filter(Boolean) : [];
  const knownSet = new Set(state.knownWords.map(w => w.toLowerCase()));
  const wordsMap = new Map(), chunksMap = new Map(), analyzed = [];

  sentences.forEach((sent, idx) => {
    const sWords = [], sChunks = [];
    state.chunksDb.forEach(ch => {
      try {
        const re = ch.patternStr ? new RegExp(ch.patternStr, 'i') : new RegExp(ch.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const m = sent.match(re);
        if (m) {
          sChunks.push({ id: ch.id, match: m[0], chunk: ch });
          if (!chunksMap.has(ch.id)) chunksMap.set(ch.id, { ...ch, matchedText: m[0], sourceSentence: sent });
        }
      } catch {}
    });
    const tokens = sent.match(/[A-Za-z][A-Za-z'-]{2,}/g) || [];
    tokens.forEach(tok => {
      const clean = normalizeWord(tok);
      if (!clean || clean.length < 4 || BASIC_STOP_WORDS.has(clean) || knownSet.has(clean)) return;
      const entry = state.wordsDb[clean] || state.wordsDb[clean.replace(/s$/, '')] || state.wordsDb[clean.replace(/ed$/, '')];
      if (entry) {
        sWords.push({ token: tok, key: entry.word });
        if (!wordsMap.has(entry.word)) wordsMap.set(entry.word, { ...entry, sourceSentence: sent });
      }
    });
    analyzed.push({ idx, text: sent, words: sWords, chunks: sChunks, isLowValue: sWords.length === 0 && sChunks.length === 0 });
  });
  return { sentences: analyzed, words: Array.from(wordsMap.values()), chunks: Array.from(chunksMap.values()), patterns: [] };
}

export function getPassageViewData(passage) {
  if (!passage) return { sentences: [], words: [], chunks: [], patterns: [], isAI: false };
  if (passage.aiResult) {
    const cleaned = (passage.text || '').replace(/\s+/g, ' ').trim();
    const rawSents = cleaned ? (cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned]).map(s => s.trim()).filter(Boolean) : [];
    const lowSet = new Set(passage.aiResult.lowValueIndices || []);
    const words = passage.aiResult.words || [];
    const chunks = passage.aiResult.chunks || [];
    const sentences = rawSents.map((sent, idx) => {
      const sWords = [];
      words.forEach(w => {
        const stem = w.word.slice(0, Math.max(4, w.word.length - 2));
        const m = sent.match(new RegExp(`\\b(${stem}[a-z]*)\\b`, 'i'));
        if (m) sWords.push({ token: m[1], key: w.word });
      });
      const sChunks = [];
      chunks.forEach(c => {
        const needle = c.matchedText || c.phrase;
        if (needle && sent.toLowerCase().includes(needle.toLowerCase())) sChunks.push({ id: c.id, match: needle, chunk: c });
      });
      return { idx, text: sent, words: sWords, chunks: sChunks, isLowValue: lowSet.has(idx) || (sWords.length === 0 && sChunks.length === 0) };
    });
    return { sentences, words, chunks, patterns: passage.aiResult.patterns || [], isAI: true };
  }
  return { ...localAnalyzePassage(passage.text), isAI: false };
}

export function mergeAiPassageResult(passage, aiRes) {
  passage.aiResult = aiRes;
  (aiRes.roots || []).forEach(r => {
    if (!r.id) return;
    const ex = state.rootsDb[r.id] || { derivatives: [] };
    state.rootsDb[r.id] = { ...ex, ...r, derivatives: Array.from(new Set([...(ex.derivatives || [])])) };
  });
  (aiRes.words || []).forEach(w => {
    if (!w.word) return;
    const wk = w.word.toLowerCase();
    w.word = wk;
    state.wordsDb[wk] = { ...(state.wordsDb[wk] || {}), ...w };
    if (w.rootId && state.rootsDb[w.rootId]) {
      state.rootsDb[w.rootId].derivatives = Array.from(new Set([...(state.rootsDb[w.rootId].derivatives || []), wk]));
    }
    (w.siblings || []).forEach(sib => {
      const sk = (sib.word || '').toLowerCase();
      if (!sk) return;
      if (!state.wordsDb[sk]) {
        state.wordsDb[sk] = { word: sk, ipa: '', pos: '', level: sib.level || 'C1', rootId: w.rootId, formula: sib.formula || '', zh: sib.zh || '', en: '', usage: '', examples: [], synonyms: [], antonyms: [] };
      }
      if (w.rootId && state.rootsDb[w.rootId]) {
        state.rootsDb[w.rootId].derivatives = Array.from(new Set([...(state.rootsDb[w.rootId].derivatives || []), sk]));
      }
    });
  });
  (aiRes.chunks || []).forEach(c => {
    if (!c.id) c.id = 'chunk_' + normalizeWord(c.phrase || 'x').slice(0, 14) + '_' + Date.now().toString(36);
    if (!state.chunksDb.some(x => x.phrase.toLowerCase() === (c.phrase || '').toLowerCase())) state.chunksDb.unshift(c);
  });
  saveState();
}

// TikTok-Style Full-Screen Vertical Swipe Feed ("刷" Main Screen — Iceberg Architecture)
// Surface: 1 swipe gesture + strictly 1-2 bottom thumb buttons, zero top clutter.
// Depth: FSRS-v4 recommendation engine, implicit 4-tier recall timing, pain-point AI image boomerangs,
//        one-handed morpheme block assembly, 2-choice C1 nuance quizzes, article slicing, and mini story audio.
import { ICONS } from '../core/icons.js';
import {
  esc, getTodayCount, getCachedImage, getPassageViewData,
  recordTodayReview, normalizeWord, findWord, speakText, stopSpeaking,
  buildSynthesizedWord, mergeAiPassageResult
} from '../core/store.js';
import {
  DAY_MS, nowMs, isDue, computeRetention, getStage, applyReview,
  computeStreakWithFreeze, evaluateBadges
} from '../core/srs-fsrs.js';
import { renderMorphemes } from './ui-kit.js';
import {
  CLIENT_STARTER_CARDS,
  DEFAULT_PREP_PRESETS,
  mapPreparedCardsToSlides,
  getActivePrepJob,
  getPendingReadyPack,
  hydratePreparedFeed,
  enqueueBackgroundPrep,
  injectPreparedPackToTop,
  renderUpgradeSlide,
  renderCollocationSlide,
  renderDeconstructSlide,
  renderTrapSlide,
  handlePreparedCardAction
} from './prepared-cards.js';

export { hydratePreparedFeed };

const FEED_FILTER_META = {
  all: { label: '精装混刷', emoji: '✨', desc: '后台精编图文卡（B1–B2 实用优先）+ 抗遗忘复现' },
  mine: { label: '只刷我投喂的', emoji: '📥', desc: '专注强化你自己粘贴或后台定制的专属内容' },
  passage: { label: '文章切片', emoji: '📰', desc: '把当前精读文章切成全屏卡片，3 分钟上滑刷透' },
  challenge: { label: '高能挑战', emoji: '⚡', desc: '纯二选一语境辨析 + 单手词根积木快拼' },
  audio: { label: '听读切片', emoji: '🎧', desc: '外刊金句听读 + 专属 30 秒磨耳朵微故事' }
};

const QUICK_INGEST_SAMPLES = [
  { label: '单词：resilient', text: 'resilient' },
  { label: '句子：职场与习惯', text: 'Instead of waiting for the perfect plan, small daily habits matter far more than occasional bursts of motivation.' },
  { label: '长文：睡眠与记忆', text: 'Sleep is far from a passive shutdown. Deep sleep helps your brain consolidate new memories and stay resilient during stressful weeks. Chronic sleep deprivation can exacerbate fatigue and hurt daily focus.' }
];

const DISTRACTOR_PARTS = [
  { t: 're-', m: '再次/回', role: 'prefix' },
  { t: 'sub-', m: '在下方', role: 'prefix' },
  { t: 'trans-', m: '跨越', role: 'prefix' },
  { t: 'anti-', m: '反对', role: 'prefix' },
  { t: 'pre-', m: '在前', role: 'prefix' },
  { t: 'port', m: '运载', role: 'root' },
  { t: 'dict', m: '说', role: 'root' },
  { t: 'rupt', m: '打破', role: 'root' },
  { t: '-able', m: '可…的', role: 'suffix' },
  { t: '-ment', m: '行为结果', role: 'suffix' },
  { t: '-ity', m: '性质', role: 'suffix' },
  { t: '-ous', m: '充满…的', role: 'suffix' }
];

const MORPH_ROLE_META = {
  prefix: { label: '前缀', color: 'var(--brand-amber, #F59E0B)', cls: 'btn-3d-amber' },
  root: { label: '词根', color: 'var(--brand-emerald, #10B981)', cls: 'btn-3d-emerald' },
  suffix: { label: '后缀', color: 'var(--brand-cobalt, #2563EB)', cls: 'btn-3d-cobalt' }
};

const BUILTIN_SENTENCE_ZH = {
  'We live in an era where generative algorithms proliferate at an unprecedented pace.': '我们正身处一个生成式算法以前所未有的速度激增的时代。',
  'Yet cognitive scientists remain ambivalent about offloading too much thinking to machines.': '然而，认知科学家对于将过多思考任务外包给机器仍抱有矛盾心理。',
  'Far from being a passive warehouse, human memory actively reconstructs knowledge each time we struggle to retrieve it.': '人类记忆远非一座被动的仓库，而是在每次费力提取时主动重构知识。',
  'Incessant notifications and algorithmic feeds are rarely conducive to sustained introspection; instead, chasing instant convenience often comes at the expense of deep cognitive stamina.': '持续不断的消息通知与算法信息流几乎无助于深度内省；追逐即时便利往往以牺牲深度认知耐力为代价。',
  'While smart tools can shed light on complex data, they are no panacea for weak conceptual mastery.': '智能工具固然能阐明复杂数据，但对于薄弱的概念掌握而言，它们绝非万能灵药。',
  'Coastal cities often bear the brunt of extreme climate volatility.': '沿海城市往往首当其冲地承受极端气候波动的冲击。',
  'Yet protracted delays only exacerbate existing vulnerabilities rather than solving them.': '然而，旷日持久的拖延只会加剧既有脆弱性，而无助于真正解决问题。',
  'Investing in resilient grid infrastructure and urban tree canopies can substantially mitigate heat waves.': '投资高韧性电网基础设施与城市树冠层能够显著缓解极端热浪。',
  'Rote memorization stripped of context is largely obsolete in modern learning science.': '脱离语境的机械死记硬背，在现代学习科学中早已过时。',
  'Spaced repetition rests on a pivotal finding: effortful retrieval activates adult neuroplasticity and helps bridge the gap between fleeting working memory and durable mastery.': '间隔重复立足于一项核心发现：费力提取能够激活成人神经可塑性，弥合短暂工作记忆与持久掌握之间的鸿沟。',
  'When readers put unfamiliar terms in perspective by tracing shared Latin roots, hidden links become conspicuous.': '当读者通过追溯共享拉丁词根将陌生词汇置于更宏阔的视角中时，隐蔽的联系便豁然明朗。'
};

let uidSeq = 0;
let activeStoryUid = null;
let activeStoryIdx = -1;
let storySessionId = 0;
let storyTimer = null;
let feedScrollCleanup = null;
let feedKeyCleanup = null;

function nextUid(prefix) {
  uidSeq += 1;
  return `${prefix}_${uidSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

export function stopFeedAudio() {
  storySessionId += 1;
  if (storyTimer) {
    clearTimeout(storyTimer);
    storyTimer = null;
  }
  activeStoryUid = null;
  activeStoryIdx = -1;
  stopSpeaking();
}

function getCardState(ui, uid) {
  if (!ui.feedCardStates || typeof ui.feedCardStates !== 'object') {
    ui.feedCardStates = {};
  }
  if (!ui.feedCardStates[uid]) {
    ui.feedCardStates[uid] = {
      viewedAt: Date.now(),
      revealed: false,
      revealedAt: null,
      rated: false,
      rating: null,
      chosenIdx: null,
      pickedUids: [],
      morphResult: null,
      showZh: false,
      saved: false,
      storyDone: false
    };
  }
  return ui.feedCardStates[uid];
}

function getWordVisual(state, wordObj) {
  if (!wordObj) return { img: null, isRoot: false };
  const wImg = getCachedImage('word', wordObj.word);
  if (wImg) return { img: wImg, isRoot: false };
  const root = wordObj.rootId ? state.rootsDb?.[wordObj.rootId] : null;
  if (root) {
    const rImg = getCachedImage('root', root.id);
    if (rImg) return { img: rImg, isRoot: true };
  }
  return { img: null, isRoot: false };
}

function inferRole(part, idx, rootIdx) {
  if (part.root || part.role === 'root') return 'root';
  if (part.role === 'prefix') return 'prefix';
  if (part.role === 'suffix') return 'suffix';
  const tok = String(part.t || '').trim();
  if (rootIdx >= 0) return idx < rootIdx ? 'prefix' : 'suffix';
  if (tok.endsWith('-') && !tok.startsWith('-')) return 'prefix';
  if (tok.startsWith('-')) return 'suffix';
  return 'root';
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildTwoChoiceQuizCard(wordObj, allWords) {
  const sent = wordObj.sourceSentence || wordObj.examples?.[0]?.en || '';
  const target = wordObj.word || '';
  if (!target) return null;

  // Pick a sharp semantic/antonym distractor so the 2-choice feels genuinely challenging
  const antonymKey = normalizeWord((wordObj.antonyms || [])[0] || '');
  const samePos = allWords.filter(w =>
    w.word !== target && (!wordObj.pos || w.pos === wordObj.pos)
  );
  const distractorObj =
    (antonymKey && allWords.find(w => w.word === antonymKey)) ||
    samePos[Math.floor(Math.random() * samePos.length)] ||
    allWords.find(w => w.word !== target) ||
    { word: 'mitigate', zh: '缓解；减轻' };

  const stem = sent
    ? sent.replace(new RegExp(`\\b${target.slice(0, Math.max(4, target.length - 2)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*\\b`, 'ig'), '_____')
    : `选出最符合「${(wordObj.zh || '').split('；')[0]}」语境的高阶英文词：`;

  const flip = Math.random() > 0.5;
  const options = flip
    ? [
        { label: distractorObj.word, sub: (distractorObj.zh || '').split('；')[0], correct: false },
        { label: target, sub: (wordObj.zh || '').split('；')[0], correct: true }
      ]
    : [
        { label: target, sub: (wordObj.zh || '').split('；')[0], correct: true },
        { label: distractorObj.word, sub: (distractorObj.zh || '').split('；')[0], correct: false }
      ];

  return {
    uid: nextUid('quiz'),
    type: 'quiz',
    wordKey: target,
    tag: '2 秒语境秒辨',
    level: wordObj.level || 'C1',
    stem,
    fullSentence: sent || `${target}: ${wordObj.zh}`,
    clue: wordObj.formula ? `词根线索：${wordObj.formula}` : `提示：${(wordObj.zh || '').split('；')[0]}`,
    options,
    answerIndex: flip ? 1 : 0,
    explanation: `${wordObj.word}（${(wordObj.zh || '').split('；')[0]}）${wordObj.formula ? ` = ${wordObj.formula}` : ''}；干扰项 ${distractorObj.word} 意为「${(distractorObj.zh || '').split('；')[0] || '另一语义'}」。`
  };
}

function buildMorphemeCard(wordObj) {
  const rawParts = Array.isArray(wordObj?.parts) ? wordObj.parts.filter(p => p && p.t) : [];
  if (rawParts.length < 2) return null;
  const rootIdx = rawParts.findIndex(p => p.root || p.role === 'root');
  const parts = rawParts.map((p, idx) => ({
    t: String(p.t).trim(),
    m: String(p.m || '').trim(),
    role: inferRole(p, idx, rootIdx)
  }));
  const used = new Set(parts.map(p => p.t.toLowerCase()));
  const distractorPool = shuffle(DISTRACTOR_PARTS.filter(d => !used.has(d.t.toLowerCase())));
  const distractors = distractorPool.slice(0, parts.length >= 4 ? 1 : 2).map((d, i) => ({
    uid: `mp_d_${i}_${Math.random().toString(36).slice(2, 5)}`,
    t: d.t,
    m: d.m,
    role: d.role
  }));
  const targetTiles = parts.map((p, i) => ({
    uid: `mp_t_${i}_${Math.random().toString(36).slice(2, 5)}`,
    t: p.t,
    m: p.m,
    role: p.role
  }));
  let pool = shuffle([...targetTiles, ...distractors]);
  if (parts.every((p, i) => pool[i] && pool[i].t === p.t) && pool.length > 2) {
    pool = [...pool.slice(1), pool[0]];
  }
  return {
    uid: nextUid('morph'),
    type: 'morpheme',
    wordKey: wordObj.word,
    word: wordObj.word,
    ipa: wordObj.ipa || '',
    pos: wordObj.pos || '',
    level: wordObj.level || 'C1',
    zh: wordObj.zh || '',
    en: wordObj.en || '',
    formula: wordObj.formula || parts.map(p => `${p.t}${p.m ? `(${p.m})` : ''}`).join(' + '),
    example: wordObj.sourceSentence || wordObj.examples?.[0]?.en || '',
    parts,
    pool
  };
}

function buildQuoteCardsFromPassage(passage, state) {
  if (!passage) return [];
  const analysis = getPassageViewData(passage);
  const trans = state.passageTranslations?.[passage.id];
  const richSents = analysis.sentences.filter(s =>
    (s.words && s.words.length > 0) || (s.chunks && s.chunks.length > 0)
  );
  const chosen = (richSents.length > 0 ? richSents : analysis.sentences).slice(0, 5);
  return chosen.map((s, idx) => {
    const primaryWordKey = s.words?.[0]?.key || null;
    const primaryChunk = s.chunks?.[0]?.chunk || null;
    const zh = trans?.sentences?.[s.idx] || BUILTIN_SENTENCE_ZH[s.text] || '';
    return {
      uid: nextUid('quote'),
      type: 'quote',
      passageId: passage.id,
      passageTitle: passage.title,
      category: passage.category || '外刊精读',
      sliceLabel: `切片 ${idx + 1}/${chosen.length}`,
      text: s.text,
      zh,
      words: (s.words || []).map(w => w.key),
      chunks: (s.chunks || []).map(c => c.id),
      primaryWordKey,
      primaryChunkId: primaryChunk?.id || null,
      primaryChunkPhrase: primaryChunk?.phrase || ''
    };
  });
}

function buildMiniStoryCard(state, ui, priorityWords = []) {
  // Prioritize freshly fed words and recent missed words so the learning loop is tightly closed!
  const missedWords = (ui.feedRecentMissed || [])
    .map(wk => state.deckWords?.[wk] || state.wordsDb?.[wk])
    .filter(Boolean);
  const dueWords = Object.values(state.deckWords || {})
    .sort((a, b) => computeRetention(a) - computeRetention(b));
  const fallbackWords = Object.values(state.wordsDb || {});

  const pickedWords = [];
  const seenW = new Set();
  for (const w of [...(priorityWords || []), ...missedWords, ...dueWords, ...fallbackWords]) {
    if (!w?.word || seenW.has(w.word)) continue;
    seenW.add(w.word);
    pickedWords.push(w);
    if (pickedWords.length >= 3) break;
  }

  const pickedChunks = Object.values(state.deckChunks || {}).slice(0, 2);
  if (pickedChunks.length < 2) {
    (state.chunksDb || []).forEach(c => {
      if (pickedChunks.length < 2 && !pickedChunks.some(x => x.id === c.id)) pickedChunks.push(c);
    });
  }

  const w0 = pickedWords[0]?.word || 'introspection';
  const w1 = pickedWords[1]?.word || 'proliferate';
  const w2 = pickedWords[2]?.word || 'resilient';
  const c0 = pickedChunks[0]?.phrase || 'be conducive to';
  const c1 = pickedChunks[1]?.phrase || 'at the expense of';
  const c0Clause = c0.replace(/\+.*$/, '').replace(/^be\s+/i, 'was ').trim();
  const c1Clause = c1.replace(/\+.*$/, '').trim();

  return {
    uid: nextUid('story'),
    type: 'story',
    title: missedWords.length > 0 ? '痛点词专属 · 30秒微故事' : '今日词块 · 30秒磨耳朵',
    subtitle: missedWords.length > 0 ? '刚忘的词已自动织进这段情景故事' : '听完自动为文中词条提升记忆稳定度',
    targetWords: pickedWords.map(w => w.word),
    targetChunks: pickedChunks.map(c => ({ id: c.id, phrase: c.phrase })),
    sentences: [
      {
        en: `Outside the quiet café, digital alerts seemed to ${w1} on every screen along the street.`,
        zh: `安静的咖啡馆窗外，街道每一块屏幕上的数字提醒仿佛都在加速涌现（${w1}）。`
      },
      {
        en: `She realized that chasing instant convenience often comes ${c1Clause} deep focus.`,
        zh: `她意识到，追逐即时便利往往会以牺牲深度专注为代价（${c1}）。`
      },
      {
        en: `That calm ten-minute pause ${c0Clause} genuine ${w0}, leaving her mind noticeably more ${w2}.`,
        zh: `那段平静的十分钟停顿极有助于真正的深度思考（${c0} / ${w0}），让头脑明显更有韧性（${w2}）。`
      }
    ]
  };
}

export function detectIngestKind(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) {
    return { kind: 'empty', emoji: '✨', label: '支持：单词 · 短语 · 句子 · 长文章 · 网页链接' };
  }
  if (/^https?:\/\/\S+$/i.test(txt)) {
    return { kind: 'url', emoji: '🔗', label: '识别为网页链接 · 将抓取正文并拆解注入刷流' };
  }
  const tokens = txt.split(/\s+/).filter(Boolean);
  if (tokens.length === 1 && /^[A-Za-z][A-Za-z'-]{1,32}$/.test(tokens[0])) {
    return { kind: 'word', emoji: '🌿', label: `识别为单词「${tokens[0]}」· 将拆词根并生成强化卡` };
  }
  const sentenceSplits = txt.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [txt];
  if (tokens.length <= 5 && sentenceSplits.length === 1 && !/[.!?]$/.test(txt) && txt.length <= 48) {
    return { kind: 'phrase', emoji: '🌈', label: '识别为地道短语 · 将构建语块联想并加入刷流' };
  }
  if (sentenceSplits.length === 1 && tokens.length <= 28) {
    return { kind: 'sentence', emoji: '💎', label: `识别为精选句子（${tokens.length} 词）· 将提取难词与语块加入刷流` };
  }
  return { kind: 'passage', emoji: '📰', label: `识别为长文语料（${tokens.length} 词）· 将过滤简单词并切片注入刷流` };
}

function buildReinforcementCardsForWords(words, quotes, allWords, sourceLabel, state, ui) {
  const cards = [];
  const maxLen = Math.max(quotes.length, words.length);
  for (let i = 0; i < maxLen; i++) {
    if (quotes[i]) cards.push({ ...quotes[i], isUserFed: true });
    if (words[i]) {
      cards.push({
        uid: nextUid('word'),
        type: 'word',
        wordKey: words[i].word,
        fromPassage: sourceLabel,
        isUserFed: true
      });
      if (i === 0 || i === 2) {
        const qz = buildTwoChoiceQuizCard(words[i], allWords);
        if (qz) cards.push({ ...qz, isUserFed: true });
      }
      if (i === 0 || i === 1) {
        const mp = buildMorphemeCard(words[i]);
        if (mp) cards.push({ ...mp, isUserFed: true });
      }
    }
  }
  if (words.length >= 2) {
    const story = buildMiniStoryCard(state, ui, words);
    if (story) cards.push({ ...story, title: '刚投喂内容 · 30秒串联听读', subtitle: '把你刚才拆出的核心词织进一段微故事' });
  }
  return cards;
}

export async function ingestUserSourceToFeed(ctx, rawInput) {
  const { state, ui, aiStatus } = ctx;
  const txt = String(rawInput || '').trim();
  const detected = detectIngestKind(txt);
  if (detected.kind === 'empty') {
    ctx.showToast('请先粘贴英文单词、句子、文章或链接');
    return false;
  }

  stopFeedAudio();
  const now = nowMs();
  const allWordsSnapshot = [
    ...Object.values(state.deckWords || {}),
    ...Object.values(state.wordsDb || {})
  ];

  // 1. URL -> fetch readable text first, then decompose as passage
  if (detected.kind === 'url') {
    if (!aiStatus.online) {
      ctx.showToast('当前离线，无法抓取网页链接，请直接粘贴文章正文');
      return false;
    }
    ui.sheet = null;
    aiStatus.busyMsg = '正在抓取网页正文并拆解记忆卡片…';
    ctx.render();
    try {
      const res = await ctx.apiPost('/api/ai/fetch-url', { url: txt });
      aiStatus.busyMsg = '';
      if (!res?.text || res.text.trim().length < 10) {
        throw new Error('未能提取到有效英文正文');
      }
      ui.importTitle = res.title || '';
      return await ingestUserSourceToFeed(ctx, res.text);
    } catch (err) {
      aiStatus.busyMsg = '';
      ctx.showToast(`网页抓取失败：${err.message}`);
      ctx.render();
      return false;
    }
  }

  // 2. Single Word -> AI root expansion (or local morpheme parse) -> top-of-feed bundle
  if (detected.kind === 'word') {
    const wk = normalizeWord(txt);
    ui.sheet = null;
    let targetWord = null;

    if (aiStatus.online) {
      aiStatus.busyMsg = `AI 正在拆解「${wk}」的词根与例句…`;
      ctx.render();
      try {
        const res = await ctx.apiPost('/api/ai/expand-root', { query: wk });
        const rootObj = res?.root;
        const incomingWords = Array.isArray(res?.words) ? res.words : [];
        const rootId = normalizeWord(rootObj?.id || rootObj?.root || wk) || wk;
        if (rootObj) {
          const ex = state.rootsDb[rootId] || { derivatives: [] };
          const dSet = new Set(ex.derivatives || []);
          incomingWords.forEach(w => { if (w?.word) dSet.add(String(w.word).toLowerCase()); });
          state.rootsDb[rootId] = { ...ex, ...rootObj, id: rootId, derivatives: Array.from(dSet) };
        }
        incomingWords.forEach(w => {
          if (!w?.word) return;
          const k = String(w.word).toLowerCase().trim();
          state.wordsDb[k] = { ...(state.wordsDb[k] || {}), ...w, word: k, rootId };
          if (k === wk) targetWord = state.wordsDb[k];
        });
        if (!targetWord && incomingWords[0]) {
          targetWord = state.wordsDb[String(incomingWords[0].word).toLowerCase()];
        }
      } catch {
        // Fallback to local morpheme synthesizer cleanly
      } finally {
        aiStatus.busyMsg = '';
      }
    }

    if (!targetWord) {
      targetWord = buildSynthesizedWord(wk, '');
    }
    if (!targetWord) {
      ctx.showToast('请输入有效的英文单词');
      return false;
    }

    state.wordsDb[targetWord.word] = { ...(state.wordsDb[targetWord.word] || {}), ...targetWord };
    state.deckWords[targetWord.word] = {
      ...(state.deckWords[targetWord.word] || {}),
      ...targetWord,
      reps: state.deckWords[targetWord.word]?.reps || 0,
      stability: state.deckWords[targetWord.word]?.stability || 0.6,
      difficulty: state.deckWords[targetWord.word]?.difficulty || 5.2,
      ease: state.deckWords[targetWord.word]?.ease || 2.5,
      lastReviewed: now,
      nextReview: now,
      lapses: state.deckWords[targetWord.word]?.lapses || 0,
      userFed: true,
      fedAt: now
    };

    const injected = buildReinforcementCardsForWords(
      [state.deckWords[targetWord.word]],
      [],
      [state.deckWords[targetWord.word], ...allWordsSnapshot],
      '我的投喂单词',
      state,
      ui
    );
    ui.feedDeck = [...injected, ...(ui.feedDeck || [])];
    ui.feedActiveIdx = 0;
    ui.feedScrollPending = 0;
    ui.tab = 'today';
    ui.importText = '';
    ui.importTitle = '';
    ctx.saveState();
    ctx.playSound?.('correct');
    ctx.showToast(`已拆解「${targetWord.word}」并生成 ${injected.length} 张强化卡置顶开刷！`);
    ctx.render();
    return true;
  }

  // 3. Short Phrase -> AI chunk cluster (or local chunk + words) -> top-of-feed bundle
  if (detected.kind === 'phrase') {
    ui.sheet = null;
    let chunkObj = null;

    if (aiStatus.online) {
      aiStatus.busyMsg = `AI 正在构建「${txt}」语块联想簇…`;
      ctx.render();
      try {
        const res = await ctx.apiPost('/api/ai/expand-chunk', { query: txt });
        const raw = res?.chunk || (res?.phrase ? res : null);
        if (raw?.phrase) {
          const cid = raw.id || `chunk_fed_${Date.now().toString(36)}`;
          chunkObj = {
            id: cid,
            phrase: String(raw.phrase).trim(),
            zh: raw.zh || '来自你的投喂短语',
            register: raw.register || '我的投喂',
            example: raw.example || txt,
            exampleZh: raw.exampleZh || '',
            synonyms: Array.isArray(raw.synonyms) ? raw.synonyms : [],
            antonyms: Array.isArray(raw.antonyms) ? raw.antonyms : [],
            cousins: Array.isArray(raw.cousins) ? raw.cousins : []
          };
        }
      } catch {
        // Fallback locally
      } finally {
        aiStatus.busyMsg = '';
      }
    }

    if (!chunkObj) {
      const existing = (state.chunksDb || []).find(c => (c.phrase || '').toLowerCase() === txt.toLowerCase());
      chunkObj = existing || {
        id: `chunk_fed_${Date.now().toString(36)}`,
        phrase: txt,
        zh: '来自你的投喂语块（连接 AI 可拓展同义升级）',
        register: '我的投喂',
        example: txt,
        exampleZh: '',
        synonyms: [],
        antonyms: [],
        cousins: []
      };
    }

    if (!state.chunksDb.some(c => c.id === chunkObj.id)) state.chunksDb.unshift(chunkObj);
    state.deckChunks[chunkObj.id] = {
      ...chunkObj,
      reps: state.deckChunks[chunkObj.id]?.reps || 0,
      stability: state.deckChunks[chunkObj.id]?.stability || 0.8,
      difficulty: 5.0,
      ease: 2.5,
      lastReviewed: now,
      nextReview: now,
      userFed: true,
      fedAt: now
    };

    const quoteCard = {
      uid: nextUid('quote'),
      type: 'quote',
      passageId: null,
      passageTitle: '我的投喂语块',
      category: chunkObj.register || '我的投喂',
      sliceLabel: '📥 我的投喂',
      text: chunkObj.example || chunkObj.phrase,
      zh: chunkObj.exampleZh || chunkObj.zh,
      words: [],
      chunks: [chunkObj.id],
      primaryWordKey: null,
      primaryChunkId: chunkObj.id,
      primaryChunkPhrase: chunkObj.phrase,
      isUserFed: true
    };

    ui.feedDeck = [quoteCard, ...(ui.feedDeck || [])];
    ui.feedActiveIdx = 0;
    ui.feedScrollPending = 0;
    ui.tab = 'today';
    ui.importText = '';
    ui.importTitle = '';
    ctx.saveState();
    ctx.playSound?.('correct');
    ctx.showToast(`已收录语块「${chunkObj.phrase}」并置顶加入刷流！`);
    ctx.render();
    return true;
  }

  // 4. Sentence or Long Article -> Save passage, distill (AI or local morphology), commit all to FSRS, prepend rich card stream to Feed!
  ui.sheet = null;
  const firstLine = txt.split(/[\n.!?]/)[0].trim();
  const autoTitle = (ui.importTitle || '').trim() ||
    (firstLine.length > 34 ? `${firstLine.slice(0, 34)}…` : firstLine) ||
    (detected.kind === 'sentence' ? '我的精选英文句' : '我的投喂长文');

  const pid = `p_${Date.now()}`;
  const np = {
    id: pid,
    title: autoTitle,
    category: detected.kind === 'sentence' ? '📥 我的精选句' : '📥 我的投喂长文',
    text: txt,
    importedAt: now,
    userFed: true,
    aiResult: null
  };
  state.passages.unshift(np);
  ui.activePassageId = pid;

  if (aiStatus.online) {
    aiStatus.busyMsg = 'AI 正在从你的文本中拆解核心难词、词根与语块…';
    ctx.render();
    try {
      const aiRes = await ctx.apiPost('/api/ai/analyze', {
        text: txt,
        threshold: state.settings.difficultyThreshold || 'B2',
        knownWords: state.knownWords || []
      });
      mergeAiPassageResult(np, aiRes);
      if (state.settings.imagePolicy === 'top3_import') {
        (aiRes.words || []).slice(0, 3).forEach(w => ctx.maybeAutoTriggerImage?.(w, 'import_top'));
      }
    } catch {
      // Gracefully fall through to upgraded local morphology analyzer
    } finally {
      aiStatus.busyMsg = '';
    }
  }

  const analysis = getPassageViewData(np);
  const extractedWords = analysis.words || [];
  const extractedChunks = analysis.chunks || [];
  const extractedPatterns = analysis.patterns || [];

  extractedWords.forEach(w => {
    const wk = String(w.word || '').toLowerCase();
    if (!wk) return;
    state.wordsDb[wk] = { ...(state.wordsDb[wk] || {}), ...w, word: wk };
    const existing = state.deckWords[wk];
    state.deckWords[wk] = {
      ...(existing || {}),
      ...w,
      word: wk,
      reps: existing?.reps || 0,
      stability: existing?.stability || 0.6,
      difficulty: existing?.difficulty || 5.2,
      ease: existing?.ease || 2.5,
      lastReviewed: now,
      nextReview: now,
      lapses: existing?.lapses || 0,
      userFed: true,
      fedAt: now
    };
  });

  extractedChunks.forEach(c => {
    if (!c?.id) return;
    if (!state.chunksDb.some(x => x.id === c.id)) state.chunksDb.unshift(c);
    state.deckChunks[c.id] = {
      ...(state.deckChunks[c.id] || {}),
      ...c,
      reps: state.deckChunks[c.id]?.reps || 0,
      stability: state.deckChunks[c.id]?.stability || 0.8,
      difficulty: 5.0,
      ease: 2.5,
      lastReviewed: now,
      nextReview: now,
      userFed: true,
      fedAt: now
    };
  });

  extractedPatterns.forEach(pt => {
    if (pt?.id && !state.deckPatterns.some(x => x.id === pt.id)) {
      state.deckPatterns.unshift({ ...pt, reps: 0, stability: 1.0, difficulty: 5.0, ease: 2.5, lastReviewed: now, nextReview: now });
    }
  });

  const quotes = buildQuoteCardsFromPassage(np, state);
  const deckWordsForThis = extractedWords.map(w => state.deckWords[w.word] || w);
  const injected = buildReinforcementCardsForWords(
    deckWordsForThis,
    quotes,
    [...deckWordsForThis, ...allWordsSnapshot],
    np.title,
    state,
    ui
  );

  ui.feedDeck = [...injected, ...(ui.feedDeck || [])];
  ui.feedActiveIdx = 0;
  ui.feedScrollPending = 0;
  ui.feedPassageId = pid;
  ui.tab = 'today';
  ui.importText = '';
  ui.importTitle = '';
  ctx.saveState();
  ctx.playSound?.('correct');
  ctx.showToast(
    `✨ 已拆出 ${extractedWords.length} 个重点词${extractedChunks.length > 0 ? ` + ${extractedChunks.length} 组语块` : ''}，生成 ${injected.length} 张强化卡置顶开刷！`
  );
  ctx.render();
  return true;
}

export function buildFeedBatch(ctx, { filter = null, passageId = null, append = false } = {}) {
  const { state, ui } = ctx;
  const activeFilter = filter || ui.feedFilter || 'all';
  const now = nowMs();

  // Sort user-fed items first, then FSRS due & lowest-retention items!
  const deckWordList = Object.values(state.deckWords || {})
    .sort((a, b) => {
      const fedDiff = (b.userFed ? 1 : 0) - (a.userFed ? 1 : 0);
      if (fedDiff !== 0) return fedDiff;
      if (a.userFed && b.userFed && (b.fedAt || 0) !== (a.fedAt || 0)) {
        return (b.fedAt || 0) - (a.fedAt || 0);
      }
      const dueDiff = (isDue(a, now) ? 0 : 1) - (isDue(b, now) ? 0 : 1);
      if (dueDiff !== 0) return dueDiff;
      return computeRetention(a, now) - computeRetention(b, now);
    });
  const allWords = [
    ...deckWordList,
    ...Object.values(state.wordsDb || {}).filter(w => !state.deckWords?.[w.word])
  ];

  const mutedSet = new Set(state.mutedCardIds || []);
  const batch = [];

  if (activeFilter === 'mine') {
    const fedPacks = (ui.preparedPacks || []).filter(p => p.sourceKind === 'user_fed' || p.sourceKind === 'topic_prep');
    fedPacks.slice(0, 2).forEach(pack => {
      batch.push(...mapPreparedCardsToSlides(pack.cards, pack, mutedSet));
    });
    const myWords = deckWordList.filter(w => w.userFed);
    const myPassages = (state.passages || []).filter(p => p.userFed);
    const myQuotes = myPassages.slice(0, 2).flatMap(p => buildQuoteCardsFromPassage(p, state));
    if (myWords.length > 0 || myQuotes.length > 0) {
      const cards = buildReinforcementCardsForWords(
        myWords.slice(0, 4),
        myQuotes.slice(0, 3),
        allWords,
        '我的投喂语料',
        state,
        ui
      );
      batch.push(...cards);
    }
    if (batch.length === 0) {
      // Friendly starter fallback if user hasn't fed custom content yet
      const fallbackPack = ui.preparedPacks?.[0];
      if (fallbackPack) {
        batch.push(...mapPreparedCardsToSlides(fallbackPack.cards.slice(0, 4), fallbackPack, mutedSet));
      } else {
        batch.push(...mapPreparedCardsToSlides(CLIENT_STARTER_CARDS.slice(0, 4), { id: 'starter_fallback', title: '新手体验包' }, mutedSet).map(c => ({ ...c, isStarterFallback: true })));
      }
    }
  } else if (activeFilter === 'passage') {
    const pid = passageId || ui.feedPassageId || ui.activePassageId || state.passages?.[0]?.id;
    const passage = (state.passages || []).find(p => p.id === pid) || state.passages?.[0];
    if (passage) {
      ui.feedPassageId = passage.id;
      const analysis = getPassageViewData(passage);
      const quotes = buildQuoteCardsFromPassage(passage, state);
      const pWords = analysis.words || [];
      const cards = buildReinforcementCardsForWords(pWords, quotes, allWords, passage.title, state, ui);
      batch.push(...cards);
    }
  } else if (activeFilter === 'challenge') {
    const starterTraps = ((ui.preparedPacks || []).flatMap(p => p.cards || []).filter(c => c.type === 'trap' && !mutedSet.has(c.id)));
    if (starterTraps.length > 0 && !append) {
      batch.push(...mapPreparedCardsToSlides(starterTraps.slice(0, 3), { id: 'traps', title: '高频易混坑' }, mutedSet));
    }
    const pool = append ? shuffle(allWords) : allWords;
    pool.slice(0, 5).forEach((w, idx) => {
      if (idx % 2 === 0) {
        const qz = buildTwoChoiceQuizCard(w, allWords);
        if (qz) batch.push(qz);
      } else {
        const mp = buildMorphemeCard(w);
        if (mp) batch.push(mp);
        else {
          const qz = buildTwoChoiceQuizCard(w, allWords);
          if (qz) batch.push(qz);
        }
      }
    });
  } else if (activeFilter === 'audio') {
    batch.push(buildMiniStoryCard(state, ui));
    (state.passages || []).slice(0, 2).forEach(p => {
      buildQuoteCardsFromPassage(p, state).slice(0, 3).forEach(q => batch.push(q));
    });
  } else {
    // 'all': Lead with rich, friendly B1-B2 illustrated prepared cards so cold-start feels immediately useful!
    if (!append) {
      const preparedTop = ui.preparedPacks?.[0];
      if (preparedTop && Array.isArray(preparedTop.cards) && preparedTop.cards.length > 0) {
        batch.push(...mapPreparedCardsToSlides(preparedTop.cards, preparedTop, mutedSet));
      } else {
        batch.push(
          ...mapPreparedCardsToSlides(
            CLIENT_STARTER_CARDS,
            { id: 'starter_fallback', title: '新手体验包 · B1–B2 实用表达' },
            mutedSet
          ).map(c => ({ ...c, isStarterFallback: true }))
        );
      }
    }

    // Follow seamlessly with FSRS-scheduled personal words, quotes & audio story
    const words = append ? shuffle(allWords) : allWords;
    const passage =
      (state.passages || []).find(p => p.userFed) ||
      (state.passages || []).find(p => p.id === ui.activePassageId) ||
      state.passages?.[0];
    const quotes = buildQuoteCardsFromPassage(passage, state);
    const w0 = words[0];
    const w1 = words[1];
    const w2 = words[2];

    if (w0) batch.push({ uid: nextUid('word'), type: 'word', wordKey: w0.word, isUserFed: Boolean(w0.userFed) });
    if (quotes[0]) batch.push(quotes[0]);
    if (w1) {
      const qz = buildTwoChoiceQuizCard(w1, allWords);
      if (qz) batch.push(qz);
    }
    if (w2) batch.push({ uid: nextUid('word'), type: 'word', wordKey: w2.word, isUserFed: Boolean(w2.userFed) });
    batch.push(buildMiniStoryCard(state, ui));
  }

  if (batch.length === 0 && allWords[0]) {
    batch.push({ uid: nextUid('word'), type: 'word', wordKey: allWords[0].word });
  }

  if (append) {
    ui.feedDeck = [...(ui.feedDeck || []), ...batch];
  } else {
    ui.feedDeck = batch;
    ui.feedActiveIdx = 0;
    ui.feedScrollPending = 0;
  }
  return ui.feedDeck;
}

export function launchPassageSwipeFeed(ctx, passageId) {
  stopFeedAudio();
  ctx.ui.feedFilter = 'passage';
  ctx.ui.feedPassageId = passageId;
  ctx.ui.tab = 'today';
  ctx.ui.sheet = null;
  buildFeedBatch(ctx, { filter: 'passage', passageId, append: false });
  ctx.playSound?.('correct');
  ctx.render();
}

function queueBoomerangCard(ctx, wordObj) {
  const { ui } = ctx;
  if (!wordObj || !wordObj.word) return;
  const wk = wordObj.word;
  if (!Array.isArray(ui.feedRecentMissed)) ui.feedRecentMissed = [];
  ui.feedRecentMissed = [wk, ...ui.feedRecentMissed.filter(x => x !== wk)].slice(0, 6);

  // Trigger background AI mnemonic image generation right at the pain point!
  ctx.maybeAutoTriggerImage?.(wordObj, 'forget');

  // Insert a full-bleed Boomerang visual lock-in card 3 slides ahead
  const insertAt = Math.min((ui.feedDeck || []).length, (ui.feedActiveIdx || 0) + 3);
  const existsAhead = (ui.feedDeck || [])
    .slice(ui.feedActiveIdx + 1, insertAt + 2)
    .some(c => c.type === 'boomerang' && c.wordKey === wk);
  if (!existsAhead) {
    ui.feedDeck.splice(insertAt, 0, {
      uid: nextUid('boom'),
      type: 'boomerang',
      wordKey: wk,
      createdAt: Date.now()
    });
  }
}

function advanceToNextSlide(ctx, delayMs = 260) {
  const { ui } = ctx;
  const nextIdx = (ui.feedActiveIdx || 0) + 1;
  if (nextIdx >= (ui.feedDeck || []).length - 2) {
    buildFeedBatch(ctx, { append: true });
  }
  ui.feedActiveIdx = Math.min(nextIdx, Math.max(0, (ui.feedDeck || []).length - 1));
  ui.feedScrollPending = ui.feedActiveIdx;
  setTimeout(() => {
    const vp = document.getElementById('feed-viewport');
    if (vp && vp.clientHeight > 0) {
      vp.scrollTo({ top: ui.feedActiveIdx * vp.clientHeight, behavior: 'smooth' });
      ui.feedScrollPending = null;
    }
  }, delayMs);
}

function playStoryCard(ctx, card, startIdx = 0) {
  if (!card || !Array.isArray(card.sentences) || card.sentences.length === 0) return;
  const mySession = ++storySessionId;
  if (storyTimer) {
    clearTimeout(storyTimer);
    storyTimer = null;
  }
  activeStoryUid = card.uid;
  activeStoryIdx = startIdx;
  ctx.render();

  const accent = ctx.state.settings?.voiceAccent === 'en-GB' ? 'en-GB' : 'en-US';
  const rate = Number(ctx.state.settings?.voiceRate) || 1.0;

  speakText(card.sentences[startIdx].en, {
    lang: accent,
    rate,
    onend: () => {
      if (mySession !== storySessionId || activeStoryUid !== card.uid) return;
      const next = startIdx + 1;
      if (next < card.sentences.length) {
        storyTimer = setTimeout(() => {
          if (mySession !== storySessionId || activeStoryUid !== card.uid) return;
          playStoryCard(ctx, card, next);
        }, 380);
      } else {
        // Complete story: write back +15% FSRS stability to every target word & chunk!
        activeStoryUid = null;
        activeStoryIdx = -1;
        const st = getCardState(ctx.ui, card.uid);
        if (!st.storyDone) {
          st.storyDone = true;
          const t = nowMs();
          (card.targetWords || []).forEach(wk => {
            const dw = ctx.state.deckWords?.[wk];
            if (dw) {
              dw.stability = Math.round(Math.min(365, Math.max(0.8, (dw.stability || 1) * 1.15)) * 10) / 10;
              dw.lastReviewed = t;
            }
          });
          (card.targetChunks || []).forEach(ch => {
            const dc = ctx.state.deckChunks?.[ch.id];
            if (dc) {
              dc.stability = Math.round(Math.min(365, Math.max(0.8, (dc.stability || 1) * 1.15)) * 10) / 10;
              dc.lastReviewed = t;
            }
          });
          recordTodayReview(20);
          evaluateBadges(ctx.state);
          ctx.saveState();
          ctx.playSound?.('correct');
          ctx.showToast('故事听完啦！文中词条记忆稳定度 +15% (+20 XP)');
        }
        ctx.render();
      }
    },
    onerror: () => {
      if (mySession !== storySessionId) return;
      activeStoryUid = null;
      activeStoryIdx = -1;
      ctx.render();
    }
  });
}

function highlightInlineTokens(text, wordKeys = [], chunkPhrases = []) {
  let out = String(text || '');
  const slots = [];
  const replaceOutside = (re, fn) => {
    out = out.split(/(\uE000\d+\uE001)/g).map(seg => {
      if (seg.startsWith('\uE000')) return seg;
      return seg.replace(re, fn);
    }).join('');
  };

  for (const rawPhrase of chunkPhrases) {
    const clean = String(rawPhrase || '').replace(/\+.*$/, '').replace(/^be\s+/i, '').trim();
    if (!clean) continue;
    const re = new RegExp(clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    replaceOutside(re, (m) => {
      const idx = slots.length;
      slots.push(`<span class="hl-chunk">${esc(m)}</span>`);
      return `\uE000${idx}\uE001`;
    });
  }

  for (const wk of wordKeys) {
    const clean = String(wk || '').trim();
    if (!clean) continue;
    const stem = clean.length >= 6 ? clean.slice(0, clean.length - 1) : clean;
    const re = new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*\\b`, 'i');
    replaceOutside(re, (m) => {
      const idx = slots.length;
      slots.push(`<span class="hl-word">${esc(m)}</span>`);
      return `\uE000${idx}\uE001`;
    });
  }

  return esc(out).replace(/\uE000(\d+)\uE001/g, (_, idx) => slots[Number(idx)] || '');
}

// ============================================================================
// Slide Renderers — Strictly 1 to 2 Bottom Thumb Buttons, Zero Top Clutter
// ============================================================================

function renderAmbientTopStrip(ctx, idx, total, cardBadge) {
  const { state, ui } = ctx;
  const done = getTodayCount();
  const goal = state.dailyGoal || 12;
  const streakInfo = computeStreakWithFreeze(state);
  const filterMeta = FEED_FILTER_META[ui.feedFilter || 'all'] || FEED_FILTER_META.all;
  const activeJob = getActivePrepJob(ui);
  const readyPack = !activeJob ? getPendingReadyPack(ui) : null;

  return `
    <div class="flex items-center justify-between gap-2 px-1 pt-1 select-none pointer-events-none">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold"
        style="background:color-mix(in srgb, var(--card) 78%, transparent); border:1px solid var(--card-border); backdrop-filter:blur(12px);">
        <span class="inline-flex items-center gap-1" style="color:var(--brand-coral, #FF6B4A);">
          ${ICONS.flame}<span class="tabular-nums">${streakInfo.streak}天</span>
        </span>
        <span class="opacity-30">·</span>
        <span class="tabular-nums text-[var(--foreground)]">${done}/${goal}</span>
        ${ui.feedCombo >= 2 ? `<span class="font-extrabold" style="color:var(--brand-amber, #F59E0B);">🔥×${ui.feedCombo}</span>` : ''}
      </div>

      ${readyPack ? `
        <button type="button" data-action="feed-open-ready-pack" data-pack-id="${esc(readyPack.id)}"
          class="m-tap pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold shadow-sm border-0"
          style="background:var(--primary); color:var(--primary-foreground);">
          <span>✨ 新图文卡已备好 · 插队</span>
        </button>
      ` : activeJob ? `
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
          style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 14%, var(--card)); border:1px solid color-mix(in srgb, var(--brand-cobalt, #2563EB) 30%, var(--border)); color:var(--brand-cobalt, #2563EB);">
          <span>🎨 后台备课 ${activeJob.progress || 1}/${activeJob.totalSteps || 4}</span>
        </div>
      ` : `
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-[var(--muted-foreground)]"
          style="background:color-mix(in srgb, var(--card) 72%, transparent); border:1px solid var(--card-border); backdrop-filter:blur(12px);">
          <span>${cardBadge || `${filterMeta.emoji} ${filterMeta.label}`}</span>
          <span class="font-mono tabular-nums opacity-75">${idx + 1}/${total}</span>
        </div>
      `}
    </div>
  `;
}

function renderWordSlide(ctx, card, idx, total) {
  const { state, ui, aiStatus } = ctx;
  const w = state.deckWords?.[card.wordKey] || state.wordsDb?.[card.wordKey] || findWord(card.wordKey);
  const st = getCardState(ui, card.uid);
  const root = w.rootId ? state.rootsDb?.[w.rootId] : null;
  const stage = getStage(w);
  const { img, isRoot } = getWordVisual(state, w);
  const imgBusy = Boolean(aiStatus.generatingImages?.[`word:${(w.word || '').toLowerCase()}`]);
  const sent = w.sourceSentence || w.examples?.[0]?.en || '';

  const topBadge = (card.isUserFed || w.userFed)
    ? `📥 我的投喂 · ${w.level || 'C1'}`
    : `${stage.emoji} ${w.level || 'C1'}`;

  return `
    <section class="feed-slide feed-tone-word px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderAmbientTopStrip(ctx, idx, total, topBadge)}

      <!-- Center Hero Stage -->
      <div class="flex-1 flex flex-col justify-center py-3 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-4">
          ${card.fromPassage ? `
            <div class="flex justify-center">
              <span class="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--content)] text-[var(--muted-foreground)] truncate max-w-[280px]">
                ${card.isUserFed ? '📥' : '📰'} ${esc(card.fromPassage)}
              </span>
            </div>
          ` : ''}

          <!-- Tappable Word + Pronunciation -->
          <div class="text-center space-y-2">
            <button type="button" data-action="speak" data-text="${esc(w.word)}"
              class="m-tap inline-flex flex-col items-center gap-1 bg-transparent border-0 p-1">
              <span class="text-4xl font-extrabold tracking-tight text-[var(--foreground)] leading-tight">${esc(w.word)}</span>
              <span class="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--muted-foreground)]">
                <span>${esc(w.ipa || '')}${w.pos ? ` · ${esc(w.pos)}` : ''}</span>
                <span style="color:var(--primary);">${ICONS.volume}</span>
              </span>
            </button>

            ${root && !st.revealed ? `
              <div class="pt-1 flex justify-center">
                <span class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold"
                  style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 12%, var(--card)); border:1px solid color-mix(in srgb, var(--brand-emerald, #10B981) 28%, var(--border)); color:var(--foreground);">
                  <span style="color:var(--brand-emerald, #10B981);">🌿</span>
                  <span>词根</span>
                  <strong class="font-mono">${esc(root.root)}</strong>
                  <span class="text-[var(--muted-foreground)]">(${esc(root.meaning)})</span>
                </span>
              </div>
            ` : ''}
          </div>

          ${!st.revealed ? `
            <!-- Clean Context Sentence Card (tap to listen) -->
            ${sent ? `
              <button type="button" data-action="speak" data-text="${esc(sent)}"
                class="m-card m-tap w-full p-5 text-left space-y-2 block">
                <p class="text-base leading-relaxed font-medium text-[var(--foreground)] m-0">
                  ${highlightInlineTokens(sent, [w.word], [])}
                </p>
                <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] pt-1">
                  <span class="inline-flex items-center gap-1">${ICONS.volume}<span>轻点例句听原音</span></span>
                  <span>先在脑中提取词义</span>
                </div>
              </button>
            ` : ''}
          ` : `
            <!-- Revealed Deep Etymology + Optional AI Visual Mnemonic -->
            <div class="space-y-3 anim-card">
              <div class="text-center space-y-1">
                <div class="text-lg font-extrabold text-[var(--foreground)]">${esc(w.zh)}</div>
                ${w.en ? `<p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">${esc(w.en)}</p>` : ''}
              </div>

              ${img ? `
                <button type="button" data-action="open-word" data-word="${esc(w.word)}"
                  class="m-tap w-full rounded-2xl overflow-hidden border border-[var(--card-border)] block text-left p-0 bg-transparent">
                  <img src="${esc(img.url)}" alt="${esc(w.word)} 视觉助记图" class="w-full h-36 object-cover block" />
                  <div class="px-3 py-1.5 bg-[var(--content)] text-xs text-[var(--muted-foreground)] flex items-center justify-between">
                    <span>✦ ${isRoot ? '词根意象母图' : 'AI 视觉助记图'}</span>
                    <span class="font-semibold" style="color:var(--primary);">详情 →</span>
                  </div>
                </button>
              ` : imgBusy ? `
                <div class="h-20 rounded-2xl shimmer flex items-center justify-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">
                  ${ICONS.loader}<span>后台正在绘制视觉助记图…</span>
                </div>
              ` : ''}

              <button type="button" data-action="open-word" data-word="${esc(w.word)}"
                class="m-card m-tap w-full p-4 space-y-2.5 text-left block">
                ${renderMorphemes(w)}
                <div class="flex items-center justify-between pt-2 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
                  <span class="truncate">${esc(w.usage || (root ? `同族词根 ${root.root}` : '查看例句与近义辨析'))}</span>
                  <span class="shrink-0 font-bold" style="color:var(--primary);">深挖 →</span>
                </div>
              </button>
            </div>
          `}
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 1 Button (Front) -> 2 Buttons (Revealed) -->
      <div class="space-y-2 pt-2">
        ${!st.revealed ? `
          <button type="button" data-action="feed-reveal" data-uid="${esc(card.uid)}"
            class="btn-3d btn-3d-coral w-full py-4 text-sm">
            <span>看词根与释义</span>
          </button>
        ` : st.rated ? `
          <button type="button" data-action="feed-next"
            class="btn-3d btn-3d-soft w-full py-4 text-sm">
            <span>${st.rating === 1 ? '已安排 3 屏后视觉锁死 · 继续上滑' : '已巩固 · 上滑下一条'}</span>
            ${ICONS.chevUp}
          </button>
        ` : `
          <div class="grid grid-cols-2 gap-3">
            <button type="button" data-action="feed-rate" data-uid="${esc(card.uid)}" data-word="${esc(w.word)}" data-known="0"
              class="btn-3d btn-3d-soft py-4 text-sm" style="color:var(--brand-coral, #FF6B4A); border-color:color-mix(in srgb, var(--brand-coral, #FF6B4A) 36%, var(--border));">
              <span>没记住</span>
            </button>
            <button type="button" data-action="feed-rate" data-uid="${esc(card.uid)}" data-word="${esc(w.word)}" data-known="1"
              class="btn-3d btn-3d-emerald py-4 text-sm">
              ${ICONS.check}<span>记住了</span>
            </button>
          </div>
        `}
        ${idx === 0 ? `<div class="text-center text-xs text-[var(--muted-foreground)] opacity-75">↑ 向上滑刷下一条 · 轻点文字听发音</div>` : ''}
      </div>
    </section>
  `;
}

function renderBoomerangSlide(ctx, card, idx, total) {
  const { state, ui, aiStatus } = ctx;
  const w = state.deckWords?.[card.wordKey] || state.wordsDb?.[card.wordKey] || findWord(card.wordKey);
  const st = getCardState(ui, card.uid);
  const root = w.rootId ? state.rootsDb?.[w.rootId] : null;
  const { img, isRoot } = getWordVisual(state, w);
  const imgBusy = Boolean(aiStatus.generatingImages?.[`word:${(w.word || '').toLowerCase()}`]);

  return `
    <section class="feed-slide feed-tone-boomerang px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderAmbientTopStrip(ctx, idx, total, '✦ 痛点回马枪')}

      <div class="flex-1 flex flex-col justify-center py-3 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-4">
          <div class="text-center space-y-1.5">
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold"
              style="background:color-mix(in srgb, var(--brand-coral, #FF6B4A) 15%, var(--card)); color:var(--brand-coral, #FF6B4A);">
              <span>🔁</span><span>3 屏前忘过的词 · 视觉锁死重练</span>
            </span>
            <div>
              <button type="button" data-action="speak" data-text="${esc(w.word)}"
                class="m-tap inline-flex items-center gap-2 bg-transparent border-0">
                <span class="text-3xl font-extrabold tracking-tight text-[var(--foreground)]">${esc(w.word)}</span>
                <span style="color:var(--primary);">${ICONS.volume}</span>
              </button>
            </div>
            <div class="text-base font-bold text-[var(--foreground)]">${esc(w.zh)}</div>
          </div>

          <!-- Full Visual Mnemonic Poster Stage -->
          ${img ? `
            <div class="m-card overflow-hidden p-0 border-2" style="border-color:color-mix(in srgb, var(--brand-coral, #FF6B4A) 45%, var(--border));">
              <img src="${esc(img.url)}" alt="${esc(w.word)} 视觉助记图" class="w-full h-48 object-cover block" />
              <div class="px-3.5 py-2 bg-[var(--content)] text-xs font-semibold flex items-center justify-between">
                <span style="color:var(--brand-coral, #FF6B4A);">✦ ${isRoot ? '共享词根母图锚定' : '专属痛点视觉锁死'}</span>
                <span class="font-mono text-[var(--muted-foreground)]">${esc(w.formula || '')}</span>
              </div>
            </div>
          ` : imgBusy ? `
            <div class="m-card h-44 shimmer flex flex-col items-center justify-center gap-2 text-xs font-bold text-[var(--muted-foreground)]">
              ${ICONS.loader}<span>AI 正在为「${esc(w.word)}」绘制专属视觉记忆画…</span>
            </div>
          ` : `
            <div class="m-card p-5 space-y-3 text-center"
              style="background:linear-gradient(155deg, color-mix(in srgb, var(--brand-coral, #FF6B4A) 12%, var(--card)), color-mix(in srgb, var(--brand-amber, #F59E0B) 10%, var(--card)));">
              ${renderMorphemes(w)}
              ${root?.metaphor ? `<p class="text-xs text-[var(--foreground)] leading-relaxed m-0">🌿 ${esc(root.metaphor)}</p>` : ''}
              ${aiStatus.online ? `
                <button type="button" data-action="gen-word-image" data-word="${esc(w.word)}"
                  class="m-tap px-4 py-2 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-bold inline-flex items-center gap-1.5" style="color:var(--primary);">
                  ${ICONS.image}<span>一键生成 AI 助记插画</span>
                </button>
              ` : ''}
            </div>
          `}

          ${img ? `<div class="m-card p-3.5">${renderMorphemes(w)}</div>` : ''}
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Buttons -->
      <div class="pt-2">
        ${st.rated ? `
          <button type="button" data-action="feed-next" class="btn-3d btn-3d-soft w-full py-4 text-sm">
            <span>已锁死记忆 · 上滑继续</span>${ICONS.chevUp}
          </button>
        ` : `
          <div class="grid grid-cols-2 gap-3">
            <button type="button" data-action="feed-rate" data-uid="${esc(card.uid)}" data-word="${esc(w.word)}" data-known="0"
              class="btn-3d btn-3d-soft py-4 text-sm" style="color:var(--brand-coral, #FF6B4A);">
              <span>还是模糊</span>
            </button>
            <button type="button" data-action="feed-rate" data-uid="${esc(card.uid)}" data-word="${esc(w.word)}" data-known="1"
              class="btn-3d btn-3d-emerald py-4 text-sm">
              ${ICONS.check}<span>这次锁死了</span>
            </button>
          </div>
        `}
      </div>
    </section>
  `;
}

function renderQuizSlide(ctx, card, idx, total) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);
  const answered = st.chosenIdx !== null && st.chosenIdx !== undefined;
  const isRight = answered && st.chosenIdx === card.answerIndex;

  return `
    <section class="feed-slide feed-tone-quiz px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderAmbientTopStrip(ctx, idx, total, `⚡ ${card.tag}`)}

      <div class="flex-1 flex flex-col justify-center py-3 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-4">
          <div class="flex items-center justify-center">
            <span class="px-3 py-1 rounded-full text-xs font-extrabold"
              style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 14%, var(--card)); color:var(--brand-cobalt, #2563EB);">
              ⚡ 2 秒语境二选一 · ${esc(card.level)}
            </span>
          </div>

          <button type="button" data-action="speak" data-text="${esc(card.fullSentence)}"
            class="m-card m-tap w-full p-5 text-left space-y-3 block">
            <p class="text-lg font-bold leading-relaxed text-[var(--foreground)] m-0">
              ${esc(card.stem).replace(/_____/g, `<span class="cloze-slot">${answered ? esc(card.options[card.answerIndex]?.label || '_____') : '_____'}</span>`)}
            </p>
            <div class="text-xs text-[var(--muted-foreground)] flex items-center justify-between gap-2">
              <span>💡 ${esc(card.clue)}</span>
              <span class="shrink-0" style="color:var(--brand-cobalt, #2563EB);">${ICONS.volume}</span>
            </div>
          </button>

          ${answered ? `
            <div class="m-card p-4 space-y-2 anim-card"
              style="border-color:${isRight ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'}; background:color-mix(in srgb, ${isRight ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'} 9%, var(--card));">
              <div class="text-xs font-extrabold" style="color:${isRight ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'};">
                ${isRight ? '✓ 秒选精准！+20 XP · 稳定度提升' : '✗ 记混啦 · 已安排 3 屏后痛点回马枪'}
              </div>
              <p class="text-xs leading-relaxed text-[var(--foreground)] m-0">${esc(card.explanation)}</p>
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Big A/B Choice Buttons -> 1 Continue Button -->
      <div class="pt-2">
        ${!answered ? `
          <div class="grid grid-cols-2 gap-3">
            ${card.options.map((opt, oIdx) => `
              <button type="button" data-action="feed-quiz-pick" data-uid="${esc(card.uid)}" data-opt="${oIdx}"
                class="btn-3d ${oIdx === 0 ? 'btn-3d-cobalt' : 'btn-3d-violet'} py-4 px-3 text-center flex-col gap-0.5">
                <span class="font-mono text-base font-extrabold">${esc(opt.label)}</span>
              </button>
            `).join('')}
          </div>
        ` : `
          <button type="button" data-action="feed-next"
            class="btn-3d ${isRight ? 'btn-3d-emerald' : 'btn-3d-coral'} w-full py-4 text-sm">
            <span>继续上滑</span>${ICONS.chevUp}
          </button>
        `}
      </div>
    </section>
  `;
}

function renderMorphemeSlide(ctx, card, idx, total) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);
  const pickedUids = Array.isArray(st.pickedUids) ? st.pickedUids : [];
  const pickedSet = new Set(pickedUids);
  const poolMap = new Map((card.pool || []).map(p => [p.uid, p]));
  const slotCount = card.parts.length;
  const res = st.morphResult;
  const canCheck = !res && pickedUids.length === slotCount;

  return `
    <section class="feed-slide feed-tone-morph px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderAmbientTopStrip(ctx, idx, total, '🧩 单手拼词根')}

      <div class="flex-1 flex flex-col justify-center py-2 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-3.5">
          <div class="text-center space-y-1">
            <span class="px-3 py-1 rounded-full text-xs font-extrabold"
              style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 14%, var(--card)); color:var(--brand-emerald, #10B981);">
              🧩 单手点选词素 · 拼出目标高阶词
            </span>
            <div class="text-xl font-extrabold text-[var(--foreground)] pt-1">${esc(card.zh)}</div>
            ${card.en ? `<div class="text-xs text-[var(--muted-foreground)]">${esc(card.en)}</div>` : ''}
          </div>

          <!-- Assembly Slots -->
          <div class="m-card p-3.5">
            <div class="flex flex-wrap items-center justify-center gap-1.5">
              ${card.parts.map((part, sIdx) => {
                const uid = pickedUids[sIdx];
                const tile = uid ? poolMap.get(uid) : null;
                const meta = MORPH_ROLE_META[tile ? tile.role : part.role] || MORPH_ROLE_META.root;
                return `
                  ${sIdx > 0 ? `<span class="text-xs font-extrabold text-[var(--muted-foreground)]">+</span>` : ''}
                  ${tile ? `
                    <button type="button" data-action="feed-morph-unpick" data-uid="${esc(card.uid)}" data-tile="${esc(tile.uid)}" ${res ? 'disabled' : ''}
                      class="m-tap px-3 py-2 rounded-2xl border text-center min-w-[72px]"
                      style="background:color-mix(in srgb, ${meta.color} 14%, var(--card)); border-color:${meta.color};">
                      <div class="font-mono text-sm font-extrabold text-[var(--foreground)]">${esc(tile.t)}</div>
                      <div class="text-xs text-[var(--muted-foreground)]">${esc(tile.m || meta.label)}</div>
                    </button>
                  ` : `
                    <div class="px-3 py-2.5 rounded-2xl border-2 border-dashed text-center min-w-[72px]"
                      style="border-color:color-mix(in srgb, ${meta.color} 45%, var(--border)); background:color-mix(in srgb, ${meta.color} 6%, var(--content));">
                      <div class="text-xs font-bold" style="color:${meta.color};">${meta.label}</div>
                    </div>
                  `}
                `;
              }).join('')}
            </div>
          </div>

          ${!res ? `
            <!-- Tap-only Morpheme Blocks Pool (Zero Keyboard!) -->
            <div class="grid grid-cols-2 gap-2">
              ${card.pool.map(tile => {
                const used = pickedSet.has(tile.uid);
                const meta = MORPH_ROLE_META[tile.role] || MORPH_ROLE_META.root;
                return `
                  <button type="button" data-action="feed-morph-pick" data-uid="${esc(card.uid)}" data-tile="${esc(tile.uid)}" ${used ? 'disabled' : ''}
                    class="m-tap p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition"
                    style="${used
                      ? 'opacity:0.32; background:var(--content); border-color:transparent;'
                      : `background:var(--card); border-color:color-mix(in srgb, ${meta.color} 42%, var(--border)); box-shadow:0 3px 0 color-mix(in srgb, ${meta.color} 22%, transparent);`}">
                    <div class="min-w-0">
                      <div class="font-mono text-sm font-extrabold text-[var(--foreground)] truncate">${esc(tile.t)}</div>
                      <div class="text-xs text-[var(--muted-foreground)] truncate">${esc(tile.m || meta.label)}</div>
                    </div>
                    <span class="px-2 py-0.5 rounded-full text-xs font-bold shrink-0"
                      style="background:color-mix(in srgb, ${meta.color} 15%, var(--card)); color:${meta.color};">${meta.label}</span>
                  </button>
                `;
              }).join('')}
            </div>
          ` : `
            <div class="m-card p-4 space-y-2 anim-card"
              style="border-color:${res.ok ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'}; background:color-mix(in srgb, ${res.ok ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'} 9%, var(--card));">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold" style="color:${res.ok ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'};">
                  ${res.ok ? '✓ 拼装精准！+25 XP · 稳定度 +25%' : '✗ 差一点点 · 记住这个构词逻辑'}
                </span>
                <button type="button" data-action="speak" data-text="${esc(card.word)}" class="m-tap w-8 h-8 rounded-full bg-[var(--card)] inline-flex items-center justify-center" aria-label="朗读">${ICONS.volume}</button>
              </div>
              <div class="font-mono text-xl font-extrabold text-[var(--foreground)]">${esc(card.word)} <span class="text-xs font-normal text-[var(--muted-foreground)]">${esc(card.ipa)}</span></div>
              <div class="text-xs font-mono text-[var(--muted-foreground)]">✦ ${esc(card.formula)}</div>
            </div>
          `}
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 1-2 Buttons -->
      <div class="pt-2">
        ${res ? `
          <button type="button" data-action="feed-next" class="btn-3d btn-3d-emerald w-full py-4 text-sm">
            <span>继续上滑</span>${ICONS.chevUp}
          </button>
        ` : pickedUids.length > 0 ? `
          <div class="grid grid-cols-3 gap-2.5">
            <button type="button" data-action="feed-morph-clear" data-uid="${esc(card.uid)}"
              class="btn-3d btn-3d-soft py-4 text-sm">重拼</button>
            <button type="button" data-action="feed-morph-check" data-uid="${esc(card.uid)}" ${canCheck ? '' : 'disabled'}
              class="btn-3d ${canCheck ? 'btn-3d-emerald' : 'btn-3d-soft'} col-span-2 py-4 text-sm">
              ${canCheck ? '校验词根拼装 ✓' : `还差 ${slotCount - pickedUids.length} 块`}
            </button>
          </div>
        ` : `
          <button type="button" data-action="feed-next" class="btn-3d btn-3d-soft w-full py-4 text-sm text-[var(--muted-foreground)]">
            <span>点上方积木拼词 · 或跳过</span>
          </button>
        `}
      </div>
    </section>
  `;
}

function renderQuoteSlide(ctx, card, idx, total) {
  const { state, ui } = ctx;
  const st = getCardState(ui, card.uid);
  const allSaved =
    st.saved ||
    ((card.words || []).every(wk => Boolean(state.deckWords?.[wk])) &&
      (card.chunks || []).every(ck => Boolean(state.deckChunks?.[ck])));

  const chunkPhrases = (card.chunks || [])
    .map(cid => state.chunksDb?.find(c => c.id === cid)?.phrase || state.deckChunks?.[cid]?.phrase || '')
    .filter(Boolean);

  return `
    <section class="feed-slide feed-tone-quote px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderAmbientTopStrip(ctx, idx, total, `📰 ${card.sliceLabel}`)}

      <div class="flex-1 flex flex-col justify-center py-3 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-4">
          <div class="space-y-1">
            <div class="inline-flex items-center gap-1.5 text-xs font-bold" style="color:var(--brand-emerald, #10B981);">
              <span>✦</span><span>${esc(card.category)}</span>
            </div>
            <div class="text-xs font-semibold text-[var(--muted-foreground)] truncate">${esc(card.passageTitle)}</div>
          </div>

          <!-- Editorial Quote Stage -->
          <div class="m-card p-5 space-y-4" style="border-left:4px solid var(--brand-emerald, #10B981);">
            <p class="text-[19px] leading-[1.85] font-semibold text-[var(--foreground)] m-0 break-words">
              ${highlightInlineTokens(card.text, card.words || [], chunkPhrases)}
            </p>

            ${st.showZh ? `
              <div class="pt-3 border-t border-[var(--card-border)] text-sm leading-relaxed text-[var(--muted-foreground)] anim-page">
                ${esc(card.zh || '点击下方词块卡片可精析地道用法与词根逻辑。')}
              </div>
            ` : ''}

            ${(card.words?.length || card.chunks?.length) ? `
              <div class="flex flex-wrap gap-1.5 pt-1">
                ${(card.words || []).slice(0, 3).map(wk => `
                  <button type="button" data-action="open-word" data-word="${esc(wk)}"
                    class="m-tap px-3 py-1 rounded-full text-xs font-mono font-bold border"
                    style="background:rgba(37,99,235,0.10); border-color:rgba(37,99,235,0.3); color:var(--brand-cobalt, #2563EB);">
                    ${esc(wk)}
                  </button>
                `).join('')}
                ${(card.chunks || []).slice(0, 2).map(cid => {
                  const ch = state.chunksDb?.find(c => c.id === cid) || state.deckChunks?.[cid];
                  if (!ch) return '';
                  return `
                    <button type="button" data-action="open-chunk" data-id="${esc(ch.id)}"
                      class="m-tap px-3 py-1 rounded-full text-xs font-mono font-bold border"
                      style="background:rgba(16,185,129,0.12); border-color:rgba(16,185,129,0.34); color:var(--brand-emerald, #10B981);">
                      ${esc(ch.phrase)}
                    </button>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Buttons -->
      <div class="grid grid-cols-2 gap-3 pt-2">
        <button type="button" data-action="feed-quote-audio" data-uid="${esc(card.uid)}"
          class="btn-3d btn-3d-soft py-4 text-sm">
          ${ICONS.volume}<span>${st.showZh ? '再听原音' : '听读 · 译文'}</span>
        </button>
        ${allSaved ? `
          <button type="button" data-action="feed-next"
            class="btn-3d btn-3d-emerald py-4 text-sm">
            <span>已在词库 · 下一条</span>
          </button>
        ` : `
          <button type="button" data-action="feed-quote-save" data-uid="${esc(card.uid)}"
            class="btn-3d btn-3d-coral py-4 text-sm">
            ${ICONS.sparkles}<span>收进我的流</span>
          </button>
        `}
      </div>
    </section>
  `;
}

function renderStorySlide(ctx, card, idx, total) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);
  const isPlaying = activeStoryUid === card.uid;

  return `
    <section class="feed-slide feed-tone-story px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderAmbientTopStrip(ctx, idx, total, '🎧 30秒微故事')}

      <div class="flex-1 flex flex-col justify-center py-3 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="rounded-[28px] p-5 text-white space-y-4 shadow-lg"
          style="background:linear-gradient(150deg, #1E3A8A 0%, #2563EB 46%, #059669 100%);">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-1">
              <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/18 text-xs font-bold">
                ${ICONS.headphones}<span>LEXIROOT FM</span>
              </div>
              <h2 class="text-lg font-extrabold m-0 leading-snug">${esc(card.title)}</h2>
              <p class="text-xs text-white/85 m-0">${esc(card.subtitle)}</p>
            </div>
            <div class="w-10 h-10 rounded-2xl bg-white/16 flex items-end justify-center gap-1 p-2 shrink-0" aria-hidden="true">
              <span class="w-1 rounded-full bg-white ${isPlaying ? 'animate-pulse h-5' : 'h-2'}"></span>
              <span class="w-1 rounded-full bg-white ${isPlaying ? 'animate-pulse h-3' : 'h-3.5'}"></span>
              <span class="w-1 rounded-full bg-white ${isPlaying ? 'animate-pulse h-6' : 'h-2.5'}"></span>
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5">
            ${(card.targetWords || []).map(w => `<span class="px-2.5 py-0.5 rounded-full bg-white/18 text-xs font-mono font-bold">${esc(w)}</span>`).join('')}
            ${(card.targetChunks || []).map(c => `<span class="px-2.5 py-0.5 rounded-full bg-emerald-300/25 text-xs font-mono font-semibold">${esc(c.phrase)}</span>`).join('')}
          </div>

          <div class="space-y-2.5 pt-1">
            ${(card.sentences || []).map((s, sIdx) => {
              const active = isPlaying && activeStoryIdx === sIdx;
              return `
                <div class="rounded-2xl p-3 transition-all"
                  style="${active ? 'background:rgba(255,255,255,0.22); box-shadow:0 0 0 1.5px rgba(255,255,255,0.55);' : 'background:rgba(255,255,255,0.09);'}">
                  <p class="text-sm leading-relaxed m-0 font-medium text-white">${esc(s.en)}</p>
                  ${st.showZh && s.zh ? `<p class="text-xs leading-relaxed m-0 mt-1.5 text-white/80">${esc(s.zh)}</p>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Buttons -->
      <div class="grid grid-cols-2 gap-3 pt-2">
        <button type="button" data-action="feed-story-toggle" data-uid="${esc(card.uid)}"
          class="btn-3d btn-3d-cobalt py-4 text-sm">
          ${isPlaying ? ICONS.pause : ICONS.play}<span>${isPlaying ? '暂停播报' : (st.storyDone ? '再听一遍' : '播报磨耳朵')}</span>
        </button>
        <button type="button" data-action="feed-story-zh" data-uid="${esc(card.uid)}"
          class="btn-3d btn-3d-soft py-4 text-sm">
          ${ICONS.translate}<span>${st.showZh ? '隐藏中文' : '中英字幕'}</span>
        </button>
      </div>
    </section>
  `;
}

// ============================================================================
// Public Tab Renderer, Event Binding & Action Handler
// ============================================================================

export function renderSwipeFeedTab(ctx) {
  const { ui } = ctx;
  if (!Array.isArray(ui.feedDeck) || ui.feedDeck.length === 0) {
    buildFeedBatch(ctx);
  }
  const deck = ui.feedDeck || [];
  const total = deck.length;

  return `
    <div id="feed-viewport" class="feed-viewport hide-scrollbar" aria-label="刷英语竖屏卡片流">
      ${deck.map((card, idx) => {
        if (card.type === 'upgrade') return renderUpgradeSlide(ctx, card, idx, total, renderAmbientTopStrip, getCardState);
        if (card.type === 'collocation') return renderCollocationSlide(ctx, card, idx, total, renderAmbientTopStrip, getCardState);
        if (card.type === 'deconstruct') return renderDeconstructSlide(ctx, card, idx, total, renderAmbientTopStrip, getCardState);
        if (card.type === 'trap') return renderTrapSlide(ctx, card, idx, total, renderAmbientTopStrip, getCardState);
        if (card.type === 'boomerang') return renderBoomerangSlide(ctx, card, idx, total);
        if (card.type === 'quiz') return renderQuizSlide(ctx, card, idx, total);
        if (card.type === 'morpheme') return renderMorphemeSlide(ctx, card, idx, total);
        if (card.type === 'quote') return renderQuoteSlide(ctx, card, idx, total);
        if (card.type === 'story') return renderStorySlide(ctx, card, idx, total);
        return renderWordSlide(ctx, card, idx, total);
      }).join('')}
    </div>
  `;
}

export function renderFeedFilterSheet(ctx) {
  const { state, ui } = ctx;
  const activeFilter = ui.feedFilter || 'all';
  const curPassage = (state.passages || []).find(p => p.id === (ui.feedPassageId || ui.activePassageId)) || state.passages?.[0];
  const packs = ui.preparedPacks || [];

  return `
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-base font-extrabold m-0">切换你的刷英语流</h3>
          <p class="text-xs text-[var(--muted-foreground)] m-0">后台精编图文卡 + FSRS 抗遗忘算法编排</p>
        </div>
        <button type="button" data-action="close-sheet" class="m-tap w-9 h-9 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]" aria-label="关闭">${ICONS.close}</button>
      </div>

      ${packs.length > 0 ? `
        <div class="space-y-1.5">
          <div class="text-xs font-bold text-[var(--muted-foreground)]">🎨 后台已备好的精装图文卡包（点即插队开刷）</div>
          <div class="flex gap-2 overflow-x-auto hide-scrollbar pb-0.5">
            ${packs.slice(0, 5).map(p => `
              <button type="button" data-action="feed-open-ready-pack" data-pack-id="${esc(p.id)}"
                class="m-tap shrink-0 px-3 py-2 rounded-2xl border text-left max-w-[200px]"
                style="border-color:color-mix(in srgb, var(--primary) 30%, var(--border)); background:color-mix(in srgb, var(--primary) 7%, var(--card));">
                <div class="text-xs font-extrabold text-[var(--foreground)] truncate">${esc(p.title)}</div>
                <div class="text-xs text-[var(--muted-foreground)]">${esc(p.level || 'B1')} · ${(p.cards || []).length} 张卡</div>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="space-y-2">
        ${Object.entries(FEED_FILTER_META).map(([key, meta]) => {
          const active = activeFilter === key;
          return `
            <button type="button" data-action="feed-set-filter" data-filter="${key}"
              class="m-tap w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3"
              style="${active
                ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 10%, var(--card));'
                : 'border-color:var(--border); background:var(--card);'}">
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--foreground)] truncate">${meta.emoji} ${meta.label}${key === 'passage' && curPassage ? ` · ${esc(curPassage.title)}` : ''}</div>
                <div class="text-xs text-[var(--muted-foreground)] mt-0.5">${meta.desc}</div>
              </div>
              ${active ? `<span class="font-bold shrink-0" style="color:var(--primary);">✓</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="grid grid-cols-2 gap-2.5 pt-1">
        <button type="button" data-action="open-import"
          class="btn-3d btn-3d-coral py-3 text-xs">
          ${ICONS.plus}<span>后台备课 / 投喂</span>
        </button>
        <button type="button" data-action="open-speaking" data-mode="roleplay"
          class="btn-3d btn-3d-cobalt py-3 text-xs">
          ${ICONS.mic}<span>AI 口语情景实战</span>
        </button>
      </div>
    </div>
  `;
}

export function renderUniversalIngestSheet(ctx) {
  const { ui, aiStatus } = ctx;
  const currentText = ui.importText || '';
  const detected = detectIngestKind(currentText);
  const activeLevel = ui.prepLevel || 'B1';
  const presets = (ui.prepPresets && ui.prepPresets.length) ? ui.prepPresets : DEFAULT_PREP_PRESETS;
  const activeJob = getActivePrepJob(ui);

  const levels = [
    { id: 'B1', label: 'B1 轻松实用' },
    { id: 'B2', label: 'B2 进阶地道' },
    { id: 'C1', label: 'C1 深度外刊' }
  ];

  return `
    <div class="space-y-3.5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h3 class="text-base font-extrabold m-0">后台备课 · 投喂到刷流</h3>
          <p class="text-xs text-[var(--muted-foreground)] m-0">${aiStatus.online ? `✨ ${esc(aiStatus.llmModel)} 后台精编内容与配图，零等待` : '✨ 后台智能精编 + 专属概念配图，默认 B1 轻松难度'}</p>
        </div>
        <button type="button" data-action="close-sheet"
          class="m-tap w-9 h-9 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]" aria-label="关闭">${ICONS.close}</button>
      </div>

      ${activeJob ? `
        <div class="px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center justify-between gap-2"
          style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 12%, var(--card)); color:var(--brand-cobalt, #2563EB);">
          <span class="truncate">🎨 ${esc(activeJob.stage || '后台备课进行中…')}</span>
          <span class="font-mono shrink-0">${activeJob.progress || 1}/${activeJob.totalSteps || 4}</span>
        </div>
      ` : ''}

      <!-- Difficulty Level Selector (Default B1 - Friendly & Practical!) -->
      <div class="flex items-center gap-1.5">
        <span class="text-xs font-bold text-[var(--muted-foreground)] shrink-0">难度：</span>
        ${levels.map(lv => {
          const active = activeLevel === lv.id;
          return `
            <button type="button" data-action="feed-set-prep-level" data-level="${lv.id}"
              class="m-tap px-3 py-1 rounded-full text-xs font-bold border"
              style="${active
                ? 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary);'
                : 'background:var(--content); color:var(--foreground); border-color:var(--border);'}">
              ${lv.label}
            </button>
          `;
        }).join('')}
      </div>

      <!-- 1-Tap Background Topic Prep (Instant Experience Without Typing!) -->
      <div class="space-y-1.5">
        <div class="text-xs font-bold text-[var(--muted-foreground)]">点一下，让后台直接为你准备一整套图文卡：</div>
        <div class="flex items-center gap-1.5 overflow-x-auto hide-scrollbar">
          ${presets.map(p => `
            <button type="button" data-action="feed-prep-preset" data-topic="${esc(p.id)}"
              class="m-tap shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap"
              style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 10%, var(--card)); border-color:color-mix(in srgb, var(--brand-emerald, #10B981) 28%, var(--border)); color:var(--foreground);">
              ${esc(p.label)}
            </button>
          `).join('')}
        </div>
      </div>

      <!-- Live Smart Input-Type Detection Pill -->
      <div id="ingest-kind-badge" class="px-3.5 py-2 rounded-2xl text-xs font-semibold flex items-center gap-2 border"
        style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 8%, var(--card)); border-color:color-mix(in srgb, var(--brand-emerald, #10B981) 24%, var(--border)); color:var(--foreground);">
        <span>${detected.emoji}</span>
        <span class="truncate">${esc(detected.label)}</span>
      </div>

      <!-- Single Universal Textarea (Word / Phrase / Sentence / Long Article / URL) -->
      <textarea id="m-imp-text" rows="4"
        placeholder="或者粘贴你想学的英文单词、句子、文章或链接（https://...）&#10;提交后会在后台自动精编成「地道升级 / 高频搭配 / 句型剥壳」图文卡，备好立刻提示开刷！"
        class="w-full p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--background)] text-sm leading-relaxed text-[var(--foreground)] focus:outline-none focus:border-[var(--primary)]">${esc(currentText)}</textarea>

      <!-- Compact 1-Tap Try Samples -->
      <div class="flex items-center gap-1.5 overflow-x-auto hide-scrollbar">
        <span class="text-xs text-[var(--muted-foreground)] shrink-0">示例：</span>
        ${QUICK_INGEST_SAMPLES.map((s, idx) => `
          <button type="button" data-action="fill-quick-ingest" data-idx="${idx}"
            class="m-tap shrink-0 px-3 py-1.5 rounded-full bg-[var(--content)] text-xs font-semibold text-[var(--foreground)] whitespace-nowrap">
            ${esc(s.label)}
          </button>
        `).join('')}
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Big One-Hand Buttons -->
      <div class="grid grid-cols-2 gap-3 pt-1">
        <button type="button" data-action="paste-clipboard"
          class="btn-3d btn-3d-soft py-3.5 text-sm">
          <span>📋 粘贴剪贴板</span>
        </button>
        <button type="button" data-action="submit-universal-feed"
          class="btn-3d btn-3d-coral py-3.5 text-sm">
          ${ICONS.sparkles}<span>后台精编配图</span>
        </button>
      </div>
    </div>
  `;
}

export function bindFeedEvents(ctx) {
  if (typeof feedScrollCleanup === 'function') {
    feedScrollCleanup();
    feedScrollCleanup = null;
  }
  if (typeof feedKeyCleanup === 'function') {
    feedKeyCleanup();
    feedKeyCleanup = null;
  }

  const vp = document.getElementById('feed-viewport');
  if (!vp) return;

  // Synchronously restore exact slide position so tapping buttons never jumps back to top
  const h = vp.clientHeight || 600;
  const targetIdx = Math.max(0, Math.min((ctx.ui.feedDeck?.length || 1) - 1, ctx.ui.feedActiveIdx || 0));
  if (ctx.ui.feedScrollPending !== null && ctx.ui.feedScrollPending !== undefined) {
    vp.scrollTop = ctx.ui.feedScrollPending * h;
    ctx.ui.feedScrollPending = null;
  } else {
    vp.scrollTop = targetIdx * h;
  }

  let scrollTimer = null;
  const onScroll = () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const slideH = vp.clientHeight;
      if (!slideH) return;
      const newIdx = Math.round(vp.scrollTop / slideH);
      if (newIdx !== ctx.ui.feedActiveIdx && newIdx >= 0 && newIdx < (ctx.ui.feedDeck?.length || 0)) {
        if (activeStoryUid && ctx.ui.feedDeck[newIdx]?.uid !== activeStoryUid) {
          stopFeedAudio();
        }
        ctx.ui.feedActiveIdx = newIdx;
        const curCard = ctx.ui.feedDeck[newIdx];
        if (curCard) {
          const st = getCardState(ctx.ui, curCard.uid);
          if (!st.revealed && !st.rated) st.viewedAt = Date.now();
        }
        // Infinite feed replenishment when near the end
        if (newIdx >= (ctx.ui.feedDeck.length - 2)) {
          buildFeedBatch(ctx, { append: true });
          ctx.render();
        }
      }
    }, 85);
  };

  vp.addEventListener('scroll', onScroll, { passive: true });
  feedScrollCleanup = () => {
    clearTimeout(scrollTimer);
    vp.removeEventListener('scroll', onScroll);
  };

  // Optional keyboard ArrowDown/ArrowUp support for desktop inspection
  const onKey = (e) => {
    if (ctx.ui.tab !== 'today' || ctx.ui.sheet || ctx.ui.studyOpen || ctx.ui.quizOpen || ctx.ui.speakingOpen) return;
    const tag = (e.target?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') {
      e.preventDefault();
      advanceToNextSlide(ctx, 20);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      const prevIdx = Math.max(0, (ctx.ui.feedActiveIdx || 0) - 1);
      ctx.ui.feedActiveIdx = prevIdx;
      vp.scrollTo({ top: prevIdx * (vp.clientHeight || 600), behavior: 'smooth' });
    }
  };
  window.addEventListener?.('keydown', onKey);
  feedKeyCleanup = () => window.removeEventListener?.('keydown', onKey);
}

export function handleFeedAction(act, el, ctx) {
  const { state, ui } = ctx;

  if (handlePreparedCardAction(act, el, ctx, { getCardState, advanceToNextSlide })) {
    return true;
  }

  switch (act) {
    case 'feed-open-filter':
      ui.sheet = { type: 'feed-filter' };
      ctx.playSound?.('tap');
      ctx.render();
      return true;

    case 'feed-set-filter': {
      const nextFilter = el.dataset.filter || 'all';
      stopFeedAudio();
      ui.feedFilter = nextFilter;
      ui.sheet = null;
      buildFeedBatch(ctx, { filter: nextFilter, append: false });
      ctx.playSound?.('tap');
      ctx.showToast(`已切换：${FEED_FILTER_META[nextFilter]?.label || '智能混刷'}`);
      ctx.render();
      return true;
    }

    case 'feed-reveal': {
      const uid = el.dataset.uid;
      if (!uid) return true;
      const st = getCardState(ui, uid);
      st.revealed = true;
      st.revealedAt = Date.now();
      ctx.playSound?.('flip');
      ctx.render();
      return true;
    }

    case 'feed-rate': {
      const uid = el.dataset.uid;
      const wordKey = el.dataset.word;
      const isKnown = el.dataset.known === '1';
      const st = getCardState(ui, uid);
      if (st.rated) {
        advanceToNextSlide(ctx, 40);
        return true;
      }

      let w = state.deckWords?.[wordKey];
      if (!w) {
        const base = findWord(wordKey);
        const t = nowMs();
        w = { ...base, reps: 0, stability: 0.6, difficulty: 5.2, ease: 2.5, lastReviewed: t, nextReview: t, lapses: 0 };
        state.deckWords[w.word] = w;
      }

      // Implicit 4-tier FSRS mapping from effortless 2-button UX!
      let rating = 1;
      if (isKnown) {
        const elapsedMs = (st.revealedAt || Date.now()) - (st.viewedAt || Date.now());
        if (elapsedMs < 3500) rating = 4; // Instant recall -> 秒懂
        else if (elapsedMs <= 12000) rating = 3; // Solid recall -> 记得
        else rating = 2; // Slow recall -> 模糊
      }

      const sc = applyReview(w, rating);
      const xpMap = { 1: 5, 2: 12, 3: 18, 4: 24 };
      const xpGain = xpMap[rating] || 18;
      recordTodayReview(xpGain);
      st.rated = true;
      st.rating = rating;

      if (rating === 1) {
        ui.feedCombo = 0;
        queueBoomerangCard(ctx, w);
        ctx.playSound?.('wrong');
        ctx.showToast(
          ctx.aiStatus?.online
            ? `已安排 3 屏后视觉锁死 · 后台绘制「${w.word}」助记图`
            : `已安排 3 屏后回马枪重练 ↺`
        );
      } else {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        const tag = rating === 4 ? '秒懂' : rating === 3 ? '记得' : '巩固';
        ctx.playSound?.(ui.feedCombo >= 2 ? 'combo' : 'correct', ui.feedCombo);
        ctx.showToast(`${tag} · ${sc.label}后复习 (+${xpGain} XP)${ui.feedCombo >= 2 ? ` 🔥×${ui.feedCombo}` : ''}`);
      }

      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      advanceToNextSlide(ctx, 260);
      return true;
    }

    case 'feed-quiz-pick': {
      const uid = el.dataset.uid;
      const optIdx = Number(el.dataset.opt);
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card || Number.isNaN(optIdx)) return true;
      const st = getCardState(ui, uid);
      if (st.chosenIdx !== null && st.chosenIdx !== undefined) return true;

      st.chosenIdx = optIdx;
      const isRight = optIdx === card.answerIndex;
      const dw = state.deckWords?.[card.wordKey];
      const wObj = dw || state.wordsDb?.[card.wordKey];

      if (isRight) {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        recordTodayReview(20);
        if (dw) {
          dw.stability = Math.round(Math.min(365, (dw.stability || 1) * 1.15) * 10) / 10;
          dw.lastReviewed = nowMs();
        }
        ctx.playSound?.(ui.feedCombo >= 2 ? 'combo' : 'correct', ui.feedCombo);
        if (wObj?.word) ctx.speakText(wObj.word);
      } else {
        ui.feedCombo = 0;
        recordTodayReview(5);
        if (dw) applyReview(dw, 1);
        if (wObj) queueBoomerangCard(ctx, wObj);
        ctx.playSound?.('wrong');
      }

      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'feed-morph-pick': {
      const uid = el.dataset.uid;
      const tileUid = el.dataset.tile;
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card || !tileUid) return true;
      const st = getCardState(ui, uid);
      if (st.morphResult) return true;
      if (!Array.isArray(st.pickedUids)) st.pickedUids = [];
      if (st.pickedUids.includes(tileUid) || st.pickedUids.length >= card.parts.length) return true;
      st.pickedUids.push(tileUid);
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'feed-morph-unpick': {
      const uid = el.dataset.uid;
      const tileUid = el.dataset.tile;
      const st = getCardState(ui, uid);
      if (st.morphResult) return true;
      st.pickedUids = (st.pickedUids || []).filter(x => x !== tileUid);
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'feed-morph-clear': {
      const uid = el.dataset.uid;
      const st = getCardState(ui, uid);
      if (st.morphResult) return true;
      st.pickedUids = [];
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'feed-morph-check': {
      const uid = el.dataset.uid;
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card) return true;
      const st = getCardState(ui, uid);
      if (st.morphResult) return true;
      const poolMap = new Map((card.pool || []).map(p => [p.uid, p]));
      const assembled = (st.pickedUids || []).map(tid => poolMap.get(tid)).filter(Boolean);
      const isRight = assembled.length === card.parts.length &&
        card.parts.every((p, i) => assembled[i].t.toLowerCase() === p.t.toLowerCase());

      const dw = state.deckWords?.[card.wordKey];
      const t = nowMs();
      if (isRight) {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        recordTodayReview(25);
        if (dw) {
          dw.stability = Math.round(Math.min(365, Math.max(1.0, (dw.stability || 1) * 1.25)) * 10) / 10;
          dw.lastReviewed = t;
          dw.nextReview = Math.max(dw.nextReview || t, t + Math.round(dw.stability * DAY_MS));
        }
        st.morphResult = { ok: true };
        ctx.playSound?.('correct');
        ctx.speakText(card.word);
      } else {
        ui.feedCombo = 0;
        recordTodayReview(5);
        st.morphResult = { ok: false };
        if (dw) queueBoomerangCard(ctx, dw);
        ctx.playSound?.('wrong');
      }
      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'feed-quote-audio': {
      const uid = el.dataset.uid;
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card) return true;
      const st = getCardState(ui, uid);
      st.showZh = true;
      ctx.speakText(card.text);
      ctx.render();
      return true;
    }

    case 'feed-quote-save': {
      const uid = el.dataset.uid;
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card) return true;
      const st = getCardState(ui, uid);
      const t = nowMs();
      let added = 0;
      (card.words || []).forEach(wk => {
        if (!state.deckWords?.[wk]) {
          const w = findWord(wk);
          state.deckWords[w.word] = { ...w, reps: 0, stability: 0.6, difficulty: 5.2, ease: 2.5, lastReviewed: t, nextReview: t, lapses: 0, sourceSentence: card.text };
          added++;
        }
      });
      (card.chunks || []).forEach(cid => {
        if (!state.deckChunks?.[cid]) {
          const ch = state.chunksDb?.find(c => c.id === cid);
          if (ch) {
            state.deckChunks[ch.id] = { ...ch, reps: 0, stability: 0.8, difficulty: 5.0, ease: 2.5, lastReviewed: t, nextReview: t };
            added++;
          }
        }
      });
      st.saved = true;
      ctx.saveState();
      ctx.playSound?.('correct');
      ctx.showToast(added > 0 ? `已收入 ${added} 项到你的抗遗忘刷流` : '本句精华已在你的词库中');
      ctx.render();
      advanceToNextSlide(ctx, 260);
      return true;
    }

    case 'feed-story-toggle': {
      const uid = el.dataset.uid;
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card) return true;
      if (activeStoryUid === uid) {
        stopFeedAudio();
        ctx.render();
      } else {
        playStoryCard(ctx, card, 0);
      }
      return true;
    }

    case 'feed-story-zh': {
      const uid = el.dataset.uid;
      const st = getCardState(ui, uid);
      st.showZh = !st.showZh;
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'fill-quick-ingest': {
      const sample = QUICK_INGEST_SAMPLES[Number(el.dataset.idx)];
      if (sample) {
        ui.importText = sample.text;
        ctx.playSound?.('tap');
        ctx.render();
      }
      return true;
    }

    case 'paste-clipboard': {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        navigator.clipboard.readText()
          .then(clip => {
            const clean = String(clip || '').trim();
            if (!clean) {
              ctx.showToast('剪贴板暂无文字，可直接在输入框内长按粘贴');
              return;
            }
            ui.importText = clean;
            ctx.playSound?.('tap');
            ctx.showToast('已粘贴剪贴板内容，轻点右侧开始拆解');
            ctx.render();
          })
          .catch(() => {
            ctx.showToast('请在上方输入框内长按粘贴英文内容');
            document.getElementById('m-imp-text')?.focus();
          });
      } else {
        ctx.showToast('请在上方输入框内长按粘贴英文内容');
        document.getElementById('m-imp-text')?.focus();
      }
      return true;
    }

    case 'submit-universal-feed': {
      const ta = document.getElementById('m-imp-text');
      const val = (ta ? ta.value : (ui.importText || '')).trim();
      ui.importText = val;
      if (!val) {
        ctx.showToast('请粘贴英文内容，或直接点上方主题让后台备课');
        return true;
      }
      if (/^https?:\/\//i.test(val)) {
        ingestUserSourceToFeed(ctx, val);
        return true;
      }
      enqueueBackgroundPrep(ctx, {
        sourceText: val,
        level: ui.prepLevel || state.settings?.difficultyThreshold || 'B1'
      }).then(ok => {
        if (!ok) {
          ingestUserSourceToFeed(ctx, val);
        }
      });
      return true;
    }

    case 'feed-next':
      ctx.playSound?.('tap');
      advanceToNextSlide(ctx, 20);
      return true;

    default:
      return false;
  }
}

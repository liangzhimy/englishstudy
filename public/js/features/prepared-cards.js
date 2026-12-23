import { ICONS } from '../core/icons.js';
import { esc, recordTodayReview } from '../core/store.js';
import { fetchPreparedFeed, requestFeedPrep, saveDailyPrepPlan } from '../core/api.js';
import { evaluateBadges } from '../core/srs-fsrs.js';

// ============================================================================
// Client-side B1-B2 Chunk-First Starter Fallback (Zero Empty Cold-Start)
// Replaced seamlessly with server-hydrated v4 packs once /api/feed/prepared loads
// ============================================================================

export const CLIENT_STARTER_CARDS = [
  {
    id: 'starter_u1',
    type: 'upgrade',
    level: 'B1',
    topic: '职场与日常',
    headlinePre: '一个语块，',
    headlineMark: '地道说“我忙爆了”',
    headlineSub: "少说 I'm very busy → 用 on my plate 委婉又有画面感",
    chunk: 'have a lot on my plate',
    basicPhrase: "I'm very busy this week.",
    nativePhrase: "I have a lot on my plate",
    ipa: '/ə lɒt ɒn maɪ pleɪt/',
    zh: '手头的事情排满了（非常忙）',
    whyBetter: '直接说 very busy 偏生硬；老外用 on my plate（盘子里堆满了），委婉礼貌又特别有画面感。',
    chunkWords: [
      { word: 'plate', ipa: '/pleɪt/', zh: '盘子 → 比喻“待办任务盘”' },
      { word: 'a lot on', ipa: '/ə lɒt ɒn/', zh: '堆满在…之上（表负荷重）' }
    ],
    exampleEn: "I'd love to help with the slides, but I have a lot on my plate this week.",
    exampleZh: '我很想帮你做 PPT，但这周我手上的事情真的排满了。',
    sentenceChunks: [
      { en: "I'd love to help", zh: '我很想帮忙' },
      { en: 'with the slides,', zh: '做这份 PPT，' },
      { en: 'but I have a lot on my plate', zh: '但我手头事排满了', core: true },
      { en: 'this week.', zh: '这周。' }
    ],
    visualCaption: '桌面积满任务 = 手头排得满满当当',
    imageUrl: '/assets/feed/plate.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_c1',
    type: 'collocation',
    level: 'B1',
    topic: '职场与日常',
    headlinePre: '累到没电？',
    headlineMark: '别只说 very tired',
    headlineSub: '用 burnout 语块，精准表达“被彻底掏空”',
    chunk: 'prevent burnout',
    word: 'burnout',
    ipa: '/ˈbɜːrnaʊt/',
    pos: 'n.',
    zh: '精力耗尽；职业/学习倦怠',
    hook: 'burn（烧）+ out（光）= 像电池彻底烧干一样，不是普通累，是“一点电都没了”。',
    chunkWords: [
      { word: 'prevent', ipa: '/prɪˈvent/', zh: '提前防止、避免' },
      { word: 'burn + out', ipa: '/ˈbɜːrnaʊt/', zh: '烧光 → 精力透支/倦怠' }
    ],
    collocations: [
      { en: 'prevent burnout', zh: '避免精力透支' },
      { en: 'feel completely burned out', zh: '感觉被彻底掏空' }
    ],
    exampleEn: 'Taking a short walk after lunch really helps me prevent burnout.',
    exampleZh: '午饭后散一小会儿步，真的能帮我避免精力透支。',
    sentenceChunks: [
      { en: 'Taking a short walk', zh: '散一小会儿步' },
      { en: 'after lunch', zh: '午饭后' },
      { en: 'really helps me', zh: '真的能帮我' },
      { en: 'prevent burnout.', zh: '避免精力透支。', core: true }
    ],
    visualCaption: 'burn + out = 电量烧干，停下来回回血',
    imageUrl: '/assets/feed/battery.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_t1',
    type: 'trap',
    level: 'B1',
    topic: '高频易混坑',
    headlinePre: '一字之差，',
    headlineMark: '90% 的人常说反',
    headlineSub: '“现在已经习惯了” vs “过去常常”，2 秒分清',
    chunk: 'be used to doing',
    stem: 'I _____ getting up early now, so 7 a.m. feels easy.',
    fullSentence: 'I am used to getting up early now, so 7 a.m. feels easy.',
    clue: '想表达「我现在已经习惯早起了」，该选哪一个？',
    options: [
      { label: 'am used to', hint: '现在习惯于 + doing' },
      { label: 'used to', hint: '过去常常 + do' }
    ],
    answerIndex: 0,
    tip: '秒记口诀：有 be（am/is/are used to）= 现在已经习惯了（后接 doing）；没 be（used to）= 以前常常但现在不了（后接动词原形）。'
  },
  {
    id: 'starter_d1',
    type: 'deconstruct',
    level: 'B2',
    topic: '轻松读外刊',
    headlinePre: '按语块拆长句，',
    headlineMark: '一眼看懂还能套用',
    headlineSub: '学会 matter far more than 语块，讲观点立刻高级',
    chunk: 'matter far more than',
    fullSentence: 'Small daily habits matter far more than occasional bursts of motivation.',
    backbone: 'Small habits matter far more than motivation.',
    zh: '每天的小习惯，远比偶尔的三分钟热度重要得多。',
    pattern: 'A matter(s) far more than B',
    patternZh: 'A 远比 B 重要得多（表达观点、写总结百搭高级句型）',
    chunkWords: [
      { word: 'matter', ipa: '/ˈmætər/', zh: '作动词 = 重要、有分量' },
      { word: 'far more than', ipa: '/fɑːr mɔːr ðæn/', zh: '远胜于、远远超过' }
    ],
    sentenceChunks: [
      { en: 'Small daily habits', zh: '每天的小习惯' },
      { en: 'matter far more than', zh: '远比……重要得多', core: true },
      { en: 'occasional bursts', zh: '偶尔的爆发' },
      { en: 'of motivation.', zh: '（三分钟热度）动力。' }
    ],
    swapExamples: [
      { en: 'Clear communication matters far more than perfect grammar.', zh: '清晰沟通远比语法完美重要得多。' },
      { en: 'Showing up every day matters far more than studying for 5 hours once.', zh: '每天露面学一点，远比偶尔猛学五小时重要。' }
    ],
    visualCaption: '每天稳稳迈一步，远胜偶尔爆发',
    imageUrl: '/assets/feed/steps.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_u2',
    type: 'upgrade',
    level: 'B1',
    topic: '地道口语',
    headlinePre: '开会接话，',
    headlineMark: '别总夸 very good',
    headlineSub: '用 make a lot of sense，听起来既认同又专业',
    chunk: 'make a lot of sense',
    basicPhrase: 'I think your idea is very good.',
    nativePhrase: 'That makes a lot of sense',
    ipa: '/ðæt meɪks ə lɒt əv sens/',
    zh: '这很有道理 / 我非常认同',
    whyBetter: '开会或聊天接话时，very good 听起来像老师夸学生；That makes a lot of sense 既自然又专业。',
    chunkWords: [
      { word: 'make sense', ipa: '/meɪk sens/', zh: '合情合理、讲得通' },
      { word: 'a lot of', ipa: '/ə lɒt əv/', zh: '强调“非常有道理”' }
    ],
    exampleEn: 'Starting with a small test group? Yeah, that makes a lot of sense.',
    exampleZh: '先从小范围测试开始？嗯，这听起来很有道理。',
    sentenceChunks: [
      { en: 'Starting with', zh: '先从……开始' },
      { en: 'a small test group?', zh: '一个小测试组？' },
      { en: 'Yeah, that makes a lot of sense.', zh: '嗯，这非常有道理。', core: true }
    ],
    visualCaption: '听完立刻接一句：That makes a lot of sense!',
    imageUrl: '/assets/feed/bulb.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_c2',
    type: 'collocation',
    level: 'B1',
    topic: '日常高频',
    headlinePre: '万能高频语块，',
    headlineMark: '搞定“想明白/解决”',
    headlineSub: '从算账到解决难题，老外天天挂在嘴边的 figure out',
    chunk: 'figure out a way',
    word: 'figure out',
    ipa: '/ˈfɪɡjər aʊt/',
    pos: 'phr. v.',
    zh: '想明白；搞清楚；找到办法',
    hook: '比 solve / understand 更地道百搭：从算账到解决人生难题，老外天天都在说 figure out。',
    chunkWords: [
      { word: 'figure', ipa: '/ˈfɪɡjər/', zh: '原指“算数字” → 琢磨、推演' },
      { word: 'out', ipa: '/aʊt/', zh: '得出结果 → 彻底搞明白' }
    ],
    collocations: [
      { en: 'figure out a way', zh: '想出一个办法' },
      { en: 'figure out what went wrong', zh: '搞清楚哪儿出了问题' }
    ],
    exampleEn: "Don't stress too much—we'll figure out a way together.",
    exampleZh: '别太焦虑了，我们一起总会想出办法的。',
    sentenceChunks: [
      { en: "Don't stress too much—", zh: '别太焦虑了——' },
      { en: "we'll figure out a way", zh: '我们总会想出办法', core: true },
      { en: 'together.', zh: '一起搞定。' }
    ],
    imageUrl: '/assets/feed/compass.jpg',
    imageSource: 'photo'
  }
];

export const DEFAULT_PREP_PRESETS = [
  { id: 'workplace', label: '💼 职场高频替换', level: 'B1', description: '开会、同步进度立刻能用' },
  { id: 'daily', label: '☕ 日常口语救命句', level: 'B1', description: '聊天表达情绪更自然' },
  { id: 'reading', label: '📰 轻松外刊句型', level: 'B2', description: '高阶观点简洁地道表达' }
];

const FALLBACK_PHOTOS = {
  upgrade: '/assets/feed/plate.jpg',
  collocation: '/assets/feed/battery.jpg',
  deconstruct: '/assets/feed/steps.jpg',
  trap: '/assets/feed/compass.jpg'
};

let prepPollTimer = null;
let lastKnownReadyJobIds = new Set();

function cardUid(prefix, id) {
  return `${prefix}_${id}_${Math.random().toString(36).slice(2, 6)}`;
}

export function mapPreparedCardsToSlides(cards = [], packMeta = {}, mutedSet = new Set()) {
  return (cards || [])
    .filter(c => c && !mutedSet.has(c.id))
    .map(c => ({
      ...c,
      uid: cardUid(c.type || 'prep', c.id || 'c'),
      packId: packMeta.id || c.packId || null,
      packTitle: packMeta.title || c.packTitle || '',
      isPrepared: true
    }));
}

// ============================================================================
// Smart Chunk Normalization (Ensures EVERY Card Has Chunk + Words + Chunked Sentence)
// ============================================================================

function autoSegmentSentence(sentence, coreChunk = '') {
  const clean = String(sentence || '').trim();
  if (!clean) return [];
  const core = String(coreChunk || '').replace(/\.\.\.|[+]/g, '').trim();

  // If the core chunk appears inside the sentence, split cleanly around it!
  if (core && core.length >= 3) {
    const idx = clean.toLowerCase().indexOf(core.toLowerCase());
    if (idx !== -1) {
      const before = clean.slice(0, idx).trim();
      const matched = clean.slice(idx, idx + core.length).trim();
      const after = clean.slice(idx + core.length).trim();
      const segs = [];
      if (before) {
        before.split(/(?<=[,;—])\s+/).filter(Boolean).forEach(part => segs.push({ en: part, core: false }));
      }
      segs.push({ en: matched, core: true });
      if (after) {
        after.split(/(?<=[,;—])\s+/).filter(Boolean).forEach(part => segs.push({ en: part, core: false }));
      }
      return segs;
    }
  }

  // Otherwise split by natural clause boundaries / ~4-word breathable groups
  const clauses = clean.split(/(?<=[,;—?!])\s+/).filter(Boolean);
  if (clauses.length >= 2) {
    return clauses.map((c, i) => ({ en: c, core: i === 0 }));
  }
  const words = clean.split(/\s+/);
  if (words.length <= 5) return [{ en: clean, core: true }];
  const mid = Math.ceil(words.length / 2);
  return [
    { en: words.slice(0, mid).join(' '), core: true },
    { en: words.slice(mid).join(' '), core: false }
  ];
}

function deriveChunkCardView(card) {
  const coreChunk =
    card.chunk ||
    (card.type === 'upgrade' ? card.nativePhrase
      : card.type === 'collocation' ? (card.collocations?.[0]?.en || card.word)
        : card.type === 'deconstruct' ? (card.pattern || card.backbone)
          : card.options?.[card.answerIndex]?.label) ||
    card.word ||
    '';

  const headlinePre = card.headlinePre || (
    card.type === 'upgrade' ? '地道表达升级，'
      : card.type === 'collocation' ? '高频核心语块，'
        : card.type === 'deconstruct' ? '按语块拆长句，'
          : '2 秒避开易混坑，'
  );

  const headlineMark = card.headlineMark || (
    card.type === 'upgrade' ? (card.zh ? card.zh.slice(0, 11) : '告别中式说法')
      : card.type === 'collocation' ? `记住 ${card.word || coreChunk}`
        : card.type === 'deconstruct' ? '一眼看懂还能套用'
          : '选出正确语块'
  );

  const headlineSub = card.headlineSub || (
    card.type === 'upgrade' && card.basicPhrase ? `少说 ${card.basicPhrase} → 换成更自然的母语语块`
      : card.type === 'collocation' ? (card.hook || card.zh || '背搭配语块，开口直接连读')
        : card.type === 'deconstruct' ? (card.patternZh || '把长句按意群拆成 3–4 个语块秒懂')
          : (card.clue || '高频日常易混辨析')
  );

  let chunkWords = Array.isArray(card.chunkWords) && card.chunkWords.length > 0 ? card.chunkWords : [];
  if (chunkWords.length === 0) {
    if (Array.isArray(card.collocations) && card.collocations.length > 0) {
      chunkWords = card.collocations.slice(0, 2).map(c => ({ word: c.en, ipa: '', zh: c.zh || '高频地道搭配' }));
    } else if (card.word) {
      chunkWords = [{ word: card.word, ipa: card.ipa || '', zh: card.zh || '语块核心词' }];
    } else {
      const tokens = String(coreChunk).match(/[A-Za-z][A-Za-z'-]{2,}/g) || [];
      const picked = tokens.filter(t => !/^(the|and|for|with|this|that|your|you|have|are)$/i.test(t)).slice(0, 2);
      chunkWords = picked.map(w => ({ word: w, ipa: '', zh: card.zh ? `构成「${card.zh.slice(0, 10)}」` : '语块核心词' }));
    }
  }

  const fullSentence = card.exampleEn || card.fullSentence || '';
  const sentenceZh = card.exampleZh || card.zh || '';
  const sentenceChunks = Array.isArray(card.sentenceChunks) && card.sentenceChunks.length > 0
    ? card.sentenceChunks
    : autoSegmentSentence(fullSentence, coreChunk);

  const thumbUrl = card.imageUrl || FALLBACK_PHOTOS[card.type] || '/assets/feed/compass.jpg';

  const footerNote = card.type === 'upgrade' && card.basicPhrase
    ? `少说 ${card.basicPhrase}`
    : card.type === 'deconstruct' && card.swapExamples?.[0]?.en
      ? `套用：${card.swapExamples[0].en}`
      : (card.whyBetter || card.hook || card.patternZh || '以语块为单位记忆，开口更顺滑');

  return {
    coreChunk,
    headlinePre,
    headlineMark,
    headlineSub,
    chunkWords: chunkWords.slice(0, 2),
    fullSentence,
    sentenceZh,
    sentenceChunks,
    thumbUrl,
    footerNote
  };
}

// ============================================================================
// Background Prep Sync & Non-Blocking Polling
// ============================================================================

export function getActivePrepJob(ui) {
  return (ui.prepJobs || []).find(j => ['queued', 'drafting', 'painting'].includes(j.status)) || null;
}

export function getPendingReadyPack(ui) {
  if (!ui.pendingReadyPackId) return null;
  return (ui.preparedPacks || []).find(p => p.id === ui.pendingReadyPackId) || null;
}

function stopPrepPolling() {
  if (prepPollTimer) {
    clearTimeout(prepPollTimer);
    prepPollTimer = null;
  }
}

export async function hydratePreparedFeed(ctx, { initialLoad = false } = {}) {
  const { state, ui } = ctx;
  const snap = await fetchPreparedFeed(state.settings?.apiBase || '');
  if (!snap || !snap.ok) return null;

  const prevReadyIds = new Set(lastKnownReadyJobIds);
  ui.preparedPacks = Array.isArray(snap.packs) ? snap.packs : [];
  ui.prepJobs = Array.isArray(snap.jobs) ? snap.jobs : [];
  ui.prepPresets = Array.isArray(snap.presets) && snap.presets.length ? snap.presets : DEFAULT_PREP_PRESETS;
  if (snap.plan) {
    ui.prepPlan = snap.plan;
    if (!ui.prepLevel && snap.plan.level) ui.prepLevel = snap.plan.level;
  }

  if (initialLoad) {
    ui.prepJobs.forEach(j => {
      if (j.status === 'ready') lastKnownReadyJobIds.add(j.id);
    });
    if (ui.preparedPacks.length > 0 && (ui.feedFilter || 'all') === 'all') {
      const muted = new Set(state.mutedCardIds || []);
      const firstPack = ui.preparedPacks[0];
      const serverSlides = mapPreparedCardsToSlides(firstPack.cards, firstPack, muted);
      if (serverSlides.length > 0) {
        const nonStarterRest = (ui.feedDeck || []).filter(c => !c.isStarterFallback && c.packId !== firstPack.id);
        ui.feedDeck = [...serverSlides, ...nonStarterRest];
        ctx.render();
      }
    }
  } else {
    const newlyReady = ui.prepJobs.find(j => j.status === 'ready' && j.packId && !prevReadyIds.has(j.id));
    ui.prepJobs.forEach(j => {
      if (j.status === 'ready') lastKnownReadyJobIds.add(j.id);
    });
    if (newlyReady) {
      ui.pendingReadyPackId = newlyReady.packId;
      ctx.playSound?.('correct');
      ctx.showToast(`✨ 后台备课完成：「${newlyReady.packTitle || newlyReady.title}」已配图就绪，点顶部胶囊立刻开刷！`);
    }
    ctx.render();
  }

  const active = getActivePrepJob(ui);
  stopPrepPolling();
  if (active) {
    prepPollTimer = setTimeout(() => {
      hydratePreparedFeed(ctx, { initialLoad: false });
    }, 1400);
  }
  return snap;
}

export async function enqueueBackgroundPrep(ctx, { sourceText = '', topic = '', level = '' } = {}) {
  const { state, ui } = ctx;
  const targetLevel = level || ui.prepLevel || state.settings?.difficultyThreshold || 'B1';
  const painWords = Object.values(state.deckWords || {})
    .filter(w => (w.lapses || 0) >= 1)
    .slice(0, 6)
    .map(w => w.word);

  try {
    const res = await requestFeedPrep({
      sourceText,
      topic,
      level: targetLevel,
      knownWords: state.knownWords || [],
      painWords
    }, state.settings?.apiBase || '');

    if (res?.job) {
      ui.prepJobs = [res.job, ...(ui.prepJobs || []).filter(j => j.id !== res.job.id)].slice(0, 12);
      ui.sheet = null;
      ui.importText = '';
      ctx.playSound?.('tap');
      ctx.showToast(`🎨 已交给后台按 Chunk 精编与配图（${targetLevel} 实用级），备好立刻提示！`);
      ctx.render();
      stopPrepPolling();
      prepPollTimer = setTimeout(() => hydratePreparedFeed(ctx, { initialLoad: false }), 700);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function triggerDailyPlanPrep(ctx, { topic, level }) {
  const { state, ui } = ctx;
  const targetLevel = level || ui.prepLevel || 'B1';
  const targetTopic = topic || ui.prepPlan?.topic || 'workplace';
  try {
    const res = await saveDailyPrepPlan({
      topic: targetTopic,
      level: targetLevel,
      autoPrep: true,
      triggerNow: true,
      knownWords: state.knownWords || []
    }, state.settings?.apiBase || '');
    if (res?.plan) ui.prepPlan = res.plan;
    if (res?.job) {
      ui.prepJobs = [res.job, ...(ui.prepJobs || []).filter(j => j.id !== res.job.id)].slice(0, 12);
    }
    ui.sheet = null;
    ctx.playSound?.('tap');
    ctx.showToast(`🎨 后台正在为你备课「${targetLevel}」语块海报卡，稍等片刻…`);
    ctx.render();
    stopPrepPolling();
    prepPollTimer = setTimeout(() => hydratePreparedFeed(ctx, { initialLoad: false }), 700);
    return true;
  } catch {
    return false;
  }
}

export function injectPreparedPackToTop(ctx, packId) {
  const { state, ui } = ctx;
  const pack = (ui.preparedPacks || []).find(p => p.id === packId) || ui.preparedPacks?.[0];
  if (!pack) {
    ctx.showToast('暂无可加载的精装卡包');
    return false;
  }
  const muted = new Set(state.mutedCardIds || []);
  const freshSlides = mapPreparedCardsToSlides(pack.cards, pack, muted);
  if (!freshSlides.length) {
    ctx.showToast('这个卡包里的表达你都已经标记掌握啦！');
    return false;
  }
  const rest = (ui.feedDeck || []).filter(c => c.packId !== pack.id);
  ui.feedDeck = [...freshSlides, ...rest];
  ui.feedActiveIdx = 0;
  ui.feedScrollPending = 0;
  ui.tab = 'today';
  ui.sheet = null;
  if (ui.pendingReadyPackId === pack.id) {
    ui.pendingReadyPackId = null;
  }
  ctx.playSound?.('correct');
  ctx.showToast(`✨ 已置顶「${pack.title}」（${freshSlides.length} 张语块海报卡）`);
  ctx.render();
  return true;
}

// ============================================================================
// Editorial Knowledge Infographic Chunk Poster Renderers
// Visual language inspired directly by 01 -> ↓ -> 02 -> ↓ -> 03 poster cards:
//   - Warm paper canvas (#FAF8F2) + Bold black title with yellow highlighter
//   - 01 Teal Card (left real photo thumbnail + right bold Core Chunk)
//   - ↓ Deep Teal Arrow + concise Chinese step bridge
//   - 02 Teal Card (Core Words inside this Chunk, tappable for audio)
//   - ↓ Deep Teal Arrow + concise Chinese step bridge
//   - 03 Warm Apricot/Orange Highlight Card (Example sentence segmented by Chunks!)
//   - Thin ink divider footer with takeaway on left & bold Teal B1/B2 anchor on right
//   - Strictly 1–2 bottom thumb buttons!
// ============================================================================

function renderDownFlowBridge(label) {
  return `
    <div class="flex items-center gap-2.5 pl-6 py-0.5 select-none">
      <svg class="w-4 h-5 shrink-0" viewBox="0 0 18 22" fill="none" aria-hidden="true">
        <path d="M9 1V16M9 16L3 10.5M9 16L15 10.5" stroke="var(--poster-teal)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span class="text-xs font-extrabold" style="color:var(--poster-ink);">${esc(label)}</span>
    </div>
  `;
}

function renderChunkPosterSlide(ctx, card, idx, total, renderTopStrip, getCardState, opts = {}) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);
  const v = deriveChunkCardView(card);
  const step1Tag = opts.step1Tag || '核心语块';
  const step2Tag = opts.step2Tag || '语块单词';
  const step3Tag = opts.step3Tag || '语块例句';
  const bridge1 = opts.bridge1 || '拆解语块里的核心单词';
  const bridge2 = opts.bridge2 || '按 Chunk 语块切分整句，直接跟读';
  const topLabel = opts.topLabel || `🧩 Chunk 语块 · ${card.level || 'B1'}`;

  return `
    <section class="feed-slide feed-tone-poster px-4 pt-2.5 pb-3" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderTopStrip(ctx, idx, total, topLabel)}

      <!-- Center Infographic Poster Canvas -->
      <div class="flex-1 flex flex-col justify-center py-1.5 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-2">
          <!-- Poster Bold Headline + Yellow Highlighter Stroke + Mute Button -->
          <div class="space-y-1">
            <div class="flex items-start justify-between gap-2">
              <h2 class="text-[22px] font-black tracking-tight leading-tight m-0" style="color:var(--poster-ink);">
                <span>${esc(v.headlinePre)}</span><span class="poster-headline-mark">${esc(v.headlineMark)}</span>
              </h2>
              ${card.id ? `
                <button type="button" data-action="feed-mute-easy" data-uid="${esc(card.uid)}" data-card-id="${esc(card.id)}"
                  class="m-tap shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border-0"
                  style="background:color-mix(in srgb, var(--poster-ink) 7%, transparent); color:var(--poster-muted);">
                  太简单
                </button>
              ` : ''}
            </div>
            <p class="text-xs font-extrabold m-0 leading-snug" style="color:var(--poster-ink); opacity:0.86;">
              ${esc(v.headlineSub)}
            </p>
          </div>

          <!-- 3-Step Vertical Infographic Flow (with right dashed shortcut accent on larger screens) -->
          <div class="space-y-1">
            <!-- STEP 01: Core Chunk + Left Real Photo Thumbnail -->
            <button type="button" data-action="speak" data-text="${esc(v.coreChunk)}"
              class="poster-step-teal m-tap w-full p-2.5 text-left flex items-center gap-3">
              <div class="relative w-[88px] h-[68px] rounded-xl overflow-hidden shrink-0 border border-black/10 bg-black/5">
                <img src="${esc(v.thumbUrl)}" alt="${esc(card.visualCaption || v.coreChunk)}"
                  class="w-full h-full object-cover block" />
              </div>
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex items-center justify-between gap-1.5">
                  <div class="inline-flex items-center gap-1.5">
                    <span class="poster-num text-sm">01</span>
                    <span class="poster-pill-teal">${esc(step1Tag)}</span>
                  </div>
                  <span style="color:var(--poster-teal);">${ICONS.volume}</span>
                </div>
                <div class="text-[17px] font-black leading-tight tracking-tight break-words" style="color:var(--poster-ink);">
                  ${esc(v.coreChunk)}
                </div>
                <div class="text-xs font-bold truncate" style="color:var(--poster-muted);">
                  ${esc(card.zh || card.patternZh || '')}
                </div>
              </div>
            </button>

            ${renderDownFlowBridge(bridge1)}

            <!-- STEP 02: Core Words Inside the Chunk -->
            <div class="poster-step-teal p-2.5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="inline-flex items-center gap-1.5">
                  <span class="poster-num text-sm">02</span>
                  <span class="poster-pill-teal">${esc(step2Tag)}</span>
                </div>
                <span class="text-xs font-bold" style="color:var(--poster-muted);">轻点单词听发音</span>
              </div>
              <div class="grid ${v.chunkWords.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2">
                ${v.chunkWords.map(cw => `
                  <button type="button" data-action="speak" data-text="${esc(cw.word.replace(/\s*\+\s*/g, ''))}"
                    class="poster-word-chip m-tap px-2.5 py-2 text-left space-y-0.5">
                    <div class="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span class="text-sm font-black leading-tight" style="color:var(--poster-ink);">${esc(cw.word)}</span>
                      ${cw.ipa ? `<span class="text-xs font-mono" style="color:var(--poster-teal);">${esc(cw.ipa)}</span>` : ''}
                    </div>
                    <div class="text-xs font-semibold leading-snug" style="color:var(--poster-muted);">${esc(cw.zh)}</div>
                  </button>
                `).join('')}
              </div>
            </div>

            ${renderDownFlowBridge(bridge2)}

            <!-- STEP 03: Warm Orange Climax Card — Example Sentence Broken Down by Chunks -->
            <div class="poster-step-orange p-2.5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="inline-flex items-center gap-1.5">
                  <span class="poster-num text-sm">03</span>
                  <span class="poster-pill-orange">${esc(step3Tag)}</span>
                </div>
                <button type="button" data-action="speak" data-text="${esc(v.fullSentence)}"
                  class="m-tap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold border-0"
                  style="background:rgba(255,255,255,0.72); color:var(--poster-orange);">
                  ${ICONS.volume}<span>整句原音</span>
                </button>
              </div>

              <!-- Breathable Chunk-by-Chunk Sentence Pills (tap any chunk to hear it!) -->
              <div class="flex flex-wrap items-center leading-normal text-sm">
                ${v.sentenceChunks.map(seg => `
                  <button type="button" data-action="speak" data-text="${esc(seg.en)}"
                    class="m-tap text-left ${seg.core ? 'poster-chunk-core' : 'poster-chunk-seg'}">
                    ${esc(seg.en)}
                  </button>
                `).join('')}
              </div>

              ${v.sentenceZh ? `
                <div class="text-xs font-bold leading-snug" style="color:var(--poster-ink); opacity:0.8;">
                  ${esc(v.sentenceZh)}
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Editorial Footer Summary Bar (Inspired by the 65.4% Anchor Bar) -->
          <div class="poster-footer-bar pt-2 flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="text-xs font-extrabold leading-snug line-clamp-2" style="color:var(--poster-ink);">
                ${esc(v.footerNote)}
              </div>
              <div class="text-xs font-semibold truncate" style="color:var(--poster-muted);">
                ${esc(card.topic || '职场与日常')} · ${card.imageSource === 'ai' ? 'AI 实景' : card.imageSource === 'web_photo' ? '网络实拍' : '实景语块卡'}
              </div>
            </div>
            <div class="poster-big-metric text-[32px] shrink-0 font-mono">
              ${esc(card.level || 'B1')}
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Ergonomic Buttons -->
      <div class="space-y-1 pt-1.5">
        ${st.rated ? `
          <button type="button" data-action="feed-next" class="btn-3d btn-3d-soft w-full py-3.5 text-sm">
            <span>${st.needsRetry ? '已安排 3 屏后再练 · 继续上滑' : '已收下语块 · 上滑下一条'}</span>${ICONS.chevUp}
          </button>
        ` : `
          <div class="grid grid-cols-2 gap-3">
            <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="0"
              class="btn-3d btn-3d-soft py-3.5 text-sm" style="color:var(--poster-orange); border-color:color-mix(in srgb, var(--poster-orange) 40%, var(--border));">
              <span>🔁 稍后再练</span>
            </button>
            <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="1"
              class="btn-3d btn-3d-emerald py-3.5 text-sm">
              ${ICONS.check}<span>记住了</span>
            </button>
          </div>
        `}
        ${idx === 0 ? `<div class="text-center text-xs font-semibold" style="color:var(--poster-muted);">↑ 上滑刷下一条 · 点任意语块即可听发音</div>` : ''}
      </div>
    </section>
  `;
}

// 1. 地道升级语块海报卡
export function renderUpgradeSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  return renderChunkPosterSlide(ctx, card, idx, total, renderTopStrip, getCardState, {
    topLabel: `🔥 地道语块 · ${card.level || 'B1'}`,
    step1Tag: '地道语块',
    step2Tag: '语块核心词',
    step3Tag: '语块例句实战',
    bridge1: '拆开语块里的核心单词',
    bridge2: '按 Chunk 放进真实场景例句'
  });
}

// 2. 高频搭配语块海报卡
export function renderCollocationSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  return renderChunkPosterSlide(ctx, card, idx, total, renderTopStrip, getCardState, {
    topLabel: `💡 搭配语块 · ${card.level || 'B1'}`,
    step1Tag: '高频语块',
    step2Tag: '拆解核心词',
    step3Tag: '整句按块跟读',
    bridge1: '看懂构成语块的关键词',
    bridge2: '按 Chunk 语块连成完整好句'
  });
}

// 3. 原句语块剥壳海报卡
export function renderDeconstructSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  return renderChunkPosterSlide(ctx, card, idx, total, renderTopStrip, getCardState, {
    topLabel: `🔪 句型语块 · ${card.level || 'B2'}`,
    step1Tag: '核心骨架',
    step2Tag: '骨架关键词',
    step3Tag: '整句语块切分',
    bridge1: '吃透骨架里的关键实词',
    bridge2: '按 Chunk 拆开原句直接套用'
  });
}

// 4. 真实易混陷阱 2 选 1（统一暖纸张 + 墨绿/橙色信息图海报风）
export function renderTrapSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);
  const answered = st.chosenIdx !== null && st.chosenIdx !== undefined;
  const isRight = answered && st.chosenIdx === card.answerIndex;
  const v = deriveChunkCardView(card);

  return `
    <section class="feed-slide feed-tone-poster px-4 pt-2.5 pb-3" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderTopStrip(ctx, idx, total, `⚡ 语块避坑 · ${card.level || 'B1'}`)}

      <div class="flex-1 flex flex-col justify-center py-2 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-2.5">
          <!-- Poster Bold Headline + Yellow Highlighter -->
          <div class="space-y-1">
            <div class="flex items-start justify-between gap-2">
              <h2 class="text-[22px] font-black tracking-tight leading-tight m-0" style="color:var(--poster-ink);">
                <span>${esc(v.headlinePre)}</span><span class="poster-headline-mark">${esc(v.headlineMark)}</span>
              </h2>
              ${card.id ? `
                <button type="button" data-action="feed-mute-easy" data-uid="${esc(card.uid)}" data-card-id="${esc(card.id)}"
                  class="m-tap shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border-0"
                  style="background:color-mix(in srgb, var(--poster-ink) 7%, transparent); color:var(--poster-muted);">
                  太简单
                </button>
              ` : ''}
            </div>
            <p class="text-xs font-extrabold m-0 leading-snug" style="color:var(--poster-ink); opacity:0.86;">
              ${esc(v.headlineSub)}
            </p>
          </div>

          <!-- STEP 01: Sentence Context with Chunk Blank -->
          <button type="button" data-action="speak" data-text="${esc(card.fullSentence)}"
            class="poster-step-teal m-tap w-full p-3.5 text-left space-y-2 block">
            <div class="flex items-center justify-between gap-2">
              <div class="inline-flex items-center gap-1.5">
                <span class="poster-num text-sm">01</span>
                <span class="poster-pill-teal">高频语境句</span>
              </div>
              <span style="color:var(--poster-teal);">${ICONS.volume}</span>
            </div>
            <p class="text-lg font-black leading-relaxed m-0" style="color:var(--poster-ink);">
              ${esc(card.stem).replace(/_____/g, `<span class="poster-chunk-core font-mono">${answered ? esc(card.options?.[card.answerIndex]?.label || '_____') : '_____'}</span>`)}
            </p>
            <div class="text-xs font-bold" style="color:var(--poster-muted);">
              💡 ${esc(card.clue || '选出更地道正确的语块')}
            </div>
          </button>

          ${renderDownFlowBridge(answered ? '看一句秒懂区别口诀' : '对比下面两个极易混用的语块')}

          <!-- STEP 02: Contrasting Chunks / Answer Takeaway -->
          ${!answered ? `
            <div class="poster-step-orange p-3 space-y-2">
              <div class="inline-flex items-center gap-1.5">
                <span class="poster-num text-sm">02</span>
                <span class="poster-pill-orange">2 选 1 速辨</span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                ${(card.options || []).slice(0, 2).map((opt, oIdx) => `
                  <div class="p-2.5 rounded-xl bg-white/80 border border-black/10 space-y-0.5">
                    <div class="text-sm font-black font-mono" style="color:var(--poster-ink);">${oIdx === 0 ? 'A.' : 'B.'} ${esc(opt.label)}</div>
                    <div class="text-xs font-semibold" style="color:var(--poster-muted);">${esc(opt.hint || '点下方按钮作答')}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : `
            <div class="poster-step-orange p-3.5 space-y-1.5 anim-card">
              <div class="inline-flex items-center gap-1.5">
                <span class="poster-num text-sm">02</span>
                <span class="${isRight ? 'poster-pill-teal' : 'poster-pill-orange'}">
                  ${isRight ? '✓ 秒选避坑成功 +20 XP' : '✗ 记牢这句区别口诀'}
                </span>
              </div>
              <p class="text-xs font-bold leading-relaxed m-0" style="color:var(--poster-ink);">${esc(card.tip)}</p>
            </div>
          `}

          <!-- Footer Summary Bar -->
          <div class="poster-footer-bar pt-2 flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="text-xs font-extrabold truncate" style="color:var(--poster-ink);">
                避坑目标语块：${esc(v.coreChunk)}
              </div>
              <div class="text-xs font-semibold truncate" style="color:var(--poster-muted);">
                ${esc(card.topic || '高频易混坑')} · 选完立刻听整句原音
              </div>
            </div>
            <div class="poster-big-metric text-[32px] shrink-0 font-mono">
              ${esc(card.level || 'B1')}
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Choice Buttons -> 1 Continue Button -->
      <div class="pt-1.5">
        ${!answered ? `
          <div class="grid grid-cols-2 gap-3">
            ${(card.options || []).slice(0, 2).map((opt, oIdx) => `
              <button type="button" data-action="feed-trap-pick" data-uid="${esc(card.uid)}" data-opt="${oIdx}"
                class="btn-3d ${oIdx === 0 ? 'btn-3d-emerald' : 'btn-3d-coral'} py-3.5 px-3 text-center">
                <span class="font-mono text-base font-extrabold">${esc(opt.label)}</span>
              </button>
            `).join('')}
          </div>
        ` : `
          <button type="button" data-action="feed-next"
            class="btn-3d ${isRight ? 'btn-3d-emerald' : 'btn-3d-coral'} w-full py-3.5 text-sm">
            <span>继续上滑</span>${ICONS.chevUp}
          </button>
        `}
      </div>
    </section>
  `;
}

// ============================================================================
// Action Handler for Prepared Cards & Background Prep Controls
// ============================================================================

export function handlePreparedCardAction(act, el, ctx, { getCardState, advanceToNextSlide }) {
  const { state, ui } = ctx;

  switch (act) {
    case 'feed-open-ready-pack': {
      const packId = el.dataset.packId || ui.pendingReadyPackId || ui.preparedPacks?.[0]?.id;
      injectPreparedPackToTop(ctx, packId);
      return true;
    }

    case 'feed-set-prep-level': {
      const lv = el.dataset.level || 'B1';
      ui.prepLevel = lv;
      state.settings.difficultyThreshold = lv;
      ctx.saveState();
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'feed-prep-preset': {
      const topicId = el.dataset.topic || 'workplace';
      const lv = ui.prepLevel || 'B1';
      triggerDailyPlanPrep(ctx, { topic: topicId, level: lv }).then(ok => {
        if (!ok) {
          ctx.showToast('后台服务暂不可用，请稍后重试');
        }
      });
      return true;
    }

    case 'feed-prep-rate': {
      const uid = el.dataset.uid;
      const isKnown = el.dataset.known === '1';
      const st = getCardState(ui, uid);
      const card = (ui.feedDeck || []).find(c => c.uid === uid);

      if (st.rated) {
        advanceToNextSlide(ctx, 30);
        return true;
      }

      st.rated = true;
      st.needsRetry = !isKnown;

      if (isKnown) {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        recordTodayReview(18);
        ctx.playSound?.(ui.feedCombo >= 2 ? 'combo' : 'correct', ui.feedCombo);
        ctx.showToast(`已掌握语块 +18 XP${ui.feedCombo >= 2 ? ` 🔥×${ui.feedCombo}` : ''}`);
      } else {
        ui.feedCombo = 0;
        recordTodayReview(6);
        if (card) {
          const curIdx = (ui.feedDeck || []).findIndex(c => c.uid === uid);
          const insertAt = Math.min((ui.feedDeck || []).length, Math.max(curIdx + 3, 2));
          const retryCopy = {
            ...card,
            uid: cardUid('retry', card.id || 'c'),
            topic: `🔁 3屏后再练 · ${card.topic || '语块强化'}`
          };
          ui.feedDeck.splice(insertAt, 0, retryCopy);
        }
        ctx.playSound?.('wrong');
        ctx.showToast('没关系！已安排 3 屏后自然复现巩固 ↺');
      }

      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      advanceToNextSlide(ctx, 240);
      return true;
    }

    case 'feed-trap-pick': {
      const uid = el.dataset.uid;
      const optIdx = Number(el.dataset.opt);
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card || Number.isNaN(optIdx)) return true;
      const st = getCardState(ui, uid);
      if (st.chosenIdx !== null && st.chosenIdx !== undefined) return true;

      st.chosenIdx = optIdx;
      const isRight = optIdx === card.answerIndex;
      if (isRight) {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        recordTodayReview(20);
        ctx.playSound?.(ui.feedCombo >= 2 ? 'combo' : 'correct', ui.feedCombo);
        if (card.fullSentence) ctx.speakText(card.fullSentence);
      } else {
        ui.feedCombo = 0;
        recordTodayReview(5);
        const curIdx = (ui.feedDeck || []).findIndex(c => c.uid === uid);
        const insertAt = Math.min((ui.feedDeck || []).length, Math.max(curIdx + 3, 2));
        ui.feedDeck.splice(insertAt, 0, {
          ...card,
          uid: cardUid('retry_trap', card.id || 't'),
          topic: '🔁 再测一次'
        });
        ctx.playSound?.('wrong');
      }
      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'feed-mute-easy': {
      const uid = el.dataset.uid;
      const cardId = el.dataset.cardId;
      if (cardId) {
        if (!Array.isArray(state.mutedCardIds)) state.mutedCardIds = [];
        if (!state.mutedCardIds.includes(cardId)) state.mutedCardIds.push(cardId);
      }
      const curIdx = (ui.feedDeck || []).findIndex(c => c.uid === uid);
      if (curIdx !== -1 && ui.feedDeck.length > 1) {
        ui.feedDeck.splice(curIdx, 1);
        ui.feedActiveIdx = Math.min(curIdx, ui.feedDeck.length - 1);
        ui.feedScrollPending = ui.feedActiveIdx;
      }
      ctx.saveState();
      ctx.playSound?.('tap');
      ctx.showToast('已标记太简单，以后不再推送这条');
      ctx.render();
      return true;
    }

    default:
      return false;
  }
}

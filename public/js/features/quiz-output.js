// AI Interactive Quiz, Morpheme Builder Mini-Game & AI Writing Coach Output Studio (WT-4)
import { ICONS } from '../core/icons.js';
import { esc, normalizeWord, getCachedImage, recordTodayReview } from '../core/store.js';
import { DAY_MS, nowMs, computeRetention, isDue, applyReview, evaluateBadges } from '../core/srs-fsrs.js';

// Module-scoped session trackers
let quizSessionXp = 0;
let quizMissedWords = [];
let morphemeSessionXp = 0;
let morphemeNewBadges = [];

/**
 * Zero-specificity (:where) fallback styles for tactile 3D buttons & Morpheme Builder blocks.
 */
function ensureQuiz3dFallbackStyles() {
  if (typeof document === 'undefined' || document.getElementById('wt4-quiz-3d-style')) return;
  const style = document.createElement('style');
  style.id = 'wt4-quiz-3d-style';
  style.textContent = `
    :where(.btn-3d-primary) {
      background: var(--primary);
      color: var(--primary-foreground);
      border: 1px solid color-mix(in srgb, var(--primary) 80%, #000);
      border-bottom: 4px solid color-mix(in srgb, var(--primary) 70%, #000);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease;
    }
    :where(.btn-3d-primary:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-emerald) {
      background: color-mix(in srgb, var(--chart-2) 13%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-2) 48%, var(--border));
      border-bottom: 4px solid var(--chart-2);
      color: var(--chart-2);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease;
    }
    :where(.btn-3d-emerald:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-amber) {
      background: color-mix(in srgb, var(--chart-3) 13%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-3) 48%, var(--border));
      border-bottom: 4px solid var(--chart-3);
      color: var(--chart-3);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease;
    }
    :where(.btn-3d-amber:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-cobalt) {
      background: color-mix(in srgb, var(--chart-1) 13%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-1) 48%, var(--border));
      border-bottom: 4px solid var(--chart-1);
      color: var(--chart-1);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease;
    }
    :where(.btn-3d-cobalt:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-coral) {
      background: color-mix(in srgb, var(--chart-4) 13%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-4) 48%, var(--border));
      border-bottom: 4px solid var(--chart-4);
      color: var(--chart-4);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease;
    }
    :where(.btn-3d-coral:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
  `;
  document.head.appendChild(style);
}

// ============================================================================
// 1. RICH OFFLINE FALLBACK QUIZ BANK
// ============================================================================

function buildOfflineFallbackQuiz(focus = 'mixed') {
  const bank = [
    {
      id: 'fb_1',
      type: 'root_build',
      tag: '词根推义',
      targetWord: 'introspection',
      stem: 'Knowing that "intro-" means inward and "-spect-" means to look, what does "introspection" most closely mean?',
      hint: '构词公式：intro- (向内) + spect (看) + -ion',
      options: ['自我内省与向内审视', '对历史事件的回顾展', '高瞻远瞩的未来规划', '引人注目的外表装饰'],
      answerIndex: 0,
      explanation: 'intro-(向内) + spect(看) + -ion = 向内审视自己的思想与情绪，即“内省”。'
    },
    {
      id: 'fb_2',
      type: 'root_nuance',
      tag: '语境辨析',
      targetWord: 'exacerbate',
      stem: 'Protracted supply-chain delays only _____ existing economic vulnerabilities rather than resolving them.',
      hint: '词根 -acerb- 表示“尖锐、苦涩”',
      options: ['mitigate', 'exacerbate', 'ameliorate', 'concede'],
      answerIndex: 1,
      explanation: 'ex-(彻底) + acerb(尖锐) + -ate = 使危机或矛盾恶化加剧；mitigate（缓解）与 ameliorate（改良）均为反义词。'
    },
    {
      id: 'fb_3',
      type: 'root_build',
      tag: '词根推义',
      targetWord: 'proliferate',
      stem: 'We live in an era where generative AI tools _____ at an unprecedented pace across every creative industry.',
      hint: '词根 proli-(后代) + -fer-(承载孕育)',
      options: ['dwindle', 'defer', 'proliferate', 'concede'],
      answerIndex: 2,
      explanation: 'proli-(后代) + fer(孕育) + -ate = 大量繁殖涌现、激增扩散（常搭配 at an unprecedented pace）。'
    },
    {
      id: 'fb_4',
      type: 'root_nuance',
      tag: '语境辨析',
      targetWord: 'ambivalent',
      stem: 'Many educators remain deeply _____ about AI tutors: excited by personalization yet wary of cognitive atrophy.',
      hint: '词根 ambi-(两边) + -val-(力量)',
      options: ['resolute', 'ambivalent', 'incessant', 'conspicuous'],
      answerIndex: 1,
      explanation: 'ambi-(两边) + val(力量) + -ent = 两股力量在内心拉扯，即“既爱又恨、矛盾心理的”。'
    },
    {
      id: 'fb_5',
      type: 'root_build',
      tag: '词根推义',
      targetWord: 'circumspect',
      stem: 'Regulators must remain _____ when approving autonomous medical systems where a single flaw can be fatal.',
      hint: '构词公式：circum- (环顾四周) + spect (看)',
      options: ['鲁莽轻率的', '审慎周密的', '显而易见的', '喋喋不休的'],
      answerIndex: 1,
      explanation: 'circum-(四周) + spect(看) = 环顾四周小心观察后再行动，即“审慎的、周密的”，反义词 reckless。'
    },
    {
      id: 'fb_6',
      type: 'chunk_upgrade',
      tag: 'Chunk 升级',
      targetWord: 'be conducive to',
      stem: '想在雅思/外刊写作中升级“安静的环境非常有助于深度思考”，最地道精准的 Chunk 是：',
      hint: '结合词根 -duc-(引导) 思考介词搭配',
      options: ['be detrimental to deep thinking', 'be conducive to deep thinking', 'be at the mercy of deep thinking', 'fall short of deep thinking'],
      answerIndex: 1,
      explanation: 'be conducive to + n./V-ing（共同引导向好结果）= 有助于；注意介词固定用 to，反义为 be detrimental to。'
    },
    {
      id: 'fb_7',
      type: 'chunk_upgrade',
      tag: 'Chunk 升级',
      targetWord: 'at the expense of',
      stem: 'Chasing short-term viral clicks often comes _____ long-term reader trust and editorial depth.',
      hint: '表达“以牺牲……为代价”',
      options: ['in light of', 'at the forefront of', 'at the expense of', 'by virtue of'],
      answerIndex: 2,
      explanation: 'at the expense of = 以牺牲……为代价，外刊高阶同义替换为 to the detriment of。'
    },
    {
      id: 'fb_8',
      type: 'chunk_upgrade',
      tag: 'Chunk 升级',
      targetWord: 'shed light on',
      stem: 'Recent neuroimaging experiments _____ how spaced retrieval physically strengthens synaptic pathways.',
      hint: '表达“阐明、揭示某事背后的机理”',
      options: ['shed light on', 'turn a blind eye to', 'bear the brunt of', 'fall prey to'],
      answerIndex: 0,
      explanation: 'shed light on = 阐明、揭示；同义升级可用 illuminate the mechanism of。'
    },
    {
      id: 'fb_9',
      type: 'chunk_upgrade',
      tag: 'Chunk 升级',
      targetWord: 'bridge the gap',
      stem: 'Active micro-writing exercises help learners _____ between passive reading comprehension and fluent expression.',
      hint: '表达“弥合……之间的鸿沟”',
      options: ['widen the chasm', 'bridge the gap', 'burn their bridges', 'stand in the way'],
      answerIndex: 1,
      explanation: 'bridge the gap between A and B = 弥合 A 与 B 之间的鸿沟/差距，是商务与学术写作高频核心 Chunk。'
    }
  ];

  if (focus === 'root') {
    return { title: '词根构词与语境辨析专项', questions: bank.filter(q => q.type !== 'chunk_upgrade').slice(0, 5) };
  }
  if (focus === 'chunk') {
    return { title: '外刊 Chunk 语块升级专项', questions: bank.filter(q => q.type === 'chunk_upgrade') };
  }
  // Mixed: 3 root + 2 chunk
  return {
    title: '词根与 Chunk 综合精练',
    questions: [bank[0], bank[1], bank[5], bank[3], bank[6]]
  };
}

// ============================================================================
// 2. MORPHEME BUILDER BLOCK-ASSEMBLY MINI-GAME ENGINE
// ============================================================================

const FALLBACK_MORPHEME_PUZZLES = [
  {
    word: 'introspection',
    ipa: '/ˌɪntrəˈspekʃn/',
    pos: 'n.',
    zh: '内省；自我反省；向内审视',
    en: 'Examining one\'s own mental and emotional processes.',
    formula: 'intro- (向内) + spect (看) + -ion (名词)',
    example: 'Periods of solitude are often conducive to deep introspection.',
    parts: [
      { t: 'intro-', m: '向内', role: 'prefix' },
      { t: 'spect', m: '看', role: 'root', root: true },
      { t: '-ion', m: '名词', role: 'suffix' }
    ]
  },
  {
    word: 'deconstruct',
    ipa: '/ˌdiːkənˈstrʌkt/',
    pos: 'v.',
    zh: '解构；深度拆解剖析',
    en: 'Analyze by breaking into constituent parts.',
    formula: 'de- (拆解) + con- (合) + struct (建造)',
    example: 'Tenacious learners deconstruct unfamiliar ideas rather than memorizing fragments.',
    parts: [
      { t: 'de-', m: '拆解', role: 'prefix' },
      { t: 'con-', m: '合', role: 'prefix' },
      { t: 'struct', m: '建造', role: 'root', root: true }
    ]
  },
  {
    word: 'ambivalent',
    ipa: '/æmˈbɪvələnt/',
    pos: 'adj.',
    zh: '矛盾心理的；既爱又恨的',
    en: 'Having mixed feelings or contradictory ideas.',
    formula: 'ambi- (两边) + val (力量) + -ent (形容词)',
    example: 'Scientists remain ambivalent about offloading thinking to machines.',
    parts: [
      { t: 'ambi-', m: '两边', role: 'prefix' },
      { t: 'val', m: '力量', role: 'root', root: true },
      { t: '-ent', m: '形容词', role: 'suffix' }
    ]
  },
  {
    word: 'circumspect',
    ipa: '/ˈsɜːkəmspekt/',
    pos: 'adj.',
    zh: '慎重的；周密的；审慎的',
    en: 'Wary and unwilling to take unnecessary risks.',
    formula: 'circum- (环顾四周) + spect (看)',
    example: 'Regulators remain circumspect about autonomous systems.',
    parts: [
      { t: 'circum-', m: '环顾四周', role: 'prefix' },
      { t: 'spect', m: '看', role: 'root', root: true }
    ]
  },
  {
    word: 'proliferate',
    ipa: '/prəˈlɪfəreɪt/',
    pos: 'v.',
    zh: '激增；迅速扩散；大量涌现',
    en: 'Increase rapidly in numbers; multiply.',
    formula: 'proli- (后代) + fer (孕育) + -ate (动词)',
    example: 'Generative algorithms proliferate at an unprecedented pace.',
    parts: [
      { t: 'proli-', m: '后代', role: 'prefix' },
      { t: 'fer', m: '孕育', role: 'root', root: true },
      { t: '-ate', m: '动词', role: 'suffix' }
    ]
  },
  {
    word: 'conducive',
    ipa: '/kənˈdjuːsɪv/',
    pos: 'adj.',
    zh: '有助于……的；有益于促成的',
    en: 'Making a certain outcome likely or possible.',
    formula: 'con- (共同) + duc (引导) + -ive (形容词)',
    example: 'Constant notifications are rarely conducive to deep work.',
    parts: [
      { t: 'con-', m: '共同', role: 'prefix' },
      { t: 'duc', m: '引导', role: 'root', root: true },
      { t: '-ive', m: '形容词', role: 'suffix' }
    ]
  }
];

const DISTRACTOR_AFFIXES = [
  { t: 're-', m: '再次/回', role: 'prefix' },
  { t: 'pre-', m: '在前', role: 'prefix' },
  { t: 'sub-', m: '在下方', role: 'prefix' },
  { t: 'trans-', m: '跨越', role: 'prefix' },
  { t: 'anti-', m: '反对', role: 'prefix' },
  { t: 'ex-', m: '向外/彻底', role: 'prefix' },
  { t: 'un-', m: '否定', role: 'prefix' },
  { t: 'inter-', m: '在…之间', role: 'prefix' },
  { t: 'dict', m: '说/宣称', role: 'root' },
  { t: 'port', m: '运载', role: 'root' },
  { t: 'rupt', m: '打破', role: 'root' },
  { t: 'ject', m: '投掷', role: 'root' },
  { t: '-able', m: '可…的', role: 'suffix' },
  { t: '-ment', m: '行为结果', role: 'suffix' },
  { t: '-ity', m: '状态性质', role: 'suffix' },
  { t: '-ous', m: '充满…的', role: 'suffix' },
  { t: '-ize', m: '使…化', role: 'suffix' },
  { t: '-ness', m: '名词性质', role: 'suffix' }
];

// Role color theme: Prefix = Amber, Root = Emerald, Suffix = Cobalt
const MORPH_ROLE_THEME = {
  prefix: { label: '前缀', color: 'var(--chart-3)', btnCls: 'btn-3d-amber' },
  root: { label: '词根', color: 'var(--chart-2)', btnCls: 'btn-3d-emerald' },
  suffix: { label: '后缀', color: 'var(--chart-1)', btnCls: 'btn-3d-cobalt' }
};

function inferMorphemeRole(part, idx, rootIdx) {
  if (part.root || part.role === 'root') return 'root';
  if (part.role === 'prefix') return 'prefix';
  if (part.role === 'suffix') return 'suffix';
  const tok = String(part.t || '').trim();
  if (rootIdx >= 0) return idx < rootIdx ? 'prefix' : 'suffix';
  if (tok.endsWith('-') && !tok.startsWith('-')) return 'prefix';
  if (tok.startsWith('-')) return 'suffix';
  return 'root';
}

function normalizePuzzleWord(raw) {
  const partsRaw = Array.isArray(raw?.parts) ? raw.parts.filter(p => p && p.t) : [];
  if (partsRaw.length < 2) return null;
  const rootIdx = partsRaw.findIndex(p => p.root || p.role === 'root');
  const parts = partsRaw.map((p, idx) => ({
    t: String(p.t).trim(),
    m: String(p.m || '').trim(),
    role: inferMorphemeRole(p, idx, rootIdx)
  }));
  const formula = raw.formula || parts.map(p => `${p.t}${p.m ? ` (${p.m})` : ''}`).join(' + ');
  const example = raw.sourceSentence || raw.example || raw.examples?.[0]?.en || '';
  return {
    word: String(raw.word || '').trim(),
    ipa: raw.ipa || '',
    pos: raw.pos || '',
    zh: raw.zh || '',
    en: raw.en || '',
    formula,
    example,
    parts
  };
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildMorphemePuzzleBank(state, count = 5) {
  const seen = new Set();
  const candidates = [];

  const deckWords = Object.values(state?.deckWords || {})
    .sort((a, b) => computeRetention(a) - computeRetention(b));
  const dbWords = Object.values(state?.wordsDb || {});

  const addCandidate = (w) => {
    const norm = normalizePuzzleWord(w);
    if (!norm || !norm.word) return;
    const k = norm.word.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    candidates.push(norm);
  };

  deckWords.forEach(addCandidate);
  dbWords.forEach(addCandidate);
  FALLBACK_MORPHEME_PUZZLES.forEach(addCandidate);

  // Mix top priority deck words with shuffled variety so every session feels fresh
  const top = shuffleArray(candidates.slice(0, Math.min(8, candidates.length)));
  const rest = shuffleArray(candidates.slice(8));
  return [...top, ...rest].slice(0, Math.min(count, candidates.length));
}

function setupMorphemeRound(ui) {
  const puzzle = ui.morphemeBank?.[ui.morphemeIdx];
  if (!puzzle) {
    ui.morphemePool = [];
    ui.morphemePicked = [];
    ui.morphemeResult = null;
    return;
  }

  const usedTokens = new Set(puzzle.parts.map(p => p.t.toLowerCase()));
  const targetBlocks = puzzle.parts.map((p, idx) => ({
    uid: `mb_${ui.morphemeIdx}_t_${idx}`,
    t: p.t,
    m: p.m,
    role: p.role,
    isDistractor: false
  }));

  // Pick 2 plausible distractors (preferring distinct tokens)
  const distractorCandidates = shuffleArray(
    DISTRACTOR_AFFIXES.filter(d => !usedTokens.has(d.t.toLowerCase()))
  );
  const distractorCount = puzzle.parts.length >= 4 ? 1 : 2;
  const distractors = distractorCandidates.slice(0, distractorCount).map((d, idx) => ({
    uid: `mb_${ui.morphemeIdx}_d_${idx}`,
    t: d.t,
    m: d.m,
    role: d.role,
    isDistractor: true
  }));

  let pool = shuffleArray([...targetBlocks, ...distractors]);
  // Avoid trivially placing the exact answer sequence in order at index 0..n-1
  const exactInOrder = puzzle.parts.every((p, i) => pool[i] && pool[i].t === p.t);
  if (exactInOrder && pool.length > 2) {
    pool = [...pool.slice(1), pool[0]];
  }

  ui.morphemePool = pool;
  ui.morphemePicked = [];
  ui.morphemeResult = null;
}

export function startMorphemeGame(ctx) {
  ensureQuiz3dFallbackStyles();
  const { ui, state } = ctx;
  ctx.stopSpeaking();
  ui.studyOpen = false;
  ui.quizOpen = false;
  ui.sheet = null;
  ui.morphemeOpen = true;
  ui.morphemeBank = buildMorphemePuzzleBank(state, 5);
  ui.morphemeIdx = 0;
  ui.morphemeScore = 0;
  morphemeSessionXp = 0;
  morphemeNewBadges = [];
  setupMorphemeRound(ui);
  ctx.playSound?.('tap');
  ctx.render();
}

function renderQuizModeTabs(activeMode) {
  return `
    <div class="ios-seg grid-cols-4">
      <button type="button" class="ios-seg-btn" data-action="start-ai-quiz" data-focus="mixed" data-active="${activeMode === 'mixed'}">综合混合</button>
      <button type="button" class="ios-seg-btn" data-action="start-ai-quiz" data-focus="root" data-active="${activeMode === 'root'}">词根推义</button>
      <button type="button" class="ios-seg-btn" data-action="start-ai-quiz" data-focus="chunk" data-active="${activeMode === 'chunk'}">Chunk 升级</button>
      <button type="button" class="ios-seg-btn" data-action="start-morpheme-game" data-active="${activeMode === 'morpheme'}">🧩 词根积木</button>
    </div>
  `;
}

function renderMorphemeGameScreen(ctx) {
  ensureQuiz3dFallbackStyles();
  const { ui, state } = ctx;
  const bank = Array.isArray(ui.morphemeBank) ? ui.morphemeBank : [];
  const total = bank.length;
  const puzzle = bank[ui.morphemeIdx];
  const pct = total ? Math.round((ui.morphemeIdx / total) * 100) : 100;

  // Completion Screen
  if (!puzzle) {
    const acc = total ? Math.round(((ui.morphemeScore || 0) / total) * 100) : 100;
    const badgeEval = evaluateBadges(state);
    const newIds = new Set(morphemeNewBadges.map(b => b.id));
    return `
      <div class="mobile-shell min-h-screen px-5 py-5 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <button type="button" data-action="close-quiz" class="m-tap w-10 h-10 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center" aria-label="关闭">${ICONS.close}</button>
          <span class="px-3 py-1 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-bold" style="color:var(--chart-2)">
            🧩 词根积木拼装
          </span>
        </div>

        <div class="my-auto py-5 text-center space-y-5 anim-card">
          <div class="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center shadow-md anim-celebrate"
            style="background:color-mix(in srgb, var(--chart-2) 16%, var(--card)); color:var(--chart-2); border:1.5px solid color-mix(in srgb, var(--chart-2) 45%, var(--border));">
            ${ICONS.puzzle}
          </div>
          <div class="space-y-1.5">
            <h2 class="text-2xl font-bold m-0">词根积木拼装通关！</h2>
            <p class="text-xs text-[var(--muted-foreground)] m-0">
              拼对 <strong class="text-[var(--foreground)]">${ui.morphemeScore || 0} / ${total}</strong> 词 · 正确率 <strong style="color:var(--chart-2)">${acc}%</strong> · <strong style="color:var(--primary)">+${morphemeSessionXp} XP</strong>
            </p>
          </div>

          <div class="m-card p-4 text-left space-y-2.5">
            <div class="text-xs font-bold text-[var(--foreground)] flex items-center justify-between">
              <span>本轮构词积木回顾</span>
              <span class="text-xs font-mono text-[var(--muted-foreground)]">稳定度已加固</span>
            </div>
            <div class="space-y-2">
              ${bank.map(item => `
                <div class="m-soft px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div class="min-w-0">
                    <span class="font-mono font-bold text-[var(--foreground)]">${esc(item.word)}</span>
                    <span class="text-[var(--muted-foreground)] ml-1.5">${esc(item.zh.split('；')[0])}</span>
                  </div>
                  <button type="button" data-action="speak" data-text="${esc(item.word)}"
                    class="w-7 h-7 rounded-full bg-[var(--card)] inline-flex items-center justify-center shrink-0" aria-label="朗读">${ICONS.volume}</button>
                </div>
              `).join('')}
            </div>
          </div>

          ${morphemeNewBadges.length > 0 ? `
            <div class="m-card p-3.5 text-left space-y-2"
              style="border-color:color-mix(in srgb, var(--chart-3) 50%, var(--border)); background:color-mix(in srgb, var(--chart-3) 8%, var(--card));">
              <div class="text-xs font-bold" style="color:var(--chart-3)">🏆 解锁新成就徽章 (${badgeEval.unlockedCount}/${badgeEval.totalCount})</div>
              <div class="flex flex-wrap gap-1.5">
                ${badgeEval.badges.filter(b => newIds.has(b.id)).map(b => `
                  <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-[var(--card)] border border-[var(--border)]">
                    ${b.emoji} ${esc(b.title)}
                  </span>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>

        <div class="w-full space-y-2.5 pb-2">
          <button type="button" data-action="start-morpheme-game"
            class="btn-3d-primary m-tap w-full py-3.5 text-sm font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.puzzle}<span>再来一轮词根积木</span>
          </button>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" data-action="start-ai-quiz" data-focus="mixed"
              class="m-tap py-3 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center justify-center gap-1">
              ${ICONS.quiz}<span>AI 综合测验</span>
            </button>
            <button type="button" data-action="close-quiz"
              class="m-tap py-3 rounded-2xl bg-[var(--content)] text-xs font-semibold">
              返回 App
            </button>
          </div>
        </div>
      </div>
    `;
  }

  const poolMap = new Map((ui.morphemePool || []).map(b => [b.uid, b]));
  const pickedUids = Array.isArray(ui.morphemePicked) ? ui.morphemePicked : [];
  const pickedSet = new Set(pickedUids);
  const slotCount = puzzle.parts.length;
  const result = ui.morphemeResult;
  const canSubmit = !result && pickedUids.length === slotCount;

  return `
    <div class="mobile-shell min-h-screen flex flex-col justify-between px-4 py-4">
      <!-- Header + 4-Mode Segmented Control -->
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <button type="button" data-action="close-quiz"
            class="m-tap w-10 h-10 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center shrink-0" aria-label="关闭拼装游戏">${ICONS.close}</button>
          <div class="flex-1 h-2 rounded-full bg-[var(--content)] overflow-hidden">
            <div class="h-full rounded-full transition-all duration-300" style="width:${Math.max(8, pct)}%; background:linear-gradient(90deg, var(--chart-3), var(--chart-2));"></div>
          </div>
          <span class="text-xs font-mono font-bold text-[var(--muted-foreground)]">${ui.morphemeIdx + 1}/${total}</span>
        </div>

        ${renderQuizModeTabs('morpheme')}
      </div>

      <!-- Morpheme Builder Stage -->
      <div class="flex-1 py-4 space-y-4 overflow-y-auto">
        <!-- Prompt Card -->
        <div class="m-card p-5 space-y-3 anim-card">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="px-2.5 py-0.5 rounded-full font-bold"
              style="background:color-mix(in srgb, var(--chart-2) 14%, var(--card)); color:var(--chart-2);">
              🧩 词根积木拼装
            </span>
            <span class="text-xs font-mono text-[var(--muted-foreground)]">
              ${esc(puzzle.pos || 'word')} · 需拼装 ${slotCount} 块
            </span>
          </div>

          <div class="text-center space-y-1.5 py-1">
            <div class="text-xl font-extrabold tracking-tight text-[var(--foreground)]">${esc(puzzle.zh)}</div>
            ${puzzle.en ? `<p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">${esc(puzzle.en)}</p>` : ''}
          </div>

          <!-- Role Color Legend -->
          <div class="flex items-center justify-center gap-3 pt-1 text-xs font-semibold">
            <span class="inline-flex items-center gap-1" style="color:var(--chart-3)">
              <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:var(--chart-3)"></span>前缀
            </span>
            <span class="inline-flex items-center gap-1" style="color:var(--chart-2)">
              <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:var(--chart-2)"></span>词根
            </span>
            <span class="inline-flex items-center gap-1" style="color:var(--chart-1)">
              <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:var(--chart-1)"></span>后缀
            </span>
          </div>
        </div>

        <!-- Assembly Slots Dock -->
        <div class="m-card p-4 space-y-3">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-[var(--foreground)]">拼装卡槽（轻点已放积木可退回）</span>
            ${!result && pickedUids.length > 0 ? `
              <button type="button" data-action="morpheme-clear" class="m-tap text-xs font-semibold" style="color:var(--chart-4)">清空重试</button>
            ` : ''}
          </div>

          <div class="flex flex-wrap items-center justify-center gap-2 py-2">
            ${Array.from({ length: slotCount }).map((_, idx) => {
              const uid = pickedUids[idx];
              const blk = uid ? poolMap.get(uid) : null;
              const roleMeta = blk ? (MORPH_ROLE_THEME[blk.role] || MORPH_ROLE_THEME.root) : null;
              const expectedRole = MORPH_ROLE_THEME[puzzle.parts[idx].role] || MORPH_ROLE_THEME.root;

              return `
                ${idx > 0 ? `<span class="text-sm font-extrabold text-[var(--muted-foreground)]">+</span>` : ''}
                ${blk ? `
                  <button type="button" data-action="morpheme-unpick" data-uid="${esc(blk.uid)}" ${result ? 'disabled' : ''}
                    class="${roleMeta.btnCls} m-tap px-3.5 py-2.5 min-w-[82px] text-center space-y-0.5">
                    <div class="text-xs font-bold opacity-85">${roleMeta.label}</div>
                    <div class="text-sm font-mono font-extrabold text-[var(--foreground)]">${esc(blk.t)}</div>
                    ${blk.m ? `<div class="text-xs text-[var(--muted-foreground)]">${esc(blk.m)}</div>` : ''}
                  </button>
                ` : `
                  <div class="px-3.5 py-3 min-w-[82px] rounded-2xl border-2 border-dashed text-center space-y-0.5"
                    style="border-color:color-mix(in srgb, ${expectedRole.color} 45%, var(--border)); background:color-mix(in srgb, ${expectedRole.color} 5%, var(--content));">
                    <div class="text-xs font-bold" style="color:${expectedRole.color}">${expectedRole.label}</div>
                    <div class="text-xs font-mono text-[var(--muted-foreground)]">槽位 ${idx + 1}</div>
                  </div>
                `}
              `;
            }).join('')}
          </div>
        </div>

        <!-- Shuffled Morpheme Blocks Pool -->
        ${!result ? `
          <div class="space-y-2">
            <div class="text-xs font-bold text-[var(--muted-foreground)] px-1">选择积木按顺序拼装（含干扰词缀）</div>
            <div class="grid grid-cols-2 gap-2.5">
              ${(ui.morphemePool || []).map(blk => {
                const isPicked = pickedSet.has(blk.uid);
                const roleMeta = MORPH_ROLE_THEME[blk.role] || MORPH_ROLE_THEME.root;
                return `
                  <button type="button" data-action="morpheme-pick" data-uid="${esc(blk.uid)}" ${isPicked ? 'disabled' : ''}
                    class="${roleMeta.btnCls} m-tap p-3 text-left flex items-center justify-between gap-2 transition"
                    style="${isPicked ? 'opacity:0.35; transform:scale(0.96);' : ''}">
                    <div class="min-w-0">
                      <div class="text-sm font-mono font-extrabold text-[var(--foreground)] truncate">${esc(blk.t)}</div>
                      <div class="text-xs text-[var(--muted-foreground)] truncate">${esc(blk.m || roleMeta.label)}</div>
                    </div>
                    <span class="px-2 py-0.5 rounded-full text-xs font-bold shrink-0"
                      style="background:color-mix(in srgb, ${roleMeta.color} 16%, var(--card)); color:${roleMeta.color};">
                      ${roleMeta.label}
                    </span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        ` : `
          <!-- Instant Etymology Formula Explanation Card -->
          <div class="m-card p-4 space-y-3 anim-page"
            style="border-color:${result.ok ? 'var(--chart-2)' : 'var(--chart-4)'}; background:color-mix(in srgb, ${result.ok ? 'var(--chart-2)' : 'var(--chart-4)'} 8%, var(--card));">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-extrabold" style="color:${result.ok ? 'var(--chart-2)' : 'var(--chart-4)'}">
                ${result.ok ? `✓ 拼装精准！+${result.xpGain} XP · FSRS 稳定度提升` : `✗ 差一点点！正确拼装如下 (+${result.xpGain} XP)`}
              </span>
              <button type="button" data-action="speak" data-text="${esc(puzzle.word)}"
                class="m-tap px-2.5 py-1 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center gap-1">
                ${ICONS.volume}<span>朗读</span>
              </button>
            </div>

            <div class="flex items-baseline gap-2 flex-wrap">
              <span class="text-xl font-extrabold font-mono text-[var(--foreground)]">${esc(puzzle.word)}</span>
              ${puzzle.ipa ? `<span class="text-xs font-mono text-[var(--muted-foreground)]">${esc(puzzle.ipa)}</span>` : ''}
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${puzzle.parts.map((p, i) => {
                const rm = MORPH_ROLE_THEME[p.role] || MORPH_ROLE_THEME.root;
                return `
                  ${i > 0 ? `<span class="text-xs font-bold text-[var(--muted-foreground)]">+</span>` : ''}
                  <span class="px-2.5 py-1 rounded-xl text-xs font-mono font-bold border"
                    style="background:color-mix(in srgb, ${rm.color} 12%, var(--card)); border-color:color-mix(in srgb, ${rm.color} 40%, var(--border)); color:${rm.color};">
                    ${esc(p.t)}${p.m ? ` (${esc(p.m)})` : ''}
                  </span>
                `;
              }).join('')}
            </div>

            <div class="text-xs font-mono text-[var(--muted-foreground)]">✦ 构词公式：${esc(puzzle.formula)}</div>
            ${puzzle.example ? `<p class="text-xs leading-relaxed text-[var(--foreground)] m-0 pt-1 border-t border-[var(--card-border)]">${esc(puzzle.example)}</p>` : ''}
          </div>
        `}
      </div>

      <!-- Footer Tactile 3D CTA -->
      <div class="pt-2 pb-1">
        ${result ? `
          <button type="button" data-action="morpheme-next"
            class="btn-3d-primary m-tap w-full py-4 text-sm font-bold shadow-sm">
            ${ui.morphemeIdx + 1 < total ? '下一关词根拼装 →' : '查看本轮拼装战绩 🏆'}
          </button>
        ` : `
          <button type="button" data-action="morpheme-submit" ${canSubmit ? '' : 'disabled'}
            class="${canSubmit ? 'btn-3d-primary' : 'bg-[var(--content)] text-[var(--muted-foreground)] rounded-2xl'} m-tap w-full py-4 text-sm font-bold transition">
            ${canSubmit ? '校验词根拼装 ✓' : `还需放入 ${slotCount - pickedUids.length} 块词根积木`}
          </button>
        `}
      </div>
    </div>
  `;
}

// ============================================================================
// 3. AI INTERACTIVE QUIZ SCREEN
// ============================================================================

export async function launchAiQuiz(ctx, focus = 'mixed') {
  ensureQuiz3dFallbackStyles();
  const { ui, state, aiStatus } = ctx;
  ui.morphemeOpen = false;
  ui.quizOpen = true;
  ui.quizFocus = focus;
  ui.quizLoading = true;
  ui.quizQuestions = [];
  ui.quizIdx = 0;
  ui.quizSelected = null;
  ui.quizScore = 0;
  ui.sheet = null;
  quizSessionXp = 0;
  quizMissedWords = [];
  ctx.render();

  if (!aiStatus.online) {
    const fb = buildOfflineFallbackQuiz(focus);
    ui.quizTitle = fb.title;
    ui.quizQuestions = fb.questions;
    ui.quizLoading = false;
    ctx.render();
    return;
  }

  try {
    const words = Object.values(state.deckWords || {})
      .sort((a, b) => computeRetention(a) - computeRetention(b))
      .slice(0, 10);
    const chunks = Object.values(state.deckChunks || {}).slice(0, 8);
    const res = await ctx.apiPost('/api/ai/generate-quiz', {
      words,
      chunks,
      focus,
      count: 5
    });
    const qs = Array.isArray(res.questions) ? res.questions.filter(q => q && q.stem && Array.isArray(q.options) && q.options.length >= 2) : [];
    if (qs.length > 0) {
      ui.quizTitle = res.title || 'AI 定制词根与 Chunk 专项题';
      ui.quizQuestions = qs;
    } else {
      throw new Error('返回题目为空');
    }
  } catch (err) {
    ctx.showToast(`AI 出题失败，已切换精选离线题库：${err.message}`);
    const fb = buildOfflineFallbackQuiz(focus);
    ui.quizTitle = fb.title;
    ui.quizQuestions = fb.questions;
  } finally {
    ui.quizLoading = false;
    ctx.render();
  }
}

export function handleQuizAction(act, el, ctx) {
  const { ui, state } = ctx;
  switch (act) {
    case 'close-quiz':
      ctx.stopSpeaking();
      ui.quizOpen = false;
      ui.morphemeOpen = false;
      ctx.playSound?.('tap');
      ctx.render();
      return true;

    case 'start-morpheme-game':
      startMorphemeGame(ctx);
      return true;

    case 'morpheme-pick': {
      const puzzle = ui.morphemeBank?.[ui.morphemeIdx];
      const uid = el.dataset.uid;
      if (!puzzle || !uid || ui.morphemeResult) return true;
      if (!Array.isArray(ui.morphemePicked)) ui.morphemePicked = [];
      if (ui.morphemePicked.includes(uid) || ui.morphemePicked.length >= puzzle.parts.length) return true;
      ui.morphemePicked.push(uid);
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'morpheme-unpick': {
      const uid = el.dataset.uid;
      if (!uid || ui.morphemeResult) return true;
      ui.morphemePicked = (ui.morphemePicked || []).filter(id => id !== uid);
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'morpheme-clear':
      if (ui.morphemeResult) return true;
      ui.morphemePicked = [];
      ctx.playSound?.('tap');
      ctx.render();
      return true;

    case 'morpheme-submit': {
      const puzzle = ui.morphemeBank?.[ui.morphemeIdx];
      if (!puzzle || ui.morphemeResult) return true;
      const picked = ui.morphemePicked || [];
      if (picked.length < puzzle.parts.length) {
        ctx.showToast('请先把所有词根积木槽位拼满再提交');
        return true;
      }
      const poolMap = new Map((ui.morphemePool || []).map(b => [b.uid, b]));
      const assembledParts = picked.map(uid => poolMap.get(uid)).filter(Boolean);
      const isRight = assembledParts.length === puzzle.parts.length &&
        puzzle.parts.every((targetPart, i) =>
          assembledParts[i].t.toLowerCase() === targetPart.t.toLowerCase()
        );

      const wordKey = normalizeWord(puzzle.word);
      const deckWord = wordKey ? state.deckWords?.[wordKey] : null;
      const t = nowMs();

      if (isRight) {
        ui.morphemeScore = (ui.morphemeScore || 0) + 1;
        recordTodayReview(25);
        morphemeSessionXp += 25;
        if (deckWord) {
          deckWord.stability = Math.round(Math.min(365, Math.max(1.0, (deckWord.stability || 1) * 1.25)) * 10) / 10;
          deckWord.lastReviewed = t;
          deckWord.nextReview = Math.max(deckWord.nextReview || t, t + Math.round(deckWord.stability * DAY_MS));
        }
        ui.morphemeResult = { ok: true, xpGain: 25 };
        ctx.playSound?.('correct');
        ctx.speakText(puzzle.word);
      } else {
        recordTodayReview(5);
        morphemeSessionXp += 5;
        ui.morphemeResult = { ok: false, xpGain: 5 };
        ctx.playSound?.('wrong');
      }

      const evalRes = evaluateBadges(state);
      if (evalRes.newlyUnlocked.length > 0) {
        morphemeNewBadges = [...morphemeNewBadges, ...evalRes.newlyUnlocked];
      }
      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'morpheme-next': {
      ui.morphemeIdx = (ui.morphemeIdx || 0) + 1;
      if (ui.morphemeIdx < (ui.morphemeBank?.length || 0)) {
        setupMorphemeRound(ui);
        ctx.playSound?.('tap');
      } else {
        const evalRes = evaluateBadges(state);
        if (evalRes.newlyUnlocked.length > 0) {
          morphemeNewBadges = [...morphemeNewBadges, ...evalRes.newlyUnlocked];
        }
        ctx.saveState();
        ctx.playSound?.('victory');
        ctx.launchConfetti?.({ particleCount: 75, spread: 75 });
      }
      ctx.render();
      return true;
    }

    case 'answer-quiz': {
      if (ui.quizSelected !== null) return true;
      const idx = Number(el.dataset.idx);
      const q = ui.quizQuestions[ui.quizIdx];
      if (!q || Number.isNaN(idx)) return true;

      ui.quizSelected = idx;
      const isRight = idx === q.answerIndex;
      const targetKey = normalizeWord(q.targetWord || '');
      const deckWord = targetKey ? state.deckWords[targetKey] : null;
      const wordObj = deckWord || (targetKey ? state.wordsDb[targetKey] : null);

      if (isRight) {
        ui.quizScore = (ui.quizScore || 0) + 1;
        recordTodayReview(20);
        quizSessionXp += 20;
        if (deckWord) {
          deckWord.stability = Math.round(Math.min(365, (deckWord.stability || 1) * 1.12) * 10) / 10;
        }
        ctx.playSound?.('correct');
      } else {
        recordTodayReview(5);
        quizSessionXp += 5;
        // Automatic FSRS lapse + pain-point visual mnemonic generation
        if (deckWord) {
          applyReview(deckWord, 1);
        }
        if (wordObj) {
          if (!quizMissedWords.includes(wordObj.word)) quizMissedWords.push(wordObj.word);
          ctx.maybeAutoTriggerImage(wordObj, 'forget');
        }
        ctx.playSound?.('wrong');
      }

      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'next-quiz':
      ui.quizIdx += 1;
      ui.quizSelected = null;
      if (ui.quizIdx >= (ui.quizQuestions?.length || 0)) {
        evaluateBadges(state);
        ctx.saveState();
        ctx.playSound?.('victory');
        ctx.launchConfetti?.({ particleCount: 70, spread: 70 });
      } else {
        ctx.playSound?.('tap');
      }
      ctx.render();
      return true;

    case 'quiz-review-missed': {
      const targetWord = quizMissedWords[0] || null;
      ui.quizOpen = false;
      ui.morphemeOpen = false;
      ctx.playSound?.('tap');
      ctx.startStudy('cloze', targetWord ? 'all' : 'weak', targetWord);
      return true;
    }

    default:
      return false;
  }
}

export function renderQuizScreen(ctx) {
  ensureQuiz3dFallbackStyles();
  const { ui, state, aiStatus } = ctx;

  if (ui.morphemeOpen) {
    return renderMorphemeGameScreen(ctx);
  }

  const total = ui.quizQuestions.length;
  const q = ui.quizQuestions[ui.quizIdx];
  const pct = total ? Math.round((ui.quizIdx / total) * 100) : 0;

  if (ui.quizLoading) {
    return `
      <div class="mobile-shell min-h-screen px-6 justify-center items-center text-center space-y-4">
        <div class="w-14 h-14 rounded-2xl bg-[var(--content)] flex items-center justify-center" style="color:var(--primary)">${ICONS.loader}</div>
        <div class="space-y-1.5">
          <div class="text-base font-bold">大模型正在为你定制专项题…</div>
          <div class="text-xs text-[var(--muted-foreground)]">基于你的词根词库与 Chunk 语块动态命题（${esc(aiStatus.llmModel)}）</div>
        </div>
        <button type="button" data-action="close-quiz" class="text-xs text-[var(--muted-foreground)] pt-4">取消</button>
      </div>
    `;
  }

  // Completion screen
  if (!q) {
    const acc = total ? Math.round((ui.quizScore / total) * 100) : 100;
    return `
      <div class="mobile-shell min-h-screen p-6 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <button type="button" data-action="close-quiz" class="m-tap w-10 h-10 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center" aria-label="关闭">${ICONS.close}</button>
          <span class="text-xs font-semibold text-[var(--muted-foreground)]">${esc(ui.quizTitle || 'AI 专项测验')}</span>
        </div>

        <div class="my-auto py-6 text-center space-y-5 anim-card">
          <div class="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center shadow-sm anim-celebrate"
            style="background:color-mix(in srgb, var(--chart-2) 15%, var(--card)); color:var(--chart-2);">
            ${ICONS.check}
          </div>
          <div class="space-y-1.5">
            <h2 class="text-2xl font-bold m-0">AI 专项练习完成</h2>
            <p class="text-xs text-[var(--muted-foreground)] m-0">
              答对 <strong class="text-[var(--foreground)]">${ui.quizScore} / ${total}</strong> 题 · 正确率 <strong style="color:var(--chart-2)">${acc}%</strong> · <strong style="color:var(--primary)">+${quizSessionXp} XP</strong>
            </p>
          </div>

          ${quizMissedWords.length > 0 ? `
            <div class="m-card p-4 text-left space-y-2.5">
              <div class="text-xs font-bold" style="color:var(--chart-4)">错题已自动降权并安排痛点强化</div>
              <div class="flex flex-wrap gap-1.5">
                ${quizMissedWords.map(w => `<span class="px-2.5 py-1 rounded-full text-xs font-mono font-semibold" style="background:color-mix(in srgb, var(--chart-4) 12%, var(--card)); color:var(--chart-4);">${esc(w)}</span>`).join('')}
              </div>
              <button type="button" data-action="quiz-review-missed"
                class="m-tap w-full py-2.5 rounded-xl bg-[var(--content)] text-xs font-bold" style="color:var(--primary)">
                立即刷卡抢救错题 →
              </button>
            </div>
          ` : `
            <div class="m-soft p-3.5 text-xs text-[var(--muted-foreground)]">
              全部答对！你的词根推理与 Chunk 语感正在快速内化。
            </div>
          `}
        </div>

        <div class="w-full space-y-2.5 pb-2">
          <button type="button" data-action="start-ai-quiz" data-focus="${esc(ui.quizFocus)}"
            class="btn-3d-primary m-tap w-full py-3.5 text-sm font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.spark}<span>AI 再出一组新题</span>
          </button>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" data-action="start-morpheme-game"
              class="btn-3d-emerald m-tap py-3 text-xs font-bold inline-flex items-center justify-center gap-1">
              <span>🧩 词根积木</span>
            </button>
            <button type="button" data-action="close-quiz"
              class="m-tap py-3 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-xs font-semibold">
              返回 App
            </button>
          </div>
        </div>
      </div>
    `;
  }

  const answered = ui.quizSelected !== null;
  const isRight = answered && ui.quizSelected === q.answerIndex;
  const targetWordKey = normalizeWord(q.targetWord || '');
  const wordObj = targetWordKey ? (state.deckWords[targetWordKey] || state.wordsDb[targetWordKey]) : null;
  const cachedImg = wordObj ? getCachedImage('word', wordObj.word) : null;
  const imgBusy = Boolean(wordObj && aiStatus.generatingImages[`word:${wordObj.word.toLowerCase()}`]);

  return `
    <div class="mobile-shell min-h-screen flex flex-col justify-between px-4 py-4">
      <!-- Quiz Header -->
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <button type="button" data-action="close-quiz"
            class="m-tap w-10 h-10 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center shrink-0" aria-label="关闭测验">${ICONS.close}</button>
          <div class="flex-1 h-2 rounded-full bg-[var(--content)] overflow-hidden">
            <div class="h-full rounded-full transition-all duration-300" style="width:${Math.max(8, pct)}%; background:linear-gradient(90deg, var(--primary), var(--chart-2));"></div>
          </div>
          <span class="text-xs font-mono font-bold text-[var(--muted-foreground)]">${ui.quizIdx + 1}/${total}</span>
        </div>

        ${renderQuizModeTabs(ui.quizFocus || 'mixed')}
      </div>

      <!-- Question Body -->
      <div class="flex-1 py-4 space-y-4 overflow-y-auto">
        <div class="m-card p-5 space-y-3 anim-card">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="px-2.5 py-0.5 rounded-full bg-[var(--content)] font-semibold" style="color:var(--primary)">${esc(q.tag || 'AI 专项')}</span>
            <div class="flex items-center gap-1.5">
              ${q.targetWord ? `<span class="text-[var(--muted-foreground)] font-mono">${esc(q.targetWord)}</span>` : ''}
              <button type="button" data-action="speak" data-text="${esc((q.stem || '').replace(/_____/g, q.targetWord || ''))}"
                class="m-tap w-8 h-8 rounded-full bg-[var(--content)] inline-flex items-center justify-center text-[var(--foreground)]" aria-label="朗读题干">${ICONS.volume}</button>
            </div>
          </div>
          <p class="text-base font-semibold leading-relaxed m-0">${esc(q.stem)}</p>
          ${q.hint ? `<div class="text-xs text-[var(--muted-foreground)]">💡 线索：${esc(q.hint)}</div>` : ''}
        </div>

        <!-- Option Tiles A/B/C/D -->
        <div class="space-y-2.5">
          ${(q.options || []).map((opt, idx) => {
            const letter = ['A', 'B', 'C', 'D'][idx] || String(idx + 1);
            let style = 'background:var(--card); border-color:var(--border);';
            let badgeStyle = 'background:var(--content); color:var(--foreground);';
            let statusMark = '';

            if (answered) {
              if (idx === q.answerIndex) {
                style = 'background:color-mix(in srgb, var(--chart-2) 14%, var(--card)); border-color:var(--chart-2);';
                badgeStyle = 'background:var(--chart-2); color:#fff;';
                statusMark = `<span class="text-xs font-bold shrink-0" style="color:var(--chart-2)">✓</span>`;
              } else if (idx === ui.quizSelected) {
                style = 'background:color-mix(in srgb, var(--chart-4) 14%, var(--card)); border-color:var(--chart-4);';
                badgeStyle = 'background:var(--chart-4); color:#fff;';
                statusMark = `<span class="text-xs font-bold shrink-0" style="color:var(--chart-4)">✗</span>`;
              } else {
                style = 'background:var(--card); border-color:var(--border); opacity:0.55;';
              }
            }

            return `
              <button type="button" data-action="answer-quiz" data-idx="${idx}" ${answered ? 'disabled' : ''}
                class="m-tap w-full p-4 rounded-2xl border text-left text-sm font-medium flex items-center gap-3 transition" style="${style}">
                <span class="w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0" style="${badgeStyle}">${letter}</span>
                <span class="flex-1 leading-snug">${esc(opt)}</span>
                ${statusMark}
              </button>
            `;
          }).join('')}
        </div>

        <!-- Instant Feedback & Etymology / Chunk Explanation -->
        ${answered ? `
          <div class="m-soft p-4 space-y-3 anim-page">
            <div class="flex items-center justify-between gap-2 text-xs font-bold flex-wrap">
              <span style="color:${isRight ? 'var(--chart-2)' : 'var(--chart-4)'}">
                ${isRight ? '✓ 回答正确！+20 XP' : '✗ 记错啦 · 已自动 FSRS 降权并安排重练'}
              </span>
              ${wordObj && wordObj.formula ? `<span class="font-mono text-[var(--muted-foreground)] font-normal">${esc(wordObj.formula)}</span>` : ''}
            </div>

            <p class="text-xs leading-relaxed m-0 text-[var(--foreground)]">${esc(q.explanation || '')}</p>

            ${cachedImg ? `
              <div class="rounded-xl overflow-hidden border border-[var(--border)]">
                <img src="${esc(cachedImg.url)}" alt="助记图" class="w-full h-40 object-cover block" />
                <div class="px-3 py-1.5 bg-[var(--card)] text-xs text-[var(--muted-foreground)]">✦ 视觉助记锁死词义</div>
              </div>
            ` : imgBusy ? `
              <div class="h-24 rounded-xl shimmer flex items-center justify-center gap-2 text-xs text-[var(--muted-foreground)]">
                ${ICONS.loader}<span>痛点触发：正在为错题绘制视觉助记图…</span>
              </div>
            ` : (!isRight && wordObj ? `
              <button type="button" data-action="gen-word-image" data-word="${esc(wordObj.word)}"
                class="m-tap w-full py-2.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5" style="color:var(--primary)">
                ${ICONS.image}<span>为此错题生图（${esc(wordObj.word)}）</span>
              </button>
            ` : '')}
          </div>
        ` : ''}
      </div>

      <!-- Footer CTA -->
      <div class="pt-2 pb-1">
        ${answered ? `
          <button type="button" data-action="next-quiz"
            class="btn-3d-primary m-tap w-full py-4 text-sm font-bold shadow-sm">
            ${ui.quizIdx + 1 < total ? '下一题 →' : '查看本轮成绩'}
          </button>
        ` : `<div class="text-center text-xs text-[var(--muted-foreground)] py-3">轻点 A / B / C / D 选项作答</div>`}
      </div>
    </div>
  `;
}

// ============================================================================
// 4. UPGRADED AI WRITING COACH & OUTPUT STUDIO
// ============================================================================

function pickOutputTargets(state, forceRefresh = false) {
  const deckWords = Object.values(state.deckWords || {});
  const allWords = deckWords.length >= 4
    ? deckWords
    : [...deckWords, ...Object.values(state.wordsDb || {}).filter(w => !state.deckWords[w.word])];

  const sortedWords = [...allWords].sort((a, b) => {
    if (forceRefresh) return Math.random() - 0.5;
    // Prioritize low retention & higher difficulty
    const scoreA = computeRetention(a) - ((a.difficulty || 5) * 0.03);
    const scoreB = computeRetention(b) - ((b.difficulty || 5) * 0.03);
    return scoreA - scoreB;
  });

  const deckChunks = Object.values(state.deckChunks || {});
  const allChunks = deckChunks.length >= 2
    ? deckChunks
    : [...deckChunks, ...(state.chunksDb || []).filter(c => !state.deckChunks[c.id])];

  const sortedChunks = [...allChunks].sort((a, b) => {
    if (forceRefresh) return Math.random() - 0.5;
    return (isDue(a) ? 0 : 1) - (isDue(b) ? 0 : 1) || (a.stability || 1) - (b.stability || 1);
  });

  return {
    words: sortedWords.slice(0, 4),
    chunks: sortedChunks.slice(0, 2)
  };
}

function ensureOutputTargets(ctx, forceRefresh = false) {
  const { state, ui } = ctx;
  if (forceRefresh || !Array.isArray(ui.outputTargets) || ui.outputTargets.length === 0 || !Array.isArray(ui.outputChunkTargets) || ui.outputChunkTargets.length === 0) {
    const picked = pickOutputTargets(state, forceRefresh);
    ui.outputTargets = picked.words;
    ui.outputChunkTargets = picked.chunks;
  }
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordMatched(text, wordObj) {
  if (!text || !wordObj || !wordObj.word) return false;
  const w = wordObj.word.toLowerCase();
  const stem = w.length > 5 ? w.slice(0, w.length - 1) : w;
  try {
    return new RegExp(`\\b${escapeRegExp(stem)}[a-z]*\\b`, 'i').test(text);
  } catch {
    return text.toLowerCase().includes(w);
  }
}

function isChunkMatched(text, chunkObj) {
  if (!text || !chunkObj) return false;
  if (chunkObj.patternStr) {
    try {
      if (new RegExp(chunkObj.patternStr, 'i').test(text)) return true;
    } catch {}
  }
  const cleanPhrase = String(chunkObj.phrase || '')
    .replace(/\+\s*V-ing/gi, '')
    .replace(/^be\s+/i, '')
    .trim();
  if (!cleanPhrase) return false;
  return text.toLowerCase().includes(cleanPhrase.toLowerCase());
}

function detectHits(text, words, chunks) {
  const wHits = (words || []).filter(w => isWordMatched(text, w));
  const cHits = (chunks || []).filter(c => isChunkMatched(text, c));
  return { wHits, cHits };
}

function updateLiveOutputHighlights(ctx, text) {
  const { ui } = ctx;
  const { wHits, cHits } = detectHits(text, ui.outputTargets, ui.outputChunkTargets);
  const wHitSet = new Set(wHits.map(w => w.word));
  const cHitSet = new Set(cHits.map(c => c.id));

  document.querySelectorAll('[data-output-word-chip]').forEach(chip => {
    const wk = chip.dataset.outputWordChip;
    const hit = wHitSet.has(wk);
    chip.style.background = hit ? 'var(--chart-2)' : 'var(--content)';
    chip.style.color = hit ? '#ffffff' : 'var(--foreground)';
    chip.style.borderColor = hit ? 'var(--chart-2)' : 'transparent';
    const checkSpan = chip.querySelector('[data-hit-icon]');
    if (checkSpan) checkSpan.textContent = hit ? '✓ ' : '';
  });

  document.querySelectorAll('[data-output-chunk-chip]').forEach(chip => {
    const ck = chip.dataset.outputChunkChip;
    const hit = cHitSet.has(ck);
    chip.style.background = hit ? 'var(--chart-1)' : 'var(--content)';
    chip.style.color = hit ? '#ffffff' : 'var(--foreground)';
    chip.style.borderColor = hit ? 'var(--chart-1)' : 'transparent';
    const checkSpan = chip.querySelector('[data-hit-icon]');
    if (checkSpan) checkSpan.textContent = hit ? '✓ ' : '';
  });

  const total = (ui.outputTargets?.length || 0) + (ui.outputChunkTargets?.length || 0);
  const hitCount = wHits.length + cHits.length;
  const countEl = document.getElementById('m-output-hit-count');
  if (countEl) countEl.textContent = `${hitCount}/${total}`;
  const saveLabelEl = document.getElementById('m-output-save-label');
  if (saveLabelEl) saveLabelEl.textContent = `保存并奖励稳定度 +45%（已点亮 ${hitCount}/${total}）`;
}

function normalizeWritingReview(raw, originalText, wHits, cHits, isOfflineFallback = false) {
  const scoreRaw = Number(raw?.score ?? raw?.overallScore ?? raw?.rating);
  const score = Number.isFinite(scoreRaw)
    ? Math.max(0, Math.min(100, Math.round(scoreRaw)))
    : Math.min(92, 68 + (wHits.length * 5) + (cHits.length * 6));

  const inferredCefr = score >= 90 ? 'C2' : (score >= 80 ? 'C1' : (score >= 68 ? 'B2' : 'B1'));
  const cefr = String(raw?.cefr || raw?.cefrBand || raw?.band || raw?.level || inferredCefr).toUpperCase();

  const summary = raw?.summary || raw?.overallFeedback || raw?.comment || raw?.feedback ||
    `本次微写作成功激活 ${wHits.length} 个高阶词与 ${cHits.length} 组 Chunk，表达具备良好学术语域基础。`;

  const rawFixes = raw?.fixes || raw?.suggestions || raw?.grammarFixes || raw?.corrections || raw?.issues || [];
  const fixes = Array.isArray(rawFixes)
    ? rawFixes.map(f => {
        if (typeof f === 'string') return { original: '', improved: '', reason: f };
        return {
          original: f.original || f.from || f.before || f.issue || '',
          improved: f.improved || f.to || f.after || f.fix || f.suggestion || '',
          reason: f.reason || f.note || f.explanation || f.zh || ''
        };
      }).filter(f => f.original || f.improved || f.reason)
    : [];

  const polished = raw?.polished || raw?.polishedVersion || raw?.economistVersion || raw?.nativeVersion || raw?.rewrite || '';
  const polishedZh = raw?.polishedZh || raw?.translation || raw?.polishedTranslation || '';

  return {
    score,
    cefr,
    summary,
    fixes,
    polished,
    polishedZh,
    isOfflineFallback
  };
}

function buildLocalOfflineReview(text, targets, chunkTargets, wHits, cHits) {
  const wordCount = (text.trim().match(/\b[A-Za-z'-]+\b/g) || []).length;
  const missingWords = targets.filter(w => !wHits.some(h => h.word === w.word)).map(w => w.word);
  const missingChunks = chunkTargets.filter(c => !cHits.some(h => h.id === c.id)).map(c => c.phrase);
  const fixes = [];

  if (wordCount < 14) {
    fixes.push({
      original: '句式长度偏短',
      improved: '尝试用让步/转折从句（While ..., / Far from ...）拓展逻辑层次',
      reason: '外刊高分句通常包含对比张力，能让目标难词处于更精准的语义锚点中。'
    });
  }
  if (missingChunks.length > 0) {
    fixes.push({
      original: '尚未融入目标 Chunk',
      improved: `可自然嵌入 "${missingChunks[0]}" 提升地道语块密度`,
      reason: '以 Chunk 驱动句子骨架比逐字翻译更接近母语者表达习惯。'
    });
  }
  if (missingWords.length > 0) {
    fixes.push({
      original: '可继续点亮高阶词',
      improved: `尝试加入 ${missingWords.slice(0, 2).join(' / ')} 替代普通高频词`,
      reason: '主动造句使用一次，对 FSRS 长期稳定度的增益远超被动刷卡。'
    });
  }
  if (fixes.length === 0) {
    fixes.push({
      original: '目标词与语块全命中',
      improved: '可连接 AI 后端获取逐句语法与外刊修辞深度润色',
      reason: '当前处于离线初评模式，所有目标词与语块均已精准激活！'
    });
  }

  const sampleChunk = chunkTargets[0]?.phrase || 'be conducive to';
  const sampleWord = targets[0]?.word || 'introspection';
  const polished = text.trim().endsWith('.') || text.trim().endsWith('!') || text.trim().endsWith('?')
    ? `${text.trim()} Ultimately, cultivating deliberate habits that ${sampleChunk} ${sampleWord} yields enduring intellectual dividends.`
    : `${text.trim()}. Ultimately, cultivating deliberate habits that ${sampleChunk} ${sampleWord} yields enduring intellectual dividends.`;

  return normalizeWritingReview(
    {
      score: Math.min(89, 66 + wHits.length * 5 + cHits.length * 6 + (wordCount >= 18 ? 4 : 0)),
      summary: `离线初评（${wordCount} 词）：已点亮 ${wHits.length} 个难词 + ${cHits.length} 组 Chunk。连接在线大模型即可解锁逐句语法纠错与 The Economist 级深度润色。`,
      fixes,
      polished
    },
    text,
    wHits,
    cHits,
    true
  );
}

async function runAiWritingReview(ctx) {
  const { ui, aiStatus } = ctx;
  const text = (ui.outputText || '').trim();
  if (text.length < 10) {
    ctx.showToast('请先写至少一句完整英文（10 字符以上）再请 AI 批改');
    return;
  }

  ensureOutputTargets(ctx);
  const { wHits, cHits } = detectHits(text, ui.outputTargets, ui.outputChunkTargets);

  if (!aiStatus.online) {
    ui.outputReview = buildLocalOfflineReview(text, ui.outputTargets, ui.outputChunkTargets, wHits, cHits);
    ctx.playSound?.('correct');
    ctx.showToast('当前离线 · 已生成本地初评与范文参考');
    ctx.render();
    return;
  }

  ui.outputLoading = true;
  ctx.playSound?.('tap');
  ctx.render();

  try {
    const res = await ctx.apiPost('/api/ai/review-writing', {
      text,
      targetWords: ui.outputTargets.map(w => w.word),
      targetChunks: ui.outputChunkTargets.map(c => c.phrase)
    });
    ui.outputReview = normalizeWritingReview(res, text, wHits, cHits, false);
    ctx.playSound?.('correct');
    ctx.showToast(`AI 批改完成 · 综合得分 ${ui.outputReview.score} (${ui.outputReview.cefr})`);
  } catch (err) {
    ui.outputReview = buildLocalOfflineReview(text, ui.outputTargets, ui.outputChunkTargets, wHits, cHits);
    ctx.showToast(`在线批改暂不可用，已提供本地初评：${err.message}`);
  } finally {
    ui.outputLoading = false;
    ctx.render();
  }
}

function saveOutputDraft(ctx) {
  const { state, ui } = ctx;
  const text = (ui.outputText || '').trim();
  if (text.length < 8) {
    ctx.showToast('请先写下你的英文句子再保存');
    return;
  }

  ensureOutputTargets(ctx);
  const { wHits, cHits } = detectHits(text, ui.outputTargets, ui.outputChunkTargets);
  const t = nowMs();

  // Reward +45% FSRS stability to every hit target word and chunk!
  wHits.forEach(w => {
    const dw = state.deckWords[w.word];
    if (dw) {
      dw.stability = Math.round(Math.min(365, Math.max(1.0, (dw.stability || 1) * 1.45)) * 10) / 10;
      dw.lastReviewed = t;
      dw.nextReview = Math.max(dw.nextReview || t, t + Math.round(dw.stability * DAY_MS));
    }
  });
  cHits.forEach(c => {
    const dc = state.deckChunks[c.id];
    if (dc) {
      dc.stability = Math.round(Math.min(365, Math.max(1.0, (dc.stability || 1) * 1.45)) * 10) / 10;
      dc.lastReviewed = t;
      dc.nextReview = Math.max(dc.nextReview || t, t + Math.round(dc.stability * DAY_MS));
    }
  });

  const hitTotal = wHits.length + cHits.length;
  const xpGain = 25 + hitTotal * 8;
  recordTodayReview(xpGain);

  if (!Array.isArray(state.outputDrafts)) state.outputDrafts = [];
  state.outputDrafts.unshift({
    id: `draft_${Date.now()}`,
    text,
    wordsUsed: wHits.map(w => w.word),
    chunksUsed: cHits.map(c => c.phrase),
    score: ui.outputReview?.score || null,
    cefr: ui.outputReview?.cefr || null,
    polished: ui.outputReview?.polished || '',
    createdAt: t
  });
  state.outputDrafts = state.outputDrafts.slice(0, 20);

  // Evaluate achievement badges (e.g. writer_voice!)
  const badgeRes = evaluateBadges(state);

  ui.outputText = '';
  ui.outputReview = null;
  ensureOutputTargets(ctx, true);
  ctx.saveState();

  if (badgeRes.newlyUnlocked.length > 0) {
    const firstBadge = badgeRes.newlyUnlocked[0];
    ctx.playSound?.('victory');
    ctx.launchConfetti?.({ particleCount: 65, spread: 68 });
    ctx.showToast(`🏆 解锁徽章「${firstBadge.title}」！微写作已保存 (+${xpGain} XP)`);
  } else {
    ctx.playSound?.('correct');
    ctx.showToast(
      hitTotal > 0
        ? `微写作已保存！点亮 ${hitTotal} 项，记忆稳定度 +45% (+${xpGain} XP)`
        : `微写作已保存！(+${xpGain} XP)`
    );
  }
  ctx.render();
}

export function bindOutputEvents(ctx) {
  const ta = document.getElementById('m-output-ta');
  if (!ta) return;
  ta.addEventListener('input', (e) => {
    ctx.ui.outputText = e.target.value;
    updateLiveOutputHighlights(ctx, ctx.ui.outputText);
  });
}

export function handleOutputAction(act, el, ctx) {
  const { ui, state } = ctx;
  switch (act) {
    case 'shuffle-output-targets':
      ensureOutputTargets(ctx, true);
      ui.outputReview = null;
      ctx.playSound?.('tap');
      ctx.render();
      return true;

    case 'insert-output-target': {
      const snippet = el.dataset.snippet || '';
      const hint = el.dataset.hint || '';
      if (snippet) {
        const cur = ui.outputText || '';
        const sep = cur && !/\s$/.test(cur) ? ' ' : '';
        ui.outputText = `${cur}${sep}${snippet} `;
        const ta = document.getElementById('m-output-ta');
        ctx.playSound?.('tap');
        if (ta) {
          ta.value = ui.outputText;
          ta.focus();
          updateLiveOutputHighlights(ctx, ui.outputText);
        } else {
          ctx.render();
        }
        if (hint) ctx.showToast(`${snippet}：${hint}`);
      }
      return true;
    }

    case 'ai-review-writing':
      runAiWritingReview(ctx);
      return true;

    case 'apply-polished-writing':
      if (ui.outputReview?.polished) {
        ui.outputText = ui.outputReview.polished;
        ctx.playSound?.('tap');
        ctx.showToast('已将外刊润色范文填入编辑框，可继续打磨或保存');
        ctx.render();
      }
      return true;

    case 'dismiss-output-review':
      ui.outputReview = null;
      ctx.playSound?.('tap');
      ctx.render();
      return true;

    case 'save-output':
      saveOutputDraft(ctx);
      return true;

    case 'delete-output-draft': {
      const id = el.dataset.id;
      if (id && Array.isArray(state.outputDrafts)) {
        state.outputDrafts = state.outputDrafts.filter(d => d.id !== id);
        ctx.saveState();
        ctx.playSound?.('tap');
        ctx.showToast('已删除该条写作记录');
        ctx.render();
      }
      return true;
    }

    default:
      return false;
  }
}

function formatDraftTime(ts) {
  try {
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return '';
  }
}

function renderScoreGaugeSvg(score, scoreColor) {
  const safeScore = Math.max(0, Math.min(100, Number(score) || 0));
  const r = 27;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - safeScore / 100);
  return `
    <div class="relative w-16 h-16 shrink-0 flex items-center justify-center">
      <svg class="w-16 h-16 -rotate-90 block" viewBox="0 0 68 68" role="img" aria-label="写作综合得分 ${safeScore} 分">
        <circle cx="34" cy="34" r="${r}" fill="none" stroke="var(--content)" stroke-width="6.5" />
        <circle cx="34" cy="34" r="${r}" fill="none" stroke="${scoreColor}" stroke-width="6.5"
          stroke-linecap="round"
          stroke-dasharray="${circ.toFixed(1)}"
          stroke-dashoffset="${offset.toFixed(1)}" />
      </svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center">
        <span class="text-lg font-extrabold tabular-nums leading-none" style="color:${scoreColor}">${safeScore}</span>
        <span class="text-xs text-[var(--muted-foreground)] leading-none mt-0.5">分</span>
      </div>
    </div>
  `;
}

function renderWritingCoachCard(review) {
  if (!review) return '';
  const scoreColor = review.score >= 85 ? 'var(--chart-2)' : (review.score >= 70 ? 'var(--chart-1)' : 'var(--chart-3)');
  const tierLabel = review.score >= 90 ? '外刊主编级' : (review.score >= 80 ? '高阶学术范' : (review.score >= 68 ? '地道进阶' : '稳步提升'));

  return `
    <section class="m-card p-4 space-y-4 anim-page"
      style="border-color:color-mix(in srgb, ${scoreColor} 42%, var(--border)); background:linear-gradient(180deg, color-mix(in srgb, ${scoreColor} 6%, var(--card)) 0%, var(--card) 42%);">
      <!-- Editorial Score Ring & CEFR Band Header -->
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3.5 min-w-0">
          ${renderScoreGaugeSvg(review.score, scoreColor)}
          <div class="space-y-1.5 min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full text-xs font-mono font-extrabold text-white shadow-xs" style="background:${scoreColor}">
                CEFR ${esc(review.cefr)}
              </span>
              <span class="px-2.5 py-0.5 rounded-full text-xs font-bold"
                style="background:color-mix(in srgb, ${scoreColor} 14%, var(--card)); color:${scoreColor};">
                ${tierLabel}
              </span>
              ${review.isOfflineFallback ? `<span class="px-2 py-0.5 rounded-full text-xs bg-[var(--content)] text-[var(--muted-foreground)]">离线初评</span>` : ''}
            </div>
            <p class="text-xs text-[var(--foreground)] m-0 leading-relaxed">${esc(review.summary)}</p>
          </div>
        </div>
        <button type="button" data-action="dismiss-output-review"
          class="m-tap w-8 h-8 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0" aria-label="收起批改">${ICONS.close}</button>
      </div>

      <!-- Side-by-Side Original vs Upgraded Diff Pills -->
      ${review.fixes.length > 0 ? `
        <div class="space-y-2.5">
          <div class="text-xs font-bold flex items-center gap-1.5 text-[var(--foreground)]">
            <span style="color:var(--chart-3)">✦</span>
            <span>逐条原句 vs 升级对照</span>
          </div>
          <div class="space-y-2.5">
            ${review.fixes.map((f, i) => `
              <div class="m-soft p-3 text-xs space-y-2">
                ${f.original || f.improved ? `
                  <div class="grid grid-cols-1 gap-1.5">
                    ${f.original ? `
                      <div class="flex items-start gap-2 rounded-xl px-2.5 py-1.5"
                        style="background:color-mix(in srgb, var(--chart-4) 10%, var(--card)); border:1px solid color-mix(in srgb, var(--chart-4) 28%, var(--border));">
                        <span class="px-1.5 py-0.5 rounded-md text-xs font-bold shrink-0 text-white" style="background:var(--chart-4)">原句 ${i + 1}</span>
                        <span class="font-mono line-through text-[var(--muted-foreground)] leading-snug">${esc(f.original)}</span>
                      </div>
                    ` : ''}
                    ${f.improved ? `
                      <div class="flex items-start gap-2 rounded-xl px-2.5 py-1.5"
                        style="background:color-mix(in srgb, var(--chart-2) 11%, var(--card)); border:1px solid color-mix(in srgb, var(--chart-2) 32%, var(--border));">
                        <span class="px-1.5 py-0.5 rounded-md text-xs font-bold shrink-0 text-white" style="background:var(--chart-2)">升级</span>
                        <span class="font-mono font-bold leading-snug" style="color:var(--chart-2)">${esc(f.improved)}</span>
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
                ${f.reason ? `<div class="text-xs text-[var(--muted-foreground)] leading-relaxed">${esc(f.reason)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Native Economist-Style Polished Version -->
      ${review.polished ? `
        <div class="rounded-2xl p-3.5 space-y-2.5"
          style="background:color-mix(in srgb, var(--primary) 8%, var(--card)); border:1.5px solid color-mix(in srgb, var(--primary) 30%, var(--border));">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold inline-flex items-center gap-1.5" style="color:var(--primary)">
              ${ICONS.wand}<span>外刊级润色范文（The Economist 风格）</span>
            </span>
            <button type="button" data-action="speak" data-text="${esc(review.polished)}"
              class="m-tap px-3 py-1 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center gap-1 text-[var(--foreground)]">
              ${ICONS.volume}<span>朗读</span>
            </button>
          </div>
          <p class="text-sm leading-relaxed font-medium m-0 text-[var(--foreground)]">${esc(review.polished)}</p>
          ${review.polishedZh ? `<p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">${esc(review.polishedZh)}</p>` : ''}
          <div class="pt-1 flex justify-end">
            <button type="button" data-action="apply-polished-writing"
              class="btn-3d-cobalt m-tap px-3.5 py-2 text-xs font-bold">
              采用范文到编辑框 →
            </button>
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

export function renderOutputStudio(ctx) {
  ensureQuiz3dFallbackStyles();
  const { state, ui, aiStatus } = ctx;
  ensureOutputTargets(ctx);

  const words = ui.outputTargets || [];
  const chunks = ui.outputChunkTargets || [];
  const { wHits, cHits } = detectHits(ui.outputText || '', words, chunks);
  const wHitSet = new Set(wHits.map(w => w.word));
  const cHitSet = new Set(cHits.map(c => c.id));
  const total = words.length + chunks.length;
  const hitCount = wHits.length + cHits.length;
  const drafts = Array.isArray(state.outputDrafts) ? state.outputDrafts : [];

  return `
    <div class="space-y-3.5">
      <!-- Active Writing Studio Card -->
      <section class="m-card p-4 space-y-3.5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold m-0 flex items-center gap-1.5">
              <span>AI 微写作工坊</span>
              <span id="m-output-hit-count" class="px-2 py-0.5 rounded-full bg-[var(--content)] text-xs font-mono font-bold" style="color:var(--primary)">${hitCount}/${total}</span>
            </h3>
            <p class="text-xs text-[var(--muted-foreground)] m-0 mt-0.5">点亮下方 4 个难词 + 2 组 Chunk，主动输出记忆稳定度 +45%</p>
          </div>
          <button type="button" data-action="shuffle-output-targets"
            class="m-tap px-2.5 py-1.5 rounded-xl bg-[var(--content)] text-xs font-semibold inline-flex items-center gap-1 shrink-0 text-[var(--muted-foreground)]">
            ${ICONS.refresh}<span>换一组</span>
          </button>
        </div>

        <!-- 4 Target Difficult Words (Emerald live highlight) -->
        <div class="space-y-1.5">
          <div class="text-xs font-semibold text-[var(--muted-foreground)]">目标难词（输入自动亮绿 · 轻点插入）</div>
          <div class="flex flex-wrap gap-1.5">
            ${words.map(w => {
              const hit = wHitSet.has(w.word);
              return `
                <button type="button" data-action="insert-output-target" data-snippet="${esc(w.word)}" data-hint="${esc(w.zh || '')}"
                  data-output-word-chip="${esc(w.word)}"
                  class="m-tap px-2.5 py-1.5 rounded-xl border text-xs font-mono font-semibold transition"
                  style="${hit
                    ? 'background:var(--chart-2); color:#ffffff; border-color:var(--chart-2);'
                    : 'background:var(--content); color:var(--foreground); border-color:transparent;'}">
                  <span data-hit-icon>${hit ? '✓ ' : ''}</span>${esc(w.word)}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <!-- 2 Target Chunks (Cobalt live highlight) -->
        <div class="space-y-1.5">
          <div class="text-xs font-semibold text-[var(--muted-foreground)]">目标 Chunk 语块（输入自动亮蓝 · 轻点插入）</div>
          <div class="flex flex-wrap gap-1.5">
            ${chunks.map(c => {
              const hit = cHitSet.has(c.id);
              const insertPhrase = String(c.phrase || '').replace(/\+\s*V-ing/gi, '').trim();
              return `
                <button type="button" data-action="insert-output-target" data-snippet="${esc(insertPhrase)}" data-hint="${esc(c.zh || '')}"
                  data-output-chunk-chip="${esc(c.id)}"
                  class="m-tap px-2.5 py-1.5 rounded-xl border text-xs font-mono font-semibold transition"
                  style="${hit
                    ? 'background:var(--chart-1); color:#ffffff; border-color:var(--chart-1);'
                    : 'background:var(--content); color:var(--foreground); border-color:transparent;'}">
                  <span data-hit-icon>${hit ? '✓ ' : ''}</span>${esc(c.phrase)}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Editor -->
        <textarea id="m-output-ta" rows="5"
          placeholder="试着用上面的高阶词和 Chunk 写 2~3 句英文思考，写完可一键请 AI 做外刊级批改润色…"
          class="w-full p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--background)] text-sm leading-relaxed focus:outline-none focus:border-[var(--primary)]">${esc(ui.outputText || '')}</textarea>

        <!-- Tactile 3D Action Buttons -->
        <div class="space-y-2.5">
          <button type="button" data-action="ai-review-writing" ${ui.outputLoading ? 'disabled' : ''}
            class="btn-3d-cobalt m-tap w-full py-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition">
            ${ui.outputLoading ? `${ICONS.loader}<span>${esc(aiStatus.llmModel)} 正在外刊级精批润色…</span>` : `${ICONS.wand}<span>AI 外刊级批改润色</span>`}
          </button>

          <button type="button" data-action="save-output"
            class="btn-3d-primary m-tap w-full py-3.5 text-xs font-bold shadow-sm">
            <span id="m-output-save-label">保存并奖励稳定度 +45%（已点亮 ${hitCount}/${total}）</span>
          </button>
        </div>
      </section>

      <!-- Structured AI Coach Feedback Card -->
      ${renderWritingCoachCard(ui.outputReview)}

      <!-- Recent Saved Drafts History -->
      ${drafts.length > 0 ? `
        <section class="m-card p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h4 class="text-xs font-bold m-0">近期微写作档案（${drafts.length}）</h4>
            <span class="text-xs text-[var(--muted-foreground)]">每次主动输出均奖励 +45%</span>
          </div>
          <div class="space-y-2.5">
            ${drafts.slice(0, 6).map(d => `
              <div class="m-soft p-3 space-y-2">
                <div class="flex items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
                  <div class="flex items-center gap-1.5">
                    <span class="font-mono">${esc(formatDraftTime(d.createdAt))}</span>
                    ${d.score ? `<span class="px-2 py-0.5 rounded-md bg-[var(--card)] font-mono font-bold" style="color:var(--chart-2)">${d.score}分 · ${esc(d.cefr || 'C1')}</span>` : ''}
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button type="button" data-action="speak" data-text="${esc(d.polished || d.text)}" class="w-7 h-7 rounded-full bg-[var(--card)] inline-flex items-center justify-center text-[var(--foreground)]" aria-label="朗读">${ICONS.volume}</button>
                    <button type="button" data-action="delete-output-draft" data-id="${esc(d.id)}" class="px-2 py-0.5 rounded text-xs text-[var(--muted-foreground)]" aria-label="删除">×</button>
                  </div>
                </div>
                <p class="text-xs leading-relaxed m-0 text-[var(--foreground)]">${esc(d.text)}</p>
                ${(d.wordsUsed?.length || d.chunksUsed?.length) ? `
                  <div class="flex flex-wrap gap-1.5">
                    ${(d.wordsUsed || []).map(w => `<span class="px-2 py-0.5 rounded-md text-xs font-mono font-semibold" style="background:color-mix(in srgb, var(--chart-2) 15%, var(--card)); color:var(--chart-2);">✓ ${esc(w)}</span>`).join('')}
                    ${(d.chunksUsed || []).map(c => `<span class="px-2 py-0.5 rounded-md text-xs font-mono font-semibold" style="background:color-mix(in srgb, var(--chart-1) 15%, var(--card)); color:var(--chart-1);">✓ ${esc(c)}</span>`).join('')}
                  </div>
                ` : ''}
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

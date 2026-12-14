// AI Interactive Quiz & AI Writing Coach Output Studio (WT-4)
import { ICONS } from '../core/icons.js';
import { esc, normalizeWord, getCachedImage, recordTodayReview } from '../core/store.js';
import { DAY_MS, nowMs, computeRetention, isDue, applyReview } from '../core/srs-fsrs.js';

// Module-scoped quiz session trackers
let quizSessionXp = 0;
let quizMissedWords = [];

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
// 2. AI INTERACTIVE QUIZ SCREEN
// ============================================================================

export async function launchAiQuiz(ctx, focus = 'mixed') {
  const { ui, state, aiStatus } = ctx;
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
      ctx.render();
      return true;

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
      }

      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'next-quiz':
      ui.quizIdx += 1;
      ui.quizSelected = null;
      ctx.render();
      return true;

    case 'quiz-review-missed': {
      const targetWord = quizMissedWords[0] || null;
      ui.quizOpen = false;
      ctx.startStudy('cloze', targetWord ? 'all' : 'weak', targetWord);
      return true;
    }

    default:
      return false;
  }
}

export function renderQuizScreen(ctx) {
  const { ui, state, aiStatus } = ctx;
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
          <button type="button" data-action="close-quiz" class="m-tap w-9 h-9 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center">${ICONS.close}</button>
          <span class="text-xs font-semibold text-[var(--muted-foreground)]">${esc(ui.quizTitle || 'AI 专项测验')}</span>
        </div>

        <div class="my-auto py-6 text-center space-y-5 anim-card">
          <div class="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center shadow-sm"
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
            class="m-tap w-full py-3.5 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.spark}<span>AI 再出一组新题</span>
          </button>
          <button type="button" data-action="close-quiz"
            class="m-tap w-full py-3 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-xs font-semibold">
            返回 App
          </button>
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
            class="m-tap w-9 h-9 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center shrink-0" aria-label="关闭测验">${ICONS.close}</button>
          <div class="flex-1 h-1.5 rounded-full bg-[var(--content)] overflow-hidden">
            <div class="h-full rounded-full transition-all duration-300" style="width:${pct}%; background:var(--primary);"></div>
          </div>
          <span class="text-xs font-mono font-bold text-[var(--muted-foreground)]">${ui.quizIdx + 1}/${total}</span>
        </div>

        <div class="ios-seg grid-cols-3">
          <button type="button" class="ios-seg-btn" data-action="start-ai-quiz" data-focus="mixed" data-active="${ui.quizFocus === 'mixed'}">综合混合</button>
          <button type="button" class="ios-seg-btn" data-action="start-ai-quiz" data-focus="root" data-active="${ui.quizFocus === 'root'}">词根推义</button>
          <button type="button" class="ios-seg-btn" data-action="start-ai-quiz" data-focus="chunk" data-active="${ui.quizFocus === 'chunk'}">Chunk 升级</button>
        </div>
      </div>

      <!-- Question Body -->
      <div class="flex-1 py-4 space-y-4 overflow-y-auto">
        <div class="m-card p-5 space-y-3 anim-card">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="px-2.5 py-0.5 rounded-full bg-[var(--content)] font-semibold" style="color:var(--primary)">${esc(q.tag || 'AI 专项')}</span>
            <div class="flex items-center gap-1.5">
              ${q.targetWord ? `<span class="text-[var(--muted-foreground)] font-mono">${esc(q.targetWord)}</span>` : ''}
              <button type="button" data-action="speak" data-text="${esc((q.stem || '').replace(/_____/g, q.targetWord || ''))}"
                class="m-tap w-7 h-7 rounded-full bg-[var(--content)] inline-flex items-center justify-center text-[var(--foreground)]" aria-label="朗读题干">${ICONS.volume}</button>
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
            <div class="flex items-center justify-between text-xs font-bold">
              <span style="color:${isRight ? 'var(--chart-2)' : 'var(--chart-4)'}">
                ${isRight ? '✓ 回答正确！+20 XP' : '✗ 记错啦 · 已自动 FSRS 降权并安排重练'}
              </span>
              ${wordObj && wordObj.formula ? `<span class="font-mono text-[var(--muted-foreground)] font-normal">${esc(wordObj.formula)}</span>` : ''}
            </div>

            <p class="text-xs leading-relaxed m-0 text-[var(--foreground)]">${esc(q.explanation || '')}</p>

            ${cachedImg ? `
              <div class="rounded-xl overflow-hidden border border-[var(--border)]">
                <img src="${esc(cachedImg.url)}" alt="助记图" class="w-full h-40 object-cover block" />
                <div class="px-3 py-1 bg-[var(--card)] text-[11px] text-[var(--muted-foreground)]">✦ 视觉助记锁死词义</div>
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
            class="m-tap w-full py-4 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-bold shadow-sm">
            ${ui.quizIdx + 1 < total ? '下一题 →' : '查看本轮成绩'}
          </button>
        ` : `<div class="text-center text-xs text-[var(--muted-foreground)] py-3">轻点 A / B / C / D 选项作答</div>`}
      </div>
    </div>
  `;
}

// ============================================================================
// 3. UPGRADED AI WRITING COACH & OUTPUT STUDIO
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
    ctx.showToast('当前离线 · 已生成本地初评与范文参考');
    ctx.render();
    return;
  }

  ui.outputLoading = true;
  ctx.render();

  try {
    const res = await ctx.apiPost('/api/ai/review-writing', {
      text,
      targetWords: ui.outputTargets.map(w => w.word),
      targetChunks: ui.outputChunkTargets.map(c => c.phrase)
    });
    ui.outputReview = normalizeWritingReview(res, text, wHits, cHits, false);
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

  ui.outputText = '';
  ui.outputReview = null;
  ensureOutputTargets(ctx, true);
  ctx.saveState();

  ctx.showToast(
    hitTotal > 0
      ? `微写作已保存！点亮 ${hitTotal} 项，记忆稳定度 +45% (+${xpGain} XP)`
      : `微写作已保存！(+${xpGain} XP)`
  );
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
        ctx.showToast('已将外刊润色范文填入编辑框，可继续打磨或保存');
        ctx.render();
      }
      return true;

    case 'dismiss-output-review':
      ui.outputReview = null;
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

function renderWritingCoachCard(review) {
  if (!review) return '';
  const scoreColor = review.score >= 85 ? 'var(--chart-2)' : (review.score >= 70 ? 'var(--chart-1)' : 'var(--chart-3)');

  return `
    <section class="m-card p-4 space-y-3.5 anim-page" style="border-color:color-mix(in srgb, var(--primary) 35%, var(--border));">
      <!-- Score & CEFR Band Header -->
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-13 h-13 px-3 py-2 rounded-2xl text-center shrink-0"
            style="background:color-mix(in srgb, ${scoreColor} 14%, var(--card)); border:1px solid color-mix(in srgb, ${scoreColor} 40%, var(--border));">
            <div class="text-xl font-bold tabular-nums leading-none" style="color:${scoreColor}">${review.score}</div>
            <div class="text-[10px] text-[var(--muted-foreground)] mt-0.5">综合分</div>
          </div>
          <div class="space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs font-bold">AI 外刊写作教练点评</span>
              <span class="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold text-white" style="background:${scoreColor}">CEFR ${esc(review.cefr)}</span>
              ${review.isOfflineFallback ? `<span class="px-2 py-0.5 rounded-full text-[10px] bg-[var(--content)] text-[var(--muted-foreground)]">离线初评</span>` : ''}
            </div>
            <p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">${esc(review.summary)}</p>
          </div>
        </div>
        <button type="button" data-action="dismiss-output-review" class="w-7 h-7 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0" aria-label="收起批改">${ICONS.close}</button>
      </div>

      <!-- Grammar & Naturalness Fixes -->
      ${review.fixes.length > 0 ? `
        <div class="space-y-2">
          <div class="text-xs font-bold flex items-center gap-1.5">
            <span style="color:var(--chart-3)">✦</span>
            <span>逐条语法与地道度优化建议</span>
          </div>
          <div class="space-y-2">
            ${review.fixes.map((f, i) => `
              <div class="m-soft p-3 text-xs space-y-1">
                ${f.original || f.improved ? `
                  <div class="flex flex-wrap items-center gap-1.5 font-mono">
                    <span class="w-4 h-4 rounded-full bg-[var(--card)] text-[10px] font-bold inline-flex items-center justify-center shrink-0">${i + 1}</span>
                    ${f.original ? `<span class="line-through text-[var(--muted-foreground)]">${esc(f.original)}</span>` : ''}
                    ${f.original && f.improved ? `<span style="color:var(--primary)">→</span>` : ''}
                    ${f.improved ? `<span class="font-semibold" style="color:var(--chart-2)">${esc(f.improved)}</span>` : ''}
                  </div>
                ` : ''}
                ${f.reason ? `<div class="text-[var(--muted-foreground)] leading-relaxed">${esc(f.reason)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Native Economist-Style Polished Version -->
      ${review.polished ? `
        <div class="rounded-2xl p-3.5 space-y-2"
          style="background:color-mix(in srgb, var(--primary) 7%, var(--card)); border:1px solid color-mix(in srgb, var(--primary) 26%, var(--border));">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold inline-flex items-center gap-1.5" style="color:var(--primary)">
              ${ICONS.wand}<span>外刊级润色范文（The Economist 风格）</span>
            </span>
            <button type="button" data-action="speak" data-text="${esc(review.polished)}"
              class="m-tap px-2.5 py-1 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center gap-1 text-[var(--foreground)]">
              ${ICONS.volume}<span>朗读</span>
            </button>
          </div>
          <p class="text-sm leading-relaxed font-medium m-0 text-[var(--foreground)]">${esc(review.polished)}</p>
          ${review.polishedZh ? `<p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">${esc(review.polishedZh)}</p>` : ''}
          <div class="pt-1 flex justify-end">
            <button type="button" data-action="apply-polished-writing" class="m-tap text-xs font-semibold" style="color:var(--primary)">
              采用范文到编辑框 →
            </button>
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

export function renderOutputStudio(ctx) {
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

        <!-- 4 Target Difficult Words (Green live highlight) -->
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-[var(--muted-foreground)]">目标难词（输入自动亮绿 · 轻点插入）</div>
          <div class="flex flex-wrap gap-1.5">
            ${words.map(w => {
              const hit = wHitSet.has(w.word);
              return `
                <button type="button" data-action="insert-output-target" data-snippet="${esc(w.word)}" data-hint="${esc(w.zh || '')}"
                  data-output-word-chip="${esc(w.word)}"
                  class="m-tap px-2.5 py-1 rounded-xl border text-xs font-mono font-semibold transition"
                  style="${hit
                    ? 'background:var(--chart-2); color:#ffffff; border-color:var(--chart-2);'
                    : 'background:var(--content); color:var(--foreground); border-color:transparent;'}">
                  <span data-hit-icon>${hit ? '✓ ' : ''}</span>${esc(w.word)}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <!-- 2 Target Chunks (Blue live highlight) -->
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-[var(--muted-foreground)]">目标 Chunk 语块（输入自动亮蓝 · 轻点插入）</div>
          <div class="flex flex-wrap gap-1.5">
            ${chunks.map(c => {
              const hit = cHitSet.has(c.id);
              const insertPhrase = String(c.phrase || '').replace(/\+\s*V-ing/gi, '').trim();
              return `
                <button type="button" data-action="insert-output-target" data-snippet="${esc(insertPhrase)}" data-hint="${esc(c.zh || '')}"
                  data-output-chunk-chip="${esc(c.id)}"
                  class="m-tap px-2.5 py-1 rounded-xl border text-xs font-mono font-semibold transition"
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

        <!-- Action Buttons -->
        <div class="space-y-2">
          <button type="button" data-action="ai-review-writing" ${ui.outputLoading ? 'disabled' : ''}
            class="m-tap w-full py-3 rounded-2xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
            style="background:color-mix(in srgb, var(--primary) 10%, var(--card)); border-color:color-mix(in srgb, var(--primary) 45%, var(--border)); color:var(--primary);">
            ${ui.outputLoading ? `${ICONS.loader}<span>${esc(aiStatus.llmModel)} 正在外刊级精批润色…</span>` : `${ICONS.wand}<span>AI 外刊级批改润色</span>`}
          </button>

          <button type="button" data-action="save-output"
            class="m-tap w-full py-3.5 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold shadow-sm">
            <span id="m-output-save-label">保存并奖励稳定度 +45%（已点亮 ${hitCount}/${total}）</span>
          </button>
        </div>
      </section>

      <!-- Structured AI Coach Feedback Card -->
      ${renderWritingCoachCard(ui.outputReview)}

      <!-- Recent Saved Drafts History -->
      ${drafts.length > 0 ? `
        <section class="m-card p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="text-xs font-bold m-0">近期微写作档案（${drafts.length}）</h4>
            <span class="text-[11px] text-[var(--muted-foreground)]">每次主动输出均已奖励稳定度 +45%</span>
          </div>
          <div class="space-y-2.5">
            ${drafts.slice(0, 6).map(d => `
              <div class="m-soft p-3 space-y-2">
                <div class="flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
                  <div class="flex items-center gap-1.5">
                    <span class="font-mono">${esc(formatDraftTime(d.createdAt))}</span>
                    ${d.score ? `<span class="px-1.5 py-0.5 rounded-md bg-[var(--card)] font-mono font-bold" style="color:var(--chart-2)">${d.score}分 · ${esc(d.cefr || 'C1')}</span>` : ''}
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button type="button" data-action="speak" data-text="${esc(d.polished || d.text)}" class="w-6 h-6 rounded-full bg-[var(--card)] inline-flex items-center justify-center text-[var(--foreground)]" aria-label="朗读">${ICONS.volume}</button>
                    <button type="button" data-action="delete-output-draft" data-id="${esc(d.id)}" class="px-1.5 py-0.5 rounded text-[var(--muted-foreground)]" aria-label="删除">×</button>
                  </div>
                </div>
                <p class="text-xs leading-relaxed m-0 text-[var(--foreground)]">${esc(d.text)}</p>
                ${(d.wordsUsed?.length || d.chunksUsed?.length) ? `
                  <div class="flex flex-wrap gap-1">
                    ${(d.wordsUsed || []).map(w => `<span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold" style="background:color-mix(in srgb, var(--chart-2) 15%, var(--card)); color:var(--chart-2);">✓ ${esc(w)}</span>`).join('')}
                    ${(d.chunksUsed || []).map(c => `<span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold" style="background:color-mix(in srgb, var(--chart-1) 15%, var(--card)); color:var(--chart-1);">✓ ${esc(c)}</span>`).join('')}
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

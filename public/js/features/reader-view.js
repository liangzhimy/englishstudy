// Flagship Mobile Reader & Sentence Shadowing Player (WT-3)
import { ICONS } from '../core/icons.js';
import { ui, esc, getPassageViewData, speakText, stopSpeaking } from '../core/store.js';

const RATE_STEPS = [0.75, 1.0, 1.2];
const LEVEL_RANK = { A1: 0, A2: 0, B1: 1, B2: 2, C1: 3, C2: 4 };
const FONT_STYLES = {
  sm: { size: '14.5px', lineHeight: '1.82' },
  md: { size: '16.5px', lineHeight: '1.92' },
  lg: { size: '18.5px', lineHeight: '2.0' }
};

const OFFLINE_PATTERN_RULES = [
  {
    id: 'pat_far_from',
    test: /\bfar from\b[^.!?]+,/i,
    name: 'Far from + V-ing, Subject + Verb',
    tag: '先破后立',
    template: 'Far from [common myth], [Subject] actively [true insight].',
    why: '先干脆否定大众固有误解，再以强动词引出核心反论，常见于《经济学人》深度评论。',
    prompt: '用 Far from ... 写一句打破学习误区的观点句'
  },
  {
    id: 'pat_while_panacea',
    test: /\bwhile\b[^.!?]+,\s*[^.!?]+\bno panacea\b/i,
    name: 'While A can ..., it is no panacea for B',
    tag: '让步批判',
    template: 'While [new tool] can [local advantage], it is no panacea for [root deficit].',
    why: '先客观承认工具或方案的局部增益，再精准揭示其结构性局限，展现高阶思辨力。',
    prompt: '用 While ... no panacea for ... 评价某种 AI 工具或学习捷径'
  },
  {
    id: 'pat_only_rather_than',
    test: /\bonly\b[^.!?]+\brather than\b/i,
    name: 'X only [verb] Y rather than [solving it]',
    tag: '因果警示',
    template: '[Short-sighted delay] only [exacerbates problem] rather than [resolving root cause].',
    why: '以 only 与 rather than 构建强烈反差，一针见血指出治标不治本的反效果。',
    prompt: '用 ... only ... rather than ... 指出某种低效策略的弊端'
  },
  {
    id: 'pat_when_by_ing',
    test: /\bwhen\b[^.!?]+\bby\s+[a-z]+ing\b/i,
    name: 'When S + V by + V-ing, [implicit] becomes [explicit]',
    tag: '方法论升华',
    template: 'When [learners] [apply method] by [concrete action], [hidden link] becomes [clear mastery].',
    why: '条件从句嵌套 by + 动名词点明实操抓手，主句以对仗概念收束，逻辑紧凑有力。',
    prompt: '用 When ... by + V-ing, ... 总结一个让你豁然开朗的记忆策略'
  }
];

let shadowSessionId = 0;
let shadowTimer = null;
let pendingScrollIdx = null;
let lastRenderedPassageId = null;

function clearShadowTimer() {
  if (shadowTimer) {
    clearTimeout(shadowTimer);
    shadowTimer = null;
  }
}

export function stopShadowing() {
  shadowSessionId++;
  clearShadowTimer();
  stopSpeaking();
  ui.shadowingActive = false;
  ui.shadowingIdx = -1;
  pendingScrollIdx = null;
}

function pauseShadowing() {
  shadowSessionId++;
  clearShadowTimer();
  stopSpeaking();
  ui.shadowingActive = false;
}

function getActivePassage(state) {
  return state.passages.find(p => p.id === ui.activePassageId) || state.passages[0] || null;
}

function getVoiceRate(state) {
  const r = Number(state.settings.voiceRate);
  return RATE_STEPS.includes(r) ? r : 1.0;
}

function getVoiceAccent(state) {
  return state.settings.voiceAccent === 'en-GB' ? 'en-GB' : 'en-US';
}

function getFontSizeKey(state) {
  const fs = state.settings.fontSize;
  return FONT_STYLES[fs] ? fs : 'md';
}

function getThreshold(state) {
  const th = state.settings.difficultyThreshold;
  return (th === 'B1' || th === 'B2' || th === 'C1') ? th : 'B2';
}

function meetsThreshold(wordObj, threshold) {
  const minRank = LEVEL_RANK[threshold] ?? 2;
  const wRank = LEVEL_RANK[String(wordObj?.level || 'C1').toUpperCase()] ?? 3;
  return wRank >= minRank;
}

function getReaderModel(state) {
  const passage = getActivePassage(state);
  if (!passage) {
    return { passage: null, analysis: null, filteredWords: [], allowedWordKeys: new Set(), lowCount: 0, playable: [], patterns: [], wordCount: 0 };
  }
  const analysis = getPassageViewData(passage);
  const threshold = getThreshold(state);
  const filteredWords = analysis.words.filter(w => meetsThreshold(w, threshold));
  const allowedWordKeys = new Set(filteredWords.map(w => w.word));

  const sentences = analysis.sentences.map(s => {
    const activeWords = s.words.filter(sw => allowedWordKeys.has(sw.key));
    const computedLow = analysis.isAI
      ? (s.isLowValue && activeWords.length === 0 && s.chunks.length === 0)
      : (activeWords.length === 0 && s.chunks.length === 0);
    return { ...s, activeWords, effectiveLow: computedLow };
  });

  const lowCount = sentences.filter(s => s.effectiveLow).length;
  const visible = ui.readerHideLow ? sentences.filter(s => !s.effectiveLow) : sentences;
  const playable = visible.length ? visible : sentences;
  const patterns = extractPatterns(passage, analysis);
  const wordCount = (passage.text || '').trim().split(/\s+/).filter(Boolean).length;

  return {
    passage,
    analysis: { ...analysis, sentences },
    filteredWords,
    allowedWordKeys,
    lowCount,
    playable,
    patterns,
    wordCount
  };
}

function extractPatterns(passage, analysis) {
  if (analysis.patterns && analysis.patterns.length > 0) return analysis.patterns;
  const matched = [];
  const seen = new Set();
  for (const s of analysis.sentences) {
    for (const rule of OFFLINE_PATTERN_RULES) {
      if (!seen.has(rule.id) && rule.test.test(s.text)) {
        seen.add(rule.id);
        matched.push({
          id: `${rule.id}_${passage.id}`,
          name: rule.name,
          tag: rule.tag,
          template: rule.template,
          why: rule.why,
          prompt: rule.prompt,
          sourceSentence: s.text
        });
      }
    }
  }
  return matched;
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceOnceOutsidePlaceholders(str, regex, replacer) {
  let done = false;
  return str.split(/(\uE000\d+\uE001)/g).map(seg => {
    if (done || seg.startsWith('\uE000')) return seg;
    return seg.replace(regex, (...args) => {
      if (done) return args[0];
      done = true;
      return replacer(...args);
    });
  }).join('');
}

function highlightSentenceHtml(sentObj, deckWords, deckChunks) {
  let working = sentObj.text || '';
  const placeholders = [];

  // 1. Replace Chunks first (longest first) using private-use placeholders to avoid nested HTML
  const uniqueChunks = [];
  const seenChunkKeys = new Set();
  for (const ch of (sentObj.chunks || [])) {
    const matchText = (ch.match || ch.chunk?.matchedText || ch.chunk?.phrase || '').trim();
    if (!matchText) continue;
    const dedupe = `${ch.id}:${matchText.toLowerCase()}`;
    if (seenChunkKeys.has(dedupe)) continue;
    seenChunkKeys.add(dedupe);
    uniqueChunks.push({ id: ch.id, match: matchText });
  }
  uniqueChunks.sort((a, b) => b.match.length - a.match.length);

  for (const ch of uniqueChunks) {
    const re = new RegExp(escapeRegExp(ch.match), 'i');
    working = replaceOnceOutsidePlaceholders(working, re, (matched) => {
      const idx = placeholders.length;
      const inDeck = Boolean(deckChunks[ch.id]);
      placeholders.push(
        `<span class="hl-chunk${inDeck ? ' font-medium' : ''}" data-action="open-chunk" data-id="${esc(ch.id)}">${esc(matched)}</span>`
      );
      return `\uE000${idx}\uE001`;
    });
  }

  // 2. Replace Target Words outside chunk placeholders (longest token first)
  const uniqueWords = [];
  const seenWordTokens = new Set();
  for (const sw of (sentObj.activeWords || sentObj.words || [])) {
    const tok = (sw.token || sw.key || '').trim();
    if (!tok) continue;
    const dedupe = tok.toLowerCase();
    if (seenWordTokens.has(dedupe)) continue;
    seenWordTokens.add(dedupe);
    uniqueWords.push({ token: tok, key: sw.key });
  }
  uniqueWords.sort((a, b) => b.token.length - a.token.length);

  for (const sw of uniqueWords) {
    const re = new RegExp(`\\b${escapeRegExp(sw.token)}\\b`, 'i');
    working = replaceOnceOutsidePlaceholders(working, re, (matched) => {
      const idx = placeholders.length;
      const inDeck = Boolean(deckWords[sw.key]);
      placeholders.push(
        `<span class="hl-word${inDeck ? ' font-medium' : ''}" data-action="open-word" data-word="${esc(sw.key)}">${esc(matched)}</span>`
      );
      return `\uE000${idx}\uE001`;
    });
  }

  // 3. Escape remaining plain text and restore placeholders
  return esc(working).replace(/\uE000(\d+)\uE001/g, (_, idx) => placeholders[Number(idx)] || '');
}

function formatTemplateHtml(template) {
  return esc(template || '').replace(
    /\[([^\]]+)\]/g,
    '<span class="px-1.5 py-0.5 rounded-md font-semibold" style="background:color-mix(in srgb, var(--primary) 13%, transparent); color:var(--primary);">[$1]</span>'
  );
}

function speakSentenceAt(ctx, targetIdx, shouldScroll = true) {
  if (!('speechSynthesis' in window)) {
    ctx.showToast('当前浏览器暂不支持语音跟读');
    return;
  }
  const model = getReaderModel(ctx.state);
  const { playable } = model;
  if (!playable.length) return;

  const target = playable.find(s => s.idx === targetIdx) || playable[0];
  const mySession = ++shadowSessionId;
  clearShadowTimer();

  ui.shadowingActive = true;
  ui.shadowingIdx = target.idx;
  if (shouldScroll) pendingScrollIdx = target.idx;
  ctx.render();

  speakText(target.text, {
    lang: getVoiceAccent(ctx.state),
    rate: getVoiceRate(ctx.state),
    onend: () => {
      if (mySession !== shadowSessionId || !ui.shadowingActive) return;
      if (ui.shadowingLoop) {
        shadowTimer = setTimeout(() => {
          if (mySession !== shadowSessionId || !ui.shadowingActive) return;
          speakSentenceAt(ctx, target.idx, false);
        }, 620);
        return;
      }
      const latestPlayable = getReaderModel(ctx.state).playable;
      const pos = latestPlayable.findIndex(s => s.idx === target.idx);
      const nextSent = pos >= 0 ? latestPlayable[pos + 1] : null;
      if (nextSent) {
        shadowTimer = setTimeout(() => {
          if (mySession !== shadowSessionId || !ui.shadowingActive) return;
          speakSentenceAt(ctx, nextSent.idx, true);
        }, 420);
      } else {
        ui.shadowingActive = false;
        ui.shadowingIdx = -1;
        ctx.showToast('全文逐句跟读完成！');
        ctx.render();
      }
    },
    onerror: () => {
      if (mySession !== shadowSessionId) return;
      ui.shadowingActive = false;
      ctx.render();
    }
  });
}

function buildSentenceBlocks(sentences, state, fontStyle) {
  const blocks = [];
  let hiddenRun = 0;

  const flushHiddenRun = () => {
    if (hiddenRun <= 0) return;
    blocks.push(`
      <button type="button" data-action="reader-toggle-low"
        class="m-tap w-full py-1.5 px-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--content)]/60 text-[11px] font-medium text-[var(--muted-foreground)] flex items-center justify-center gap-1.5">
        ${ICONS.eyeOff}
        <span>已折叠 ${hiddenRun} 句无重点句 · 点此展开</span>
      </button>
    `);
    hiddenRun = 0;
  };

  for (const s of sentences) {
    if (ui.readerHideLow && s.effectiveLow) {
      hiddenRun++;
      continue;
    }
    flushHiddenRun();

    const isCurrent = ui.shadowingIdx === s.idx;
    const isSpeakingThis = ui.shadowingActive && isCurrent;
    const html = highlightSentenceHtml(s, state.deckWords, state.deckChunks);

    const activeStyle = isCurrent
      ? 'background:color-mix(in srgb, var(--primary) 9%, var(--card)); border-left:3px solid var(--primary); box-shadow:0 2px 10px color-mix(in srgb, var(--primary) 10%, transparent);'
      : 'border-left:3px solid transparent;';

    blocks.push(`
      <div id="reader-sent-${s.idx}" data-sent-idx="${s.idx}"
        class="group relative flex items-start gap-2.5 rounded-2xl px-3 py-2.5 -mx-3 transition-all duration-200 ${isCurrent ? 'shadow-active' : ''} ${s.effectiveLow ? 'opacity-65' : ''}"
        style="${activeStyle}">
        <div class="flex-1 min-w-0">
          <p class="reader-text m-0 text-[var(--foreground)] break-words" style="font-size:${fontStyle.size}; line-height:${fontStyle.lineHeight};">${html}</p>
          ${isSpeakingThis ? `
            <div class="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold" style="color:var(--primary)">
              <span class="w-1.5 h-1.5 rounded-full animate-pulse inline-block" style="background:var(--primary)"></span>
              <span>${ui.shadowingLoop ? '单句循环跟读中…' : '正在逐句跟读…'}</span>
            </div>
          ` : s.effectiveLow ? `
            <span class="inline-block mt-1 text-[10px] font-medium text-[var(--muted-foreground)]">基础过渡句</span>
          ` : ''}
        </div>
        <button type="button" data-action="shadow-jump" data-idx="${s.idx}"
          aria-label="朗读此句"
          class="m-tap shrink-0 mt-1 w-8 h-8 rounded-full flex items-center justify-center transition-colors"
          style="${isSpeakingThis
            ? 'background:var(--primary); color:var(--primary-foreground);'
            : isCurrent
              ? 'background:color-mix(in srgb, var(--primary) 16%, var(--content)); color:var(--primary);'
              : 'background:var(--content); color:var(--muted-foreground);'}">
          ${isSpeakingThis ? ICONS.pause : ICONS.volume}
        </button>
      </div>
    `);
  }
  flushHiddenRun();
  return blocks.join('');
}

export function renderReadTab(ctx) {
  const { state, aiStatus } = ctx;
  const model = getReaderModel(state);
  const { passage, analysis, filteredWords, lowCount, playable, patterns, wordCount } = model;

  if (!passage || !analysis) {
    return `
      <div class="anim-page px-4 pt-4 pb-24">
        <div class="m-card p-6 text-center space-y-3">
          <div class="w-11 h-11 rounded-2xl bg-[var(--content)] mx-auto flex items-center justify-center" style="color:var(--primary)">${ICONS.bookOpen}</div>
          <h2 class="text-base font-bold m-0">还没有精读材料</h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">粘贴任意外刊、论文或网页链接，AI 自动提纯难词、词根树与地道 Chunk。</p>
          <button type="button" data-action="open-import"
            class="m-tap w-full py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.plus}<span>导入第一篇精读文章</span>
          </button>
        </div>
      </div>
    `;
  }

  const fontKey = getFontSizeKey(state);
  const fontStyle = FONT_STYLES[fontKey];
  const threshold = getThreshold(state);
  const rate = getVoiceRate(state);
  const accent = getVoiceAccent(state);
  const readMins = Math.max(1, Math.round(wordCount / 160));

  // Shadowing progress calculation
  const curPlayPos = playable.findIndex(s => s.idx === ui.shadowingIdx);
  const totalPlayable = playable.length;
  const progressPct = curPlayPos >= 0 && totalPlayable > 0
    ? Math.round(((curPlayPos + 1) / totalPlayable) * 100)
    : 0;
  const statusLabel = ui.shadowingActive
    ? (ui.shadowingLoop ? '单句循环跟读中' : '逐句跟读播放中')
    : (curPlayPos >= 0 ? '已暂停 · 点击继续' : '逐句跟读音频');
  const posText = curPlayPos >= 0 ? `${curPlayPos + 1} / ${totalPlayable}` : `共 ${totalPlayable} 句`;

  // Commit CTA metrics (aligned with app.js commit-passage)
  const newWordsCount = analysis.words.filter(w => !state.deckWords[w.word]).length;
  const newChunksCount = analysis.chunks.filter(c => !state.deckChunks[c.id]).length;
  const ctaText = newWordsCount > 0
    ? `一键入库 ${newWordsCount} 难词并制卡${newChunksCount > 0 ? ` (+${newChunksCount} 语块)` : ''}`
    : newChunksCount > 0
      ? `一键入库 ${newChunksCount} 地道语块并制卡`
      : `本篇 ${analysis.words.length} 难词已入库 · 立即复习`;

  return `
    <div class="anim-page px-4 pt-1 pb-28 space-y-3">

      <!-- 1. Horizontal Swipeable Article Switcher Strip + Quick Import -->
      <div class="flex items-center gap-2">
        <div id="reader-article-strip" class="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-0.5">
          ${state.passages.map(p => {
            const active = p.id === passage.id;
            const hasAi = Boolean(p.aiResult);
            return `
              <button type="button" data-action="open-passage" data-id="${esc(p.id)}" data-active-pill="${active}"
                class="m-tap shrink-0 max-w-[195px] px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-all border"
                style="${active
                  ? 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary); box-shadow:0 2px 8px color-mix(in srgb, var(--primary) 26%, transparent);'
                  : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
                ${hasAi ? `<span class="text-[11px] leading-none shrink-0" aria-label="AI 精析">✨</span>` : ''}
                <span class="truncate">${esc(p.title)}</span>
              </button>
            `;
          }).join('')}
        </div>
        <button type="button" data-action="open-import"
          class="m-tap shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border border-dashed inline-flex items-center gap-1"
          style="border-color:color-mix(in srgb, var(--primary) 55%, var(--border)); color:var(--primary); background:color-mix(in srgb, var(--primary) 7%, var(--card));">
          <span>+ 导入</span>
        </button>
      </div>

      <!-- 2. Compact Reader Settings Ribbon -->
      <section class="m-card p-2.5 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <!-- Font Size Segmented Control -->
          <div class="ios-seg grid-cols-3 flex-1 max-w-[146px]" role="group" aria-label="字号切换">
            ${[
              { id: 'sm', label: 'A-' },
              { id: 'md', label: 'A' },
              { id: 'lg', label: 'A+' }
            ].map(f => `
              <button type="button" data-action="reader-font" data-size="${f.id}"
                class="ios-seg-btn !py-1 !px-2 !text-[11px]" data-active="${fontKey === f.id}">
                ${f.label}
              </button>
            `).join('')}
          </div>

          <!-- Difficulty Threshold Selector -->
          <div class="ios-seg grid-cols-3 flex-1 max-w-[168px]" role="group" aria-label="难词门槛">
            ${[
              { id: 'B1', label: 'B1+' },
              { id: 'B2', label: 'B2+' },
              { id: 'C1', label: 'C1' }
            ].map(lv => `
              <button type="button" data-action="reader-threshold" data-level="${lv.id}"
                class="ios-seg-btn !py-1 !px-1.5 !text-[11px]" data-active="${threshold === lv.id}">
                ${lv.label}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--card-border)]">
          <!-- Low-Value Sentence Collapse Toggle -->
          <button type="button" data-action="reader-toggle-low"
            class="m-tap flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors"
            style="${lowCount === 0
              ? 'background:var(--content); border-color:transparent; color:var(--muted-foreground);'
              : ui.readerHideLow
                ? 'background:color-mix(in srgb, var(--primary) 10%, var(--card)); border-color:color-mix(in srgb, var(--primary) 40%, var(--border)); color:var(--primary);'
                : 'background:var(--content); border-color:var(--border); color:var(--foreground);'}">
            ${ICONS.eyeOff}
            <span class="truncate">${lowCount > 0 ? (ui.readerHideLow ? `已隐藏 ${lowCount} 句无重点句` : `隐藏 ${lowCount} 句无重点句`) : '全篇高密 · 无水句'}</span>
          </button>

          <!-- 1-Tap AI Deep Extraction -->
          <button type="button" data-action="reanalyze-ai" data-id="${esc(passage.id)}"
            class="m-tap shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5"
            style="background:color-mix(in srgb, var(--primary) 12%, var(--card)); color:var(--primary); border:1px solid color-mix(in srgb, var(--primary) 30%, var(--border));">
            ${aiStatus?.busyMsg ? ICONS.loader : ICONS.spark}
            <span>AI 深度提取</span>
          </button>
        </div>
      </section>

      <!-- 3. Flagship Sentence Shadowing Audio Player -->
      <section class="m-card p-3.5 space-y-2.5 transition-all"
        style="${ui.shadowingActive ? 'border-color:color-mix(in srgb, var(--primary) 48%, var(--border)); box-shadow:0 4px 18px color-mix(in srgb, var(--primary) 10%, transparent);' : ''}">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full shrink-0 ${ui.shadowingActive ? 'animate-pulse' : ''}"
              style="background:${ui.shadowingActive ? 'var(--primary)' : 'var(--muted-foreground)'}; opacity:${ui.shadowingActive ? '1' : '0.45'};"></span>
            <span class="text-xs font-bold truncate">${statusLabel}</span>
            <span class="text-[11px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--content)] text-[var(--muted-foreground)] shrink-0 tabular-nums">${posText}</span>
          </div>

          <!-- Speed & Accent Controls -->
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-action="shadow-rate" aria-label="切换语速"
              class="m-tap px-2 py-1 rounded-lg bg-[var(--content)] border border-[var(--card-border)] text-[11px] font-mono font-bold tabular-nums text-[var(--foreground)]">
              ${rate.toFixed(rate === 0.75 ? 2 : 1)}x
            </button>
            <button type="button" data-action="shadow-accent" aria-label="切换口音"
              class="m-tap px-2 py-1 rounded-lg bg-[var(--content)] border border-[var(--card-border)] text-[11px] font-bold text-[var(--foreground)]">
              ${accent === 'en-GB' ? 'UK' : 'US'}
            </button>
          </div>
        </div>

        <!-- Progress Bar -->
        <div class="h-1 w-full rounded-full bg-[var(--content)] overflow-hidden">
          <div class="h-full rounded-full transition-all duration-300"
            style="width:${progressPct}%; background:var(--primary);"></div>
        </div>

        <!-- Transport Controls -->
        <div class="flex items-center justify-between gap-2 pt-0.5">
          <button type="button" data-action="shadow-loop" aria-label="单句循环"
            class="m-tap px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors"
            style="${ui.shadowingLoop
              ? 'background:color-mix(in srgb, var(--primary) 13%, var(--card)); border-color:var(--primary); color:var(--primary);'
              : 'background:var(--content); border-color:transparent; color:var(--muted-foreground);'}">
            ${ICONS.repeat}
            <span>单句循环</span>
          </button>

          <div class="flex items-center gap-2">
            <button type="button" data-action="shadow-prev" aria-label="上一句"
              class="m-tap w-9 h-9 rounded-full bg-[var(--content)] border border-[var(--card-border)] flex items-center justify-center text-[var(--foreground)]">
              ${ICONS.chevLeft}
            </button>
            <button type="button" data-action="shadow-toggle" aria-label="${ui.shadowingActive ? '暂停跟读' : '开始跟读'}"
              class="m-tap w-11 h-11 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shadow-md"
              style="box-shadow:0 4px 14px color-mix(in srgb, var(--primary) 34%, transparent);">
              ${ui.shadowingActive ? ICONS.pause : ICONS.play}
            </button>
            <button type="button" data-action="shadow-next" aria-label="下一句"
              class="m-tap w-9 h-9 rounded-full bg-[var(--content)] border border-[var(--card-border)] flex items-center justify-center text-[var(--foreground)]">
              ${ICONS.chevRight}
            </button>
          </div>

          <button type="button" data-action="shadow-stop" aria-label="重置跟读"
            class="m-tap px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[var(--content)] text-[var(--muted-foreground)] transition-opacity ${ui.shadowingActive || curPlayPos >= 0 ? 'opacity-100' : 'opacity-40'}">
            重置
          </button>
        </div>
      </section>

      <!-- 4. Mobile Reading Canvas -->
      <article class="m-card p-5 space-y-4">
        <header class="space-y-2 pb-3 border-b border-[var(--card-border)]">
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="px-2 py-0.5 rounded-full bg-[var(--content)] font-semibold text-[var(--muted-foreground)] truncate">${esc(passage.category || '英文精读')}</span>
              ${analysis.isAI
                ? `<span class="px-2 py-0.5 rounded-full font-semibold shrink-0" style="background:color-mix(in srgb, var(--chart-2) 14%, transparent); color:var(--chart-2);">✨ AI 精析</span>`
                : `<span class="px-2 py-0.5 rounded-full bg-[var(--content)] text-[var(--muted-foreground)] shrink-0">词根引擎</span>`}
            </div>
            <span class="text-[var(--muted-foreground)] shrink-0 tabular-nums">${wordCount} 词 · ${readMins} 分钟</span>
          </div>

          <h2 class="text-[19px] font-bold leading-snug tracking-tight m-0 text-[var(--foreground)]">${esc(passage.title)}</h2>

          <div class="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
            <span class="inline-flex items-center gap-1">
              <span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:color-mix(in srgb, var(--chart-1) 25%, transparent); border-bottom:2px solid var(--chart-1);"></span>
              <span>${filteredWords.length} 难词 (${threshold}+)</span>
            </span>
            <span class="inline-flex items-center gap-1">
              <span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:color-mix(in srgb, var(--chart-2) 22%, transparent); border-bottom:2px dashed var(--chart-2);"></span>
              <span>${analysis.chunks.length} 地道语块</span>
            </span>
            <span class="ml-auto opacity-80">点词查根 · 点喇叭跟读</span>
          </div>
        </header>

        <!-- Sentences -->
        <div class="space-y-2.5">
          ${buildSentenceBlocks(analysis.sentences, state, fontStyle)}
        </div>

        <!-- Quick-Inspect Extracted Chips (ensures every target word & chunk is 1-tap reachable) -->
        ${(filteredWords.length > 0 || analysis.chunks.length > 0) ? `
          <div class="pt-3.5 border-t border-[var(--card-border)] space-y-2">
            <div class="text-[11px] font-bold text-[var(--muted-foreground)]">本篇精炼词根与语块索引（点击即查）</div>
            <div class="flex flex-wrap gap-1.5">
              ${filteredWords.map(w => {
                const inDeck = Boolean(state.deckWords[w.word]);
                return `
                  <button type="button" data-action="open-word" data-word="${esc(w.word)}"
                    class="m-tap px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 border"
                    style="background:color-mix(in srgb, var(--chart-1) 10%, var(--card)); border-color:color-mix(in srgb, var(--chart-1) 30%, var(--border)); color:var(--foreground);">
                    <span class="font-mono font-semibold">${esc(w.word)}</span>
                    ${inDeck ? `<span class="text-[10px] font-bold" style="color:var(--chart-2)">✓</span>` : `<span class="text-[10px] text-[var(--muted-foreground)]">${esc(w.level || 'C1')}</span>`}
                  </button>
                `;
              }).join('')}
              ${analysis.chunks.map(c => {
                const inDeck = Boolean(state.deckChunks[c.id]);
                return `
                  <button type="button" data-action="open-chunk" data-id="${esc(c.id)}"
                    class="m-tap px-2.5 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 border"
                    style="background:color-mix(in srgb, var(--chart-2) 10%, var(--card)); border-color:color-mix(in srgb, var(--chart-2) 32%, var(--border)); color:var(--foreground);">
                    <span class="font-mono">${esc(c.phrase)}</span>
                    ${inDeck ? `<span class="text-[10px] font-bold" style="color:var(--chart-2)">✓</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
      </article>

      <!-- 5. Extracted High-Value Sentence Patterns Section -->
      ${patterns.length > 0 ? `
        <section class="space-y-2.5 pt-1">
          <div class="flex items-center justify-between px-1">
            <div class="flex items-center gap-1.5">
              <span style="color:var(--primary)">${ICONS.wand}</span>
              <h3 class="text-sm font-bold m-0">高分句型与修辞模板</h3>
            </div>
            <span class="text-[11px] font-semibold text-[var(--muted-foreground)]">${patterns.length} 个可仿写结构</span>
          </div>

          ${patterns.map((pat, idx) => `
            <div class="m-card p-4 space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style="background:color-mix(in srgb, var(--chart-6) 14%, transparent); color:var(--chart-6);">
                      ${esc(pat.tag || '高分句型')}
                    </span>
                    <span class="text-xs font-bold font-mono text-[var(--foreground)]">${esc(pat.name)}</span>
                  </div>
                </div>
                <button type="button" data-action="practice-pattern" data-pat-idx="${idx}"
                  class="m-tap shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold bg-[var(--primary)] text-[var(--primary-foreground)] inline-flex items-center gap-1 shadow-sm">
                  ${ICONS.wand}<span>去仿写</span>
                </button>
              </div>

              ${pat.template ? `
                <div class="m-soft p-3 text-xs font-mono leading-relaxed text-[var(--foreground)]">
                  ${formatTemplateHtml(pat.template)}
                </div>
              ` : ''}

              ${pat.why ? `
                <p class="text-xs text-[var(--muted-foreground)] leading-relaxed m-0">
                  <strong class="text-[var(--foreground)]">修辞亮点：</strong>${esc(pat.why)}
                </p>
              ` : ''}

              ${pat.sourceSentence ? `
                <div class="flex items-start justify-between gap-2 pt-2 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
                  <span class="italic leading-relaxed">“${esc(pat.sourceSentence)}”</span>
                  <button type="button" data-action="speak" data-text="${esc(pat.sourceSentence)}" aria-label="朗读原句"
                    class="m-tap shrink-0 w-7 h-7 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--foreground)]">
                    ${ICONS.volume}
                  </button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </section>
      ` : ''}
    </div>

    <!-- 6. Sticky Floating Bottom Thumb CTA Pill -->
    <div class="fixed bottom-[66px] left-1/2 -translate-x-1/2 w-full max-w-[430px] px-4 z-20 pointer-events-none">
      <button type="button" data-action="commit-passage" data-id="${esc(passage.id)}"
        class="pointer-events-auto m-tap w-full py-3.5 px-5 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold flex items-center justify-center gap-2"
        style="box-shadow:0 10px 26px color-mix(in srgb, var(--primary) 36%, transparent);">
        ${newWordsCount === 0 && newChunksCount === 0 ? ICONS.play : ICONS.check}
        <span>${ctaText}</span>
      </button>
    </div>
  `;
}

export function bindReaderEvents(ctx) {
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.getVoices(); } catch {}
  }

  // Smoothly scroll currently spoken sentence into view when sentence advances
  if (pendingScrollIdx !== null) {
    const el = document.getElementById(`reader-sent-${pendingScrollIdx}`);
    pendingScrollIdx = null;
    if (el) {
      requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }

  // Keep active article pill visible inside horizontal strip when switching passage
  const activeId = ctx?.ui?.activePassageId;
  if (activeId && activeId !== lastRenderedPassageId) {
    lastRenderedPassageId = activeId;
    const strip = document.getElementById('reader-article-strip');
    const activePill = strip?.querySelector('[data-active-pill="true"]');
    if (activePill) {
      activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }
}

export function handleReaderAction(act, el, ctx) {
  const { state, saveState, showToast, render } = ctx;

  switch (act) {
    case 'reader-font': {
      const nextSize = el.dataset.size;
      if (FONT_STYLES[nextSize] && state.settings.fontSize !== nextSize) {
        state.settings.fontSize = nextSize;
        saveState();
        render();
      }
      return true;
    }

    case 'reader-threshold': {
      const level = el.dataset.level;
      if ((level === 'B1' || level === 'B2' || level === 'C1') && state.settings.difficultyThreshold !== level) {
        state.settings.difficultyThreshold = level;
        saveState();
        showToast(`难词筛选门槛已切换为 ${level}+`);
        render();
      }
      return true;
    }

    case 'reader-toggle-low': {
      ui.readerHideLow = !ui.readerHideLow;
      if (ui.readerHideLow && ui.shadowingIdx >= 0) {
        const playable = getReaderModel(state).playable;
        if (!playable.some(s => s.idx === ui.shadowingIdx)) {
          stopShadowing();
        }
      }
      render();
      return true;
    }

    case 'shadow-toggle': {
      if (ui.shadowingActive) {
        pauseShadowing();
        render();
      } else {
        const { playable } = getReaderModel(state);
        if (!playable.length) return true;
        const resumeIdx = playable.some(s => s.idx === ui.shadowingIdx) ? ui.shadowingIdx : playable[0].idx;
        speakSentenceAt(ctx, resumeIdx, true);
      }
      return true;
    }

    case 'shadow-prev': {
      const { playable } = getReaderModel(state);
      if (!playable.length) return true;
      const curPos = playable.findIndex(s => s.idx === ui.shadowingIdx);
      const prevPos = curPos <= 0 ? 0 : curPos - 1;
      speakSentenceAt(ctx, playable[prevPos].idx, true);
      return true;
    }

    case 'shadow-next': {
      const { playable } = getReaderModel(state);
      if (!playable.length) return true;
      const curPos = playable.findIndex(s => s.idx === ui.shadowingIdx);
      const nextPos = curPos < 0 ? 0 : Math.min(playable.length - 1, curPos + 1);
      speakSentenceAt(ctx, playable[nextPos].idx, true);
      return true;
    }

    case 'shadow-jump': {
      const targetIdx = Number(el.dataset.idx);
      if (Number.isNaN(targetIdx)) return true;
      if (ui.shadowingActive && ui.shadowingIdx === targetIdx) {
        pauseShadowing();
        render();
      } else {
        speakSentenceAt(ctx, targetIdx, true);
      }
      return true;
    }

    case 'shadow-loop': {
      ui.shadowingLoop = !ui.shadowingLoop;
      showToast(ui.shadowingLoop ? '已开启单句循环跟读' : '已切换为全文顺序连播');
      render();
      return true;
    }

    case 'shadow-rate': {
      const cur = getVoiceRate(state);
      const next = RATE_STEPS[(RATE_STEPS.indexOf(cur) + 1) % RATE_STEPS.length];
      state.settings.voiceRate = next;
      saveState();
      showToast(`跟读语速：${next.toFixed(next === 0.75 ? 2 : 1)}x`);
      if (ui.shadowingActive && ui.shadowingIdx >= 0) {
        speakSentenceAt(ctx, ui.shadowingIdx, false);
      } else {
        render();
      }
      return true;
    }

    case 'shadow-accent': {
      const next = getVoiceAccent(state) === 'en-GB' ? 'en-US' : 'en-GB';
      state.settings.voiceAccent = next;
      saveState();
      showToast(next === 'en-GB' ? '发音切换为英式英语 (UK)' : '发音切换为美式英语 (US)');
      if (ui.shadowingActive && ui.shadowingIdx >= 0) {
        speakSentenceAt(ctx, ui.shadowingIdx, false);
      } else {
        render();
      }
      return true;
    }

    case 'shadow-stop': {
      stopShadowing();
      render();
      return true;
    }

    case 'practice-pattern': {
      const idx = Number(el.dataset.patIdx);
      const model = getReaderModel(state);
      const pat = model.patterns[idx];
      if (!pat) return true;

      stopShadowing();
      const now = Date.now();
      if (!state.deckPatterns.some(p => p.id === pat.id || p.name === pat.name)) {
        state.deckPatterns.unshift({
          ...pat,
          reps: 0,
          stability: 1.0,
          difficulty: 5.0,
          ease: 2.5,
          lastReviewed: now,
          nextReview: now
        });
        saveState();
      }

      ui.outputTargets = model.filteredWords.slice(0, 3).map(w => w.word);
      ui.outputChunkTargets = model.analysis.chunks.slice(0, 2).map(c => c.phrase);
      ui.outputReview = null;
      ui.tab = 'curve';
      ui.curveSub = 'output';
      showToast(`已载入句型「${pat.tag || pat.name}」· 开始微写作仿写`);
      render();
      return true;
    }

    default:
      return false;
  }
}

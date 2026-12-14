// Full-Screen 3D Flip + Colorful Swipe Flashcard Study Deck & Gamification (WT-4)
import { ICONS } from '../core/icons.js';
import { esc, recordTodayReview, getCachedImage, normalizeWord } from '../core/store.js';
import {
  nowMs,
  isDue,
  computeRetention,
  getStage,
  previewSchedule,
  applyReview,
  computeXpAndLevel,
  evaluateBadges,
  computeStreakWithFreeze,
  applyStreakFreezeIfNeeded
} from '../core/srs-fsrs.js';
import { renderMorphemes } from './ui-kit.js';

const STUDY_MODES = {
  mixed: '混合',
  etymology: '词根',
  cloze: '完形',
  chunk: 'Chunk',
  dictation: '听写',
  pattern: '句型'
};

const SWIPE_THRESHOLD = 75;
const XP_BY_RATING = { 1: 5, 2: 12, 3: 18, 4: 24 };

// Module-scoped session helpers (cleaned up cleanly across re-renders)
let activeCtx = null;
let sessionXp = 0;
let sessionRereviews = 0;
let sessionNewBadges = [];
let sessionFreezeApplied = false;
let lastAutoSpokenKey = '';
let justFlippedKey = '';
let userChoseBackTab = false;
let swipeCleanup = null;
let keydownBound = false;

/**
 * Zero-specificity (:where) fallback styles for 3D flip cards, tactile 3D buttons,
 * and combo flame animations. Any rules defined in design-system.css override seamlessly.
 */
function ensureCard3dFallbackStyles() {
  if (typeof document === 'undefined' || document.getElementById('wt4-3d-cards-style')) return;
  const style = document.createElement('style');
  style.id = 'wt4-3d-cards-style';
  style.textContent = `
    :where(.flip-scene) {
      perspective: 1200px;
      width: 100%;
    }
    :where(.flip-card) {
      display: grid;
      position: relative;
      width: 100%;
      transform-style: preserve-3d;
      -webkit-transform-style: preserve-3d;
      transition: transform 0.52s cubic-bezier(0.22, 1, 0.36, 1);
    }
    :where(.flip-card.is-flipped) {
      transform: rotateY(180deg);
    }
    :where(.flip-card.is-flipped.anim-flip-3d) {
      animation: wt4CardFlip3D 0.48s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    @keyframes wt4CardFlip3D {
      0% { transform: rotateY(0deg) scale(0.97); }
      48% { transform: rotateY(90deg) scale(1.03); }
      100% { transform: rotateY(180deg) scale(1); }
    }
    :where(.flip-face) {
      grid-area: 1 / 1;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
      border-radius: 24px;
      width: 100%;
    }
    :where(.flip-front) {
      transform: rotateY(0deg);
    }
    :where(.flip-back) {
      transform: rotateY(180deg);
    }
    :where(.btn-3d-coral) {
      background: color-mix(in srgb, var(--chart-4) 12%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-4) 45%, var(--border));
      border-bottom: 4px solid var(--chart-4);
      color: var(--chart-4);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease, box-shadow 0.14s ease;
    }
    :where(.btn-3d-coral:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-amber) {
      background: color-mix(in srgb, var(--chart-3) 12%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-3) 45%, var(--border));
      border-bottom: 4px solid var(--chart-3);
      color: var(--chart-3);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease, box-shadow 0.14s ease;
    }
    :where(.btn-3d-amber:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-cobalt) {
      background: color-mix(in srgb, var(--chart-1) 12%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-1) 45%, var(--border));
      border-bottom: 4px solid var(--chart-1);
      color: var(--chart-1);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease, box-shadow 0.14s ease;
    }
    :where(.btn-3d-cobalt:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-emerald) {
      background: color-mix(in srgb, var(--chart-2) 13%, var(--card));
      border: 1.5px solid color-mix(in srgb, var(--chart-2) 48%, var(--border));
      border-bottom: 4px solid var(--chart-2);
      color: var(--chart-2);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease, box-shadow 0.14s ease;
    }
    :where(.btn-3d-emerald:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.btn-3d-primary) {
      background: var(--primary);
      color: var(--primary-foreground);
      border: 1px solid color-mix(in srgb, var(--primary) 80%, #000);
      border-bottom: 4px solid color-mix(in srgb, var(--primary) 72%, #000);
      border-radius: 18px;
      transition: transform 0.14s ease, border-bottom-width 0.14s ease;
    }
    :where(.btn-3d-primary:active) {
      transform: translateY(2px);
      border-bottom-width: 2px;
    }
    :where(.combo-flame-pill) {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 11px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 800;
      color: #ffffff;
      background: linear-gradient(135deg, #f97316 0%, #ef4444 100%);
      box-shadow: 0 4px 14px rgba(249, 115, 22, 0.36);
      animation: wt4ComboPop 0.34s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes wt4ComboPop {
      0% { transform: scale(0.75) translateY(4px); opacity: 0.4; }
      60% { transform: scale(1.1) translateY(-1px); opacity: 1; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
  `;
  document.head.appendChild(style);
}

function getCardAudioText(cur) {
  if (!cur || !cur.item) return '';
  if (cur.kind === 'word') return cur.item.word || '';
  if (cur.kind === 'chunk') return cur.item.example || cur.item.phrase || '';
  return cur.item.sourceSentence || cur.item.template || '';
}

function getMnemonicImageForWord(ctx, wordItem) {
  if (!wordItem) return { img: null, isRoot: false };
  const wImg = getCachedImage('word', wordItem.word);
  if (wImg) return { img: wImg, isRoot: false };
  const root = ctx.state.rootsDb[wordItem.rootId];
  if (root) {
    const rImg = getCachedImage('root', root.id);
    if (rImg) return { img: rImg, isRoot: true };
  }
  return { img: null, isRoot: false };
}

function flipCurrentCard(ctx) {
  const { ui } = ctx;
  const cur = ui.fcQueue[ui.fcIndex];
  if (!cur || ui.fcFlipped) return;

  ctx.playSound?.('flip');
  ui.fcFlipped = true;
  justFlippedKey = `${cur._uid || cur.id}:${ui.fcIndex}`;
  userChoseBackTab = false;

  // Automatically default card back tab to 'visual' when a re-review card has an AI mnemonic image
  if (cur.kind === 'word' && cur.isRereview) {
    const { img } = getMnemonicImageForWord(ctx, cur.item);
    ui.fcBackTab = img ? 'visual' : 'core';
  } else {
    ui.fcBackTab = 'core';
  }

  ctx.render();
}

function rateCurrentCard(ctx, rating) {
  const { ui, state } = ctx;
  const cur = ui.fcQueue[ui.fcIndex];
  if (!cur) return;

  const r = Math.max(1, Math.min(4, Number(rating) || 3));
  const sc = applyReview(cur.item, r);
  const xpGain = XP_BY_RATING[r] || 15;
  recordTodayReview(xpGain);
  sessionXp += xpGain;

  ui.fcDone = (ui.fcDone || 0) + 1;
  if (r >= 3) {
    ui.fcGood = (ui.fcGood || 0) + 1;
    ui.fcCombo = (ui.fcCombo || 0) + 1;
    ui.fcMaxCombo = Math.max(ui.fcMaxCombo || 0, ui.fcCombo);
  } else if (r === 1) {
    ui.fcCombo = 0;
  }

  if (r === 1) {
    // Mochi-style intra-session re-review loop + automatic pain-point AI image generation
    if (cur.kind === 'word') {
      ctx.maybeAutoTriggerImage(cur.item, 'forget');
    }
    const insertAt = Math.min(ui.fcQueue.length, ui.fcIndex + 3);
    const reEntry = {
      ...cur,
      isRereview: true,
      rereviewCount: (cur.rereviewCount || 0) + 1,
      _uid: `${cur.id}_rr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    };
    ui.fcQueue.splice(insertAt, 0, reEntry);
    sessionRereviews += 1;

    const pol = state.settings.imagePolicy || 'pain_point';
    if (cur.kind === 'word' && ctx.aiStatus.online && (pol === 'pain_point' || pol === 'root_anchor')) {
      ctx.showToast(`已安排 2 张后痛点重练 · 后台生成「${cur.item.word}」助记图`);
    } else {
      ctx.showToast('已加入 2 张后痛点重练循环 ↺');
    }
  } else {
    const labels = { 2: '模糊', 3: '记得', 4: '秒懂' };
    const comboSuffix = (r >= 3 && ui.fcCombo >= 2) ? ` · 🔥 x${ui.fcCombo}` : '';
    ctx.showToast(`${labels[r]} · 下次复习 ${sc.label} (+${xpGain} XP)${comboSuffix}`);
  }

  ui.fcIndex += 1;
  ui.fcFlipped = false;
  justFlippedKey = '';
  ui.fcBackTab = 'core';
  ui.fcTyped = '';
  ui.fcCheck = null;
  userChoseBackTab = false;

  const isSessionComplete = ui.fcIndex >= ui.fcQueue.length;
  if (isSessionComplete) {
    const freezeRes = applyStreakFreezeIfNeeded(state);
    sessionFreezeApplied = Boolean(freezeRes.applied);
    const badgeEval = evaluateBadges(state);
    sessionNewBadges = badgeEval.newlyUnlocked;
    ctx.playSound?.('victory');
    ctx.launchConfetti?.({ particleCount: 75, spread: 72 });
  } else if (r === 1) {
    ctx.playSound?.('wrong');
  } else if (r === 2) {
    ctx.playSound?.('tap');
  } else if (ui.fcCombo >= 2) {
    ctx.playSound?.('combo', ui.fcCombo);
  } else {
    ctx.playSound?.('correct');
  }

  ctx.saveState();
  ctx.render();
}

function checkSpelling(ctx) {
  const { ui } = ctx;
  const cur = ui.fcQueue[ui.fcIndex];
  if (!cur || cur.kind !== 'word') return;
  const typed = normalizeWord(ui.fcTyped || '');
  const target = normalizeWord(cur.item.word || '');
  if (!typed) {
    ui.fcCheck = { ok: false, msg: '请先输入单词拼写再校验' };
    ctx.playSound?.('tap');
    ctx.render();
    return;
  }
  if (typed === target) {
    ui.fcCheck = { ok: true, msg: `✓ 拼写精准！${cur.item.word}` };
    ctx.playSound?.('correct');
    ctx.speakText(cur.item.word);
    // Auto-reveal card with 3D flip after perfect spelling so learner can rate immediately
    if (!ui.fcFlipped) {
      ui.fcFlipped = true;
      justFlippedKey = `${cur._uid || cur.id}:${ui.fcIndex}`;
      userChoseBackTab = false;
      const { img } = getMnemonicImageForWord(ctx, cur.item);
      ui.fcBackTab = (cur.isRereview && img) ? 'visual' : 'core';
    }
  } else {
    ctx.playSound?.('wrong');
    let prefixMatch = 0;
    while (prefixMatch < typed.length && prefixMatch < target.length && typed[prefixMatch] === target[prefixMatch]) {
      prefixMatch++;
    }
    const hint = `${target.slice(0, Math.max(2, prefixMatch + 1))}${'·'.repeat(Math.max(1, target.length - Math.max(2, prefixMatch + 1)))}`;
    ui.fcCheck = { ok: false, msg: `✗ 还差一点，首字母线索：${hint}（共 ${target.length} 字母）` };
  }
  ctx.render();
}

function cleanupSwipeListeners() {
  if (typeof swipeCleanup === 'function') {
    swipeCleanup();
    swipeCleanup = null;
  }
}

function ensureKeyboardShortcuts() {
  if (keydownBound || typeof window === 'undefined') return;
  keydownBound = true;

  window.addEventListener('keydown', (e) => {
    const ctx = activeCtx;
    if (!ctx || !ctx.ui.studyOpen || ctx.ui.quizOpen || ctx.ui.morphemeOpen || ctx.ui.sheet) return;

    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (isTyping) {
      if (e.key === 'Enter' && e.target.id === 'm-spell') {
        e.preventDefault();
        checkSpelling(ctx);
      }
      return;
    }

    const cur = ctx.ui.fcQueue[ctx.ui.fcIndex];
    if (e.key === 'Escape') {
      e.preventDefault();
      ctx.stopSpeaking();
      cleanupSwipeListeners();
      ctx.ui.studyOpen = false;
      ctx.render();
      return;
    }

    if (!cur) return;

    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!ctx.ui.fcFlipped) flipCurrentCard(ctx);
      return;
    }

    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      const audioTxt = getCardAudioText(cur);
      if (audioTxt) ctx.speakText(audioTxt);
      return;
    }

    if (ctx.ui.fcFlipped && ['1', '2', '3', '4'].includes(e.key)) {
      e.preventDefault();
      rateCurrentCard(ctx, Number(e.key));
    }
  });
}

export function startStudy(ctx, mode = 'mixed', filter = 'due', focusWord = null) {
  activeCtx = ctx;
  ensureCard3dFallbackStyles();
  const { state, ui } = ctx;
  ui.fcMode = mode;
  ui.fcFilter = filter;

  let pool = [];
  if (focusWord && (state.deckWords[focusWord] || state.wordsDb[focusWord])) {
    const item = state.deckWords[focusWord] || {
      ...state.wordsDb[focusWord],
      reps: 0,
      stability: 0.6,
      difficulty: 5.2,
      ease: 2.5,
      lastReviewed: nowMs(),
      nextReview: nowMs(),
      lapses: 0
    };
    pool = [{ kind: 'word', id: focusWord, item }];
  } else {
    const ws = Object.values(state.deckWords || {}).map(w => ({ kind: 'word', id: w.word, item: w }));
    const cs = Object.values(state.deckChunks || {}).map(c => ({ kind: 'chunk', id: c.id, item: c }));
    const ps = (state.deckPatterns || []).map(p => ({ kind: 'pattern', id: p.id, item: p }));

    if (mode === 'chunk') pool = cs;
    else if (mode === 'pattern') pool = ps;
    else if (['etymology', 'cloze', 'dictation'].includes(mode)) pool = ws;
    else pool = [...ws, ...cs, ...ps];

    if (filter === 'due') {
      const due = pool
        .filter(x => isDue(x.item))
        .sort((a, b) => computeRetention(a.item) - computeRetention(b.item));
      pool = due.length ? due : pool.sort((a, b) => computeRetention(a.item) - computeRetention(b.item)).slice(0, 8);
    } else if (filter === 'weak') {
      const weak = pool
        .filter(x => computeRetention(x.item) < 0.85 || (x.item.reps || 0) <= 1 || (x.item.lapses || 0) > 0)
        .sort((a, b) => computeRetention(a.item) - computeRetention(b.item));
      pool = weak.length ? weak : pool.slice(0, 6);
    } else {
      pool = pool.sort((a, b) => computeRetention(a.item) - computeRetention(b.item));
    }
  }

  const wordModes = ['etymology', 'cloze', 'dictation'];
  ui.fcQueue = pool.map((e, i) => ({
    ...e,
    _uid: `${e.kind}_${e.id}_${i}_${Date.now()}`,
    isRereview: false,
    rereviewCount: 0,
    cardType: mode === 'mixed'
      ? (e.kind === 'chunk' ? 'chunk' : (e.kind === 'pattern' ? 'pattern' : wordModes[i % wordModes.length]))
      : mode
  }));

  ui.fcIndex = 0;
  ui.fcFlipped = false;
  ui.fcBackTab = 'core';
  ui.fcTyped = '';
  ui.fcCheck = null;
  ui.fcDone = 0;
  ui.fcGood = 0;
  ui.fcCombo = 0;
  ui.fcMaxCombo = 0;
  ui.studyOpen = true;
  ui.sheet = null;
  sessionXp = 0;
  sessionRereviews = 0;
  sessionNewBadges = [];
  sessionFreezeApplied = false;
  lastAutoSpokenKey = '';
  justFlippedKey = '';
  userChoseBackTab = false;

  ensureKeyboardShortcuts();
  ctx.render();
}

export function bindStudyEvents(ctx) {
  activeCtx = ctx;
  ensureCard3dFallbackStyles();
  ensureKeyboardShortcuts();
  cleanupSwipeListeners();

  const { ui, state } = ctx;
  const cur = ui.fcQueue[ui.fcIndex];

  // Clear one-shot flip animation key after first paint so tab switches stay steady
  if (justFlippedKey) {
    justFlippedKey = '';
  }

  // Mode selector binding
  document.getElementById('m-study-mode')?.addEventListener('change', (e) => {
    ctx.playSound?.('tap');
    startStudy(ctx, e.target.value, ui.fcFilter || 'due');
  });

  // Spelling input binding
  const spellEl = document.getElementById('m-spell');
  if (spellEl) {
    spellEl.addEventListener('input', (e) => {
      ui.fcTyped = e.target.value;
    });
  }

  // Auto-play audio on card arrival when enabled (or in dictation mode)
  if (cur) {
    const speakKey = `${cur._uid || cur.id}:${ui.fcIndex}`;
    const shouldAutoSpeak = Boolean(state.settings.autoPlayAudio) || cur.cardType === 'dictation';
    if (shouldAutoSpeak && lastAutoSpokenKey !== speakKey) {
      lastAutoSpokenKey = speakKey;
      const audioText = getCardAudioText(cur);
      if (audioText) {
        setTimeout(() => {
          if (ctx.ui.studyOpen && ctx.ui.fcQueue[ctx.ui.fcIndex] === cur) {
            ctx.speakText(audioText);
          }
        }, 180);
      }
    }
  }

  // Real Mobile Touch-Swipe + Mouse Pointer Drag Gesture on #swipe-study-card when flipped
  const card = document.getElementById('swipe-study-card');
  if (!card || !cur || !ui.fcFlipped) return;

  const rightBadge = document.getElementById('swipe-badge-right');
  const leftBadge = document.getElementById('swipe-badge-left');
  const rightTint = document.getElementById('swipe-tint-right');
  const leftTint = document.getElementById('swipe-tint-left');
  const backFace = card.querySelector('.flip-back');

  let dragging = false;
  let activeSource = null; // 'touch' | 'mouse'
  let lockedHorizontal = false;
  let lockedVertical = false;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let committing = false;

  const isInteractiveTarget = (target) => {
    return Boolean(target && target.closest && target.closest('button, input, select, textarea, a, label'));
  };

  const updateVisuals = (deltaX) => {
    const rot = (deltaX * 0.05).toFixed(2);
    const dropY = Math.min(18, Math.abs(deltaX) * 0.08).toFixed(1);
    card.style.transform = `translate3d(${deltaX.toFixed(1)}px, ${dropY}px, 0) rotate(${rot}deg)`;

    const rightProgress = Math.max(0, Math.min(1, (deltaX - 12) / (SWIPE_THRESHOLD - 12)));
    const leftProgress = Math.max(0, Math.min(1, (-deltaX - 12) / (SWIPE_THRESHOLD - 12)));

    if (rightBadge) {
      rightBadge.style.opacity = rightProgress.toFixed(2);
      rightBadge.style.transform = `scale(${(0.86 + rightProgress * 0.16).toFixed(2)}) rotate(-8deg)`;
    }
    if (leftBadge) {
      leftBadge.style.opacity = leftProgress.toFixed(2);
      leftBadge.style.transform = `scale(${(0.86 + leftProgress * 0.16).toFixed(2)}) rotate(8deg)`;
    }
    if (rightTint) {
      rightTint.style.opacity = (rightProgress * 0.92).toFixed(2);
    }
    if (leftTint) {
      leftTint.style.opacity = (leftProgress * 0.92).toFixed(2);
    }

    if (backFace) {
      if (deltaX > SWIPE_THRESHOLD) {
        backFace.style.borderColor = 'var(--chart-2)';
        backFace.style.boxShadow = '0 16px 36px color-mix(in srgb, var(--chart-2) 28%, transparent)';
      } else if (deltaX < -SWIPE_THRESHOLD) {
        backFace.style.borderColor = 'var(--chart-4)';
        backFace.style.boxShadow = '0 16px 36px color-mix(in srgb, var(--chart-4) 28%, transparent)';
      } else {
        backFace.style.borderColor = '';
        backFace.style.boxShadow = '';
      }
    }
  };

  const resetVisuals = () => {
    card.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
    card.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
    if (backFace) {
      backFace.style.borderColor = '';
      backFace.style.boxShadow = '';
    }
    if (rightBadge) rightBadge.style.opacity = '0';
    if (leftBadge) leftBadge.style.opacity = '0';
    if (rightTint) rightTint.style.opacity = '0';
    if (leftTint) leftTint.style.opacity = '0';
  };

  const beginDrag = (x, y, source, target) => {
    if (committing || isInteractiveTarget(target)) return false;
    dragging = true;
    activeSource = source;
    lockedHorizontal = false;
    lockedVertical = false;
    startX = x;
    startY = y;
    dx = 0;
    card.style.transition = 'none';
    return true;
  };

  const moveDrag = (x, y, e) => {
    if (!dragging || committing) return;
    const curDx = x - startX;
    const curDy = y - startY;

    if (!lockedHorizontal && !lockedVertical) {
      if (Math.abs(curDx) < 10 && Math.abs(curDy) < 10) return;
      if (Math.abs(curDx) > Math.abs(curDy) * 1.12) {
        lockedHorizontal = true;
      } else {
        lockedVertical = true;
        dragging = false;
        return;
      }
    }

    if (lockedHorizontal) {
      if (e && e.cancelable) e.preventDefault();
      dx = curDx;
      updateVisuals(dx);
    }
  };

  const endDrag = () => {
    if (!dragging || committing) return;
    dragging = false;
    activeSource = null;

    if (!lockedHorizontal) {
      resetVisuals();
      return;
    }

    if (dx > SWIPE_THRESHOLD) {
      committing = true;
      card.style.transition = 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease';
      card.style.transform = 'translate3d(420px, 24px, 0) rotate(18deg)';
      card.style.opacity = '0';
      setTimeout(() => rateCurrentCard(ctx, 3), 160);
    } else if (dx < -SWIPE_THRESHOLD) {
      committing = true;
      card.style.transition = 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease';
      card.style.transform = 'translate3d(-420px, 24px, 0) rotate(-18deg)';
      card.style.opacity = '0';
      setTimeout(() => rateCurrentCard(ctx, 1), 160);
    } else {
      resetVisuals();
    }
  };

  const onTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    beginDrag(t.clientX, t.clientY, 'touch', e.target);
  };
  const onTouchMove = (e) => {
    if (activeSource !== 'touch' || e.touches.length !== 1) return;
    const t = e.touches[0];
    moveDrag(t.clientX, t.clientY, e);
  };
  const onTouchEnd = () => {
    if (activeSource !== 'touch') return;
    endDrag();
  };

  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    if (beginDrag(e.clientX, e.clientY, 'mouse', e.target)) {
      card.style.cursor = 'grabbing';
    }
  };
  const onMouseMove = (e) => {
    if (activeSource !== 'mouse') return;
    moveDrag(e.clientX, e.clientY, e);
  };
  const onMouseUp = () => {
    if (activeSource !== 'mouse') return;
    card.style.cursor = 'grab';
    endDrag();
  };

  card.addEventListener('touchstart', onTouchStart, { passive: true });
  card.addEventListener('touchmove', onTouchMove, { passive: false });
  card.addEventListener('touchend', onTouchEnd, { passive: true });
  card.addEventListener('touchcancel', onTouchEnd, { passive: true });
  card.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  swipeCleanup = () => {
    card.removeEventListener('touchstart', onTouchStart);
    card.removeEventListener('touchmove', onTouchMove);
    card.removeEventListener('touchend', onTouchEnd);
    card.removeEventListener('touchcancel', onTouchEnd);
    card.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
  };
}

export function handleStudyAction(act, el, ctx) {
  const { ui, state } = ctx;
  switch (act) {
    case 'close-study':
      ctx.stopSpeaking();
      cleanupSwipeListeners();
      ui.studyOpen = false;
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    case 'toggle-study-audio': {
      state.settings.autoPlayAudio = !state.settings.autoPlayAudio;
      ctx.saveState();
      ctx.playSound?.('tap');
      ctx.showToast(state.settings.autoPlayAudio ? '已开启自动朗读发音' : '已关闭自动朗读');
      const cur = ui.fcQueue[ui.fcIndex];
      if (state.settings.autoPlayAudio && cur) {
        const audioTxt = getCardAudioText(cur);
        if (audioTxt) ctx.speakText(audioTxt);
      }
      ctx.render();
      return true;
    }
    case 'flip-study':
      flipCurrentCard(ctx);
      return true;
    case 'set-back-tab':
      userChoseBackTab = true;
      ui.fcBackTab = el.dataset.tab || 'core';
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    case 'check-spell':
      checkSpelling(ctx);
      return true;
    case 'rate-study':
      rateCurrentCard(ctx, Number(el.dataset.rating || 3));
      return true;
    case 'restart-study':
      ctx.playSound?.('tap');
      startStudy(ctx, ui.fcMode || 'mixed', 'all');
      return true;
    case 'start-ai-quiz':
      ctx.stopSpeaking();
      cleanupSwipeListeners();
      ui.studyOpen = false;
      ctx.playSound?.('tap');
      ctx.launchAiQuiz(el.dataset.focus || 'mixed');
      return true;
    default:
      return false;
  }
}

function renderCompletionScreen(ctx) {
  const { ui, state } = ctx;
  const done = ui.fcDone || 0;
  const acc = done > 0 ? Math.round(((ui.fcGood || 0) / done) * 100) : 100;
  const xpInfo = computeXpAndLevel(state);
  const streakInfo = computeStreakWithFreeze(state);
  const badgeSummary = evaluateBadges(state);
  const newBadgeIds = new Set(sessionNewBadges.map(b => b.id));
  const maxCombo = ui.fcMaxCombo || 0;

  return `
    <div class="mobile-shell min-h-screen px-5 py-5 flex flex-col justify-between">
      <div class="flex items-center justify-between">
        <button type="button" data-action="close-study" class="m-tap w-10 h-10 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center" aria-label="关闭">${ICONS.close}</button>
        <span class="px-3 py-1 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-bold" style="color:var(--primary)">
          Lv.${xpInfo.level} · ${esc(xpInfo.title)}
        </span>
      </div>

      <div class="my-auto py-4 space-y-4 anim-card overflow-y-auto">
        <div class="text-center space-y-2">
          <div class="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center shadow-md anim-celebrate"
            style="background:linear-gradient(135deg, color-mix(in srgb, var(--chart-2) 22%, var(--card)), color-mix(in srgb, var(--primary) 16%, var(--card))); color:var(--chart-2); border:1.5px solid color-mix(in srgb, var(--chart-2) 45%, var(--border));">
            ${ICONS.trophy}
          </div>
          <h2 class="text-2xl font-bold tracking-tight m-0">本轮记忆巩固完成！</h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">
            FSRS 间隔记忆引擎已根据你的提取表现重新规划复习曲线
          </p>
          ${maxCombo >= 2 ? `
            <div class="pt-0.5 flex justify-center">
              <span class="combo-flame-pill">🔥 最高连击 x${maxCombo} Combo!</span>
            </div>
          ` : ''}
        </div>

        <!-- Core Stats & XP Bar -->
        <div class="m-card p-4 space-y-3.5">
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="m-soft p-3">
              <div class="text-lg font-bold tabular-nums" style="color:var(--primary)">+${sessionXp}</div>
              <div class="text-xs text-[var(--muted-foreground)] mt-0.5">获得 XP</div>
            </div>
            <div class="m-soft p-3">
              <div class="text-lg font-bold tabular-nums" style="color:var(--chart-2)">${acc}%</div>
              <div class="text-xs text-[var(--muted-foreground)] mt-0.5">回忆正确率</div>
            </div>
            <div class="m-soft p-3">
              <div class="text-lg font-bold tabular-nums">${done}</div>
              <div class="text-xs text-[var(--muted-foreground)] mt-0.5">完成卡片</div>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold">Lv.${xpInfo.level} ${esc(xpInfo.title)}</span>
              <span class="font-mono text-[var(--muted-foreground)]">${xpInfo.inLevelXp}/${xpInfo.nextLevelXp} XP</span>
            </div>
            <div class="h-2.5 rounded-full bg-[var(--content)] overflow-hidden">
              <div class="h-full rounded-full transition-all" style="width:${Math.max(6, xpInfo.pct)}%; background:linear-gradient(90deg, var(--primary), var(--chart-2));"></div>
            </div>
            ${sessionRereviews > 0 ? `
              <div class="text-xs text-[var(--muted-foreground)] pt-0.5">
                已攻克 <strong class="text-[var(--foreground)]">${sessionRereviews}</strong> 次痛点重练循环，记忆锚点已加固！
              </div>
            ` : ''}
          </div>
        </div>

        <!-- Streak Freeze Shield Card -->
        <div class="m-card p-3.5 flex items-center justify-between gap-3"
          style="background:linear-gradient(135deg, color-mix(in srgb, var(--chart-5) 11%, var(--card)), var(--card)); border-color:color-mix(in srgb, var(--chart-5) 36%, var(--border));">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style="background:color-mix(in srgb, var(--chart-5) 16%, var(--card)); color:var(--chart-5);">
              ${ICONS.shield}
            </div>
            <div class="min-w-0 space-y-0.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-bold text-[var(--foreground)]">连胜保护盾</span>
                <span class="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums"
                  style="background:color-mix(in srgb, var(--chart-3) 16%, var(--card)); color:var(--chart-3);">
                  🔥 连续 ${streakInfo.streak} 天
                </span>
              </div>
              <div class="text-xs text-[var(--muted-foreground)]">
                ${sessionFreezeApplied
                  ? '昨日断签已由保护盾自动桥接，连胜纪录完好无损！'
                  : streakInfo.freezeUsed > 0
                    ? `已护航 ${streakInfo.freezeUsed} 次单日断签间隙，连胜稳步延续`
                    : '单日意外断签自动启用护盾，保护你的学习连胜'}
              </div>
            </div>
          </div>
          <div class="shrink-0 text-center px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
            <div class="text-sm font-extrabold tabular-nums" style="color:var(--chart-5)">×${xpInfo.streakFreezes}</div>
            <div class="text-xs text-[var(--muted-foreground)]">可用</div>
          </div>
        </div>

        <!-- Achievement Badges Showcase -->
        <div class="m-card p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)]">
              <span style="color:var(--chart-3)">${ICONS.award}</span>
              <span>成就徽章墙</span>
              ${sessionNewBadges.length > 0 ? `
                <span class="px-2 py-0.5 rounded-full text-xs font-bold text-white" style="background:var(--chart-2)">
                  NEW +${sessionNewBadges.length}
                </span>
              ` : ''}
            </div>
            <span class="text-xs font-mono font-semibold text-[var(--muted-foreground)]">
              ${badgeSummary.unlockedCount}/${badgeSummary.totalCount}
            </span>
          </div>

          <div class="grid grid-cols-3 gap-2">
            ${badgeSummary.badges.map(b => {
              const isNew = newBadgeIds.has(b.id);
              return `
                <div class="rounded-2xl p-2.5 text-center border space-y-1 transition"
                  style="${b.unlocked
                    ? `background:color-mix(in srgb, ${b.color} 11%, var(--card)); border-color:color-mix(in srgb, ${b.color} ${isNew ? '75%' : '35%'}, var(--border));`
                    : 'background:var(--content); border-color:transparent; opacity:0.55;'}">
                  <div class="text-xl leading-none">${b.emoji}</div>
                  <div class="text-xs font-bold truncate" style="${b.unlocked ? `color:${b.color}` : 'color:var(--muted-foreground)'}">
                    ${esc(b.title)}
                  </div>
                  <div class="text-xs text-[var(--muted-foreground)] truncate">${isNew ? '✦ 新解锁' : (b.unlocked ? '已点亮' : '待解锁')}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="space-y-2.5 pb-2 pt-2">
        <button type="button" data-action="start-ai-quiz" data-focus="mixed"
          class="btn-3d-primary m-tap w-full py-3.5 text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm">
          ${ICONS.quiz}<span>趁热打铁 · 进入 AI 专项测验</span>
        </button>
        <div class="grid grid-cols-3 gap-2">
          <button type="button" data-action="start-morpheme-game"
            class="btn-3d-emerald m-tap py-3 text-xs font-bold inline-flex items-center justify-center gap-1">
            <span>🧩 词根积木</span>
          </button>
          <button type="button" data-action="restart-study"
            class="m-tap py-3 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center justify-center gap-1">
            ${ICONS.refresh}<span>再练一轮</span>
          </button>
          <button type="button" data-action="close-study"
            class="m-tap py-3 rounded-2xl bg-[var(--content)] text-xs font-semibold">
            返回主页
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderCardHeaderMeta(cur, cardType, stage, retentionPct, ui, total) {
  return `
    <div class="flex items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
      <div class="flex items-center gap-1.5 flex-wrap">
        <span class="px-2.5 py-0.5 rounded-full font-semibold"
          style="${cur.isRereview
            ? 'background:color-mix(in srgb, var(--chart-4) 14%, transparent); color:var(--chart-4);'
            : 'background:var(--content); color:var(--foreground);'}">
          ${cur.isRereview ? '🔁 痛点重练' : (STUDY_MODES[cardType] || '记忆卡')}
        </span>
        <span class="px-2.5 py-0.5 rounded-full bg-[var(--content)] font-mono font-semibold" style="color:${stage.color}"
          title="${esc(stage.botanical)}阶段">
          ${stage.emoji} ${stage.label} · ${retentionPct}%
        </span>
      </div>
      <span class="font-mono font-bold shrink-0">${ui.fcIndex + 1}/${total}</span>
    </div>
  `;
}

export function renderStudyScreen(ctx) {
  ensureCard3dFallbackStyles();
  const { ui, state, aiStatus } = ctx;
  const cur = ui.fcQueue[ui.fcIndex];
  const total = ui.fcQueue.length;

  if (!cur) return renderCompletionScreen(ctx);

  const item = cur.item;
  const cardType = cur.cardType || ui.fcMode || 'etymology';
  const pct = total ? Math.round((ui.fcIndex / total) * 100) : 100;
  const retentionPct = Math.round(computeRetention(item) * 100);
  const stage = getStage(item);
  const autoAudio = Boolean(state.settings.autoPlayAudio);
  const cardKey = `${cur._uid || cur.id}:${ui.fcIndex}`;
  const playFlipAnim = ui.fcFlipped && justFlippedKey === cardKey;

  // Word visual mnemonic state (and auto-switch to 'visual' if freshly generated on re-review)
  const { img: wordImg, isRoot: isRootImg } = cur.kind === 'word'
    ? getMnemonicImageForWord(ctx, item)
    : { img: null, isRoot: false };
  const imgBusy = cur.kind === 'word' && Boolean(aiStatus.generatingImages[`word:${(item.word || '').toLowerCase()}`]);

  if (ui.fcFlipped && cur.kind === 'word' && cur.isRereview && wordImg && !userChoseBackTab && ui.fcBackTab !== 'visual') {
    ui.fcBackTab = 'visual';
  }

  // Front face body by study mode
  let frontBody = '';
  if (cardType === 'etymology' && cur.kind === 'word') {
    const r = state.rootsDb[item.rootId];
    frontBody = `
      <div class="text-center py-6 space-y-3.5">
        <div class="text-3xl font-extrabold tracking-tight">${esc(item.word)}</div>
        <div class="flex items-center justify-center gap-2">
          <span class="text-xs font-mono text-[var(--muted-foreground)]">${esc(item.ipa || '')} ${item.pos ? `· ${esc(item.pos)}` : ''}</span>
          <button type="button" data-action="speak" data-text="${esc(item.word)}"
            class="m-tap w-9 h-9 rounded-full bg-[var(--content)] inline-flex items-center justify-center text-[var(--foreground)]" aria-label="朗读">${ICONS.volume}</button>
        </div>
        ${r ? `
          <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--content)] text-xs text-[var(--muted-foreground)]">
            <span>词根</span>
            <strong class="font-mono text-[var(--foreground)]">${esc(r.root)}</strong>
            <span>(${esc(r.meaning)})</span>
          </div>
        ` : ''}
      </div>
    `;
  } else if (cardType === 'cloze' && cur.kind === 'word') {
    const sent = item.sourceSentence || item.examples?.[0]?.en || '';
    const stem = (item.word || '').slice(0, Math.max(4, (item.word || '').length - 2));
    let masked = `回忆「${esc(item.zh)}」对应的英文高阶词`;
    if (sent && stem) {
      masked = esc(sent).replace(
        new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*\\b`, 'ig'),
        `<span class="cloze-slot">_____</span>`
      );
    }
    frontBody = `
      <div class="py-4 space-y-3.5 text-center">
        <p class="text-base leading-relaxed font-medium m-0 text-left px-1">${masked}</p>
        <div class="flex items-center justify-center gap-2 text-xs text-[var(--muted-foreground)]">
          <span>释义线索：<strong class="text-[var(--foreground)]">${esc((item.zh || '').split('；')[0])}</strong></span>
          ${item.pos ? `<span class="font-mono">(${esc(item.pos)})</span>` : ''}
        </div>
        ${!ui.fcFlipped ? `
          <div class="flex gap-2 pt-1">
            <input id="m-spell" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
              value="${esc(ui.fcTyped)}" placeholder="输入完整拼写…"
              class="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-mono" />
            <button type="button" data-action="check-spell" class="m-tap px-4 py-2.5 rounded-xl bg-[var(--content)] text-xs font-semibold">校验</button>
          </div>
          ${ui.fcCheck ? `<div class="text-xs font-semibold" style="color:${ui.fcCheck.ok ? 'var(--chart-2)' : 'var(--chart-4)'}">${esc(ui.fcCheck.msg)}</div>` : ''}
        ` : ''}
      </div>
    `;
  } else if (cardType === 'dictation' && cur.kind === 'word') {
    frontBody = `
      <div class="py-5 text-center space-y-3.5">
        <button type="button" data-action="speak" data-text="${esc(item.word)}"
          class="m-tap mx-auto w-16 h-16 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shadow-md" aria-label="播放发音">
          ${ICONS.volume}
        </button>
        <div class="text-xs text-[var(--muted-foreground)]">
          听音拼写 · <span class="font-mono">${esc(item.pos || 'word')} · ${(item.word || '').length} 字母</span>
        </div>
        ${!ui.fcFlipped ? `
          <div class="flex gap-2 pt-1">
            <input id="m-spell" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
              value="${esc(ui.fcTyped)}" placeholder="听音拼写单词…"
              class="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-mono" />
            <button type="button" data-action="check-spell" class="m-tap px-4 py-2.5 rounded-xl bg-[var(--content)] text-xs font-semibold">校验</button>
          </div>
          ${ui.fcCheck ? `<div class="text-xs font-semibold" style="color:${ui.fcCheck.ok ? 'var(--chart-2)' : 'var(--chart-4)'}">${esc(ui.fcCheck.msg)}</div>` : ''}
        ` : ''}
      </div>
    `;
  } else if (cur.kind === 'chunk' || cardType === 'chunk') {
    frontBody = `
      <div class="py-6 text-center space-y-3">
        <span class="inline-block px-3 py-1 rounded-full bg-[var(--content)] text-xs font-semibold" style="color:var(--chart-2)">${esc(item.register || 'Chunk 语块')}</span>
        <div class="text-xl font-bold px-2 leading-snug">${esc(item.zh)}</div>
        <div class="text-xs text-[var(--muted-foreground)]">先在脑中提取地道英文 Chunk 与同义升级</div>
      </div>
    `;
  } else {
    frontBody = `
      <div class="py-5 space-y-3 text-center">
        <span class="inline-block px-3 py-0.5 rounded-full bg-[var(--content)] text-xs font-bold" style="color:var(--chart-3)">${esc(item.tag || '高分句型')}</span>
        <div class="m-soft p-3.5 font-mono text-xs font-bold leading-relaxed">${esc(item.template || item.name || '')}</div>
        <p class="text-xs text-[var(--muted-foreground)] m-0">${esc(item.prompt || '回忆原句结构并口头造句')}</p>
      </div>
    `;
  }

  // Self-contained 3D back face body
  let backBody = '';
  if (cur.kind === 'word') {
    backBody = `
      <div class="space-y-3.5">
        <div class="text-center space-y-1.5 pt-1">
          <div class="flex items-center justify-center gap-2">
            <span class="text-2xl font-extrabold tracking-tight">${esc(item.word)}</span>
            <button type="button" data-action="speak" data-text="${esc(item.word)}"
              class="m-tap w-8 h-8 rounded-full bg-[var(--content)] inline-flex items-center justify-center text-[var(--foreground)]" aria-label="朗读">${ICONS.volume}</button>
          </div>
          ${item.ipa || item.pos ? `<div class="text-xs font-mono text-[var(--muted-foreground)]">${esc(item.ipa || '')}${item.pos ? ` · ${esc(item.pos)}` : ''}</div>` : ''}
          <div class="text-sm font-bold text-[var(--foreground)]">${esc(item.zh)}</div>
          ${item.en ? `<div class="text-xs text-[var(--muted-foreground)] leading-relaxed">${esc(item.en)}</div>` : ''}
        </div>

        <div class="ios-seg grid-cols-3">
          <button type="button" class="ios-seg-btn" data-action="set-back-tab" data-tab="core" data-active="${ui.fcBackTab === 'core'}">词根拆解</button>
          <button type="button" class="ios-seg-btn" data-action="set-back-tab" data-tab="visual" data-active="${ui.fcBackTab === 'visual'}">助记图${wordImg ? ' ✦' : ''}</button>
          <button type="button" class="ios-seg-btn" data-action="set-back-tab" data-tab="context" data-active="${ui.fcBackTab === 'context'}">原句搭配</button>
        </div>

        ${ui.fcBackTab === 'core' ? `
          <div class="space-y-2.5">
            ${renderMorphemes(item)}
            ${item.formula ? `<div class="text-center text-xs font-mono text-[var(--muted-foreground)]">${esc(item.formula)}</div>` : ''}
          </div>
        ` : ui.fcBackTab === 'visual' ? (wordImg ? `
          <div class="rounded-2xl overflow-hidden border border-[var(--card-border)]">
            <img src="${esc(wordImg.url)}" alt="${esc(item.word)} 视觉助记图" class="w-full h-44 object-cover block" />
            <div class="px-3 py-1.5 bg-[var(--content)] text-xs text-[var(--muted-foreground)] flex items-center justify-between gap-2">
              <span>✦ ${cur.isRereview ? '痛点重练视觉锁死' : (isRootImg ? '共享词根意象母图' : esc(wordImg.triggerReason || 'AI 视觉助记'))}</span>
              ${isRootImg ? `<button type="button" data-action="gen-word-image" data-word="${esc(item.word)}" class="font-semibold shrink-0" style="color:var(--primary)">生成单字图</button>` : ''}
            </div>
          </div>
        ` : imgBusy ? `
          <div class="h-32 rounded-2xl shimmer flex items-center justify-center gap-2 text-xs text-[var(--muted-foreground)]">
            ${ICONS.loader}<span>AI 正在绘制视觉助记图…</span>
          </div>
        ` : `
          <button type="button" data-action="gen-word-image" data-word="${esc(item.word)}"
            class="m-tap w-full py-3 rounded-xl bg-[var(--content)] text-xs font-semibold inline-flex items-center justify-center gap-1.5" style="color:var(--primary)">
            ${ICONS.image}<span>立即为此词生成 AI 视觉助记图</span>
          </button>
        `) : `
          <div class="m-soft p-3.5 text-xs space-y-2">
            ${item.usage ? `<div class="font-mono font-semibold text-[var(--foreground)]">${esc(item.usage)}</div>` : ''}
            ${item.sourceSentence || item.examples?.[0]?.en ? `
              <div class="flex items-start justify-between gap-2 leading-relaxed">
                <span>${esc(item.sourceSentence || item.examples[0].en)}</span>
                <button type="button" data-action="speak" data-text="${esc(item.sourceSentence || item.examples[0].en)}" class="shrink-0">${ICONS.volume}</button>
              </div>
            ` : ''}
            ${item.synonyms?.length ? `
              <div class="pt-1.5 border-t border-[var(--card-border)] text-[var(--muted-foreground)]">
                近义：${item.synonyms.map(s => `<strong class="font-mono text-[var(--foreground)]">${esc(s.w)}</strong>(${esc(s.note)})`).join(' · ')}
              </div>
            ` : ''}
          </div>
        `}
      </div>
    `;
  } else if (cur.kind === 'chunk') {
    backBody = `
      <div class="space-y-3 text-xs pt-1">
        <div class="text-center space-y-1.5">
          <div class="text-sm font-bold text-[var(--muted-foreground)]">${esc(item.zh)}</div>
          <div class="flex items-center justify-center gap-2">
            <span class="text-xl font-extrabold font-mono" style="color:var(--chart-2)">${esc(item.phrase)}</span>
            <button type="button" data-action="speak" data-text="${esc(item.phrase)}" class="m-tap w-8 h-8 rounded-full bg-[var(--content)] inline-flex items-center justify-center">${ICONS.volume}</button>
          </div>
        </div>
        ${item.example ? `
          <div class="m-soft p-3 text-left flex items-start justify-between gap-2 leading-relaxed">
            <span>${esc(item.example)}</span>
            <button type="button" data-action="speak" data-text="${esc(item.example)}" class="shrink-0">${ICONS.volume}</button>
          </div>
        ` : ''}
        ${item.synonyms?.length ? `<div class="m-soft p-3"><strong style="color:var(--chart-2)">同义升级：</strong>${item.synonyms.map(s => `<span class="font-mono font-semibold">${esc(s.phrase)}</span>`).join(' / ')}</div>` : ''}
        ${item.antonyms?.length ? `<div class="m-soft p-3"><strong style="color:var(--chart-4)">反义对立：</strong>${item.antonyms.map(a => `<span class="font-mono font-semibold">${esc(a.phrase)}</span>`).join(' / ')}</div>` : ''}
      </div>
    `;
  } else {
    backBody = `
      <div class="space-y-3 text-xs pt-1">
        <div class="m-soft p-3 font-mono font-bold text-center leading-relaxed" style="color:var(--chart-3)">
          ${esc(item.template || item.name || '')}
        </div>
        <div class="m-soft p-3.5 flex items-start justify-between gap-2 leading-relaxed">
          <span>${esc(item.sourceSentence || '')}</span>
          <button type="button" data-action="speak" data-text="${esc(item.sourceSentence || '')}" class="shrink-0">${ICONS.volume}</button>
        </div>
        ${item.why ? `<p class="text-[var(--muted-foreground)] m-0 leading-relaxed">${esc(item.why)}</p>` : ''}
      </div>
    `;
  }

  const s1 = previewSchedule(item, 1);
  const s2 = previewSchedule(item, 2);
  const s3 = previewSchedule(item, 3);
  const s4 = previewSchedule(item, 4);
  const headerMeta = renderCardHeaderMeta(cur, cardType, stage, retentionPct, ui, total);

  return `
    <div class="mobile-shell flex flex-col justify-between min-h-screen px-4 py-4 select-none overflow-x-hidden">
      <!-- Top distraction-free bar -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <button type="button" data-action="close-study"
            class="m-tap w-10 h-10 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center shrink-0" aria-label="退出复习">${ICONS.close}</button>

          <div class="flex-1 h-2 rounded-full bg-[var(--content)] overflow-hidden">
            <div class="h-full rounded-full transition-all duration-300" style="width:${Math.max(4, pct)}%; background:linear-gradient(90deg, var(--primary), var(--chart-2));"></div>
          </div>

          <button type="button" data-action="toggle-study-audio"
            class="m-tap w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition"
            style="${autoAudio
              ? 'background:color-mix(in srgb, var(--primary) 14%, var(--card)); border-color:var(--primary); color:var(--primary);'
              : 'background:var(--card); border-color:var(--border); color:var(--muted-foreground);'}"
            title="${autoAudio ? '自动朗读已开启' : '开启自动朗读'}" aria-label="自动朗读开关">
            ${ICONS.volume}
          </button>

          <select id="m-study-mode" aria-label="切换复习模式"
            class="px-2.5 py-2 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-semibold">
            ${Object.entries(STUDY_MODES).map(([k, v]) => `<option value="${k}" ${ui.fcMode === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>

        <!-- Live Combo Flame Strip -->
        ${ui.fcCombo >= 2 ? `
          <div class="flex items-center justify-center">
            <span class="combo-flame-pill" role="status" aria-live="polite">
              <span>🔥</span>
              <span class="tabular-nums">x${ui.fcCombo} Combo!</span>
              <span class="opacity-90">${ui.fcCombo >= 5 ? '记忆暴走中' : '连击加持'}</span>
            </span>
          </div>
        ` : ''}
      </div>

      <!-- Center 3D Flip + Touch-Swipe Card -->
      <div class="flex-1 flex items-center py-4">
        <div class="flip-scene">
          <div id="swipe-study-card"
            class="relative w-full"
            style="${ui.fcFlipped ? 'touch-action:pan-y; cursor:grab; will-change:transform;' : ''}">

            <!-- Colorful Emerald & Coral Swipe Tilt Overlays -->
            ${ui.fcFlipped ? `
              <div id="swipe-tint-right"
                class="pointer-events-none absolute inset-0 z-10 rounded-[24px]"
                style="opacity:0; background:linear-gradient(135deg, color-mix(in srgb, var(--chart-2) 24%, transparent), transparent 72%); transition:opacity 0.08s linear;"></div>
              <div id="swipe-tint-left"
                class="pointer-events-none absolute inset-0 z-10 rounded-[24px]"
                style="opacity:0; background:linear-gradient(225deg, color-mix(in srgb, var(--chart-4) 24%, transparent), transparent 72%); transition:opacity 0.08s linear;"></div>
              <div id="swipe-badge-right"
                class="pointer-events-none absolute top-4 left-4 z-20 px-3.5 py-1.5 rounded-2xl border-2 font-extrabold text-sm tracking-wide shadow-sm"
                style="opacity:0; border-color:var(--chart-2); color:var(--chart-2); background:color-mix(in srgb, var(--chart-2) 16%, var(--card));">
                记得 ✓
              </div>
              <div id="swipe-badge-left"
                class="pointer-events-none absolute top-4 right-4 z-20 px-3.5 py-1.5 rounded-2xl border-2 font-extrabold text-sm tracking-wide shadow-sm"
                style="opacity:0; border-color:var(--chart-4); color:var(--chart-4); background:color-mix(in srgb, var(--chart-4) 16%, var(--card));">
                忘记 ↺
              </div>
            ` : ''}

            <!-- True 3D Flipping Card -->
            <div class="flip-card ${ui.fcFlipped ? 'is-flipped' : ''} ${playFlipAnim ? 'anim-flip-3d' : ''}">
              <!-- Front Face -->
              <div class="flip-face flip-front m-card p-5 min-h-[340px] flex flex-col justify-between space-y-3 ${ui.fcFlipped ? 'pointer-events-none max-h-[340px] overflow-hidden' : 'anim-card'}"
                aria-hidden="${ui.fcFlipped ? 'true' : 'false'}">
                ${headerMeta}
                <div class="my-auto">${frontBody}</div>
                <div class="flex items-center justify-center pt-1">
                  <span class="px-3 py-1 rounded-full bg-[var(--content)] text-xs text-[var(--muted-foreground)] font-medium">
                    先主动提取词义，再翻转验证
                  </span>
                </div>
              </div>

              <!-- Back Face -->
              <div class="flip-face flip-back m-card p-5 min-h-[340px] flex flex-col justify-between space-y-3 ${ui.fcFlipped ? '' : 'pointer-events-none max-h-[340px] overflow-hidden'}"
                aria-hidden="${ui.fcFlipped ? 'false' : 'true'}">
                ${headerMeta}
                <div class="my-auto">${backBody}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Tactile 3D Thumb Dock -->
      <div class="pb-2 space-y-2.5">
        ${ui.fcFlipped ? `
          <div class="flex items-center justify-between px-1 text-xs text-[var(--muted-foreground)]">
            <span style="color:var(--chart-4)">← 左滑忘记</span>
            <span>按键 1-4 · R 朗读</span>
            <span style="color:var(--chart-2)">右滑记得 →</span>
          </div>
          <div class="grid grid-cols-4 gap-2 anim-page">
            <button type="button" data-action="rate-study" data-rating="1" class="btn-3d-coral m-tap py-3 px-1 text-center">
              <div class="text-xs font-extrabold">忘记</div>
              <div class="text-xs opacity-85 mt-0.5 font-mono">${esc(s1.label)}</div>
            </button>
            <button type="button" data-action="rate-study" data-rating="2" class="btn-3d-amber m-tap py-3 px-1 text-center">
              <div class="text-xs font-extrabold">模糊</div>
              <div class="text-xs opacity-85 mt-0.5 font-mono">${esc(s2.label)}</div>
            </button>
            <button type="button" data-action="rate-study" data-rating="3" class="btn-3d-cobalt m-tap py-3 px-1 text-center">
              <div class="text-xs font-extrabold">记得</div>
              <div class="text-xs opacity-85 mt-0.5 font-mono">${esc(s3.label)}</div>
            </button>
            <button type="button" data-action="rate-study" data-rating="4" class="btn-3d-emerald m-tap py-3 px-1 text-center">
              <div class="text-xs font-extrabold">秒懂</div>
              <div class="text-xs opacity-85 mt-0.5 font-mono">${esc(s4.label)}</div>
            </button>
          </div>
        ` : `
          <button type="button" data-action="flip-study"
            class="btn-3d-primary m-tap w-full py-4 text-sm font-bold shadow-sm">
            轻点 3D 翻转查看答案
          </button>
          <div class="text-center text-xs text-[var(--muted-foreground)]">空格键翻面 · R 键重听发音</div>
        `}
      </div>
    </div>
  `;
}

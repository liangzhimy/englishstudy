// Shared Mobile UI Primitives — Flagship Kit (WT-1)
import { ICONS } from '../core/icons.js';
import { esc } from '../core/store.js';

const THEME_META_COLORS = {
  light: '#f5f6fa',
  dark: '#0b0e14',
  paper: '#f5efe4'
};

export function applyTheme(theme = 'light') {
  const safeTheme = theme === 'dark' || theme === 'paper' ? theme : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_META_COLORS[safeTheme]);
}

function classifyMorpheme(part, idx, rootIdx) {
  if (part.root || part.role === 'root') {
    return { cls: 'is-root', label: '词根' };
  }
  if (part.role === 'prefix') {
    return { cls: 'is-prefix', label: '前缀' };
  }
  if (part.role === 'suffix') {
    return { cls: 'is-suffix', label: '后缀' };
  }
  const token = String(part.t || '').trim();
  if (rootIdx >= 0) {
    return idx < rootIdx
      ? { cls: 'is-prefix', label: '前缀' }
      : { cls: 'is-suffix', label: '后缀' };
  }
  if (token.endsWith('-') && !token.startsWith('-')) {
    return { cls: 'is-prefix', label: '前缀' };
  }
  if (token.startsWith('-')) {
    return { cls: 'is-suffix', label: '后缀' };
  }
  return { cls: 'is-root', label: '词根' };
}

export function renderMorphemes(w) {
  const wordObj = w || {};
  const parts = Array.isArray(wordObj.parts) && wordObj.parts.length > 0
    ? wordObj.parts
    : [{ t: wordObj.word || '', m: wordObj.formula || '核心词形', root: true }];
  const rootIdx = parts.findIndex(p => p.root || p.role === 'root');
  const formula = (wordObj.formula || '').trim();

  return `
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-center gap-1.5">
        ${parts.map((p, i) => {
          const role = classifyMorpheme(p, i, rootIdx);
          return `
            ${i > 0 ? '<span class="text-xs text-[var(--muted-foreground)] font-bold px-0.5" aria-hidden="true">+</span>' : ''}
            <div class="morph-block ${role.cls}">
              <span class="morph-role">${role.label}</span>
              <span class="text-sm font-mono font-bold tracking-tight text-[var(--foreground)]">${esc(p.t)}</span>
              ${p.m ? `<span class="text-xs text-[var(--muted-foreground)] leading-snug">${esc(p.m)}</span>` : ''}
            </div>
          `;
        }).join('')}
      </div>
      ${formula ? `
        <div class="flex justify-center">
          <div class="morph-formula-cue">
            <span style="color:var(--primary)" aria-hidden="true">✦</span>
            <span class="font-mono text-xs text-[var(--foreground)]">${esc(formula)}</span>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

export function renderProgressRing(done, goal, dueCount) {
  const safeGoal = Math.max(1, Number(goal) || 12);
  const safeDone = Math.max(0, Number(done) || 0);
  const safeDue = Math.max(0, Number(dueCount) || 0);
  const pct = Math.min(100, Math.round((safeDone / safeGoal) * 100));
  const goalReached = safeDone >= safeGoal;
  const allClear = safeDue === 0;
  const remainingGoal = Math.max(0, safeGoal - safeDone);

  const r = 52;
  const circ = 2 * Math.PI * r;
  const visualPct = safeDone > 0 ? Math.max(pct, 6) : 0;
  const off = circ * (1 - visualPct / 100);
  const strokePaint = (goalReached || allClear) ? 'var(--chart-2)' : 'url(#lexiRingGrad)';

  let caption = '';
  if (allClear && goalReached) {
    caption = '今日目标已圆满达成，记忆曲线稳步上升';
  } else if (allClear) {
    caption = `到期卡片已清空 · 再巩固 ${remainingGoal} 张达成每日目标`;
  } else if (goalReached) {
    caption = `已完成每日目标 ${safeDone}/${safeGoal} · 剩余 ${safeDue} 张随时冲刺`;
  } else if (safeDone === 0) {
    caption = `每日目标 ${safeGoal} 张 · 开启今天的第一组深度提取`;
  } else {
    caption = `已完成 ${safeDone}/${safeGoal} 张 (${pct}%) · 再练 ${remainingGoal} 张达标`;
  }

  return `
    <div class="flex flex-col items-center space-y-3">
      <div class="relative w-36 h-36 mx-auto ${allClear && goalReached ? 'anim-celebrate' : ''}">
        <svg class="w-36 h-36 -rotate-90 block" viewBox="0 0 132 132" role="img" aria-label="今日复习进度 ${pct}%">
          <defs>
            <linearGradient id="lexiRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="var(--primary)" />
              <stop offset="100%" stop-color="var(--chart-5)" />
            </linearGradient>
          </defs>
          <circle cx="66" cy="66" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="10" />
          <circle class="progress-ring-arc" cx="66" cy="66" r="${r}" fill="none"
            stroke="${strokePaint}" stroke-width="10" stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" />
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center">
          ${allClear ? `
            <span class="w-8 h-8 rounded-full flex items-center justify-center mb-1" style="background:color-mix(in srgb, var(--chart-2) 14%, transparent); color:var(--chart-2)">${ICONS.check}</span>
            <span class="text-base font-bold tracking-tight">已清空</span>
            <span class="text-xs text-[var(--muted-foreground)] mt-0.5 tabular-nums">${safeDone}/${safeGoal}</span>
          ` : `
            <span class="text-4xl font-bold tabular-nums tracking-tight leading-none">${safeDue}</span>
            <span class="text-xs font-medium text-[var(--muted-foreground)] mt-1.5">今日待复习</span>
          `}
        </div>
      </div>
      <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--content)] text-xs font-medium text-[var(--muted-foreground)]">
        <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${(goalReached || allClear) ? 'var(--chart-2)' : 'var(--primary)'}"></span>
        <span>${esc(caption)}</span>
      </div>
    </div>
  `;
}

export function renderBottomSheetFrame(innerHtml) {
  return `
    <div class="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[4px]" data-action="close-sheet-bg">
      <div class="anim-sheet pb-safe w-full max-w-[430px] max-h-[88vh] overflow-y-auto bg-[var(--card)] border-t border-[var(--border)] rounded-t-[28px] px-5 pt-3 shadow-2xl">
        <div class="w-10 h-1.5 rounded-full bg-[var(--border)] mx-auto mb-4"></div>
        ${innerHtml}
      </div>
    </div>
  `;
}

export function renderBusyOverlay(msg, subMsg = '') {
  if (!msg) return '';
  return `
    <div class="fixed inset-0 z-[85] flex items-center justify-center bg-black/45 backdrop-blur-[4px] px-6">
      <div class="m-card anim-card p-6 max-w-[304px] w-full text-center space-y-3">
        <div class="w-11 h-11 rounded-2xl bg-[var(--content)] mx-auto flex items-center justify-center" style="color:var(--primary)">${ICONS.loader}</div>
        <div class="text-sm font-bold text-[var(--foreground)]">${esc(msg)}</div>
        ${subMsg ? `<div class="text-xs text-[var(--muted-foreground)] leading-relaxed">${esc(subMsg)}</div>` : ''}
      </div>
    </div>
  `;
}

// Shared Mobile UI Primitives (Base contract - upgraded by WT-1)
import { ICONS } from '../core/icons.js';
import { esc } from '../core/store.js';

export function applyTheme(theme = 'light') {
  document.documentElement.setAttribute('data-theme', theme);
}

export function renderMorphemes(w) {
  const parts = w.parts || [{ t: w.word, m: w.formula || '', root: true }];
  return `
    <div class="flex flex-wrap items-center justify-center gap-1.5">
      ${parts.map((p, i) => `
        ${i > 0 ? '<span class="text-xs text-[var(--muted-foreground)] font-bold">+</span>' : ''}
        <div class="morph-block ${p.root ? 'is-root' : ''}">
          <span class="text-sm font-mono font-bold">${esc(p.t)}</span>
          <span class="text-xs text-[var(--muted-foreground)]">${esc(p.m)}</span>
        </div>
      `).join('')}
    </div>
  `;
}

export function renderProgressRing(done, goal, dueCount) {
  const pct = Math.min(100, Math.round((done / Math.max(1, goal)) * 100));
  const r = 50, circ = 2 * Math.PI * r, off = circ * (1 - pct / 100);
  return `
    <div class="relative w-32 h-32 mx-auto">
      <svg class="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--content)" stroke-width="9" />
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--primary)" stroke-width="9"
          stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" />
      </svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center">
        <span class="text-3xl font-bold tabular-nums leading-none">${dueCount}</span>
        <span class="text-xs text-[var(--muted-foreground)] mt-1">今日待复习</span>
      </div>
    </div>
  `;
}

export function renderBottomSheetFrame(innerHtml) {
  return `
    <div class="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px]" data-action="close-sheet-bg">
      <div class="anim-sheet w-full max-w-[430px] max-h-[88vh] overflow-y-auto bg-[var(--card)] border-t border-[var(--border)] rounded-t-[28px] px-5 pt-3 pb-7 shadow-2xl">
        <div class="w-10 h-1 rounded-full bg-[var(--border)] mx-auto mb-4"></div>
        ${innerHtml}
      </div>
    </div>
  `;
}

export function renderBusyOverlay(msg, subMsg = '') {
  if (!msg) return '';
  return `
    <div class="fixed inset-0 z-[85] flex items-center justify-center bg-black/45 backdrop-blur-[2px] px-6">
      <div class="m-card p-6 max-w-[300px] w-full text-center space-y-3">
        <div class="w-10 h-10 rounded-full bg-[var(--content)] mx-auto flex items-center justify-center" style="color:var(--primary)">${ICONS.loader}</div>
        <div class="text-sm font-bold">${esc(msg)}</div>
        <div class="text-xs text-[var(--muted-foreground)]">${esc(subMsg)}</div>
      </div>
    </div>
  `;
}

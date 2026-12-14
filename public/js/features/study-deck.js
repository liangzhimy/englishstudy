// Study Deck Module (Base contract - upgraded by WT-4)
import { ICONS } from '../core/icons.js';
import { esc } from '../core/store.js';

export function startStudy(ctx, mode = 'mixed', filter = 'due') {
  ctx.ui.fcMode = mode;
  ctx.ui.fcFilter = filter;
  ctx.ui.studyOpen = true;
  ctx.render();
}
export function bindStudyEvents() {}
export function handleStudyAction(act, el, ctx) {
  if (act === 'close-study') { ctx.ui.studyOpen = false; ctx.render(); return true; }
  return false;
}
export function renderStudyScreen(ctx) {
  return `
    <div class="mobile-shell min-h-screen p-4 flex flex-col justify-between">
      <button type="button" data-action="close-study" class="w-9 h-9 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center">${ICONS.close}</button>
      <div class="m-card p-6 text-center text-sm">${esc(ctx.ui.fcMode)} 复习模式</div>
      <div></div>
    </div>
  `;
}

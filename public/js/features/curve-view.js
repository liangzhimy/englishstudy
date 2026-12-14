// Memory Curve & Analytics View (Base contract - upgraded by WT-2)
import { renderOutputStudio } from './quiz-output.js';

export function bindCurveEvents() {}
export function handleCurveAction() { return false; }

export function renderCurveTab(ctx) {
  const { ui } = ctx;
  if (ui.curveSub === 'output') return `<div class="anim-page px-4 pt-1 pb-6">${renderOutputStudio(ctx)}</div>`;
  return `
    <div class="anim-page px-4 pt-1 pb-6 space-y-3.5">
      <div class="m-card p-4 text-xs text-[var(--muted-foreground)]">记忆曲线模块初始化中…</div>
    </div>
  `;
}

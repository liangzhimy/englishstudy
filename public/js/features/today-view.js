// Today View (Base contract - upgraded by WT-1)
import { ICONS } from '../core/icons.js';
import { esc, getTodayCount, getDueItems, getPassageViewData } from '../core/store.js';
import { computeRetention } from '../core/srs-fsrs.js';
import { renderProgressRing } from './ui-kit.js';

export function renderTodayTab(ctx) {
  const { state } = ctx;
  const due = getDueItems();
  const done = getTodayCount();
  const goal = state.dailyGoal || 12;
  const urgent = Object.values(state.deckWords).filter(w => computeRetention(w) < 0.80);

  return `
    <div class="anim-page px-4 pt-2 pb-6 space-y-4">
      <section class="m-card p-6 text-center space-y-5">
        ${renderProgressRing(done, goal, due.length)}
        <button type="button" data-action="start-study" data-mode="mixed" data-filter="due"
          class="m-tap w-full py-3.5 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-bold flex items-center justify-center gap-2">
          ${ICONS.play}<span>${due.length > 0 ? '开始今日沉浸复习' : '自由巩固练习'}</span>
        </button>
      </section>
      <div class="grid grid-cols-2 gap-3">
        <button type="button" data-action="open-import" class="m-card m-tap p-4 text-left space-y-1.5">
          <div class="text-sm font-bold">AI 粘贴精读</div>
          <div class="text-xs text-[var(--muted-foreground)]">提纯词根与 Chunk</div>
        </button>
        <button type="button" data-action="start-ai-quiz" data-focus="mixed" class="m-card m-tap p-4 text-left space-y-1.5">
          <div class="text-sm font-bold">AI 专项练习</div>
          <div class="text-xs text-[var(--muted-foreground)]">词根推义 · 语块升级</div>
        </button>
      </div>
      ${urgent.length > 0 ? `<button type="button" data-action="start-study" data-mode="cloze" data-filter="weak" class="m-card m-tap w-full p-4 text-left text-sm font-bold">抢救 ${urgent.length} 个临界遗忘词 →</button>` : ''}
      <div class="space-y-2">
        ${state.passages.slice(0, 2).map(p => {
          const a = getPassageViewData(p);
          return `<button type="button" data-action="open-passage" data-id="${esc(p.id)}" class="m-card m-tap w-full p-4 text-left"><div class="text-sm font-bold">${esc(p.title)}</div><div class="text-xs text-[var(--muted-foreground)]">${a.words.length} 难词 · ${a.chunks.length} Chunk</div></button>`;
        }).join('')}
      </div>
    </div>
  `;
}

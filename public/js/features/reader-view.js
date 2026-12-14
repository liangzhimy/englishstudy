// Reader View (Base contract - upgraded by WT-3)
import { ICONS } from '../core/icons.js';
import { esc, getPassageViewData } from '../core/store.js';

export function stopShadowing() {}
export function bindReaderEvents() {}
export function handleReaderAction() { return false; }

export function renderReadTab(ctx) {
  const { state, ui } = ctx;
  const passage = state.passages.find(p => p.id === ui.activePassageId) || state.passages[0];
  const a = getPassageViewData(passage);
  return `
    <div class="anim-page px-4 pt-1 pb-24 space-y-3.5">
      <article class="m-card p-5 space-y-4">
        <h2 class="text-lg font-bold m-0">${esc(passage?.title || '')}</h2>
        ${a.sentences.map(s => `<p class="reader-text m-0">${esc(s.text)}</p>`).join('')}
      </article>
      <button type="button" data-action="commit-passage" data-id="${esc(passage?.id || '')}"
        class="m-tap w-full py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold flex items-center justify-center gap-1.5">
        ${ICONS.check}<span>入库并开始复习</span>
      </button>
    </div>
  `;
}

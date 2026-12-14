// Etymology Tree & Chunk View (Base contract - upgraded by WT-2)
import { esc, getWordsForRoot } from '../core/store.js';

export function bindTreeEvents() {}
export function handleTreeAction() { return false; }

export function renderTreeTab(ctx) {
  const { state, ui } = ctx;
  const cur = state.rootsDb[ui.selectedRootId] || Object.values(state.rootsDb)[0];
  const words = getWordsForRoot(cur.id);
  return `
    <div class="anim-page px-4 pt-1 pb-6 space-y-3.5">
      <div class="m-card p-4">
        <div class="font-bold font-mono">${esc(cur.root)} · ${esc(cur.meaning)}</div>
        <div class="mt-2 space-y-1.5">
          ${words.map(w => `<button type="button" data-action="open-word" data-word="${esc(w.word)}" class="m-soft w-full p-3 text-left text-xs font-semibold">${esc(w.word)} — ${esc(w.zh)}</button>`).join('')}
        </div>
      </div>
    </div>
  `;
}

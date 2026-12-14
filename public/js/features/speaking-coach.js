// Shared Contract Stub — Implemented by WT-3 (feat/v3-reader-speaking-coach)
export function openSpeakingCoach(ctx, mode = 'roleplay') {
  ctx.ui.speakingMode = mode === 'radio' ? 'radio' : 'roleplay';
  ctx.ui.speakingOpen = true;
  ctx.render();
}

export function stopStoryRadio() {
  // Stub: Audio cleanup implemented in WT-3
}

export function renderSpeakingScreen(ctx) {
  return '';
}

export function bindSpeakingEvents(ctx) {}

export function handleSpeakingAction(act, el, ctx) {
  if (act === 'close-speaking') {
    ctx.ui.speakingOpen = false;
    ctx.render();
    return true;
  }
  return false;
}

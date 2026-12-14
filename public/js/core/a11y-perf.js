// Shared Contract Stub — Implemented by WT-6 (feat/v3-qa-a11y-benchmarks)
export function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export function initA11yAndErrorBoundary(ctx) {}

export function renderErrorBanner(ctx) {
  return '';
}

export function handleA11yAction(act, el, ctx) {
  if (act === 'dismiss-error') {
    ctx.ui.lastError = null;
    ctx.render();
    return true;
  }
  return false;
}

export function safeRender(renderFn, rootEl, ctx) {
  try {
    if (rootEl) rootEl.innerHTML = renderFn();
  } catch (err) {
    if (ctx && ctx.ui) ctx.ui.lastError = err?.message || String(err);
  }
}

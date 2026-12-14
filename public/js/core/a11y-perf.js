// Global Error Boundary, Reduced-Motion & Keyboard/ARIA Enhancements (WT-6)

let a11yInitialized = false;
let activeCtx = null;
let handlingGlobalError = false;

const FALLBACK_BANNER_ID = 'lexiroot-emergency-banner';
const A11Y_STYLE_ID = 'lexiroot-a11y-style';

function safeEsc(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatErrorMessage(err) {
  if (!err) return '发生未知界面异常';
  if (typeof err === 'string') return err.slice(0, 240);
  const msg = err.message || err.reason?.message || (typeof err.reason === 'string' ? err.reason : '');
  if (msg) return String(msg).slice(0, 240);
  try {
    return String(err).slice(0, 240);
  } catch {
    return '发生未知界面异常';
  }
}

export function prefersReducedMotion() {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    );
  } catch {
    return false;
  }
}

function syncReducedMotionAttr(isReduced) {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-reduced-motion', isReduced ? 'true' : 'false');
    }
  } catch {}
}

function ensureA11yStyleTag() {
  try {
    if (typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') return;
    if (document.getElementById?.(A11Y_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = A11Y_STYLE_ID;
    style.textContent = [
      'html[data-input-mode="keyboard"] :focus-visible,',
      'html[data-input-mode="keyboard"] [role="button"]:focus,',
      'html[data-input-mode="keyboard"] button:focus {',
      '  outline: 2.5px solid var(--primary, #2563eb);',
      '  outline-offset: 2px;',
      '}',
      'html[data-reduced-motion="true"] *,',
      'html[data-reduced-motion="true"] *::before,',
      'html[data-reduced-motion="true"] *::after {',
      '  animation-duration: 0.01ms !important;',
      '  animation-iteration-count: 1 !important;',
      '  transition-duration: 0.01ms !important;',
      '  scroll-behavior: auto !important;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  } catch {}
}

function removeEmergencyBanner() {
  try {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById?.(FALLBACK_BANNER_ID);
    if (existing && typeof existing.remove === 'function') {
      existing.remove();
    } else if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  } catch {}
}

function mountEmergencyBanner(message, ctx) {
  try {
    if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;
    removeEmergencyBanner();
    const wrap = document.createElement('div');
    wrap.id = FALLBACK_BANNER_ID;
    wrap.setAttribute('role', 'alert');
    wrap.setAttribute('aria-live', 'assertive');
    wrap.style.cssText =
      'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);width:calc(100% - 24px);max-width:406px;' +
      'z-index:9999;border-radius:18px;padding:14px 16px;background:#1f2937;color:#f9fafb;' +
      'border:1px solid rgba(255,255,255,0.18);box-shadow:0 14px 36px rgba(0,0,0,0.32);font-size:13px;line-height:1.5;';
    wrap.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
        <div style="min-width:0;flex:1;">
          <div style="font-size:13px;font-weight:700;color:#fde68a;">界面遇到运行异常，已启用防白屏保护</div>
          <div style="font-size:12px;color:#e5e7eb;margin-top:4px;word-break:break-word;">${safeEsc(message)}</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;">
        <button type="button" data-action="recover-app"
          style="flex:1;padding:8px 12px;border-radius:12px;border:none;background:#10b981;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;">
          一键恢复界面
        </button>
        <button type="button" data-action="dismiss-error"
          style="padding:8px 14px;border-radius:12px;border:1px solid rgba(255,255,255,0.24);background:transparent;color:#f9fafb;font-size:12px;font-weight:600;cursor:pointer;">
          关闭
        </button>
      </div>
    `;
    document.body.appendChild(wrap);

    // Direct fallback listeners in case root click delegation is compromised
    wrap.addEventListener?.('click', (e) => {
      const btn = e.target?.closest?.('[data-action]');
      if (!btn || !ctx) return;
      const act = btn.dataset?.action || btn.getAttribute?.('data-action');
      if (act === 'recover-app' || act === 'dismiss-error') {
        handleA11yAction(act, btn, ctx);
      }
    });
  } catch {}
}

function captureGlobalError(message) {
  if (handlingGlobalError) return;
  handlingGlobalError = true;
  try {
    const cleanMsg = formatErrorMessage(message);
    if (activeCtx && activeCtx.ui) {
      activeCtx.ui.lastError = cleanMsg;
    }

    let renderedOk = false;
    if (activeCtx && typeof activeCtx.render === 'function') {
      try {
        activeCtx.render();
        const root = typeof document !== 'undefined' ? document.getElementById?.('app-root') : null;
        renderedOk = Boolean(root && root.innerHTML && root.innerHTML.trim().length > 0);
      } catch {
        renderedOk = false;
      }
    }

    if (!renderedOk) {
      mountEmergencyBanner(cleanMsg, activeCtx);
    }
  } finally {
    handlingGlobalError = false;
  }
}

function isNativeInteractive(el) {
  const tag = String(el?.tagName || '').toUpperCase();
  return tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function activateElement(el) {
  if (!el) return;
  try {
    if (typeof el.click === 'function') {
      el.click();
      return;
    }
    if (typeof MouseEvent === 'function' && typeof el.dispatchEvent === 'function') {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
  } catch {}
}

export function initA11yAndErrorBoundary(ctx) {
  activeCtx = ctx || activeCtx;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  syncReducedMotionAttr(prefersReducedMotion());
  ensureA11yStyleTag();

  if (a11yInitialized) return;
  a11yInitialized = true;

  // 1. Reduced-motion media query synchronization
  try {
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onMotionChange = (ev) => syncReducedMotionAttr(Boolean(ev?.matches ?? mq.matches));
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onMotionChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onMotionChange);
      }
    }
  } catch {}

  // 2. Global uncaught error & unhandled promise rejection boundaries
  window.addEventListener?.('error', (event) => {
    const errObj = event?.error || event?.message || '页面发生未捕获脚本错误';
    captureGlobalError(errObj);
  });

  window.addEventListener?.('unhandledrejection', (event) => {
    const reason = event?.reason || '异步任务执行失败';
    captureGlobalError(reason);
  });

  // 3. Keyboard vs pointer input mode tracking for crisp focus outlines
  const setInputMode = (mode) => {
    try {
      document.documentElement?.setAttribute('data-input-mode', mode);
    } catch {}
  };

  window.addEventListener?.('pointerdown', () => setInputMode('pointer'), { passive: true });
  window.addEventListener?.('mousedown', () => setInputMode('pointer'), { passive: true });
  window.addEventListener?.('touchstart', () => setInputMode('pointer'), { passive: true });

  // 4. Keyboard accessibility: Escape closes overlays; Enter/Space activates [role="button"][data-action]
  document.addEventListener?.('keydown', (e) => {
    if (!e) return;
    if (e.key === 'Tab' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      setInputMode('keyboard');
    }

    if (e.key === 'Escape') {
      const ui = activeCtx?.ui;
      if (!ui) return;
      if (ui.lightbox) {
        ui.lightbox = null;
        activeCtx.render?.();
        return;
      }
      if (ui.sheet) {
        ui.sheet = null;
        activeCtx.render?.();
        return;
      }
      if (ui.lastError) {
        ui.lastError = null;
        removeEmergencyBanner();
        activeCtx.render?.();
        return;
      }
      return;
    }

    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      const target = e.target;
      if (!target || isNativeInteractive(target)) return;
      const role = target.getAttribute?.('role');
      const hasAction = Boolean(target.getAttribute?.('data-action') || target.dataset?.action);
      if (role === 'button' && hasAction) {
        setInputMode('keyboard');
        e.preventDefault?.();
        activateElement(target);
      }
    }
  });
}

export function renderErrorBanner(ctx) {
  const errMsg = ctx?.ui?.lastError;
  if (!errMsg) return '';
  const esc = ctx?.esc || safeEsc;

  return `
    <div role="alert" aria-live="assertive"
      class="fixed bottom-20 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[406px] z-50 rounded-2xl p-3.5 border shadow-xl"
      style="background:var(--foreground, #111827); color:var(--background, #ffffff); border-color:var(--border, rgba(255,255,255,0.2));">
      <div class="flex items-start justify-between gap-2.5">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="text-xs font-bold flex items-center gap-1.5">
            <span aria-hidden="true">⚠️</span>
            <span>界面遇到小状况，已自动拦截保护</span>
          </div>
          <p class="text-xs opacity-90 m-0 break-words leading-relaxed">${esc(errMsg)}</p>
        </div>
      </div>
      <div class="flex items-center gap-2 mt-3">
        <button type="button" data-action="recover-app"
          class="m-tap flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-[var(--primary)] text-[var(--primary-foreground)]">
          一键恢复界面
        </button>
        <button type="button" data-action="dismiss-error"
          class="m-tap py-2 px-3.5 rounded-xl text-xs font-semibold border border-current/25">
          关闭
        </button>
      </div>
    </div>
  `;
}

export function handleA11yAction(act, el, ctx) {
  if (!ctx || !ctx.ui) return false;

  if (act === 'dismiss-error') {
    ctx.ui.lastError = null;
    removeEmergencyBanner();
    ctx.render?.();
    return true;
  }

  if (act === 'recover-app') {
    ctx.ui.lastError = null;
    ctx.ui.sheet = null;
    ctx.ui.lightbox = null;
    ctx.ui.quizOpen = false;
    ctx.ui.studyOpen = false;
    ctx.ui.speakingOpen = false;
    ctx.ui.morphemeOpen = false;
    ctx.ui.tab = 'today';
    if (ctx.aiStatus) ctx.aiStatus.busyMsg = '';
    try { ctx.stopSpeaking?.(); } catch {}
    removeEmergencyBanner();
    ctx.render?.();
    ctx.showToast?.('界面已一键恢复至今日主页');
    return true;
  }

  return false;
}

export function safeRender(renderFn, rootEl, ctx) {
  try {
    const html = typeof renderFn === 'function' ? renderFn() : '';
    if (rootEl) rootEl.innerHTML = html;
    if (!ctx?.ui?.lastError) removeEmergencyBanner();
    return true;
  } catch (err) {
    const msg = formatErrorMessage(err);
    if (ctx && ctx.ui) {
      ctx.ui.lastError = msg;
    }
    const recoveryHtml = `
      <div role="alert" aria-live="assertive"
        style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--background,#fafaf9);color:var(--foreground,#111827);font-family:system-ui,-apple-system,sans-serif;">
        <div style="width:100%;max-width:380px;border-radius:24px;padding:24px;background:var(--card,#ffffff);border:1px solid var(--border,#e5e7eb);box-shadow:0 16px 40px rgba(0,0,0,0.08);">
          <div style="font-size:28px;line-height:1;margin-bottom:12px;" aria-hidden="true">🛡️</div>
          <h2 style="margin:0;font-size:18px;font-weight:700;line-height:1.4;">页面渲染遇到异常，已启用防白屏保护</h2>
          <p style="margin:8px 0 0;font-size:13px;line-height:1.6;color:var(--muted-foreground,#4b5563);word-break:break-word;">
            ${safeEsc(msg)}
          </p>
          <p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:var(--muted-foreground,#6b7280);">
            你的词根复习记录与本地进度完好无损，点击下方按钮即可安全回到今日主页。
          </p>
          <div style="display:flex;gap:10px;margin-top:18px;">
            <button type="button" data-action="recover-app"
              style="flex:1;padding:12px 16px;border-radius:16px;border:none;background:var(--primary,#10b981);color:var(--primary-foreground,#ffffff);font-size:13px;font-weight:700;cursor:pointer;">
              一键恢复界面
            </button>
            <button type="button" data-action="dismiss-error"
              style="padding:12px 16px;border-radius:16px;border:1px solid var(--border,#d1d5db);background:var(--content,#f3f4f6);color:var(--foreground,#111827);font-size:12px;font-weight:600;cursor:pointer;">
              关闭
            </button>
          </div>
        </div>
      </div>
    `;
    if (rootEl) {
      rootEl.innerHTML = recoveryHtml;
    } else {
      mountEmergencyBanner(msg, ctx);
    }
    return false;
  }
}

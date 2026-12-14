// Sprout Companion Mascot, Web Audio Micro-SFX, Confetti & 3-Screen Onboarding (WT-1)
import { ICONS } from '../core/icons.js';
import { esc } from '../core/store.js';

const VALID_MOODS = new Set(['welcome', 'focus', 'cheer', 'encourage', 'victory']);

const MOOD_LABELS = {
  welcome: '词根小芽 · 欢迎',
  focus: '词根小芽 · 专注',
  cheer: '词根小芽 · 欢呼',
  encourage: '词根小芽 · 鼓励',
  victory: '词根小芽 · 凯旋'
};

const MOOD_BADGES = {
  welcome: { text: 'Sprout 小芽', bg: 'color-mix(in srgb, var(--brand-emerald, #10B981) 14%, var(--card))', fg: 'var(--brand-emerald, #10B981)' },
  focus: { text: '专注模式', bg: 'color-mix(in srgb, var(--brand-cobalt, #2563EB) 14%, var(--card))', fg: 'var(--brand-cobalt, #2563EB)' },
  cheer: { text: '状态超赞', bg: 'color-mix(in srgb, var(--brand-coral, #FF6B4A) 14%, var(--card))', fg: 'var(--brand-coral, #FF6B4A)' },
  encourage: { text: '温暖陪伴', bg: 'color-mix(in srgb, var(--brand-amber, #F59E0B) 16%, var(--card))', fg: 'var(--brand-amber, #F59E0B)' },
  victory: { text: '满分凯旋', bg: 'color-mix(in srgb, var(--brand-violet, #7C3AED) 15%, var(--card))', fg: 'var(--brand-violet, #7C3AED)' }
};

let mascotSvgSeq = 0;

function buildMascotFace(mood) {
  if (mood === 'cheer') {
    return `
      <!-- Joyful curved ^ ^ eyes -->
      <path d="M40 76 Q46 69 52 76" fill="none" stroke="#2B2118" stroke-width="3.2" stroke-linecap="round" />
      <path d="M68 76 Q74 69 80 76" fill="none" stroke="#2B2118" stroke-width="3.2" stroke-linecap="round" />
      <!-- Rosy cheeks -->
      <ellipse cx="37" cy="83" rx="6" ry="3.6" fill="#FF6B4A" opacity="0.45" />
      <ellipse cx="83" cy="83" rx="6" ry="3.6" fill="#FF6B4A" opacity="0.45" />
      <!-- Big open happy grin -->
      <path d="M51 82 Q60 95 69 82 Z" fill="#D94828" stroke="#2B2118" stroke-width="2" stroke-linejoin="round" />
      <path d="M55 87 Q60 91 65 87" fill="none" stroke="#FF9B82" stroke-width="2.2" stroke-linecap="round" />
    `;
  }

  if (mood === 'focus') {
    return `
      <!-- Cute round study glasses -->
      <circle cx="46" cy="76" r="9.5" fill="rgba(255,255,255,0.28)" stroke="#2563EB" stroke-width="2.4" />
      <circle cx="74" cy="76" r="9.5" fill="rgba(255,255,255,0.28)" stroke="#2563EB" stroke-width="2.4" />
      <path d="M55.5 76 H64.5" stroke="#2563EB" stroke-width="2.4" stroke-linecap="round" />
      <!-- Determined focused eyes -->
      <circle cx="46.5" cy="76" r="4.2" fill="#2B2118" />
      <circle cx="74.5" cy="76" r="4.2" fill="#2B2118" />
      <circle cx="48" cy="74.3" r="1.5" fill="#FFFFFF" />
      <circle cx="76" cy="74.3" r="1.5" fill="#FFFFFF" />
      <!-- Subtle determined brows -->
      <path d="M40 65 L51 67.5" stroke="#2B2118" stroke-width="2.2" stroke-linecap="round" />
      <path d="M80 65 L69 67.5" stroke="#2B2118" stroke-width="2.2" stroke-linecap="round" />
      <!-- Confident small smile -->
      <path d="M54 88 Q60 92 66 88" fill="none" stroke="#2B2118" stroke-width="2.6" stroke-linecap="round" />
      <ellipse cx="37" cy="85" rx="4.5" ry="2.6" fill="#FF6B4A" opacity="0.32" />
      <ellipse cx="83" cy="85" rx="4.5" ry="2.6" fill="#FF6B4A" opacity="0.32" />
    `;
  }

  if (mood === 'encourage') {
    return `
      <!-- Soft caring eyes -->
      <circle cx="46" cy="76" r="4.6" fill="#2B2118" />
      <circle cx="74" cy="76" r="4.6" fill="#2B2118" />
      <circle cx="44.4" cy="74.2" r="1.8" fill="#FFFFFF" />
      <circle cx="72.4" cy="74.2" r="1.8" fill="#FFFFFF" />
      <circle cx="48" cy="78" r="0.9" fill="#FFFFFF" />
      <circle cx="76" cy="78" r="0.9" fill="#FFFFFF" />
      <!-- Gentle arched brows -->
      <path d="M39 68 Q45 65 51 68" fill="none" stroke="#2B2118" stroke-width="2" stroke-linecap="round" opacity="0.7" />
      <path d="M69 68 Q75 65 81 68" fill="none" stroke="#2B2118" stroke-width="2" stroke-linecap="round" opacity="0.7" />
      <!-- Warm cheeks -->
      <ellipse cx="37" cy="83" rx="5.5" ry="3.2" fill="#FF6B4A" opacity="0.4" />
      <ellipse cx="83" cy="83" rx="5.5" ry="3.2" fill="#FF6B4A" opacity="0.4" />
      <!-- Reassuring warm smile -->
      <path d="M52 85 Q60 91 68 85" fill="none" stroke="#2B2118" stroke-width="2.8" stroke-linecap="round" />
    `;
  }

  if (mood === 'victory') {
    return `
      <!-- Sparkling star-filled eyes -->
      <path d="M46 69 L48 74 L53 76 L48 78 L46 83 L44 78 L39 76 L44 74 Z" fill="#F59E0B" stroke="#2B2118" stroke-width="1.4" stroke-linejoin="round" />
      <path d="M74 69 L76 74 L81 76 L76 78 L74 83 L72 78 L67 76 L72 74 Z" fill="#F59E0B" stroke="#2B2118" stroke-width="1.4" stroke-linejoin="round" />
      <!-- Rosy celebratory cheeks -->
      <ellipse cx="36" cy="84" rx="6" ry="3.5" fill="#FF6B4A" opacity="0.5" />
      <ellipse cx="84" cy="84" rx="6" ry="3.5" fill="#FF6B4A" opacity="0.5" />
      <!-- Radiant victory smile -->
      <path d="M50 84 Q60 97 70 84 Z" fill="#D94828" stroke="#2B2118" stroke-width="2" stroke-linejoin="round" />
      <path d="M55 89 Q60 93 65 89" fill="none" stroke="#FFD166" stroke-width="2.2" stroke-linecap="round" />
    `;
  }

  // Default: 'welcome'
  return `
    <!-- Bright sparkly friendly eyes -->
    <circle cx="46" cy="76" r="4.8" fill="#2B2118" />
    <circle cx="74" cy="76" r="4.8" fill="#2B2118" />
    <circle cx="44.3" cy="74.2" r="1.9" fill="#FFFFFF" />
    <circle cx="72.3" cy="74.2" r="1.9" fill="#FFFFFF" />
    <circle cx="48" cy="78.2" r="0.9" fill="#FFFFFF" />
    <circle cx="76" cy="78.2" r="0.9" fill="#FFFFFF" />
    <!-- Warm rosy cheeks -->
    <ellipse cx="37" cy="83" rx="5.6" ry="3.3" fill="#FF6B4A" opacity="0.42" />
    <ellipse cx="83" cy="83" rx="5.6" ry="3.3" fill="#FF6B4A" opacity="0.42" />
    <!-- Sunny friendly smile -->
    <path d="M52 84 Q60 92 68 84" fill="none" stroke="#2B2118" stroke-width="2.8" stroke-linecap="round" />
  `;
}

function buildMascotAccents(mood) {
  if (mood === 'victory') {
    return `
      <!-- Mini golden crown floating above sprout -->
      <g class="sprout-sparkle">
        <path d="M49 20 L53 10 L60 15 L67 10 L71 20 Z" fill="#FBBF24" stroke="#D97706" stroke-width="1.8" stroke-linejoin="round" />
        <circle cx="60" cy="14" r="1.8" fill="#FF6B4A" />
      </g>
      <path class="sprout-sparkle" d="M22 30 L24 25 L26 30 L31 32 L26 34 L24 39 L22 34 L17 32 Z" fill="#F59E0B" />
      <path class="sprout-sparkle" d="M96 24 L98 20 L100 24 L104 26 L100 28 L98 32 L96 28 L92 26 Z" fill="#7C3AED" />
    `;
  }
  if (mood === 'cheer') {
    return `
      <path class="sprout-sparkle" d="M21 34 L23 29 L25 34 L30 36 L25 38 L23 43 L21 38 L16 36 Z" fill="#FF6B4A" />
      <path class="sprout-sparkle" d="M97 30 L99 26 L101 30 L105 32 L101 34 L99 38 L97 34 L93 32 Z" fill="#F59E0B" />
      <circle cx="26" cy="54" r="2.8" fill="#10B981" opacity="0.8" />
      <circle cx="95" cy="50" r="2.5" fill="#2563EB" opacity="0.75" />
    `;
  }
  if (mood === 'encourage') {
    return `
      <!-- Gentle floating coral heart -->
      <path class="sprout-sparkle" d="M95 34 C95 30 101 30 101 35 C101 39 95 43 95 43 C95 43 89 39 89 35 C89 30 95 30 95 34 Z" fill="#FF6B4A" opacity="0.9" />
      <circle cx="24" cy="40" r="3" fill="#F59E0B" opacity="0.65" />
    `;
  }
  if (mood === 'focus') {
    return `
      <!-- Tiny cobalt spark of insight -->
      <path class="sprout-sparkle" d="M95 28 L97 23 L99 28 L104 30 L99 32 L97 37 L95 32 L90 30 Z" fill="#2563EB" />
      <circle cx="25" cy="34" r="2.6" fill="#10B981" opacity="0.7" />
    `;
  }
  // welcome
  return `
    <path class="sprout-sparkle" d="M95 30 L96.8 25.5 L98.6 30 L103 31.8 L98.6 33.6 L96.8 38 L95 33.6 L90.6 31.8 Z" fill="#F59E0B" />
    <circle cx="24" cy="38" r="2.8" fill="#FF6B4A" opacity="0.7" />
  `;
}

/**
 * Render Sprout (词根小芽) — Original pure-SVG animated companion mascot.
 * @param {'welcome'|'focus'|'cheer'|'encourage'|'victory'} mood
 * @param {{ size?: number, message?: string, compact?: boolean }} opts
 */
export function renderMascot(mood = 'welcome', opts = {}) {
  const safeMood = VALID_MOODS.has(mood) ? mood : 'welcome';
  const compact = Boolean(opts.compact);
  const size = Math.max(36, Math.min(200, Number(opts.size) || (compact ? 60 : 88)));
  const message = typeof opts.message === 'string' ? opts.message.trim() : '';
  const uid = `sp_${++mascotSvgSeq}`;
  const motionClass = (safeMood === 'cheer' || safeMood === 'victory') ? 'sprout-cheer' : 'sprout-bob';

  const haloColor = safeMood === 'victory' ? '#FBBF24'
    : safeMood === 'focus' ? '#60A5FA'
    : safeMood === 'cheer' ? '#FF6B4A'
    : safeMood === 'encourage' ? '#F59E0B'
    : '#34D399';

  const svg = `
    <svg width="${size}" height="${size}" viewBox="0 0 120 120" class="block shrink-0 select-none overflow-visible"
      role="img" aria-label="${esc(MOOD_LABELS[safeMood])}">
      <defs>
        <radialGradient id="${uid}_halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${haloColor}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="${haloColor}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${uid}_pot" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFE6CC" />
          <stop offset="100%" stop-color="#F7C59F" />
        </linearGradient>
        <linearGradient id="${uid}_rim" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FF8E6E" />
          <stop offset="100%" stop-color="#FF6B4A" />
        </linearGradient>
        <linearGradient id="${uid}_leafL" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#34D399" />
          <stop offset="100%" stop-color="#10B981" />
        </linearGradient>
        <linearGradient id="${uid}_leafR" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#6EE7B7" />
          <stop offset="100%" stop-color="#059669" />
        </linearGradient>
      </defs>

      <!-- Warm meadow glow -->
      <circle cx="60" cy="66" r="52" fill="url(#${uid}_halo)" />
      <!-- Soft ground shadow -->
      <ellipse cx="60" cy="109" rx="28" ry="5.5" fill="rgba(140, 92, 42, 0.16)" />

      ${buildMascotAccents(safeMood)}

      <g class="${motionClass}">
        <!-- Twin botanical emerald leaves -->
        <path d="M60 54 C60 44 60 39 60 34" fill="none" stroke="#059669" stroke-width="4.2" stroke-linecap="round" />

        <g class="sprout-leaf-l">
          <path d="M59 42 C44 41 31 32 30 20 C42 18 55 26 59 42 Z"
            fill="url(#${uid}_leafL)" stroke="#047857" stroke-width="1.6" stroke-linejoin="round" />
          <path d="M56 39 C47 34 40 28 35 23" fill="none" stroke="#A7F3D0" stroke-width="1.6" stroke-linecap="round" opacity="0.8" />
        </g>

        <g class="sprout-leaf-r">
          <path d="M61 40 C75 39 89 29 91 17 C78 15 65 24 61 40 Z"
            fill="url(#${uid}_leafR)" stroke="#047857" stroke-width="1.6" stroke-linejoin="round" />
          <path d="M64 37 C73 32 80 26 86 20" fill="none" stroke="#D1FAE5" stroke-width="1.6" stroke-linecap="round" opacity="0.85" />
        </g>

        <!-- Rich soil mound -->
        <ellipse cx="60" cy="54" rx="24" ry="5" fill="#6D4C3D" />

        <!-- Warm terracotta-cream body pot -->
        <path d="M32 58 Q30 96 42 103 Q60 108 78 103 Q90 96 88 58 Z"
          fill="url(#${uid}_pot)" stroke="#E3A57E" stroke-width="1.8" stroke-linejoin="round" />
        <!-- Pot inner highlight -->
        <path d="M38 66 Q37 86 43 96" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.45" />

        <!-- Coral collar rim -->
        <rect x="27" y="50" width="66" height="13" rx="6.5"
          fill="url(#${uid}_rim)" stroke="#E05232" stroke-width="1.5" />
        <path d="M35 54 H85" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity="0.32" />

        <!-- Expressive kawaii face -->
        ${buildMascotFace(safeMood)}
      </g>
    </svg>
  `;

  if (!message) {
    return `<div class="inline-flex items-center justify-center shrink-0" data-mascot-mood="${safeMood}">${svg}</div>`;
  }

  const badge = MOOD_BADGES[safeMood] || MOOD_BADGES.welcome;

  if (compact) {
    return `
      <div class="m-card p-3.5 flex items-center gap-3" data-mascot-mood="${safeMood}"
        style="background:linear-gradient(135deg, color-mix(in srgb, var(--brand-emerald, #10B981) 8%, var(--card)) 0%, color-mix(in srgb, var(--brand-amber, #F59E0B) 8%, var(--card)) 100%); border-color:color-mix(in srgb, var(--brand-emerald, #10B981) 24%, var(--card-border));">
        ${svg}
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-1.5">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold"
              style="background:${badge.bg}; color:${badge.fg};">${badge.text}</span>
          </div>
          <p class="text-xs font-medium text-[var(--foreground)] leading-relaxed m-0">${esc(message)}</p>
        </div>
      </div>
    `;
  }

  return `
    <div class="flex flex-col items-center text-center space-y-2.5" data-mascot-mood="${safeMood}">
      ${svg}
      <div class="px-4 py-2.5 rounded-2xl bg-[var(--card)] border border-[var(--card-border)] shadow-sm max-w-[320px]">
        <p class="text-xs font-semibold text-[var(--foreground)] leading-relaxed m-0">${esc(message)}</p>
      </div>
    </div>
  `;
}

// ==========================================================================
// Lightweight Web Audio API Micro-SFX Engine
// ==========================================================================

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    try { sharedAudioCtx.resume().catch(() => {}); } catch {}
  }
  return sharedAudioCtx;
}

function scheduleTone(ctx, { freq = 440, endFreq = null, startOffset = 0, duration = 0.08, type = 'sine', gain = 0.06 }) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.014, duration * 0.25));
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Play a crisp, non-intrusive synthesized micro-SFX.
 * Safe no-op in Node or when muted.
 */
export function playSound(type = 'tap', enabled = true, combo = 1) {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (type) {
      case 'tap':
        scheduleTone(ctx, { freq: 520, endFreq: 690, duration: 0.048, type: 'triangle', gain: 0.055 });
        break;
      case 'flip':
        scheduleTone(ctx, { freq: 340, endFreq: 590, duration: 0.085, type: 'triangle', gain: 0.05 });
        scheduleTone(ctx, { freq: 680, endFreq: 820, startOffset: 0.03, duration: 0.055, type: 'sine', gain: 0.03 });
        break;
      case 'correct':
        scheduleTone(ctx, { freq: 523.25, duration: 0.11, type: 'sine', gain: 0.075 });
        scheduleTone(ctx, { freq: 659.25, startOffset: 0.07, duration: 0.16, type: 'triangle', gain: 0.075 });
        break;
      case 'wrong':
        scheduleTone(ctx, { freq: 245, endFreq: 185, duration: 0.14, type: 'triangle', gain: 0.06 });
        break;
      case 'combo': {
        // Ascending pentatonic scale pitch with combo count (1..12)
        const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];
        const idx = Math.max(0, Math.min(pentatonic.length - 1, (Number(combo) || 1) - 1));
        const base = pentatonic[idx];
        scheduleTone(ctx, { freq: base, duration: 0.1, type: 'sine', gain: 0.07 });
        scheduleTone(ctx, { freq: base * 1.25, startOffset: 0.06, duration: 0.15, type: 'triangle', gain: 0.065 });
        break;
      }
      case 'victory': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => {
          scheduleTone(ctx, {
            freq: n,
            startOffset: i * 0.085,
            duration: i === notes.length - 1 ? 0.34 : 0.14,
            type: i % 2 === 0 ? 'sine' : 'triangle',
            gain: 0.08
          });
        });
        break;
      }
      default:
        scheduleTone(ctx, { freq: 520, endFreq: 660, duration: 0.05, type: 'triangle', gain: 0.05 });
    }
  } catch {
    // Gracefully ignore audio autoplay restrictions or unavailable Web Audio API
  }
}

// ==========================================================================
// Colorful 5-Color Confetti Particle Celebration
// ==========================================================================

const CONFETTI_COLORS = ['#FF6B4A', '#10B981', '#2563EB', '#F59E0B', '#7C3AED'];

export function launchConfetti(opts = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const count = Math.max(12, Math.min(80, Number(opts.count) || 38));
    const colors = Array.isArray(opts.colors) && opts.colors.length > 0 ? opts.colors : CONFETTI_COLORS;
    const duration = Math.max(900, Math.min(3200, Number(opts.duration) || 1650));

    const layer = document.createElement('div');
    layer.className = 'lexi-confetti-layer';
    layer.setAttribute('aria-hidden', 'true');

    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      piece.className = 'lexi-confetti-piece';
      const x = (Math.random() * 94 + 3).toFixed(1);
      const dx = ((Math.random() - 0.5) * 140).toFixed(0);
      const rot = (Math.random() * 540 + 180) * (Math.random() > 0.5 ? 1 : -1);
      const delay = Math.round(Math.random() * 280);
      const dur = Math.round(duration * (0.78 + Math.random() * 0.38));
      const isCircle = i % 5 === 0;
      const w = isCircle ? 9 : Math.round(7 + Math.random() * 5);
      const h = isCircle ? 9 : Math.round(11 + Math.random() * 7);
      const color = colors[i % colors.length];

      piece.style.setProperty('--x', `${x}%`);
      piece.style.setProperty('--dx', `${dx}px`);
      piece.style.setProperty('--rot', `${rot.toFixed(0)}deg`);
      piece.style.setProperty('--delay', `${delay}ms`);
      piece.style.setProperty('--dur', `${dur}ms`);
      piece.style.setProperty('--w', `${w}px`);
      piece.style.setProperty('--h', `${h}px`);
      piece.style.setProperty('--r', isCircle ? '999px' : '3px');
      piece.style.setProperty('--c', color);
      frag.appendChild(piece);
    }

    layer.appendChild(frag);
    document.body.appendChild(layer);

    window.setTimeout(() => {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }, duration + 750);
  } catch {
    // Safe no-op if DOM is unavailable
  }
}

// ==========================================================================
// App Store–Quality 3-Screen Minimal Onboarding
// ==========================================================================

function renderOnboardingSlide(step) {
  if (step === 0) {
    return `
      <div class="anim-card flex flex-col items-center text-center space-y-5">
        ${renderMascot('welcome', { size: 118 })}
        <div class="space-y-2 max-w-[330px]">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
            style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 14%, var(--card)); color:var(--brand-emerald, #10B981);">
            🌱 词根生长花园
          </span>
          <h1 class="text-2xl font-extrabold tracking-tight text-[var(--foreground)] m-0 leading-snug">
            记 1 个词根<br />长出整片高阶词汇森林
          </h1>
          <p class="text-sm text-[var(--muted-foreground)] leading-relaxed m-0">
            告别孤立死记硬背，用三色词素积木一眼拆透难词逻辑，让陌生词自动归队。
          </p>
        </div>

        <!-- Botanical Root Formula Showcase -->
        <div class="m-card w-full p-4 space-y-3 text-left"
          style="background:linear-gradient(180deg, color-mix(in srgb, var(--brand-emerald, #10B981) 6%, var(--card)) 0%, var(--card) 100%);">
          <div class="flex items-center justify-center gap-1.5 flex-wrap">
            <div class="morph-block is-prefix">
              <span class="morph-role">前缀</span>
              <span class="text-sm font-mono font-bold text-[var(--foreground)]">intro-</span>
              <span class="text-xs text-[var(--muted-foreground)]">向内</span>
            </div>
            <span class="text-xs font-bold text-[var(--muted-foreground)]">+</span>
            <div class="morph-block is-root">
              <span class="morph-role">词根</span>
              <span class="text-sm font-mono font-bold text-[var(--foreground)]">spect</span>
              <span class="text-xs text-[var(--muted-foreground)]">看 · 观察</span>
            </div>
            <span class="text-xs font-bold text-[var(--muted-foreground)]">+</span>
            <div class="morph-block is-suffix">
              <span class="morph-role">后缀</span>
              <span class="text-sm font-mono font-bold text-[var(--foreground)]">-ion</span>
              <span class="text-xs text-[var(--muted-foreground)]">名词</span>
            </div>
          </div>
          <div class="flex items-center justify-between pt-2.5 border-t border-[var(--card-border)] text-xs">
            <span class="font-mono font-bold text-[var(--foreground)]">introspection · 内省反思</span>
            <span class="px-2 py-0.5 rounded-full font-semibold"
              style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 14%, var(--card)); color:var(--brand-emerald, #10B981);">
              同族 +8 词
            </span>
          </div>
        </div>
      </div>
    `;
  }

  if (step === 1) {
    return `
      <div class="anim-card flex flex-col items-center text-center space-y-5">
        ${renderMascot('focus', { size: 112 })}
        <div class="space-y-2 max-w-[330px]">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
            style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 14%, var(--card)); color:var(--brand-cobalt, #2563EB);">
            🎧 语境输入 × AI 开口实战
          </span>
          <h1 class="text-2xl font-extrabold tracking-tight text-[var(--foreground)] m-0 leading-snug">
            外刊精读、口语陪练<br />与专属磨耳朵电台
          </h1>
          <p class="text-sm text-[var(--muted-foreground)] leading-relaxed m-0">
            粘贴任意英文文章自动提纯词根与地道 Chunk，再通过 AI 对话与故事播客真正用出来。
          </p>
        </div>

        <!-- 3-Feature Vibrant Bento Preview -->
        <div class="w-full space-y-2.5 text-left">
          <div class="m-card p-3.5 flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center"
              style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 14%, var(--card)); color:var(--brand-cobalt, #2563EB);">
              ${ICONS.wand}
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-[var(--foreground)]">真实外刊一键精读</div>
              <div class="text-xs text-[var(--muted-foreground)]">荧光高亮 C1 难词与母语语块，支持双语对照</div>
            </div>
          </div>
          <div class="m-card p-3.5 flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center"
              style="background:color-mix(in srgb, var(--brand-violet, #7C3AED) 14%, var(--card)); color:var(--brand-violet, #7C3AED);">
              ${ICONS.mic}
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-[var(--foreground)]">AI 场景口语陪练</div>
              <div class="text-xs text-[var(--muted-foreground)]">带目标词汇实战对话，实时纠音与地道升级</div>
            </div>
          </div>
          <div class="m-card p-3.5 flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center"
              style="background:color-mix(in srgb, var(--brand-amber, #F59E0B) 16%, var(--card)); color:var(--brand-amber, #F59E0B);">
              ${ICONS.headphones}
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-[var(--foreground)]">AI 磨耳朵故事电台</div>
              <div class="text-xs text-[var(--muted-foreground)]">把你的生词编成连贯播客故事，通勤也能沉浸复现</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="anim-card flex flex-col items-center text-center space-y-5">
      ${renderMascot('victory', { size: 118 })}
      <div class="space-y-2 max-w-[330px]">
        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
          style="background:color-mix(in srgb, var(--brand-coral, #FF6B4A) 14%, var(--card)); color:var(--brand-coral, #FF6B4A);">
          ✨ 科学 FSRS × 痛点视觉助记
        </span>
        <h1 class="text-2xl font-extrabold tracking-tight text-[var(--foreground)] m-0 leading-snug">
          在遗忘前精准拉回<br />痛点瞬间生成视觉助记图
        </h1>
        <p class="text-sm text-[var(--muted-foreground)] leading-relaxed m-0">
          FSRS 记忆曲线预测临界遗忘时刻，答错自动触发 AI 意象画作，把顽固难词一次锁进长期记忆。
        </p>
      </div>

      <!-- Mini FSRS Curve + Pain-Point Visual Card -->
      <div class="m-card w-full p-4 space-y-3 text-left">
        <div class="flex items-center justify-between text-xs">
          <span class="font-bold text-[var(--foreground)]">FSRS 记忆保留曲线</span>
          <span class="px-2.5 py-0.5 rounded-full font-bold"
            style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 14%, var(--card)); color:var(--brand-emerald, #10B981);">
            稳定度翻倍 ↑
          </span>
        </div>
        <svg class="w-full h-20 block" viewBox="0 0 300 80" role="img" aria-label="FSRS 记忆巩固曲线示意图">
          <line x1="12" y1="54" x2="288" y2="54" stroke="var(--brand-coral, #FF6B4A)" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.55" />
          <text x="286" y="49" text-anchor="end" font-size="12" font-weight="700" fill="var(--brand-coral, #FF6B4A)">80% 抢救线</text>
          <path d="M16 18 Q58 26 96 54 L104 16 Q168 22 204 42 L212 14 Q252 18 286 26"
            fill="none" stroke="var(--brand-emerald, #10B981)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="96" cy="54" r="5" fill="var(--brand-coral, #FF6B4A)" stroke="#FFFFFF" stroke-width="2" />
          <circle cx="204" cy="42" r="5" fill="var(--brand-amber, #F59E0B)" stroke="#FFFFFF" stroke-width="2" />
          <circle cx="286" cy="26" r="5" fill="var(--brand-emerald, #10B981)" stroke="#FFFFFF" stroke-width="2" />
        </svg>
        <div class="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <span class="inline-flex items-center gap-1 font-semibold" style="color:var(--brand-coral, #FF6B4A);">${ICONS.image} 遗忘自动生图</span>
          <span>·</span>
          <span class="inline-flex items-center gap-1 font-semibold" style="color:var(--brand-cobalt, #2563EB);">${ICONS.shield} 连胜冻保护盾</span>
        </div>
      </div>
    </div>
  `;
}

export function renderOnboarding(ctx) {
  const step = Math.max(0, Math.min(2, Number(ctx?.ui?.onboardingStep) || 0));

  return `
    <div class="mobile-shell min-h-screen flex flex-col justify-between px-5 pt-safe pb-safe relative overflow-hidden"
      style="background-image: var(--hero-wash);">
      <!-- Top Bar -->
      <div class="flex items-center justify-between pt-3 pb-2 relative z-10">
        <div class="inline-flex items-center gap-2">
          <span class="w-8 h-8 rounded-2xl flex items-center justify-center text-sm font-black shadow-sm"
            style="background:linear-gradient(135deg, var(--brand-emerald, #10B981), var(--brand-coral, #FF6B4A)); color:#FFFFFF;">
            🌱
          </span>
          <span class="text-sm font-extrabold tracking-tight text-[var(--foreground)]">LexiRoot AI</span>
        </div>
        <button type="button" data-action="onboarding-skip"
          class="m-tap px-3 py-2 rounded-full text-xs font-bold text-[var(--muted-foreground)] inline-flex items-center justify-center">
          跳过
        </button>
      </div>

      <!-- Center Slide Content -->
      <div class="flex-1 flex flex-col justify-center py-4 relative z-10">
        ${renderOnboardingSlide(step)}
      </div>

      <!-- Footer Dots & Tactile 3D Navigation -->
      <div class="space-y-4 pb-5 pt-2 relative z-10">
        <!-- Progress Dots -->
        <div class="flex items-center justify-center gap-2" role="tablist" aria-label="引导步骤">
          ${[0, 1, 2].map(i => `
            <button type="button" data-action="onboarding-step" data-step="${i}"
              role="tab" aria-selected="${i === step ? 'true' : 'false'}" aria-label="第 ${i + 1} 页"
              class="m-tap inline-flex items-center justify-center px-1.5 bg-transparent border-0">
              <span class="block h-2.5 rounded-full transition-all"
                style="width:${i === step ? '28px' : '10px'}; background:${i === step ? 'var(--primary)' : 'var(--border)'};"></span>
            </button>
          `).join('')}
        </div>

        <!-- Primary Action Row -->
        <div class="flex items-center gap-3">
          ${step > 0 ? `
            <button type="button" data-action="onboarding-prev"
              class="btn-3d btn-3d-soft px-4 py-3.5 text-sm shrink-0" aria-label="上一步">
              ${ICONS.chevLeft}
              <span>上一步</span>
            </button>
          ` : ''}
          ${step < 2 ? `
            <button type="button" data-action="onboarding-next"
              class="btn-3d btn-3d-coral flex-1 py-3.5 px-5 text-sm">
              <span>继续探索</span>
              ${ICONS.chevRight}
            </button>
          ` : `
            <button type="button" data-action="onboarding-finish"
              class="btn-3d btn-3d-emerald flex-1 py-3.5 px-5 text-sm">
              ${ICONS.sparkles}
              <span>开启词根生长之旅</span>
            </button>
          `}
        </div>
      </div>
    </div>
  `;
}

export function handleOnboardingAction(act, el, ctx) {
  if (!ctx || !ctx.state || !ctx.ui) return false;

  const soundOn = ctx.state.settings?.soundEnabled !== false;
  const triggerSound = (type) => {
    if (typeof ctx.playSound === 'function') ctx.playSound(type);
    else playSound(type, soundOn);
  };

  switch (act) {
    case 'onboarding-next': {
      ctx.ui.onboardingStep = Math.min(2, (Number(ctx.ui.onboardingStep) || 0) + 1);
      triggerSound('tap');
      ctx.render?.();
      return true;
    }
    case 'onboarding-prev': {
      ctx.ui.onboardingStep = Math.max(0, (Number(ctx.ui.onboardingStep) || 0) - 1);
      triggerSound('tap');
      ctx.render?.();
      return true;
    }
    case 'onboarding-step': {
      const target = Number(el?.dataset?.step);
      ctx.ui.onboardingStep = Number.isFinite(target) ? Math.max(0, Math.min(2, target)) : 0;
      triggerSound('tap');
      ctx.render?.();
      return true;
    }
    case 'onboarding-skip': {
      ctx.state.onboardingDone = true;
      ctx.ui.onboardingStep = 0;
      ctx.saveState?.();
      triggerSound('tap');
      ctx.render?.();
      return true;
    }
    case 'onboarding-finish': {
      ctx.state.onboardingDone = true;
      ctx.ui.onboardingStep = 0;
      ctx.saveState?.();
      triggerSound('victory');
      if (typeof ctx.launchConfetti === 'function') ctx.launchConfetti();
      else launchConfetti();
      ctx.showToast?.('🌱 欢迎来到 LexiRoot AI 词根花园！');
      ctx.render?.();
      return true;
    }
    default:
      return false;
  }
}

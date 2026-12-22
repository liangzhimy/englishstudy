// Botanical Etymology Growth Tree & Unified Knowledge Garden Tab ("树" — Iceberg Architecture)
import { ICONS } from '../core/icons.js';
import { esc, getWordsForRoot, getCachedImage, normalizeWord } from '../core/store.js';
import { computeRetention } from '../core/srs-fsrs.js';
import { renderCurveTab } from './curve-view.js';

const DEFAULT_CHUNK_REGISTERS = ['全部', '学术写作', '深度阅读', '商务职场'];

// Strict v3 Morpheme Color Palette: Prefix=Amber, Root=Emerald, Suffix=Cobalt
const MORPHEME_PALETTE = {
  prefix: {
    label: '前缀',
    hex: '#F59E0B',
    color: 'var(--chart-3, #F59E0B)',
    bg: 'color-mix(in srgb, #F59E0B 14%, var(--card))',
    border: 'color-mix(in srgb, #F59E0B 46%, var(--border))',
    text: '#B45309'
  },
  root: {
    label: '词根',
    hex: '#10B981',
    color: 'var(--chart-2, #10B981)',
    bg: 'color-mix(in srgb, #10B981 15%, var(--card))',
    border: 'color-mix(in srgb, #10B981 55%, var(--border))',
    text: '#047857'
  },
  suffix: {
    label: '后缀',
    hex: '#2563EB',
    color: 'var(--chart-1, #2563EB)',
    bg: 'color-mix(in srgb, #2563EB 13%, var(--card))',
    border: 'color-mix(in srgb, #2563EB 44%, var(--border))',
    text: '#1D4ED8'
  }
};

// Rainbow Register Theme Palette for Chunk Flip Cards
const RAINBOW_THEMES = {
  cobalt: {
    accent: '#2563EB',
    accent2: '#3B82F6',
    softBg: 'color-mix(in srgb, #2563EB 10%, var(--card))',
    pillBg: 'color-mix(in srgb, #2563EB 14%, var(--card))',
    border: 'color-mix(in srgb, #2563EB 34%, var(--border))',
    icon: '📘',
    hint: '正式学术 · 严谨论证'
  },
  emerald: {
    accent: '#10B981',
    accent2: '#059669',
    softBg: 'color-mix(in srgb, #10B981 10%, var(--card))',
    pillBg: 'color-mix(in srgb, #10B981 14%, var(--card))',
    border: 'color-mix(in srgb, #10B981 36%, var(--border))',
    icon: '💼',
    hint: '商务沟通 · 精准表达'
  },
  coral: {
    accent: '#FF6B4A',
    accent2: '#F97316',
    softBg: 'color-mix(in srgb, #FF6B4A 10%, var(--card))',
    pillBg: 'color-mix(in srgb, #FF6B4A 14%, var(--card))',
    border: 'color-mix(in srgb, #FF6B4A 36%, var(--border))',
    icon: '🗞️',
    hint: '外刊精读 · 地道评述'
  },
  violet: {
    accent: '#7C3AED',
    accent2: '#8B5CF6',
    softBg: 'color-mix(in srgb, #7C3AED 10%, var(--card))',
    pillBg: 'color-mix(in srgb, #7C3AED 14%, var(--card))',
    border: 'color-mix(in srgb, #7C3AED 36%, var(--border))',
    icon: '🧠',
    hint: '逻辑思辨 · 观点转折'
  },
  amber: {
    accent: '#F59E0B',
    accent2: '#D97706',
    softBg: 'color-mix(in srgb, #F59E0B 11%, var(--card))',
    pillBg: 'color-mix(in srgb, #F59E0B 16%, var(--card))',
    border: 'color-mix(in srgb, #F59E0B 38%, var(--border))',
    icon: '✨',
    hint: '高阶地道 · 母语直觉'
  }
};

const RAINBOW_FALLBACK_LIST = [
  RAINBOW_THEMES.cobalt,
  RAINBOW_THEMES.emerald,
  RAINBOW_THEMES.coral,
  RAINBOW_THEMES.violet,
  RAINBOW_THEMES.amber
];

function getRegisterTheme(register = '') {
  const r = String(register || '').trim();
  if (/学术|论文|科研|writing/i.test(r)) return RAINBOW_THEMES.cobalt;
  if (/商务|职场|工作|谈判|business/i.test(r)) return RAINBOW_THEMES.emerald;
  if (/外刊|评论|阅读|新闻|editorial|reading/i.test(r)) return RAINBOW_THEMES.coral;
  if (/论证|逻辑|思辨|辩论|logic/i.test(r)) return RAINBOW_THEMES.violet;
  if (/高阶|地道|口语|进阶|idiom|native/i.test(r)) return RAINBOW_THEMES.amber;
  let hash = 0;
  for (let i = 0; i < r.length; i++) hash = (hash * 31 + r.charCodeAt(i)) >>> 0;
  return RAINBOW_FALLBACK_LIST[hash % RAINBOW_FALLBACK_LIST.length];
}

function getGrowthStage(w) {
  if (!w || !w.inDeck || (w.reps || 0) === 0) {
    return {
      key: 'seed',
      emoji: '🌰',
      label: '种子',
      badge: '🌰 种子',
      color: '#B45309',
      accent: '#F59E0B',
      bg: 'color-mix(in srgb, #F59E0B 13%, var(--content))',
      border: 'color-mix(in srgb, #F59E0B 35%, var(--border))',
      nodeFill: '#F59E0B'
    };
  }
  const stab = Number(w.stability) || 0;
  if (stab < 3) {
    return {
      key: 'sprout',
      emoji: '🌱',
      label: '嫩芽',
      badge: '🌱 嫩芽',
      color: '#059669',
      accent: '#34D399',
      bg: 'color-mix(in srgb, #10B981 15%, var(--card))',
      border: 'color-mix(in srgb, #10B981 42%, var(--border))',
      nodeFill: '#34D399'
    };
  }
  if (stab < 14) {
    return {
      key: 'bloom',
      emoji: '🌸',
      label: '开花',
      badge: '🌸 开花',
      color: '#7C3AED',
      accent: '#FF6B4A',
      bg: 'linear-gradient(135deg, color-mix(in srgb, #7C3AED 14%, var(--card)), color-mix(in srgb, #FF6B4A 12%, var(--card)))',
      border: 'color-mix(in srgb, #7C3AED 40%, var(--border))',
      nodeFill: '#7C3AED'
    };
  }
  return {
    key: 'fruit',
    emoji: '🍎',
    label: '硕果',
    badge: '🍎 硕果',
    color: '#047857',
    accent: '#F59E0B',
    bg: 'linear-gradient(135deg, color-mix(in srgb, #10B981 18%, var(--card)), color-mix(in srgb, #F59E0B 16%, var(--card)))',
    border: 'color-mix(in srgb, #10B981 55%, #F59E0B)',
    nodeFill: '#10B981'
  };
}

function classifyMorphemePart(part, idx, rootIdx) {
  if (part.root || part.role === 'root') return 'root';
  if (part.role === 'prefix') return 'prefix';
  if (part.role === 'suffix') return 'suffix';
  const token = String(part.t || '').trim();
  if (rootIdx >= 0) return idx < rootIdx ? 'prefix' : 'suffix';
  if (token.endsWith('-') && !token.startsWith('-')) return 'prefix';
  if (token.startsWith('-')) return 'suffix';
  return 'root';
}

function getMorphemeParts(w, curRoot) {
  if (Array.isArray(w?.parts) && w.parts.length > 0) {
    return w.parts;
  }
  const formula = String(w?.formula || '').trim();
  if (formula.includes('+')) {
    const rawSegs = formula.split('+').map(s => s.trim()).filter(Boolean);
    const rootHint = String(curRoot?.id || '').toLowerCase();
    return rawSegs.map((seg, idx) => {
      const m = seg.match(/^([^\s(（]+)\s*[（(]([^)）]+)[)）]?/);
      const t = m ? m[1].trim() : seg;
      const gloss = m ? m[2].trim() : '';
      const cleanT = t.replace(/-/g, '').toLowerCase();
      const isRoot = Boolean(
        (rootHint && cleanT.includes(rootHint)) ||
        (!t.startsWith('-') && !t.endsWith('-')) ||
        (rawSegs.length === 1 && idx === 0)
      );
      return { t, m: gloss, root: isRoot };
    });
  }
  return [{ t: w?.word || '', m: '', root: true }];
}

function renderMorphemePills(w, curRoot) {
  const parts = getMorphemeParts(w, curRoot);
  const rootIdx = parts.findIndex(p => p.root || p.role === 'root');

  return `
    <div class="flex flex-wrap items-center gap-1.5">
      ${parts.map((p, idx) => {
        const roleKey = classifyMorphemePart(p, idx, rootIdx);
        const pal = MORPHEME_PALETTE[roleKey];
        return `
          ${idx > 0 ? '<span class="text-xs font-bold text-[var(--muted-foreground)] select-none" aria-hidden="true">+</span>' : ''}
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs border leading-snug"
            style="background:${pal.bg}; border-color:${pal.border};">
            <span class="font-mono font-bold" style="color:${pal.hex};">${esc(p.t)}</span>
            ${p.m ? `<span class="text-[var(--muted-foreground)] font-medium">${esc(p.m)}</span>` : ''}
          </span>
        `;
      }).join('')}
    </div>
  `;
}

function getSelectedRoot(state, ui) {
  const roots = Object.values(state.rootsDb || {});
  if (!roots.length) return null;
  return state.rootsDb[ui.selectedRootId] || roots[0];
}

function rootMatchesQuery(root, qLower) {
  if (!qLower) return true;
  if ((root.id || '').toLowerCase().includes(qLower)) return true;
  if ((root.root || '').toLowerCase().includes(qLower)) return true;
  if ((root.meaning || '').toLowerCase().includes(qLower)) return true;
  if ((root.metaphor || '').toLowerCase().includes(qLower)) return true;
  const words = getWordsForRoot(root.id);
  return words.some(w =>
    (w.word || '').toLowerCase().includes(qLower) ||
    (w.zh || '').toLowerCase().includes(qLower) ||
    (w.formula || '').toLowerCase().includes(qLower)
  );
}

function wordMatchesQuery(w, qLower) {
  if (!qLower) return true;
  return (
    (w.word || '').toLowerCase().includes(qLower) ||
    (w.zh || '').toLowerCase().includes(qLower) ||
    (w.formula || '').toLowerCase().includes(qLower) ||
    (w.en || '').toLowerCase().includes(qLower)
  );
}

async function expandRootWithAi(ctx) {
  const { state, ui, aiStatus, showToast, saveState, render } = ctx;
  const inputEl = document.getElementById('m-root-query');
  const q = (inputEl ? inputEl.value : ui.rootQuery || '').trim();
  ui.rootQuery = q;

  if (!q) {
    showToast('请输入单词或词根，如 -tract- 或 perspective');
    return;
  }

  if (!aiStatus.online) {
    const norm = normalizeWord(q);
    const qLower = q.toLowerCase();
    const localRoot = Object.values(state.rootsDb).find(r =>
      r.id === norm ||
      (r.root || '').toLowerCase().includes(norm || qLower) ||
      (r.meaning || '').toLowerCase().includes(qLower) ||
      (r.derivatives || []).some(d => d.toLowerCase() === norm || d.toLowerCase().includes(qLower))
    );
    if (localRoot) {
      ui.selectedRootId = localRoot.id;
      ui.rootQuery = '';
      showToast(`已定位内置词根「${localRoot.root}」`);
      render();
    } else {
      showToast('当前离线，请连接 AI 后端以动态扩展新词根树');
    }
    return;
  }

  aiStatus.busyMsg = `AI 正在为「${q}」构建词根记忆树…`;
  render();

  try {
    const res = await ctx.apiPost('/api/ai/expand-root', { query: q });
    const rootObj = res?.root;
    if (!rootObj || (!rootObj.id && !rootObj.root)) {
      throw new Error('AI 返回的词根结构不完整');
    }

    const rootId = normalizeWord(rootObj.id || rootObj.root || q) || ('root_' + Date.now().toString(36));
    const existing = state.rootsDb[rootId] || { derivatives: [] };
    const derivSet = new Set(existing.derivatives || []);
    const incomingWords = Array.isArray(res.words) ? res.words : [];

    incomingWords.forEach(w => {
      if (!w || !w.word) return;
      const wk = String(w.word).trim().toLowerCase();
      if (!wk) return;
      const enriched = { ...w, word: wk, rootId };
      state.wordsDb[wk] = { ...(state.wordsDb[wk] || {}), ...enriched };
      if (state.deckWords[wk]) {
        state.deckWords[wk] = { ...enriched, ...state.deckWords[wk], rootId: state.deckWords[wk].rootId || rootId };
      }
      derivSet.add(wk);
    });

    state.rootsDb[rootId] = {
      ...existing,
      ...rootObj,
      id: rootId,
      derivatives: Array.from(derivSet)
    };

    ui.selectedRootId = rootId;
    ui.rootQuery = '';
    saveState();
    ctx.playSound?.('correct');
    showToast(`已生成「${state.rootsDb[rootId].root || rootId}」词根树（${derivSet.size} 词）`);
  } catch (err) {
    showToast(`词根联想失败：${err.message}`);
  } finally {
    aiStatus.busyMsg = '';
    render();
  }
}

async function expandChunkWithAi(ctx) {
  const { state, ui, aiStatus, showToast, saveState, render } = ctx;
  const inputEl = document.getElementById('m-chunk-query');
  const q = (inputEl ? inputEl.value : ui.chunkQuery || '').trim();
  ui.chunkQuery = q;

  if (!q) {
    showToast('请输入英文词组或中文表达，如 shed light on');
    return;
  }

  if (!aiStatus.online) {
    const qLower = q.toLowerCase();
    const localChunk = (state.chunksDb || []).find(c =>
      (c.phrase || '').toLowerCase().includes(qLower) || (c.zh || '').includes(q)
    );
    if (localChunk) {
      ui.chunkQuery = '';
      ui.sheet = { type: 'chunk', chunkObj: localChunk };
      showToast(`已定位内置 Chunk「${localChunk.phrase}」`);
      render();
    } else {
      showToast('当前离线，请连接 AI 后端以动态生成 Chunk 词组簇');
    }
    return;
  }

  aiStatus.busyMsg = `AI 正在为「${q}」拓展同义/反义 Chunk 词组簇…`;
  render();

  try {
    const res = await ctx.apiPost('/api/ai/expand-chunk', { query: q });
    const raw = res?.chunk || (res?.phrase ? res : null);
    if (!raw || !raw.phrase) {
      throw new Error('AI 返回的 Chunk 结构不完整');
    }

    const phrase = String(raw.phrase).trim();
    const id = raw.id || ('chunk_' + normalizeWord(phrase).slice(0, 14) + '_' + Date.now().toString(36));
    const chunkObj = {
      id,
      phrase,
      zh: raw.zh || '',
      register: raw.register || '学术写作',
      example: raw.example || '',
      exampleZh: raw.exampleZh || '',
      synonyms: Array.isArray(raw.synonyms) ? raw.synonyms : [],
      antonyms: Array.isArray(raw.antonyms) ? raw.antonyms : [],
      cousins: Array.isArray(raw.cousins) ? raw.cousins : []
    };

    const existingIdx = state.chunksDb.findIndex(c => (c.phrase || '').toLowerCase() === phrase.toLowerCase());
    let targetChunk = chunkObj;
    if (existingIdx >= 0) {
      targetChunk = { ...state.chunksDb[existingIdx], ...chunkObj, id: state.chunksDb[existingIdx].id };
      state.chunksDb[existingIdx] = targetChunk;
    } else {
      state.chunksDb.unshift(chunkObj);
    }

    ui.chunkQuery = '';
    ui.chunkReg = '全部';
    ui.sheet = { type: 'chunk', chunkObj: targetChunk };
    saveState();
    ctx.playSound?.('correct');
    showToast(`已生成「${targetChunk.phrase}」Chunk 词组簇`);
  } catch (err) {
    showToast(`Chunk 联想失败：${err.message}`);
  } finally {
    aiStatus.busyMsg = '';
    render();
  }
}

function addRootFamilyToDeck(rootId, ctx) {
  const { state, saveState, showToast, render } = ctx;
  const root = state.rootsDb[rootId];
  if (!root) return;
  const words = getWordsForRoot(rootId);
  const now = Date.now();
  let added = 0;

  words.forEach(w => {
    if (!state.deckWords[w.word]) {
      const base = state.wordsDb[w.word] || w;
      state.deckWords[w.word] = {
        ...base,
        reps: 0,
        stability: 0.6,
        difficulty: 5.2,
        ease: 2.5,
        lastReviewed: now,
        nextReview: now,
        lapses: 0
      };
      added++;
    }
  });

  if (added > 0) {
    saveState();
    ctx.playSound?.('correct');
    showToast(`已将「${root.root}」其余 ${added} 个衍生词种入复习花园`);
    render();
  } else {
    showToast(`「${root.root}」全族 ${words.length} 词均已在复习库中`);
  }
}

function renderRootGardenProgress(words) {
  const total = words.length;
  const counts = { seed: 0, sprout: 0, bloom: 0, fruit: 0 };
  words.forEach(w => {
    counts[getGrowthStage(w).key]++;
  });

  const sproutedPlus = counts.sprout + counts.bloom + counts.fruit;
  const growthScore = total > 0
    ? Math.round(((counts.sprout * 0.35 + counts.bloom * 0.72 + counts.fruit * 1.0) / total) * 100)
    : 0;

  const pctFruit = total > 0 ? (counts.fruit / total) * 100 : 0;
  const pctBloom = total > 0 ? (counts.bloom / total) * 100 : 0;
  const pctSprout = total > 0 ? (counts.sprout / total) * 100 : 0;
  const pctSeed = total > 0 ? (counts.seed / total) * 100 : 0;

  return `
    <div class="rounded-2xl p-3 border space-y-2.5"
      style="background:linear-gradient(135deg, color-mix(in srgb, #10B981 9%, var(--card)), color-mix(in srgb, #F59E0B 6%, var(--card))); border-color:color-mix(in srgb, #10B981 28%, var(--border));">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold inline-flex items-center gap-1.5" style="color:#059669;">
          <span>🌿</span><span>词根花园成长进度</span>
        </span>
        <span class="text-xs font-extrabold tabular-nums px-2 py-0.5 rounded-full"
          style="background:color-mix(in srgb, #10B981 16%, var(--card)); color:#047857;">
          生长度 ${growthScore}% · ${sproutedPlus}/${total} 已发芽
        </span>
      </div>

      <!-- Segmented Botanical Growth Progress Bar -->
      <div class="w-full h-2.5 rounded-full bg-[var(--content)] overflow-hidden flex gap-0.5 p-0.5">
        ${pctFruit > 0 ? `<div class="h-full rounded-full transition-all" style="width:${pctFruit.toFixed(1)}%; background:linear-gradient(90deg, #059669, #F59E0B);" title="硕果 ${counts.fruit}"></div>` : ''}
        ${pctBloom > 0 ? `<div class="h-full rounded-full transition-all" style="width:${pctBloom.toFixed(1)}%; background:linear-gradient(90deg, #7C3AED, #FF6B4A);" title="开花 ${counts.bloom}"></div>` : ''}
        ${pctSprout > 0 ? `<div class="h-full rounded-full transition-all" style="width:${pctSprout.toFixed(1)}%; background:#34D399;" title="嫩芽 ${counts.sprout}"></div>` : ''}
        ${pctSeed > 0 ? `<div class="h-full rounded-full transition-all" style="width:${pctSeed.toFixed(1)}%; background:color-mix(in srgb, #F59E0B 45%, var(--border));" title="种子 ${counts.seed}"></div>` : ''}
      </div>

      <!-- Stage Breakdown Counters -->
      <div class="grid grid-cols-4 gap-1.5 text-center">
        <div class="rounded-xl py-1 px-1 bg-[var(--card)]/80 border border-[var(--card-border)]">
          <div class="text-xs font-bold tabular-nums" style="color:#B45309;">🌰 ${counts.seed}</div>
          <div class="text-xs text-[var(--muted-foreground)]">种子</div>
        </div>
        <div class="rounded-xl py-1 px-1 bg-[var(--card)]/80 border border-[var(--card-border)]">
          <div class="text-xs font-bold tabular-nums" style="color:#059669;">🌱 ${counts.sprout}</div>
          <div class="text-xs text-[var(--muted-foreground)]">嫩芽</div>
        </div>
        <div class="rounded-xl py-1 px-1 bg-[var(--card)]/80 border border-[var(--card-border)]">
          <div class="text-xs font-bold tabular-nums" style="color:#7C3AED;">🌸 ${counts.bloom}</div>
          <div class="text-xs text-[var(--muted-foreground)]">开花</div>
        </div>
        <div class="rounded-xl py-1 px-1 bg-[var(--card)]/80 border border-[var(--card-border)]">
          <div class="text-xs font-bold tabular-nums" style="color:#047857;">🍎 ${counts.fruit}</div>
          <div class="text-xs text-[var(--muted-foreground)]">硕果</div>
        </div>
      </div>
    </div>
  `;
}

function renderBotanicalGrowthTree(cur, words, allFamilyCount, queryStr) {
  return `
    <section class="m-card p-4 space-y-3.5 overflow-hidden">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <span>🌳</span><span>彩色词源生长树</span>
          </h3>
          <p class="text-xs text-[var(--muted-foreground)] m-0">点击任意衍生词节点精析词根与例句</p>
        </div>
        <span class="px-2.5 py-1 rounded-full text-xs font-bold tabular-nums shrink-0"
          style="background:color-mix(in srgb, #10B981 14%, var(--card)); color:#059669;">
          ${words.length}${queryStr ? `/${allFamilyCount}` : ''} 枝芽
        </span>
      </div>

      <!-- Botanical Emerald Root Canopy Hub -->
      <div class="relative rounded-2xl p-3.5 border overflow-hidden"
        style="background:linear-gradient(135deg, color-mix(in srgb, #10B981 18%, var(--card)) 0%, color-mix(in srgb, #059669 10%, var(--card)) 60%, color-mix(in srgb, #F59E0B 10%, var(--card)) 100%); border-color:color-mix(in srgb, #10B981 48%, var(--border));">
        <!-- Decorative Botanical Leaf SVG Watermark -->
        <svg class="absolute -right-2 -top-2 w-24 h-24 opacity-20 pointer-events-none" viewBox="0 0 96 96" aria-hidden="true">
          <path d="M18 82 C26 46, 52 24, 84 14 C78 48, 56 72, 18 82 Z" fill="#10B981" />
          <path d="M18 82 C38 60, 58 40, 84 14" fill="none" stroke="#047857" stroke-width="2.5" stroke-linecap="round" />
          <path d="M44 56 C40 42, 46 30, 56 24" fill="none" stroke="#047857" stroke-width="1.8" stroke-linecap="round" />
          <path d="M52 48 C62 50, 70 46, 76 38" fill="none" stroke="#047857" stroke-width="1.8" stroke-linecap="round" />
        </svg>

        <div class="relative flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl shrink-0 flex items-center justify-center shadow-sm"
            style="background:linear-gradient(135deg, #10B981, #059669); color:#ffffff;">
            <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 22v-9" />
              <path d="M12 13C12 8 16 4 21 4c0 5-4 9-9 9Z" />
              <path d="M12 16C12 11.5 8.5 8 4 8c0 4.5 3.5 8 8 8Z" />
            </svg>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-mono text-base font-extrabold tracking-tight text-[var(--foreground)]">${esc(cur.root)}</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-bold"
                style="background:color-mix(in srgb, #10B981 20%, var(--card)); color:#047857;">
                ${esc(cur.meaning || '核心词根')}
              </span>
            </div>
            <div class="text-xs text-[var(--muted-foreground)] mt-0.5 truncate">
              ${esc(cur.origin || '拉丁 / 希腊核心词源主干')}
            </div>
          </div>
        </div>
      </div>

      <!-- Vertical Lush Emerald Trunk + Botanical Derivative Nodes -->
      ${words.length > 0 ? `
        <div class="relative pl-1">
          <!-- Continuous Lush Emerald Main Trunk Spine -->
          <div class="absolute left-[18px] top-0 bottom-6 w-[3px] rounded-full"
            style="background:linear-gradient(180deg, #10B981 0%, #34D399 65%, color-mix(in srgb, #10B981 35%, var(--border)) 100%);"
            aria-hidden="true"></div>

          <div class="space-y-3">
            ${words.map((w) => {
              const hasImg = Boolean(getCachedImage('word', w.word));
              const ret = w.inDeck ? computeRetention(w) : null;
              const isUrgent = w.inDeck && ret < 0.80;
              const stage = getGrowthStage(w);
              const pct = ret != null ? Math.round(ret * 100) : null;
              const retColor = !w.inDeck
                ? 'var(--muted-foreground)'
                : (isUrgent ? '#FF6B4A' : (ret >= 0.90 ? '#10B981' : '#2563EB'));
              const cardBorder = isUrgent
                ? 'color-mix(in srgb, #FF6B4A 52%, var(--border))'
                : stage.border;

              return `
                <div class="relative pl-9">
                  <!-- Organic Emerald Curved Branch SVG Connector -->
                  <svg class="absolute left-[15px] top-0 w-7 h-12 overflow-visible pointer-events-none" viewBox="0 0 28 48" aria-hidden="true">
                    <path d="M 4 0 C 4 20, 8 28, 26 28"
                      fill="none" stroke="${isUrgent ? '#FF6B4A' : '#10B981'}" stroke-width="2.5" stroke-linecap="round" />
                    <!-- Little Botanical Leaf Accent on Branch -->
                    <path d="M 11 19 C 13 13, 18 12, 20 15 C 18 19, 14 20, 11 19 Z"
                      fill="${isUrgent ? '#FF6B4A' : '#34D399'}" opacity="0.88" />
                    <circle cx="4" cy="6" r="4" fill="${stage.nodeFill}" stroke="var(--card)" stroke-width="1.8" />
                  </svg>

                  <!-- Interactive Derivative Word Card -->
                  <button type="button" data-action="open-word" data-word="${esc(w.word)}"
                    class="tree-node m-tap w-full text-left rounded-2xl p-3 border transition-all space-y-2 block"
                    style="background:var(--card); border-color:${cardBorder}; box-shadow:var(--shadow-xs);">
                    <!-- Header Row: Word + Stage Badge + Level + Retention -->
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                        <span class="font-mono font-extrabold text-[15px] tracking-tight text-[var(--foreground)]">${esc(w.word)}</span>
                        <span class="px-2 py-0.5 rounded-full text-xs font-bold leading-tight border"
                          style="background:${stage.bg}; border-color:${stage.border}; color:${stage.color};">
                          ${stage.badge}
                        </span>
                        <span class="px-1.5 py-0.5 rounded-md bg-[var(--content)] text-xs font-bold text-[var(--muted-foreground)] leading-tight">${esc(w.level || 'C1')}</span>
                        ${hasImg ? `<span class="px-1.5 py-0.5 rounded-md text-xs font-bold leading-tight" style="background:color-mix(in srgb, #F59E0B 16%, var(--card)); color:#D97706;" title="已有视觉助记图">✦ 图</span>` : ''}
                      </div>
                      <div class="shrink-0 text-right">
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums"
                          style="background:${isUrgent ? 'color-mix(in srgb, #FF6B4A 14%, var(--card))' : 'var(--content)'}; color:${retColor};">
                          ${pct != null ? `${pct}%` : '未入库'}
                        </span>
                      </div>
                    </div>

                    <!-- Color-Coded Morpheme Breakdown Pills (Prefix=Amber, Root=Emerald, Suffix=Cobalt) -->
                    ${renderMorphemePills(w, cur)}

                    <!-- Chinese Meaning + Retention Mini Progress -->
                    <div class="flex items-center justify-between gap-2 pt-0.5">
                      <span class="text-xs text-[var(--muted-foreground)] truncate">${esc(w.zh || '')}</span>
                      ${pct != null ? `
                        <div class="w-12 h-1.5 rounded-full bg-[var(--content)] overflow-hidden shrink-0" aria-hidden="true">
                          <div class="h-full rounded-full" style="width:${pct}%; background:${retColor};"></div>
                        </div>
                      ` : `<span class="text-xs font-semibold shrink-0" style="color:#10B981;">点此精析 →</span>`}
                    </div>
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : `
        <div class="rounded-2xl p-5 bg-[var(--content)] text-center space-y-2.5">
          <div class="text-sm font-bold text-[var(--foreground)]">
            ${queryStr ? `当前词根下未找到匹配「${esc(queryStr)}」的词条` : '暂无衍生词节点'}
          </div>
          <p class="text-xs text-[var(--muted-foreground)] m-0">
            ${queryStr ? '可直接点击让 AI 为该词根/单词构建完整词族，或清空筛选查看全族。' : '在上方输入词根或单词，让 AI 瞬间生长整棵词源树。'}
          </p>
          <div class="flex items-center justify-center gap-2 pt-1">
            ${queryStr ? `
              <button type="button" data-action="clear-root-query"
                class="m-tap px-3.5 py-2 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs font-bold text-[var(--foreground)]">
                清空搜索
              </button>
            ` : ''}
            <button type="button" data-action="expand-root-ai"
              class="m-tap px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              style="background:#10B981; color:#ffffff;">
              ${ICONS.spark}<span>AI 拓展词根树</span>
            </button>
          </div>
        </div>
      `}

      <!-- Morpheme & Growth Legend Footer -->
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
        <div class="flex items-center gap-2.5 flex-wrap">
          <span class="inline-flex items-center gap-1 font-semibold" style="color:#D97706;">
            <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:#F59E0B;"></span>前缀
          </span>
          <span class="inline-flex items-center gap-1 font-semibold" style="color:#059669;">
            <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:#10B981;"></span>词根
          </span>
          <span class="inline-flex items-center gap-1 font-semibold" style="color:#2563EB;">
            <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:#2563EB;"></span>后缀
          </span>
        </div>
        <span class="font-semibold" style="color:#D97706;">🌰→🌱→🌸→🍎</span>
      </div>
    </section>
  `;
}

function renderRootsSubView(ctx) {
  const { state, ui, aiStatus } = ctx;
  const allRoots = Object.values(state.rootsDb || {});
  const queryStr = String(ui.rootQuery || '').trim();
  const qLower = queryStr.toLowerCase();

  const matchingRoots = qLower
    ? allRoots.filter(r => rootMatchesQuery(r, qLower))
    : allRoots;
  const displayRoots = matchingRoots.length > 0 ? matchingRoots : allRoots;

  let cur = getSelectedRoot(state, ui);
  if (qLower && matchingRoots.length > 0 && cur && !matchingRoots.some(r => r.id === cur.id)) {
    cur = matchingRoots[0];
  }

  const allFamilyWords = cur ? getWordsForRoot(cur.id) : [];
  const rootSelfMatches = Boolean(
    qLower && cur && (
      (cur.id || '').toLowerCase().includes(qLower) ||
      (cur.root || '').toLowerCase().includes(qLower) ||
      (cur.meaning || '').toLowerCase().includes(qLower)
    )
  );
  const visibleWords = (!qLower || rootSelfMatches)
    ? allFamilyWords
    : allFamilyWords.filter(w => wordMatchesQuery(w, qLower));

  const inDeckCount = allFamilyWords.filter(w => w.inDeck).length;
  const unaddedCount = allFamilyWords.length - inDeckCount;
  const rootImg = cur ? getCachedImage('root', cur.id) : null;
  const imgBusy = cur ? Boolean(aiStatus.generatingImages[`root:${String(cur.id).toLowerCase()}`]) : false;

  return `
    <!-- AI Dynamic Root Expander & Instant Search Bar -->
    <div class="m-card p-2.5 flex items-center gap-2">
      <div class="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--content)]">
        <span class="text-[var(--muted-foreground)] shrink-0">${ICONS.search}</span>
        <input id="m-root-query" type="text" value="${esc(ui.rootQuery || '')}"
          placeholder="搜索词根/单词，或让 AI 联想新词族…"
          class="w-full bg-transparent border-0 outline-none text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]" />
        ${queryStr ? `
          <button type="button" data-action="clear-root-query" aria-label="清空搜索"
            class="shrink-0 w-5 h-5 rounded-full bg-[var(--card)] text-[var(--muted-foreground)] flex items-center justify-center text-xs font-bold">×</button>
        ` : ''}
      </div>
      <button type="button" data-action="expand-root-ai"
        class="m-tap shrink-0 px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
        style="background:linear-gradient(135deg, #10B981, #059669); color:#ffffff; box-shadow:0 6px 14px -4px rgba(16,185,129,0.45);">
        ${ICONS.spark}<span>AI 联想</span>
      </button>
    </div>

    ${qLower ? `
      <div class="flex items-center justify-between px-1 text-xs">
        <span class="text-[var(--muted-foreground)]">
          ${matchingRoots.length > 0
            ? `筛选「${esc(queryStr)}」：匹配 <strong class="text-[var(--foreground)]">${matchingRoots.length}</strong> 个词根族`
            : `本地未命中「${esc(queryStr)}」，可点右侧 <strong style="color:#059669;">AI 联想</strong> 即刻生成`}
        </span>
        <button type="button" data-action="clear-root-query" class="font-semibold" style="color:var(--primary);">重置</button>
      </div>
    ` : ''}

    <!-- Horizontal Scrollable Botanical Root Pills -->
    <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5">
      ${displayRoots.map(r => {
        const active = cur && cur.id === r.id;
        const rw = getWordsForRoot(r.id);
        const sprouted = rw.filter(w => w.inDeck && (w.reps || 0) > 0).length;
        const hasRootImg = Boolean(getCachedImage('root', r.id));
        return `
          <button type="button" data-action="select-root" data-root="${esc(r.id)}"
            class="m-tap shrink-0 px-3 py-2 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            style="${active
              ? 'background:linear-gradient(135deg, #10B981, #059669); color:#ffffff; border-color:#059669; box-shadow:0 6px 14px -4px rgba(16,185,129,0.4);'
              : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
            <span class="font-mono font-bold">${esc(r.root)}</span>
            ${hasRootImg ? `<span style="color:${active ? '#FEF08A' : '#F59E0B'}">✦</span>` : ''}
            <span class="px-1.5 py-0.5 rounded-full text-xs tabular-nums leading-none"
              style="${active
                ? 'background:rgba(255,255,255,0.22); color:#ffffff;'
                : 'background:var(--content); color:var(--muted-foreground);'}">${sprouted}/${rw.length}</span>
          </button>
        `;
      }).join('')}
    </div>

    ${cur ? `
      <!-- Root Anchor & Garden Summary Card -->
      <section class="m-card p-4 space-y-3.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-lg font-extrabold font-mono m-0">${esc(cur.root)}</h2>
              <span class="px-2.5 py-0.5 rounded-full text-xs font-bold"
                style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 16%, var(--card)); color:var(--brand-emerald, #10B981);">
                ${esc(cur.meaning)}
              </span>
            </div>
            ${cur.origin ? `<div class="text-xs text-[var(--muted-foreground)] mt-0.5">${esc(cur.origin)}</div>` : ''}
          </div>
          <span class="px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-bold tabular-nums shrink-0" style="color:#059669;">
            ${inDeckCount}/${allFamilyWords.length} 已入库
          </span>
        </div>

        ${cur.metaphor ? `
          <div class="m-soft p-3 text-xs leading-relaxed text-[var(--foreground)]">
            <span class="font-bold" style="color:#059669;">🌿 核心意象：</span>${esc(cur.metaphor)}
          </div>
        ` : ''}

        <!-- Root Garden Progress Summary Bar -->
        ${renderRootGardenProgress(allFamilyWords)}

        <!-- Root Mnemonic Mother Image -->
        ${rootImg ? `
          <div class="rounded-2xl overflow-hidden border border-[var(--card-border)]">
            <img src="${esc(rootImg.url)}" alt="${esc(cur.root)} 词根意象母图" class="w-full h-44 object-cover block" />
            <div class="px-3 py-1.5 bg-[var(--content)] text-xs text-[var(--muted-foreground)] flex items-center justify-between">
              <span class="font-semibold" style="color:#059669;">✦ 词根意象母图 · 1图记全族</span>
              <span>${esc(aiStatus.imageModel || 'AI')}</span>
            </div>
          </div>
        ` : imgBusy ? `
          <div class="h-32 rounded-2xl shimmer flex items-center justify-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">
            ${ICONS.loader}<span>正在绘制「${esc(cur.root)}」词根意象母图…</span>
          </div>
        ` : `
          <button type="button" data-action="gen-root-image" data-root="${esc(cur.id)}"
            class="m-tap w-full py-3 rounded-2xl border text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style="background:color-mix(in srgb, #10B981 9%, var(--card)); border-color:color-mix(in srgb, #10B981 32%, var(--border)); color:#059669;">
            ${ICONS.image}<span>生成词根意象母图（1图记全族）</span>
          </button>
        `}

        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" data-action="add-root-family" data-root="${esc(cur.id)}"
            class="m-tap py-2.5 px-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style="${unaddedCount > 0
              ? 'background:linear-gradient(135deg, #10B981, #059669); color:#ffffff;'
              : 'background:var(--content); color:#059669;'}">
            ${unaddedCount > 0 ? `+ 全族种入 (${unaddedCount})` : `${ICONS.check}<span>全族已在库</span>`}
          </button>
          <button type="button" data-action="start-ai-quiz" data-focus="root"
            class="m-tap py-2.5 px-3 rounded-2xl bg-[var(--content)] text-xs font-bold inline-flex items-center justify-center gap-1.5 text-[var(--foreground)]">
            ${ICONS.quiz}<span>词根练题</span>
          </button>
        </div>
      </section>

      <!-- Botanical Etymology Growth Tree -->
      ${renderBotanicalGrowthTree(cur, visibleWords, allFamilyWords.length, queryStr)}
    ` : ''}
  `;
}

function getAvailableChunkRegisters(allChunks) {
  const set = new Set(DEFAULT_CHUNK_REGISTERS);
  (allChunks || []).forEach(c => {
    if (c && c.register) set.add(c.register);
  });
  return Array.from(set);
}

function chunkMatchesQuery(ch, qLower) {
  if (!qLower) return true;
  if ((ch.phrase || '').toLowerCase().includes(qLower)) return true;
  if ((ch.zh || '').toLowerCase().includes(qLower)) return true;
  if ((ch.register || '').toLowerCase().includes(qLower)) return true;
  if ((ch.example || '').toLowerCase().includes(qLower)) return true;
  if (Array.isArray(ch.synonyms) && ch.synonyms.some(s => (s.phrase || '').toLowerCase().includes(qLower) || (s.zh || '').toLowerCase().includes(qLower))) return true;
  return false;
}

function renderChunkFlipCard(ch, state, ui) {
  const theme = getRegisterTheme(ch.register || '学术写作');
  const flippedMap = ui.flippedChunks || {};
  const isFlipped = Boolean(flippedMap[ch.id]);
  const inDeck = Boolean(state.deckChunks && state.deckChunks[ch.id]);
  const syns = Array.isArray(ch.synonyms) ? ch.synonyms : [];
  const ants = Array.isArray(ch.antonyms) ? ch.antonyms : [];
  const cousins = Array.isArray(ch.cousins) ? ch.cousins : [];
  const maskAssoc = Boolean(ui.chunkCloze);

  if (!isFlipped) {
    // FRONT FACE: Chinese meaning cue + register hint + tap to flip self-test
    return `
      <article class="m-card overflow-hidden border transition-all"
        style="border-color:${theme.border}; background:linear-gradient(160deg, ${theme.softBg} 0%, var(--card) 58%);">
        <!-- Vivid Rainbow Top Ribbon -->
        <div class="h-1.5 w-full" style="background:linear-gradient(90deg, ${theme.accent}, ${theme.accent2});"></div>

        <div class="p-4 space-y-3">
          <!-- Top Meta Row -->
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1"
                style="background:${theme.pillBg}; color:${theme.accent};">
                <span>${theme.icon}</span><span>${esc(ch.register || '地道表达')}</span>
              </span>
              ${inDeck ? `
                <span class="px-2 py-0.5 rounded-full text-xs font-bold"
                  style="background:color-mix(in srgb, #10B981 14%, var(--card)); color:#059669;">
                  已在复习库
                </span>
              ` : ''}
            </div>
            <button type="button" data-action="open-chunk" data-id="${esc(ch.id)}"
              class="m-tap px-2.5 py-1 rounded-xl bg-[var(--content)] text-xs font-bold text-[var(--foreground)] shrink-0">
              查看详情
            </button>
          </div>

          <!-- Self-Test Flip Surface -->
          <button type="button" data-action="toggle-chunk-flip" data-id="${esc(ch.id)}"
            class="m-tap w-full text-left rounded-2xl p-3.5 border border-dashed space-y-2 transition-all block"
            style="background:var(--card); border-color:${theme.border};">
            <div class="text-xs font-semibold" style="color:${theme.accent};">
              ${esc(theme.hint)} · 语块自测正面
            </div>
            <div class="text-base font-extrabold text-[var(--foreground)] leading-snug">
              ${esc(ch.zh || '点击翻面查看英文语块')}
            </div>
            ${ch.exampleZh ? `
              <div class="text-xs text-[var(--muted-foreground)] leading-relaxed">
                语境提示：${esc(ch.exampleZh)}
              </div>
            ` : ''}

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--card-border)]">
              <span class="text-xs font-bold inline-flex items-center gap-1.5" style="color:${theme.accent};">
                ${ICONS.refresh}<span>点击翻面自测英文表达</span>
              </span>
              <span class="text-xs text-[var(--muted-foreground)] tabular-nums shrink-0">
                ${syns.length ? `${syns.length}同义` : ''}${syns.length && ants.length ? ' · ' : ''}${ants.length ? `${ants.length}反义` : ''}
              </span>
            </div>
          </button>
        </div>
      </article>
    `;
  }

  // BACK FACE: Vivid English Chunk phrase, audio, example, syn/ant previews, deck status
  return `
    <article class="m-card anim-card overflow-hidden border transition-all"
      style="border-color:${theme.accent}; box-shadow:0 8px 22px -8px color-mix(in srgb, ${theme.accent} 32%, transparent);">
      <!-- Vivid Colored Back Header -->
      <div class="px-4 py-2.5 flex items-center justify-between gap-2"
        style="background:linear-gradient(135deg, ${theme.accent}, ${theme.accent2}); color:#ffffff;">
        <div class="flex items-center gap-1.5 text-xs font-bold">
          <span>${theme.icon}</span>
          <span>${esc(ch.register || 'Chunk')}</span>
          <span class="opacity-85">· 已翻面揭晓</span>
        </div>
        <button type="button" data-action="toggle-chunk-flip" data-id="${esc(ch.id)}"
          class="m-tap px-2.5 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1"
          style="background:rgba(255,255,255,0.22); color:#ffffff;">
          ${ICONS.refresh}<span>翻回自测</span>
        </button>
      </div>

      <div class="p-4 space-y-3">
        <!-- Vivid English Chunk + Audio Button -->
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="font-mono text-lg font-extrabold tracking-tight leading-snug" style="color:${theme.accent};">
              ${esc(ch.phrase)}
            </div>
            <div class="text-xs font-semibold text-[var(--foreground)]">${esc(ch.zh || '')}</div>
          </div>
          <button type="button" data-action="speak" data-text="${esc(ch.phrase)}" aria-label="朗读词组"
            class="m-tap w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center"
            style="background:${theme.pillBg}; color:${theme.accent};">
            ${ICONS.volume}
          </button>
        </div>

        <!-- Example Sentence -->
        ${ch.example ? `
          <div class="m-soft p-3 space-y-1">
            <div class="flex items-start justify-between gap-2">
              <p class="text-xs font-medium text-[var(--foreground)] leading-relaxed m-0">${esc(ch.example)}</p>
              <button type="button" data-action="speak" data-text="${esc(ch.example)}" aria-label="朗读例句"
                class="m-tap w-7 h-7 rounded-full bg-[var(--card)] flex items-center justify-center shrink-0 text-[var(--muted-foreground)]">
                ${ICONS.volume}
              </button>
            </div>
            ${ch.exampleZh ? `<div class="text-xs text-[var(--muted-foreground)]">${esc(ch.exampleZh)}</div>` : ''}
          </div>
        ` : ''}

        <!-- Synonym / Antonym / Cousin Previews -->
        ${syns.length || ants.length || cousins.length ? `
          <div class="flex flex-wrap items-center gap-1.5">
            ${syns.slice(0, 2).map(s => `
              <span class="px-2 py-1 rounded-xl text-xs font-mono font-semibold border"
                style="background:color-mix(in srgb, #10B981 10%, var(--card)); border-color:color-mix(in srgb, #10B981 30%, var(--border)); color:#047857;">
                ≈ ${maskAssoc ? '••••••' : esc(s.phrase)}
              </span>
            `).join('')}
            ${ants.slice(0, 1).map(a => `
              <span class="px-2 py-1 rounded-xl text-xs font-mono font-semibold border"
                style="background:color-mix(in srgb, #FF6B4A 10%, var(--card)); border-color:color-mix(in srgb, #FF6B4A 30%, var(--border)); color:#EA580C;">
                ⇄ ${maskAssoc ? '••••••' : esc(a.phrase)}
              </span>
            `).join('')}
            ${cousins.slice(0, 1).map(c => `
              <span class="px-2 py-1 rounded-xl text-xs font-mono font-semibold border"
                style="background:color-mix(in srgb, #2563EB 10%, var(--card)); border-color:color-mix(in srgb, #2563EB 30%, var(--border)); color:#1D4ED8;">
                + ${maskAssoc ? '••••••' : esc(c.phrase)}
              </span>
            `).join('')}
          </div>
        ` : ''}

        <!-- Footer Status & Quick Actions -->
        <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--card-border)]">
          ${inDeck ? `
            <span class="px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
              style="background:color-mix(in srgb, #10B981 14%, var(--card)); color:#059669;">
              ${ICONS.check}<span>已在复习库</span>
            </span>
          ` : `
            <button type="button" data-action="add-chunk" data-id="${esc(ch.id)}"
              class="m-tap px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
              style="background:${theme.accent}; color:#ffffff;">
              <span>+ 加入复习</span>
            </button>
          `}

          <button type="button" data-action="open-chunk" data-id="${esc(ch.id)}"
            class="m-tap px-3 py-1.5 rounded-xl bg-[var(--content)] text-xs font-bold text-[var(--foreground)] inline-flex items-center gap-1">
            <span>查看详情</span>${ICONS.chevRight}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderChunksSubView(ctx) {
  const { state, ui } = ctx;
  const reg = ui.chunkReg || '全部';
  const queryStr = String(ui.chunkQuery || '').trim();
  const qLower = queryStr.toLowerCase();
  const allChunks = state.chunksDb || [];
  const registers = getAvailableChunkRegisters(allChunks);

  const byReg = reg === '全部'
    ? allChunks
    : allChunks.filter(c => (c.register || '学术写作') === reg);
  const filtered = qLower
    ? byReg.filter(c => chunkMatchesQuery(c, qLower))
    : byReg;

  const flippedMap = ui.flippedChunks || {};
  const flippedCount = filtered.filter(c => flippedMap[c.id]).length;
  const allFlipped = filtered.length > 0 && flippedCount === filtered.length;

  return `
    <!-- AI Dynamic Chunk Expander & Search Bar -->
    <div class="m-card p-2.5 flex items-center gap-2">
      <div class="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--content)]">
        <span class="text-[var(--muted-foreground)] shrink-0">${ICONS.wand}</span>
        <input id="m-chunk-query" type="text" value="${esc(ui.chunkQuery || '')}"
          placeholder="搜索语块，或输入中文意图让 AI 联想…"
          class="w-full bg-transparent border-0 outline-none text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]" />
        ${queryStr ? `
          <button type="button" data-action="clear-chunk-query" aria-label="清空搜索"
            class="shrink-0 w-5 h-5 rounded-full bg-[var(--card)] text-[var(--muted-foreground)] flex items-center justify-center text-xs font-bold">×</button>
        ` : ''}
      </div>
      <button type="button" data-action="expand-chunk-ai"
        class="m-tap shrink-0 px-3.5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center gap-1.5">
        ${ICONS.spark}<span>AI 联想</span>
      </button>
    </div>

    <!-- Rainbow Register Category Filter Pills -->
    <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5">
      ${registers.map(r => {
        const active = reg === r;
        const cnt = r === '全部' ? allChunks.length : allChunks.filter(c => (c.register || '学术写作') === r).length;
        const rTheme = r === '全部' ? null : getRegisterTheme(r);
        const activeStyle = rTheme
          ? `background:${rTheme.accent}; color:#ffffff; border-color:${rTheme.accent};`
          : 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary);';
        const idleStyle = rTheme
          ? `background:var(--card); color:${rTheme.accent}; border-color:${rTheme.border};`
          : 'background:var(--card); color:var(--muted-foreground); border-color:var(--border);';

        return `
          <button type="button" data-action="set-chunk-reg" data-reg="${esc(r)}"
            class="m-tap shrink-0 px-3 py-1.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            style="${active ? activeStyle : idleStyle}">
            ${rTheme ? `<span>${rTheme.icon}</span>` : ''}
            <span>${esc(r)}</span>
            <span class="opacity-80 tabular-nums">${cnt}</span>
          </button>
        `;
      }).join('')}
    </div>

    <!-- Global Self-Test Control Bar (Flip All + Global Cloze Toggle) -->
    <div class="m-card px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-2 text-xs">
        <span class="font-bold text-[var(--foreground)]">🌈 彩虹翻面自测</span>
        <span class="px-2 py-0.5 rounded-full bg-[var(--content)] text-xs font-bold tabular-nums text-[var(--muted-foreground)]">
          已揭晓 ${flippedCount}/${filtered.length}
        </span>
      </div>
      <div class="flex items-center gap-1.5">
        <button type="button" data-action="toggle-chunk-cloze"
          class="m-tap px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1"
          style="${ui.chunkCloze
            ? 'background:color-mix(in srgb, #7C3AED 14%, var(--card)); border-color:color-mix(in srgb, #7C3AED 45%, var(--border)); color:#7C3AED;'
            : 'background:var(--content); border-color:transparent; color:var(--muted-foreground);'}">
          <span>${ui.chunkCloze ? '🔒 遮罩联想:开' : '🔓 遮罩联想:关'}</span>
        </button>
        <button type="button" data-action="flip-all-chunks"
          class="m-tap px-2.5 py-1.5 rounded-xl bg-[var(--content)] text-xs font-bold text-[var(--foreground)]">
          ${allFlipped ? '全部合上' : '全部翻开'}
        </button>
      </div>
    </div>

    <!-- Quick CTA Buttons -->
    <div class="grid grid-cols-2 gap-2.5">
      <button type="button" data-action="start-ai-quiz" data-focus="chunk"
        class="m-card m-tap p-3 text-left flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
          style="background:color-mix(in srgb, #2563EB 12%, var(--card)); color:#2563EB;">${ICONS.quiz}</span>
        <div class="min-w-0">
          <div class="text-xs font-bold truncate">AI 生成 Chunk 练习</div>
          <div class="text-xs text-[var(--muted-foreground)] truncate">语境升级测验</div>
        </div>
      </button>
      <button type="button" data-action="start-study" data-mode="chunk" data-filter="all"
        class="m-card m-tap p-3 text-left flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
          style="background:color-mix(in srgb, #10B981 12%, var(--card)); color:#10B981;">${ICONS.play}</span>
        <div class="min-w-0">
          <div class="text-xs font-bold truncate">Chunk 闪卡记忆</div>
          <div class="text-xs text-[var(--muted-foreground)] truncate">整组主动提取</div>
        </div>
      </button>
    </div>

    <!-- Rainbow Flip Self-Test Chunk Cards -->
    ${filtered.length > 0 ? `
      <div class="space-y-3">
        ${filtered.map(ch => renderChunkFlipCard(ch, state, ui)).join('')}
      </div>
    ` : `
      <div class="m-card p-6 text-center space-y-2.5">
        <div class="text-sm font-bold">${queryStr ? `未找到匹配「${esc(queryStr)}」的 Chunk 语块` : '该语域下暂无 Chunk 词组'}</div>
        <p class="text-xs text-[var(--muted-foreground)] m-0">可在上方输入框输入短语或中文意图，让 AI 一键联想整组地道表达。</p>
        <div class="flex items-center justify-center gap-2 pt-1">
          ${queryStr ? `
            <button type="button" data-action="clear-chunk-query"
              class="m-tap px-3.5 py-2 rounded-xl bg-[var(--content)] text-xs font-bold text-[var(--foreground)]">
              清空搜索
            </button>
          ` : ''}
          <button type="button" data-action="expand-chunk-ai"
            class="m-tap px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center gap-1.5">
            ${ICONS.spark}<span>AI 生成词组簇</span>
          </button>
        </div>
      </div>
    `}
  `;
}

const GARDEN_VIEWS = [
  { id: 'roots', emoji: '🌿', title: '词根生长树', desc: '彩色词源主干、生长阶段与词根意象母图' },
  { id: 'chunks', emoji: '🌈', title: 'Chunk 语块库', desc: '外刊地道短语翻面自测、同义升级与 AI 联想' },
  { id: 'curve', emoji: '📈', title: '记忆曲线与热力图', desc: 'FSRS 多维遗忘曲线、14 天负载预测与词条账本' },
  { id: 'gallery', emoji: '🖼️', title: 'AI 助记图杂志墙', desc: '所有痛点视觉助记插画与全屏赏析' },
  { id: 'output', emoji: '✍️', title: 'AI 微写作工坊', desc: '用目标难词造句，外刊级精批并奖励稳定度 +45%' }
];

export function renderGardenSwitcherSheet(ctx) {
  const { ui } = ctx;
  const activeKey = ui.gardenSub === 'curve'
    ? (ui.curveSub === 'gallery' ? 'gallery' : ui.curveSub === 'output' ? 'output' : 'curve')
    : (ui.treeSub === 'chunks' ? 'chunks' : 'roots');

  return `
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-base font-extrabold m-0">知识花园视图</h3>
          <p class="text-xs text-[var(--muted-foreground)] m-0">你的词根森林、记忆曲线与进阶输出全在这里</p>
        </div>
        <button type="button" data-action="close-sheet" class="m-tap w-9 h-9 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]" aria-label="关闭">${ICONS.close}</button>
      </div>

      <div class="space-y-2">
        ${GARDEN_VIEWS.map(v => {
          const active = activeKey === v.id;
          return `
            <button type="button" data-action="set-garden-view" data-view="${v.id}"
              class="m-tap w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3"
              style="${active
                ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 10%, var(--card));'
                : 'border-color:var(--border); background:var(--card);'}">
              <div class="min-w-0">
                <div class="text-sm font-bold text-[var(--foreground)]">${v.emoji} ${v.title}</div>
                <div class="text-xs text-[var(--muted-foreground)] mt-0.5">${v.desc}</div>
              </div>
              ${active ? `<span class="font-bold shrink-0" style="color:var(--primary);">✓</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="grid grid-cols-2 gap-2.5 pt-1">
        <button type="button" data-action="open-speaking" data-mode="roleplay" class="btn-3d btn-3d-cobalt py-3 text-xs">
          ${ICONS.mic}<span>AI 口语实战</span>
        </button>
        <button type="button" data-action="open-story-radio" class="btn-3d btn-3d-emerald py-3 text-xs">
          ${ICONS.headphones}<span>90秒磨耳朵</span>
        </button>
      </div>
    </div>
  `;
}

export function renderTreeTab(ctx) {
  const { state, ui } = ctx;
  const isCurveMode = ui.gardenSub === 'curve';
  const activeKey = isCurveMode
    ? (ui.curveSub === 'gallery' ? 'gallery' : ui.curveSub === 'output' ? 'output' : 'curve')
    : (ui.treeSub === 'chunks' ? 'chunks' : 'roots');
  const currentMeta = GARDEN_VIEWS.find(v => v.id === activeKey) || GARDEN_VIEWS[0];
  const wordCount = Object.keys(state.deckWords || {}).length;
  const chunkCount = Object.keys(state.deckChunks || {}).length;

  let bodyHtml = '';
  if (isCurveMode) {
    bodyHtml = renderCurveTab(ctx);
  } else {
    bodyHtml = `
      <div class="px-4 space-y-3.5">
        ${ui.treeSub === 'chunks' ? renderChunksSubView(ctx) : renderRootsSubView(ctx)}
      </div>
    `;
  }

  return `
    <div class="anim-page pt-3 pb-40 space-y-3.5">
      <!-- Quiet Top Title (Zero Top Buttons) -->
      <div class="px-4 flex items-center justify-between gap-2">
        <div>
          <h1 class="text-xl font-extrabold tracking-tight m-0 text-[var(--foreground)]">${currentMeta.emoji} ${currentMeta.title}</h1>
          <p class="text-xs text-[var(--muted-foreground)] m-0 mt-0.5">已沉淀 ${wordCount} 词根词 · ${chunkCount} 地道语块</p>
        </div>
      </div>

      ${bodyHtml}
    </div>

    <!-- Bottom Thumb Dock: STRICTLY 2 Primary Buttons -->
    <div class="bottom-thumb-dock fixed bottom-[64px] left-1/2 -translate-x-1/2 w-full max-w-[430px] px-4 py-2.5 z-20">
      <div class="grid grid-cols-2 gap-3">
        <button type="button" data-action="open-garden-switcher"
          class="btn-3d btn-3d-emerald py-3.5 text-sm">
          <span>${currentMeta.emoji} ${currentMeta.title.slice(0, 4)} ▾</span>
        </button>
        <button type="button" data-action="open-settings"
          class="btn-3d btn-3d-soft py-3.5 text-sm">
          ${ICONS.settings}<span>偏好与同步</span>
        </button>
      </div>
    </div>
  `;
}

function restoreInputFocus(inputId, pos) {
  const nextEl = document.getElementById(inputId);
  if (nextEl) {
    nextEl.focus();
    try {
      const p = typeof pos === 'number' ? pos : nextEl.value.length;
      nextEl.setSelectionRange(p, p);
    } catch {}
  }
}

export function bindTreeEvents(ctx) {
  const rootInp = document.getElementById('m-root-query');
  if (rootInp) {
    let composing = false;
    rootInp.addEventListener('compositionstart', () => { composing = true; });
    rootInp.addEventListener('compositionend', e => {
      composing = false;
      ctx.ui.rootQuery = e.target.value;
      const pos = e.target.selectionStart;
      ctx.render();
      restoreInputFocus('m-root-query', pos);
    });
    rootInp.addEventListener('input', e => {
      ctx.ui.rootQuery = e.target.value;
      if (composing || e.isComposing) return;
      const pos = e.target.selectionStart;
      ctx.render();
      restoreInputFocus('m-root-query', pos);
    });
    rootInp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        expandRootWithAi(ctx);
      }
    });
  }

  const chunkInp = document.getElementById('m-chunk-query');
  if (chunkInp) {
    let composing = false;
    chunkInp.addEventListener('compositionstart', () => { composing = true; });
    chunkInp.addEventListener('compositionend', e => {
      composing = false;
      ctx.ui.chunkQuery = e.target.value;
      const pos = e.target.selectionStart;
      ctx.render();
      restoreInputFocus('m-chunk-query', pos);
    });
    chunkInp.addEventListener('input', e => {
      ctx.ui.chunkQuery = e.target.value;
      if (composing || e.isComposing) return;
      const pos = e.target.selectionStart;
      ctx.render();
      restoreInputFocus('m-chunk-query', pos);
    });
    chunkInp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        expandChunkWithAi(ctx);
      }
    });
  }
}

export function handleTreeAction(act, el, ctx) {
  switch (act) {
    case 'open-garden-switcher':
      ctx.playSound?.('tap');
      ctx.ui.sheet = { type: 'garden-switcher' };
      ctx.render();
      return true;
    case 'set-garden-view': {
      const view = el.dataset.view || 'roots';
      ctx.playSound?.('tap');
      if (view === 'roots' || view === 'chunks') {
        ctx.ui.gardenSub = 'roots';
        ctx.ui.treeSub = view;
      } else {
        ctx.ui.gardenSub = 'curve';
        ctx.ui.curveSub = view === 'gallery' ? 'gallery' : view === 'output' ? 'output' : 'chart';
      }
      ctx.ui.sheet = null;
      ctx.render();
      return true;
    }
    case 'set-tree-sub':
      ctx.playSound?.('tap');
      ctx.ui.gardenSub = 'roots';
      ctx.ui.treeSub = el.dataset.sub === 'chunks' ? 'chunks' : 'roots';
      ctx.render();
      return true;
    case 'select-root':
      ctx.playSound?.('tap');
      ctx.ui.selectedRootId = el.dataset.root;
      ctx.render();
      return true;
    case 'expand-root-ai':
      expandRootWithAi(ctx);
      return true;
    case 'clear-root-query':
      ctx.ui.rootQuery = '';
      ctx.render();
      return true;
    case 'add-root-family':
      addRootFamilyToDeck(el.dataset.root, ctx);
      return true;
    case 'set-chunk-reg':
      ctx.playSound?.('tap');
      ctx.ui.chunkReg = el.dataset.reg || '全部';
      ctx.render();
      return true;
    case 'expand-chunk-ai':
      expandChunkWithAi(ctx);
      return true;
    case 'clear-chunk-query':
      ctx.ui.chunkQuery = '';
      ctx.render();
      return true;
    case 'toggle-chunk-flip': {
      const id = el.dataset.id;
      if (!id) return true;
      if (!ctx.ui.flippedChunks || typeof ctx.ui.flippedChunks !== 'object') {
        ctx.ui.flippedChunks = {};
      }
      ctx.ui.flippedChunks[id] = !ctx.ui.flippedChunks[id];
      ctx.playSound?.('flip');
      ctx.render();
      return true;
    }
    case 'toggle-chunk-cloze': {
      ctx.ui.chunkCloze = !ctx.ui.chunkCloze;
      ctx.playSound?.('tap');
      ctx.showToast?.(ctx.ui.chunkCloze ? '已开启全局遮罩自测模式' : '已关闭全局遮罩模式');
      ctx.render();
      return true;
    }
    case 'flip-all-chunks': {
      if (!ctx.ui.flippedChunks || typeof ctx.ui.flippedChunks !== 'object') {
        ctx.ui.flippedChunks = {};
      }
      const reg = ctx.ui.chunkReg || '全部';
      const qLower = String(ctx.ui.chunkQuery || '').trim().toLowerCase();
      const allChunks = ctx.state.chunksDb || [];
      const visible = allChunks.filter(c =>
        (reg === '全部' || (c.register || '学术写作') === reg) &&
        chunkMatchesQuery(c, qLower)
      );
      const allOpen = visible.length > 0 && visible.every(c => ctx.ui.flippedChunks[c.id]);
      visible.forEach(c => {
        ctx.ui.flippedChunks[c.id] = !allOpen;
      });
      ctx.playSound?.('flip');
      ctx.render();
      return true;
    }
    default:
      return false;
  }
}

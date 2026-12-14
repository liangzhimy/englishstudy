// Etymology Root Tree & Chunk Clusters View
import { ICONS } from '../core/icons.js';
import { esc, getWordsForRoot, getCachedImage, normalizeWord } from '../core/store.js';
import { computeRetention, getStage } from '../core/srs-fsrs.js';

const CHUNK_REGISTERS = ['全部', '学术写作', '深度阅读', '商务职场'];

function truncateLabel(str, maxUnits = 16) {
  const s = String(str || '').trim();
  let units = 0;
  let out = '';
  for (const ch of s) {
    units += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 1 : 0.56;
    if (units > maxUnits) return out + '…';
    out += ch;
  }
  return out;
}

function getSelectedRoot(state, ui) {
  const roots = Object.values(state.rootsDb || {});
  if (!roots.length) return null;
  return state.rootsDb[ui.selectedRootId] || roots[0];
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
    const localRoot = Object.values(state.rootsDb).find(r =>
      r.id === norm ||
      (r.root || '').toLowerCase().includes(norm) ||
      (r.derivatives || []).some(d => d.toLowerCase() === norm)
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
    showToast(`已将「${root.root}」其余 ${added} 个衍生词加入复习库`);
    render();
  } else {
    showToast(`「${root.root}」全族 ${words.length} 词均已在复习库中`);
  }
}

function renderVerticalRootTreeSvg(cur, words) {
  const rowStep = 76;
  const firstY = 86;
  const cardX = 54;
  const cardW = 294;
  const cardH = 64;
  const trunkX = 30;
  const totalH = Math.max(176, firstY + words.length * rowStep + 8);
  const lastCy = words.length > 0 ? firstY + (words.length - 1) * rowStep + cardH / 2 : 110;

  const nodesSvg = words.map((w, idx) => {
    const y = firstY + idx * rowStep;
    const cy = y + cardH / 2;
    const hasImg = Boolean(getCachedImage('word', w.word));
    const ret = w.inDeck ? computeRetention(w) : null;
    const stage = w.inDeck ? getStage(w) : null;
    const isUrgent = w.inDeck && ret < 0.80;
    const dotColor = !w.inDeck
      ? 'var(--muted-foreground)'
      : (isUrgent ? 'var(--chart-4)' : stage.color);
    const dotOpacity = w.inDeck ? '1' : '0.35';
    const cardStroke = isUrgent
      ? 'color-mix(in srgb, var(--chart-4) 55%, var(--border))'
      : (w.inDeck ? 'color-mix(in srgb, var(--primary) 30%, var(--border))' : 'var(--border)');
    const branchColor = w.inDeck
      ? 'color-mix(in srgb, var(--primary) 55%, var(--border))'
      : 'var(--border)';

    const zhText = truncateLabel(w.zh || w.formula || '', 14);
    const levelLabel = esc(w.level || 'C1');
    const rightStatus = w.inDeck ? `${Math.round(ret * 100)}%` : '未入库';
    const rightColor = !w.inDeck
      ? 'var(--muted-foreground)'
      : (isUrgent ? 'var(--chart-4)' : (ret >= 0.90 ? 'var(--chart-2)' : 'var(--chart-1)'));

    const branchStartY = Math.max(66, cy - 22);

    return `
      <path d="M ${trunkX} ${branchStartY} C ${trunkX} ${cy - 2}, ${trunkX + 6} ${cy}, ${cardX} ${cy}"
        fill="none" stroke="${branchColor}" stroke-width="2" stroke-linecap="round" />
      <circle cx="${trunkX}" cy="${branchStartY}" r="2.5" fill="${branchColor}" />
      <g class="tree-node" data-action="open-word" data-word="${esc(w.word)}" role="button" tabindex="0">
        <rect x="${cardX}" y="${y}" width="${cardW}" height="${cardH}" rx="14"
          fill="var(--card)" stroke="${cardStroke}" stroke-width="1.2" />
        <circle cx="${cardX + 16}" cy="${y + 22}" r="4.5" fill="${dotColor}" opacity="${dotOpacity}" />
        <text x="${cardX + 28}" y="${y + 27}" font-size="14" font-weight="700"
          font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="var(--foreground)">${esc(truncateLabel(w.word, 16))}</text>
        ${hasImg ? `
          <rect x="${cardX + cardW - 68}" y="${y + 11}" width="22" height="20" rx="10"
            fill="color-mix(in srgb, var(--chart-3) 18%, var(--content))" />
          <text x="${cardX + cardW - 57}" y="${y + 25}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--chart-3)">✦</text>
        ` : ''}
        <rect x="${cardX + cardW - 42}" y="${y + 11}" width="32" height="20" rx="10"
          fill="var(--content)" />
        <text x="${cardX + cardW - 26}" y="${y + 25}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--muted-foreground)">${levelLabel}</text>
        <text x="${cardX + 28}" y="${y + 49}" font-size="12" fill="var(--muted-foreground)">${esc(zhText)}</text>
        <text x="${cardX + cardW - 10}" y="${y + 49}" text-anchor="end" font-size="12" font-weight="600" fill="${rightColor}">${rightStatus}</text>
      </g>
    `;
  }).join('');

  return `
    <section class="m-card p-3.5 space-y-2.5">
      <div class="flex items-center justify-between px-0.5">
        <div class="text-xs font-bold">词根衍生树 · 点击节点精析</div>
        <span class="text-xs text-[var(--muted-foreground)]">${words.length} 个衍生词</span>
      </div>
      <div class="w-full overflow-hidden">
        <svg viewBox="0 0 360 ${totalH}" class="w-full h-auto block" role="img" aria-label="${esc(cur.root)} 词根记忆树">
          <defs>
            <linearGradient id="rootHubGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.16" />
              <stop offset="100%" stop-color="var(--chart-5)" stop-opacity="0.08" />
            </linearGradient>
          </defs>
          <!-- Root Hub -->
          <rect x="12" y="10" width="336" height="56" rx="16"
            fill="url(#rootHubGrad)" stroke="color-mix(in srgb, var(--primary) 42%, var(--border))" stroke-width="1.3" />
          <circle cx="${trunkX}" cy="38" r="7" fill="var(--primary)" />
          <circle cx="${trunkX}" cy="38" r="3" fill="var(--primary-foreground)" />
          <text x="48" y="34" font-size="15" font-weight="800"
            font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="var(--foreground)">${esc(truncateLabel(cur.root, 18))}</text>
          <text x="48" y="54" font-size="12" fill="var(--muted-foreground)">${esc(truncateLabel(cur.meaning || '', 18))}</text>
          <rect x="274" y="25" width="62" height="24" rx="12" fill="var(--card)" stroke="var(--border)" stroke-width="1" />
          <text x="305" y="41" text-anchor="middle" font-size="12" font-weight="700" fill="var(--primary)">${words.length} 词族</text>

          <!-- Vertical Trunk Spine -->
          ${words.length > 0 ? `
            <line x1="${trunkX}" y1="66" x2="${trunkX}" y2="${Math.max(66, lastCy - 18)}"
              stroke="color-mix(in srgb, var(--primary) 40%, var(--border))" stroke-width="2" stroke-linecap="round" />
          ` : `
            <text x="180" y="128" text-anchor="middle" font-size="13" fill="var(--muted-foreground)">暂无衍生词，可在上方输入词根用 AI 联想</text>
          `}

          <!-- Derivative Nodes -->
          ${nodesSvg}
        </svg>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
        <div class="flex items-center gap-3">
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background:var(--chart-2)"></span>掌握</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background:var(--chart-1)"></span>在学</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background:var(--chart-4)"></span>临界</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full opacity-35" style="background:var(--muted-foreground)"></span>未入库</span>
        </div>
        <span style="color:var(--chart-3)">✦ 已有视觉图</span>
      </div>
    </section>
  `;
}

function renderRootsSubView(ctx) {
  const { state, ui, aiStatus } = ctx;
  const roots = Object.values(state.rootsDb || {});
  const cur = getSelectedRoot(state, ui);
  const words = cur ? getWordsForRoot(cur.id) : [];
  const inDeckCount = words.filter(w => w.inDeck).length;
  const unaddedCount = words.length - inDeckCount;
  const rootImg = cur ? getCachedImage('root', cur.id) : null;
  const imgBusy = cur ? Boolean(aiStatus.generatingImages[`root:${String(cur.id).toLowerCase()}`]) : false;

  return `
    <!-- AI Dynamic Root Expander Bar -->
    <div class="m-card p-2.5 flex items-center gap-2">
      <div class="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--content)]">
        <span class="text-[var(--muted-foreground)] shrink-0">${ICONS.search}</span>
        <input id="m-root-query" type="text" value="${esc(ui.rootQuery || '')}"
          placeholder="输入任意词根或单词，AI 联想整棵词族…"
          class="w-full bg-transparent border-0 outline-none text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]" />
      </div>
      <button type="button" data-action="expand-root-ai"
        class="m-tap shrink-0 px-3.5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center gap-1.5">
        ${ICONS.spark}<span>AI 联想</span>
      </button>
    </div>

    <!-- Horizontal Scrollable Root Pills -->
    <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5">
      ${roots.map(r => {
        const active = cur && cur.id === r.id;
        const rw = getWordsForRoot(r.id);
        const rInDeck = rw.filter(w => w.inDeck).length;
        const hasRootImg = Boolean(getCachedImage('root', r.id));
        return `
          <button type="button" data-action="select-root" data-root="${esc(r.id)}"
            class="m-tap shrink-0 px-3 py-2 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            style="${active
              ? 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary);'
              : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
            <span class="font-mono font-bold">${esc(r.root)}</span>
            ${hasRootImg ? `<span style="color:${active ? 'var(--primary-foreground)' : 'var(--chart-3)'}">✦</span>` : ''}
            <span class="px-1.5 py-0.5 rounded-full text-xs tabular-nums leading-none"
              style="${active
                ? 'background:rgba(255,255,255,0.22); color:var(--primary-foreground);'
                : 'background:var(--content); color:var(--muted-foreground);'}">${rInDeck}/${rw.length}</span>
          </button>
        `;
      }).join('')}
    </div>

    ${cur ? `
      <!-- Root Anchor Image Card -->
      <section class="m-card p-4 space-y-3.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-lg font-bold font-mono m-0">${esc(cur.root)}</h2>
              <span class="px-2 py-0.5 rounded-full bg-[var(--content)] text-xs font-semibold" style="color:var(--primary)">${esc(cur.meaning)}</span>
            </div>
            ${cur.origin ? `<div class="text-xs text-[var(--muted-foreground)] mt-0.5">${esc(cur.origin)}</div>` : ''}
          </div>
          <span class="px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-semibold tabular-nums shrink-0" style="color:var(--chart-2)">${inDeckCount}/${words.length} 已入库</span>
        </div>

        ${cur.metaphor ? `
          <div class="m-soft p-3 text-xs leading-relaxed text-[var(--foreground)]">
            <span class="font-bold" style="color:var(--primary)">核心意象：</span>${esc(cur.metaphor)}
          </div>
        ` : ''}

        ${rootImg ? `
          <div class="rounded-2xl overflow-hidden border border-[var(--card-border)]">
            <img src="${esc(rootImg.url)}" alt="${esc(cur.root)} 词根意象母图" class="w-full h-44 object-cover block" />
            <div class="px-3 py-1.5 bg-[var(--content)] text-xs text-[var(--muted-foreground)] flex items-center justify-between">
              <span>✦ 词根意象母图 · 1图记全族</span>
              <span>${esc(aiStatus.imageModel || 'AI')}</span>
            </div>
          </div>
        ` : imgBusy ? `
          <div class="h-32 rounded-2xl shimmer flex items-center justify-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">
            ${ICONS.loader}<span>正在绘制「${esc(cur.root)}」词根意象母图…</span>
          </div>
        ` : `
          <button type="button" data-action="gen-root-image" data-root="${esc(cur.id)}"
            class="m-tap w-full py-3 rounded-2xl bg-[var(--content)] border border-[var(--card-border)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style="color:var(--primary)">
            ${ICONS.image}<span>生成词根意象母图（1图记全族）</span>
          </button>
        `}

        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" data-action="add-root-family" data-root="${esc(cur.id)}"
            class="m-tap py-2.5 px-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style="${unaddedCount > 0
              ? 'background:var(--primary); color:var(--primary-foreground);'
              : 'background:var(--content); color:var(--chart-2);'}">
            ${unaddedCount > 0 ? `+ 全族入库 (${unaddedCount})` : `${ICONS.check}<span>全族已在库</span>`}
          </button>
          <button type="button" data-action="start-ai-quiz" data-focus="root"
            class="m-tap py-2.5 px-3 rounded-2xl bg-[var(--content)] text-xs font-bold inline-flex items-center justify-center gap-1.5 text-[var(--foreground)]">
            ${ICONS.quiz}<span>词根练题</span>
          </button>
        </div>
      </section>

      <!-- Vertical Mobile Root Tree SVG -->
      ${renderVerticalRootTreeSvg(cur, words)}
    ` : ''}
  `;
}

function renderChunksSubView(ctx) {
  const { state, ui } = ctx;
  const reg = ui.chunkReg || '全部';
  const allChunks = state.chunksDb || [];
  const filtered = reg === '全部'
    ? allChunks
    : allChunks.filter(c => (c.register || '学术写作') === reg);

  return `
    <!-- AI Dynamic Chunk Expander Bar -->
    <div class="m-card p-2.5 flex items-center gap-2">
      <div class="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--content)]">
        <span class="text-[var(--muted-foreground)] shrink-0">${ICONS.wand}</span>
        <input id="m-chunk-query" type="text" value="${esc(ui.chunkQuery || '')}"
          placeholder="输入词组或中文意图，AI 联想同/反义语块簇…"
          class="w-full bg-transparent border-0 outline-none text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]" />
      </div>
      <button type="button" data-action="expand-chunk-ai"
        class="m-tap shrink-0 px-3.5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center gap-1.5">
        ${ICONS.spark}<span>AI 联想</span>
      </button>
    </div>

    <!-- Register Filter Pills -->
    <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5">
      ${CHUNK_REGISTERS.map(r => {
        const active = reg === r;
        const cnt = r === '全部' ? allChunks.length : allChunks.filter(c => (c.register || '学术写作') === r).length;
        return `
          <button type="button" data-action="set-chunk-reg" data-reg="${esc(r)}"
            class="m-tap shrink-0 px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            style="${active
              ? 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary);'
              : 'background:var(--card); color:var(--muted-foreground); border-color:var(--border);'}">
            <span>${esc(r)}</span>
            <span class="opacity-75 tabular-nums">${cnt}</span>
          </button>
        `;
      }).join('')}
    </div>

    <!-- Quick CTA Buttons -->
    <div class="grid grid-cols-2 gap-2.5">
      <button type="button" data-action="start-ai-quiz" data-focus="chunk"
        class="m-card m-tap p-3 text-left flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-xl bg-[var(--content)] flex items-center justify-center shrink-0" style="color:var(--primary)">${ICONS.quiz}</span>
        <div class="min-w-0">
          <div class="text-xs font-bold truncate">AI 生成 Chunk 练习</div>
          <div class="text-xs text-[var(--muted-foreground)] truncate">语境升级测验</div>
        </div>
      </button>
      <button type="button" data-action="start-study" data-mode="chunk" data-filter="all"
        class="m-card m-tap p-3 text-left flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-xl bg-[var(--content)] flex items-center justify-center shrink-0" style="color:var(--chart-2)">${ICONS.play}</span>
        <div class="min-w-0">
          <div class="text-xs font-bold truncate">Chunk 闪卡记忆</div>
          <div class="text-xs text-[var(--muted-foreground)] truncate">整组主动提取</div>
        </div>
      </button>
    </div>

    <!-- iOS Inset Grouped Chunk List -->
    ${filtered.length > 0 ? `
      <section class="m-card overflow-hidden divide-y divide-[var(--card-border)]">
        ${filtered.map(ch => {
          const inDeck = Boolean(state.deckChunks && state.deckChunks[ch.id]);
          const syns = Array.isArray(ch.synonyms) ? ch.synonyms : [];
          const antCount = Array.isArray(ch.antonyms) ? ch.antonyms.length : 0;
          const cousinCount = Array.isArray(ch.cousins) ? ch.cousins.length : 0;
          return `
            <button type="button" data-action="open-chunk" data-id="${esc(ch.id)}"
              class="m-tap w-full p-4 text-left flex items-start justify-between gap-3 bg-transparent">
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-mono font-bold text-sm text-[var(--foreground)]">${esc(ch.phrase)}</span>
                  <span class="px-2 py-0.5 rounded-full bg-[var(--content)] text-xs font-semibold" style="color:var(--chart-2)">${esc(ch.register || 'Chunk')}</span>
                  ${inDeck ? `<span class="px-2 py-0.5 rounded-full text-xs font-semibold" style="background:color-mix(in srgb, var(--chart-2) 14%, transparent); color:var(--chart-2)">已入库</span>` : ''}
                </div>
                <div class="text-xs text-[var(--muted-foreground)]">${esc(ch.zh || '')}</div>
                ${syns.length || antCount || cousinCount ? `
                  <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                    ${syns.slice(0, 2).map(s => `
                      <span class="px-2 py-0.5 rounded-lg bg-[var(--content)] font-mono text-xs text-[var(--foreground)]">≈ ${esc(s.phrase)}</span>
                    `).join('')}
                    ${antCount > 0 ? `<span class="px-1.5 py-0.5 rounded-lg bg-[var(--content)] text-xs" style="color:var(--chart-4)">⇄ ${antCount}反义</span>` : ''}
                    ${cousinCount > 0 ? `<span class="px-1.5 py-0.5 rounded-lg bg-[var(--content)] text-xs" style="color:var(--chart-1)">+${cousinCount}衍生</span>` : ''}
                  </div>
                ` : ''}
              </div>
              <span class="text-[var(--muted-foreground)] shrink-0 mt-1">${ICONS.chevRight}</span>
            </button>
          `;
        }).join('')}
      </section>
    ` : `
      <div class="m-card p-6 text-center space-y-2">
        <div class="text-sm font-bold">该语域下暂无 Chunk 词组</div>
        <p class="text-xs text-[var(--muted-foreground)] m-0">可在上方输入框输入短语或中文意图，让 AI 一键联想整组地道表达。</p>
      </div>
    `}
  `;
}

export function renderTreeTab(ctx) {
  const { ui } = ctx;
  const sub = ui.treeSub === 'chunks' ? 'chunks' : 'roots';

  return `
    <div class="anim-page px-4 pt-1 pb-6 space-y-3.5">
      <div class="ios-seg grid-cols-2">
        <button type="button" class="ios-seg-btn" data-action="set-tree-sub" data-sub="roots" data-active="${sub === 'roots'}">词根记忆树</button>
        <button type="button" class="ios-seg-btn" data-action="set-tree-sub" data-sub="chunks" data-active="${sub === 'chunks'}">Chunk 词组簇</button>
      </div>
      ${sub === 'roots' ? renderRootsSubView(ctx) : renderChunksSubView(ctx)}
    </div>
  `;
}

export function bindTreeEvents(ctx) {
  const rootInp = document.getElementById('m-root-query');
  if (rootInp) {
    rootInp.addEventListener('input', e => { ctx.ui.rootQuery = e.target.value; });
    rootInp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        expandRootWithAi(ctx);
      }
    });
  }

  const chunkInp = document.getElementById('m-chunk-query');
  if (chunkInp) {
    chunkInp.addEventListener('input', e => { ctx.ui.chunkQuery = e.target.value; });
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
    case 'set-tree-sub':
      ctx.ui.treeSub = el.dataset.sub === 'chunks' ? 'chunks' : 'roots';
      ctx.render();
      return true;
    case 'select-root':
      ctx.ui.selectedRootId = el.dataset.root;
      ctx.render();
      return true;
    case 'expand-root-ai':
      expandRootWithAi(ctx);
      return true;
    case 'add-root-family':
      addRootFamilyToDeck(el.dataset.root, ctx);
      return true;
    case 'set-chunk-reg':
      ctx.ui.chunkReg = el.dataset.reg || '全部';
      ctx.render();
      return true;
    case 'expand-chunk-ai':
      expandChunkWithAi(ctx);
      return true;
    default:
      return false;
  }
}

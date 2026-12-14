// Memory Curve, Visual Mnemonic Gallery & Analytics View
import { ICONS } from '../core/icons.js';
import { esc, findWord, getCachedImage } from '../core/store.js';
import { DAY_MS, nowMs, computeRetention, getStage, formatRel, computeWorkloadForecast } from '../core/srs-fsrs.js';
import { renderOutputStudio } from './quiz-output.js';

const POLICY_LABELS = {
  pain_point: '痛点自动触发',
  root_anchor: '词根母图优先',
  top3_import: '入库 Top3 预生成',
  manual: '纯手动按需生图'
};

function collectTrackedItems(state, refNow) {
  const words = Object.values(state.deckWords || {}).map(w => ({
    kind: 'word',
    id: w.word,
    title: w.word,
    sub: w.zh || '',
    item: w,
    ret: computeRetention(w, refNow),
    hasImage: Boolean(getCachedImage('word', w.word) || (w.rootId && getCachedImage('root', w.rootId)))
  }));
  const chunks = Object.values(state.deckChunks || {}).map(c => ({
    kind: 'chunk',
    id: c.id,
    title: c.phrase,
    sub: c.zh || '',
    item: c,
    ret: computeRetention(c, refNow),
    hasImage: false
  }));
  return [...words, ...chunks];
}

function buildCurvePath(stabilityDays, xOf, yOf, maxDays = 14, steps = 40) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * maxDays;
    const r = Math.max(0.05, Math.min(1, Math.exp(-0.25 * (t / stabilityDays))));
    const x = xOf(t).toFixed(1);
    const y = yOf(r).toFixed(1);
    d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
  }
  return d;
}

function renderEbbinghausSvg(items, refNow) {
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 30;
  const plotW = 360 - padL - padR; // 308
  const plotH = 205 - padT - padB; // 157
  const maxDays = 14;

  // Power scale spreads days 0..3 gracefully where active review items cluster
  const xOf = (days) => padL + Math.pow(Math.max(0, Math.min(maxDays, days)) / maxDays, 0.65) * plotW;
  const yOf = (ret) => padT + (1 - Math.max(0, Math.min(1, ret))) * plotH;

  const yTicks = [1.0, 0.8, 0.5, 0.0];
  const xTicks = [0, 1, 3, 7, 14];

  const pathWeak = buildCurvePath(0.8, xOf, yOf, maxDays);
  const pathMid = buildCurvePath(3.5, xOf, yOf, maxDays);
  const pathStrong = buildCurvePath(15.0, xOf, yOf, maxDays);
  const strongArea = `${pathStrong} L ${xOf(maxDays).toFixed(1)} ${yOf(0).toFixed(1)} L ${xOf(0).toFixed(1)} ${yOf(0).toFixed(1)} Z`;

  const dotsSvg = items.map(entry => {
    const elapsed = Math.max(0.06, Math.min(maxDays, (refNow - (entry.item.lastReviewed || refNow)) / DAY_MS));
    const cx = xOf(elapsed).toFixed(1);
    const cy = yOf(entry.ret).toFixed(1);
    const isUrgent = entry.ret < 0.80;
    const color = isUrgent ? 'var(--chart-4)' : getStage(entry.item).color;
    const actAttrs = entry.kind === 'word'
      ? `data-action="open-word" data-word="${esc(entry.id)}"`
      : `data-action="open-chunk" data-id="${esc(entry.id)}"`;

    return `
      <g class="tree-node" ${actAttrs} role="button" tabindex="0">
        ${isUrgent ? `<circle cx="${cx}" cy="${cy}" r="8.5" fill="var(--chart-4)" opacity="0.18" />` : ''}
        <circle cx="${cx}" cy="${cy}" r="5" fill="${color}" stroke="var(--card)" stroke-width="1.6" />
        <title>${esc(entry.title)} · 保留率 ${Math.round(entry.ret * 100)}%</title>
      </g>
    `;
  }).join('');

  const y80 = yOf(0.8).toFixed(1);

  return `
    <section class="m-card p-4 space-y-2.5">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-sm font-bold m-0">艾宾浩斯 · FSRS 多维记忆曲线</h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">点击圆点可直达对应词条精析</p>
        </div>
        <span class="px-2 py-0.5 rounded-full bg-[var(--content)] text-xs font-semibold tabular-nums text-[var(--muted-foreground)]">${items.length} 词条</span>
      </div>

      <div class="w-full overflow-hidden">
        <svg viewBox="0 0 360 205" class="w-full h-auto block" role="img" aria-label="艾宾浩斯遗忘曲线与词汇分布图">
          <defs>
            <linearGradient id="ebStrongFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--chart-2)" stop-opacity="0.16" />
              <stop offset="100%" stop-color="var(--chart-2)" stop-opacity="0.01" />
            </linearGradient>
          </defs>

          <!-- Horizontal Grid & Y Labels -->
          ${yTicks.map(v => {
            const y = yOf(v).toFixed(1);
            const isThresh = v === 0.8;
            return `
              <line x1="${padL}" y1="${y}" x2="${360 - padR}" y2="${y}"
                stroke="${isThresh ? 'var(--chart-4)' : 'var(--border)'}"
                stroke-width="${isThresh ? '1.3' : '1'}"
                stroke-dasharray="${isThresh ? '4 3' : (v === 0 ? '' : '2 3')}"
                opacity="${isThresh ? '0.85' : '0.7'}" />
              <text x="${padL - 6}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end" font-size="11"
                font-weight="${isThresh ? '700' : '500'}"
                fill="${isThresh ? 'var(--chart-4)' : 'var(--muted-foreground)'}">${Math.round(v * 100)}%</text>
            `;
          }).join('')}

          <!-- X Axis Labels -->
          ${xTicks.map(d => {
            const x = xOf(d).toFixed(1);
            return `
              <line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 4}" stroke="var(--border)" stroke-width="1" />
              <text x="${x}" y="${padT + plotH + 18}" text-anchor="middle" font-size="11" fill="var(--muted-foreground)">${d === 0 ? '0d' : `${d}d`}</text>
            `;
          }).join('')}

          <!-- 80% Threshold Pill Label -->
          <rect x="252" y="${(Number(y80) - 18).toFixed(1)}" width="92" height="16" rx="8"
            fill="color-mix(in srgb, var(--chart-4) 14%, var(--card))" />
          <text x="298" y="${(Number(y80) - 6).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--chart-4)">80% 复习临界线</text>

          <!-- Multi-Curves -->
          <path d="${strongArea}" fill="url(#ebStrongFill)" />
          <path d="${pathWeak}" fill="none" stroke="var(--chart-4)" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.65" />
          <path d="${pathMid}" fill="none" stroke="var(--chart-1)" stroke-width="2" opacity="0.75" />
          <path d="${pathStrong}" fill="none" stroke="var(--chart-2)" stroke-width="2.2" opacity="0.9" />

          <!-- Plotted User Items -->
          ${dotsSvg}
        </svg>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
        <div class="flex items-center gap-3">
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-0.5 rounded-full" style="background:var(--chart-4)"></span>新学</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-0.5 rounded-full" style="background:var(--chart-1)"></span>巩固</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-0.5 rounded-full" style="background:var(--chart-2)"></span>掌握</span>
        </div>
        <span>● 你的在学词条</span>
      </div>
    </section>
  `;
}

function renderWorkloadForecastSvg(state) {
  const forecastPool = [
    ...Object.values(state.deckWords || {}),
    ...Object.values(state.deckChunks || {}),
    ...(state.deckPatterns || [])
  ];
  const forecast = computeWorkloadForecast(forecastPool, 14);
  const total14 = forecast.reduce((s, d) => s + d.count, 0);
  const maxVal = Math.max(4, ...forecast.map(d => d.count));
  const todayCount = forecast[0]?.count || 0;

  const padL = 14;
  const padR = 14;
  const baseY = 104;
  const maxBarH = 70;
  const innerW = 360 - padL - padR; // 332
  const slotW = innerW / forecast.length;
  const barW = 14;

  const barsSvg = forecast.map((d, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const x = cx - barW / 2;
    const h = d.count > 0 ? Math.max(8, (d.count / maxVal) * maxBarH) : 4;
    const y = baseY - h;
    const isToday = idx === 0;
    const barFill = d.count === 0
      ? 'var(--content)'
      : (isToday
        ? (d.count >= 8 ? 'var(--chart-4)' : 'var(--primary)')
        : 'color-mix(in srgb, var(--chart-1) 72%, var(--card))');
    const showXLabel = isToday || idx === 13 || idx % 2 === 0;

    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="5" fill="${barFill}" />
      ${d.count > 0 ? `
        <text x="${cx.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700"
          fill="${isToday ? barFill : 'var(--foreground)'}">${d.count}</text>
      ` : ''}
      ${showXLabel ? `
        <text x="${cx.toFixed(1)}" y="121" text-anchor="middle" font-size="11"
          font-weight="${isToday ? '700' : '500'}"
          fill="${isToday ? 'var(--primary)' : 'var(--muted-foreground)'}">${esc(d.label)}</text>
      ` : ''}
    `;
  }).join('');

  return `
    <section class="m-card p-4 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-bold m-0">未来 14 天复习负载预测</h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">提前预见复习高峰，合理安排新词入库</p>
        </div>
        <span class="px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-bold tabular-nums shrink-0" style="color:var(--primary)">共 ${total14} 项</span>
      </div>
      <div class="w-full overflow-hidden">
        <svg viewBox="0 0 360 130" class="w-full h-auto block" role="img" aria-label="未来14天复习负载柱状图">
          <line x1="${padL}" y1="${baseY}" x2="${360 - padR}" y2="${baseY}" stroke="var(--border)" stroke-width="1" />
          ${barsSvg}
        </svg>
      </div>
      <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] pt-0.5">
        <span>今日待复习 <strong class="text-[var(--foreground)] tabular-nums">${todayCount}</strong> 项</span>
        <span>日均约 <strong class="text-[var(--foreground)] tabular-nums">${(total14 / 14).toFixed(1)}</strong> 项</span>
      </div>
    </section>
  `;
}

function renderActivityHeatmap(state, refNow) {
  const history = state.history || {};
  const days = [];
  for (let offset = 27; offset >= 0; offset--) {
    const d = new Date(refNow - offset * DAY_MS);
    const key = d.toISOString().slice(0, 10);
    days.push({
      key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      count: Number(history[key] || 0),
      isToday: offset === 0
    });
  }

  // Compute current consecutive study streak (allowing today=0 if yesterday>0)
  let streak = 0;
  let startIdx = days[27].count > 0 ? 27 : 26;
  for (let i = startIdx; i >= 0; i--) {
    if (days[i].count > 0) streak++;
    else break;
  }

  const total28 = days.reduce((s, d) => s + d.count, 0);
  const activeDays = days.filter(d => d.count > 0).length;

  const cellColor = (cnt) => {
    if (cnt <= 0) return 'var(--content)';
    if (cnt <= 5) return 'color-mix(in srgb, var(--chart-2) 30%, var(--content))';
    if (cnt <= 11) return 'color-mix(in srgb, var(--chart-2) 55%, var(--content))';
    if (cnt <= 17) return 'color-mix(in srgb, var(--chart-2) 78%, var(--content))';
    return 'var(--chart-2)';
  };

  return `
    <section class="m-card p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-bold m-0">近 28 天学习热力图</h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">活跃 ${activeDays}/28 天 · 累计复习 ${total28} 次</p>
        </div>
        <span class="px-2.5 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0"
          style="background:color-mix(in srgb, var(--chart-3) 16%, var(--content)); color:var(--chart-3)">
          ${ICONS.flame}<span>连续 ${streak} 天</span>
        </span>
      </div>

      <div class="grid grid-cols-7 gap-2">
        ${days.map(d => {
          const textColor = d.count >= 12 ? '#ffffff' : 'var(--muted-foreground)';
          return `
            <div title="${esc(d.key)}：复习 ${d.count} 次"
              class="aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-bold tabular-nums transition-transform"
              style="background:${cellColor(d.count)}; color:${textColor}; ${d.isToday ? 'box-shadow:0 0 0 2px var(--primary);' : ''}">
              <span>${d.count > 0 ? d.count : '·'}</span>
            </div>
          `;
        }).join('')}
      </div>

      <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] pt-0.5">
        <span>4 周前</span>
        <div class="flex items-center gap-1.5">
          <span>少</span>
          ${[0, 3, 9, 15, 22].map(v => `<span class="w-3 h-3 rounded-[4px] inline-block" style="background:${cellColor(v)}"></span>`).join('')}
          <span>多</span>
        </div>
        <span>今天</span>
      </div>
    </section>
  `;
}

function renderChartSubView(ctx) {
  const { state } = ctx;
  const refNow = nowMs();
  const items = collectTrackedItems(state, refNow);

  const avgRet = items.length > 0
    ? Math.round((items.reduce((s, x) => s + x.ret, 0) / items.length) * 100)
    : 100;
  const urgentCount = items.filter(x => x.ret < 0.80).length;
  const masteredCount = items.filter(x => (x.item.stability || 0) >= 14).length;

  return `
    <!-- 3 KPI Cards -->
    <div class="grid grid-cols-3 gap-2.5">
      <div class="m-card p-3.5 text-center space-y-1">
        <div class="text-xs text-[var(--muted-foreground)] font-medium">平均保留率</div>
        <div class="text-2xl font-extrabold tabular-nums leading-none" style="color:${avgRet >= 80 ? 'var(--chart-2)' : 'var(--chart-3)'}">${avgRet}%</div>
      </div>
      <button type="button" data-action="jump-urgent-ledger" class="m-card m-tap p-3.5 text-center space-y-1">
        <div class="text-xs text-[var(--muted-foreground)] font-medium">临界预警</div>
        <div class="text-2xl font-extrabold tabular-nums leading-none" style="color:${urgentCount > 0 ? 'var(--chart-4)' : 'var(--chart-2)'}">${urgentCount}</div>
      </button>
      <div class="m-card p-3.5 text-center space-y-1">
        <div class="text-xs text-[var(--muted-foreground)] font-medium">长期掌握</div>
        <div class="text-2xl font-extrabold tabular-nums leading-none" style="color:var(--primary)">${masteredCount}</div>
      </div>
    </div>

    <!-- Mobile Ebbinghaus Multi-Curve SVG -->
    ${renderEbbinghausSvg(items, refNow)}

    <!-- 14-Day Workload Forecast Bar Chart SVG -->
    ${renderWorkloadForecastSvg(state)}

    <!-- 28-Day Study Activity Heatmap -->
    ${renderActivityHeatmap(state, refNow)}
  `;
}

function renderGallerySubView(ctx) {
  const { state, aiStatus } = ctx;
  const policy = POLICY_LABELS[state.settings?.imagePolicy || 'pain_point'] || '痛点自动触发';

  const entries = Object.entries(state.images || {}).map(([key, img]) => {
    const [fallbackKind, ...rest] = key.split(':');
    const kind = img.kind || fallbackKind || 'word';
    const target = img.target || rest.join(':');
    return {
      key,
      kind,
      target,
      url: img.url,
      triggerReason: img.triggerReason || 'AI 视觉助记',
      createdAt: img.createdAt || 0
    };
  }).filter(x => x.url).sort((a, b) => b.createdAt - a.createdAt);

  const pendingKeys = Object.keys(aiStatus.generatingImages || {}).filter(k => !state.images?.[k]);

  return `
    <div class="m-card p-3.5 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <div class="text-sm font-bold">AI 视觉助记图墙</div>
        <div class="text-xs text-[var(--muted-foreground)] truncate">已缓存 ${entries.length} 张 · 当前策略：${esc(policy)}</div>
      </div>
      <button type="button" data-action="open-settings"
        class="m-tap shrink-0 px-3 py-1.5 rounded-xl bg-[var(--content)] text-xs font-semibold text-[var(--foreground)]">策略设置</button>
    </div>

    ${entries.length > 0 || pendingKeys.length > 0 ? `
      <div class="grid grid-cols-2 gap-3">
        ${pendingKeys.map(pk => {
          const [pKind, ...rest] = pk.split(':');
          const pTarget = rest.join(':');
          const label = pKind === 'root' ? (state.rootsDb[pTarget]?.root || pTarget) : pTarget;
          return `
            <div class="m-card p-2 space-y-2">
              <div class="aspect-square rounded-2xl overflow-hidden shimmer flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[var(--muted-foreground)]">
                ${ICONS.loader}<span>绘制中…</span>
              </div>
              <div class="px-1 pb-1">
                <div class="text-xs font-bold font-mono truncate">${esc(label)}</div>
                <div class="text-xs text-[var(--muted-foreground)] truncate">正在生成视觉意象</div>
              </div>
            </div>
          `;
        }).join('')}

        ${entries.map(item => {
          const isRoot = item.kind === 'root';
          const rootObj = isRoot ? state.rootsDb[item.target] : null;
          const wordObj = !isRoot ? findWord(item.target) : null;
          const displayTitle = isRoot ? (rootObj?.root || `-${item.target}-`) : item.target;
          const subMeaning = isRoot ? (rootObj?.meaning || '词根母图') : (wordObj?.zh || '');
          const actAttrs = isRoot
            ? `data-action="jump-root" data-root="${esc(item.target)}"`
            : `data-action="open-word" data-word="${esc(item.target)}"`;

          return `
            <button type="button" ${actAttrs} class="m-card m-tap p-2 text-left space-y-2">
              <div class="relative aspect-square rounded-2xl overflow-hidden bg-[var(--content)]">
                <img src="${esc(item.url)}" alt="${esc(displayTitle)} 视觉助记图" class="w-full h-full object-cover block" loading="lazy" />
                <span class="absolute top-2 left-2 px-2 py-0.5 rounded-full text-xs font-bold backdrop-blur-md"
                  style="background:rgba(15,23,42,0.68); color:#ffffff;">
                  ${isRoot ? '词根母图' : '单词图'}
                </span>
              </div>
              <div class="px-1 pb-1 space-y-0.5">
                <div class="text-xs font-bold font-mono truncate text-[var(--foreground)]">${esc(displayTitle)}</div>
                ${subMeaning ? `<div class="text-xs text-[var(--muted-foreground)] truncate">${esc(subMeaning)}</div>` : ''}
                <div class="text-xs truncate" style="color:var(--primary)">✦ ${esc(item.triggerReason)}</div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    ` : `
      <section class="m-card p-6 text-center space-y-4">
        <div class="w-12 h-12 rounded-2xl bg-[var(--content)] mx-auto flex items-center justify-center" style="color:var(--primary)">
          ${ICONS.image}
        </div>
        <div class="space-y-1">
          <h3 class="text-base font-bold m-0">图墙还是空的</h3>
          <p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">
            用 1 张词根意象母图锚定整族词汇，或在刷卡遗忘时自动触发 AI 视觉助记图，记忆牢度翻倍。
          </p>
        </div>
        <div class="space-y-2 pt-1">
          <button type="button" data-action="gen-root-image" data-root="spect"
            class="m-tap w-full py-3 px-4 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.spark}<span>生成 -spect-（看/审视）词根母图</span>
          </button>
          <button type="button" data-action="gen-root-image" data-root="duc"
            class="m-tap w-full py-3 px-4 rounded-2xl bg-[var(--content)] text-xs font-bold inline-flex items-center justify-center gap-1.5 text-[var(--foreground)]">
            ${ICONS.image}<span>生成 -duc-（引导/带领）词根母图</span>
          </button>
        </div>
      </section>
    `}
  `;
}

function renderLedgerSubView(ctx) {
  const { state, ui } = ctx;
  const refNow = nowMs();
  const allItems = collectTrackedItems(state, refNow);
  const filter = ui.ledgerFilter || 'all';

  const counts = {
    all: allItems.length,
    urgent: allItems.filter(x => x.ret < 0.80).length,
    word: allItems.filter(x => x.kind === 'word').length,
    chunk: allItems.filter(x => x.kind === 'chunk').length
  };

  const filtered = allItems
    .filter(x => {
      if (filter === 'urgent') return x.ret < 0.80;
      if (filter === 'word') return x.kind === 'word';
      if (filter === 'chunk') return x.kind === 'chunk';
      return true;
    })
    .sort((a, b) => a.ret - b.ret);

  const pills = [
    { id: 'all', label: '全部', count: counts.all },
    { id: 'urgent', label: '临界预警', count: counts.urgent },
    { id: 'word', label: '词根词', count: counts.word },
    { id: 'chunk', label: 'Chunk', count: counts.chunk }
  ];

  return `
    <!-- Filter Pills -->
    <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5">
      ${pills.map(p => {
        const active = filter === p.id;
        return `
          <button type="button" data-action="set-ledger-filter" data-filter="${p.id}"
            class="m-tap shrink-0 px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            style="${active
              ? 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary);'
              : 'background:var(--card); color:var(--muted-foreground); border-color:var(--border);'}">
            <span>${p.label}</span>
            <span class="opacity-80 tabular-nums">${p.count}</span>
          </button>
        `;
      }).join('')}
    </div>

    ${filter === 'urgent' && filtered.length > 0 ? `
      <button type="button" data-action="start-study" data-mode="cloze" data-filter="weak"
        class="m-tap w-full py-3 px-4 rounded-2xl text-xs font-bold flex items-center justify-between"
        style="background:color-mix(in srgb, var(--chart-4) 14%, var(--card)); border:1px solid color-mix(in srgb, var(--chart-4) 38%, var(--border)); color:var(--chart-4);">
        <span>立即用原文完形抢救这 ${filtered.length} 个临界词</span>
        <span>开始 →</span>
      </button>
    ` : ''}

    <!-- iOS Grouped Ledger List -->
    ${filtered.length > 0 ? `
      <section class="m-card overflow-hidden divide-y divide-[var(--card-border)]">
        ${filtered.map(entry => {
          const pct = Math.round(entry.ret * 100);
          const stage = getStage(entry.item);
          const retColor = entry.ret < 0.80 ? 'var(--chart-4)' : (entry.ret < 0.90 ? 'var(--chart-3)' : 'var(--chart-2)');
          const actAttrs = entry.kind === 'word'
            ? `data-action="open-word" data-word="${esc(entry.id)}"`
            : `data-action="open-chunk" data-id="${esc(entry.id)}"`;

          return `
            <button type="button" ${actAttrs}
              class="m-tap w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 bg-transparent">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-mono font-bold text-sm text-[var(--foreground)] truncate">${esc(entry.title)}</span>
                  ${entry.hasImage ? `<span class="text-xs font-bold" style="color:var(--chart-3)" title="已有 AI 视觉助记图">✦</span>` : ''}
                  <span class="px-1.5 py-0.5 rounded-full text-xs font-semibold leading-none"
                    style="background:color-mix(in srgb, ${stage.color} 15%, transparent); color:${stage.color};">
                    ${stage.label}
                  </span>
                </div>
                <div class="text-xs text-[var(--muted-foreground)] truncate">${esc(entry.sub)}</div>
              </div>

              <div class="shrink-0 text-right space-y-1">
                <div class="flex items-center justify-end gap-1.5">
                  <span class="text-sm font-extrabold tabular-nums" style="color:${retColor}">${pct}%</span>
                  <div class="w-10 h-1.5 rounded-full bg-[var(--content)] overflow-hidden">
                    <div class="h-full rounded-full" style="width:${pct}%; background:${retColor};"></div>
                  </div>
                </div>
                <div class="text-xs text-[var(--muted-foreground)] tabular-nums">${esc(formatRel(entry.item.nextReview || refNow))}</div>
              </div>
            </button>
          `;
        }).join('')}
      </section>
    ` : `
      <div class="m-card p-6 text-center space-y-1.5">
        <div class="text-sm font-bold">${filter === 'urgent' ? '暂无临界预警词条' : '暂无已入库词条'}</div>
        <p class="text-xs text-[var(--muted-foreground)] m-0">
          ${filter === 'urgent' ? '所有词条的记忆保留率均高于 80%，继续保持！' : '去「精读」或「词根」页添加难词与 Chunk 即可自动追踪遗忘曲线。'}
        </p>
      </div>
    `}
  `;
}

export function renderCurveTab(ctx) {
  const { ui } = ctx;
  const validSubs = ['chart', 'gallery', 'ledger', 'output'];
  const sub = validSubs.includes(ui.curveSub) ? ui.curveSub : 'chart';

  let bodyHtml = '';
  if (sub === 'output') bodyHtml = renderOutputStudio(ctx);
  else if (sub === 'gallery') bodyHtml = renderGallerySubView(ctx);
  else if (sub === 'ledger') bodyHtml = renderLedgerSubView(ctx);
  else bodyHtml = renderChartSubView(ctx);

  return `
    <div class="anim-page px-4 pt-1 pb-6 space-y-3.5">
      <div class="ios-seg grid-cols-4">
        <button type="button" class="ios-seg-btn" data-action="set-curve-sub" data-sub="chart" data-active="${sub === 'chart'}">曲线</button>
        <button type="button" class="ios-seg-btn" data-action="set-curve-sub" data-sub="gallery" data-active="${sub === 'gallery'}">图墙</button>
        <button type="button" class="ios-seg-btn" data-action="set-curve-sub" data-sub="ledger" data-active="${sub === 'ledger'}">账本</button>
        <button type="button" class="ios-seg-btn" data-action="set-curve-sub" data-sub="output" data-active="${sub === 'output'}">写作</button>
      </div>
      ${bodyHtml}
    </div>
  `;
}

export function bindCurveEvents() {}

export function handleCurveAction(act, el, ctx) {
  switch (act) {
    case 'set-curve-sub':
      ctx.ui.curveSub = el.dataset.sub || 'chart';
      ctx.render();
      return true;
    case 'set-ledger-filter':
      ctx.ui.ledgerFilter = el.dataset.filter || 'all';
      ctx.render();
      return true;
    case 'jump-urgent-ledger':
      ctx.ui.curveSub = 'ledger';
      ctx.ui.ledgerFilter = 'urgent';
      ctx.render();
      return true;
    default:
      return false;
  }
}

// Memory Curve, Visual Mnemonic Magazine Wall, Fullscreen Lightbox & Analytics View (WT-2 v3)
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

const WEEKDAY_CN = ['日', '一', '二', '三', '四', '五', '六'];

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

function getDotStageColor(entry) {
  if (entry.ret < 0.80) return '#FF6B4A'; // Coral urgent
  const item = entry.item || {};
  if ((item.reps || 0) === 0) return '#7C3AED'; // Violet new
  const stab = Number(item.stability) || 0;
  if (stab < 3) return '#F59E0B'; // Amber short-term
  if (stab < 14) return '#2563EB'; // Cobalt consolidating
  return '#10B981'; // Emerald mastered
}

function buildCurvePath(stabilityDays, xOf, yOf, maxDays = 14, steps = 44) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * maxDays;
    // Aligned with FSRS-v4 power-law forgetting curve: R(t, S) = (1 + 9/16 * (t/S))^-0.5
    const r = Math.max(0.05, Math.min(1, Math.pow(1 + (9 / 16) * (t / stabilityDays), -0.5)));
    const x = xOf(t).toFixed(1);
    const y = yOf(r).toFixed(1);
    d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
  }
  return d;
}

function renderEbbinghausSvg(items, refNow) {
  const svgW = 360;
  const svgH = 220;
  const padL = 44;
  const padR = 14;
  const padT = 20;
  const padB = 34;
  const plotW = svgW - padL - padR; // 302
  const plotH = svgH - padT - padB; // 166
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
  const midArea = `${pathMid} L ${xOf(maxDays).toFixed(1)} ${yOf(0).toFixed(1)} L ${xOf(0).toFixed(1)} ${yOf(0).toFixed(1)} Z`;

  const dotsSvg = items.map(entry => {
    const elapsed = Math.max(0.08, Math.min(maxDays, (refNow - (entry.item.lastReviewed || refNow)) / DAY_MS));
    const cx = xOf(elapsed).toFixed(1);
    const cy = yOf(entry.ret).toFixed(1);
    const isUrgent = entry.ret < 0.80;
    const color = getDotStageColor(entry);
    const actAttrs = entry.kind === 'word'
      ? `data-action="open-word" data-word="${esc(entry.id)}"`
      : `data-action="open-chunk" data-id="${esc(entry.id)}"`;

    return `
      <g class="tree-node" ${actAttrs} role="button" tabindex="0">
        ${isUrgent
          ? `<circle cx="${cx}" cy="${cy}" r="10" fill="#FF6B4A" opacity="0.22" />`
          : `<circle cx="${cx}" cy="${cy}" r="8" fill="${color}" opacity="0.14" />`}
        <circle cx="${cx}" cy="${cy}" r="5.2" fill="${color}" stroke="var(--card)" stroke-width="1.8" />
        <title>${esc(entry.title)} · 保留率 ${Math.round(entry.ret * 100)}%</title>
      </g>
    `;
  }).join('');

  const y80 = yOf(0.8);
  const pillW = 112;
  const pillH = 20;
  const pillX = svgW - padR - pillW - 2;
  const pillY = Math.max(2, y80 - pillH - 4);

  return `
    <section class="m-card p-4 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <span>📈</span><span>艾宾浩斯 · FSRS 多维记忆曲线</span>
          </h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">点击任意彩色圆点直达词条精析</p>
        </div>
        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums shrink-0"
          style="background:color-mix(in srgb, #10B981 14%, var(--card)); color:#059669;">
          ${items.length} 词条
        </span>
      </div>

      <div class="w-full overflow-hidden">
        <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full h-auto block" role="img" aria-label="艾宾浩斯遗忘曲线与词汇分布图">
          <defs>
            <!-- Emerald Strong Curve Area Gradient -->
            <linearGradient id="ebStrongAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#10B981" stop-opacity="0.30" />
              <stop offset="55%" stop-color="#10B981" stop-opacity="0.11" />
              <stop offset="100%" stop-color="#10B981" stop-opacity="0.01" />
            </linearGradient>
            <!-- Cobalt Mid Curve Area Gradient -->
            <linearGradient id="ebMidAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#2563EB" stop-opacity="0.14" />
              <stop offset="100%" stop-color="#2563EB" stop-opacity="0.00" />
            </linearGradient>
            <!-- Vibrant Curve Stroke Gradients -->
            <linearGradient id="ebWeakStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#FF6B4A" />
              <stop offset="100%" stop-color="#F59E0B" />
            </linearGradient>
            <linearGradient id="ebMidStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#2563EB" />
              <stop offset="100%" stop-color="#7C3AED" />
            </linearGradient>
            <linearGradient id="ebStrongStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#34D399" />
              <stop offset="55%" stop-color="#10B981" />
              <stop offset="100%" stop-color="#059669" />
            </linearGradient>
            <!-- Soft Glow Filter for 80% Threshold Line -->
            <filter id="ebThreshGlow" x="-10%" y="-80%" width="120%" height="260%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <!-- Horizontal Grid & Y Labels (all font-size="12") -->
          ${yTicks.map(v => {
            const y = yOf(v);
            const isThresh = v === 0.8;
            return `
              ${isThresh ? `
                <line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}"
                  stroke="#FF6B4A" stroke-width="2.4" opacity="0.28" filter="url(#ebThreshGlow)" />
              ` : ''}
              <line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}"
                stroke="${isThresh ? '#FF6B4A' : 'var(--border)'}"
                stroke-width="${isThresh ? '1.6' : '1'}"
                stroke-dasharray="${isThresh ? '5 3' : (v === 0 ? '' : '2 3')}"
                opacity="${isThresh ? '0.95' : '0.68'}" />
              <text x="${padL - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12"
                font-weight="${isThresh ? '700' : '500'}"
                fill="${isThresh ? '#FF6B4A' : 'var(--muted-foreground)'}">${Math.round(v * 100)}%</text>
            `;
          }).join('')}

          <!-- X Axis Labels (font-size="12") -->
          ${xTicks.map(d => {
            const x = xOf(d).toFixed(1);
            return `
              <line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 5}" stroke="var(--border)" stroke-width="1" />
              <text x="${x}" y="${padT + plotH + 22}" text-anchor="middle" font-size="12" font-weight="500"
                fill="var(--muted-foreground)">${d === 0 ? '0d' : `${d}d`}</text>
            `;
          }).join('')}

          <!-- Gradient Area Fills & Smooth Multi-Curves -->
          <path d="${strongArea}" fill="url(#ebStrongAreaGrad)" />
          <path d="${midArea}" fill="url(#ebMidAreaGrad)" />
          <path d="${pathWeak}" fill="none" stroke="url(#ebWeakStroke)" stroke-width="2" stroke-dasharray="5 3" stroke-linecap="round" opacity="0.88" />
          <path d="${pathMid}" fill="none" stroke="url(#ebMidStroke)" stroke-width="2.4" stroke-linecap="round" opacity="0.9" />
          <path d="${pathStrong}" fill="none" stroke="url(#ebStrongStroke)" stroke-width="2.8" stroke-linecap="round" />

          <!-- Glowing 80% Threshold Pill Label (font-size="12") -->
          <rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW}" height="${pillH}" rx="10"
            fill="color-mix(in srgb, #FF6B4A 16%, var(--card))" stroke="color-mix(in srgb, #FF6B4A 48%, transparent)" stroke-width="1" />
          <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(pillY + 14).toFixed(1)}" text-anchor="middle"
            font-size="12" font-weight="700" fill="#FF6B4A">80% 复习临界</text>

          <!-- Interactive Plotted User Items -->
          ${dotsSvg}
        </svg>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
        <div class="flex items-center gap-3 flex-wrap">
          <span class="inline-flex items-center gap-1 font-semibold" style="color:#FF6B4A;">
            <span class="w-2.5 h-1 rounded-full inline-block" style="background:#FF6B4A;"></span>新学/临界
          </span>
          <span class="inline-flex items-center gap-1 font-semibold" style="color:#2563EB;">
            <span class="w-2.5 h-1 rounded-full inline-block" style="background:#2563EB;"></span>巩固曲线
          </span>
          <span class="inline-flex items-center gap-1 font-semibold" style="color:#10B981;">
            <span class="w-2.5 h-1 rounded-full inline-block" style="background:#10B981;"></span>长期掌握
          </span>
        </div>
        <span class="font-medium">● 可点词条</span>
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
  const peakDay = forecast.reduce((best, d) => (d.count > best.count ? d : best), forecast[0] || { label: '今', count: 0 });
  const heavyThresh = Math.max(5, Math.ceil(maxVal * 0.7));

  const svgW = 360;
  const svgH = 144;
  const padL = 12;
  const padR = 12;
  const baseY = 114;
  const maxBarH = 74;
  const innerW = svgW - padL - padR; // 336
  const slotW = innerW / forecast.length; // 24
  const barW = 15;

  const barsSvg = forecast.map((d, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const x = cx - barW / 2;
    const h = d.count > 0 ? Math.max(10, (d.count / maxVal) * maxBarH) : 5;
    const y = baseY - h;
    const isToday = idx === 0;
    const isHeavy = !isToday && (d.count >= heavyThresh || d.urgentCount >= 2);
    const isLight = !isToday && !isHeavy && d.count > 0 && d.count <= 2;

    let barFill = 'var(--content)';
    let countColor = 'var(--muted-foreground)';
    if (d.count > 0) {
      if (isToday) {
        barFill = 'url(#wfTodayGrad)';
        countColor = '#FF6B4A';
      } else if (isHeavy) {
        barFill = 'url(#wfHeavyGrad)';
        countColor = '#EA580C';
      } else if (isLight) {
        barFill = 'url(#wfEmeraldGrad)';
        countColor = '#059669';
      } else {
        barFill = 'url(#wfSteadyGrad)';
        countColor = '#2563EB';
      }
    }

    // Space X labels cleanly so font-size="12" never overlaps
    const showXLabel = isToday || idx === 3 || idx === 6 || idx === 9 || idx === 13;

    return `
      ${isToday && d.count > 0 ? `
        <rect x="${(x - 2).toFixed(1)}" y="${(y - 2).toFixed(1)}" width="${barW + 4}" height="${(h + 4).toFixed(1)}" rx="7"
          fill="none" stroke="color-mix(in srgb, #FF6B4A 45%, transparent)" stroke-width="1.5" />
      ` : ''}
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="5.5" fill="${barFill}">
        <title>${esc(d.label)}：待复习 ${d.count} 项</title>
      </rect>
      ${d.count > 0 ? `
        <text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700"
          fill="${countColor}">${d.count}</text>
      ` : ''}
      ${showXLabel ? `
        <text x="${cx.toFixed(1)}" y="134" text-anchor="middle" font-size="12"
          font-weight="${isToday ? '800' : '500'}"
          fill="${isToday ? '#FF6B4A' : 'var(--muted-foreground)'}">${esc(d.label)}</text>
      ` : ''}
    `;
  }).join('');

  return `
    <section class="m-card p-4 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <span>📊</span><span>未来 14 天复习负载预测</span>
          </h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">提前预见复习波峰，均衡安排新词入库</p>
        </div>
        <span class="px-2.5 py-1 rounded-full text-xs font-bold tabular-nums shrink-0"
          style="background:color-mix(in srgb, #2563EB 13%, var(--card)); color:#2563EB;">
          共 ${total14} 项
        </span>
      </div>

      <div class="w-full overflow-hidden">
        <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full h-auto block" role="img" aria-label="未来14天复习负载柱状图">
          <defs>
            <!-- Today: Coral to Cobalt vibrant gradient -->
            <linearGradient id="wfTodayGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FF6B4A" />
              <stop offset="100%" stop-color="#2563EB" />
            </linearGradient>
            <!-- Heavy load: Amber to Coral gradient -->
            <linearGradient id="wfHeavyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FF6B4A" />
              <stop offset="100%" stop-color="#F59E0B" />
            </linearGradient>
            <!-- Steady days: Emerald to Cobalt gradient -->
            <linearGradient id="wfSteadyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#2563EB" />
              <stop offset="100%" stop-color="#10B981" />
            </linearGradient>
            <!-- Light days: Fresh Emerald gradient -->
            <linearGradient id="wfEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#34D399" />
              <stop offset="100%" stop-color="#10B981" />
            </linearGradient>
          </defs>

          <line x1="${padL}" y1="${baseY}" x2="${svgW - padR}" y2="${baseY}" stroke="var(--border)" stroke-width="1.2" />
          ${barsSvg}
        </svg>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)] pt-1 border-t border-[var(--card-border)]">
        <div class="flex items-center gap-2.5 flex-wrap">
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:linear-gradient(180deg,#FF6B4A,#2563EB);"></span>今日 ${todayCount}</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:linear-gradient(180deg,#FF6B4A,#F59E0B);"></span>高峰 (${esc(peakDay.label)}·${peakDay.count})</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:linear-gradient(180deg,#2563EB,#10B981);"></span>平稳</span>
        </div>
        <span>日均 <strong class="text-[var(--foreground)] tabular-nums">${(total14 / 14).toFixed(1)}</strong></span>
      </div>
    </section>
  `;
}

function renderActivityHeatmap(state, refNow) {
  const history = state.history || {};
  const freezeDates = new Set(Array.isArray(state.streakFreezeUsedDates) ? state.streakFreezeUsedDates : []);
  const streakFreezes = Number.isFinite(Number(state.streakFreezes)) ? Number(state.streakFreezes) : 2;

  const days = [];
  for (let offset = 27; offset >= 0; offset--) {
    const d = new Date(refNow - offset * DAY_MS);
    const key = d.toISOString().slice(0, 10);
    days.push({
      key,
      dow: WEEKDAY_CN[d.getDay()],
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      count: Number(history[key] || 0),
      frozen: freezeDates.has(key),
      isToday: offset === 0
    });
  }

  // Compute current consecutive study streak (allowing today=0 if yesterday>0, and honoring streak freezes)
  let streak = 0;
  const startIdx = (days[27].count > 0 || days[27].frozen) ? 27 : 26;
  for (let i = startIdx; i >= 0; i--) {
    if (days[i].count > 0 || days[i].frozen) streak++;
    else break;
  }

  const total28 = days.reduce((s, d) => s + d.count, 0);
  const activeDays = days.filter(d => d.count > 0).length;

  // Crisp 5-level Emerald (#10B981) intensity scale
  const levelStyle = (cnt, frozen) => {
    if (cnt <= 0 && frozen) {
      return {
        bg: 'color-mix(in srgb, #2563EB 18%, var(--content))',
        fg: '#2563EB'
      };
    }
    if (cnt <= 0) {
      return { bg: 'var(--content)', fg: 'var(--muted-foreground)' };
    }
    if (cnt <= 5) {
      return { bg: 'color-mix(in srgb, #10B981 24%, var(--content))', fg: '#047857' };
    }
    if (cnt <= 11) {
      return { bg: 'color-mix(in srgb, #10B981 48%, var(--content))', fg: '#065F46' };
    }
    if (cnt <= 17) {
      return { bg: 'color-mix(in srgb, #10B981 76%, var(--card))', fg: '#ffffff' };
    }
    return { bg: 'linear-gradient(135deg, #10B981, #059669)', fg: '#ffffff' };
  };

  const colHeaders = days.slice(0, 7).map(d => d.dow);

  return `
    <section class="m-card p-4 space-y-3">
      <div class="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <h2 class="text-sm font-extrabold m-0 flex items-center gap-1.5">
            <span>🌿</span><span>近 28 天翡翠学习热力图</span>
          </h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0">活跃 ${activeDays}/28 天 · 累计复习 ${total28} 次</p>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="px-2.5 py-1 rounded-full text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
            style="background:linear-gradient(135deg, color-mix(in srgb, #FF6B4A 18%, var(--card)), color-mix(in srgb, #F59E0B 18%, var(--card))); color:#EA580C; border:1px solid color-mix(in srgb, #FF6B4A 32%, transparent);">
            ${ICONS.flame}<span>${streak} 天连胜</span>
          </span>
          <span class="px-2.5 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0"
            title="连续打卡冰冻保护盾：漏学一天自动守护连胜"
            style="background:color-mix(in srgb, #2563EB 13%, var(--card)); color:#2563EB; border:1px solid color-mix(in srgb, #2563EB 28%, transparent);">
            ${ICONS.shield}<span>护盾 ×${streakFreezes}</span>
          </span>
        </div>
      </div>

      <!-- Aligned Weekday Headers -->
      <div class="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-[var(--muted-foreground)]">
        ${colHeaders.map(w => `<span>周${w}</span>`).join('')}
      </div>

      <!-- 28-Day 5-Level Emerald Grid -->
      <div class="grid grid-cols-7 gap-2">
        ${days.map(d => {
          const st = levelStyle(d.count, d.frozen);
          const todayRing = d.isToday
            ? 'box-shadow:0 0 0 2.5px #10B981, 0 0 0 5px color-mix(in srgb, #10B981 24%, transparent);'
            : '';
          const cellText = d.count > 0 ? d.count : (d.frozen ? '❄' : '·');
          return `
            <div title="${esc(d.key)}（周${d.dow}）：${d.count > 0 ? `复习 ${d.count} 次` : (d.frozen ? '使用护盾保持连胜' : '暂无记录')}"
              class="relative aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-extrabold tabular-nums transition-transform"
              style="background:${st.bg}; color:${st.fg}; ${todayRing}">
              <span>${cellText}</span>
            </div>
          `;
        }).join('')}
      </div>

      <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] pt-0.5">
        <span>4 周前</span>
        <div class="flex items-center gap-1.5">
          <span>少</span>
          ${[0, 3, 9, 15, 22].map(v => {
            const st = levelStyle(v, false);
            return `<span class="w-3.5 h-3.5 rounded-[5px] inline-block border border-[var(--card-border)]" style="background:${st.bg};"></span>`;
          }).join('')}
          <span>多</span>
        </div>
        <span class="font-bold" style="color:#059669;">今日 ●</span>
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
    <!-- 3 Vibrant KPI Cards -->
    <div class="grid grid-cols-3 gap-2.5">
      <div class="m-card p-3.5 text-center space-y-1 relative overflow-hidden">
        <div class="absolute top-0 inset-x-0 h-1" style="background:${avgRet >= 80 ? '#10B981' : '#F59E0B'};"></div>
        <div class="text-xs text-[var(--muted-foreground)] font-semibold">平均保留率</div>
        <div class="text-2xl font-extrabold tabular-nums leading-none" style="color:${avgRet >= 80 ? '#10B981' : '#F59E0B'}">${avgRet}%</div>
      </div>
      <button type="button" data-action="jump-urgent-ledger" class="m-card m-tap p-3.5 text-center space-y-1 relative overflow-hidden">
        <div class="absolute top-0 inset-x-0 h-1" style="background:${urgentCount > 0 ? '#FF6B4A' : '#10B981'};"></div>
        <div class="text-xs text-[var(--muted-foreground)] font-semibold">临界预警</div>
        <div class="text-2xl font-extrabold tabular-nums leading-none" style="color:${urgentCount > 0 ? '#FF6B4A' : '#10B981'}">${urgentCount}</div>
      </button>
      <div class="m-card p-3.5 text-center space-y-1 relative overflow-hidden">
        <div class="absolute top-0 inset-x-0 h-1" style="background:linear-gradient(90deg, #2563EB, #7C3AED);"></div>
        <div class="text-xs text-[var(--muted-foreground)] font-semibold">长期掌握</div>
        <div class="text-2xl font-extrabold tabular-nums leading-none" style="color:#2563EB;">${masteredCount}</div>
      </div>
    </div>

    <!-- Gradient-Filled Ebbinghaus Multi-Curve SVG -->
    ${renderEbbinghausSvg(items, refNow)}

    <!-- Colorful 14-Day Workload Forecast Bar Chart SVG -->
    ${renderWorkloadForecastSvg(state)}

    <!-- Emerald 28-Day Study Activity Heatmap -->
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
    <!-- Editorial Magazine Header -->
    <div class="m-card p-3.5 flex items-center justify-between gap-2"
      style="background:linear-gradient(135deg, color-mix(in srgb, #7C3AED 8%, var(--card)), color-mix(in srgb, #FF6B4A 6%, var(--card)));">
      <div class="min-w-0">
        <div class="text-sm font-extrabold flex items-center gap-1.5">
          <span>🖼️</span><span>AI 助记图杂志墙</span>
        </div>
        <div class="text-xs text-[var(--muted-foreground)] truncate">
          已收藏 ${entries.length} 幅 · 策略：${esc(policy)} · 点击全屏赏析
        </div>
      </div>
      <button type="button" data-action="open-settings"
        class="m-tap shrink-0 px-3 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs font-bold text-[var(--foreground)]">
        策略设置
      </button>
    </div>

    ${entries.length > 0 || pendingKeys.length > 0 ? `
      <div class="grid grid-cols-2 gap-3">
        ${pendingKeys.map(pk => {
          const [pKind, ...rest] = pk.split(':');
          const pTarget = rest.join(':');
          const label = pKind === 'root' ? (state.rootsDb[pTarget]?.root || pTarget) : pTarget;
          return `
            <div class="m-card overflow-hidden p-0">
              <div class="aspect-[4/5] shimmer flex flex-col items-center justify-center gap-2 p-3 text-center text-xs font-bold text-[var(--muted-foreground)]">
                ${ICONS.loader}
                <span>正在绘制杂志插画…</span>
                <span class="font-mono text-[var(--foreground)] truncate max-w-full">${esc(label)}</span>
              </div>
            </div>
          `;
        }).join('')}

        ${entries.map(item => {
          const isRoot = item.kind === 'root';
          const rootObj = isRoot ? state.rootsDb[item.target] : null;
          const wordObj = !isRoot ? findWord(item.target) : null;
          const displayTitle = isRoot ? (rootObj?.root || `-${item.target}-`) : item.target;
          const subMeaning = isRoot ? (rootObj?.meaning || '词根意象母图') : (wordObj?.zh || '');

          return `
            <button type="button"
              data-action="open-lightbox"
              data-key="${esc(item.key)}"
              data-url="${esc(item.url)}"
              data-title="${esc(displayTitle)}"
              data-subtitle="${esc(subMeaning)}"
              data-kind="${esc(item.kind)}"
              data-target="${esc(item.target)}"
              data-reason="${esc(item.triggerReason)}"
              class="m-card m-tap group relative aspect-[4/5] w-full overflow-hidden p-0 text-left block border-0">
              <img src="${esc(item.url)}" alt="${esc(displayTitle)} 视觉助记图"
                class="w-full h-full object-cover block" loading="lazy" />

              <!-- Top Row: Editorial Type Badge + Zoom Icon -->
              <div class="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-1.5">
                <span class="px-2.5 py-0.5 rounded-full text-xs font-bold backdrop-blur-md shadow-sm"
                  style="${isRoot
                    ? 'background:rgba(16,185,129,0.88); color:#ffffff;'
                    : 'background:rgba(37,99,235,0.86); color:#ffffff;'}">
                  ${isRoot ? '🌿 词根母图' : '✦ 单词助记'}
                </span>
                <span class="w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center shadow-sm"
                  style="background:rgba(15,23,42,0.58); color:#ffffff;" aria-hidden="true">
                  ${ICONS.zoomIn}
                </span>
              </div>

              <!-- Editorial Bottom Gradient Caption -->
              <div class="absolute inset-x-0 bottom-0 pt-10 pb-3 px-3 space-y-0.5"
                style="background:linear-gradient(to top, rgba(15,23,42,0.92) 0%, rgba(15,23,42,0.58) 62%, transparent 100%);">
                <div class="font-mono text-sm font-extrabold text-white truncate tracking-tight">
                  ${esc(displayTitle)}
                </div>
                ${subMeaning ? `
                  <div class="text-xs text-white/90 truncate font-medium">${esc(subMeaning)}</div>
                ` : ''}
                <div class="text-xs font-bold truncate pt-0.5" style="color:#FBBF24;">
                  ✦ ${esc(item.triggerReason)}
                </div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    ` : `
      <section class="m-card p-6 text-center space-y-4">
        <div class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
          style="background:linear-gradient(135deg, color-mix(in srgb, #10B981 18%, var(--card)), color-mix(in srgb, #2563EB 18%, var(--card))); color:#059669;">
          ${ICONS.image}
        </div>
        <div class="space-y-1">
          <h3 class="text-base font-extrabold m-0">AI 助记图杂志墙虚位以待</h3>
          <p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">
            用 1 张词根意象母图锚定整族词汇，或在刷卡遗忘时自动触发 AI 视觉助记图，记忆牢度翻倍。
          </p>
        </div>
        <div class="space-y-2 pt-1">
          <button type="button" data-action="gen-root-image" data-root="spect"
            class="m-tap w-full py-3 px-4 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style="background:linear-gradient(135deg, #10B981, #059669); color:#ffffff;">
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

function renderLightboxModal(lb) {
  if (!lb || !lb.url) return '';
  const isRoot = lb.kind === 'root';
  const inspectAttrs = isRoot
    ? `data-action="jump-root" data-root="${esc(lb.target)}"`
    : `data-action="open-word" data-word="${esc(lb.target)}"`;

  return `
    <div class="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      data-action="close-lightbox-bg" role="dialog" aria-modal="true" aria-label="${esc(lb.title)} 全屏助记图预览">
      <div class="anim-card w-full max-w-[400px] rounded-[28px] overflow-hidden bg-[var(--card)] border border-[var(--border)] shadow-2xl">
        <!-- High-Res Image Stage -->
        <div class="relative bg-slate-950">
          <img src="${esc(lb.url)}" alt="${esc(lb.title)} 高清助记图"
            class="w-full max-h-[54vh] object-contain block mx-auto" />
          <span class="absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-bold backdrop-blur-md"
            style="${isRoot
              ? 'background:rgba(16,185,129,0.9); color:#ffffff;'
              : 'background:rgba(37,99,235,0.9); color:#ffffff;'}">
            ${isRoot ? '🌿 词根意象母图' : '✦ 单词视觉助记'}
          </span>
          <button type="button" data-action="close-lightbox" aria-label="关闭全屏预览"
            class="m-tap absolute top-3 right-3 w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center"
            style="background:rgba(15,23,42,0.68); color:#ffffff;">
            ${ICONS.close}
          </button>
        </div>

        <!-- Editorial Caption & Quick Inspect Actions -->
        <div class="p-4 space-y-3.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1 space-y-1">
              <h3 class="text-xl font-extrabold font-mono m-0 text-[var(--foreground)] break-words">
                ${esc(lb.title)}
              </h3>
              ${lb.subtitle ? `
                <div class="text-sm font-semibold text-[var(--foreground)]">${esc(lb.subtitle)}</div>
              ` : ''}
            </div>
            ${!isRoot && lb.target ? `
              <button type="button" data-action="speak" data-text="${esc(lb.target)}" aria-label="朗读单词"
                class="m-tap w-10 h-10 rounded-2xl bg-[var(--content)] shrink-0 flex items-center justify-center text-[var(--foreground)]">
                ${ICONS.volume}
              </button>
            ` : ''}
          </div>

          ${lb.triggerReason ? `
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
              style="background:color-mix(in srgb, #F59E0B 15%, var(--card)); color:#D97706;">
              <span>✦</span><span>${esc(lb.triggerReason)}</span>
            </div>
          ` : ''}

          <div class="grid grid-cols-2 gap-2.5 pt-1">
            <button type="button" ${inspectAttrs}
              class="m-tap py-3 px-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
              style="${isRoot
                ? 'background:linear-gradient(135deg, #10B981, #059669); color:#ffffff;'
                : 'background:var(--primary); color:var(--primary-foreground);'}">
              <span>${isRoot ? '前往词根生长树 →' : '查看单词精析 →'}</span>
            </button>
            <button type="button" data-action="close-lightbox"
              class="m-tap py-3 px-3 rounded-2xl bg-[var(--content)] text-xs font-bold text-[var(--foreground)]">
              关闭预览
            </button>
          </div>
        </div>
      </div>
    </div>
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
        style="background:color-mix(in srgb, #FF6B4A 14%, var(--card)); border:1px solid color-mix(in srgb, #FF6B4A 40%, var(--border)); color:#FF6B4A;">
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
          const retColor = entry.ret < 0.80 ? '#FF6B4A' : (entry.ret < 0.90 ? '#F59E0B' : '#10B981');
          const actAttrs = entry.kind === 'word'
            ? `data-action="open-word" data-word="${esc(entry.id)}"`
            : `data-action="open-chunk" data-id="${esc(entry.id)}"`;

          return `
            <button type="button" ${actAttrs}
              class="m-tap w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 bg-transparent">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-mono font-bold text-sm text-[var(--foreground)] truncate">${esc(entry.title)}</span>
                  ${entry.hasImage ? `<span class="text-xs font-bold" style="color:#F59E0B;" title="已有 AI 视觉助记图">✦</span>` : ''}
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
    ${ui.lightbox ? renderLightboxModal(ui.lightbox) : ''}
  `;
}

export function bindCurveEvents() {}

export function handleCurveAction(act, el, ctx) {
  // If user clicks open-word or jump-root from inside Lightbox, dismiss Lightbox and let app.js execute
  if ((act === 'open-word' || act === 'jump-root') && ctx.ui.lightbox) {
    ctx.ui.lightbox = null;
    return false;
  }

  switch (act) {
    case 'set-curve-sub':
      ctx.playSound?.('tap');
      ctx.ui.curveSub = el.dataset.sub || 'chart';
      ctx.render();
      return true;
    case 'set-ledger-filter':
      ctx.playSound?.('tap');
      ctx.ui.ledgerFilter = el.dataset.filter || 'all';
      ctx.render();
      return true;
    case 'jump-urgent-ledger':
      ctx.playSound?.('tap');
      ctx.ui.curveSub = 'ledger';
      ctx.ui.ledgerFilter = 'urgent';
      ctx.render();
      return true;
    case 'open-lightbox': {
      const key = el.dataset.key || '';
      const cached = key ? ctx.state.images?.[key] : null;
      const url = el.dataset.url || cached?.url || '';
      if (!url) return true;
      const kind = el.dataset.kind || cached?.kind || 'word';
      const target = el.dataset.target || cached?.target || '';
      const title = el.dataset.title || target;
      const subtitle = el.dataset.subtitle || '';
      const triggerReason = el.dataset.reason || cached?.triggerReason || 'AI 视觉助记';
      ctx.ui.lightbox = { url, title, subtitle, kind, target, triggerReason };
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }
    case 'close-lightbox':
    case 'close-lightbox-bg':
      ctx.ui.lightbox = null;
      ctx.render();
      return true;
    default:
      return false;
  }
}

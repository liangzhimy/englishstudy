// Today Home Hub — Calm, Inspiring Mobile Dashboard (WT-1)
import { ICONS } from '../core/icons.js';
import { esc, getTodayCount, getDueItems, getPassageViewData } from '../core/store.js';
import {
  DAY_MS, nowMs, computeRetention, computeXpAndLevel, buildDailyPrescription
} from '../core/srs-fsrs.js';
import { renderProgressRing } from './ui-kit.js';

const POLICY_LABELS = {
  pain_point: '痛点生图',
  root_anchor: '词根母图',
  top3_import: '入库预生图',
  manual: '手动生图'
};

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];

function dateKeyAtOffset(refTime, daysAgo) {
  return new Date(refTime - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

function computeStreak(history = {}, refTime = nowMs()) {
  const todayVal = Number(history[dateKeyAtOffset(refTime, 0)] || 0);
  let offset = todayVal > 0 ? 0 : 1;
  let streak = 0;
  while (offset < 365) {
    const val = Number(history[dateKeyAtOffset(refTime, offset)] || 0);
    if (val <= 0) break;
    streak++;
    offset++;
  }
  return streak;
}

function buildLast7Days(history = {}, refTime = nowMs()) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const ts = refTime - i * DAY_MS;
    const key = new Date(ts).toISOString().slice(0, 10);
    const count = Math.max(0, Number(history[key] || 0));
    const d = new Date(ts);
    days.push({
      key,
      count,
      isToday: i === 0,
      label: i === 0 ? '今' : WEEKDAY_ZH[d.getDay()]
    });
  }
  return days;
}

function renderSevenDaySparkline(days, goal) {
  const maxVal = Math.max(goal || 12, ...days.map(d => d.count), 1);
  const slotW = 320 / days.length;
  const barW = 24;
  const baseY = 43;
  const maxBarH = 34;

  const barsSvg = days.map((d, i) => {
    const cx = slotW * i + slotW / 2;
    const x = cx - barW / 2;
    const h = d.count > 0 ? Math.max(8, Math.round((d.count / maxVal) * maxBarH)) : 5;
    const y = baseY - h;
    const fill = d.isToday
      ? 'var(--primary)'
      : d.count >= (goal || 12)
        ? 'var(--chart-2)'
        : d.count > 0
          ? 'var(--chart-1)'
          : 'var(--content)';
    const opacity = d.isToday ? '1' : d.count > 0 ? '0.42' : '1';
    const labelFill = d.isToday ? 'var(--primary)' : 'var(--muted-foreground)';
    const labelWeight = d.isToday ? '700' : '500';

    return `
      <g>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h}" rx="6"
          fill="${fill}" fill-opacity="${opacity}">
          <title>${esc(d.key)}: ${d.count} 次复习</title>
        </rect>
        <text x="${cx.toFixed(1)}" y="59" text-anchor="middle" font-size="12"
          font-weight="${labelWeight}" fill="${labelFill}">${esc(d.label)}</text>
      </g>
    `;
  }).join('');

  return `
    <svg class="w-full h-16 block" viewBox="0 0 320 64" role="img" aria-label="近7天复习趋势图">
      ${barsSvg}
    </svg>
  `;
}

export function renderTodayTab(ctx) {
  const { state } = ctx;
  const now = nowMs();
  const due = getDueItems();
  const done = getTodayCount();
  const goal = state.dailyGoal || 12;

  const dueWords = due.filter(x => x.kind === 'word').length;
  const dueChunks = due.filter(x => x.kind === 'chunk').length;
  const duePatterns = due.filter(x => x.kind === 'pattern').length;
  const estMinutes = due.length > 0 ? Math.max(1, Math.ceil(due.length * 0.45)) : 3;

  const streak = computeStreak(state.history, now);
  const lvl = computeXpAndLevel(state);
  const policyKey = state.settings?.imagePolicy || 'pain_point';
  const policyLabel = POLICY_LABELS[policyKey] || POLICY_LABELS.pain_point;

  const prescription = buildDailyPrescription(state);
  const urgent = Object.values(state.deckWords || {})
    .filter(w => computeRetention(w, now) < 0.80)
    .sort((a, b) => computeRetention(a, now) - computeRetention(b, now));

  const last7 = buildLast7Days(state.history, now);
  const weekTotal = last7.reduce((sum, d) => sum + d.count, 0);
  const activeDays = last7.filter(d => d.count > 0).length;

  const passages = (state.passages || []).slice(0, 6);

  return `
    <div class="anim-page px-4 pt-3 pb-6 space-y-4">
      <!-- Top Status Bar: Streak + XP Level + Image Policy -->
      <div class="flex items-center justify-between gap-2 overflow-x-auto hide-scrollbar py-0.5">
        <div class="flex items-center gap-2 shrink-0">
          <span class="m-pill" style="color:var(--chart-3)">
            ${ICONS.flame}
            <span class="tabular-nums text-[var(--foreground)]">${streak} 天连胜</span>
          </span>
          <div class="m-pill" title="累计 ${lvl.xp} XP">
            <span class="font-bold tabular-nums" style="color:var(--primary)">Lv.${lvl.level}</span>
            <div class="xp-bar-track" aria-hidden="true">
              <div class="xp-bar-fill" style="width:${Math.max(8, lvl.pct)}%"></div>
            </div>
            <span class="text-xs text-[var(--muted-foreground)] tabular-nums">${lvl.pct}%</span>
          </div>
        </div>
        <button type="button" data-action="open-settings"
          class="m-pill m-tap shrink-0 text-[var(--muted-foreground)]" aria-label="调整生图策略">
          <span style="color:var(--primary)">${ICONS.image}</span>
          <span>${esc(policyLabel)}</span>
        </button>
      </div>

      <!-- Hero Daily Focus Card -->
      <section class="m-card-hero p-5 space-y-5">
        <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
          <span class="font-semibold text-[var(--foreground)]">今日记忆节律</span>
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--content)] font-medium tabular-nums">
            <span>预计 ${estMinutes} 分钟</span>
            ${due.length > 0 ? `<span>·</span><span>${dueWords}词${dueChunks > 0 ? ` ${dueChunks}语块` : ''}${duePatterns > 0 ? ` ${duePatterns}句型` : ''}</span>` : ''}
          </span>
        </div>

        ${renderProgressRing(done, goal, due.length)}

        <button type="button" data-action="start-study" data-mode="mixed" data-filter="due"
          class="m-tap m-cta-primary w-full py-4 px-5 rounded-2xl text-sm font-bold flex items-center justify-center gap-2.5">
          ${ICONS.play}
          <span>开始今日沉浸复习</span>
          ${due.length > 0
            ? `<span class="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums" style="background:rgba(255,255,255,0.22)">${due.length}</span>`
            : `<span class="px-2 py-0.5 rounded-full text-xs font-semibold" style="background:rgba(255,255,255,0.2)">自由巩固</span>`}
        </button>
      </section>

      <!-- Urgent Forgetting Rescue Pill -->
      ${urgent.length > 0 ? `
        <button type="button" data-action="start-study" data-mode="cloze" data-filter="weak"
          class="m-rescue-pill m-tap w-full p-4 text-left flex items-center justify-between gap-3">
          <div class="min-w-0 space-y-1.5">
            <div class="flex items-center gap-2">
              <span class="w-2 h-2 rounded-full shrink-0" style="background:var(--chart-4)"></span>
              <span class="text-sm font-bold text-[var(--foreground)]">抢救 ${urgent.length} 个临界遗忘词</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <span>保留率 &lt; 80%</span>
              <span>·</span>
              <span class="font-mono font-semibold text-[var(--foreground)] truncate">
                ${urgent.slice(0, 3).map(w => esc(w.word)).join(' · ')}
              </span>
            </div>
          </div>
          <span class="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold"
            style="background:color-mix(in srgb, var(--chart-4) 14%, var(--card)); color:var(--chart-4)">
            <span>完形抢救</span>
            ${ICONS.chevRight}
          </span>
        </button>
      ` : ''}

      <!-- 2x1 Crisp Action Tiles -->
      <div class="grid grid-cols-2 gap-3">
        <button type="button" data-action="open-import"
          class="m-card m-tap p-4 text-left space-y-3 flex flex-col justify-between">
          <div class="w-10 h-10 rounded-2xl flex items-center justify-center"
            style="background:color-mix(in srgb, var(--primary) 12%, var(--content)); color:var(--primary)">
            ${ICONS.wand}
          </div>
          <div class="space-y-0.5">
            <div class="text-sm font-bold text-[var(--foreground)]">AI 粘贴精读</div>
            <div class="text-xs text-[var(--muted-foreground)]">提纯难词、词根与语块</div>
          </div>
        </button>

        <button type="button" data-action="start-ai-quiz" data-focus="mixed"
          class="m-card m-tap p-4 text-left space-y-3 flex flex-col justify-between">
          <div class="w-10 h-10 rounded-2xl flex items-center justify-center"
            style="background:color-mix(in srgb, var(--chart-2) 12%, var(--content)); color:var(--chart-2)">
            ${ICONS.quiz}
          </div>
          <div class="space-y-0.5">
            <div class="text-sm font-bold text-[var(--foreground)]">AI 专项练习</div>
            <div class="text-xs text-[var(--muted-foreground)]">词根推义 · 语块升级</div>
          </div>
        </button>
      </div>

      <!-- Smart Daily Prescription Card -->
      <section class="m-card p-4 space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="space-y-0.5">
            <div class="inline-flex items-center gap-1.5 text-xs font-semibold" style="color:var(--primary)">
              ${ICONS.spark}
              <span>今日学习处方</span>
            </div>
            <h2 class="text-sm font-bold text-[var(--foreground)] m-0">${esc(prescription.headline)}</h2>
          </div>
        </div>
        <ol class="m-0 p-0 list-none space-y-2">
          ${(prescription.steps || []).slice(0, 3).map((step, idx) => `
            <li class="m-soft px-3 py-2.5 flex items-center gap-2.5 text-xs">
              <span class="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-xs font-bold tabular-nums"
                style="background:${idx === 0 ? 'var(--primary)' : 'var(--card)'}; color:${idx === 0 ? 'var(--primary-foreground)' : 'var(--muted-foreground)'}; border:1px solid var(--card-border)">
                ${idx + 1}
              </span>
              <span class="text-[var(--foreground)] leading-snug">${esc(step)}</span>
            </li>
          `).join('')}
        </ol>
      </section>

      <!-- 7-Day Activity Mini-Bar Sparkline -->
      <section class="m-card p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-bold text-[var(--foreground)] m-0">近 7 天学习节奏</h2>
            <p class="text-xs text-[var(--muted-foreground)] m-0 mt-0.5">活跃 ${activeDays}/7 天 · 累计 ${weekTotal} 次有效提取</p>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-semibold tabular-nums" style="color:var(--primary)">
            今日 ${done} 次
          </span>
        </div>
        ${renderSevenDaySparkline(last7, goal)}
      </section>

      <!-- Swipeable Horizontal Recent Readings Carousel -->
      <section class="space-y-2.5">
        <div class="flex items-center justify-between px-0.5">
          <div class="flex items-center gap-2">
            <h2 class="text-sm font-bold text-[var(--foreground)] m-0">最近精读</h2>
            <span class="text-xs text-[var(--muted-foreground)] tabular-nums">${passages.length} 篇</span>
          </div>
          <button type="button" data-action="open-import"
            class="m-tap text-xs font-semibold inline-flex items-center gap-1" style="color:var(--primary)">
            <span>导入新语料</span>
            ${ICONS.chevRight}
          </button>
        </div>

        ${passages.length > 0 ? `
          <div class="carousel-track hide-scrollbar -mx-4 px-4 pb-1">
            ${passages.map(p => {
              const a = getPassageViewData(p);
              const snippet = (p.text || '').replace(/\s+/g, ' ').trim().slice(0, 78);
              return `
                <button type="button" data-action="open-passage" data-id="${esc(p.id)}"
                  class="carousel-card m-card m-tap p-4 text-left flex flex-col justify-between gap-3">
                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="px-2.5 py-0.5 rounded-full bg-[var(--content)] text-xs font-semibold text-[var(--muted-foreground)] truncate max-w-[160px]">
                        ${esc(p.category || '精读资料')}
                      </span>
                      <span class="text-xs font-semibold shrink-0" style="color:${a.isAI ? 'var(--chart-2)' : 'var(--primary)'}">
                        ${a.isAI ? '✦ AI 精析' : '词根引擎'}
                      </span>
                    </div>
                    <div class="text-sm font-bold text-[var(--foreground)] leading-snug line-clamp-2">
                      ${esc(p.title)}
                    </div>
                    <p class="text-xs text-[var(--muted-foreground)] leading-relaxed line-clamp-2 m-0">
                      ${esc(snippet)}${snippet.length >= 78 ? '…' : ''}
                    </p>
                  </div>
                  <div class="flex items-center justify-between pt-2.5 border-t border-[var(--card-border)] text-xs">
                    <span class="text-[var(--muted-foreground)] tabular-nums">
                      ${a.words.length} 难词 · ${a.chunks.length} 语块
                    </span>
                    <span class="font-semibold inline-flex items-center gap-0.5" style="color:var(--primary)">
                      <span>继续精读</span>
                      ${ICONS.chevRight}
                    </span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        ` : `
          <button type="button" data-action="open-import"
            class="m-card m-tap w-full p-5 text-center text-xs text-[var(--muted-foreground)]">
            暂无精读文章，轻点导入第一篇英文语料 →
          </button>
        `}
      </section>
    </div>
  `;
}

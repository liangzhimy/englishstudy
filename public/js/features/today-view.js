// Today Home Hub — Joyful App Store Featured Dashboard (WT-1)
import { ICONS } from '../core/icons.js';
import { esc, getTodayCount, getDueItems, getPassageViewData } from '../core/store.js';
import {
  DAY_MS, nowMs, computeRetention, computeXpAndLevel, buildDailyPrescription
} from '../core/srs-fsrs.js';
import { renderProgressRing } from './ui-kit.js';
import { renderMascot } from './mascot-delight.js';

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

function pickMascotState({ dueCount, done, goal, urgentCount, streak }) {
  if (dueCount === 0 && done >= goal) {
    return {
      mood: 'victory',
      message: `太棒了！今日目标已圆满达标，${streak > 0 ? `连续第 ${streak} 天灌溉词根花园` : '新芽蹭蹭往上长'}，去听一段 AI 磨耳朵故事犒劳自己吧！`
    };
  }
  if (done >= goal) {
    return {
      mood: 'cheer',
      message: `已经完成今日 ${done}/${goal} 指标！剩下 ${dueCount} 张卡片随时冲刺，节奏稳得像母语者～`
    };
  }
  if (urgentCount >= 3) {
    return {
      mood: 'encourage',
      message: `小芽发现有 ${urgentCount} 个词正滑向遗忘边缘！现在花 2 分钟完形抢救，记忆稳定度就能直接翻倍！`
    };
  }
  if (done > 0) {
    const left = Math.max(1, goal - done);
    return {
      mood: 'focus',
      message: `状态正热！今天已完成 ${done} 次提取，再打卡 ${left} 张就达成每日目标，继续保持连胜火花！`
    };
  }
  return {
    mood: 'welcome',
    message: streak > 0
      ? `早安！已连续学习 ${streak} 天啦，今天还有 ${dueCount} 张到期卡片等你唤醒，一起给词根浇水吧！`
      : `欢迎来到日光词根花园！今天准备了 ${dueCount} 张科学间隔卡片，轻点下方开启 3 分钟沉浸复习吧！`
  };
}

function renderSevenDaySparkline(days, goal) {
  const safeGoal = Math.max(1, Number(goal) || 12);
  const maxVal = Math.max(safeGoal, ...days.map(d => d.count), 1);
  const slotW = 320 / days.length;
  const barW = 26;
  const baseY = 46;
  const maxBarH = 36;
  const goalY = Math.max(10, baseY - Math.round((safeGoal / maxVal) * maxBarH));

  const barsSvg = days.map((d, i) => {
    const cx = slotW * i + slotW / 2;
    const x = cx - barW / 2;
    const h = d.count > 0 ? Math.max(9, Math.round((d.count / maxVal) * maxBarH)) : 6;
    const y = baseY - h;
    const fill = d.isToday
      ? 'url(#sparkTodayGrad)'
      : d.count >= safeGoal
        ? 'var(--brand-emerald, #10B981)'
        : d.count > 0
          ? 'var(--brand-cobalt, #2563EB)'
          : 'var(--content)';
    const opacity = d.isToday ? '1' : d.count >= safeGoal ? '0.88' : d.count > 0 ? '0.56' : '1';
    const labelFill = d.isToday ? 'var(--brand-coral, #FF6B4A)' : 'var(--muted-foreground)';
    const labelWeight = d.isToday ? '800' : '600';

    return `
      <g>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h}" rx="7"
          fill="${fill}" fill-opacity="${opacity}">
          <title>${esc(d.key)}: ${d.count} 次复习</title>
        </rect>
        <text x="${cx.toFixed(1)}" y="62" text-anchor="middle" font-size="12"
          font-weight="${labelWeight}" fill="${labelFill}">${esc(d.label)}</text>
      </g>
    `;
  }).join('');

  return `
    <svg class="w-full h-[68px] block" viewBox="0 0 320 68" role="img" aria-label="近7天复习趋势图">
      <defs>
        <linearGradient id="sparkTodayGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="var(--brand-amber, #F59E0B)" />
          <stop offset="100%" stop-color="var(--brand-coral, #FF6B4A)" />
        </linearGradient>
      </defs>
      <line x1="8" y1="${goalY}" x2="312" y2="${goalY}"
        stroke="var(--brand-emerald, #10B981)" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.45" />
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
  const freezes = Math.max(0, Number(state.streakFreezes ?? 0));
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
  const mascot = pickMascotState({
    dueCount: due.length,
    done,
    goal,
    urgentCount: urgent.length,
    streak
  });

  const stepColors = [
    'var(--brand-coral, #FF6B4A)',
    'var(--brand-emerald, #10B981)',
    'var(--brand-cobalt, #2563EB)'
  ];

  return `
    <div class="anim-page px-4 pt-3 pb-6 space-y-4">
      <!-- Top Status Bar: Coral Streak + Freeze Shield + Honey Amber XP + Image Policy -->
      <div class="flex items-center justify-between gap-2 overflow-x-auto hide-scrollbar py-0.5">
        <div class="flex items-center gap-2 shrink-0">
          <div class="m-pill min-h-[44px]"
            style="background:color-mix(in srgb, var(--brand-coral, #FF6B4A) 10%, var(--card)); border-color:color-mix(in srgb, var(--brand-coral, #FF6B4A) 26%, var(--card-border));"
            title="连续学习 ${streak} 天 · 连胜冻保护盾 ${freezes} 枚">
            <span class="inline-flex items-center gap-1" style="color:var(--brand-coral, #FF6B4A);">
              ${ICONS.flame}
              <span class="tabular-nums font-extrabold text-[var(--foreground)]">${streak}天</span>
            </span>
            <span class="w-px h-3.5 bg-[var(--border)]" aria-hidden="true"></span>
            <span class="inline-flex items-center gap-0.5 tabular-nums font-bold" style="color:var(--brand-cobalt, #2563EB);">
              ${ICONS.shield}
              <span>${freezes}</span>
            </span>
          </div>

          <div class="m-pill min-h-[44px]"
            style="background:color-mix(in srgb, var(--brand-amber, #F59E0B) 11%, var(--card)); border-color:color-mix(in srgb, var(--brand-amber, #F59E0B) 28%, var(--card-border));"
            title="累计 ${lvl.xp} XP · ${esc(lvl.title || '')}">
            <span class="font-extrabold tabular-nums" style="color:var(--brand-amber, #F59E0B);">Lv.${lvl.level}</span>
            <div class="xp-bar-track" aria-hidden="true">
              <div class="xp-bar-fill" style="width:${Math.max(10, lvl.pct)}%"></div>
            </div>
            <span class="text-xs font-bold text-[var(--foreground)] tabular-nums">${lvl.pct}%</span>
          </div>
        </div>

        <button type="button" data-action="open-settings"
          class="m-pill m-tap shrink-0 text-[var(--foreground)]" aria-label="调整生图策略与偏好">
          <span style="color:var(--brand-violet, #7C3AED);">${ICONS.image}</span>
          <span>${esc(policyLabel)}</span>
        </button>
      </div>

      <!-- Sprout Mascot Companion Banner -->
      ${renderMascot(mascot.mood, { size: 68, message: mascot.message, compact: true })}

      <!-- Hero Daily Focus Card -->
      <section class="m-card-hero p-5 space-y-5">
        <div class="flex items-center justify-between gap-2 text-xs">
          <span class="inline-flex items-center gap-1.5 font-extrabold text-[var(--foreground)]">
            <span style="color:var(--brand-coral, #FF6B4A);">${ICONS.sparkles}</span>
            <span>今日记忆节律</span>
          </span>
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--card)]/90 border border-[var(--card-border)] font-semibold text-[var(--muted-foreground)] tabular-nums">
            <span>预计 ${estMinutes} 分钟</span>
            ${due.length > 0 ? `<span>·</span><span>${dueWords}词${dueChunks > 0 ? ` ${dueChunks}语块` : ''}${duePatterns > 0 ? ` ${duePatterns}句型` : ''}</span>` : ''}
          </span>
        </div>

        ${renderProgressRing(done, goal, due.length)}

        <button type="button" data-action="start-study" data-mode="mixed" data-filter="due"
          class="btn-3d btn-3d-coral w-full py-4 px-5 text-sm">
          ${ICONS.play}
          <span>开始今日沉浸复习</span>
          ${due.length > 0
            ? `<span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums" style="background:rgba(255,255,255,0.24)">${due.length}</span>`
            : `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold" style="background:rgba(255,255,255,0.22)">自由巩固</span>`}
        </button>
      </section>

      <!-- Urgent Forgetting Rescue Pill -->
      ${urgent.length > 0 ? `
        <button type="button" data-action="start-study" data-mode="cloze" data-filter="weak"
          class="m-rescue-pill m-tap w-full p-4 text-left flex items-center justify-between gap-3">
          <div class="min-w-0 space-y-1.5">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:var(--brand-coral, #FF6B4A); box-shadow:0 0 0 4px color-mix(in srgb, var(--brand-coral, #FF6B4A) 22%, transparent);"></span>
              <span class="text-sm font-extrabold text-[var(--foreground)]">抢救 ${urgent.length} 个临界遗忘词</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <span class="font-semibold" style="color:var(--brand-coral, #FF6B4A);">保留率 &lt; 80%</span>
              <span>·</span>
              <span class="font-mono font-bold text-[var(--foreground)] truncate">
                ${urgent.slice(0, 3).map(w => esc(w.word)).join(' · ')}
              </span>
            </div>
          </div>
          <span class="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-extrabold"
            style="background:var(--brand-coral, #FF6B4A); color:#FFFFFF;">
            <span>完形抢救</span>
            ${ICONS.chevRight}
          </span>
        </button>
      ` : ''}

      <!-- Vibrant 2x2 Action Tiles Grid (5-Color Semantic System) -->
      <section class="grid grid-cols-2 gap-3" aria-label="核心学习入口">
        <button type="button" data-action="open-import"
          class="m-card m-tap p-4 text-left space-y-3 flex flex-col justify-between"
          style="background:linear-gradient(155deg, color-mix(in srgb, var(--brand-cobalt, #2563EB) 10%, var(--card)) 0%, var(--card) 68%); border-color:color-mix(in srgb, var(--brand-cobalt, #2563EB) 22%, var(--card-border));">
          <div class="flex items-center justify-between">
            <div class="w-11 h-11 rounded-2xl flex items-center justify-center shadow-xs"
              style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 16%, var(--card)); color:var(--brand-cobalt, #2563EB);">
              ${ICONS.wand}
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full"
              style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 12%, var(--card)); color:var(--brand-cobalt, #2563EB);">精读</span>
          </div>
          <div class="space-y-0.5">
            <div class="text-sm font-extrabold text-[var(--foreground)]">AI 粘贴精读</div>
            <div class="text-xs text-[var(--muted-foreground)] leading-snug">提纯难词、词根与语块</div>
          </div>
        </button>

        <button type="button" data-action="start-ai-quiz" data-focus="mixed"
          class="m-card m-tap p-4 text-left space-y-3 flex flex-col justify-between"
          style="background:linear-gradient(155deg, color-mix(in srgb, var(--brand-emerald, #10B981) 10%, var(--card)) 0%, var(--card) 68%); border-color:color-mix(in srgb, var(--brand-emerald, #10B981) 22%, var(--card-border));">
          <div class="flex items-center justify-between">
            <div class="w-11 h-11 rounded-2xl flex items-center justify-center shadow-xs"
              style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 16%, var(--card)); color:var(--brand-emerald, #10B981);">
              ${ICONS.quiz}
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full"
              style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 12%, var(--card)); color:var(--brand-emerald, #10B981);">测验</span>
          </div>
          <div class="space-y-0.5">
            <div class="text-sm font-extrabold text-[var(--foreground)]">AI 专项练习</div>
            <div class="text-xs text-[var(--muted-foreground)] leading-snug">词根推义 · 语块升级</div>
          </div>
        </button>

        <button type="button" data-action="open-speaking" data-mode="roleplay"
          class="m-card m-tap p-4 text-left space-y-3 flex flex-col justify-between"
          style="background:linear-gradient(155deg, color-mix(in srgb, var(--brand-violet, #7C3AED) 10%, var(--card)) 0%, var(--card) 68%); border-color:color-mix(in srgb, var(--brand-violet, #7C3AED) 22%, var(--card-border));">
          <div class="flex items-center justify-between">
            <div class="w-11 h-11 rounded-2xl flex items-center justify-center shadow-xs"
              style="background:color-mix(in srgb, var(--brand-violet, #7C3AED) 16%, var(--card)); color:var(--brand-violet, #7C3AED);">
              ${ICONS.mic}
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full"
              style="background:color-mix(in srgb, var(--brand-violet, #7C3AED) 12%, var(--card)); color:var(--brand-violet, #7C3AED);">口语</span>
          </div>
          <div class="space-y-0.5">
            <div class="text-sm font-extrabold text-[var(--foreground)]">AI 口语实战</div>
            <div class="text-xs text-[var(--muted-foreground)] leading-snug">场景角色扮演开口练</div>
          </div>
        </button>

        <button type="button" data-action="open-story-radio"
          class="m-card m-tap p-4 text-left space-y-3 flex flex-col justify-between"
          style="background:linear-gradient(155deg, color-mix(in srgb, var(--brand-amber, #F59E0B) 12%, var(--card)) 0%, var(--card) 68%); border-color:color-mix(in srgb, var(--brand-amber, #F59E0B) 26%, var(--card-border));">
          <div class="flex items-center justify-between">
            <div class="w-11 h-11 rounded-2xl flex items-center justify-center shadow-xs"
              style="background:color-mix(in srgb, var(--brand-amber, #F59E0B) 18%, var(--card)); color:var(--brand-amber, #F59E0B);">
              ${ICONS.headphones}
            </div>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full"
              style="background:color-mix(in srgb, var(--brand-amber, #F59E0B) 15%, var(--card)); color:var(--brand-amber, #F59E0B);">电台</span>
          </div>
          <div class="space-y-0.5">
            <div class="text-sm font-extrabold text-[var(--foreground)]">AI 磨耳朵故事</div>
            <div class="text-xs text-[var(--muted-foreground)] leading-snug">生词定制播客沉浸听</div>
          </div>
        </button>
      </section>

      <!-- Smart Daily Prescription Card -->
      <section class="m-card p-4 space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="space-y-1">
            <div class="inline-flex items-center gap-1.5 text-xs font-bold" style="color:var(--brand-coral, #FF6B4A);">
              ${ICONS.spark}
              <span>今日学习处方</span>
            </div>
            <h2 class="text-sm font-extrabold text-[var(--foreground)] m-0">${esc(prescription.headline)}</h2>
          </div>
          <span class="shrink-0 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums"
            style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 12%, var(--card)); color:var(--brand-emerald, #10B981);">
            保留率 ${prescription.avgRetention ?? 100}%
          </span>
        </div>
        <ol class="m-0 p-0 list-none space-y-2">
          ${(prescription.steps || []).slice(0, 3).map((step, idx) => {
            const c = stepColors[idx % stepColors.length];
            return `
              <li class="m-soft px-3 py-2.5 flex items-center gap-2.5 text-xs">
                <span class="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-xs font-extrabold tabular-nums"
                  style="background:${c}; color:#FFFFFF;">
                  ${idx + 1}
                </span>
                <span class="text-[var(--foreground)] font-medium leading-snug">${esc(step)}</span>
              </li>
            `;
          }).join('')}
        </ol>
      </section>

      <!-- 7-Day Colorful Activity Sparkline -->
      <section class="m-card p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-extrabold text-[var(--foreground)] m-0">近 7 天学习节奏</h2>
            <p class="text-xs text-[var(--muted-foreground)] m-0 mt-0.5">活跃 ${activeDays}/7 天 · 累计 ${weekTotal} 次有效提取</p>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-bold tabular-nums"
            style="background:color-mix(in srgb, var(--brand-coral, #FF6B4A) 12%, var(--card)); color:var(--brand-coral, #FF6B4A);">
            今日 ${done} 次
          </span>
        </div>
        ${renderSevenDaySparkline(last7, goal)}
      </section>

      <!-- Swipeable Horizontal Recent Readings Carousel -->
      <section class="space-y-2.5">
        <div class="flex items-center justify-between px-0.5">
          <div class="flex items-center gap-2">
            <h2 class="text-sm font-extrabold text-[var(--foreground)] m-0">最近精读</h2>
            <span class="text-xs font-semibold text-[var(--muted-foreground)] tabular-nums">${passages.length} 篇</span>
          </div>
          <button type="button" data-action="open-import"
            class="m-tap px-2.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1"
            style="color:var(--brand-coral, #FF6B4A);">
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
                      <span class="px-2.5 py-0.5 rounded-full text-xs font-bold truncate max-w-[155px]"
                        style="background:color-mix(in srgb, var(--brand-amber, #F59E0B) 14%, var(--card)); color:var(--foreground);">
                        ${esc(p.category || '精读资料')}
                      </span>
                      <span class="text-xs font-bold shrink-0"
                        style="color:${a.isAI ? 'var(--brand-emerald, #10B981)' : 'var(--brand-cobalt, #2563EB)'};">
                        ${a.isAI ? '✦ AI 精析' : '词根引擎'}
                      </span>
                    </div>
                    <div class="text-sm font-extrabold text-[var(--foreground)] leading-snug line-clamp-2">
                      ${esc(p.title)}
                    </div>
                    <p class="text-xs text-[var(--muted-foreground)] leading-relaxed line-clamp-2 m-0">
                      ${esc(snippet)}${snippet.length >= 78 ? '…' : ''}
                    </p>
                  </div>
                  <div class="flex items-center justify-between pt-2.5 border-t border-[var(--card-border)] text-xs">
                    <span class="text-[var(--muted-foreground)] font-medium tabular-nums">
                      ${a.words.length} 难词 · ${a.chunks.length} 语块
                    </span>
                    <span class="font-bold inline-flex items-center gap-0.5" style="color:var(--brand-coral, #FF6B4A);">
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
            class="m-card m-tap w-full p-5 text-center text-xs font-semibold text-[var(--muted-foreground)]">
            暂无精读文章，轻点导入第一篇英文语料 →
          </button>
        `}
      </section>
    </div>
  `;
}

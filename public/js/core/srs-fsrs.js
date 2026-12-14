// FSRS-v4-Inspired Spaced Repetition Memory Engine (WT-4)
export const HOUR_MS = 3600 * 1000;
export const DAY_MS = 24 * HOUR_MS;
export const nowMs = () => Date.now();

// Calibrated FSRS power-law forgetting curve:
// R(t, S) = (1 + FSRS_FACTOR * (t / S)) ^ FSRS_DECAY
// With FSRS_DECAY = -0.5 and FSRS_FACTOR = 9/16 (0.5625):
// - R(0, S) = 1.00
// - R(S, S) = 0.80  (stability S directly equals days until 80% retention)
// - R(1.3*S, S) ≈ 0.76 (realistic overdue retention)
const FSRS_DECAY = -0.5;
const FSRS_FACTOR = 9 / 16;

// Initial stability S0(rating) in days for brand-new items (reps === 0)
const INITIAL_STABILITY = {
  1: 0.4,
  2: 0.65,
  3: 1.3,
  4: 3.6
};

// Mean-reversion anchor & FSRS weights
const D0_MEAN = 5.0;
const D_MEAN_REVERSION = 0.08;
const MAX_STABILITY_DAYS = 365;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * FSRS-v4 power-law retrievability R(t, S) smoothly clamped to [0.05, 1].
 */
export function computeRetention(item, refTime = nowMs()) {
  if (!item || !item.lastReviewed) return 0.92;
  const elapsedDays = Math.max(0, (refTime - item.lastReviewed) / DAY_MS);
  const stability = Math.max(0.25, Number(item.stability) || 1);
  const r = Math.pow(1 + FSRS_FACTOR * (elapsedDays / stability), FSRS_DECAY);
  return clamp(r, 0.05, 1);
}

export function isDue(item, ref = nowMs()) {
  return !item || !item.nextReview || item.nextReview <= ref;
}

export function getStage(item) {
  if (!item || (item.reps || 0) === 0) {
    return { label: '新学', color: 'var(--chart-5)', stageKey: 'seed', botanical: '种子', emoji: '🌰' };
  }
  if ((item.stability || 0) < 3) {
    return { label: '短期', color: 'var(--chart-3)', stageKey: 'sprout', botanical: '嫩芽', emoji: '🌱' };
  }
  if ((item.stability || 0) < 14) {
    return { label: '巩固', color: 'var(--chart-1)', stageKey: 'bloom', botanical: '开花', emoji: '🌸' };
  }
  return { label: '掌握', color: 'var(--chart-2)', stageKey: 'fruit', botanical: '硕果', emoji: '🍎' };
}

export function formatDur(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m}分`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}小时`;
  const d = Math.round(h / 24);
  if (d < 90) return `${d}天`;
  return `${round1(d / 30)}月`;
}

export function formatRel(ts) {
  const diff = ts - nowMs();
  if (diff <= 0) {
    const hrs = Math.round(Math.abs(diff) / HOUR_MS);
    return hrs < 1 ? '刚到期' : (hrs < 24 ? `超时${hrs}h` : `超时${Math.round(hrs / 24)}天`);
  }
  return `${formatDur(diff)}后`;
}

/**
 * FSRS-v4 difficulty update with gentle mean reversion to D0_MEAN (5.0).
 * rating: 1=忘记, 2=模糊, 3=记得, 4=秒懂
 */
function computeNextDifficulty(curD, rating) {
  const d = clamp(Number(curD) || D0_MEAN, 1, 10);
  const deltas = { 1: 1.25, 2: 0.45, 3: -0.15, 4: -0.65 };
  const raw = d + (deltas[rating] ?? 0);
  const reverted = raw + D_MEAN_REVERSION * (D0_MEAN - raw);
  return round2(clamp(reverted, 1, 10));
}

/**
 * FSRS-v4 recall stability gain:
 * Harder / overdue successful recalls (lower R) receive a stronger spacing-effect
 * stability boost via exp(w10 * (1 - R)) - 1.
 */
function computeRecallStability(stab, difficulty, retrievability, rating) {
  const s = Math.max(0.35, stab);
  const d = clamp(difficulty, 1, 10);
  const r = clamp(retrievability, 0.05, 1);

  // Spacing effect term: small when R≈1 (reviewed too early), large when R drops
  const spacingEffect = Math.exp(2.05 * (1 - r)) - 1;
  // Difficulty factor (11 - D) and diminishing return at high stability S^(-0.18)
  const baseInc = 0.52 * (11 - d) * Math.pow(Math.max(0.5, s), -0.18) * (0.35 + spacingEffect);

  const ratingScale = rating === 2 ? 0.22 : (rating === 3 ? 0.56 : 1.05);
  const minMultiplier = rating === 2 ? 1.15 : (rating === 3 ? 1.45 : 2.0);
  const grown = s * Math.max(minMultiplier, 1 + baseInc * ratingScale);

  return round1(clamp(grown, 0.5, MAX_STABILITY_DAYS));
}

/**
 * FSRS-v4 post-lapse stability S'_f(D, S, R) after rating=1 (忘记).
 */
function computeLapseStability(stab, difficulty, retrievability) {
  const s = Math.max(0.35, stab);
  const d = clamp(difficulty, 1, 10);
  const r = clamp(retrievability, 0.05, 1);
  const raw = 0.42 * Math.pow(d, -0.22) * (Math.pow(s + 1, 0.42) - 1) * Math.exp(0.35 * (1 - r)) + 0.25;
  return round2(clamp(Math.min(raw, s * 0.5), 0.35, Math.max(0.5, s * 0.55)));
}

/**
 * Preview next FSRS schedule for a given rating (1=忘记, 2=模糊, 3=记得, 4=秒懂).
 */
export function previewSchedule(item = {}, rating = 3, refTime = nowMs()) {
  const r = clamp(Math.round(Number(rating) || 3), 1, 4);
  const ease = Number(item.ease) || 2.5;
  const stab = Math.max(0.25, Number(item.stability) || 0.6);
  const reps = Number(item.reps) || 0;
  const curD = clamp(Number(item.difficulty) || D0_MEAN, 1, 10);
  const retrievability = computeRetention(item, refTime);
  const nextDifficulty = computeNextDifficulty(curD, r);

  // Rating 1: Lapse -> immediate intra-session re-review (10 min interval)
  if (r === 1) {
    const nextStability = reps === 0 ? INITIAL_STABILITY[1] : computeLapseStability(stab, curD, retrievability);
    return {
      nextStability,
      intervalMs: 10 * 60000,
      nextEase: round2(Math.max(1.3, ease - 0.2)),
      nextDifficulty,
      nextReps: 0,
      retrievability: round2(retrievability),
      label: '重练'
    };
  }

  // First-time review (reps === 0): use calibrated initial FSRS stability S0(r)
  if (reps === 0) {
    const nextStability = INITIAL_STABILITY[r];
    const intervalMs = Math.round(nextStability * DAY_MS);
    const easeDelta = r === 2 ? -0.08 : (r === 3 ? 0.04 : 0.15);
    return {
      nextStability,
      intervalMs,
      nextEase: round2(clamp(ease + easeDelta, 1.3, 3.2)),
      nextDifficulty,
      nextReps: 1,
      retrievability: round2(retrievability),
      label: formatDur(intervalMs)
    };
  }

  // Subsequent successful recall (reps >= 1): guarantee strict monotonicity S(2) < S(3) < S(4)
  const s2 = computeRecallStability(stab, curD, retrievability, 2);
  const s3 = Math.max(round1(s2 + 0.5), computeRecallStability(stab, curD, retrievability, 3));
  const s4 = Math.max(round1(s3 + 1.0), computeRecallStability(stab, curD, retrievability, 4));
  const nextStability = clamp(r === 2 ? s2 : (r === 3 ? s3 : s4), 0.5, MAX_STABILITY_DAYS);
  const intervalMs = Math.round(nextStability * DAY_MS);
  const easeDelta = r === 2 ? -0.1 : (r === 3 ? 0.05 : 0.16);

  return {
    nextStability: round1(nextStability),
    intervalMs,
    nextEase: round2(clamp(ease + easeDelta, 1.3, 3.2)),
    nextDifficulty,
    nextReps: reps + 1,
    retrievability: round2(retrievability),
    label: formatDur(intervalMs)
  };
}

export function applyReview(item, rating, refTime = nowMs()) {
  const sc = previewSchedule(item, rating, refTime);
  item.reps = sc.nextReps;
  item.stability = sc.nextStability;
  item.ease = sc.nextEase;
  item.difficulty = sc.nextDifficulty;
  item.lastReviewed = refTime;
  item.nextReview = refTime + sc.intervalMs;
  item.lastRating = rating;
  if (rating === 1) item.lapses = (item.lapses || 0) + 1;
  return sc;
}

export function computeWorkloadForecast(items = [], days = 14) {
  const t = nowMs();
  const out = [];
  for (let i = 0; i < days; i++) {
    const start = t + i * DAY_MS;
    const end = start + DAY_MS;
    let count = 0;
    let urgentCount = 0;
    for (const x of items) {
      const nr = x.nextReview || t;
      const inBucket = i === 0 ? nr <= end : (nr > start && nr <= end);
      if (inBucket) {
        count++;
        if (computeRetention(x, start) < 0.80) urgentCount++;
      }
    }
    out.push({ dayOffset: i, label: i === 0 ? '今' : `+${i}`, count, urgentCount });
  }
  return out;
}

const LEARNER_TITLES = [
  { minLevel: 1, title: '词根新手', nextTitle: '语块探索者' },
  { minLevel: 3, title: '语块探索者', nextTitle: '词源架构师' },
  { minLevel: 6, title: '词源架构师', nextTitle: '语言大师' },
  { minLevel: 10, title: '语言大师', nextTitle: '语言大师 · 巅峰' }
];

function toDayKey(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Calculates consecutive study streak while allowing Streak Freeze shields
 * (`state.streakFreezes` or already recorded `state.streakFreezeUsedDates`)
 * to bridge single-day gaps without breaking the streak.
 */
export function computeStreakWithFreeze(state = {}, refTime = nowMs()) {
  const history = state?.history || {};
  const recordedUsedSet = new Set(
    Array.isArray(state?.streakFreezeUsedDates) ? state.streakFreezeUsedDates.filter(Boolean) : []
  );
  let freezesLeft = Math.max(
    0,
    Number.isFinite(Number(state?.streakFreezes)) ? Math.floor(Number(state.streakFreezes)) : 0
  );

  let streak = 0;
  let freezeUsed = 0;
  const protectedDates = [];

  for (let i = 0; i < 365; i++) {
    const dayKey = toDayKey(refTime - i * DAY_MS);
    const count = Number(history[dayKey] || 0);

    if (count > 0) {
      streak++;
      continue;
    }

    // Today has a grace window until end of day; do not break or spend a shield on today.
    if (i === 0) {
      continue;
    }

    // Only bridge single-day gaps where the immediately preceding day had active study.
    const prevKey = toDayKey(refTime - (i + 1) * DAY_MS);
    const prevHasActivity = Number(history[prevKey] || 0) > 0;

    if (prevHasActivity && recordedUsedSet.has(dayKey)) {
      freezeUsed++;
      protectedDates.push(dayKey);
      continue;
    }

    if (prevHasActivity && freezesLeft > 0) {
      freezesLeft--;
      freezeUsed++;
      protectedDates.push(dayKey);
      continue;
    }

    break;
  }

  return {
    streak,
    freezeUsed,
    freezesLeft,
    protectedDates
  };
}

/**
 * Idempotently consumes 1 Streak Freeze shield if yesterday was missed while
 * the day before yesterday had recorded study activity.
 */
export function applyStreakFreezeIfNeeded(state = {}, refTime = nowMs()) {
  if (!state || typeof state !== 'object') {
    return { applied: false, date: null, freezesLeft: 0 };
  }
  const history = state.history || {};
  if (!Array.isArray(state.streakFreezeUsedDates)) {
    state.streakFreezeUsedDates = [];
  }
  const currentFreezes = Math.max(
    0,
    Number.isFinite(Number(state.streakFreezes)) ? Math.floor(Number(state.streakFreezes)) : 0
  );

  const yesterdayKey = toDayKey(refTime - DAY_MS);
  const dayBeforeKey = toDayKey(refTime - 2 * DAY_MS);

  const yesterdayMissed = Number(history[yesterdayKey] || 0) <= 0;
  const dayBeforeActive = Number(history[dayBeforeKey] || 0) > 0;
  const alreadyProtected = state.streakFreezeUsedDates.includes(yesterdayKey);

  if (yesterdayMissed && dayBeforeActive && !alreadyProtected && currentFreezes > 0) {
    state.streakFreezes = currentFreezes - 1;
    state.streakFreezeUsedDates.push(yesterdayKey);
    return {
      applied: true,
      date: yesterdayKey,
      freezesLeft: state.streakFreezes
    };
  }

  return {
    applied: false,
    date: alreadyProtected ? yesterdayKey : null,
    freezesLeft: currentFreezes
  };
}

/**
 * 6 Unlockable Achievement Badges Catalog
 */
export const BADGE_CATALOG = [
  {
    id: 'first_sprout',
    title: '破土萌芽',
    desc: '完成首次记忆复习',
    emoji: '🌱',
    color: 'var(--chart-2)',
    accent: '#10b981',
    check: (state) => {
      const totalHistory = Object.values(state?.history || {}).reduce((sum, v) => sum + (Number(v) || 0), 0);
      const anyWordRep = Object.values(state?.deckWords || {}).some(w => (Number(w?.reps) || 0) > 0);
      const anyChunkRep = Object.values(state?.deckChunks || {}).some(c => (Number(c?.reps) || 0) > 0);
      return totalHistory > 0 || anyWordRep || anyChunkRep;
    }
  },
  {
    id: 'streak_7',
    title: '七日火焰',
    desc: '连续学习 ≥ 7 天',
    emoji: '🔥',
    color: 'var(--chart-3)',
    accent: '#f59e0b',
    check: (state) => computeStreakWithFreeze(state).streak >= 7
  },
  {
    id: 'root_gardener',
    title: '词根园丁',
    desc: '复习库词汇 ≥ 8 个',
    emoji: '🌳',
    color: 'var(--primary)',
    accent: '#2563eb',
    check: (state) => Object.keys(state?.deckWords || {}).length >= 8
  },
  {
    id: 'chunk_artisan',
    title: '语块匠人',
    desc: '复习库 Chunk ≥ 4 组',
    emoji: '🧩',
    color: 'var(--chart-5)',
    accent: '#0891b2',
    check: (state) => Object.keys(state?.deckChunks || {}).length >= 4
  },
  {
    id: 'mastery_bloom',
    title: '长期硕果',
    desc: '至少 1 个词条稳定度 ≥ 14 天',
    emoji: '🍎',
    color: 'var(--chart-4)',
    accent: '#f43f5e',
    check: (state) => {
      const all = [
        ...Object.values(state?.deckWords || {}),
        ...Object.values(state?.deckChunks || {}),
        ...(Array.isArray(state?.deckPatterns) ? state.deckPatterns : [])
      ];
      return all.some(item => (Number(item?.stability) || 0) >= 14);
    }
  },
  {
    id: 'writer_voice',
    title: '主动输出家',
    desc: '完成至少 1 篇微写作或口语练习',
    emoji: '✍️',
    color: 'var(--chart-6)',
    accent: '#7c3aed',
    check: (state) => (
      (Array.isArray(state?.outputDrafts) && state.outputDrafts.length >= 1) ||
      (Number(state?.speakingSessions) || 0) >= 1
    )
  }
];

/**
 * Evaluates all 6 Achievement Badges against `state`, appends newly unlocked IDs
 * into `state.unlockedBadges` (deduplicated), and returns detailed progress.
 */
export function evaluateBadges(state = {}) {
  const canMutate = Boolean(state && typeof state === 'object');
  if (canMutate && !Array.isArray(state.unlockedBadges)) {
    state.unlockedBadges = [];
  }
  const existingList = canMutate
    ? Array.from(new Set(state.unlockedBadges.filter(Boolean)))
    : [];
  if (canMutate) {
    state.unlockedBadges = existingList;
  }

  const unlockedSet = new Set(existingList);
  const newlyUnlocked = [];
  const badges = BADGE_CATALOG.map((b) => {
    const already = unlockedSet.has(b.id);
    let met = false;
    try {
      met = Boolean(b.check(state));
    } catch {
      met = false;
    }
    const unlocked = already || met;
    const justUnlocked = met && !already;

    if (justUnlocked && canMutate) {
      unlockedSet.add(b.id);
      state.unlockedBadges.push(b.id);
    }

    const entry = {
      id: b.id,
      title: b.title,
      desc: b.desc,
      emoji: b.emoji,
      color: b.color,
      accent: b.accent,
      unlocked,
      justUnlocked
    };
    if (justUnlocked) newlyUnlocked.push(entry);
    return entry;
  });

  const unlockedCount = badges.filter(b => b.unlocked).length;
  return {
    badges,
    newlyUnlocked,
    unlockedCount,
    totalCount: BADGE_CATALOG.length
  };
}

export function computeXpAndLevel(state = {}) {
  const xp = Number(state.xp) || Object.values(state.history || {}).reduce((a, b) => a + b * 10, 0);
  const nextLevelXp = 250;
  const level = Math.floor(xp / nextLevelXp) + 1;
  const inLevelXp = xp % nextLevelXp;
  const pct = Math.round((inLevelXp / nextLevelXp) * 100);

  let tier = LEARNER_TITLES[0];
  for (const t of LEARNER_TITLES) {
    if (level >= t.minLevel) tier = t;
  }

  const streakInfo = computeStreakWithFreeze(state);
  const storedBadges = new Set(Array.isArray(state?.unlockedBadges) ? state.unlockedBadges : []);
  let badgesCount = 0;
  for (const b of BADGE_CATALOG) {
    let met = false;
    try {
      met = Boolean(b.check(state));
    } catch {
      met = false;
    }
    if (storedBadges.has(b.id) || met) badgesCount++;
  }

  return {
    xp,
    level,
    inLevelXp,
    nextLevelXp,
    xpToNext: nextLevelXp - inLevelXp,
    pct,
    title: tier.title,
    nextTitle: tier.nextTitle,
    streak: streakInfo.streak,
    streakFreezes: Math.max(
      0,
      Number.isFinite(Number(state?.streakFreezes)) ? Math.floor(Number(state.streakFreezes)) : 0
    ),
    freezesLeft: streakInfo.freezesLeft,
    freezeUsed: streakInfo.freezeUsed,
    badgesCount
  };
}

export function buildDailyPrescription(state = {}) {
  const words = Object.values(state.deckWords || {});
  const chunks = Object.values(state.deckChunks || {});
  const patterns = Array.isArray(state.deckPatterns) ? state.deckPatterns : [];

  const urgentWords = words.filter(w => computeRetention(w) < 0.80);
  const dueWords = words.filter(w => isDue(w));
  const dueChunks = chunks.filter(c => isDue(c));
  const duePatterns = patterns.filter(p => isDue(p));
  const dueCount = dueWords.length + dueChunks.length + duePatterns.length;
  const urgentCount = urgentWords.length;

  const avgRetention = words.length > 0
    ? Math.round((words.reduce((sum, w) => sum + computeRetention(w), 0) / words.length) * 100)
    : 100;

  // Estimate study minutes: ~0.5 min per due/urgent review item + 2 min active writing output
  const estimatedMinutes = Math.max(
    3,
    Math.min(35, Math.ceil((Math.max(dueCount, urgentCount) * 0.55) + 2))
  );

  let headline = '记忆曲线非常稳健，建议拓展新语料';
  let coachMessage = `当前词库平均记忆保留率 ${avgRetention}%，节奏极佳！今天只需约 ${estimatedMinutes} 分钟做 1 组 AI 专项测验或微写作即可锁定长期记忆。`;
  let priorityMode = 'mixed';

  if (urgentCount >= 4) {
    headline = `优先抢救 ${urgentCount} 个临界遗忘词`;
    coachMessage = `FSRS 检测到 ${urgentCount} 个高频难词记忆保留率跌破 80%！趁完全遗忘前完成约 ${estimatedMinutes} 分钟费力提取，记忆稳定度可翻倍跃升。`;
    priorityMode = 'cloze';
  } else if (urgentCount > 0) {
    headline = `轻量抢救 ${urgentCount} 个临界词 + ${dueChunks.length} 组 Chunk`;
    coachMessage = `距离记忆衰减临界点仅差一步！预计 ${estimatedMinutes} 分钟即可清空全部 ${dueCount} 张到期卡，顺手激活主动输出。`;
    priorityMode = 'cloze';
  } else if (dueCount > 0) {
    headline = `完成今日 ${dueCount} 项 FSRS 定时巩固`;
    coachMessage = `当前平均保留率 ${avgRetention}%。在最佳间隔窗口完成 ${dueCount} 张卡片（约 ${estimatedMinutes} 分钟），间隔效应收益最大化。`;
    priorityMode = dueChunks.length > dueWords.length ? 'chunk' : 'mixed';
  }

  return {
    headline,
    coachMessage,
    estimatedMinutes,
    urgentCount,
    dueCount,
    dueWordsCount: dueWords.length,
    dueChunksCount: dueChunks.length,
    avgRetention,
    priorityMode,
    steps: [
      urgentCount > 0
        ? `先用原文完形抢救 ${urgentCount} 个保留率低于 80% 的临界词`
        : (dueWords.length > 0 ? `完成 ${dueWords.length} 个到期词根词 FSRS 间隔复习` : '记忆稳健：可去精读页导入一篇外刊新材料'),
      dueChunks.length > 0
        ? `强化 ${dueChunks.length} 组到期 Chunk 语块与同义升级`
        : '做 1 组 AI 词根推义与 Chunk 专项练习题',
      '在 AI 微写作工坊造 2 句话并获取外刊级润色（稳定度 +45%）'
    ]
  };
}

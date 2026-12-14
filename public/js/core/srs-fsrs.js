// FSRS-inspired Spaced Repetition Engine (Base contract - upgraded by WT-4)
export const HOUR_MS = 3600 * 1000;
export const DAY_MS = 24 * HOUR_MS;
export const nowMs = () => Date.now();

export function computeRetention(item, refTime = nowMs()) {
  if (!item || !item.lastReviewed) return 0.92;
  const elapsed = Math.max(0, (refTime - item.lastReviewed) / DAY_MS);
  const stab = Math.max(0.25, item.stability || 1);
  return Math.max(0.05, Math.min(1, Math.exp(-0.25 * (elapsed / stab))));
}

export function isDue(item, ref = nowMs()) {
  return !item || !item.nextReview || item.nextReview <= ref;
}

export function getStage(item) {
  if (!item || (item.reps || 0) === 0) return { label: '新学', color: 'var(--chart-5)' };
  if ((item.stability || 0) < 3) return { label: '短期', color: 'var(--chart-3)' };
  if ((item.stability || 0) < 14) return { label: '巩固', color: 'var(--chart-1)' };
  return { label: '掌握', color: 'var(--chart-2)' };
}

export function formatDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}分`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}小时` : `${Math.round(h / 24)}天`;
}

export function formatRel(ts) {
  const diff = ts - nowMs();
  if (diff <= 0) {
    const hrs = Math.round(Math.abs(diff) / HOUR_MS);
    return hrs < 1 ? '刚到期' : (hrs < 24 ? `超时${hrs}h` : `超时${Math.round(hrs / 24)}天`);
  }
  return `${formatDur(diff)}后`;
}

export function previewSchedule(item, rating) {
  const ease = item.ease || 2.5, stab = item.stability || 0.5, reps = item.reps || 0;
  if (rating === 1) return { nextStability: Math.max(0.35, stab * 0.45), intervalMs: 10 * 60000, nextEase: Math.max(1.3, ease - 0.2), nextDifficulty: Math.min(10, (item.difficulty || 5) + 1.1), nextReps: 0, label: '重练' };
  if (rating === 2) { const s = reps === 0 ? 0.5 : Math.max(0.75, stab * 1.25); const ms = Math.round(s * DAY_MS); return { nextStability: s, intervalMs: ms, nextEase: Math.max(1.3, ease - 0.1), nextDifficulty: Math.min(10, (item.difficulty || 5) + 0.35), nextReps: reps + 1, label: formatDur(ms) }; }
  if (rating === 3) { const s = reps === 0 ? 1 : (reps === 1 ? 3 : Math.round(stab * ease * 10) / 10); const ms = Math.round(s * DAY_MS); return { nextStability: s, intervalMs: ms, nextEase: Math.min(3.0, ease + 0.05), nextDifficulty: Math.max(1, (item.difficulty || 5) - 0.15), nextReps: reps + 1, label: formatDur(ms) }; }
  const s = reps === 0 ? 3 : Math.round(stab * (ease + 0.4) * 10) / 10; const ms = Math.round(s * DAY_MS);
  return { nextStability: s, intervalMs: ms, nextEase: Math.min(3.2, ease + 0.15), nextDifficulty: Math.max(1, (item.difficulty || 5) - 0.5), nextReps: reps + 1, label: formatDur(ms) };
}

export function applyReview(item, rating, refTime = nowMs()) {
  const sc = previewSchedule(item, rating);
  item.reps = sc.nextReps;
  item.stability = sc.nextStability;
  item.ease = sc.nextEase;
  item.difficulty = sc.nextDifficulty;
  item.lastReviewed = refTime;
  item.nextReview = refTime + sc.intervalMs;
  if (rating === 1) item.lapses = (item.lapses || 0) + 1;
  return sc;
}

export function computeWorkloadForecast(items, days = 14) {
  const t = nowMs();
  const out = [];
  for (let i = 0; i < days; i++) {
    const start = t + i * DAY_MS;
    const end = start + DAY_MS;
    const count = items.filter(x => {
      const nr = x.nextReview || t;
      return i === 0 ? nr <= end : (nr > start && nr <= end);
    }).length;
    out.push({ dayOffset: i, label: i === 0 ? '今' : `+${i}`, count });
  }
  return out;
}

export function computeXpAndLevel(state) {
  const xp = state.xp || Object.values(state.history || {}).reduce((a, b) => a + b * 10, 0);
  const level = Math.floor(xp / 250) + 1;
  const inLevelXp = xp % 250;
  return { xp, level, inLevelXp, nextLevelXp: 250, pct: Math.round((inLevelXp / 250) * 100) };
}

export function buildDailyPrescription(state) {
  const words = Object.values(state.deckWords || {});
  const chunks = Object.values(state.deckChunks || {});
  const urgentWords = words.filter(w => computeRetention(w) < 0.80);
  const dueChunks = chunks.filter(c => isDue(c));
  return {
    headline: urgentWords.length > 0 ? `优先抢救 ${urgentWords.length} 个临界遗忘词` : '记忆曲线非常稳健，建议拓展新语料',
    steps: [
      urgentWords.length > 0 ? `先用原文完形抢救 ${urgentWords.length} 个保留率低于 80% 的词` : '完成今日到期卡片巩固',
      dueChunks.length > 0 ? `强化 ${dueChunks.length} 组 Chunk 语块联想` : '做 1 组 AI 词根与 Chunk 专项题',
      '在微写作工坊造 2 句话激活主动输出'
    ]
  };
}

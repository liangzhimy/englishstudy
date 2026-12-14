import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import * as fsrs from '../public/js/core/srs-fsrs.js';

const {
  DAY_MS,
  HOUR_MS,
  computeRetention,
  isDue,
  getStage,
  previewSchedule,
  applyReview,
  computeWorkloadForecast,
  computeXpAndLevel,
  buildDailyPrescription
} = fsrs;

// Deterministic Mulberry32 PRNG for 100% reproducible Monte Carlo runs
function createRng(seed = 0x5eed2026) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng, min, max) {
  return min + rng() * (max - min);
}

function pickWeightedRating(rng, profile) {
  const u = rng();
  if (profile === 'high_accuracy') {
    if (u < 0.04) return 1;
    if (u < 0.14) return 2;
    if (u < 0.62) return 3;
    return 4;
  }
  if (profile === 'struggling_lapsing') {
    if (u < 0.36) return 1;
    if (u < 0.68) return 2;
    if (u < 0.92) return 3;
    return 4;
  }
  if (profile === 'overdue_spikes') {
    if (u < 0.22) return 1;
    if (u < 0.44) return 2;
    if (u < 0.80) return 3;
    return 4;
  }
  // early_crammer
  if (u < 0.08) return 1;
  if (u < 0.28) return 2;
  if (u < 0.78) return 3;
  return 4;
}

function pickNextDeltaMs(rng, profile, scheduledIntervalMs) {
  const base = Math.max(10 * 60_000, scheduledIntervalMs);
  if (profile === 'high_accuracy') {
    return Math.round(base * randRange(rng, 0.85, 1.25));
  }
  if (profile === 'struggling_lapsing') {
    return Math.round(base * randRange(rng, 0.6, 1.8));
  }
  if (profile === 'overdue_spikes') {
    // 40% chance of severe overdue spike (2x - 6x interval, up to +90 days)
    if (rng() < 0.4) {
      return Math.min(90 * DAY_MS, Math.round(base * randRange(rng, 2.0, 6.0)));
    }
    return Math.round(base * randRange(rng, 0.9, 1.6));
  }
  // early_crammer: reviews significantly earlier than due
  return Math.max(5 * 60_000, Math.round(base * randRange(rng, 0.05, 0.55)));
}

function assertFiniteNumber(val, label) {
  assert.ok(
    typeof val === 'number' && Number.isFinite(val),
    `Expected finite number for ${label}, got ${val}`
  );
}

function main() {
  const startedAt = performance.now();
  const rng = createRng(0x5eed2026);

  const TRAJECTORIES = 1000;
  const STEPS_PER_TRAJECTORY = 15;
  const PROFILES = ['high_accuracy', 'struggling_lapsing', 'overdue_spikes', 'early_crammer'];
  const BASE_TIME = 1_760_000_000_000;

  let totalTransitions = 0;
  let totalLapses = 0;
  let finalStabilitySum = 0;
  let finalDifficultySum = 0;
  let maxObservedStability = 0;
  let minObservedStability = Infinity;
  let passedChecks = 0;
  let failedChecks = 0;

  const check = (name, fn) => {
    try {
      fn();
      passedChecks++;
      console.log(`  PASS  ${name}`);
    } catch (err) {
      failedChecks++;
      console.error(`  FAIL  ${name}\n        ${err?.message || err}`);
    }
  };

  console.log('Running LexiRoot AI v3 Layer-2 FSRS Monte Carlo Stability & Invariant Benchmark...');

  // 1. 1,000 trajectories x 15 review steps = 15,000 applyReview transitions
  check('1,000-trial Monte Carlo trajectories (15,000 applyReview transitions) — zero NaN/Infinity & strict bounds', () => {
    for (let i = 0; i < TRAJECTORIES; i++) {
      const profile = PROFILES[i % PROFILES.length];
      let currentTime = BASE_TIME + i * HOUR_MS;
      const card = {
        word: `mc_word_${i}`,
        reps: 0,
        stability: roundFixed(randRange(rng, 0.4, 1.2), 2),
        difficulty: roundFixed(randRange(rng, 3.0, 7.5), 2),
        ease: roundFixed(randRange(rng, 2.0, 2.8), 2),
        lapses: 0,
        lastReviewed: null,
        nextReview: currentTime
      };

      for (let step = 0; step < STEPS_PER_TRAJECTORY; step++) {
        const rating = pickWeightedRating(rng, profile);
        const prevReps = card.reps;
        const prevLapses = card.lapses;
        const prevStability = card.stability;

        // Check retention bounds across past, present, and far future
        const rNow = computeRetention(card, currentTime);
        const rFuture = computeRetention(card, currentTime + 365 * DAY_MS);
        const rPast = computeRetention(card, currentTime - DAY_MS);
        for (const [label, rVal] of [['rNow', rNow], ['rFuture', rFuture], ['rPast', rPast]]) {
          assertFiniteNumber(rVal, `${label} (trial=${i}, step=${step})`);
          assert.ok(rVal >= 0.05 && rVal <= 1.0, `${label}=${rVal} out of [0.05, 1.0]`);
        }

        // Check non-decreasing monotonicity at current state (strict whenever not saturated at 365d cap)
        const p1 = previewSchedule(card, 1, currentTime);
        const p2 = previewSchedule(card, 2, currentTime);
        const p3 = previewSchedule(card, 3, currentTime);
        const p4 = previewSchedule(card, 4, currentTime);
        for (const p of [p1, p2, p3, p4]) {
          assertFiniteNumber(p.nextStability, 'preview.nextStability');
          assertFiniteNumber(p.nextDifficulty, 'preview.nextDifficulty');
          assertFiniteNumber(p.nextEase, 'preview.nextEase');
          assertFiniteNumber(p.intervalMs, 'preview.intervalMs');
          assertFiniteNumber(p.retrievability, 'preview.retrievability');
        }
        assert.ok(p1.intervalMs < p2.intervalMs, `Expected p1 < p2 on trial=${i} step=${step}`);
        if (p4.nextStability < 365) {
          assert.ok(p2.intervalMs < p3.intervalMs, `Expected p2 < p3 on trial=${i} step=${step}`);
          assert.ok(p3.intervalMs < p4.intervalMs, `Expected p3 < p4 on trial=${i} step=${step}`);
        } else {
          assert.ok(p2.intervalMs <= p3.intervalMs && p3.intervalMs <= p4.intervalMs);
        }

        const sc = applyReview(card, rating, currentTime);
        totalTransitions++;

        assertFiniteNumber(card.stability, 'card.stability');
        assertFiniteNumber(card.difficulty, 'card.difficulty');
        assertFiniteNumber(card.ease, 'card.ease');
        assertFiniteNumber(card.nextReview, 'card.nextReview');
        assertFiniteNumber(sc.retrievability, 'sc.retrievability');
        assertFiniteNumber(sc.intervalMs, 'sc.intervalMs');

        assert.ok(card.difficulty >= 1 && card.difficulty <= 10, `difficulty=${card.difficulty} out of [1,10]`);
        assert.ok(card.stability >= 0.25 && card.stability <= 365, `stability=${card.stability} out of [0.25,365]`);
        assert.ok(card.ease >= 1.3 && card.ease <= 3.2, `ease=${card.ease} out of [1.3,3.2]`);
        assert.ok(sc.retrievability >= 0.05 && sc.retrievability <= 1.0, `retrievability=${sc.retrievability} out of [0.05,1]`);
        assert.ok(card.nextReview > currentTime, `nextReview must be strictly in the future`);

        // Stage helper sanity check
        const stg = getStage(card);
        assert.ok(stg && typeof stg.label === 'string' && stg.label.length > 0);
        assert.equal(isDue(card, currentTime), false);
        assert.equal(isDue(card, card.nextReview), true);

        // Lapse recovery invariant
        if (rating === 1) {
          totalLapses++;
          assert.equal(card.reps, 0, 'Lapse must reset reps to 0');
          assert.equal(card.lapses, prevLapses + 1, 'Lapse must increment lapses by 1');
          assert.ok(card.stability >= 0.35, `Post-lapse stability ${card.stability} fell below 0.35`);
          assert.equal(sc.intervalMs, 10 * 60_000, 'Lapse interval should be 10 minutes');
          if (prevReps >= 1) {
            assert.ok(
              card.stability <= Math.max(0.5, prevStability * 0.55) + 1e-6,
              `Post-lapse stability ${card.stability} did not shrink safely from ${prevStability}`
            );
          }
        } else {
          assert.equal(card.reps, prevReps + 1, 'Successful recall must increment reps');
          assert.equal(card.lapses, prevLapses, 'Successful recall must not increment lapses');
        }

        if (card.stability > maxObservedStability) maxObservedStability = card.stability;
        if (card.stability < minObservedStability) minObservedStability = card.stability;

        // Advance simulated clock according to learner profile
        currentTime += pickNextDeltaMs(rng, profile, sc.intervalMs);
      }

      finalStabilitySum += card.stability;
      finalDifficultySum += card.difficulty;
    }

    assert.equal(totalTransitions, TRAJECTORIES * STEPS_PER_TRAJECTORY);
  });

  // 2. Strict monotonicity across 1,000 sampled non-saturated cards
  check('Strict rating monotonicity (r1 < r2 < r3 < r4) across 1,000 sampled cards', () => {
    for (let i = 0; i < 1000; i++) {
      const reps = Math.floor(rng() * 8);
      const stability = roundFixed(randRange(rng, 0.4, 90), 2);
      const difficulty = roundFixed(randRange(rng, 1.0, 10.0), 2);
      const ease = roundFixed(randRange(rng, 1.3, 3.2), 2);
      const elapsedDays = randRange(rng, 0, Math.max(2, stability * 2.5));
      const lastReviewed = BASE_TIME - Math.round(elapsedDays * DAY_MS);

      const sampledCard = {
        word: `sample_${i}`,
        reps,
        stability,
        difficulty,
        ease,
        lapses: Math.floor(rng() * 4),
        lastReviewed: reps === 0 ? null : lastReviewed,
        nextReview: BASE_TIME
      };

      const s1 = previewSchedule(sampledCard, 1, BASE_TIME);
      const s2 = previewSchedule(sampledCard, 2, BASE_TIME);
      const s3 = previewSchedule(sampledCard, 3, BASE_TIME);
      const s4 = previewSchedule(sampledCard, 4, BASE_TIME);

      assert.ok(
        s1.intervalMs < s2.intervalMs &&
        s2.intervalMs < s3.intervalMs &&
        s3.intervalMs < s4.intervalMs,
        `Monotonicity violated on card #${i} (reps=${reps}, S=${stability}, D=${difficulty}): ` +
        `[${s1.intervalMs}, ${s2.intervalMs}, ${s3.intervalMs}, ${s4.intervalMs}]`
      );
    }
  });

  // 3. Spacing-effect property verification
  check('Spacing-effect property: lower retrievability yields >= stability gain than immediate review', () => {
    for (let i = 0; i < 200; i++) {
      const stability = roundFixed(randRange(rng, 1.0, 40.0), 1);
      const difficulty = roundFixed(randRange(rng, 2.0, 8.5), 1);
      const card = {
        word: `spacing_${i}`,
        reps: 2 + Math.floor(rng() * 4),
        stability,
        difficulty,
        ease: 2.5,
        lapses: 0,
        lastReviewed: BASE_TIME,
        nextReview: BASE_TIME + stability * DAY_MS
      };

      for (const rating of [2, 3, 4]) {
        const immediate = previewSchedule(card, rating, BASE_TIME + Math.round(0.05 * DAY_MS));
        const optimal = previewSchedule(card, rating, BASE_TIME + Math.round(stability * DAY_MS));
        const overdue = previewSchedule(card, rating, BASE_TIME + Math.round(stability * 2.2 * DAY_MS));

        assert.ok(
          optimal.nextStability >= immediate.nextStability,
          `Spacing effect violated (optimal < immediate) for rating=${rating}, S=${stability}, D=${difficulty}`
        );
        assert.ok(
          overdue.nextStability >= optimal.nextStability,
          `Spacing effect violated (overdue < optimal) for rating=${rating}, S=${stability}, D=${difficulty}`
        );
        if (immediate.nextStability < 350) {
          assert.ok(
            overdue.nextStability > immediate.nextStability,
            `Expected strictly larger stability gain at lower R for rating=${rating}, S=${stability}`
          );
        }
      }
    }
  });

  // 4. Forecast, XP & Daily Prescription sanity
  check('Workload forecast, XP/level progression & daily prescription contracts', () => {
    const mockWords = {};
    for (let i = 0; i < 25; i++) {
      mockWords[`w_${i}`] = {
        word: `w_${i}`,
        reps: i % 5,
        stability: 0.6 + (i % 6) * 2.5,
        difficulty: 5.0,
        ease: 2.5,
        lastReviewed: BASE_TIME - 3 * DAY_MS,
        nextReview: Date.now() + ((i - 6) * DAY_MS)
      };
    }
    const forecast = computeWorkloadForecast(Object.values(mockWords), 14);
    assert.equal(forecast.length, 14);
    for (const day of forecast) {
      assert.ok(day.count >= 0 && day.urgentCount >= 0 && day.urgentCount <= day.count);
    }

    const xp = computeXpAndLevel({ xp: 1350 });
    assert.equal(xp.level, 6);
    assert.equal(xp.inLevelXp, 100);
    assert.ok(xp.pct >= 0 && xp.pct <= 100);

    const rx = buildDailyPrescription({ deckWords: mockWords, deckChunks: {}, deckPatterns: [] });
    assert.ok(rx.estimatedMinutes >= 3 && rx.estimatedMinutes <= 35);
    assert.equal(rx.steps.length, 3);
  });

  // 5. Optional v3 WT-4 gamification exports (evaluateBadges & computeStreakWithFreeze)
  if (typeof fsrs.evaluateBadges === 'function') {
    check('v3 evaluateBadges() contract & badge unlocking', () => {
      const emptyState = { deckWords: {}, deckChunks: {}, history: {}, xp: 0, unlockedBadges: [] };
      const emptyRes = fsrs.evaluateBadges(emptyState);
      assert.ok(emptyRes && Array.isArray(emptyRes.badges) && emptyRes.badges.length === 6, 'evaluateBadges must return { badges[6], unlockedCount, totalCount }');
      assert.equal(emptyRes.unlockedCount, 0);

      const richWords = {};
      for (let i = 0; i < 15; i++) {
        richWords[`master_${i}`] = { word: `master_${i}`, reps: 5, stability: 22, difficulty: 4.0, ease: 2.6 };
      }
      const richHistory = {};
      const today = Date.now();
      for (let d = 0; d < 10; d++) {
        richHistory[new Date(today - d * DAY_MS).toISOString().slice(0, 10)] = 15;
      }
      const richState = {
        deckWords: richWords,
        deckChunks: {
          c1: { id: 'c1', reps: 3, stability: 15 },
          c2: { id: 'c2', reps: 2, stability: 5 },
          c3: { id: 'c3', reps: 1, stability: 2 },
          c4: { id: 'c4', reps: 1, stability: 2 }
        },
        history: richHistory,
        xp: 2000,
        speakingSessions: 5,
        outputDrafts: [{ text: 'sample' }, { text: 'sample 2' }],
        unlockedBadges: []
      };
      const richRes = fsrs.evaluateBadges(richState);
      assert.ok(richRes && Array.isArray(richRes.badges) && richRes.unlockedCount === 6, `Expected all 6 badges unlocked, got ${richRes?.unlockedCount}`);
      assert.equal(richState.unlockedBadges.length, 6);
    });
  } else {
    console.log('  INFO  evaluateBadges not yet exported (pre-WT-4 merge); will be auto-verified post-merge.');
  }

  if (typeof fsrs.computeStreakWithFreeze === 'function') {
    check('v3 computeStreakWithFreeze() contract & freeze bridging', () => {
      const t = Date.now();
      const dayKey = (offset) => new Date(t - offset * DAY_MS).toISOString().slice(0, 10);

      // Consecutive 3 active days with a 1-day gap bridged by 1 freeze shield
      const history = {
        [dayKey(0)]: 5,
        // gap on day 1
        [dayKey(2)]: 8,
        [dayKey(3)]: 6
      };
      const withFreeze = fsrs.computeStreakWithFreeze({ history, streakFreezes: 1, streakFreezeUsedDates: [] }, t);
      assert.ok(Number.isFinite(withFreeze?.streak) && withFreeze.streak >= 3, `Expected bridged streak >= 3, got ${JSON.stringify(withFreeze)}`);
      assert.equal(withFreeze.freezeUsed, 1);

      const zeroRes = fsrs.computeStreakWithFreeze({ history: {}, streakFreezes: 0, streakFreezeUsedDates: [] }, t);
      assert.equal(zeroRes?.streak, 0, 'Empty history with 0 freezes must yield 0 streak');
    });
  } else {
    console.log('  INFO  computeStreakWithFreeze not yet exported (pre-WT-4 merge); will be auto-verified post-merge.');
  }

  const elapsedMs = performance.now() - startedAt;
  const meanFinalStability = finalStabilitySum / TRAJECTORIES;
  const meanFinalDifficulty = finalDifficultySum / TRAJECTORIES;
  const throughput = Math.round(totalTransitions / (elapsedMs / 1000));

  console.log('\n--- FSRS Monte Carlo Benchmark Summary ---');
  console.log(`  Trajectories         : ${TRAJECTORIES} (${PROFILES.join(', ')})`);
  console.log(`  Total Transitions    : ${totalTransitions.toLocaleString()} applyReview calls`);
  console.log(`  Elapsed Time         : ${elapsedMs.toFixed(1)} ms (${throughput.toLocaleString()} transitions/sec)`);
  console.log(`  Mean Final Stability : ${meanFinalStability.toFixed(2)} days (range ${minObservedStability.toFixed(2)} - ${maxObservedStability.toFixed(2)})`);
  console.log(`  Mean Final Difficulty: ${meanFinalDifficulty.toFixed(2)} / 10`);
  console.log(`  Simulated Lapses     : ${totalLapses.toLocaleString()} (${((totalLapses / totalTransitions) * 100).toFixed(1)}%)`);
  console.log(`  Checks Passed        : ${passedChecks} / ${passedChecks + failedChecks}`);

  if (failedChecks > 0) {
    process.exit(1);
  }
}

function roundFixed(val, digits) {
  const f = Math.pow(10, digits);
  return Math.round(val * f) / f;
}

main();

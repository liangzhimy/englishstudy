import { ICONS } from '../core/icons.js';
import { esc, recordTodayReview } from '../core/store.js';
import { fetchPreparedFeed, requestFeedPrep, saveDailyPrepPlan } from '../core/api.js';
import { evaluateBadges } from '../core/srs-fsrs.js';

// ============================================================================
// Client-side B1-B2 Starter Fallback (Zero Empty Cold-Start Even Offline)
// Replaced seamlessly with server-illustrated packs once /api/feed/prepared loads
// ============================================================================

export const CLIENT_STARTER_CARDS = [
  {
    id: 'starter_u1',
    type: 'upgrade',
    level: 'B1',
    topic: '职场与日常',
    basicPhrase: "I'm very busy this week.",
    nativePhrase: "I have a lot on my plate",
    ipa: '/ə lɒt ɒn maɪ pleɪt/',
    zh: '我手头的事情排满了（非常忙）',
    whyBetter: '直接说 very busy 偏生硬；老外用 on my plate（盘子里堆满了），委婉礼貌又特别有画面感。',
    exampleEn: "I'd love to help with the slides, but I have a lot on my plate this week.",
    exampleZh: '我很想帮你做 PPT，但这周我手上的事情真的排满了。',
    visualCaption: '桌面积满任务 = 手头事情排得满满当当',
    imageUrl: '/assets/feed/plate.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_c1',
    type: 'collocation',
    level: 'B1',
    topic: '职场与日常',
    word: 'burnout',
    ipa: '/ˈbɜːrnaʊt/',
    pos: 'n.',
    zh: '精力耗尽；工作/学习倦怠',
    hook: 'burn（烧）+ out（光）= 像电池彻底烧干一样，不是普通累，是“一点电都没了”。',
    collocations: [
      { en: 'prevent burnout', zh: '避免精力透支' },
      { en: 'feel completely burned out', zh: '感觉被彻底掏空' }
    ],
    exampleEn: 'Taking a short walk after lunch really helps me prevent burnout.',
    exampleZh: '午饭后散一小会儿步，真的能帮我避免精力透支。',
    visualCaption: 'burn + out = 电量烧干，需要停下来充充电',
    imageUrl: '/assets/feed/battery.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_t1',
    type: 'trap',
    level: 'B1',
    topic: '高频易混坑',
    stem: 'I _____ getting up early now, so 7 a.m. feels easy.',
    fullSentence: 'I am used to getting up early now, so 7 a.m. feels easy.',
    clue: '想表达「我现在已经习惯早起了」，该选哪一个？',
    options: [
      { label: 'am used to', hint: '习惯于 + doing' },
      { label: 'used to', hint: '过去常常 + do' }
    ],
    answerIndex: 0,
    tip: '秒记口诀：有 be（am/is/are used to）= 现在已经习惯了（后接 doing）；没 be（used to）= 以前常常但现在不了（后接动词原形）。'
  },
  {
    id: 'starter_d1',
    type: 'deconstruct',
    level: 'B2',
    topic: '轻松读外刊',
    fullSentence: 'Small daily habits matter far more than occasional bursts of motivation.',
    backbone: 'Small habits matter far more than motivation.',
    zh: '每天的小习惯，远比偶尔的三分钟热度重要得多。',
    pattern: 'A matter(s) far more than B',
    patternZh: 'A 远比 B 重要得多（表达观点、写总结百搭高级句型）',
    swapExamples: [
      { en: 'Clear communication matters far more than perfect grammar.', zh: '清晰沟通远比语法完美重要得多。' },
      { en: 'Showing up every day matters far more than studying for 5 hours once.', zh: '每天露面学一点，远比偶尔猛学五小时重要。' }
    ],
    visualCaption: '每天稳稳迈一步，远胜偶尔心血来潮',
    imageUrl: '/assets/feed/steps.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_u2',
    type: 'upgrade',
    level: 'B1',
    topic: '地道口语',
    basicPhrase: 'I think your idea is very good.',
    nativePhrase: 'That makes a lot of sense',
    ipa: '/ðæt meɪks ə lɒt əv sens/',
    zh: '这很有道理 / 我非常认同',
    whyBetter: '开会或聊天接话时，very good 听起来像老师夸学生；That makes a lot of sense 既自然又专业。',
    exampleEn: 'Starting with a small test group? Yeah, that makes a lot of sense.',
    exampleZh: '先从小范围测试开始？嗯，这听起来很有道理。',
    visualCaption: '听完立刻接一句：That makes a lot of sense!',
    imageUrl: '/assets/feed/bulb.jpg',
    imageSource: 'photo'
  },
  {
    id: 'starter_c2',
    type: 'collocation',
    level: 'B1',
    topic: '日常高频',
    word: 'figure out',
    ipa: '/ˈfɪɡjər aʊt/',
    pos: 'phr. v.',
    zh: '想明白；搞清楚；找到办法',
    hook: '比 solve / understand 更地道百搭：从算账到解决人生难题，老外天天都在说 figure out。',
    collocations: [
      { en: 'figure out a way', zh: '想出一个办法' },
      { en: 'figure out what went wrong', zh: '搞清楚哪儿出了问题' }
    ],
    exampleEn: "Don't stress too much—we'll figure out a way together.",
    exampleZh: '别太焦虑了，我们一起总会想出办法的。'
  }
];

export const DEFAULT_PREP_PRESETS = [
  { id: 'workplace', label: '💼 职场高频替换', level: 'B1', description: '开会、同步进度立刻能用' },
  { id: 'daily', label: '☕ 日常口语救命句', level: 'B1', description: '聊天表达情绪更自然' },
  { id: 'reading', label: '📰 轻松外刊句型', level: 'B2', description: '高阶观点简洁地道表达' }
];

let prepPollTimer = null;
let lastKnownReadyJobIds = new Set();

function cardUid(prefix, id) {
  return `${prefix}_${id}_${Math.random().toString(36).slice(2, 6)}`;
}

export function mapPreparedCardsToSlides(cards = [], packMeta = {}, mutedSet = new Set()) {
  return (cards || [])
    .filter(c => c && !mutedSet.has(c.id))
    .map(c => ({
      ...c,
      uid: cardUid(c.type || 'prep', c.id || 'c'),
      packId: packMeta.id || c.packId || null,
      packTitle: packMeta.title || c.packTitle || '',
      isPrepared: true
    }));
}

// ============================================================================
// Background Prep Sync & Non-Blocking Polling
// ============================================================================

export function getActivePrepJob(ui) {
  return (ui.prepJobs || []).find(j => ['queued', 'drafting', 'painting'].includes(j.status)) || null;
}

export function getPendingReadyPack(ui) {
  if (!ui.pendingReadyPackId) return null;
  return (ui.preparedPacks || []).find(p => p.id === ui.pendingReadyPackId) || null;
}

function stopPrepPolling() {
  if (prepPollTimer) {
    clearTimeout(prepPollTimer);
    prepPollTimer = null;
  }
}

export async function hydratePreparedFeed(ctx, { initialLoad = false } = {}) {
  const { state, ui } = ctx;
  const snap = await fetchPreparedFeed(state.settings?.apiBase || '');
  if (!snap || !snap.ok) return null;

  const prevReadyIds = new Set(lastKnownReadyJobIds);
  ui.preparedPacks = Array.isArray(snap.packs) ? snap.packs : [];
  ui.prepJobs = Array.isArray(snap.jobs) ? snap.jobs : [];
  ui.prepPresets = Array.isArray(snap.presets) && snap.presets.length ? snap.presets : DEFAULT_PREP_PRESETS;
  if (snap.plan) {
    ui.prepPlan = snap.plan;
    if (!ui.prepLevel && snap.plan.level) ui.prepLevel = snap.plan.level;
  }

  // Record existing ready jobs on initial boot so we don't fire stale notifications
  if (initialLoad) {
    ui.prepJobs.forEach(j => {
      if (j.status === 'ready') lastKnownReadyJobIds.add(j.id);
    });
    // Upgrade client starter slides in place with server-illustrated prepared pack on boot!
    if (ui.preparedPacks.length > 0 && (ui.feedFilter || 'all') === 'all') {
      const muted = new Set(state.mutedCardIds || []);
      const firstPack = ui.preparedPacks[0];
      const serverSlides = mapPreparedCardsToSlides(firstPack.cards, firstPack, muted);
      if (serverSlides.length > 0) {
        const nonStarterRest = (ui.feedDeck || []).filter(c => !c.isStarterFallback && c.packId !== firstPack.id);
        ui.feedDeck = [...serverSlides, ...nonStarterRest];
        ctx.render();
      }
    }
  } else {
    // Detect newly completed background prep jobs!
    const newlyReady = ui.prepJobs.find(j => j.status === 'ready' && j.packId && !prevReadyIds.has(j.id));
    ui.prepJobs.forEach(j => {
      if (j.status === 'ready') lastKnownReadyJobIds.add(j.id);
    });
    if (newlyReady) {
      ui.pendingReadyPackId = newlyReady.packId;
      ctx.playSound?.('correct');
      ctx.showToast(`✨ 后台备课完成：「${newlyReady.packTitle || newlyReady.title}」已配图就绪，点顶部胶囊立刻开刷！`);
    }
    ctx.render();
  }

  // Continue gentle polling ONLY while a background job is running
  const active = getActivePrepJob(ui);
  stopPrepPolling();
  if (active) {
    prepPollTimer = setTimeout(() => {
      hydratePreparedFeed(ctx, { initialLoad: false });
    }, 1400);
  }
  return snap;
}

export async function enqueueBackgroundPrep(ctx, { sourceText = '', topic = '', level = '' } = {}) {
  const { state, ui } = ctx;
  const targetLevel = level || ui.prepLevel || state.settings?.difficultyThreshold || 'B1';
  const painWords = Object.values(state.deckWords || {})
    .filter(w => (w.lapses || 0) >= 1)
    .slice(0, 6)
    .map(w => w.word);

  try {
    const res = await requestFeedPrep({
      sourceText,
      topic,
      level: targetLevel,
      knownWords: state.knownWords || [],
      painWords
    }, state.settings?.apiBase || '');

    if (res?.job) {
      ui.prepJobs = [res.job, ...(ui.prepJobs || []).filter(j => j.id !== res.job.id)].slice(0, 12);
      ui.sheet = null;
      ui.importText = '';
      ctx.playSound?.('tap');
      ctx.showToast(`🎨 已交给后台精编与配图（${targetLevel} 实用级），你可以继续刷，备好立刻提示！`);
      ctx.render();
      stopPrepPolling();
      prepPollTimer = setTimeout(() => hydratePreparedFeed(ctx, { initialLoad: false }), 700);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function triggerDailyPlanPrep(ctx, { topic, level }) {
  const { state, ui } = ctx;
  const targetLevel = level || ui.prepLevel || 'B1';
  const targetTopic = topic || ui.prepPlan?.topic || 'workplace';
  try {
    const res = await saveDailyPrepPlan({
      topic: targetTopic,
      level: targetLevel,
      autoPrep: true,
      triggerNow: true,
      knownWords: state.knownWords || []
    }, state.settings?.apiBase || '');
    if (res?.plan) ui.prepPlan = res.plan;
    if (res?.job) {
      ui.prepJobs = [res.job, ...(ui.prepJobs || []).filter(j => j.id !== res.job.id)].slice(0, 12);
    }
    ui.sheet = null;
    ctx.playSound?.('tap');
    ctx.showToast(`🎨 后台正在为你备课「${targetLevel}」主题精装图文卡，稍等片刻…`);
    ctx.render();
    stopPrepPolling();
    prepPollTimer = setTimeout(() => hydratePreparedFeed(ctx, { initialLoad: false }), 700);
    return true;
  } catch {
    return false;
  }
}

export function injectPreparedPackToTop(ctx, packId) {
  const { state, ui } = ctx;
  const pack = (ui.preparedPacks || []).find(p => p.id === packId) || ui.preparedPacks?.[0];
  if (!pack) {
    ctx.showToast('暂无可加载的精装卡包');
    return false;
  }
  const muted = new Set(state.mutedCardIds || []);
  const freshSlides = mapPreparedCardsToSlides(pack.cards, pack, muted);
  if (!freshSlides.length) {
    ctx.showToast('这个卡包里的表达你都已经标记掌握啦！');
    return false;
  }
  const rest = (ui.feedDeck || []).filter(c => c.packId !== pack.id);
  ui.feedDeck = [...freshSlides, ...rest];
  ui.feedActiveIdx = 0;
  ui.feedScrollPending = 0;
  ui.tab = 'today';
  ui.sheet = null;
  if (ui.pendingReadyPackId === pack.id) {
    ui.pendingReadyPackId = null;
  }
  ctx.playSound?.('correct');
  ctx.showToast(`✨ 已置顶「${pack.title}」（${freshSlides.length} 张图文精装卡）`);
  ctx.render();
  return true;
}

// ============================================================================
// High-Density Visual B1-B2 Slide Renderers
// Strictly 1 to 2 Bottom Thumb Buttons, Zero Top Clutter, >= 12px Typography
// ============================================================================

function renderCardVisualBanner(card, accentColor = 'var(--primary)') {
  if (!card.imageUrl) return '';
  const sourceLabel =
    card.imageSource === 'ai' ? 'AI 实景'
      : card.imageSource === 'web_photo' ? '网络实拍'
        : '实景配图';
  return `
    <div class="rounded-2xl overflow-hidden border border-[var(--card-border)] bg-[var(--card)] shadow-sm">
      <img src="${esc(card.imageUrl)}" alt="${esc(card.visualCaption || card.nativePhrase || card.word || '实景配图')}"
        class="w-full h-40 object-cover block" />
      ${card.visualCaption ? `
        <div class="px-3.5 py-1.5 bg-[var(--content)] text-xs font-semibold flex items-center justify-between gap-2">
          <span class="truncate" style="color:${accentColor};">✦ ${esc(card.visualCaption)}</span>
          <span class="text-[var(--muted-foreground)] shrink-0">${sourceLabel}</span>
        </div>
      ` : ''}
    </div>
  `;
}

function renderCardMetaRow(card, badgeLabel, badgeBg, badgeColor) {
  return `
    <div class="flex items-center justify-between gap-2">
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold"
        style="background:${badgeBg}; color:${badgeColor};">
        ${badgeLabel}
      </span>
      ${card.id ? `
        <button type="button" data-action="feed-mute-easy" data-uid="${esc(card.uid)}" data-card-id="${esc(card.id)}"
          class="m-tap px-2.5 py-1 rounded-full text-xs font-semibold text-[var(--muted-foreground)] bg-[var(--content)] border-0">
          太简单 · 以后不推
        </button>
      ` : ''}
    </div>
  `;
}

// 1. 地道升级卡（告别中式英语）
export function renderUpgradeSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);

  return `
    <section class="feed-slide feed-tone-word px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderTopStrip(ctx, idx, total, `🔥 地道升级 · ${card.level || 'B1'}`)}

      <div class="flex-1 flex flex-col justify-center py-2.5 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-3">
          ${renderCardMetaRow(
            card,
            `🔥 告别中式表达 · ${esc(card.topic || '实用口语')}`,
            'color-mix(in srgb, var(--brand-coral, #FF6B4A) 13%, var(--card))',
            'var(--brand-coral, #FF6B4A)'
          )}

          ${renderCardVisualBanner(card, 'var(--brand-coral, #FF6B4A)')}

          <!-- Before -> After Contrast Card -->
          <div class="m-card p-4 space-y-3">
            <div class="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <span class="px-2 py-0.5 rounded-md bg-[var(--content)] font-bold shrink-0">少说</span>
              <span class="line-through opacity-75 text-sm">${esc(card.basicPhrase)}</span>
            </div>

            <button type="button" data-action="speak" data-text="${esc(card.nativePhrase)}"
              class="m-tap w-full p-3.5 rounded-2xl text-left border flex items-start justify-between gap-2"
              style="background:color-mix(in srgb, var(--brand-emerald, #10B981) 10%, var(--card)); border-color:color-mix(in srgb, var(--brand-emerald, #10B981) 34%, var(--border));">
              <div class="space-y-1 min-w-0">
                <div class="text-xl font-extrabold tracking-tight text-[var(--foreground)] leading-snug break-words">${esc(card.nativePhrase)}</div>
                <div class="text-xs font-semibold" style="color:var(--brand-emerald, #10B981);">
                  ${esc(card.zh)}${card.ipa ? ` · <span class="font-mono text-[var(--muted-foreground)]">${esc(card.ipa)}</span>` : ''}
                </div>
              </div>
              <span class="w-9 h-9 rounded-full bg-[var(--card)] flex items-center justify-center shrink-0 shadow-xs" style="color:var(--primary);">${ICONS.volume}</span>
            </button>

            ${card.whyBetter ? `
              <p class="text-xs leading-relaxed text-[var(--muted-foreground)] m-0">
                💡 ${esc(card.whyBetter)}
              </p>
            ` : ''}

            ${card.exampleEn ? `
              <button type="button" data-action="speak" data-text="${esc(card.exampleEn)}"
                class="m-tap w-full p-3 rounded-xl bg-[var(--content)] text-left space-y-1 border-0 block">
                <div class="text-sm font-semibold text-[var(--foreground)] leading-relaxed flex items-start justify-between gap-2">
                  <span>“${esc(card.exampleEn)}”</span>
                  <span class="shrink-0 mt-0.5" style="color:var(--primary);">${ICONS.volume}</span>
                </div>
                ${card.exampleZh ? `<div class="text-xs text-[var(--muted-foreground)]">${esc(card.exampleZh)}</div>` : ''}
              </button>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Buttons -->
      <div class="space-y-1.5 pt-2">
        ${st.rated ? `
          <button type="button" data-action="feed-next" class="btn-3d btn-3d-soft w-full py-4 text-sm">
            <span>${st.needsRetry ? '已安排 3 屏后再练 · 继续上滑' : '已收下表达 · 上滑下一条'}</span>${ICONS.chevUp}
          </button>
        ` : `
          <div class="grid grid-cols-2 gap-3">
            <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="0"
              class="btn-3d btn-3d-soft py-4 text-sm" style="color:var(--brand-coral, #FF6B4A);">
              <span>🔁 稍后再练</span>
            </button>
            <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="1"
              class="btn-3d btn-3d-emerald py-4 text-sm">
              ${ICONS.check}<span>学到了</span>
            </button>
          </div>
        `}
        ${idx === 0 ? `<div class="text-center text-xs text-[var(--muted-foreground)] opacity-75">↑ 上滑刷下一条 · 轻点英文即可听发音</div>` : ''}
      </div>
    </section>
  `;
}

// 2. 高频搭配词卡（背搭配，不背孤立单字）
export function renderCollocationSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);

  return `
    <section class="feed-slide feed-tone-morph px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderTopStrip(ctx, idx, total, `💡 高频搭配 · ${card.level || 'B1'}`)}

      <div class="flex-1 flex flex-col justify-center py-2.5 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-3">
          ${renderCardMetaRow(
            card,
            `💡 实用搭配词 · ${esc(card.topic || '高频核心')}`,
            'color-mix(in srgb, var(--brand-emerald, #10B981) 13%, var(--card))',
            'var(--brand-emerald, #10B981)'
          )}

          ${renderCardVisualBanner(card, 'var(--brand-emerald, #10B981)')}

          <div class="m-card p-4 space-y-3">
            <button type="button" data-action="speak" data-text="${esc(card.word)}"
              class="m-tap w-full flex items-center justify-between gap-2 text-left bg-transparent border-0 p-0">
              <div class="min-w-0">
                <div class="text-2xl font-extrabold tracking-tight text-[var(--foreground)] leading-tight">${esc(card.word)}</div>
                <div class="text-xs font-mono text-[var(--muted-foreground)] mt-0.5">
                  ${esc(card.ipa || '')}${card.pos ? ` · ${esc(card.pos)}` : ''}
                </div>
              </div>
              <span class="w-10 h-10 rounded-full bg-[var(--content)] flex items-center justify-center shrink-0" style="color:var(--primary);">${ICONS.volume}</span>
            </button>

            <div class="text-base font-extrabold text-[var(--foreground)]">${esc(card.zh)}</div>

            ${card.hook ? `
              <div class="px-3 py-2 rounded-xl text-xs leading-relaxed text-[var(--foreground)]"
                style="background:color-mix(in srgb, var(--brand-amber, #F59E0B) 12%, var(--card));">
                ✨ ${esc(card.hook)}
              </div>
            ` : ''}

            ${Array.isArray(card.collocations) && card.collocations.length ? `
              <div class="space-y-1.5">
                <div class="text-xs font-bold text-[var(--muted-foreground)]">老外最常这么连着用（点一下听发音）：</div>
                <div class="grid grid-cols-1 gap-1.5">
                  ${card.collocations.slice(0, 2).map(col => `
                    <button type="button" data-action="speak" data-text="${esc(col.en)}"
                      class="m-tap px-3 py-2 rounded-xl bg-[var(--content)] text-left flex items-center justify-between gap-2 border-0">
                      <span class="text-sm font-bold text-[var(--foreground)]">${esc(col.en)}</span>
                      <span class="text-xs text-[var(--muted-foreground)] shrink-0">${esc(col.zh || '')}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            ${card.exampleEn ? `
              <button type="button" data-action="speak" data-text="${esc(card.exampleEn)}"
                class="m-tap w-full pt-2.5 border-t border-[var(--card-border)] text-left space-y-0.5 bg-transparent border-x-0 border-b-0 block">
                <div class="text-xs font-semibold text-[var(--foreground)] leading-relaxed">“${esc(card.exampleEn)}”</div>
                ${card.exampleZh ? `<div class="text-xs text-[var(--muted-foreground)]">${esc(card.exampleZh)}</div>` : ''}
              </button>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Buttons -->
      <div class="pt-2">
        ${st.rated ? `
          <button type="button" data-action="feed-next" class="btn-3d btn-3d-soft w-full py-4 text-sm">
            <span>${st.needsRetry ? '已安排 3 屏后复现 · 继续上滑' : '已掌握搭配 · 上滑下一条'}</span>${ICONS.chevUp}
          </button>
        ` : `
          <div class="grid grid-cols-2 gap-3">
            <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="0"
              class="btn-3d btn-3d-soft py-4 text-sm" style="color:var(--brand-coral, #FF6B4A);">
              <span>没记住</span>
            </button>
            <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="1"
              class="btn-3d btn-3d-emerald py-4 text-sm">
              ${ICONS.check}<span>记住了</span>
            </button>
          </div>
        `}
      </div>
    </section>
  `;
}

// 3. 原句剥壳卡（主干 + 译文 + 可套用万能骨架）
export function renderDeconstructSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);

  return `
    <section class="feed-slide feed-tone-quote px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderTopStrip(ctx, idx, total, `🔪 句型剥壳 · ${card.level || 'B2'}`)}

      <div class="flex-1 flex flex-col justify-center py-2.5 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-3">
          ${renderCardMetaRow(
            card,
            `🔪 拆出主干 · 直接套用`,
            'color-mix(in srgb, var(--brand-cobalt, #2563EB) 12%, var(--card))',
            'var(--brand-cobalt, #2563EB)'
          )}

          ${renderCardVisualBanner(card, 'var(--brand-cobalt, #2563EB)')}

          <div class="m-card p-4 space-y-3" style="border-left:4px solid var(--brand-cobalt, #2563EB);">
            <button type="button" data-action="speak" data-text="${esc(card.fullSentence)}"
              class="m-tap w-full text-left bg-transparent border-0 p-0 space-y-1.5">
              <p class="text-base leading-relaxed font-bold text-[var(--foreground)] m-0">${esc(card.fullSentence)}</p>
              ${card.zh ? `<p class="text-xs leading-relaxed text-[var(--muted-foreground)] m-0">${esc(card.zh)}</p>` : ''}
            </button>

            ${card.pattern ? `
              <div class="p-3 rounded-xl space-y-1"
                style="background:color-mix(in srgb, var(--brand-cobalt, #2563EB) 9%, var(--card));">
                <div class="text-xs font-extrabold font-mono" style="color:var(--brand-cobalt, #2563EB);">
                  万能骨架：${esc(card.pattern)}
                </div>
                ${card.patternZh ? `<div class="text-xs text-[var(--foreground)]">${esc(card.patternZh)}</div>` : ''}
              </div>
            ` : ''}

            ${Array.isArray(card.swapExamples) && card.swapExamples.length ? `
              <div class="space-y-1.5">
                <div class="text-xs font-bold text-[var(--muted-foreground)]">明天直接这么套用（轻点听读）：</div>
                ${card.swapExamples.slice(0, 2).map(ex => `
                  <button type="button" data-action="speak" data-text="${esc(ex.en)}"
                    class="m-tap w-full p-2.5 rounded-xl bg-[var(--content)] text-left space-y-0.5 border-0 block">
                    <div class="text-xs font-bold text-[var(--foreground)] leading-snug">${esc(ex.en)}</div>
                    ${ex.zh ? `<div class="text-xs text-[var(--muted-foreground)]">${esc(ex.zh)}</div>` : ''}
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Buttons -->
      <div class="grid grid-cols-2 gap-3 pt-2">
        <button type="button" data-action="speak" data-text="${esc(card.fullSentence)}"
          class="btn-3d btn-3d-soft py-4 text-sm">
          ${ICONS.volume}<span>听整句原音</span>
        </button>
        <button type="button" data-action="feed-prep-rate" data-uid="${esc(card.uid)}" data-known="1"
          class="btn-3d btn-3d-emerald py-4 text-sm">
          ${ICONS.check}<span>${st.rated ? '下一条' : '掌握句型'}</span>
        </button>
      </div>
    </section>
  `;
}

// 4. 真实易混陷阱 2 选 1
export function renderTrapSlide(ctx, card, idx, total, renderTopStrip, getCardState) {
  const { ui } = ctx;
  const st = getCardState(ui, card.uid);
  const answered = st.chosenIdx !== null && st.chosenIdx !== undefined;
  const isRight = answered && st.chosenIdx === card.answerIndex;

  return `
    <section class="feed-slide feed-tone-quiz px-5 pt-3 pb-4" data-slide-idx="${idx}" data-card-uid="${esc(card.uid)}">
      ${renderTopStrip(ctx, idx, total, `⚡ 易混秒辨 · ${card.level || 'B1'}`)}

      <div class="flex-1 flex flex-col justify-center py-3 min-h-0 overflow-y-auto hide-scrollbar">
        <div class="space-y-4">
          ${renderCardMetaRow(
            card,
            `⚡ 2 秒避坑 · ${esc(card.topic || '高频易混')}`,
            'color-mix(in srgb, var(--brand-cobalt, #2563EB) 14%, var(--card))',
            'var(--brand-cobalt, #2563EB)'
          )}

          <button type="button" data-action="speak" data-text="${esc(card.fullSentence)}"
            class="m-card m-tap w-full p-5 text-left space-y-3 block">
            <p class="text-lg font-bold leading-relaxed text-[var(--foreground)] m-0">
              ${esc(card.stem).replace(/_____/g, `<span class="cloze-slot">${answered ? esc(card.options?.[card.answerIndex]?.label || '_____') : '_____'}</span>`)}
            </p>
            <div class="text-xs text-[var(--muted-foreground)] flex items-center justify-between gap-2">
              <span>💡 ${esc(card.clue || '选出更地道正确的表达')}</span>
              <span class="shrink-0" style="color:var(--brand-cobalt, #2563EB);">${ICONS.volume}</span>
            </div>
          </button>

          ${answered ? `
            <div class="m-card p-4 space-y-2 anim-card"
              style="border-color:${isRight ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'}; background:color-mix(in srgb, ${isRight ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'} 9%, var(--card));">
              <div class="text-xs font-extrabold" style="color:${isRight ? 'var(--brand-emerald, #10B981)' : 'var(--brand-coral, #FF6B4A)'};">
                ${isRight ? '✓ 秒选避坑成功！+20 XP' : '✗ 踩坑啦！看下面这句口诀立刻记住：'}
              </div>
              <p class="text-xs leading-relaxed text-[var(--foreground)] m-0">${esc(card.tip)}</p>
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Bottom Thumb Dock: STRICTLY 2 Choice Buttons -> 1 Continue Button -->
      <div class="pt-2">
        ${!answered ? `
          <div class="grid grid-cols-2 gap-3">
            ${(card.options || []).slice(0, 2).map((opt, oIdx) => `
              <button type="button" data-action="feed-trap-pick" data-uid="${esc(card.uid)}" data-opt="${oIdx}"
                class="btn-3d ${oIdx === 0 ? 'btn-3d-cobalt' : 'btn-3d-violet'} py-4 px-3 text-center flex-col gap-0.5">
                <span class="font-mono text-base font-extrabold">${esc(opt.label)}</span>
              </button>
            `).join('')}
          </div>
        ` : `
          <button type="button" data-action="feed-next"
            class="btn-3d ${isRight ? 'btn-3d-emerald' : 'btn-3d-coral'} w-full py-4 text-sm">
            <span>继续上滑</span>${ICONS.chevUp}
          </button>
        `}
      </div>
    </section>
  `;
}

// ============================================================================
// Action Handler for Prepared Cards & Background Prep Controls
// ============================================================================

export function handlePreparedCardAction(act, el, ctx, { getCardState, advanceToNextSlide }) {
  const { state, ui } = ctx;

  switch (act) {
    case 'feed-open-ready-pack': {
      const packId = el.dataset.packId || ui.pendingReadyPackId || ui.preparedPacks?.[0]?.id;
      injectPreparedPackToTop(ctx, packId);
      return true;
    }

    case 'feed-set-prep-level': {
      const lv = el.dataset.level || 'B1';
      ui.prepLevel = lv;
      state.settings.difficultyThreshold = lv;
      ctx.saveState();
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    case 'feed-prep-preset': {
      const topicId = el.dataset.topic || 'workplace';
      const lv = ui.prepLevel || 'B1';
      // Check if an identical topic pack was already prepared recently -> load instantly or prep fresh!
      triggerDailyPlanPrep(ctx, { topic: topicId, level: lv }).then(ok => {
        if (!ok) {
          ctx.showToast('后台服务暂不可用，请稍后重试');
        }
      });
      return true;
    }

    case 'feed-prep-rate': {
      const uid = el.dataset.uid;
      const isKnown = el.dataset.known === '1';
      const st = getCardState(ui, uid);
      const card = (ui.feedDeck || []).find(c => c.uid === uid);

      if (st.rated) {
        advanceToNextSlide(ctx, 30);
        return true;
      }

      st.rated = true;
      st.needsRetry = !isKnown;

      if (isKnown) {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        recordTodayReview(18);
        ctx.playSound?.(ui.feedCombo >= 2 ? 'combo' : 'correct', ui.feedCombo);
        ctx.showToast(`已掌握 +18 XP${ui.feedCombo >= 2 ? ` 🔥×${ui.feedCombo}` : ''}`);
      } else {
        ui.feedCombo = 0;
        recordTodayReview(6);
        // Re-insert this card 3 slides later so user reinforces it naturally!
        if (card) {
          const curIdx = (ui.feedDeck || []).findIndex(c => c.uid === uid);
          const insertAt = Math.min((ui.feedDeck || []).length, Math.max(curIdx + 3, 2));
          const retryCopy = {
            ...card,
            uid: cardUid('retry', card.id || 'c'),
            topic: `🔁 3屏后再练 · ${card.topic || '痛点强化'}`
          };
          ui.feedDeck.splice(insertAt, 0, retryCopy);
        }
        ctx.playSound?.('wrong');
        ctx.showToast('没关系！已安排 3 屏后自然复现巩固 ↺');
      }

      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      advanceToNextSlide(ctx, 240);
      return true;
    }

    case 'feed-trap-pick': {
      const uid = el.dataset.uid;
      const optIdx = Number(el.dataset.opt);
      const card = (ui.feedDeck || []).find(c => c.uid === uid);
      if (!card || Number.isNaN(optIdx)) return true;
      const st = getCardState(ui, uid);
      if (st.chosenIdx !== null && st.chosenIdx !== undefined) return true;

      st.chosenIdx = optIdx;
      const isRight = optIdx === card.answerIndex;
      if (isRight) {
        ui.feedCombo = (ui.feedCombo || 0) + 1;
        recordTodayReview(20);
        ctx.playSound?.(ui.feedCombo >= 2 ? 'combo' : 'correct', ui.feedCombo);
        if (card.fullSentence) ctx.speakText(card.fullSentence);
      } else {
        ui.feedCombo = 0;
        recordTodayReview(5);
        // Re-queue trap 3 slides later for reinforcement
        const curIdx = (ui.feedDeck || []).findIndex(c => c.uid === uid);
        const insertAt = Math.min((ui.feedDeck || []).length, Math.max(curIdx + 3, 2));
        ui.feedDeck.splice(insertAt, 0, {
          ...card,
          uid: cardUid('retry_trap', card.id || 't'),
          topic: '🔁 再测一次'
        });
        ctx.playSound?.('wrong');
      }
      evaluateBadges(state);
      ctx.saveState();
      ctx.render();
      return true;
    }

    case 'feed-mute-easy': {
      const uid = el.dataset.uid;
      const cardId = el.dataset.cardId;
      if (cardId) {
        if (!Array.isArray(state.mutedCardIds)) state.mutedCardIds = [];
        if (!state.mutedCardIds.includes(cardId)) state.mutedCardIds.push(cardId);
      }
      const curIdx = (ui.feedDeck || []).findIndex(c => c.uid === uid);
      if (curIdx !== -1 && ui.feedDeck.length > 1) {
        ui.feedDeck.splice(curIdx, 1);
        ui.feedActiveIdx = Math.min(curIdx, ui.feedDeck.length - 1);
        ui.feedScrollPending = ui.feedActiveIdx;
      }
      ctx.saveState();
      ctx.playSound?.('tap');
      ctx.showToast('已标记太简单，以后不再推送这条');
      ctx.render();
      return true;
    }

    default:
      return false;
  }
}

// AI Contextual Roleplay Speaking Coach + 90-Second Story Radio Player (WT-3)
import { ICONS } from '../core/icons.js';
import { ui, esc, speakText, stopSpeaking, recordTodayReview } from '../core/store.js';

const PALETTE = {
  cobalt: '#2563EB',
  emerald: '#10B981',
  amber: '#F59E0B',
  coral: '#FF6B4A',
  indigo: '#4F46E5'
};

const SCENARIOS = [
  {
    id: 'coffee_chat',
    icon: '☕',
    label: '咖啡馆深聊',
    partner: 'Maya · 纽约编辑',
    subtitle: '轻松聊聊效率、专注力与现代生活观察',
    openingEn: "Hey! Grab a seat—I just got a flat white. Lately I've been wondering whether constant digital tools actually make our thinking sharper or just noisier. What's your take?",
    openingZh: '嘿！快坐——我刚点了一杯澳白。最近我一直在想，无处不在的数字工具到底让我们的思维更敏锐了，还是更喧嚣了？你怎么看？'
  },
  {
    id: 'tech_debate',
    icon: '⚡',
    label: '科技思辨',
    partner: 'Liam · 播客主理人',
    subtitle: '模拟《经济学人》圆桌探讨 AI 与未来趋势',
    openingEn: "Welcome back to the roundtable! Generative AI is reshaping every workflow at breakneck speed, yet critics warn of hidden trade-offs. Where do you draw the line between smart leverage and over-reliance?",
    openingZh: '欢迎回到科技圆桌！生成式 AI 正以惊人速度重塑工作流，但批评者警告其中暗藏代价。你如何在善用工具与过度依赖之间划清界限？'
  },
  {
    id: 'career_interview',
    icon: '💼',
    label: '职场面试',
    partner: 'Claire · 战略总监',
    subtitle: '高阶英语行为面与逻辑结构表达演练',
    openingEn: "Thanks for coming in today. Tell me about a high-pressure project where you had to break down a complex problem and build a lasting solution rather than a quick patch.",
    openingZh: '感谢你今天来面试。能否分享一个高压项目经历：你如何拆解复杂难题，并打造长效方案而非权宜之计？'
  },
  {
    id: 'book_club',
    icon: '📚',
    label: '外刊读书会',
    partner: 'Noah · 读书会领读人',
    subtitle: '围绕外刊深度长文交流观点与批判性思考',
    openingEn: "Tonight's essay argues that true mastery requires deliberate friction rather than effortless shortcuts. Which idea from your recent reading challenged your assumptions the most?",
    openingZh: '今晚的精读文章认为，真正的精通需要刻意摩擦而非毫不费力的捷径。你最近读到的哪个观点最颠覆你的固有认知？'
  }
];

const RADIO_THEMES = [
  { id: 'urban_insight', label: '都市洞察', desc: '慢生活与专注力微故事' },
  { id: 'future_tech', label: '未来科技', desc: 'AI 与人类思维交锋' },
  { id: 'career_spark', label: '职场反转', desc: '关键时刻的高阶表达' },
  { id: 'nature_resilience', label: '自然韧性', desc: '逆境回弹的深度随笔' }
];

const RADIO_RATES = [0.8, 1.0, 1.2];

// Module-scoped audio & speech recognition state
let speakingRecognition = null;
let speakingMicSessionId = 0;
let radioSessionId = 0;
let radioTimer = null;
let pendingChatScroll = false;
let pendingRadioScrollIdx = null;
let targetOffset = 0;
let currentRadioTheme = 'urban_insight';
let radioShowZh = true;
let sessionCounted = false;

function getVoiceAccent(state) {
  return state?.settings?.voiceAccent === 'en-GB' ? 'en-GB' : 'en-US';
}

function getScenarioById(id) {
  return SCENARIOS.find(s => s.id === id) || SCENARIOS[0];
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stopSpeakingMic() {
  speakingMicSessionId++;
  if (speakingRecognition) {
    try { speakingRecognition.onresult = null; } catch {}
    try { speakingRecognition.onerror = null; } catch {}
    try { speakingRecognition.onend = null; } catch {}
    try { speakingRecognition.abort(); } catch {}
    speakingRecognition = null;
  }
  ui.speakingListening = false;
}

export function stopStoryRadio() {
  radioSessionId++;
  if (radioTimer) {
    clearTimeout(radioTimer);
    radioTimer = null;
  }
  stopSpeaking();
  ui.storyRadioPlaying = false;
  ui.storyRadioSentenceIdx = -1;
  pendingRadioScrollIdx = null;
}

// ============================================================================
// Target Word (3) & Chunk (2) Auto-Selection + Hit Detection
// ============================================================================

function pickSpeakingTargets(state, offset = 0) {
  const missedWords = (ui.feedRecentMissed || [])
    .map(wk => state.deckWords?.[wk] || state.wordsDb?.[wk])
    .filter(Boolean);
  const deckWordList = Object.values(state.deckWords || {})
    .sort((a, b) => (a.reps || 0) - (b.reps || 0));
  const fallbackWordList = Object.values(state.wordsDb || {});
  const wordPool = [];
  const seenW = new Set();
  for (const w of [...missedWords, ...deckWordList, ...fallbackWordList]) {
    const key = String(w?.word || '').toLowerCase().trim();
    if (!key || seenW.has(key)) continue;
    seenW.add(key);
    wordPool.push({
      word: key,
      zh: w.zh || '',
      ipa: w.ipa || '',
      usage: w.usage || ''
    });
  }

  const deckChunkList = Object.values(state.deckChunks || {})
    .sort((a, b) => (a.reps || 0) - (b.reps || 0));
  const fallbackChunkList = Array.isArray(state.chunksDb) ? state.chunksDb : [];
  const chunkPool = [];
  const seenC = new Set();
  for (const c of [...deckChunkList, ...fallbackChunkList]) {
    const phrase = String(c?.phrase || '').trim();
    if (!phrase || seenC.has(phrase.toLowerCase())) continue;
    seenC.add(phrase.toLowerCase());
    chunkPool.push({
      id: c.id || phrase,
      phrase,
      zh: c.zh || '',
      patternStr: c.patternStr || '',
      example: c.example || ''
    });
  }

  const targetWords = [];
  if (wordPool.length > 0) {
    const startW = (offset * 3) % wordPool.length;
    for (let i = 0; i < Math.min(3, wordPool.length); i++) {
      targetWords.push(wordPool[(startW + i) % wordPool.length]);
    }
  }

  const targetChunks = [];
  if (chunkPool.length > 0) {
    const startC = (offset * 2) % chunkPool.length;
    for (let i = 0; i < Math.min(2, chunkPool.length); i++) {
      targetChunks.push(chunkPool[(startC + i) % chunkPool.length]);
    }
  }

  return { targetWords, targetChunks };
}

function getWordDisplay(item) {
  return typeof item === 'string' ? item : (item?.word || '');
}

function getChunkDisplay(item) {
  return typeof item === 'string' ? item : (item?.phrase || '');
}

function matchWordInText(text, word) {
  const cleanText = String(text || '').toLowerCase();
  const cleanWord = String(word || '').toLowerCase().trim();
  if (!cleanText || !cleanWord) return false;
  if (new RegExp(`\\b${escapeRegExp(cleanWord)}[a-z]*\\b`, 'i').test(cleanText)) return true;
  if (cleanWord.length >= 6) {
    const stem = cleanWord.slice(0, cleanWord.length - 1);
    if (new RegExp(`\\b${escapeRegExp(stem)}[a-z]*\\b`, 'i').test(cleanText)) return true;
  }
  return false;
}

function matchChunkInText(text, chunkObj) {
  const rawText = String(text || '');
  const phrase = getChunkDisplay(chunkObj).trim();
  if (!rawText || !phrase) return false;
  if (chunkObj && typeof chunkObj === 'object' && chunkObj.patternStr) {
    try {
      if (new RegExp(chunkObj.patternStr, 'i').test(rawText)) return true;
    } catch {}
  }
  // Normalize patterns like "be conducive to" -> "conducive to", "far from + V-ing" -> "far from"
  const core = phrase
    .replace(/\+.*$/, '')
    .replace(/^be\s+/i, '')
    .trim();
  if (core && new RegExp(escapeRegExp(core), 'i').test(rawText)) return true;
  return rawText.toLowerCase().includes(phrase.toLowerCase());
}

function computeHitsFromText(text, targetWords, targetChunks) {
  const words = [];
  const chunks = [];
  for (const w of targetWords) {
    const label = getWordDisplay(w);
    if (label && matchWordInText(text, label)) words.push(label);
  }
  for (const c of targetChunks) {
    const label = getChunkDisplay(c);
    if (label && matchChunkInText(text, c)) chunks.push(label);
  }
  return { words, chunks };
}

function computeAllHitSets(messages, targetWords, targetChunks) {
  const hitWords = new Set();
  const hitChunks = new Set();
  for (const msg of (messages || [])) {
    if (msg.role !== 'user') continue;
    const h = computeHitsFromText(msg.text || '', targetWords, targetChunks);
    h.words.forEach(w => hitWords.add(w.toLowerCase()));
    h.chunks.forEach(c => hitChunks.add(c.toLowerCase()));
    (msg.hits || []).forEach(tag => {
      const low = String(tag || '').toLowerCase();
      if (targetWords.some(tw => getWordDisplay(tw).toLowerCase() === low)) hitWords.add(low);
      if (targetChunks.some(tc => getChunkDisplay(tc).toLowerCase() === low)) hitChunks.add(low);
    });
  }
  return { hitWords, hitChunks };
}

function buildQuickStarterPrompts(scenarioId, targetWords, targetChunks) {
  const w0 = getWordDisplay(targetWords[0]) || 'introspection';
  const w1 = getWordDisplay(targetWords[1]) || 'proliferate';
  const c0 = getChunkDisplay(targetChunks[0]) || 'be conducive to';
  const c1 = getChunkDisplay(targetChunks[1]) || 'at the expense of';

  const cleanC0 = c0.replace(/\+.*$/, '').replace(/^be\s+/i, 'is ').trim();
  const cleanC1 = c1.replace(/\+.*$/, '').trim();

  if (scenarioId === 'tech_debate') {
    return [
      `While new tools ${w1} quickly, chasing speed often comes ${cleanC1} real understanding.`,
      `I remain thoughtful about how AI ${cleanC0} deeper ${w0} if used wisely.`
    ];
  }
  if (scenarioId === 'career_interview') {
    return [
      `I focused on a structure that ${cleanC0} long-term results rather than speed ${cleanC1} quality.`,
      `Through honest ${w0}, our team learned how to handle problems as they ${w1}.`
    ];
  }
  if (scenarioId === 'book_club') {
    return [
      `What struck me is that quiet reading ${cleanC0} genuine ${w0}.`,
      `Too many summaries ${w1} online, often ${cleanC1} critical thinking.`
    ];
  }
  return [
    `Honestly, quiet focus ${cleanC0} real ${w0}, unlike endless feeds.`,
    `Apps ${w1} every month, sometimes ${cleanC1} our calm attention.`
  ];
}

function seedScenarioOpening(scenarioId) {
  const sc = getScenarioById(scenarioId);
  ui.speakingMessages = [
    {
      role: 'assistant',
      text: sc.openingEn,
      zh: sc.openingZh,
      showZh: false,
      coaching: null,
      ts: Date.now()
    }
  ];
  sessionCounted = false;
  pendingChatScroll = true;
}

// ============================================================================
// Roleplay API Integration + Intelligent Offline Fallback
// ============================================================================

function normalizeRoleplayResponse(res, userMessage, targetWords, targetChunks) {
  if (!res || typeof res !== 'object') return null;
  const replyEn = String(res.reply || res.replyEn || res.assistantReply || res.message || '').trim();
  if (!replyEn) return null;

  const replyZh = String(res.replyZh || res.translation || res.zh || '').trim();
  let coaching = null;
  const rawCoach = res.coaching || res.feedback || res.tip || res.upgrade;
  if (typeof rawCoach === 'string' && rawCoach.trim()) {
    coaching = { tip: rawCoach.trim(), upgraded: '', praise: '' };
  } else if (rawCoach && typeof rawCoach === 'object') {
    coaching = {
      praise: String(rawCoach.praise || rawCoach.strength || '').trim(),
      tip: String(rawCoach.tip || rawCoach.advice || rawCoach.grammar || rawCoach.comment || '').trim(),
      upgraded: String(rawCoach.upgraded || rawCoach.upgradedSentence || rawCoach.betterExpression || '').trim()
    };
  }

  const apiHits = Array.isArray(res.usedTargets || res.matchedTargets)
    ? (res.usedTargets || res.matchedTargets).map(x => String(x || '').trim()).filter(Boolean)
    : [];
  const localHits = computeHitsFromText(userMessage, targetWords, targetChunks);
  const mergedHits = Array.from(new Set([...localHits.words, ...localHits.chunks, ...apiHits]));

  return {
    text: replyEn,
    zh: replyZh,
    coaching,
    hits: mergedHits
  };
}

function buildOfflineRoleplayReply(scenarioId, userMessage, targetWords, targetChunks, existingMessages) {
  const localHits = computeHitsFromText(userMessage, targetWords, targetChunks);
  const mergedHits = [...localHits.words, ...localHits.chunks];
  const allSets = computeAllHitSets(
    [...existingMessages, { role: 'user', text: userMessage, hits: mergedHits }],
    targetWords,
    targetChunks
  );

  const unusedWord = targetWords.find(w => !allSets.hitWords.has(getWordDisplay(w).toLowerCase()));
  const unusedChunk = targetChunks.find(c => !allSets.hitChunks.has(getChunkDisplay(c).toLowerCase()));
  const nextWord = getWordDisplay(unusedWord || targetWords[0]) || 'resilient';
  const nextChunk = getChunkDisplay(unusedChunk || targetChunks[0]) || 'shed light on';

  const repliesByScenario = {
    coffee_chat: {
      en: mergedHits.length > 0
        ? `That's a super sharp observation—especially using "${mergedHits[0]}" so naturally! Do you think building a daily ritual around "${nextWord}" could help people stay grounded?`
        : `I totally see where you're coming from! It's such a real tension these days. By the way, how would you use "${nextWord}" or "${nextChunk}" to describe your own daily routine?`,
      zh: mergedHits.length > 0
        ? `你的观察非常犀利——尤其把「${mergedHits[0]}」用得很自然！你觉得围绕「${nextWord}」建立日常习惯能帮人们保持定力吗？`
        : `我完全理解你的看法！这确实是当下很真实的矛盾。顺便问一句，你会怎么用「${nextWord}」或「${nextChunk}」来形容自己的日常习惯？`
    },
    tech_debate: {
      en: mergedHits.length > 0
        ? `Strong point for the podcast—weaving "${mergedHits[0]}" into your argument gave it real editorial punch. What evidence would "${nextChunk}" the long-term impact of "${nextWord}"?`
        : `Interesting angle! Let's push that argument one level deeper: could you reframe that tension using "${nextWord}" or the phrase "${nextChunk}"?`,
      zh: mergedHits.length > 0
        ? `很有播客思辨力的观点——自然融入「${mergedHits[0]}」让论证格外有分量。你觉得什么证据能进一步揭示「${nextWord}」的长期影响？`
        : `很有意思的切入点！我们把论证再推进一层：你能尝试用「${nextWord}」或「${nextChunk}」来重构这个观点吗？`
    },
    career_interview: {
      en: mergedHits.length > 0
        ? `Well articulated—bringing in "${mergedHits[0]}" shows clear executive communication. How did that experience make your team more "${nextWord}" moving forward?`
        : `Good foundation. In a senior interview, pairing concrete metrics with sharper phrasing like "${nextChunk}" makes your story stand out. Want to try adding "${nextWord}" in your follow-up?`,
      zh: mergedHits.length > 0
        ? `表达非常清晰——融入「${mergedHits[0]}」展现了专业的高阶职场沟通力。那次经历如何让你的团队在后续更具备「${nextWord}」特质？`
        : `很好的基础。在高阶面试中，用具体结果搭配「${nextChunk}」这类精准语块会让经历脱颖而出。下一句要不要试试融入「${nextWord}」？`
    },
    book_club: {
      en: mergedHits.length > 0
        ? `Love how you brought "${mergedHits[0]}" into the discussion—it echoes the author's tone! Does that also "${nextChunk}" why "${nextWord}" matters so much today?`
        : `That's a thoughtful reading of the chapter. How do you think the author's thesis connects to "${nextWord}", or helps "${nextChunk}" our own learning habits?`,
      zh: mergedHits.length > 0
        ? `很喜欢你把「${mergedHits[0]}」自然带入讨论，和作者的笔调呼应极了！这是否也进一步说明了为什么「${nextWord}」在今天如此重要？`
        : `很有深度的章节解读。你认为作者的核心论点如何与「${nextWord}」相连，又如何「${nextChunk}」我们的学习习惯？`
    }
  };

  const picked = repliesByScenario[scenarioId] || repliesByScenario.coffee_chat;
  const wordCount = userMessage.trim().split(/\s+/).filter(Boolean).length;

  return {
    text: picked.en,
    zh: picked.zh,
    hits: mergedHits,
    coaching: {
      praise: mergedHits.length > 0
        ? `成功在真实语境中命中 ${mergedHits.length} 个目标表达（${mergedHits.join(', ')}）！`
        : (wordCount >= 8 ? '句式完整流畅，观点表达清晰自然！' : '回应及时自然，敢于开口就是最大进步！'),
      tip: unusedWord || unusedChunk
        ? `下一轮可尝试自然嵌入「${nextWord}」或语块「${nextChunk}」来提升表达颗粒度。`
        : '本组全部 5 个目标词块已悉数点亮，堪称外刊级口语输出！',
      upgraded: wordCount < 10
        ? `进阶扩写参考：From my perspective, ${userMessage.replace(/[.!?]+$/, '')}, which truly ${nextChunk.replace(/^be\s+/i, 'is ')} ${nextWord}.`
        : ''
    }
  };
}

async function sendRoleplayMessage(ctx, overrideText = null) {
  const raw = overrideText !== null ? String(overrideText) : String(ui.speakingInput || '');
  const userMessage = raw.trim();
  if (!userMessage || ui.speakingLoading) return;

  stopSpeakingMic();
  const targetWords = ui.speakingTargetWords || [];
  const targetChunks = ui.speakingTargetChunks || [];

  // Snapshot hits before this message to detect newly lit chips
  const prevSets = computeAllHitSets(ui.speakingMessages, targetWords, targetChunks);
  const localHits = computeHitsFromText(userMessage, targetWords, targetChunks);
  const userHits = [...localHits.words, ...localHits.chunks];

  const userMsgObj = {
    role: 'user',
    text: userMessage,
    hits: userHits,
    ts: Date.now()
  };

  const history = (ui.speakingMessages || []).slice(-8).map(m => ({
    role: m.role,
    content: m.text
  }));

  ui.speakingMessages.push(userMsgObj);
  ui.speakingInput = '';
  ui.speakingLoading = true;
  pendingChatScroll = true;

  // Immediate dopamine hit if user lit up any new target chip!
  const newlyHitLocal = userHits.filter(tag => {
    const low = tag.toLowerCase();
    return !prevSets.hitWords.has(low) && !prevSets.hitChunks.has(low);
  });
  if (newlyHitLocal.length > 0) {
    ctx.playSound?.('correct');
    ctx.showToast(`点亮目标表达：${newlyHitLocal.join(' · ')} ✨ (+${newlyHitLocal.length * 15} XP)`);
  } else {
    ctx.playSound?.('tap');
  }

  ctx.render();

  let aiReply = null;
  try {
    if (ctx.aiStatus?.online && typeof ctx.roleplayChat === 'function') {
      const res = await ctx.roleplayChat({
        scenario: ui.speakingScenario,
        targetWords: targetWords.map(getWordDisplay),
        targetChunks: targetChunks.map(getChunkDisplay),
        history,
        userMessage
      });
      aiReply = normalizeRoleplayResponse(res, userMessage, targetWords, targetChunks);
    }
  } catch {
    aiReply = null;
  }

  if (!aiReply) {
    aiReply = buildOfflineRoleplayReply(
      ui.speakingScenario,
      userMessage,
      targetWords,
      targetChunks,
      ui.speakingMessages.slice(0, -1)
    );
  }

  // Merge any additional API-recognized target hits onto the user message
  if (aiReply.hits?.length) {
    userMsgObj.hits = Array.from(new Set([...(userMsgObj.hits || []), ...aiReply.hits]));
  }

  ui.speakingMessages.push({
    role: 'assistant',
    text: aiReply.text,
    zh: aiReply.zh || '',
    showZh: false,
    coaching: aiReply.coaching || null,
    ts: Date.now()
  });

  // Award XP & increment speakingSessions
  const afterSets = computeAllHitSets(ui.speakingMessages, targetWords, targetChunks);
  const totalTargets = targetWords.length + targetChunks.length;
  const totalHit = afterSets.hitWords.size + afterSets.hitChunks.size;
  const xpGain = 12 + newlyHitLocal.length * 15;
  recordTodayReview(xpGain);

  if (!sessionCounted) {
    ctx.state.speakingSessions = (ctx.state.speakingSessions || 0) + 1;
    sessionCounted = true;
  }

  if (totalTargets > 0 && totalHit >= totalTargets && (prevSets.hitWords.size + prevSets.hitChunks.size) < totalTargets) {
    recordTodayReview(25);
    ctx.playSound?.('correct');
    ctx.launchConfetti?.();
    ctx.showToast('太赞了！本轮目标词与语块全部点亮 (+25 XP) 🏆');
  }

  ctx.saveState();
  ui.speakingLoading = false;
  pendingChatScroll = true;
  ctx.render();
}

function toggleSpeakingVoiceInput(ctx) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    ctx.showToast('当前浏览器暂不支持语音输入，可直接打字或点击下方快捷表达');
    return;
  }

  if (ui.speakingListening && speakingRecognition) {
    stopSpeakingMic();
    ctx.showToast('语音输入已停止');
    ctx.render();
    return;
  }

  stopStoryRadio();
  stopSpeakingMic();
  const mySession = ++speakingMicSessionId;

  let rec;
  try {
    rec = new SpeechRec();
  } catch {
    ctx.showToast('无法启动麦克风，请检查浏览器录音权限');
    return;
  }

  rec.lang = getVoiceAccent(ctx.state);
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  speakingRecognition = rec;
  ui.speakingListening = true;
  ctx.playSound?.('tap');
  ctx.render();

  const prefixText = (ui.speakingInput || '').trim();

  rec.onresult = (event) => {
    if (mySession !== speakingMicSessionId) return;
    let transcript = '';
    for (let i = 0; i < event.results.length; i++) {
      transcript += (event.results[i][0]?.transcript || '') + ' ';
    }
    const clean = transcript.trim();
    if (clean) {
      ui.speakingInput = prefixText ? `${prefixText} ${clean}` : clean;
      const inp = document.getElementById('speaking-input');
      if (inp) inp.value = ui.speakingInput;
    }
  };

  rec.onerror = (event) => {
    if (mySession !== speakingMicSessionId) return;
    const code = event?.error || '';
    stopSpeakingMic();
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      ctx.showToast('请允许麦克风权限以开启 AI 口语语音对话');
    } else if (code === 'no-speech') {
      ctx.showToast('未检测到语音，请再点麦克风试试');
    } else if (code !== 'aborted') {
      ctx.showToast('语音识别暂时中断，请重试');
    }
    ctx.render();
  };

  rec.onend = () => {
    if (mySession !== speakingMicSessionId) return;
    speakingRecognition = null;
    ui.speakingListening = false;
    ctx.render();
  };

  try {
    rec.start();
  } catch {
    stopSpeakingMic();
    ctx.showToast('启动麦克风失败，请检查设备权限');
    ctx.render();
  }
}

// ============================================================================
// 90-Second Story Radio Generator & Interactive TTS Player
// ============================================================================

function normalizeStoryRadioResponse(res, words, chunks, theme) {
  if (!res || typeof res !== 'object') return null;

  const rawList = Array.isArray(res.sentences)
    ? res.sentences
    : Array.isArray(res.segments)
      ? res.segments
      : Array.isArray(res.paragraphs)
        ? res.paragraphs
        : [];

  const sentences = rawList
    .map(item => {
      if (typeof item === 'string') return { en: item.trim(), zh: '' };
      return {
        en: String(item?.en || item?.text || item?.english || '').trim(),
        zh: String(item?.zh || item?.cn || item?.translation || '').trim()
      };
    })
    .filter(s => s.en);

  if (!sentences.length) return null;

  return {
    title: String(res.title || res.titleEn || 'Midnight Espresso & Quiet Clarity').trim(),
    titleZh: String(res.titleZh || res.subtitle || '90秒原声磨耳朵微故事').trim(),
    theme: theme || currentRadioTheme,
    durationSec: Number(res.durationSec || res.duration) || 90,
    words: words.map(getWordDisplay),
    chunks: chunks.map(getChunkDisplay),
    sentences,
    source: 'ai',
    createdAt: Date.now()
  };
}

function buildOfflineStoryRadio(words, chunks, theme) {
  const w0 = getWordDisplay(words[0]) || 'introspection';
  const w1 = getWordDisplay(words[1]) || 'proliferate';
  const w2 = getWordDisplay(words[2]) || 'resilient';
  const c0 = getChunkDisplay(chunks[0]) || 'be conducive to';
  const c1 = getChunkDisplay(chunks[1]) || 'at the expense of';

  const c0Clause = c0.replace(/\+.*$/, '').replace(/^be\s+/i, 'was ').trim();
  const c1Clause = c1.replace(/\+.*$/, '').trim();

  const themeMeta = RADIO_THEMES.find(t => t.id === theme) || RADIO_THEMES[0];

  return {
    title: theme === 'future_tech'
      ? 'The Quiet Signal in the Noise'
      : theme === 'career_spark'
        ? 'The Nine-Minute Pitch'
        : theme === 'nature_resilience'
          ? 'After the Summer Storm'
          : 'The Corner Table at Dawn',
    titleZh: `${themeMeta.label} · 90秒词块磨耳朵电台`,
    theme: themeMeta.id,
    durationSec: 90,
    words: words.map(getWordDisplay),
    chunks: chunks.map(getChunkDisplay),
    source: 'offline',
    createdAt: Date.now(),
    sentences: [
      {
        en: 'At six-thirty on a rainy Tuesday, Maya left her phone face down beside a steaming mug of pour-over coffee.',
        zh: '一个细雨微凉的周二清晨六点半，玛雅把手机扣在冒着热气的手冲咖啡旁。'
      },
      {
        en: `Outside the glass window, digital billboards and alerts seemed to ${w1} on every corner of the avenues.`,
        zh: `玻璃窗外，数字广告牌与提醒信息仿佛在街道的每个角落加速扩散（${w1}）。`
      },
      {
        en: `She noticed how chasing effortless convenience often came ${c1Clause} deep focus and original thought.`,
        zh: `她意识到，一味追逐毫不费力的便利，往往会以牺牲深度专注与原创思考为代价（${c1}）。`
      },
      {
        en: `This quiet morning ritual, by contrast, ${c0Clause} genuine ${w0} and clear creative judgment.`,
        zh: `相比之下，这个安静的晨间仪式极有助于真正的深度内省与清醒的创造力判断（${c0} / ${w0}）。`
      },
      {
        en: `Instead of rushing through headlines, she unpacked one difficult idea slowly until its hidden architecture clicked into place.`,
        zh: '她没有走马观花地刷标题，而是耐心拆解一个硬核概念，直到背后隐藏的逻辑结构豁然贯通。'
      },
      {
        en: `By the time the café filled with morning commuters, her mind felt noticeably calmer and far more ${w2} for the day ahead.`,
        zh: `当咖啡馆渐渐挤满早高峰通勤者时，她的内心已格外笃定从容，也更能从容应对接下来一整天的挑战（${w2}）。`
      }
    ]
  };
}

function getRadioCacheKey(words, chunks, theme) {
  const wKey = words.map(getWordDisplay).sort().join(',');
  const cKey = chunks.map(getChunkDisplay).sort().join(',');
  return `${theme}:${wKey}:${cKey}`;
}

async function ensureStoryRadio(ctx, forceRegenerate = false) {
  const { state, saveState, showToast, render } = ctx;
  const words = ui.speakingTargetWords || [];
  const chunks = ui.speakingTargetChunks || [];
  const cacheKey = getRadioCacheKey(words, chunks, currentRadioTheme);

  if (!state.storyRadioCache || typeof state.storyRadioCache !== 'object') {
    state.storyRadioCache = {};
  }

  if (!forceRegenerate) {
    if (ui.storyRadio && ui.storyRadio.theme === currentRadioTheme && ui.storyRadio.sentences?.length) {
      return;
    }
    const cached = state.storyRadioCache[cacheKey];
    if (cached && cached.sentences?.length) {
      ui.storyRadio = cached;
      render();
      return;
    }
  }

  stopStoryRadio();
  ui.storyRadioLoading = true;
  render();

  try {
    if (ctx.aiStatus?.online && typeof ctx.generateStoryRadio === 'function') {
      const res = await ctx.generateStoryRadio({
        words: words.map(getWordDisplay),
        chunks: chunks.map(getChunkDisplay),
        theme: currentRadioTheme
      });
      const normalized = normalizeStoryRadioResponse(res, words, chunks, currentRadioTheme);
      if (normalized) {
        ui.storyRadio = normalized;
        state.storyRadioCache[cacheKey] = normalized;
        saveState();
        ctx.playSound?.('correct');
        showToast('90秒专属磨耳朵故事已生成 🎧');
        return;
      }
    }
    const fallback = buildOfflineStoryRadio(words, chunks, currentRadioTheme);
    ui.storyRadio = fallback;
    state.storyRadioCache[cacheKey] = fallback;
    saveState();
    showToast('已为你编织 90 秒磨耳朵故事（离线播音模式）');
  } catch {
    const fallback = buildOfflineStoryRadio(words, chunks, currentRadioTheme);
    ui.storyRadio = fallback;
    state.storyRadioCache[cacheKey] = fallback;
    saveState();
    showToast('AI 电台暂不可用，已切换至本地编织微故事');
  } finally {
    ui.storyRadioLoading = false;
    render();
  }
}

function playStorySentenceAt(ctx, idx) {
  if (!('speechSynthesis' in window)) {
    ctx.showToast('当前浏览器暂不支持语音朗读');
    return;
  }
  const story = ui.storyRadio;
  const sentences = story?.sentences || [];
  if (!sentences.length) return;

  const safeIdx = Math.max(0, Math.min(sentences.length - 1, idx));
  const mySession = ++radioSessionId;
  if (radioTimer) {
    clearTimeout(radioTimer);
    radioTimer = null;
  }

  ui.storyRadioPlaying = true;
  ui.storyRadioSentenceIdx = safeIdx;
  pendingRadioScrollIdx = safeIdx;
  ctx.render();

  speakText(sentences[safeIdx].en, {
    lang: getVoiceAccent(ctx.state),
    rate: Number(ui.storyRadioRate) || 1.0,
    onend: () => {
      if (mySession !== radioSessionId || !ui.storyRadioPlaying) return;
      const nextIdx = safeIdx + 1;
      if (nextIdx < sentences.length) {
        radioTimer = setTimeout(() => {
          if (mySession !== radioSessionId || !ui.storyRadioPlaying) return;
          playStorySentenceAt(ctx, nextIdx);
        }, 420);
      } else {
        ui.storyRadioPlaying = false;
        ui.storyRadioSentenceIdx = -1;
        recordTodayReview(20);
        ctx.saveState();
        ctx.playSound?.('correct');
        ctx.showToast('90秒磨耳朵故事收听完成！(+20 XP) 🎧');
        ctx.render();
      }
    },
    onerror: () => {
      if (mySession !== radioSessionId) return;
      ui.storyRadioPlaying = false;
      ctx.render();
    }
  });
}

function highlightTranscriptHtml(text, words, chunks) {
  let working = String(text || '');
  const placeholders = [];

  const replaceSafe = (regex, replacer) => {
    working = working.split(/(\uE000\d+\uE001)/g).map(seg => {
      if (seg.startsWith('\uE000')) return seg;
      return seg.replace(regex, replacer);
    }).join('');
  };

  // Highlight Chunks first (Emerald #10B981)
  const chunkPhrases = (chunks || [])
    .map(c => getChunkDisplay(c).replace(/\+.*$/, '').replace(/^be\s+/i, '').trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const cp of chunkPhrases) {
    replaceSafe(new RegExp(escapeRegExp(cp), 'gi'), (matched) => {
      const idx = placeholders.length;
      placeholders.push(
        `<span class="font-semibold" style="background:rgba(16,185,129,0.16); color:${PALETTE.emerald}; border-bottom:2px dashed ${PALETTE.emerald}; border-radius:6px; padding:1px 5px;">${esc(matched)}</span>`
      );
      return `\uE000${idx}\uE001`;
    });
  }

  // Highlight Target Words (Sky Cobalt #2563EB)
  const wordKeys = (words || [])
    .map(w => getWordDisplay(w).trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const wk of wordKeys) {
    replaceSafe(new RegExp(`\\b${escapeRegExp(wk)}[a-z]*\\b`, 'gi'), (matched) => {
      const idx = placeholders.length;
      placeholders.push(
        `<span class="font-bold" style="background:rgba(37,99,235,0.14); color:${PALETTE.cobalt}; border-bottom:2px solid ${PALETTE.cobalt}; border-radius:6px; padding:1px 5px;">${esc(matched)}</span>`
      );
      return `\uE000${idx}\uE001`;
    });
  }

  return esc(working).replace(/\uE000(\d+)\uE001/g, (_, idx) => placeholders[Number(idx)] || '');
}

// ============================================================================
// Public Contract: openSpeakingCoach
// ============================================================================

export function openSpeakingCoach(ctx, mode = 'roleplay') {
  // Ensure reader TTS/mic don't collide with speaking coach
  stopSpeaking();
  ui.shadowingActive = false;
  ui.micActiveIdx = -1;

  const safeMode = mode === 'radio' ? 'radio' : 'roleplay';
  ui.speakingMode = safeMode;
  ui.speakingOpen = true;
  ui.sheet = null;

  // Auto-select 3 target words + 2 target chunks if not yet populated
  if (!ui.speakingTargetWords?.length || !ui.speakingTargetChunks?.length) {
    const picked = pickSpeakingTargets(ctx.state, targetOffset);
    ui.speakingTargetWords = picked.targetWords;
    ui.speakingTargetChunks = picked.targetChunks;
  }

  if (!ui.speakingMessages?.length) {
    seedScenarioOpening(ui.speakingScenario || 'coffee_chat');
  }

  ctx.render();

  if (safeMode === 'radio') {
    ensureStoryRadio(ctx, false);
  }
}

// ============================================================================
// Rendering: Mode A (Roleplay) & Mode B (90s Story Radio)
// ============================================================================

function renderTargetChipsSection(targetWords, targetChunks, hitSets, interactive = true) {
  const totalCount = targetWords.length + targetChunks.length;
  const hitCount = hitSets.hitWords.size + hitSets.hitChunks.size;

  return `
    <div class="m-card p-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)]">
          <span style="color:${PALETTE.emerald};">${ICONS.sparkles}</span>
          <span>本轮目标词块（对话中用到即点亮）</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums"
            style="${hitCount > 0
              ? `background:rgba(16,185,129,0.16); color:${PALETTE.emerald};`
              : 'background:var(--content); color:var(--muted-foreground);'}">
            ${hitCount}/${totalCount}
          </span>
          ${interactive ? `
            <button type="button" data-action="speaking-refresh-targets"
              aria-label="换一组目标词"
              class="m-tap px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-semibold text-[var(--muted-foreground)] inline-flex items-center gap-1">
              ${ICONS.refresh}<span>换一组</span>
            </button>
          ` : ''}
        </div>
      </div>

      <div class="flex flex-wrap gap-1.5">
        ${targetWords.map(w => {
          const label = getWordDisplay(w);
          const isHit = hitSets.hitWords.has(label.toLowerCase());
          return `
            <button type="button" data-action="speaking-hint-target" data-kind="word" data-label="${esc(label)}"
              class="m-tap min-h-[34px] px-3 py-1 rounded-full text-xs font-bold font-mono inline-flex items-center gap-1 border transition-all"
              style="${isHit
                ? `background:${PALETTE.emerald}; color:#ffffff; border-color:${PALETTE.emerald}; box-shadow:0 3px 10px rgba(16,185,129,0.34);`
                : `background:rgba(37,99,235,0.10); color:${PALETTE.cobalt}; border-color:rgba(37,99,235,0.32);`}">
              ${isHit ? '<span>✓</span>' : ''}
              <span>${esc(label)}</span>
            </button>
          `;
        }).join('')}

        ${targetChunks.map(c => {
          const label = getChunkDisplay(c);
          const isHit = hitSets.hitChunks.has(label.toLowerCase());
          return `
            <button type="button" data-action="speaking-hint-target" data-kind="chunk" data-label="${esc(label)}"
              class="m-tap min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold font-mono inline-flex items-center gap-1 border transition-all"
              style="${isHit
                ? `background:${PALETTE.emerald}; color:#ffffff; border-color:${PALETTE.emerald}; box-shadow:0 3px 10px rgba(16,185,129,0.34);`
                : `background:rgba(16,185,129,0.10); color:${PALETTE.emerald}; border-color:rgba(16,185,129,0.34);`}">
              ${isHit ? '<span>✓</span>' : ''}
              <span>${esc(label)}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderRoleplayMode(ctx) {
  const targetWords = ui.speakingTargetWords || [];
  const targetChunks = ui.speakingTargetChunks || [];
  const hitSets = computeAllHitSets(ui.speakingMessages, targetWords, targetChunks);
  const scenario = getScenarioById(ui.speakingScenario);
  const quickPrompts = buildQuickStarterPrompts(scenario.id, targetWords, targetChunks);

  return `
    <div class="flex-1 flex flex-col min-h-0">
      <!-- Scrollable Upper Area -->
      <div id="speaking-chat-list" class="flex-1 overflow-y-auto px-4 pt-3 pb-44 space-y-3">

        <!-- Scenario Picker Pills -->
        <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5" role="group" aria-label="口语情景选择">
          ${SCENARIOS.map(sc => {
            const active = sc.id === scenario.id;
            return `
              <button type="button" data-action="speaking-scenario" data-scenario="${sc.id}"
                class="m-tap shrink-0 min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 border transition-all"
                style="${active
                  ? `background:${PALETTE.cobalt}; color:#ffffff; border-color:${PALETTE.cobalt}; box-shadow:0 4px 12px rgba(37,99,235,0.30);`
                  : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
                <span>${sc.icon}</span>
                <span>${sc.label}</span>
              </button>
            `;
          }).join('')}
        </div>

        <!-- Target Word & Chunk Chips -->
        ${renderTargetChipsSection(targetWords, targetChunks, hitSets, true)}

        <!-- Partner Info Ribbon -->
        <div class="flex items-center justify-between gap-2 px-1 text-xs text-[var(--muted-foreground)]">
          <span class="font-semibold text-[var(--foreground)]">${scenario.icon} ${esc(scenario.partner)}</span>
          <button type="button" data-action="speaking-clear-chat" class="m-tap text-xs font-semibold text-[var(--muted-foreground)] underline">重新开聊</button>
        </div>

        <!-- Chat Messages -->
        <div class="space-y-3">
          ${(ui.speakingMessages || []).map((msg, idx) => {
            if (msg.role === 'user') {
              return `
                <div class="flex flex-col items-end gap-1.5">
                  <div class="max-w-[86%] rounded-2xl rounded-tr-md px-4 py-3 text-sm leading-relaxed text-white shadow-sm"
                    style="background:linear-gradient(135deg, ${PALETTE.cobalt} 0%, ${PALETTE.indigo} 100%);">
                    ${esc(msg.text)}
                  </div>
                  ${msg.hits?.length ? `
                    <div class="flex flex-wrap justify-end gap-1">
                      ${msg.hits.map(h => `
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold"
                          style="background:rgba(16,185,129,0.16); color:${PALETTE.emerald};">
                          ✓ 命中 ${esc(h)}
                        </span>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              `;
            }

            return `
              <div class="flex flex-col items-start gap-2">
                <div class="max-w-[92%] m-card p-4 space-y-2.5">
                  <div class="text-sm leading-relaxed text-[var(--foreground)]">
                    ${highlightTranscriptHtml(msg.text, targetWords, targetChunks)}
                  </div>

                  ${msg.showZh && msg.zh ? `
                    <div class="pt-2 border-t border-[var(--card-border)] text-xs leading-relaxed text-[var(--muted-foreground)]">
                      ${esc(msg.zh)}
                    </div>
                  ` : ''}

                  <div class="flex items-center gap-2 pt-1">
                    <button type="button" data-action="speaking-play-msg" data-idx="${idx}"
                      aria-label="播放搭档语音"
                      class="m-tap min-h-[38px] px-3 py-1.5 rounded-full bg-[var(--content)] text-xs font-semibold text-[var(--foreground)] inline-flex items-center gap-1.5">
                      ${ICONS.volume}<span>听原音</span>
                    </button>
                    ${msg.zh ? `
                      <button type="button" data-action="speaking-toggle-zh" data-idx="${idx}"
                        class="m-tap min-h-[38px] px-3 py-1.5 rounded-full bg-[var(--content)] text-xs font-semibold text-[var(--muted-foreground)] inline-flex items-center gap-1">
                        ${ICONS.translate}<span>${msg.showZh ? '隐藏译文' : '中文译文'}</span>
                      </button>
                    ` : ''}
                  </div>
                </div>

                ${msg.coaching && (msg.coaching.praise || msg.coaching.tip || msg.coaching.upgraded) ? `
                  <div class="max-w-[92%] rounded-2xl p-3.5 border text-xs space-y-1.5"
                    style="background:rgba(245,158,11,0.08); border-color:rgba(245,158,11,0.32);">
                    <div class="font-bold flex items-center gap-1.5" style="color:${PALETTE.amber};">
                      ${ICONS.wand}<span>AI 口语教练点评</span>
                    </div>
                    ${msg.coaching.praise ? `<div class="text-[var(--foreground)] font-medium">✨ ${esc(msg.coaching.praise)}</div>` : ''}
                    ${msg.coaching.tip ? `<div class="text-[var(--muted-foreground)] leading-relaxed">${esc(msg.coaching.tip)}</div>` : ''}
                    ${msg.coaching.upgraded ? `
                      <div class="mt-1 p-2.5 rounded-xl bg-[var(--card)] border border-[var(--card-border)] text-xs text-[var(--foreground)] leading-relaxed">
                        <span class="font-bold" style="color:${PALETTE.emerald};">地道升级：</span>${esc(msg.coaching.upgraded)}
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}

          ${ui.speakingLoading ? `
            <div class="flex items-start">
              <div class="m-card px-4 py-3 inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">
                ${ICONS.loader}<span>${esc(scenario.partner)} 正在组织地道回复与口语点评…</span>
              </div>
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Fixed Bottom Quick Prompts + Voice/Text Input Dock -->
      <div class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-30 border-t border-[var(--border)] px-3.5 pt-2.5 pb-safe space-y-2"
        style="background:var(--glass-tab-bg); backdrop-filter:blur(20px); -webkit-backdrop-filter:blur(20px);">

        <!-- Quick Starter Suggestion Chips -->
        <div class="flex items-center gap-1.5 overflow-x-auto hide-scrollbar">
          <span class="text-xs font-bold text-[var(--muted-foreground)] shrink-0">灵感句：</span>
          ${quickPrompts.map(qp => `
            <button type="button" data-action="speaking-quick-prompt" data-text="${esc(qp)}"
              class="m-tap shrink-0 max-w-[260px] truncate px-3 py-1.5 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs font-medium text-[var(--foreground)]">
              ${esc(qp)}
            </button>
          `).join('')}
        </div>

        <!-- Mic + Input + Send Row (>= 44px touch targets) -->
        <div class="flex items-center gap-2">
          <button type="button" data-action="speaking-mic"
            aria-label="${ui.speakingListening ? '停止语音输入' : '语音输入'}"
            class="m-tap shrink-0 w-11 h-11 rounded-full flex items-center justify-center border transition-all ${ui.speakingListening ? 'animate-pulse' : ''}"
            style="${ui.speakingListening
              ? `background:${PALETTE.coral}; color:#ffffff; border-color:${PALETTE.coral}; box-shadow:0 4px 14px rgba(255,107,74,0.40);`
              : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
            ${ICONS.mic}
          </button>

          <input id="speaking-input" type="text" value="${esc(ui.speakingInput || '')}"
            placeholder="${ui.speakingListening ? '正在聆听你的英文表达…' : '说一句或输入英文，试着用上目标词…'}"
            class="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] text-sm text-[var(--foreground)]" />

          <button type="button" data-action="speaking-send"
            aria-label="发送回复"
            class="m-tap shrink-0 w-11 h-11 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shadow-sm">
            ${ICONS.send}
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderRadioMode(ctx) {
  const story = ui.storyRadio;
  const targetWords = ui.speakingTargetWords || [];
  const targetChunks = ui.speakingTargetChunks || [];
  const rate = Number(ui.storyRadioRate) || 1.0;
  const sentences = story?.sentences || [];
  const activeIdx = ui.storyRadioSentenceIdx;
  const progressPct = activeIdx >= 0 && sentences.length > 0
    ? Math.round(((activeIdx + 1) / sentences.length) * 100)
    : 0;

  return `
    <div class="flex-1 overflow-y-auto px-4 pt-3 pb-10 space-y-3.5">

      <!-- Theme Switcher Pills -->
      <div class="flex items-center gap-2 overflow-x-auto hide-scrollbar py-0.5">
        ${RADIO_THEMES.map(t => {
          const active = t.id === currentRadioTheme;
          return `
            <button type="button" data-action="story-radio-theme" data-theme="${t.id}"
              class="m-tap shrink-0 min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all"
              style="${active
                ? `background:${PALETTE.emerald}; color:#ffffff; border-color:${PALETTE.emerald};`
                : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
              ${esc(t.label)}
            </button>
          `;
        }).join('')}
      </div>

      ${ui.storyRadioLoading ? `
        <div class="m-card p-8 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-[var(--content)] mx-auto flex items-center justify-center" style="color:${PALETTE.emerald};">${ICONS.loader}</div>
          <div class="text-sm font-bold text-[var(--foreground)]">正在把你的难词与 Chunk 编织成 90 秒原声微故事…</div>
          <div class="text-xs text-[var(--muted-foreground)]">涵盖 ${targetWords.map(getWordDisplay).join(' · ')}</div>
        </div>
      ` : story ? `
        <!-- Album-Art Gradient Player Card -->
        <section class="rounded-[26px] p-5 text-white space-y-4 relative overflow-hidden"
          style="background:linear-gradient(135deg, #1E3A8A 0%, #2563EB 48%, #059669 100%); box-shadow:0 16px 34px -10px rgba(37,99,235,0.45);">
          <div class="flex items-start justify-between gap-3">
            <div class="space-y-1 min-w-0">
              <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/18 text-xs font-bold">
                ${ICONS.headphones}
                <span>LEXIROOT FM · ~${story.durationSec || 90}s</span>
              </div>
              <h2 class="text-lg font-extrabold leading-snug m-0 pt-1">${esc(story.title)}</h2>
              <p class="text-xs text-white/85 m-0">${esc(story.titleZh || '专属难词编织微故事')}</p>
            </div>
            <!-- Live Soundwave Visual -->
            <div class="w-12 h-12 rounded-2xl bg-white/16 flex items-end justify-center gap-1 p-2.5 shrink-0" aria-hidden="true">
              <span class="w-1 rounded-full bg-white transition-all ${ui.storyRadioPlaying ? 'animate-pulse h-6' : 'h-2.5'}"></span>
              <span class="w-1 rounded-full bg-white transition-all ${ui.storyRadioPlaying ? 'animate-pulse h-4' : 'h-4'}"></span>
              <span class="w-1 rounded-full bg-white transition-all ${ui.storyRadioPlaying ? 'animate-pulse h-7' : 'h-3'}"></span>
              <span class="w-1 rounded-full bg-white transition-all ${ui.storyRadioPlaying ? 'animate-pulse h-3' : 'h-2'}"></span>
            </div>
          </div>

          <!-- Embedded Target Pills -->
          <div class="flex flex-wrap gap-1.5">
            ${(story.words || []).map(w => `
              <span class="px-2.5 py-0.5 rounded-full bg-white/18 text-xs font-mono font-bold">${esc(w)}</span>
            `).join('')}
            ${(story.chunks || []).map(c => `
              <span class="px-2.5 py-0.5 rounded-full bg-emerald-400/25 border border-white/25 text-xs font-mono font-semibold">${esc(c)}</span>
            `).join('')}
          </div>

          <!-- Progress Bar -->
          <div class="space-y-1.5">
            <div class="h-1.5 w-full rounded-full bg-white/25 overflow-hidden">
              <div class="h-full rounded-full bg-white transition-all duration-300" style="width:${progressPct}%;"></div>
            </div>
            <div class="flex items-center justify-between text-xs text-white/85 font-mono tabular-nums">
              <span>${activeIdx >= 0 ? `第 ${activeIdx + 1} / ${sentences.length} 句` : `共 ${sentences.length} 句 · 点击任意句跳转`}</span>
              <span>${rate.toFixed(1)}x</span>
            </div>
          </div>

          <!-- Player Controls (>= 44px touch targets) -->
          <div class="flex items-center justify-between gap-2 pt-1">
            <!-- Speed Controls: 0.8x / 1.0x / 1.2x -->
            <div class="flex items-center gap-1 bg-black/20 p-1 rounded-2xl">
              ${RADIO_RATES.map(r => `
                <button type="button" data-action="story-radio-rate" data-rate="${r}"
                  class="m-tap min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-mono font-bold transition-all"
                  style="${rate === r ? 'background:#ffffff; color:#1E3A8A;' : 'color:rgba(255,255,255,0.88);'}">
                  ${r.toFixed(1)}x
                </button>
              `).join('')}
            </div>

            <div class="flex items-center gap-2">
              <button type="button" data-action="story-radio-toggle"
                aria-label="${ui.storyRadioPlaying ? '暂停电台' : '播放电台'}"
                class="m-tap w-12 h-12 rounded-full bg-white text-[#1E3A8A] flex items-center justify-center shadow-lg">
                ${ui.storyRadioPlaying ? ICONS.pause : ICONS.play}
              </button>
              <button type="button" data-action="story-radio-stop"
                aria-label="停止电台"
                class="m-tap min-h-[44px] px-3.5 py-2 rounded-full bg-white/20 text-white text-xs font-bold">
                停止
              </button>
            </div>
          </div>
        </section>

        <!-- Transcript Action Bar -->
        <div class="flex items-center justify-between gap-2">
          <button type="button" data-action="story-radio-toggle-zh"
            class="m-tap min-h-[44px] px-3.5 py-2 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-xs font-bold text-[var(--foreground)] inline-flex items-center gap-1.5">
            ${ICONS.translate}
            <span>${radioShowZh ? '双语赏析：开' : '双语赏析：关'}</span>
          </button>

          <button type="button" data-action="story-radio-generate"
            class="m-tap min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 border"
            style="background:rgba(37,99,235,0.10); border-color:rgba(37,99,235,0.30); color:${PALETTE.cobalt};">
            ${ICONS.sparkles}
            <span>换一个新故事</span>
          </button>
        </div>

        <!-- Sentence-by-Sentence Interactive Transcript -->
        <section class="m-card p-4 space-y-2.5">
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-[var(--card-border)] text-xs">
            <span class="font-bold text-[var(--foreground)]">精听文本 · 点任意句即刻跳转</span>
            <div class="flex items-center gap-2">
              <span class="font-semibold" style="color:${PALETTE.cobalt};">● 难词</span>
              <span class="font-semibold" style="color:${PALETTE.emerald};">● 语块</span>
            </div>
          </div>

          <div class="space-y-2.5">
            ${sentences.map((s, idx) => {
              const isPlayingThis = ui.storyRadioPlaying && activeIdx === idx;
              const isSelected = activeIdx === idx;
              return `
                <button type="button" id="story-radio-sent-${idx}" data-action="story-radio-jump" data-idx="${idx}"
                  class="m-tap w-full text-left rounded-2xl p-3.5 border transition-all space-y-1.5"
                  style="${isSelected
                    ? `background:rgba(37,99,235,0.09); border-color:${PALETTE.cobalt}; box-shadow:0 4px 14px rgba(37,99,235,0.12);`
                    : 'background:var(--background); border-color:var(--card-border);'}">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--content)] text-[var(--muted-foreground)] tabular-nums">${String(idx + 1).padStart(2, '0')}</span>
                    ${isPlayingThis ? `
                      <span class="inline-flex items-center gap-1 font-bold" style="color:${PALETTE.cobalt};">
                        <span class="w-2 h-2 rounded-full animate-pulse inline-block" style="background:${PALETTE.cobalt};"></span>
                        <span>正在播放…</span>
                      </span>
                    ` : `<span class="text-[var(--muted-foreground)] font-medium">点击播报</span>`}
                  </div>
                  <p class="m-0 text-[15.5px] leading-relaxed text-[var(--foreground)]">
                    ${highlightTranscriptHtml(s.en, story.words || targetWords, story.chunks || targetChunks)}
                  </p>
                  ${radioShowZh && s.zh ? `
                    <p class="m-0 text-xs leading-relaxed text-[var(--muted-foreground)] pt-1 border-t border-[var(--card-border)]">
                      ${esc(s.zh)}
                    </p>
                  ` : ''}
                </button>
              `;
            }).join('')}
          </div>
        </section>
      ` : `
        <div class="m-card p-6 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-[var(--content)] mx-auto flex items-center justify-center" style="color:${PALETTE.emerald};">${ICONS.headphones}</div>
          <div class="text-sm font-bold">定制你的 90 秒磨耳朵故事</div>
          <p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">将当前难词与地道 Chunk 编织成原汁原味英语小故事，碎片时间边听边巩固。</p>
          <button type="button" data-action="story-radio-generate"
            class="m-tap w-full min-h-[46px] py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.sparkles}<span>立即生成 90 秒故事</span>
          </button>
        </div>
      `}
    </div>
  `;
}

// ============================================================================
// Public Contract: renderSpeakingScreen, bindSpeakingEvents, handleSpeakingAction
// ============================================================================

export function renderSpeakingScreen(ctx) {
  if (!ui.speakingOpen) return '';

  const mode = ui.speakingMode === 'radio' ? 'radio' : 'roleplay';

  return `
    <div class="mobile-shell min-h-screen flex flex-col">
      <!-- Sticky Glass Top Header + Mode Switcher -->
      <header class="glass-header sticky top-0 z-30 px-4 py-2.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <button type="button" data-action="close-speaking" aria-label="返回主界面"
            class="m-tap w-11 h-11 rounded-full bg-[var(--card)] border border-[var(--border)] flex items-center justify-center text-[var(--foreground)]">
            ${ICONS.close}
          </button>
          <div class="text-center min-w-0">
            <h1 class="text-base font-extrabold tracking-tight m-0 truncate">${mode === 'roleplay' ? 'AI 情景口语实战' : '90秒磨耳朵电台'}</h1>
            <div class="text-xs text-[var(--muted-foreground)]">${ctx.aiStatus?.online ? `AI 实时陪练 (${esc(ctx.aiStatus.llmModel)})` : '离线陪练模式'}</div>
          </div>
          <div class="w-11 h-11 flex items-center justify-center">
            <span class="px-2 py-1 rounded-full text-xs font-bold"
              style="background:rgba(16,185,129,0.14); color:${PALETTE.emerald};">
              ${mode === 'roleplay' ? '🎙' : '🎧'}
            </span>
          </div>
        </div>

        <!-- Top Segmented Switcher: Roleplay vs 90s Story Radio -->
        <div class="ios-seg grid-cols-2" role="tablist" aria-label="口语模式切换">
          <button type="button" role="tab" aria-selected="${mode === 'roleplay'}"
            data-action="speaking-switch-mode" data-mode="roleplay" data-active="${mode === 'roleplay'}"
            class="ios-seg-btn min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-bold">
            <span>🎙 AI 口语实战</span>
          </button>
          <button type="button" role="tab" aria-selected="${mode === 'radio'}"
            data-action="speaking-switch-mode" data-mode="radio" data-active="${mode === 'radio'}"
            class="ios-seg-btn min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-bold">
            <span>🎧 90秒磨耳朵电台</span>
          </button>
        </div>
      </header>

      ${mode === 'roleplay' ? renderRoleplayMode(ctx) : renderRadioMode(ctx)}
    </div>
  `;
}

export function bindSpeakingEvents(ctx) {
  const input = document.getElementById('speaking-input');
  if (input) {
    input.addEventListener('input', (e) => {
      ui.speakingInput = e.target.value;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendRoleplayMessage(ctx);
      }
    });
  }

  if (pendingChatScroll) {
    pendingChatScroll = false;
    const chatList = document.getElementById('speaking-chat-list');
    if (chatList) {
      requestAnimationFrame(() => {
        chatList.scrollTop = chatList.scrollHeight;
      });
    }
  }

  if (pendingRadioScrollIdx !== null) {
    const el = document.getElementById(`story-radio-sent-${pendingRadioScrollIdx}`);
    pendingRadioScrollIdx = null;
    if (el) {
      requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }
}

export function handleSpeakingAction(act, el, ctx) {
  switch (act) {
    case 'close-speaking': {
      stopSpeakingMic();
      stopStoryRadio();
      ui.speakingOpen = false;
      ctx.render();
      return true;
    }

    case 'speaking-switch-mode': {
      const nextMode = el.dataset.mode === 'radio' ? 'radio' : 'roleplay';
      if (ui.speakingMode !== nextMode) {
        stopSpeakingMic();
        if (nextMode === 'roleplay') stopStoryRadio();
        ui.speakingMode = nextMode;
        ctx.playSound?.('tap');
        ctx.render();
        if (nextMode === 'radio') {
          ensureStoryRadio(ctx, false);
        }
      }
      return true;
    }

    case 'speaking-scenario': {
      const nextSc = el.dataset.scenario;
      if (nextSc && SCENARIOS.some(s => s.id === nextSc) && ui.speakingScenario !== nextSc) {
        stopSpeakingMic();
        ui.speakingScenario = nextSc;
        seedScenarioOpening(nextSc);
        ctx.playSound?.('tap');
        ctx.showToast(`已切换情景：${getScenarioById(nextSc).label}`);
        ctx.render();
      }
      return true;
    }

    case 'speaking-refresh-targets': {
      targetOffset += 1;
      const picked = pickSpeakingTargets(ctx.state, targetOffset);
      ui.speakingTargetWords = picked.targetWords;
      ui.speakingTargetChunks = picked.targetChunks;
      ctx.playSound?.('tap');
      ctx.showToast('已切换新一轮目标词与语块');
      ctx.render();
      return true;
    }

    case 'speaking-hint-target': {
      const kind = el.dataset.kind;
      const label = el.dataset.label || '';
      if (!label) return true;
      if (kind === 'word') {
        const w = ctx.state.deckWords?.[label] || ctx.state.wordsDb?.[label];
        speakText(label, { lang: getVoiceAccent(ctx.state) });
        ctx.showToast(w?.zh ? `${label}：${w.zh}${w.usage ? ` · ${w.usage}` : ''}` : `目标词：${label}`);
      } else {
        const c = Object.values(ctx.state.deckChunks || {}).find(x => x.phrase === label)
          || (ctx.state.chunksDb || []).find(x => x.phrase === label);
        speakText(c?.example || label, { lang: getVoiceAccent(ctx.state) });
        ctx.showToast(c?.zh ? `${label}：${c.zh}` : `目标语块：${label}`);
      }
      return true;
    }

    case 'speaking-mic': {
      toggleSpeakingVoiceInput(ctx);
      return true;
    }

    case 'speaking-send': {
      sendRoleplayMessage(ctx);
      return true;
    }

    case 'speaking-quick-prompt': {
      const text = el.dataset.text || '';
      if (text) {
        sendRoleplayMessage(ctx, text);
      }
      return true;
    }

    case 'speaking-play-msg': {
      const idx = Number(el.dataset.idx);
      const msg = ui.speakingMessages?.[idx];
      if (msg?.text) {
        speakText(msg.text, {
          lang: getVoiceAccent(ctx.state),
          rate: Number(ctx.state.settings.voiceRate) || 1.0
        });
      }
      return true;
    }

    case 'speaking-toggle-zh': {
      const idx = Number(el.dataset.idx);
      const msg = ui.speakingMessages?.[idx];
      if (msg) {
        msg.showZh = !msg.showZh;
        ctx.render();
      }
      return true;
    }

    case 'speaking-clear-chat': {
      stopSpeakingMic();
      seedScenarioOpening(ui.speakingScenario || 'coffee_chat');
      ctx.playSound?.('tap');
      ctx.showToast('已重置本情景对话');
      ctx.render();
      return true;
    }

    case 'story-radio-toggle': {
      if (ui.storyRadioPlaying) {
        radioSessionId++;
        if (radioTimer) {
          clearTimeout(radioTimer);
          radioTimer = null;
        }
        stopSpeaking();
        ui.storyRadioPlaying = false;
        ctx.render();
      } else {
        const startIdx = ui.storyRadioSentenceIdx >= 0 ? ui.storyRadioSentenceIdx : 0;
        playStorySentenceAt(ctx, startIdx);
      }
      return true;
    }

    case 'story-radio-stop': {
      stopStoryRadio();
      ctx.render();
      return true;
    }

    case 'story-radio-rate': {
      const nextRate = Number(el.dataset.rate);
      if (RADIO_RATES.includes(nextRate)) {
        ui.storyRadioRate = nextRate;
        ctx.playSound?.('tap');
        ctx.showToast(`电台语速：${nextRate.toFixed(1)}x`);
        if (ui.storyRadioPlaying && ui.storyRadioSentenceIdx >= 0) {
          playStorySentenceAt(ctx, ui.storyRadioSentenceIdx);
        } else {
          ctx.render();
        }
      }
      return true;
    }

    case 'story-radio-jump': {
      const idx = Number(el.dataset.idx);
      if (!Number.isNaN(idx)) {
        playStorySentenceAt(ctx, idx);
      }
      return true;
    }

    case 'story-radio-generate': {
      ctx.playSound?.('tap');
      ensureStoryRadio(ctx, true);
      return true;
    }

    case 'story-radio-theme': {
      const nextTheme = el.dataset.theme;
      if (nextTheme && RADIO_THEMES.some(t => t.id === nextTheme)) {
        currentRadioTheme = nextTheme;
        ctx.playSound?.('tap');
        ensureStoryRadio(ctx, false);
      }
      return true;
    }

    case 'story-radio-toggle-zh': {
      radioShowZh = !radioShowZh;
      ctx.playSound?.('tap');
      ctx.render();
      return true;
    }

    default:
      return false;
  }
}

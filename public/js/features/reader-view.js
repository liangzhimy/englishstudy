// Magazine-Grade Highlighter Reader, 1-Tap Bilingual Translation & Mic Pronunciation Shadowing (WT-3)
import { ICONS } from '../core/icons.js';
import { ui, esc, getPassageViewData, speakText, stopSpeaking } from '../core/store.js';

const RATE_STEPS = [0.75, 1.0, 1.2];
const LEVEL_RANK = { A1: 0, A2: 0, B1: 1, B2: 2, C1: 3, C2: 4 };
const FONT_STYLES = {
  sm: { size: '15px', lineHeight: '1.86' },
  md: { size: '17px', lineHeight: '1.94' },
  lg: { size: '19px', lineHeight: '2.04' }
};

// Magazine-grade highlighter palette (Sky Cobalt, Emerald, Honey Amber, Coral)
const PALETTE = {
  cobalt: '#2563EB',
  emerald: '#10B981',
  amber: '#F59E0B',
  coral: '#FF6B4A'
};

const OFFLINE_PATTERN_RULES = [
  {
    id: 'pat_far_from',
    test: /\bfar from\b[^.!?]+,/i,
    name: 'Far from + V-ing, Subject + Verb',
    tag: '先破后立',
    template: 'Far from [common myth], [Subject] actively [true insight].',
    why: '先干脆否定大众固有误解，再以强动词引出核心反论，常见于《经济学人》深度评论。',
    prompt: '用 Far from ... 写一句打破学习误区的观点句'
  },
  {
    id: 'pat_while_panacea',
    test: /\bwhile\b[^.!?]+,\s*[^.!?]+\bno panacea\b/i,
    name: 'While A can ..., it is no panacea for B',
    tag: '让步批判',
    template: 'While [new tool] can [local advantage], it is no panacea for [root deficit].',
    why: '先客观承认工具或方案的局部增益，再精准揭示其结构性局限，展现高阶思辨力。',
    prompt: '用 While ... no panacea for ... 评价某种 AI 工具或学习捷径'
  },
  {
    id: 'pat_only_rather_than',
    test: /\bonly\b[^.!?]+\brather than\b/i,
    name: 'X only [verb] Y rather than [solving it]',
    tag: '因果警示',
    template: '[Short-sighted delay] only [exacerbates problem] rather than [resolving root cause].',
    why: '以 only 与 rather than 构建强烈反差，一针见血指出治标不治本的反效果。',
    prompt: '用 ... only ... rather than ... 指出某种低效策略的弊端'
  },
  {
    id: 'pat_when_by_ing',
    test: /\bwhen\b[^.!?]+\bby\s+[a-z]+ing\b/i,
    name: 'When S + V by + V-ing, [implicit] becomes [explicit]',
    tag: '方法论升华',
    template: 'When [learners] [apply method] by [concrete action], [hidden link] becomes [clear mastery].',
    why: '条件从句嵌套 by + 动名词点明实操抓手，主句以对仗概念收束，逻辑紧凑有力。',
    prompt: '用 When ... by + V-ing, ... 总结一个让你豁然开朗的记忆策略'
  }
];

// Curated editorial translations for built-in passages (offline graceful fallback)
const BUILTIN_TRANSLATIONS = {
  p_cognition: {
    summary: '本文探讨了生成式算法激增时代下的认知困境：将过多思考外包给机器会削弱深度内省与记忆重构，唯有主动检索与扎实概念掌握才能构筑真正的认知耐力。',
    sentences: [
      '我们正身处一个生成式算法以前所未有的速度激增的时代。',
      '许多人认为这是一件好事。',
      '每天使用它们确实非常便捷。',
      '然而，认知科学家对于将过多思考任务外包给机器仍抱有矛盾心理。',
      '人类记忆远非一座被动的仓库，而是在每次费力提取时主动重构知识。',
      '持续不断的消息通知与算法信息流几乎无助于深度内省；相反，追逐即时便利往往以牺牲深度认知耐力为代价。',
      '智能工具固然能阐明复杂数据，但对于薄弱的概念掌握而言，它们绝非万能灵药。'
    ]
  },
  p_climate: {
    summary: '面对极端气候波动，沿海城市首当其冲；一味拖延只会加剧既有脆弱性，唯有投资高韧性电网与城市树冠生态才能切实缓解热浪冲击。',
    sentences: [
      '沿海城市往往首当其冲地承受极端气候波动的冲击。',
      '部分官员只是空谈问题，寄希望于它自行消失。',
      '然而，旷日持久的拖延只会加剧既有脆弱性，而无助于真正解决问题。',
      '投资高韧性电网基础设施与城市树冠层能够显著缓解极端热浪。'
    ]
  },
  p_habits: {
    summary: '在现代学习科学视野下，脱离语境的死记硬背早已过时；间隔重复与词根联想通过激活成人神经可塑性，架起短暂工作记忆通往长久掌握的桥梁。',
    sentences: [
      '脱离语境的机械死记硬背，在现代学习科学中显得格格不入。',
      '我过去常常每天早晨背单词表，到了晚上却忘得一干二净。',
      '间隔重复立足于一项核心发现：费力提取能够激活成人神经可塑性，弥合短暂工作记忆与持久掌握之间的鸿沟。',
      '当读者通过追溯共享拉丁词根将陌生词汇置于更宏阔的视角中时，隐蔽的联系便豁然明朗。'
    ]
  }
};

let shadowSessionId = 0;
let shadowTimer = null;
let pendingScrollIdx = null;
let lastRenderedPassageId = null;
let activeRecognition = null;
let activeMicSessionId = 0;

function clearShadowTimer() {
  if (shadowTimer) {
    clearTimeout(shadowTimer);
    shadowTimer = null;
  }
}

function stopMicRecognition() {
  activeMicSessionId++;
  if (activeRecognition) {
    try { activeRecognition.onresult = null; } catch {}
    try { activeRecognition.onerror = null; } catch {}
    try { activeRecognition.onend = null; } catch {}
    try { activeRecognition.abort(); } catch {}
    activeRecognition = null;
  }
  ui.micActiveIdx = -1;
}

export function stopShadowing() {
  shadowSessionId++;
  clearShadowTimer();
  stopMicRecognition();
  stopSpeaking();
  ui.shadowingActive = false;
  ui.shadowingIdx = -1;
  pendingScrollIdx = null;
}

function pauseShadowing() {
  shadowSessionId++;
  clearShadowTimer();
  stopSpeaking();
  ui.shadowingActive = false;
}

function getActivePassage(state) {
  return state.passages.find(p => p.id === ui.activePassageId) || state.passages[0] || null;
}

function getVoiceRate(state) {
  const r = Number(state.settings.voiceRate);
  return RATE_STEPS.includes(r) ? r : 1.0;
}

function getVoiceAccent(state) {
  return state.settings.voiceAccent === 'en-GB' ? 'en-GB' : 'en-US';
}

function getFontSizeKey(state) {
  const fs = state.settings.fontSize;
  return FONT_STYLES[fs] ? fs : 'md';
}

function getThreshold(state) {
  const th = state.settings.difficultyThreshold;
  return (th === 'B1' || th === 'B2' || th === 'C1') ? th : 'B2';
}

function meetsThreshold(wordObj, threshold) {
  const minRank = LEVEL_RANK[threshold] ?? 2;
  const wRank = LEVEL_RANK[String(wordObj?.level || 'C1').toUpperCase()] ?? 3;
  return wRank >= minRank;
}

function extractPatterns(passage, analysis) {
  if (analysis.patterns && analysis.patterns.length > 0) return analysis.patterns;
  const matched = [];
  const seen = new Set();
  for (const s of analysis.sentences) {
    for (const rule of OFFLINE_PATTERN_RULES) {
      if (!seen.has(rule.id) && rule.test.test(s.text)) {
        seen.add(rule.id);
        matched.push({
          id: `${rule.id}_${passage.id}`,
          name: rule.name,
          tag: rule.tag,
          template: rule.template,
          why: rule.why,
          prompt: rule.prompt,
          sourceSentence: s.text
        });
      }
    }
  }
  return matched;
}

function getReaderModel(state) {
  const passage = getActivePassage(state);
  if (!passage) {
    return { passage: null, analysis: null, filteredWords: [], allowedWordKeys: new Set(), lowCount: 0, playable: [], patterns: [], wordCount: 0, patternSentenceMap: new Map() };
  }
  const analysis = getPassageViewData(passage);
  const threshold = getThreshold(state);
  const filteredWords = analysis.words.filter(w => meetsThreshold(w, threshold));
  const allowedWordKeys = new Set(filteredWords.map(w => w.word));
  const patterns = extractPatterns(passage, analysis);

  // Map sentence index -> matched high-value pattern for Amber magazine highlight
  const patternSentenceMap = new Map();
  analysis.sentences.forEach((s) => {
    const found = patterns.find(p =>
      (p.sourceSentence && s.text.toLowerCase().includes(p.sourceSentence.slice(0, 28).toLowerCase())) ||
      OFFLINE_PATTERN_RULES.some(r => r.name === p.name && r.test.test(s.text))
    );
    if (found) patternSentenceMap.set(s.idx, found);
  });

  const sentences = analysis.sentences.map(s => {
    const activeWords = s.words.filter(sw => allowedWordKeys.has(sw.key));
    const hasPattern = patternSentenceMap.has(s.idx);
    const computedLow = analysis.isAI
      ? (s.isLowValue && activeWords.length === 0 && s.chunks.length === 0 && !hasPattern)
      : (activeWords.length === 0 && s.chunks.length === 0 && !hasPattern);
    return { ...s, activeWords, hasPattern, matchedPattern: patternSentenceMap.get(s.idx) || null, effectiveLow: computedLow };
  });

  const lowCount = sentences.filter(s => s.effectiveLow).length;
  const visible = ui.readerHideLow ? sentences.filter(s => !s.effectiveLow) : sentences;
  const playable = visible.length ? visible : sentences;
  const wordCount = (passage.text || '').trim().split(/\s+/).filter(Boolean).length;

  return {
    passage,
    analysis: { ...analysis, sentences },
    filteredWords,
    allowedWordKeys,
    lowCount,
    playable,
    patterns,
    wordCount,
    patternSentenceMap
  };
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceOnceOutsidePlaceholders(str, regex, replacer) {
  let done = false;
  return str.split(/(\uE000\d+\uE001)/g).map(seg => {
    if (done || seg.startsWith('\uE000')) return seg;
    return seg.replace(regex, (...args) => {
      if (done) return args[0];
      done = true;
      return replacer(...args);
    });
  }).join('');
}

function highlightSentenceHtml(sentObj, deckWords, deckChunks) {
  let working = sentObj.text || '';
  const placeholders = [];

  // 1. Highlight Chunks first (Emerald #10B981) using private-use placeholders
  const uniqueChunks = [];
  const seenChunkKeys = new Set();
  for (const ch of (sentObj.chunks || [])) {
    const matchText = (ch.match || ch.chunk?.matchedText || ch.chunk?.phrase || '').trim();
    if (!matchText) continue;
    const dedupe = `${ch.id}:${matchText.toLowerCase()}`;
    if (seenChunkKeys.has(dedupe)) continue;
    seenChunkKeys.add(dedupe);
    uniqueChunks.push({ id: ch.id, match: matchText });
  }
  uniqueChunks.sort((a, b) => b.match.length - a.match.length);

  for (const ch of uniqueChunks) {
    const re = new RegExp(escapeRegExp(ch.match), 'i');
    working = replaceOnceOutsidePlaceholders(working, re, (matched) => {
      const idx = placeholders.length;
      const inDeck = Boolean(deckChunks[ch.id]);
      placeholders.push(
        `<span class="hl-chunk${inDeck ? ' font-semibold' : ''}" data-action="open-chunk" data-id="${esc(ch.id)}" style="background:rgba(16,185,129,0.14); border-bottom:2px dashed ${PALETTE.emerald}; border-radius:7px; padding:1px 6px;">${esc(matched)}</span>`
      );
      return `\uE000${idx}\uE001`;
    });
  }

  // 2. Highlight Target Hard Words (Sky Cobalt #2563EB) outside chunk placeholders
  const uniqueWords = [];
  const seenWordTokens = new Set();
  for (const sw of (sentObj.activeWords || sentObj.words || [])) {
    const tok = (sw.token || sw.key || '').trim();
    if (!tok) continue;
    const dedupe = tok.toLowerCase();
    if (seenWordTokens.has(dedupe)) continue;
    seenWordTokens.add(dedupe);
    uniqueWords.push({ token: tok, key: sw.key });
  }
  uniqueWords.sort((a, b) => b.token.length - a.token.length);

  for (const sw of uniqueWords) {
    const re = new RegExp(`\\b${escapeRegExp(sw.token)}\\b`, 'i');
    working = replaceOnceOutsidePlaceholders(working, re, (matched) => {
      const idx = placeholders.length;
      const inDeck = Boolean(deckWords[sw.key]);
      placeholders.push(
        `<span class="hl-word${inDeck ? ' font-semibold' : ''}" data-action="open-word" data-word="${esc(sw.key)}" style="background:rgba(37,99,235,0.13); border-bottom:2px solid ${PALETTE.cobalt}; border-radius:7px; padding:1px 6px;">${esc(matched)}</span>`
      );
      return `\uE000${idx}\uE001`;
    });
  }

  // 3. Highlight high-value structural cue words in Honey Amber (#F59E0B) if sentence has a pattern
  if (sentObj.hasPattern) {
    const cuePatterns = [/\bFar from\b/i, /\bno panacea\b/i, /\brather than\b/i, /\bWhile\b/i];
    for (const cueRe of cuePatterns) {
      working = replaceOnceOutsidePlaceholders(working, cueRe, (matched) => {
        const idx = placeholders.length;
        placeholders.push(
          `<span style="background:rgba(245,158,11,0.16); border-bottom:2px solid ${PALETTE.amber}; border-radius:7px; padding:1px 6px; font-weight:600;">${esc(matched)}</span>`
        );
        return `\uE000${idx}\uE001`;
      });
    }
  }

  // 4. Escape remaining plain text and restore placeholders
  return esc(working).replace(/\uE000(\d+)\uE001/g, (_, idx) => placeholders[Number(idx)] || '');
}

function formatTemplateHtml(template) {
  return esc(template || '').replace(
    /\[([^\]]+)\]/g,
    `<span class="px-1.5 py-0.5 rounded-md font-semibold" style="background:rgba(245,158,11,0.16); color:${PALETTE.amber};">[$1]</span>`
  );
}

// ============================================================================
// Pronunciation Word-by-Word Comparison Engine (Web Speech Recognition)
// ============================================================================

function cleanTokenForCompare(word) {
  return String(word || '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
}

function editDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function wordsApproximatelyMatch(targetClean, spokenClean) {
  if (!targetClean || !spokenClean) return false;
  if (targetClean === spokenClean) return true;
  if (targetClean.replace(/'/g, '') === spokenClean.replace(/'/g, '')) return true;
  if (targetClean.length >= 5 && editDistance(targetClean, spokenClean) <= 1) return true;
  if (targetClean.length >= 8 && editDistance(targetClean, spokenClean) <= 2) return true;
  return false;
}

function evaluatePronunciation(targetSentence, spokenTranscript) {
  const rawTokens = String(targetSentence || '').trim().split(/\s+/).filter(Boolean);
  const targetClean = rawTokens.map(cleanTokenForCompare);
  const spokenClean = String(spokenTranscript || '')
    .trim()
    .split(/\s+/)
    .map(cleanTokenForCompare)
    .filter(Boolean);

  const n = targetClean.length;
  const m = spokenClean.length;

  // LCS alignment so one skipped word doesn't desync subsequent matched words
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (targetClean[i] && wordsApproximatelyMatch(targetClean[i], spokenClean[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const matchedFlags = new Array(n).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (targetClean[i] && wordsApproximatelyMatch(targetClean[i], spokenClean[j])) {
      matchedFlags[i] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  let totalScoreable = 0;
  let matchedCount = 0;
  const wordResults = rawTokens.map((raw, idx) => {
    const clean = targetClean[idx];
    const scoreable = Boolean(clean);
    if (scoreable) totalScoreable++;
    const matched = scoreable ? matchedFlags[idx] : true;
    if (scoreable && matched) matchedCount++;
    return { raw, matched, scoreable };
  });

  const score = totalScoreable > 0 ? Math.round((matchedCount / totalScoreable) * 100) : 0;
  return {
    score,
    matchedCount,
    totalCount: totalScoreable,
    transcript: String(spokenTranscript || '').trim(),
    wordResults
  };
}

function getMicScoreEntry(passageId, sentIdx) {
  const key = `${passageId}:${sentIdx}`;
  const raw = ui.micScores ? ui.micScores[key] : null;
  if (raw == null) return null;
  if (typeof raw === 'number') {
    return { score: raw, transcript: '', wordResults: [], matchedCount: 0, totalCount: 0 };
  }
  return raw;
}

function startSentenceMicShadowing(ctx, targetIdx) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    ctx.showToast('当前浏览器暂不支持麦克风语音评分，建议使用 Chrome / Edge / Safari');
    return;
  }

  // Toggle off if already recording this sentence
  if (ui.micActiveIdx === targetIdx && activeRecognition) {
    stopMicRecognition();
    ctx.showToast('已停止麦克风跟读');
    ctx.render();
    return;
  }

  const model = getReaderModel(ctx.state);
  if (!model.passage || !model.analysis) return;
  const sent = model.analysis.sentences.find(s => s.idx === targetIdx);
  if (!sent) return;

  // Cleanly stop any TTS playback or previous mic session
  pauseShadowing();
  stopMicRecognition();

  const passageId = model.passage.id;
  const scoreKey = `${passageId}:${sent.idx}`;
  const myMicSession = ++activeMicSessionId;

  let recognition;
  try {
    recognition = new SpeechRec();
  } catch {
    ctx.showToast('无法初始化麦克风语音识别，请检查浏览器权限');
    return;
  }

  recognition.lang = getVoiceAccent(ctx.state);
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  activeRecognition = recognition;
  ui.micActiveIdx = sent.idx;
  ui.micTranscript = '';
  ctx.playSound?.('tap');
  ctx.render();

  let latestTranscript = '';
  let finalized = false;

  const commitScore = (finalTranscript) => {
    if (finalized) return;
    finalized = true;
    const cleanText = String(finalTranscript || '').trim();
    if (!cleanText) return;
    const evalRes = evaluatePronunciation(sent.text, cleanText);
    ui.micScores[scoreKey] = evalRes;
    if (evalRes.score >= 80) {
      ctx.playSound?.('correct');
      ctx.showToast(`发音清晰！本句准确度 ${evalRes.score} 分 🎉`);
    } else if (evalRes.score >= 60) {
      ctx.playSound?.('tap');
      ctx.showToast(`不错哦！准确度 ${evalRes.score} 分 · 重点再练橙色标出词`);
    } else {
      ctx.showToast(`本句准确度 ${evalRes.score} 分 · 先听示范原音再慢速跟读`);
    }
  };

  recognition.onresult = (event) => {
    if (myMicSession !== activeMicSessionId) return;
    let combined = '';
    let hasFinal = false;
    for (let k = 0; k < event.results.length; k++) {
      combined += (event.results[k][0]?.transcript || '') + ' ';
      if (event.results[k].isFinal) hasFinal = true;
    }
    latestTranscript = combined.trim();
    ui.micTranscript = latestTranscript;

    if (latestTranscript) {
      ui.micScores[scoreKey] = evaluatePronunciation(sent.text, latestTranscript);
    }
    if (hasFinal && latestTranscript) {
      commitScore(latestTranscript);
    }
    ctx.render();
  };

  recognition.onerror = (event) => {
    if (myMicSession !== activeMicSessionId) return;
    const code = event?.error || '';
    stopMicRecognition();
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      ctx.showToast('请允许浏览器访问麦克风权限以开启跟读评分');
    } else if (code === 'no-speech') {
      ctx.showToast('未检测到人声，请靠近麦克风清晰朗读');
    } else if (code !== 'aborted') {
      ctx.showToast('语音识别暂时中断，请再点一次麦克风重试');
    }
    ctx.render();
  };

  recognition.onend = () => {
    if (myMicSession !== activeMicSessionId) return;
    if (latestTranscript && !finalized) {
      commitScore(latestTranscript);
    }
    activeRecognition = null;
    ui.micActiveIdx = -1;
    ctx.render();
  };

  try {
    recognition.start();
  } catch {
    stopMicRecognition();
    ctx.showToast('麦克风启动失败，请确认页面拥有录音权限');
    ctx.render();
  }
}

// ============================================================================
// 1-Tap Bilingual Sentence-by-Sentence Translation
// ============================================================================

function normalizeTranslationResponse(res, sentenceCount) {
  if (!res || typeof res !== 'object') return null;

  let list = [];
  if (Array.isArray(res.translations)) {
    list = res.translations.map(item => (typeof item === 'string' ? item : (item?.zh || item?.translation || item?.text || '')));
  } else if (Array.isArray(res.sentences)) {
    list = res.sentences.map(item => (typeof item === 'string' ? item : (item?.zh || item?.translation || item?.cn || '')));
  } else if (Array.isArray(res.items)) {
    list = res.items.map(item => (typeof item === 'string' ? item : (item?.zh || item?.translation || '')));
  }

  const cleaned = list.map(s => String(s || '').trim());
  if (!cleaned.some(Boolean)) return null;

  while (cleaned.length < sentenceCount) cleaned.push('');
  return {
    summary: String(res.summary || res.editorialSummary || res.overview || '').trim(),
    titleZh: String(res.titleZh || res.title_zh || '').trim(),
    sentences: cleaned,
    source: 'ai',
    updatedAt: Date.now()
  };
}

function buildOfflineTranslationFallback(passage, analysis, state) {
  const builtin = BUILTIN_TRANSLATIONS[passage.id];
  if (builtin && builtin.sentences.length === analysis.sentences.length) {
    return {
      summary: builtin.summary,
      titleZh: passage.title,
      sentences: builtin.sentences,
      source: 'builtin',
      updatedAt: Date.now()
    };
  }

  const glosses = analysis.sentences.map((s) => {
    const hints = [];
    (s.words || []).slice(0, 3).forEach(sw => {
      const w = state.deckWords[sw.key] || state.wordsDb[sw.key];
      if (w?.zh) hints.push(`${w.word}（${w.zh.split('；')[0]}）`);
    });
    (s.chunks || []).slice(0, 2).forEach(ch => {
      const c = ch.chunk || state.deckChunks[ch.id];
      if (c?.zh) hints.push(`${c.phrase}（${c.zh.split('；')[0]}）`);
    });
    if (hints.length > 0) {
      return `离线核心词义提示：${hints.join(' · ')}`;
    }
    return '当前处于离线模式，连接 AI 后端后点「刷新译文」即可获取本句地道精译。';
  });

  return {
    summary: '当前为离线词根直译提示模式；接入 AI 后端后可一键生成《经济学人》杂志级全文双语精译与主旨导读。',
    titleZh: '',
    sentences: glosses,
    source: 'offline',
    updatedAt: Date.now()
  };
}

async function ensurePassageTranslation(ctx, forceRefresh = false) {
  const { state, saveState, showToast, render } = ctx;
  const model = getReaderModel(state);
  if (!model.passage || !model.analysis) return;

  const { passage, analysis } = model;
  if (!state.passageTranslations || typeof state.passageTranslations !== 'object') {
    state.passageTranslations = {};
  }

  const cached = state.passageTranslations[passage.id];
  if (!forceRefresh && cached && Array.isArray(cached.sentences) && cached.sentences.length === analysis.sentences.length && cached.source !== 'offline') {
    return;
  }

  ui.readerTranslating = true;
  render();

  try {
    if (ctx.aiStatus?.online && typeof ctx.translatePassage === 'function') {
      const res = await ctx.translatePassage({
        passageId: passage.id,
        title: passage.title,
        sentences: analysis.sentences.map(s => s.text)
      });
      const normalized = normalizeTranslationResponse(res, analysis.sentences.length);
      if (normalized) {
        state.passageTranslations[passage.id] = normalized;
        saveState();
        ctx.playSound?.('correct');
        showToast('双语逐句精译已生成并缓存');
        return;
      }
    }
    const fallback = buildOfflineTranslationFallback(passage, analysis, state);
    state.passageTranslations[passage.id] = fallback;
    saveState();
    showToast(fallback.source === 'builtin' ? '已载入内置编辑级双语精译' : '当前离线：已显示关键词义双语提示');
  } catch {
    const fallback = buildOfflineTranslationFallback(passage, analysis, state);
    state.passageTranslations[passage.id] = fallback;
    saveState();
    showToast(fallback.source === 'builtin' ? '已自动切换至内置双语精译' : '翻译接口暂不可用，已提供离线词义提示');
  } finally {
    ui.readerTranslating = false;
    render();
  }
}

// ============================================================================
// TTS Sentence Shadowing Playback
// ============================================================================

function speakSentenceAt(ctx, targetIdx, shouldScroll = true) {
  if (!('speechSynthesis' in window)) {
    ctx.showToast('当前浏览器暂不支持语音跟读');
    return;
  }
  const model = getReaderModel(ctx.state);
  const { playable } = model;
  if (!playable.length) return;

  stopMicRecognition();
  const target = playable.find(s => s.idx === targetIdx) || playable[0];
  const mySession = ++shadowSessionId;
  clearShadowTimer();

  ui.shadowingActive = true;
  ui.shadowingIdx = target.idx;
  if (shouldScroll) pendingScrollIdx = target.idx;
  ctx.render();

  speakText(target.text, {
    lang: getVoiceAccent(ctx.state),
    rate: getVoiceRate(ctx.state),
    onend: () => {
      if (mySession !== shadowSessionId || !ui.shadowingActive) return;
      if (ui.shadowingLoop) {
        shadowTimer = setTimeout(() => {
          if (mySession !== shadowSessionId || !ui.shadowingActive) return;
          speakSentenceAt(ctx, target.idx, false);
        }, 620);
        return;
      }
      const latestPlayable = getReaderModel(ctx.state).playable;
      const pos = latestPlayable.findIndex(s => s.idx === target.idx);
      const nextSent = pos >= 0 ? latestPlayable[pos + 1] : null;
      if (nextSent) {
        shadowTimer = setTimeout(() => {
          if (mySession !== shadowSessionId || !ui.shadowingActive) return;
          speakSentenceAt(ctx, nextSent.idx, true);
        }, 420);
      } else {
        ui.shadowingActive = false;
        ui.shadowingIdx = -1;
        ctx.playSound?.('correct');
        ctx.showToast('全文逐句跟读完成！');
        ctx.render();
      }
    },
    onerror: () => {
      if (mySession !== shadowSessionId) return;
      ui.shadowingActive = false;
      ctx.render();
    }
  });
}

// ============================================================================
// Rendering Helpers
// ============================================================================

function renderMicFeedbackStrip(sentIdx, scoreEntry, isRecordingThis) {
  if (!isRecordingThis && !scoreEntry) return '';

  if (isRecordingThis && (!scoreEntry || !scoreEntry.wordResults?.length)) {
    return `
      <div class="mt-2.5 rounded-xl px-3 py-2.5 border text-xs space-y-1.5"
        style="background:rgba(255,107,74,0.08); border-color:rgba(255,107,74,0.35);">
        <div class="flex items-center justify-between gap-2 font-bold" style="color:${PALETTE.coral};">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full animate-pulse inline-block" style="background:${PALETTE.coral};"></span>
            <span>正在聆听你的朗读… 请完整念出本句</span>
          </span>
          <span class="text-xs font-mono">REC</span>
        </div>
        ${ui.micTranscript ? `<div class="text-xs text-[var(--foreground)] italic">“${esc(ui.micTranscript)}”</div>` : ''}
      </div>
    `;
  }

  const score = scoreEntry?.score ?? 0;
  const passed = score >= 80;
  const accentColor = isRecordingThis ? PALETTE.coral : (passed ? PALETTE.emerald : PALETTE.coral);
  const bgTint = isRecordingThis
    ? 'rgba(255,107,74,0.08)'
    : passed
      ? 'rgba(16,185,129,0.09)'
      : 'rgba(255,107,74,0.08)';
  const borderTint = isRecordingThis
    ? 'rgba(255,107,74,0.35)'
    : passed
      ? 'rgba(16,185,129,0.34)'
      : 'rgba(255,107,74,0.34)';

  return `
    <div class="mt-2.5 rounded-xl px-3 py-2.5 border text-xs space-y-2"
      style="background:${bgTint}; border-color:${borderTint};">
      <div class="flex items-center justify-between gap-2">
        <span class="font-bold inline-flex items-center gap-1.5" style="color:${accentColor};">
          ${isRecordingThis
            ? `<span class="w-2 h-2 rounded-full animate-pulse inline-block" style="background:${PALETTE.coral};"></span><span>实时跟读比对中…</span>`
            : `<span>${passed ? '✓ 发音达标' : '继续打磨'}</span><span>· 准确度 ${score} 分</span>`}
        </span>
        <div class="flex items-center gap-2">
          ${scoreEntry.totalCount > 0 ? `<span class="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">${scoreEntry.matchedCount}/${scoreEntry.totalCount} 词</span>` : ''}
          ${!isRecordingThis ? `
            <button type="button" data-action="shadow-mic-clear" data-idx="${sentIdx}"
              class="text-xs font-semibold text-[var(--muted-foreground)] underline">收起</button>
          ` : ''}
        </div>
      </div>

      ${scoreEntry.wordResults?.length ? `
        <div class="flex flex-wrap gap-1 leading-relaxed">
          ${scoreEntry.wordResults.map(wr => `
            <span class="px-1.5 py-0.5 rounded-md font-medium text-xs"
              style="${wr.matched
                ? `background:rgba(16,185,129,0.16); color:${PALETTE.emerald};`
                : `background:rgba(255,107,74,0.16); color:${PALETTE.coral};`}">
              ${esc(wr.raw)}
            </span>
          `).join('')}
        </div>
      ` : ''}

      ${scoreEntry.transcript ? `
        <div class="text-xs text-[var(--muted-foreground)] leading-relaxed">
          识别内容：<span class="text-[var(--foreground)]">“${esc(scoreEntry.transcript)}”</span>
        </div>
      ` : ''}
    </div>
  `;
}

function buildSentenceBlocks(passage, sentences, state, fontStyle, translationData) {
  const blocks = [];
  let hiddenRun = 0;

  const flushHiddenRun = () => {
    if (hiddenRun <= 0) return;
    blocks.push(`
      <button type="button" data-action="reader-toggle-low"
        class="m-tap w-full min-h-[44px] py-2 px-3.5 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--content)]/65 text-xs font-semibold text-[var(--muted-foreground)] flex items-center justify-center gap-1.5">
        ${ICONS.eyeOff}
        <span>已折叠 ${hiddenRun} 句基础过渡句 · 点击展开</span>
      </button>
    `);
    hiddenRun = 0;
  };

  for (const s of sentences) {
    if (ui.readerHideLow && s.effectiveLow) {
      hiddenRun++;
      continue;
    }
    flushHiddenRun();

    const isCurrent = ui.shadowingIdx === s.idx;
    const isSpeakingThis = ui.shadowingActive && isCurrent;
    const isRecordingThis = ui.micActiveIdx === s.idx;
    const scoreEntry = getMicScoreEntry(passage.id, s.idx);
    const html = highlightSentenceHtml(s, state.deckWords, state.deckChunks);
    const zhText = translationData?.sentences?.[s.idx] || '';

    const activeStyle = isRecordingThis
      ? `background:rgba(255,107,74,0.06); border-left:3.5px solid ${PALETTE.coral}; box-shadow:0 4px 14px rgba(255,107,74,0.10);`
      : isCurrent
        ? `background:color-mix(in srgb, ${PALETTE.cobalt} 9%, var(--card)); border-left:3.5px solid ${PALETTE.cobalt}; box-shadow:0 4px 14px rgba(37,99,235,0.10);`
        : s.hasPattern
          ? `background:rgba(245,158,11,0.045); border-left:3.5px solid ${PALETTE.amber};`
          : 'border-left:3.5px solid transparent;';

    const seqNum = String(s.idx + 1).padStart(2, '0');

    blocks.push(`
      <div id="reader-sent-${s.idx}" data-sent-idx="${s.idx}"
        class="group relative rounded-2xl px-3.5 py-3 -mx-2 transition-all duration-200 ${isCurrent ? 'shadow-active' : ''} ${s.effectiveLow ? 'opacity-75' : ''}"
        style="${activeStyle}">

        <!-- Top Micro-Meta Row (Index + Pattern Tag + Score Pill + Audio/Mic Actions) -->
        <div class="flex items-center justify-between gap-2 mb-1.5">
          <div class="flex items-center gap-1.5 flex-wrap min-w-0">
            <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-[var(--content)] text-[var(--muted-foreground)] tabular-nums">${seqNum}</span>
            ${s.matchedPattern ? `
              <span class="px-2 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1"
                style="background:rgba(245,158,11,0.16); color:${PALETTE.amber};">
                ✦ ${esc(s.matchedPattern.tag || '高分句型')}
              </span>
            ` : ''}
            ${isSpeakingThis ? `
              <span class="inline-flex items-center gap-1 text-xs font-bold" style="color:${PALETTE.cobalt};">
                <span class="w-1.5 h-1.5 rounded-full animate-pulse inline-block" style="background:${PALETTE.cobalt};"></span>
                <span>${ui.shadowingLoop ? '单句循环中' : '朗读中'}</span>
              </span>
            ` : s.effectiveLow ? `
              <span class="text-xs font-medium text-[var(--muted-foreground)]">基础过渡句</span>
            ` : ''}
            ${scoreEntry && !isRecordingThis ? `
              <span class="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums"
                style="${scoreEntry.score >= 80
                  ? `background:rgba(16,185,129,0.15); color:${PALETTE.emerald};`
                  : `background:rgba(255,107,74,0.15); color:${PALETTE.coral};`}">
                🎙 ${scoreEntry.score}分
              </span>
            ` : ''}
          </div>

          <!-- Per-Sentence Speaker + Mic Shadowing Buttons (>= 44px touch target) -->
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-action="shadow-jump" data-idx="${s.idx}"
              aria-label="朗读第 ${s.idx + 1} 句"
              class="m-tap w-11 h-11 rounded-full flex items-center justify-center transition-colors border"
              style="${isSpeakingThis
                ? `background:${PALETTE.cobalt}; color:#ffffff; border-color:${PALETTE.cobalt};`
                : isCurrent
                  ? `background:rgba(37,99,235,0.14); color:${PALETTE.cobalt}; border-color:rgba(37,99,235,0.35);`
                  : 'background:var(--content); color:var(--foreground); border-color:var(--card-border);'}">
              ${isSpeakingThis ? ICONS.pause : ICONS.volume}
            </button>
            <button type="button" data-action="shadow-mic" data-idx="${s.idx}"
              aria-label="麦克风跟读评分第 ${s.idx + 1} 句"
              class="m-tap w-11 h-11 rounded-full flex items-center justify-center transition-colors border ${isRecordingThis ? 'animate-pulse' : ''}"
              style="${isRecordingThis
                ? `background:${PALETTE.coral}; color:#ffffff; border-color:${PALETTE.coral}; box-shadow:0 4px 14px rgba(255,107,74,0.38);`
                : scoreEntry?.score >= 80
                  ? `background:rgba(16,185,129,0.14); color:${PALETTE.emerald}; border-color:rgba(16,185,129,0.36);`
                  : 'background:var(--content); color:var(--foreground); border-color:var(--card-border);'}">
              ${ICONS.mic}
            </button>
          </div>
        </div>

        <!-- Magazine-Grade English Sentence Typography -->
        <p class="reader-text m-0 text-[var(--foreground)] break-words"
          style="font-size:${fontStyle.size}; line-height:${fontStyle.lineHeight};">${html}</p>

        <!-- 1-Tap Bilingual Chinese Translation Line -->
        ${ui.readerBilingual ? (
          ui.readerTranslating && !zhText ? `
            <div class="mt-2 h-5 w-4/5 rounded-lg shimmer"></div>
          ` : zhText ? `
            <div class="mt-2 pl-3 py-1 border-l-2 text-xs leading-relaxed text-[var(--muted-foreground)]"
              style="border-color:rgba(37,99,235,0.38); font-size:13.5px;">
              ${esc(zhText)}
            </div>
          ` : ''
        ) : ''}

        <!-- Word-by-Word Pronunciation Feedback Strip -->
        ${renderMicFeedbackStrip(s.idx, scoreEntry, isRecordingThis)}
      </div>
    `);
  }

  flushHiddenRun();
  return blocks.join('');
}

export function renderReadTab(ctx) {
  const { state, aiStatus } = ctx;
  const model = getReaderModel(state);
  const { passage, analysis, filteredWords, lowCount, playable, patterns, wordCount } = model;

  if (!passage || !analysis) {
    return `
      <div class="anim-page px-4 pt-4 pb-24">
        <div class="m-card p-6 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-[var(--content)] mx-auto flex items-center justify-center" style="color:var(--primary)">${ICONS.bookOpen}</div>
          <h2 class="text-base font-bold m-0">还没有精读材料</h2>
          <p class="text-xs text-[var(--muted-foreground)] m-0 leading-relaxed">粘贴任意外刊、论文或网页链接，AI 自动提纯难词、词根树与地道 Chunk。</p>
          <button type="button" data-action="open-import"
            class="m-tap w-full min-h-[46px] py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.plus}<span>导入第一篇精读文章</span>
          </button>
        </div>
      </div>
    `;
  }

  const fontKey = getFontSizeKey(state);
  const fontStyle = FONT_STYLES[fontKey];
  const threshold = getThreshold(state);
  const rate = getVoiceRate(state);
  const accent = getVoiceAccent(state);
  const readMins = Math.max(1, Math.round(wordCount / 160));
  const translationData = state.passageTranslations?.[passage.id] || null;

  // Shadowing progress calculation
  const curPlayPos = playable.findIndex(s => s.idx === ui.shadowingIdx);
  const totalPlayable = playable.length;
  const progressPct = curPlayPos >= 0 && totalPlayable > 0
    ? Math.round(((curPlayPos + 1) / totalPlayable) * 100)
    : 0;
  const statusLabel = ui.micActiveIdx >= 0
    ? `麦克风跟读第 ${ui.micActiveIdx + 1} 句`
    : ui.shadowingActive
      ? (ui.shadowingLoop ? '单句循环跟读中' : '逐句跟读播放中')
      : (curPlayPos >= 0 ? '已暂停 · 点击继续' : '逐句跟读与跟读打分');
  const posText = curPlayPos >= 0 ? `${curPlayPos + 1} / ${totalPlayable}` : `共 ${totalPlayable} 句`;

  // Commit CTA metrics (aligned with app.js commit-passage)
  const newWordsCount = analysis.words.filter(w => !state.deckWords[w.word]).length;
  const newChunksCount = analysis.chunks.filter(c => !state.deckChunks[c.id]).length;
  const ctaText = newWordsCount > 0
    ? `一键入库 ${newWordsCount} 难词并制卡${newChunksCount > 0 ? ` (+${newChunksCount} 语块)` : ''}`
    : newChunksCount > 0
      ? `一键入库 ${newChunksCount} 地道语块并制卡`
      : `本篇 ${analysis.words.length} 难词已入库 · 立即复习`;

  return `
    <div class="anim-page px-4 pt-1 pb-28 space-y-3.5">

      <!-- 1. Horizontal Swipeable Article Switcher Strip + Quick Import -->
      <div class="flex items-center gap-2">
        <div id="reader-article-strip" class="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-0.5">
          ${state.passages.map(p => {
            const active = p.id === passage.id;
            const hasAi = Boolean(p.aiResult);
            return `
              <button type="button" data-action="open-passage" data-id="${esc(p.id)}" data-active-pill="${active}"
                class="m-tap shrink-0 max-w-[205px] min-h-[40px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all border"
                style="${active
                  ? 'background:var(--primary); color:var(--primary-foreground); border-color:var(--primary); box-shadow:0 3px 10px color-mix(in srgb, var(--primary) 28%, transparent);'
                  : 'background:var(--card); color:var(--foreground); border-color:var(--border);'}">
                ${hasAi ? `<span class="text-xs leading-none shrink-0" aria-label="AI 精析">✨</span>` : ''}
                <span class="truncate">${esc(p.title)}</span>
              </button>
            `;
          }).join('')}
        </div>
        <button type="button" data-action="open-import"
          class="m-tap shrink-0 min-h-[40px] px-3.5 py-2 rounded-full text-xs font-bold border border-dashed inline-flex items-center gap-1"
          style="border-color:color-mix(in srgb, var(--primary) 55%, var(--border)); color:var(--primary); background:color-mix(in srgb, var(--primary) 8%, var(--card));">
          <span>+ 导入</span>
        </button>
      </div>

      <!-- 2. Reader Controls Ribbon (Typography + Threshold + 1-Tap Bilingual + Low-Value + AI Deep Extract) -->
      <section class="m-card p-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <!-- Font Size Segmented Control -->
          <div class="ios-seg grid-cols-3 flex-1 max-w-[152px]" role="group" aria-label="字号切换">
            ${[
              { id: 'sm', label: 'A-' },
              { id: 'md', label: 'A' },
              { id: 'lg', label: 'A+' }
            ].map(f => `
              <button type="button" data-action="reader-font" data-size="${f.id}"
                class="ios-seg-btn !py-1.5 !px-2 text-xs" data-active="${fontKey === f.id}">
                ${f.label}
              </button>
            `).join('')}
          </div>

          <!-- Difficulty Threshold Selector -->
          <div class="ios-seg grid-cols-3 flex-1 max-w-[176px]" role="group" aria-label="难词门槛">
            ${[
              { id: 'B1', label: 'B1+' },
              { id: 'B2', label: 'B2+' },
              { id: 'C1', label: 'C1' }
            ].map(lv => `
              <button type="button" data-action="reader-threshold" data-level="${lv.id}"
                class="ios-seg-btn !py-1.5 !px-2 text-xs" data-active="${threshold === lv.id}">
                ${lv.label}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--card-border)]">
          <!-- 1-Tap Bilingual Translation Toggle -->
          <button type="button" data-action="reader-toggle-bilingual"
            class="m-tap min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border transition-colors"
            style="${ui.readerBilingual
              ? `background:rgba(37,99,235,0.12); border-color:${PALETTE.cobalt}; color:${PALETTE.cobalt};`
              : 'background:var(--content); border-color:var(--border); color:var(--foreground);'}">
            ${ui.readerTranslating ? ICONS.loader : ICONS.translate}
            <span>${ui.readerTranslating ? 'AI 精译中…' : (ui.readerBilingual ? '双语精译：开' : '1-Tap 双语精译')}</span>
          </button>

          <!-- 1-Tap AI Deep Extraction -->
          <button type="button" data-action="reanalyze-ai" data-id="${esc(passage.id)}"
            class="m-tap min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border"
            style="background:rgba(16,185,129,0.11); color:${PALETTE.emerald}; border-color:rgba(16,185,129,0.34);">
            ${aiStatus?.busyMsg ? ICONS.loader : ICONS.spark}
            <span>AI 深度提取</span>
          </button>
        </div>

        <!-- Low-Value Sentence Collapse Toggle -->
        <button type="button" data-action="reader-toggle-low"
          class="m-tap w-full min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors"
          style="${lowCount === 0
            ? 'background:var(--content); border-color:transparent; color:var(--muted-foreground);'
            : ui.readerHideLow
              ? 'background:color-mix(in srgb, var(--primary) 10%, var(--card)); border-color:color-mix(in srgb, var(--primary) 40%, var(--border)); color:var(--primary);'
              : 'background:var(--content); border-color:var(--border); color:var(--foreground);'}">
          ${ICONS.eyeOff}
          <span class="truncate">${lowCount > 0 ? (ui.readerHideLow ? `已折叠 ${lowCount} 句低密水句 · 点此展开全文` : `一键折叠 ${lowCount} 句低密过渡句`) : '全篇高密精华 · 无水句'}</span>
        </button>
      </section>

      <!-- 3. Flagship Sentence Shadowing Audio Player -->
      <section class="m-card p-3.5 space-y-2.5 transition-all"
        style="${ui.shadowingActive ? `border-color:rgba(37,99,235,0.48); box-shadow:0 6px 20px rgba(37,99,235,0.12);` : ''}">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0 ${(ui.shadowingActive || ui.micActiveIdx >= 0) ? 'animate-pulse' : ''}"
              style="background:${ui.micActiveIdx >= 0 ? PALETTE.coral : (ui.shadowingActive ? PALETTE.cobalt : 'var(--muted-foreground)')}; opacity:${(ui.shadowingActive || ui.micActiveIdx >= 0) ? '1' : '0.45'};"></span>
            <span class="text-xs font-bold truncate">${statusLabel}</span>
            <span class="text-xs font-mono px-2 py-0.5 rounded-md bg-[var(--content)] text-[var(--muted-foreground)] shrink-0 tabular-nums">${posText}</span>
          </div>

          <!-- Speed & Accent Controls -->
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-action="shadow-rate" aria-label="切换语速"
              class="m-tap min-h-[36px] px-2.5 py-1 rounded-xl bg-[var(--content)] border border-[var(--card-border)] text-xs font-mono font-bold tabular-nums text-[var(--foreground)]">
              ${rate.toFixed(rate === 0.75 ? 2 : 1)}x
            </button>
            <button type="button" data-action="shadow-accent" aria-label="切换口音"
              class="m-tap min-h-[36px] px-2.5 py-1 rounded-xl bg-[var(--content)] border border-[var(--card-border)] text-xs font-bold text-[var(--foreground)]">
              ${accent === 'en-GB' ? 'UK' : 'US'}
            </button>
          </div>
        </div>

        <!-- Progress Bar -->
        <div class="h-1.5 w-full rounded-full bg-[var(--content)] overflow-hidden">
          <div class="h-full rounded-full transition-all duration-300"
            style="width:${progressPct}%; background:linear-gradient(90deg, ${PALETTE.cobalt}, ${PALETTE.emerald});"></div>
        </div>

        <!-- Transport Controls (>= 44px touch targets) -->
        <div class="flex items-center justify-between gap-2 pt-0.5">
          <button type="button" data-action="shadow-loop" aria-label="单句循环"
            class="m-tap min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors"
            style="${ui.shadowingLoop
              ? `background:rgba(37,99,235,0.12); border-color:${PALETTE.cobalt}; color:${PALETTE.cobalt};`
              : 'background:var(--content); border-color:transparent; color:var(--muted-foreground);'}">
            ${ICONS.repeat}
            <span>单句循环</span>
          </button>

          <div class="flex items-center gap-2">
            <button type="button" data-action="shadow-prev" aria-label="上一句"
              class="m-tap w-11 h-11 rounded-full bg-[var(--content)] border border-[var(--card-border)] flex items-center justify-center text-[var(--foreground)]">
              ${ICONS.chevLeft}
            </button>
            <button type="button" data-action="shadow-toggle" aria-label="${ui.shadowingActive ? '暂停跟读' : '开始跟读'}"
              class="m-tap w-12 h-12 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shadow-md"
              style="box-shadow:0 6px 18px color-mix(in srgb, var(--primary) 36%, transparent);">
              ${ui.shadowingActive ? ICONS.pause : ICONS.play}
            </button>
            <button type="button" data-action="shadow-next" aria-label="下一句"
              class="m-tap w-11 h-11 rounded-full bg-[var(--content)] border border-[var(--card-border)] flex items-center justify-center text-[var(--foreground)]">
              ${ICONS.chevRight}
            </button>
          </div>

          <button type="button" data-action="shadow-stop" aria-label="重置跟读"
            class="m-tap min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--content)] text-[var(--muted-foreground)] transition-opacity ${ui.shadowingActive || curPlayPos >= 0 ? 'opacity-100' : 'opacity-50'}">
            重置
          </button>
        </div>
      </section>

      <!-- 4. Colorful Quick-Launch Banner: AI Speaking Coach & 90s Story Radio -->
      <section class="grid grid-cols-2 gap-2.5">
        <button type="button" data-action="open-speaking" data-mode="roleplay"
          class="m-tap min-h-[68px] p-3.5 rounded-2xl text-left text-white relative overflow-hidden flex flex-col justify-between"
          style="background:linear-gradient(135deg, #2563EB 0%, #4F46E5 100%); box-shadow:0 8px 20px -6px rgba(37,99,235,0.45);">
          <div class="flex items-center justify-between gap-1">
            <span class="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">${ICONS.mic}</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-white/20">实战</span>
          </div>
          <div class="mt-2">
            <div class="text-sm font-bold leading-tight">AI 口语实战</div>
            <div class="text-xs text-white/85 mt-0.5">情景对练 · 用词点亮</div>
          </div>
        </button>

        <button type="button" data-action="open-story-radio"
          class="m-tap min-h-[68px] p-3.5 rounded-2xl text-left text-white relative overflow-hidden flex flex-col justify-between"
          style="background:linear-gradient(135deg, #059669 0%, #0D9488 100%); box-shadow:0 8px 20px -6px rgba(16,185,129,0.45);">
          <div class="flex items-center justify-between gap-1">
            <span class="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">${ICONS.headphones}</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-white/20">90s</span>
          </div>
          <div class="mt-2">
            <div class="text-sm font-bold leading-tight">AI 磨耳朵故事</div>
            <div class="text-xs text-white/85 mt-0.5">难词编织 · 随身电台</div>
          </div>
        </button>
      </section>

      <!-- 5. Magazine-Grade Reading Canvas -->
      <article class="m-card p-5 space-y-4">
        <header class="space-y-2.5 pb-3.5 border-b border-[var(--card-border)]">
          <div class="flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="px-2.5 py-0.5 rounded-full bg-[var(--content)] font-bold text-[var(--foreground)] truncate">${esc(passage.category || '英文精读')}</span>
              ${analysis.isAI
                ? `<span class="px-2.5 py-0.5 rounded-full font-bold shrink-0" style="background:rgba(16,185,129,0.14); color:${PALETTE.emerald};">✨ AI 精析</span>`
                : `<span class="px-2.5 py-0.5 rounded-full bg-[var(--content)] text-[var(--muted-foreground)] font-semibold shrink-0">词根引擎</span>`}
            </div>
            <span class="text-[var(--muted-foreground)] font-medium shrink-0 tabular-nums">${wordCount} 词 · ${readMins} 分钟</span>
          </div>

          <h2 class="text-[20px] font-extrabold leading-snug tracking-tight m-0 text-[var(--foreground)]">${esc(passage.title)}</h2>

          <!-- Colorful Magazine Highlighter Legend Pills -->
          <div class="flex items-center flex-wrap gap-2 text-xs">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold"
              style="background:rgba(37,99,235,0.11); color:${PALETTE.cobalt};">
              <span class="w-2 h-2 rounded-full inline-block" style="background:${PALETTE.cobalt};"></span>
              <span>${filteredWords.length} 难词 (${threshold}+)</span>
            </span>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold"
              style="background:rgba(16,185,129,0.12); color:${PALETTE.emerald};">
              <span class="w-2 h-2 rounded-full inline-block" style="background:${PALETTE.emerald};"></span>
              <span>${analysis.chunks.length} 地道语块</span>
            </span>
            ${patterns.length > 0 ? `
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold"
                style="background:rgba(245,158,11,0.14); color:${PALETTE.amber};">
                <span class="w-2 h-2 rounded-full inline-block" style="background:${PALETTE.amber};"></span>
                <span>${patterns.length} 高分句型</span>
              </span>
            ` : ''}
          </div>
          <div class="text-xs text-[var(--muted-foreground)]">点击高亮词查词根 · 点喇叭示范朗读 · 点麦克风跟读打分</div>
        </header>

        <!-- Optional Editorial Summary Callout when Bilingual Mode is ON -->
        ${ui.readerBilingual && translationData?.summary ? `
          <div class="rounded-2xl p-3.5 border space-y-1.5"
            style="background:linear-gradient(135deg, rgba(37,99,235,0.07) 0%, rgba(16,185,129,0.07) 100%); border-color:rgba(37,99,235,0.24);">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold inline-flex items-center gap-1.5" style="color:${PALETTE.cobalt};">
                ${ICONS.sparkles}
                <span>导读摘要 · 双语精译模式</span>
              </span>
              ${translationData.source !== 'ai' && aiStatus?.online ? `
                <button type="button" data-action="reader-retranslate"
                  class="m-tap text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)]">
                  刷新 AI 精译
                </button>
              ` : ''}
            </div>
            <p class="text-xs leading-relaxed text-[var(--foreground)] m-0">${esc(translationData.summary)}</p>
          </div>
        ` : ''}

        <!-- Sentences -->
        <div class="space-y-3">
          ${buildSentenceBlocks(passage, analysis.sentences, state, fontStyle, translationData)}
        </div>

        <!-- Quick-Inspect Extracted Chips -->
        ${(filteredWords.length > 0 || analysis.chunks.length > 0) ? `
          <div class="pt-4 border-t border-[var(--card-border)] space-y-2.5">
            <div class="text-xs font-bold text-[var(--muted-foreground)]">本篇精炼词根与语块索引（点击即查）</div>
            <div class="flex flex-wrap gap-2">
              ${filteredWords.map(w => {
                const inDeck = Boolean(state.deckWords[w.word]);
                return `
                  <button type="button" data-action="open-word" data-word="${esc(w.word)}"
                    class="m-tap min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border"
                    style="background:rgba(37,99,235,0.09); border-color:rgba(37,99,235,0.32); color:var(--foreground);">
                    <span class="font-mono font-bold">${esc(w.word)}</span>
                    ${inDeck
                      ? `<span class="text-xs font-bold" style="color:${PALETTE.emerald};">✓</span>`
                      : `<span class="text-xs text-[var(--muted-foreground)]">${esc(w.level || 'C1')}</span>`}
                  </button>
                `;
              }).join('')}
              ${analysis.chunks.map(c => {
                const inDeck = Boolean(state.deckChunks[c.id]);
                return `
                  <button type="button" data-action="open-chunk" data-id="${esc(c.id)}"
                    class="m-tap min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border"
                    style="background:rgba(16,185,129,0.10); border-color:rgba(16,185,129,0.34); color:var(--foreground);">
                    <span class="font-mono">${esc(c.phrase)}</span>
                    ${inDeck ? `<span class="text-xs font-bold" style="color:${PALETTE.emerald};">✓</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
      </article>

      <!-- 6. Extracted High-Value Sentence Patterns Section (Honey Amber Theme) -->
      ${patterns.length > 0 ? `
        <section class="space-y-2.5 pt-1">
          <div class="flex items-center justify-between px-1">
            <div class="flex items-center gap-1.5">
              <span style="color:${PALETTE.amber};">${ICONS.wand}</span>
              <h3 class="text-sm font-bold m-0">高分句型与修辞模板</h3>
            </div>
            <span class="text-xs font-semibold text-[var(--muted-foreground)]">${patterns.length} 个可仿写结构</span>
          </div>

          ${patterns.map((pat, idx) => `
            <div class="m-card p-4 space-y-2.5" style="border-left:3.5px solid ${PALETTE.amber};">
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-1.5 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2.5 py-0.5 rounded-full text-xs font-bold"
                      style="background:rgba(245,158,11,0.16); color:${PALETTE.amber};">
                      ${esc(pat.tag || '高分句型')}
                    </span>
                    <span class="text-xs font-bold font-mono text-[var(--foreground)]">${esc(pat.name)}</span>
                  </div>
                </div>
                <button type="button" data-action="practice-pattern" data-pat-idx="${idx}"
                  class="m-tap shrink-0 min-h-[40px] px-3.5 py-2 rounded-full text-xs font-bold bg-[var(--primary)] text-[var(--primary-foreground)] inline-flex items-center gap-1 shadow-sm">
                  ${ICONS.wand}<span>去仿写</span>
                </button>
              </div>

              ${pat.template ? `
                <div class="m-soft p-3 text-xs font-mono leading-relaxed text-[var(--foreground)]">
                  ${formatTemplateHtml(pat.template)}
                </div>
              ` : ''}

              ${pat.why ? `
                <p class="text-xs text-[var(--muted-foreground)] leading-relaxed m-0">
                  <strong class="text-[var(--foreground)]">修辞亮点：</strong>${esc(pat.why)}
                </p>
              ` : ''}

              ${pat.sourceSentence ? `
                <div class="flex items-start justify-between gap-2 pt-2 border-t border-[var(--card-border)] text-xs text-[var(--muted-foreground)]">
                  <span class="italic leading-relaxed">“${esc(pat.sourceSentence)}”</span>
                  <button type="button" data-action="speak" data-text="${esc(pat.sourceSentence)}" aria-label="朗读原句"
                    class="m-tap shrink-0 w-10 h-10 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--foreground)]">
                    ${ICONS.volume}
                  </button>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </section>
      ` : ''}
    </div>

    <!-- 7. Sticky Floating Bottom Thumb CTA Pill -->
    <div class="fixed bottom-[68px] left-1/2 -translate-x-1/2 w-full max-w-[430px] px-4 z-20 pointer-events-none">
      <button type="button" data-action="commit-passage" data-id="${esc(passage.id)}"
        class="pointer-events-auto m-tap w-full min-h-[48px] py-3.5 px-5 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold flex items-center justify-center gap-2"
        style="box-shadow:0 10px 26px color-mix(in srgb, var(--primary) 38%, transparent);">
        ${newWordsCount === 0 && newChunksCount === 0 ? ICONS.play : ICONS.check}
        <span>${ctaText}</span>
      </button>
    </div>
  `;
}

export function bindReaderEvents(ctx) {
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.getVoices(); } catch {}
  }

  // Smoothly scroll currently spoken sentence into view when sentence advances
  if (pendingScrollIdx !== null) {
    const el = document.getElementById(`reader-sent-${pendingScrollIdx}`);
    pendingScrollIdx = null;
    if (el) {
      requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }

  // Keep active article pill visible inside horizontal strip when switching passage
  const activeId = ctx?.ui?.activePassageId;
  if (activeId && activeId !== lastRenderedPassageId) {
    lastRenderedPassageId = activeId;
    const strip = document.getElementById('reader-article-strip');
    const activePill = strip?.querySelector('[data-active-pill="true"]');
    if (activePill) {
      activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    // If bilingual mode is already ON when switching passages, lazily fetch translation
    if (ui.readerBilingual && !ctx.state.passageTranslations?.[activeId] && !ui.readerTranslating) {
      ensurePassageTranslation(ctx, false);
    }
  }
}

export function handleReaderAction(act, el, ctx) {
  const { state, saveState, showToast, render } = ctx;

  switch (act) {
    case 'reader-font': {
      const nextSize = el.dataset.size;
      if (FONT_STYLES[nextSize] && state.settings.fontSize !== nextSize) {
        state.settings.fontSize = nextSize;
        saveState();
        ctx.playSound?.('tap');
        render();
      }
      return true;
    }

    case 'reader-threshold': {
      const level = el.dataset.level;
      if ((level === 'B1' || level === 'B2' || level === 'C1') && state.settings.difficultyThreshold !== level) {
        state.settings.difficultyThreshold = level;
        saveState();
        ctx.playSound?.('tap');
        showToast(`难词筛选门槛已切换为 ${level}+`);
        render();
      }
      return true;
    }

    case 'reader-toggle-low': {
      ui.readerHideLow = !ui.readerHideLow;
      ctx.playSound?.('tap');
      if (ui.readerHideLow && ui.shadowingIdx >= 0) {
        const playable = getReaderModel(state).playable;
        if (!playable.some(s => s.idx === ui.shadowingIdx)) {
          stopShadowing();
        }
      }
      render();
      return true;
    }

    case 'reader-toggle-bilingual': {
      ui.readerBilingual = !ui.readerBilingual;
      ctx.playSound?.('tap');
      if (ui.readerBilingual) {
        ensurePassageTranslation(ctx, false);
      } else {
        render();
      }
      return true;
    }

    case 'reader-retranslate': {
      ui.readerBilingual = true;
      ctx.playSound?.('tap');
      ensurePassageTranslation(ctx, true);
      return true;
    }

    case 'shadow-mic': {
      const targetIdx = Number(el.dataset.idx);
      if (Number.isNaN(targetIdx)) return true;
      startSentenceMicShadowing(ctx, targetIdx);
      return true;
    }

    case 'shadow-mic-clear': {
      const targetIdx = Number(el.dataset.idx);
      const passage = getActivePassage(state);
      if (passage && !Number.isNaN(targetIdx)) {
        delete ui.micScores[`${passage.id}:${targetIdx}`];
        render();
      }
      return true;
    }

    case 'shadow-toggle': {
      if (ui.shadowingActive) {
        pauseShadowing();
        render();
      } else {
        const { playable } = getReaderModel(state);
        if (!playable.length) return true;
        const resumeIdx = playable.some(s => s.idx === ui.shadowingIdx) ? ui.shadowingIdx : playable[0].idx;
        speakSentenceAt(ctx, resumeIdx, true);
      }
      return true;
    }

    case 'shadow-prev': {
      const { playable } = getReaderModel(state);
      if (!playable.length) return true;
      const curPos = playable.findIndex(s => s.idx === ui.shadowingIdx);
      const prevPos = curPos <= 0 ? 0 : curPos - 1;
      speakSentenceAt(ctx, playable[prevPos].idx, true);
      return true;
    }

    case 'shadow-next': {
      const { playable } = getReaderModel(state);
      if (!playable.length) return true;
      const curPos = playable.findIndex(s => s.idx === ui.shadowingIdx);
      const nextPos = curPos < 0 ? 0 : Math.min(playable.length - 1, curPos + 1);
      speakSentenceAt(ctx, playable[nextPos].idx, true);
      return true;
    }

    case 'shadow-jump': {
      const targetIdx = Number(el.dataset.idx);
      if (Number.isNaN(targetIdx)) return true;
      if (ui.shadowingActive && ui.shadowingIdx === targetIdx) {
        pauseShadowing();
        render();
      } else {
        speakSentenceAt(ctx, targetIdx, true);
      }
      return true;
    }

    case 'shadow-loop': {
      ui.shadowingLoop = !ui.shadowingLoop;
      ctx.playSound?.('tap');
      showToast(ui.shadowingLoop ? '已开启单句循环跟读' : '已切换为全文顺序连播');
      render();
      return true;
    }

    case 'shadow-rate': {
      const cur = getVoiceRate(state);
      const next = RATE_STEPS[(RATE_STEPS.indexOf(cur) + 1) % RATE_STEPS.length];
      state.settings.voiceRate = next;
      saveState();
      ctx.playSound?.('tap');
      showToast(`跟读语速：${next.toFixed(next === 0.75 ? 2 : 1)}x`);
      if (ui.shadowingActive && ui.shadowingIdx >= 0) {
        speakSentenceAt(ctx, ui.shadowingIdx, false);
      } else {
        render();
      }
      return true;
    }

    case 'shadow-accent': {
      const next = getVoiceAccent(state) === 'en-GB' ? 'en-US' : 'en-GB';
      state.settings.voiceAccent = next;
      saveState();
      ctx.playSound?.('tap');
      showToast(next === 'en-GB' ? '发音切换为英式英语 (UK)' : '发音切换为美式英语 (US)');
      if (ui.shadowingActive && ui.shadowingIdx >= 0) {
        speakSentenceAt(ctx, ui.shadowingIdx, false);
      } else {
        render();
      }
      return true;
    }

    case 'shadow-stop': {
      stopShadowing();
      render();
      return true;
    }

    case 'practice-pattern': {
      const idx = Number(el.dataset.patIdx);
      const model = getReaderModel(state);
      const pat = model.patterns[idx];
      if (!pat) return true;

      stopShadowing();
      const now = Date.now();
      if (!state.deckPatterns.some(p => p.id === pat.id || p.name === pat.name)) {
        state.deckPatterns.unshift({
          ...pat,
          reps: 0,
          stability: 1.0,
          difficulty: 5.0,
          ease: 2.5,
          lastReviewed: now,
          nextReview: now
        });
        saveState();
      }

      ui.outputTargets = model.filteredWords.slice(0, 3).map(w => w.word);
      ui.outputChunkTargets = model.analysis.chunks.slice(0, 2).map(c => c.phrase);
      ui.outputReview = null;
      ui.tab = 'curve';
      ui.curveSub = 'output';
      showToast(`已载入句型「${pat.tag || pat.name}」· 开始微写作仿写`);
      render();
      return true;
    }

    default:
      return false;
  }
}

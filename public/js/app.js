import { ICONS } from './core/icons.js';
import { SAMPLE_PASSAGES } from './core/data-seed.js';
import {
  aiStatus, checkBackendHealth, apiPost, fetchCachedImagesList,
  syncStateToServer, loadStateFromServer,
  translatePassage, roleplayChat, generateStoryRadio
} from './core/api.js';
import {
  state, ui, saveState, resetState, esc, showToast, speakText, stopSpeaking,
  normalizeWord, getDueItems, getWordsForRoot, findWord, getCachedImage,
  getPassageViewData, mergeAiPassageResult
} from './core/store.js';
import {
  initA11yAndErrorBoundary, renderErrorBanner, handleA11yAction, safeRender
} from './core/a11y-perf.js';
import { applyTheme, renderMorphemes, renderBottomSheetFrame, renderBusyOverlay } from './features/ui-kit.js';
import { playSound, launchConfetti, renderOnboarding, handleOnboardingAction } from './features/mascot-delight.js';
import {
  renderTodayTab, renderFeedFilterSheet, launchPassageSwipeFeed,
  bindFeedEvents, handleFeedAction, stopFeedAudio
} from './features/today-view.js';
import { renderReadTab, renderReaderToolsSheet, bindReaderEvents, handleReaderAction, stopShadowing } from './features/reader-view.js';
import { openSpeakingCoach, stopStoryRadio, renderSpeakingScreen, bindSpeakingEvents, handleSpeakingAction } from './features/speaking-coach.js';
import { renderTreeTab, renderGardenSwitcherSheet, bindTreeEvents, handleTreeAction } from './features/etymology-tree.js';
import { renderCurveTab, bindCurveEvents, handleCurveAction } from './features/curve-view.js';
import { startStudy, renderStudyScreen, bindStudyEvents, handleStudyAction } from './features/study-deck.js';
import { launchAiQuiz, renderQuizScreen, handleQuizAction, bindOutputEvents, handleOutputAction } from './features/quiz-output.js';

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// Smart Mnemonic Image Generation with Caching & Deduplication
async function requestMnemonicImage({ kind = 'word', target, meaning = '', formula = '', imageHint = '', triggerReason = 'manual', silent = false }) {
  const key = `${kind}:${String(target).toLowerCase()}`;
  if (state.images[key]) return state.images[key];
  if (aiStatus.generatingImages[key]) return null;
  if (!aiStatus.online) {
    if (!silent) showToast('当前未连接 AI 后端服务，无法实时生图');
    return null;
  }
  aiStatus.generatingImages[key] = true;
  if (!silent) showToast(`正在用 ${aiStatus.imageModel} 为「${target}」绘制视觉助记图…`);
  render();
  try {
    const res = await apiPost('/api/ai/generate-image', { cacheKey: key, target, meaning, formula, imageHint, kind, triggerReason }, state.settings.apiBase);
    const imgUrl = (state.settings.apiBase || '').replace(/\/+$/, '') + res.url;
    state.images[key] = { url: imgUrl, prompt: res.prompt, target, kind, triggerReason: res.triggerReason || triggerReason, createdAt: Date.now() };
    saveState();
    if (!silent) showToast(res.cached ? `已加载「${target}」缓存助记图` : `「${target}」视觉助记图已生成！`);
    return state.images[key];
  } catch (err) {
    if (!silent) showToast(`生图失败：${err.message}`);
    return null;
  } finally {
    delete aiStatus.generatingImages[key];
    render();
  }
}

function maybeAutoTriggerImage(wordObj, eventType) {
  const pol = state.settings.imagePolicy || 'pain_point';
  if (!aiStatus.online || !wordObj) return;
  if (eventType === 'forget' && pol === 'pain_point') {
    requestMnemonicImage({ kind: 'word', target: wordObj.word, meaning: wordObj.zh, formula: wordObj.formula, imageHint: wordObj.imageHint, triggerReason: '痛点自动触发（遗忘重练）', silent: true });
  } else if (eventType === 'forget' && pol === 'root_anchor') {
    const r = state.rootsDb[wordObj.rootId];
    if (r) requestMnemonicImage({ kind: 'root', target: r.id, meaning: `${r.root} ${r.meaning}`, formula: r.metaphor, imageHint: r.imageHint, triggerReason: '词根母图锚点', silent: true });
  } else if (eventType === 'import_top' && pol === 'top3_import') {
    requestMnemonicImage({ kind: 'word', target: wordObj.word, meaning: wordObj.zh, formula: wordObj.formula, imageHint: wordObj.imageHint, triggerReason: '入库高难词预生成', silent: true });
  }
}

async function runAiPassageAnalysis(passage) {
  if (!aiStatus.online) { showToast('已使用内置离线词根引擎完成解析'); return; }
  aiStatus.busyMsg = 'AI 正在提纯难词、词根树与 Chunk…';
  render();
  try {
    const aiRes = await apiPost('/api/ai/analyze', { text: passage.text, threshold: state.settings.difficultyThreshold, knownWords: state.knownWords }, state.settings.apiBase);
    mergeAiPassageResult(passage, aiRes);
    if (state.settings.imagePolicy === 'top3_import') {
      (aiRes.words || []).slice(0, 3).forEach(w => maybeAutoTriggerImage(w, 'import_top'));
    }
    showToast(`AI 精析完成：${(aiRes.words || []).length} 难词 · ${(aiRes.chunks || []).length} Chunk`);
  } catch (err) {
    showToast(`AI 解析失败，已保留离线提取：${err.message}`);
  } finally {
    aiStatus.busyMsg = '';
    render();
  }
}

function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Shared context passed cleanly to every feature module
const ctx = {
  state,
  ui,
  aiStatus,
  render,
  saveState,
  showToast,
  speakText,
  stopSpeaking,
  esc,
  apiPost: (ep, payload) => apiPost(ep, payload, state.settings.apiBase),
  translatePassage: (payload) => translatePassage(payload, state.settings.apiBase),
  roleplayChat: (payload) => roleplayChat(payload, state.settings.apiBase),
  generateStoryRadio: (payload) => generateStoryRadio(payload, state.settings.apiBase),
  requestMnemonicImage,
  maybeAutoTriggerImage,
  runAiPassageAnalysis,
  startStudy: (mode, filter, focusWord) => startStudy(ctx, mode, filter, focusWord),
  launchAiQuiz: (focus) => launchAiQuiz(ctx, focus),
  openSpeakingCoach: (mode) => openSpeakingCoach(ctx, mode),
  playSound: (type, combo = 1) => playSound(type, state.settings.soundEnabled !== false, combo),
  launchConfetti: (opts) => launchConfetti(opts)
};

function renderBottomSheet() {
  if (!ui.sheet) return '';
  let content = '';

  if (ui.sheet.type === 'word') {
    const w = state.deckWords[ui.sheet.wordObj.word] || state.wordsDb[ui.sheet.wordObj.word] || ui.sheet.wordObj;
    const inDeck = !!state.deckWords[w.word];
    const root = state.rootsDb[w.rootId];
    const wImg = getCachedImage('word', w.word);
    const rImg = root ? getCachedImage('root', root.id) : null;
    const showImg = wImg || rImg;
    const imgBusy = Boolean(aiStatus.generatingImages[`word:${w.word.toLowerCase()}`]);

    content = `
      <div class="space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex items-center gap-2"><h3 class="text-xl font-bold m-0">${esc(w.word)}</h3><span class="text-xs px-2 py-0.5 rounded-full bg-[var(--content)] font-semibold">${esc(w.level || 'C1')}</span></div>
            <div class="flex items-center gap-2 mt-1 text-xs text-[var(--muted-foreground)]">
              <span class="font-mono">${esc(w.ipa || '')} · ${esc(w.pos || '')}</span>
              <button type="button" data-action="speak" data-text="${esc(w.word)}" class="w-7 h-7 rounded-full bg-[var(--content)] inline-flex items-center justify-center text-[var(--foreground)]">${ICONS.volume}</button>
            </div>
          </div>
          <button type="button" data-action="close-sheet" class="w-8 h-8 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]">${ICONS.close}</button>
        </div>

        <div class="text-sm font-bold">${esc(w.zh)}</div>

        ${showImg ? `
          <div class="rounded-2xl overflow-hidden border border-[var(--card-border)]">
            <img src="${esc(showImg.url)}" alt="${esc(w.word)} 视觉助记图" class="w-full h-44 object-cover block" />
            <div class="px-3 py-1.5 bg-[var(--content)] text-xs text-[var(--muted-foreground)] flex items-center justify-between">
              <span>✦ ${wImg ? '专属视觉助记图' : '共享词根意象母图'}</span>
              ${!wImg ? `<button type="button" data-action="gen-word-image" data-word="${esc(w.word)}" class="font-semibold" style="color:var(--primary)">生成单字图</button>` : `<span>${aiStatus.imageModel}</span>`}
            </div>
          </div>
        ` : imgBusy ? `
          <div class="h-32 rounded-2xl shimmer flex items-center justify-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">${ICONS.loader}<span>正在生成视觉助记图…</span></div>
        ` : `
          <button type="button" data-action="gen-word-image" data-word="${esc(w.word)}"
            class="m-tap w-full py-2.5 rounded-2xl bg-[var(--content)] text-xs font-semibold inline-flex items-center justify-center gap-1.5" style="color:var(--primary)">
            ${ICONS.image}<span>一键生成 AI 视觉助记图（${aiStatus.imageModel}）</span>
          </button>
        `}

        <div class="m-soft p-3.5 space-y-2.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold">词根拆解</span>
            ${root ? `<button type="button" data-action="jump-root" data-root="${esc(root.id)}" class="font-mono font-semibold" style="color:var(--primary)">${esc(root.root)} 树 →</button>` : ''}
          </div>
          ${renderMorphemes(w)}
        </div>

        <div class="space-y-2 text-xs">
          ${w.usage ? `<div class="font-mono px-3 py-2 rounded-xl bg-[var(--content)]">${esc(w.usage)}</div>` : ''}
          ${w.sourceSentence || w.examples?.[0] ? `
            <div class="m-soft p-3 flex items-start justify-between gap-2 leading-relaxed">
              <span>${esc(w.sourceSentence || w.examples[0].en)}</span>
              <button type="button" data-action="speak" data-text="${esc(w.sourceSentence || w.examples[0].en)}" class="shrink-0">${ICONS.volume}</button>
            </div>
          ` : ''}
          ${w.synonyms?.length ? `<div class="m-soft p-3 space-y-1"><div class="font-bold" style="color:var(--chart-2)">近义辨析</div>${w.synonyms.map(s => `<div><strong class="font-mono">${esc(s.w)}</strong> · ${esc(s.note)}</div>`).join('')}</div>` : ''}
          ${w.antonyms?.length ? `<div class="text-[var(--muted-foreground)]">反义：<span class="font-mono text-[var(--foreground)]">${w.antonyms.map(esc).join(', ')}</span></div>` : ''}
        </div>

        <div class="flex gap-2 pt-1">
          ${inDeck
            ? `<button type="button" data-action="review-word" data-word="${esc(w.word)}" class="m-tap flex-1 py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold">立即卡片自测</button>`
            : `<button type="button" data-action="add-word" data-word="${esc(w.word)}" class="m-tap flex-1 py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold">+ 加入复习库</button>`}
          <button type="button" data-action="mark-known" data-word="${esc(w.word)}" class="m-tap px-4 py-3 rounded-2xl bg-[var(--content)] text-xs font-semibold inline-flex items-center gap-1">${ICONS.eyeOff}<span>已认识</span></button>
        </div>
      </div>
    `;
  } else if (ui.sheet.type === 'chunk') {
    const ch = ui.sheet.chunkObj;
    const inDeck = !!state.deckChunks[ch.id];
    content = `
      <div class="space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <span class="text-xs px-2 py-0.5 rounded-full bg-[var(--content)] font-semibold" style="color:var(--chart-2)">${esc(ch.register || 'Chunk')}</span>
            <h3 class="text-lg font-bold font-mono mt-1.5 mb-0">${esc(ch.phrase)}</h3>
            <div class="text-xs font-semibold mt-0.5">${esc(ch.zh)}</div>
          </div>
          <button type="button" data-action="close-sheet" class="w-8 h-8 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]">${ICONS.close}</button>
        </div>
        <div class="m-soft p-3.5 text-xs space-y-1">
          <div class="flex items-start justify-between gap-2 leading-relaxed"><span>${esc(ch.example || '')}</span><button type="button" data-action="speak" data-text="${esc(ch.example || ch.phrase)}" class="shrink-0">${ICONS.volume}</button></div>
          ${ch.exampleZh ? `<div class="text-[var(--muted-foreground)]">${esc(ch.exampleZh)}</div>` : ''}
        </div>
        <label class="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input id="m-chunk-cloze" type="checkbox" ${ui.chunkCloze ? 'checked' : ''} class="accent-[var(--primary)]" />
          <span>遮罩自测整组联想词组</span>
        </label>
        <div class="space-y-2.5 text-xs">
          ${ch.synonyms?.length ? `<div class="m-soft p-3 space-y-1"><div class="font-bold" style="color:var(--chart-2)">同义升级</div>${ch.synonyms.map(s => `<div class="flex justify-between gap-2"><span class="font-mono font-semibold">${ui.chunkCloze ? '••••••••' : esc(s.phrase)}</span><span class="text-[var(--muted-foreground)]">${esc(s.zh)}</span></div>`).join('')}</div>` : ''}
          ${ch.antonyms?.length ? `<div class="m-soft p-3 space-y-1"><div class="font-bold" style="color:var(--chart-4)">反义对立</div>${ch.antonyms.map(a => `<div class="flex justify-between gap-2"><span class="font-mono font-semibold">${ui.chunkCloze ? '••••••••' : esc(a.phrase)}</span><span class="text-[var(--muted-foreground)]">${esc(a.zh)}</span></div>`).join('')}</div>` : ''}
          ${ch.cousins?.length ? `<div class="m-soft p-3 space-y-1"><div class="font-bold" style="color:var(--chart-1)">同结构衍生</div>${ch.cousins.map(c => `<div class="flex justify-between gap-2"><span class="font-mono font-semibold">${ui.chunkCloze ? '••••••••' : esc(c.phrase)}</span><span class="text-[var(--muted-foreground)]">${esc(c.zh)}</span></div>`).join('')}</div>` : ''}
        </div>
        ${inDeck
          ? `<button type="button" data-action="start-ai-quiz" data-focus="chunk" class="m-tap w-full py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold">生成 Chunk 专项练习题</button>`
          : `<button type="button" data-action="add-chunk" data-id="${esc(ch.id)}" class="m-tap w-full py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold">+ 将整组 Chunk 加入复习</button>`}
      </div>
    `;
  } else if (ui.sheet.type === 'import') {
    const im = ui.importMode || 'text';
    content = `
      <div class="space-y-3.5">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold m-0">AI 资料精读导入</h3>
            <p class="text-xs text-[var(--muted-foreground)] m-0">${aiStatus.online ? `已连接 ${aiStatus.llmModel}` : '离线词根模式'}</p>
          </div>
          <button type="button" data-action="close-sheet" class="w-8 h-8 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]">${ICONS.close}</button>
        </div>
        <div class="ios-seg grid-cols-2">
          <button type="button" class="ios-seg-btn" data-action="set-import-mode" data-mode="text" data-active="${im === 'text'}">粘贴文本</button>
          <button type="button" class="ios-seg-btn" data-action="set-import-mode" data-mode="url" data-active="${im === 'url'}">网页链接提取</button>
        </div>
        ${im === 'url' ? `
          <div class="space-y-2.5">
            <input id="m-imp-url" type="url" value="${esc(ui.importUrl)}" placeholder="输入外刊/博客英文文章 URL（https://...）"
              class="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs" />
            <button type="button" data-action="fetch-import-url"
              class="m-tap w-full py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center justify-center gap-1.5">
              ${ICONS.link}<span>抓取英文正文并 AI 精析</span>
            </button>
          </div>
        ` : `
          <input id="m-imp-title" type="text" value="${esc(ui.importTitle)}" placeholder="资料标题（选填）"
            class="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs" />
          <textarea id="m-imp-text" rows="5" placeholder="粘贴任意英文文章、新闻、论文或电影台词，AI 自动过滤基础词并提取词根与 Chunk…"
            class="w-full p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-sm leading-relaxed">${esc(ui.importText)}</textarea>
          <div class="flex items-center gap-1.5 overflow-x-auto hide-scrollbar">
            <span class="text-xs text-[var(--muted-foreground)] shrink-0">范文：</span>
            ${SAMPLE_PASSAGES.map((sp, i) => `<button type="button" data-action="fill-sample" data-idx="${i}" class="px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-medium whitespace-nowrap">${esc(sp.category.split('·')[0].trim())}</button>`).join('')}
          </div>
          <button type="button" data-action="submit-import"
            class="m-tap w-full py-3.5 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-bold inline-flex items-center justify-center gap-1.5">
            ${ICONS.spark}<span>${aiStatus.online ? 'AI 深度提纯并进入精读' : '智能解析并进入精读'}</span>
          </button>
        `}
      </div>
    `;
  } else if (ui.sheet.type === 'settings') {
    const st = ui.settingsTab;
    const pol = state.settings.imagePolicy || 'pain_point';
    const theme = state.settings.theme || 'sunlight';
    const soundOn = state.settings.soundEnabled !== false;
    const policies = [
      { id: 'pain_point', title: '痛点自动触发（推荐）', desc: '刷卡点「忘记」或测验答错时自动生图，几张卡后重练瞬间锁死记忆。' },
      { id: 'root_anchor', title: '词根母图优先（1图记全族）', desc: '1 张核心词根意象母图锚定整棵词根树，省 80% 费用。' },
      { id: 'top3_import', title: '入库预生成 Top 3 难词', desc: '导入新文章后后台静默为最难 3 词预生图，不阻塞阅读。' },
      { id: 'manual', title: '纯手动按需生图', desc: '仅点击「生成助记图」按钮时调用生图模型。' }
    ];
    content = `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-bold m-0">偏好、主题与云同步</h3>
          <button type="button" data-action="close-sheet" class="w-9 h-9 rounded-full bg-[var(--content)] flex items-center justify-center text-[var(--muted-foreground)]" aria-label="关闭设置">${ICONS.close}</button>
        </div>
        <!-- 4-Theme Switcher -->
        <div class="grid grid-cols-4 gap-1.5" role="group" aria-label="主题切换">
          <button type="button" class="m-tap px-2 py-2.5 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1" data-action="set-theme" data-theme="sunlight"
            style="${theme === 'sunlight' ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 12%, var(--card)); color:var(--primary);' : 'border-color:var(--border); background:var(--card); color:var(--foreground);'}">
            <span>🌻</span><span>日光</span>
          </button>
          <button type="button" class="m-tap px-2 py-2.5 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1" data-action="set-theme" data-theme="coral"
            style="${theme === 'coral' ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 12%, var(--card)); color:var(--primary);' : 'border-color:var(--border); background:var(--card); color:var(--foreground);'}">
            <span>🪸</span><span>珊瑚</span>
          </button>
          <button type="button" class="m-tap px-2 py-2.5 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1" data-action="set-theme" data-theme="paper"
            style="${theme === 'paper' ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 12%, var(--card)); color:var(--primary);' : 'border-color:var(--border); background:var(--card); color:var(--foreground);'}">
            <span>📖</span><span>暖纸</span>
          </button>
          <button type="button" class="m-tap px-2 py-2.5 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1" data-action="set-theme" data-theme="aurora"
            style="${theme === 'aurora' ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 12%, var(--card)); color:var(--primary);' : 'border-color:var(--border); background:var(--card); color:var(--foreground);'}">
            <span>🌌</span><span>极光</span>
          </button>
        </div>
        <!-- Sound & Onboarding Quick Bar -->
        <div class="grid grid-cols-2 gap-2">
          <button type="button" data-action="toggle-sound"
            class="m-tap px-3 py-2.5 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5"
            style="${soundOn ? 'border-color:var(--chart-2); background:color-mix(in srgb, var(--chart-2) 10%, var(--card)); color:var(--chart-2);' : 'border-color:var(--border); background:var(--content); color:var(--muted-foreground);'}">
            ${soundOn ? ICONS.volume : ICONS.volumeX}
            <span>${soundOn ? '微音效：已开启' : '微音效：已静音'}</span>
          </button>
          <button type="button" data-action="replay-onboarding"
            class="m-tap px-3 py-2.5 rounded-2xl border border-[var(--border)] bg-[var(--content)] text-xs font-semibold flex items-center justify-center gap-1.5 text-[var(--foreground)]">
            ${ICONS.sparkles}
            <span>重温新手引导</span>
          </button>
        </div>
        <div class="ios-seg grid-cols-3">
          <button type="button" class="ios-seg-btn" data-action="set-set-tab" data-tab="image" data-active="${st === 'image'}">生图时机</button>
          <button type="button" class="ios-seg-btn" data-action="set-set-tab" data-tab="known" data-active="${st === 'known'}">熟词屏蔽</button>
          <button type="button" class="ios-seg-btn" data-action="set-set-tab" data-tab="export" data-active="${st === 'export'}">同步与导出</button>
        </div>
        ${st === 'image' ? `
          <div class="space-y-2">
            ${policies.map(p => `
              <button type="button" data-action="set-img-policy" data-policy="${p.id}"
                class="m-tap w-full p-3 rounded-2xl border text-left space-y-0.5"
                style="${pol === p.id ? 'border-color:var(--primary); background:color-mix(in srgb, var(--primary) 8%, var(--card));' : 'border-color:var(--border); background:var(--card);'}">
                <div class="flex items-center justify-between text-xs font-bold"><span>${p.title}</span>${pol === p.id ? `<span style="color:var(--primary)">✓</span>` : ''}</div>
                <p class="text-xs text-[var(--muted-foreground)] m-0">${p.desc}</p>
              </button>
            `).join('')}
          </div>
        ` : st === 'known' ? `
          <div class="space-y-3">
            <div class="flex gap-2">
              <input id="m-known-inp" type="text" placeholder="添加已认识的词…" class="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs" />
              <button type="button" data-action="add-known-manual" class="px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold">屏蔽</button>
            </div>
            <div class="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
              ${state.knownWords.map(k => `<span class="px-2.5 py-1 rounded-full bg-[var(--content)] text-xs font-mono inline-flex items-center gap-1">${esc(k)} <button type="button" data-action="rm-known" data-word="${esc(k)}">×</button></span>`).join('')}
            </div>
          </div>
        ` : `
          <div class="space-y-2.5">
            <button type="button" data-action="cloud-push" class="m-tap w-full py-3 rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold flex items-center justify-center gap-2">${ICONS.cloud}<span>同步学习进度到服务端</span></button>
            <button type="button" data-action="cloud-pull" class="m-tap w-full py-3 rounded-2xl bg-[var(--content)] text-xs font-semibold flex items-center justify-center gap-2">${ICONS.refresh}<span>从服务端恢复进度</span></button>
            <button type="button" data-action="export-anki" class="m-tap w-full py-3 rounded-2xl bg-[var(--content)] text-xs font-semibold flex items-center justify-center gap-2">${ICONS.download}<span>导出 Anki 卡片 (.tsv)</span></button>
            <button type="button" data-action="export-json" class="m-tap w-full py-3 rounded-2xl bg-[var(--content)] text-xs font-semibold flex items-center justify-center gap-2">${ICONS.download}<span>导出 JSON 备份</span></button>
            <button type="button" data-action="reset-all" class="w-full py-2 text-xs text-[var(--muted-foreground)]">重置演示数据</button>
          </div>
        `}
      </div>
    `;
  } else if (ui.sheet.type === 'feed-filter') {
    content = renderFeedFilterSheet(ctx);
  } else if (ui.sheet.type === 'reader-tools') {
    content = renderReaderToolsSheet(ctx);
  } else if (ui.sheet.type === 'garden-switcher') {
    content = renderGardenSwitcherSheet(ctx);
  }

  return renderBottomSheetFrame(content);
}

const THEME_CYCLE = ['sunlight', 'coral', 'paper', 'aurora'];
const THEME_NAMES = {
  sunlight: '🌻 日光植物园',
  coral: '🪸 活力珊瑚',
  paper: '📖 护眼暖纸',
  aurora: '🌌 极光深色'
};

function renderApp() {
  const activeTheme = state.settings.theme || 'sunlight';
  applyTheme(activeTheme);

  if (!state.onboardingDone) {
    const onboardingHtml = renderOnboarding(ctx);
    if (onboardingHtml) return `${onboardingHtml}${renderErrorBanner(ctx)}`;
  }
  if (ui.speakingOpen) {
    const speakingHtml = renderSpeakingScreen(ctx);
    if (speakingHtml) return `${speakingHtml}${renderErrorBanner(ctx)}`;
  }
  if (ui.quizOpen || ui.morphemeOpen) return `${renderQuizScreen(ctx)}${renderErrorBanner(ctx)}`;
  if (ui.studyOpen) return `${renderStudyScreen(ctx)}${renderErrorBanner(ctx)}`;

  // Normalize legacy 'curve' tab cleanly into unified Garden tab ('tree')
  if (ui.tab === 'curve') {
    ui.tab = 'tree';
    ui.gardenSub = 'curve';
  }

  const dueCount = getDueItems().length;
  const isFeedTab = ui.tab === 'today';
  const tabs = [
    { id: 'today', label: '刷', icon: ICONS.feed, badge: dueCount },
    { id: 'read', label: '读', icon: ICONS.read, badge: 0 },
    { id: 'tree', label: '树', icon: ICONS.tree, badge: 0 }
  ];
  const viewHtml = ui.tab === 'today' ? renderTodayTab(ctx)
    : ui.tab === 'read' ? renderReadTab(ctx)
    : renderTreeTab(ctx);

  return `
    <div class="mobile-shell ${isFeedTab ? 'is-feed-shell' : ''}">
      <main class="flex-1 ${isFeedTab ? 'feed-main' : 'pb-24'}">${viewHtml}</main>

      <nav class="app-tabbar fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-30 border-t border-[var(--border)] px-3 pt-1.5 pb-2 grid grid-cols-3" aria-label="主导航">
        ${tabs.map(t => {
          const act = ui.tab === t.id;
          return `
            <button type="button" data-tab="${t.id}" aria-current="${act ? 'page' : 'false'}"
              class="m-tap relative flex flex-col items-center justify-center min-h-[44px] py-1 gap-0.5 text-xs ${act ? 'font-extrabold' : 'text-[var(--muted-foreground)] font-semibold'}"
              style="${act ? 'color:var(--primary);' : ''}">
              <span class="relative">${t.icon}${t.badge > 0 && !act ? `<span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-xs leading-4 text-center font-bold">${t.badge}</span>` : ''}</span>
              <span class="inline-flex items-center gap-0.5">${t.label}${act ? '<span class="opacity-70">▾</span>' : ''}</span>
            </button>
          `;
        }).join('')}
      </nav>
    </div>

    ${renderBottomSheet()}
    ${renderBusyOverlay(aiStatus.busyMsg, `${aiStatus.llmModel} 正在深度思考…`)}
    ${renderErrorBanner(ctx)}
  `;
}

function render() {
  const root = document.getElementById('app-root');
  if (root) safeRender(renderApp, root, ctx);
  bindInputs();
}

function bindInputs() {
  document.getElementById('m-chunk-cloze')?.addEventListener('change', e => { ui.chunkCloze = e.target.checked; render(); });
  document.getElementById('m-imp-title')?.addEventListener('input', e => { ui.importTitle = e.target.value; });
  document.getElementById('m-imp-text')?.addEventListener('input', e => { ui.importText = e.target.value; });
  document.getElementById('m-imp-url')?.addEventListener('input', e => { ui.importUrl = e.target.value; });

  if (ui.speakingOpen) bindSpeakingEvents(ctx);
  else if (ui.studyOpen) bindStudyEvents(ctx);
  else if (!ui.quizOpen && !ui.morphemeOpen) {
    if (ui.tab === 'today') bindFeedEvents(ctx);
    if (ui.tab === 'read') bindReaderEvents(ctx);
    if (ui.tab === 'tree') { bindTreeEvents(ctx); bindCurveEvents(ctx); bindOutputEvents(ctx); }
  }
}

document.addEventListener('click', async (e) => {
  const tabBtn = e.target.closest('nav.app-tabbar [data-tab]');
  if (tabBtn) {
    const nextTab = tabBtn.dataset.tab;
    ctx.playSound('tap');
    // Tapping the already-active tab opens its single-hand bottom options drawer (Iceberg!)
    if (ui.tab === nextTab) {
      const sheetType = nextTab === 'today' ? 'feed-filter' : nextTab === 'read' ? 'reader-tools' : 'garden-switcher';
      ui.sheet = ui.sheet?.type === sheetType ? null : { type: sheetType };
      render();
      return;
    }
    stopShadowing();
    stopStoryRadio();
    stopFeedAudio();
    ui.tab = nextTab;
    ui.sheet = null;
    render();
    return;
  }

  const el = e.target.closest('[data-action]');
  if (!el) return;
  const act = el.dataset.action;
  if ((act === 'close-sheet-bg' || act === 'close-lightbox-bg') && e.target !== el) return;

  // Delegate to active feature modules first
  if (handleA11yAction(act, el, ctx)) return;
  if (!state.onboardingDone && handleOnboardingAction(act, el, ctx)) return;
  if (handleSpeakingAction(act, el, ctx)) return;
  if (handleQuizAction(act, el, ctx)) return;
  if (ui.studyOpen && handleStudyAction(act, el, ctx)) return;
  if (handleFeedAction(act, el, ctx)) return;
  if (handleReaderAction(act, el, ctx)) return;
  if (handleTreeAction(act, el, ctx)) return;
  if (handleCurveAction(act, el, ctx)) return;
  if (handleOutputAction(act, el, ctx)) return;

  switch (act) {
    case 'speak': speakText(el.dataset.text || ''); break;
    case 'start-study': ctx.playSound('tap'); ctx.startStudy(el.dataset.mode || 'mixed', el.dataset.filter || 'due'); break;
    case 'start-ai-quiz': ctx.playSound('tap'); ctx.launchAiQuiz(el.dataset.focus || 'mixed'); break;
    case 'open-speaking': ctx.playSound('tap'); stopFeedAudio(); ctx.openSpeakingCoach(el.dataset.mode || 'roleplay'); break;
    case 'open-story-radio': ctx.playSound('tap'); stopFeedAudio(); ctx.openSpeakingCoach('radio'); break;
    case 'toggle-sound': {
      state.settings.soundEnabled = state.settings.soundEnabled === false;
      saveState();
      if (state.settings.soundEnabled) ctx.playSound('correct');
      showToast(state.settings.soundEnabled ? '微音效已开启' : '微音效已静音');
      render(); break;
    }
    case 'replay-onboarding': {
      state.onboardingDone = false;
      ui.onboardingStep = 0;
      ui.sheet = null;
      saveState();
      render(); break;
    }
    case 'cycle-theme': {
      const cur = state.settings.theme || 'sunlight';
      const next = THEME_CYCLE[(THEME_CYCLE.indexOf(cur) + 1) % THEME_CYCLE.length];
      state.settings.theme = next; saveState();
      ctx.playSound('tap');
      showToast(`已切换：${THEME_NAMES[next] || next}`);
      render(); break;
    }
    case 'set-theme': {
      const next = THEME_CYCLE.includes(el.dataset.theme) ? el.dataset.theme : 'sunlight';
      state.settings.theme = next; saveState();
      ctx.playSound('tap');
      showToast(`已切换：${THEME_NAMES[next] || next}`);
      render(); break;
    }
    case 'close-lightbox':
    case 'close-lightbox-bg': ui.lightbox = null; render(); break;
    case 'open-passage': stopShadowing(); ui.activePassageId = el.dataset.id; ui.tab = 'read'; ui.sheet = null; render(); break;
    case 'reanalyze-ai': {
      const p = state.passages.find(x => x.id === el.dataset.id);
      if (p) { ui.sheet = null; runAiPassageAnalysis(p); }
      break;
    }
    case 'slice-passage-to-feed': {
      const p = state.passages.find(x => x.id === el.dataset.id);
      if (!p) break;
      stopShadowing();
      const a = getPassageViewData(p), t = Date.now();
      let nw = 0, nc = 0;
      a.words.forEach(w => { if (!state.deckWords[w.word]) { state.deckWords[w.word] = { ...w, reps: 0, stability: 0.6, difficulty: 5.2, ease: 2.5, lastReviewed: t, nextReview: t, lapses: 0 }; nw++; } });
      a.chunks.forEach(c => { if (!state.deckChunks[c.id]) { state.deckChunks[c.id] = { ...c, reps: 0, stability: 0.8, difficulty: 5.0, ease: 2.5, lastReviewed: t, nextReview: t }; nc++; } });
      a.patterns.forEach(pt => { if (!state.deckPatterns.some(x => x.id === pt.id)) state.deckPatterns.push({ ...pt, reps: 0, stability: 1.0, difficulty: 5.0, ease: 2.5, lastReviewed: t, nextReview: t }); });
      saveState();
      showToast(nw + nc > 0 ? `已入库 ${nw} 难词 + ${nc} 语块 · 切片开刷！` : '已将本篇切进竖屏刷流！');
      launchPassageSwipeFeed(ctx, p.id);
      break;
    }
    case 'commit-passage': {
      const p = state.passages.find(x => x.id === el.dataset.id);
      if (!p) break;
      const a = getPassageViewData(p), t = Date.now();
      let nw = 0, nc = 0;
      a.words.forEach(w => { if (!state.deckWords[w.word]) { state.deckWords[w.word] = { ...w, reps: 0, stability: 0.6, difficulty: 5.2, ease: 2.5, lastReviewed: t, nextReview: t, lapses: 0 }; nw++; } });
      a.chunks.forEach(c => { if (!state.deckChunks[c.id]) { state.deckChunks[c.id] = { ...c, reps: 0, stability: 0.8, difficulty: 5.0, ease: 2.5, lastReviewed: t, nextReview: t }; nc++; } });
      a.patterns.forEach(pt => { if (!state.deckPatterns.some(x => x.id === pt.id)) state.deckPatterns.push({ ...pt, reps: 0, stability: 1.0, difficulty: 5.0, ease: 2.5, lastReviewed: t, nextReview: t }); });
      saveState();
      if (nw === 0 && nc === 0) launchPassageSwipeFeed(ctx, p.id);
      else { ctx.playSound('correct'); showToast(`已入库 ${nw} 难词 + ${nc} Chunk`); render(); }
      break;
    }
    case 'open-word': ui.sheet = { type: 'word', wordObj: findWord(el.dataset.word) }; render(); break;
    case 'open-chunk': {
      const ch = state.chunksDb.find(x => x.id === el.dataset.id) || state.deckChunks[el.dataset.id];
      if (ch) { ui.sheet = { type: 'chunk', chunkObj: ch }; render(); }
      break;
    }
    case 'open-import': ui.sheet = { type: 'import' }; render(); break;
    case 'open-settings': ui.sheet = { type: 'settings' }; render(); break;
    case 'close-sheet':
    case 'close-sheet-bg': ui.sheet = null; render(); break;
    case 'set-import-mode': ui.importMode = el.dataset.mode; render(); break;
    case 'jump-root': ui.selectedRootId = el.dataset.root; ui.gardenSub = 'roots'; ui.treeSub = 'roots'; ui.tab = 'tree'; ui.sheet = null; render(); break;
    case 'gen-word-image': {
      const w = findWord(el.dataset.word);
      requestMnemonicImage({ kind: 'word', target: w.word, meaning: w.zh, formula: w.formula, imageHint: w.imageHint, triggerReason: '手动一键生成' });
      break;
    }
    case 'gen-root-image': {
      const r = state.rootsDb[el.dataset.root];
      if (r) requestMnemonicImage({ kind: 'root', target: r.id, meaning: `${r.root} ${r.meaning}`, formula: r.metaphor, imageHint: r.imageHint, triggerReason: '词根母图锚点' });
      break;
    }
    case 'add-word': {
      const w = findWord(el.dataset.word), t = Date.now();
      state.deckWords[w.word] = { ...w, reps: 0, stability: 0.6, difficulty: 5.2, ease: 2.5, lastReviewed: t, nextReview: t, lapses: 0 };
      saveState(); showToast(`已加入「${w.word}」`); render(); break;
    }
    case 'review-word': ctx.startStudy('etymology', 'all', el.dataset.word); break;
    case 'mark-known': {
      const w = el.dataset.word;
      if (w && !state.knownWords.includes(w)) { state.knownWords.unshift(w); delete state.deckWords[w]; saveState(); ui.sheet = null; showToast(`已屏蔽「${w}」`); render(); }
      break;
    }
    case 'add-chunk': {
      const ch = state.chunksDb.find(x => x.id === el.dataset.id), t = Date.now();
      if (ch) { state.deckChunks[ch.id] = { ...ch, reps: 0, stability: 0.8, difficulty: 5.0, ease: 2.5, lastReviewed: t, nextReview: t }; saveState(); showToast('已加入 Chunk'); render(); }
      break;
    }
    case 'fill-sample': { const sp = SAMPLE_PASSAGES[Number(el.dataset.idx)]; if (sp) { ui.importTitle = sp.title; ui.importText = sp.text; render(); } break; }
    case 'submit-import': {
      const txt = (ui.importText || '').trim();
      if (txt.length < 12) { showToast('请先粘贴英文内容'); break; }
      const id = 'p_' + Date.now();
      const np = { id, title: (ui.importTitle || '').trim() || 'AI 精读资料', category: '自定义导入', text: txt, importedAt: Date.now(), aiResult: null };
      state.passages.unshift(np); saveState();
      ui.activePassageId = id; ui.sheet = null; ui.importTitle = ''; ui.importText = ''; ui.tab = 'read';
      render();
      runAiPassageAnalysis(np);
      break;
    }
    case 'fetch-import-url': {
      const url = (ui.importUrl || '').trim();
      if (!/^https?:\/\//i.test(url)) { showToast('请输入有效的 http(s) 文章链接'); break; }
      ui.sheet = null;
      aiStatus.busyMsg = '正在抓取网页英文正文…';
      render();
      try {
        const res = await ctx.apiPost('/api/ai/fetch-url', { url });
        const id = 'p_' + Date.now();
        const np = { id, title: res.title || '网页文章精读', category: '网页导入', text: res.text, importedAt: Date.now(), aiResult: null };
        state.passages.unshift(np); saveState();
        ui.activePassageId = id; ui.importUrl = ''; ui.tab = 'read';
        aiStatus.busyMsg = '';
        render();
        runAiPassageAnalysis(np);
      } catch (err) {
        aiStatus.busyMsg = '';
        showToast(`抓取失败：${err.message}`);
        render();
      }
      break;
    }
    case 'set-set-tab': ui.settingsTab = el.dataset.tab; render(); break;
    case 'set-img-policy': state.settings.imagePolicy = el.dataset.policy; saveState(); showToast('生图时机策略已更新'); render(); break;
    case 'add-known-manual': {
      const w = normalizeWord(document.getElementById('m-known-inp')?.value || '');
      if (w && !state.knownWords.includes(w)) { state.knownWords.unshift(w); saveState(); showToast(`已屏蔽「${w}」`); render(); }
      break;
    }
    case 'rm-known': state.knownWords = state.knownWords.filter(x => x !== el.dataset.word); saveState(); render(); break;
    case 'cloud-push': {
      try {
        await syncStateToServer(state, state.settings.apiBase);
        showToast('学习进度已同步至服务端！');
      } catch (err) { showToast(`同步失败：${err.message}`); }
      render(); break;
    }
    case 'cloud-pull': {
      const res = await loadStateFromServer(state.settings.apiBase);
      if (res && res.state && res.state.deckWords) {
        Object.assign(state, res.state);
        saveState();
        showToast('已从服务端恢复最新学习进度！');
      } else {
        showToast('服务端暂无已保存的同步备份');
      }
      render(); break;
    }
    case 'export-anki': {
      const rows = ['Front\tBack\tTags'];
      Object.values(state.deckWords).forEach(w => rows.push(`${w.word} ${w.ipa || ''}\t${w.zh} | ${w.formula || ''}\tLexiRoot::${w.rootId}`));
      Object.values(state.deckChunks).forEach(c => rows.push(`[Chunk] ${c.zh}\t${c.phrase} | ${c.example || ''}\tLexiRoot::Chunk`));
      downloadFile('lexiroot_anki.tsv', rows.join('\n'), 'text/tab-separated-values;charset=utf-8'); showToast('已导出 Anki 卡片'); break;
    }
    case 'export-json': downloadFile('lexiroot_backup.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8'); showToast('已导出 JSON 备份'); break;
    case 'reset-all': resetState(); ui.sheet = null; showToast('已重置演示数据'); render(); break;
  }
});

// Boot: initialize A11y & error boundary, handle PWA shortcut params, render immediately, then hydrate AI status
initA11yAndErrorBoundary(ctx);
try {
  const params = new URLSearchParams(location.search);
  const tabParam = params.get('tab');
  const actionParam = params.get('action');
  if (['today', 'read', 'tree', 'curve'].includes(tabParam)) ui.tab = tabParam;
  if (actionParam === 'study') { state.onboardingDone = true; ctx.startStudy('mixed', 'due'); }
  else if (actionParam === 'speaking') { state.onboardingDone = true; ctx.openSpeakingCoach('roleplay'); }
  else if (actionParam === 'radio') { state.onboardingDone = true; ctx.openSpeakingCoach('radio'); }
  else if (actionParam === 'quiz') { state.onboardingDone = true; ctx.launchAiQuiz('mixed'); }
} catch {}

render();
checkBackendHealth(state.settings.apiBase).then(async (h) => {
  if (h && h.ok) {
    const imgRes = await fetchCachedImagesList(state.settings.apiBase);
    let updated = false;
    (imgRes.images || []).forEach(img => {
      const k = `${img.kind || 'word'}:${String(img.target || '').toLowerCase()}`;
      if (img.target && !state.images[k]) {
        state.images[k] = { url: img.url, prompt: img.prompt, target: img.target, kind: img.kind, triggerReason: img.triggerReason, createdAt: img.createdAt };
        updated = true;
      }
    });
    if (updated) saveState();
  }
  render();
});

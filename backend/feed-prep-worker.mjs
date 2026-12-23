import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  IMAGES_DIR,
  getConfig,
  getPreparedFeedStore,
  savePreparedFeedStore
} from './storage.mjs';
import { callLLM, extractJsonFromText } from './ai-engine.mjs';
import { generateMnemonicImage } from './image-pipeline.mjs';

const STARTER_PACK_ID = 'pack_starter_b1_v4';

// ============================================================================
// Real Photography Visual Engine (3-Tier Resolution):
//   1. Direct AI Image Generation (when IMAGE_API_KEY is configured)
//   2. Real Web Photo Search & Local Disk Cache (Wikimedia Commons landscape JPG)
//   3. Bundled High-Res Real Editorial Photographs (/assets/feed/*.jpg)
// ============================================================================

export const CURATED_PHOTO_MAP = {
  plate: '/assets/feed/plate.jpg',
  battery: '/assets/feed/battery.jpg',
  steps: '/assets/feed/steps.jpg',
  bulb: '/assets/feed/bulb.jpg',
  fire: '/assets/feed/fire.jpg',
  bridge: '/assets/feed/bridge.jpg',
  wave: '/assets/feed/wave.jpg',
  coffee: '/assets/feed/coffee.jpg',
  compass: '/assets/feed/compass.jpg'
};

export function getCuratedPhotoUrl(motif = 'compass') {
  return CURATED_PHOTO_MAP[motif] || CURATED_PHOTO_MAP.compass;
}

export async function fetchWebPhotoToCache({ query, key = '' } = {}) {
  const cleanQuery = String(query || '').replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanQuery || cleanQuery.length < 3) return null;

  fs.mkdirSync(IMAGES_DIR, { recursive: true });
  const hash = crypto.createHash('sha1').update(`webphoto|${key || cleanQuery.toLowerCase()}`).digest('hex').slice(0, 14);
  const filename = `web_${hash}.jpg`;
  const fullPath = path.join(IMAGES_DIR, filename);

  if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > 4096) {
    return `/images/${filename}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=6&gsrsearch=${encodeURIComponent(cleanQuery)}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=840&format=json&origin=*`;
    const res = await fetch(apiUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'LexiRootAI/3.0 (English Learning Feed)' }
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const pages = Object.values(data?.query?.pages || {});
    const candidate = pages
      .map(p => p?.imageinfo?.[0])
      .find(info => {
        if (!info) return false;
        const mime = String(info.mime || '').toLowerCase();
        const isPhoto = mime === 'image/jpeg' || mime === 'image/webp';
        const w = Number(info.thumbwidth || info.width || 0);
        const h = Number(info.thumbheight || info.height || 0);
        return isPhoto && w >= 500 && h >= 260 && w >= h * 1.15 && (info.thumburl || info.url);
      });

    if (!candidate) return null;
    const imgUrl = candidate.thumburl || candidate.url;
    const imgRes = await fetch(imgUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'LexiRootAI/3.0 (English Learning Feed)' }
    });
    if (!imgRes.ok) return null;
    const arr = await imgRes.arrayBuffer();
    const buf = Buffer.from(arr);
    if (buf.length < 4096 || buf.length > 3 * 1024 * 1024) return null;
    fs.writeFileSync(fullPath, buf);
    return `/images/${filename}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// Curated B1-B2 Default Starter Pack & Preset Topic Packs
// Practical, immediately useful everyday/workplace English (never overly academic!)
// ============================================================================

const STARTER_CARDS_RAW = [
  {
    id: 'starter_u1',
    type: 'upgrade',
    level: 'B1',
    topic: '职场与日常',
    headlinePre: '一个语块，',
    headlineMark: '地道说“我忙爆了”',
    headlineSub: "少说 I'm very busy → 用 on my plate 委婉又有画面感",
    chunk: 'have a lot on my plate',
    basicPhrase: "I'm very busy this week.",
    nativePhrase: "I have a lot on my plate",
    ipa: "/ə lɒt ɒn maɪ pleɪt/",
    zh: "手头的事情排满了（非常忙）",
    whyBetter: "直接说 very busy 偏生硬；老外用 on my plate（盘子里堆满了），委婉礼貌又特别有画面感。",
    chunkWords: [
      { word: 'plate', ipa: '/pleɪt/', zh: '盘子 → 比喻“待办任务盘”' },
      { word: 'a lot on', ipa: '/ə lɒt ɒn/', zh: '堆满在…之上（表负荷重）' }
    ],
    exampleEn: "I'd love to help with the slides, but I have a lot on my plate this week.",
    exampleZh: "我很想帮你做 PPT，但这周我手上的事情真的排满了。",
    sentenceChunks: [
      { en: "I'd love to help", zh: '我很想帮忙' },
      { en: 'with the slides,', zh: '做这份 PPT，' },
      { en: 'but I have a lot on my plate', zh: '但我手头事排满了', core: true },
      { en: 'this week.', zh: '这周。' }
    ],
    needsVisual: true,
    visualMotif: 'plate',
    visualPrompt: 'Warm sunlit editorial photograph of a tidy yet busy wooden desk with laptop, notebooks, sticky notes, and coffee mug, natural light, no text',
    visualCaption: '桌面积满任务 = 手头排得满满当当'
  },
  {
    id: 'starter_c1',
    type: 'collocation',
    level: 'B1',
    topic: '职场与日常',
    headlinePre: '累到没电？',
    headlineMark: '别只说 very tired',
    headlineSub: '用 burnout 语块，精准表达“被彻底掏空”',
    chunk: 'prevent burnout',
    word: 'burnout',
    ipa: '/ˈbɜːrnaʊt/',
    pos: 'n.',
    zh: '精力耗尽；职业/学习倦怠',
    hook: 'burn（烧）+ out（光）= 像电池彻底烧干一样，不是普通累，是“一点电都没了”。',
    chunkWords: [
      { word: 'prevent', ipa: '/prɪˈvent/', zh: '提前防止、避免' },
      { word: 'burn + out', ipa: '/ˈbɜːrnaʊt/', zh: '烧光 → 精力透支/倦怠' }
    ],
    collocations: [
      { en: 'prevent burnout', zh: '避免精力透支' },
      { en: 'feel completely burned out', zh: '感觉被彻底掏空' }
    ],
    exampleEn: "Taking a short walk after lunch really helps me prevent burnout.",
    exampleZh: "午饭后散一小会儿步，真的能帮我避免精力透支。",
    sentenceChunks: [
      { en: 'Taking a short walk', zh: '散一小会儿步' },
      { en: 'after lunch', zh: '午饭后' },
      { en: 'really helps me', zh: '真的能帮我' },
      { en: 'prevent burnout.', zh: '避免精力透支。', core: true }
    ],
    needsVisual: true,
    visualMotif: 'battery',
    visualPrompt: 'Cinematic natural light lifestyle photograph of a creative worker taking a quiet pause beside herbal tea and closed laptop, no text',
    visualCaption: 'burn + out = 电量烧干，停下来回回血'
  },
  {
    id: 'starter_t1',
    type: 'trap',
    level: 'B1',
    topic: '高频易混坑',
    headlinePre: '一字之差，',
    headlineMark: '90% 的人常说反',
    headlineSub: '“现在已经习惯了” vs “过去常常”，2 秒分清',
    chunk: 'be used to doing',
    stem: "I _____ getting up early now, so 7 a.m. feels easy.",
    fullSentence: "I am used to getting up early now, so 7 a.m. feels easy.",
    clue: "想表达「我现在已经习惯早起了」，该选哪一个？",
    options: [
      { label: "am used to", hint: "现在习惯于 + doing" },
      { label: "used to", hint: "过去常常 + do" }
    ],
    answerIndex: 0,
    tip: "秒记口诀：有 be（am/is/are used to）= 现在已经习惯了（后接 doing）；没 be（used to）= 以前常常但现在不了（后接动词原形）。",
    needsVisual: false
  },
  {
    id: 'starter_d1',
    type: 'deconstruct',
    level: 'B2',
    topic: '轻松读外刊',
    headlinePre: '按语块拆长句，',
    headlineMark: '一眼看懂还能套用',
    headlineSub: '学会 matter far more than 语块，讲观点立刻高级',
    chunk: 'matter far more than',
    fullSentence: "Small daily habits matter far more than occasional bursts of motivation.",
    backbone: "Small habits matter far more than motivation.",
    zh: "每天的小习惯，远比偶尔的三分钟热度重要得多。",
    pattern: "A matter(s) far more than B",
    patternZh: "A 远比 B 重要得多（表达观点、写总结百搭高级句型）",
    chunkWords: [
      { word: 'matter', ipa: '/ˈmætər/', zh: '作动词 = 重要、有分量' },
      { word: 'far more than', ipa: '/fɑːr mɔːr ðæn/', zh: '远胜于、远远超过' }
    ],
    sentenceChunks: [
      { en: 'Small daily habits', zh: '每天的小习惯' },
      { en: 'matter far more than', zh: '远比……重要得多', core: true },
      { en: 'occasional bursts', zh: '偶尔的爆发' },
      { en: 'of motivation.', zh: '（三分钟热度）动力。' }
    ],
    swapExamples: [
      { en: "Clear communication matters far more than perfect grammar.", zh: "清晰沟通远比语法完美重要得多。" },
      { en: "Showing up every day matters far more than studying for 5 hours once.", zh: "每天露面学一点，远比偶尔猛学五小时重要。" }
    ],
    needsVisual: true,
    visualMotif: 'steps',
    visualPrompt: 'Inspiring golden-hour editorial photograph of sunlit natural stone steps climbing through a lush green garden path, no text',
    visualCaption: '每天稳稳迈一步，远胜偶尔爆发'
  },
  {
    id: 'starter_u2',
    type: 'upgrade',
    level: 'B1',
    topic: '地道口语',
    headlinePre: '开会接话，',
    headlineMark: '别总夸 very good',
    headlineSub: '用 make a lot of sense，听起来既认同又专业',
    chunk: 'make a lot of sense',
    basicPhrase: "I think your idea is very good.",
    nativePhrase: "That makes a lot of sense",
    ipa: "/ðæt meɪks ə lɒt əv sens/",
    zh: "这很有道理 / 我非常认同",
    whyBetter: "开会或聊天接话时，very good 听起来像老师夸学生；That makes a lot of sense 既自然又专业。",
    chunkWords: [
      { word: 'make sense', ipa: '/meɪk sens/', zh: '合情合理、讲得通' },
      { word: 'a lot of', ipa: '/ə lɒt əv/', zh: '强调“非常有道理”' }
    ],
    exampleEn: "Starting with a small test group? Yeah, that makes a lot of sense.",
    exampleZh: "先从小范围测试开始？嗯，这听起来很有道理。",
    sentenceChunks: [
      { en: 'Starting with', zh: '先从……开始' },
      { en: 'a small test group?', zh: '一个小测试组？' },
      { en: 'Yeah, that makes a lot of sense.', zh: '嗯，这非常有道理。', core: true }
    ],
    needsVisual: true,
    visualMotif: 'bulb',
    visualPrompt: 'Warm candid lifestyle photograph of two friendly professionals smiling over coffee and an open notebook in a sunlit studio, no text',
    visualCaption: '听完立刻接一句：That makes a lot of sense!'
  },
  {
    id: 'starter_c2',
    type: 'collocation',
    level: 'B1',
    topic: '日常高频',
    headlinePre: '万能高频语块，',
    headlineMark: '搞定“想明白/解决”',
    headlineSub: '从算账到解决难题，老外天天挂在嘴边的 figure out',
    chunk: 'figure out a way',
    word: 'figure out',
    ipa: '/ˈfɪɡjər aʊt/',
    pos: 'phr. v.',
    zh: '想明白；搞清楚；找到办法',
    hook: '比 solve / understand 更地道百搭：从算账到解决人生难题，老外天天都在说 figure out。',
    chunkWords: [
      { word: 'figure', ipa: '/ˈfɪɡjər/', zh: '原指“算数字” → 琢磨、推演' },
      { word: 'out', ipa: '/aʊt/', zh: '得出结果 → 彻底搞明白' }
    ],
    collocations: [
      { en: 'figure out a way', zh: '想出一个办法' },
      { en: 'figure out what went wrong', zh: '搞清楚哪儿出了问题' }
    ],
    exampleEn: "Don't stress too much—we'll figure out a way together.",
    exampleZh: "别太焦虑了，我们一起总会想出办法的。",
    sentenceChunks: [
      { en: "Don't stress too much—", zh: '别太焦虑了——' },
      { en: "we'll figure out a way", zh: '我们总会想出办法', core: true },
      { en: 'together.', zh: '一起搞定。' }
    ],
    needsVisual: true,
    visualMotif: 'compass',
    visualPrompt: 'Crisp editorial photograph of a brass pocket compass on a linen notebook beside a fountain pen, warm sunlight, no text',
    visualCaption: '琢磨出路：figure out a way'
  },
  {
    id: 'starter_u3',
    type: 'upgrade',
    level: 'B2',
    topic: '职场与日常',
    headlinePre: '“雪上加霜”，',
    headlineMark: '口语和书面这样升格',
    headlineSub: '日常用 make matters worse，正式邮件用 exacerbate',
    chunk: 'make matters worse',
    basicPhrase: "Don't make the problem worse.",
    nativePhrase: "Don't make matters worse",
    ipa: "/meɪk ˈmætərz wɜːrs/",
    zh: "别让事情雪上加霜（书面词：exacerbate）",
    whyBetter: "口语里用 make matters worse 最自然；如果是写邮件或读外刊，更正式的升级词是 exacerbate。",
    chunkWords: [
      { word: 'matters', ipa: '/ˈmætərz/', zh: '复数指“眼下的局面/事态”' },
      { word: 'exacerbate', ipa: '/ɪɡˈzæsərbeɪt/', zh: '书面进阶词：使恶化' }
    ],
    exampleEn: "Rushing the launch without testing will only make matters worse.",
    exampleZh: "不测试就仓促上线，只会让情况雪上加霜。",
    sentenceChunks: [
      { en: 'Rushing the launch', zh: '仓促上线' },
      { en: 'without testing', zh: '不经测试' },
      { en: 'will only make matters worse.', zh: '只会让局面雪上加霜。', core: true }
    ],
    needsVisual: true,
    visualMotif: 'fire',
    visualPrompt: 'Dramatic close-up real macro photograph of warm glowing campfire embers and tiny golden sparks, twilight bokeh, no text',
    visualCaption: '口语 make matters worse · 书面 exacerbate'
  },
  {
    id: 'starter_t2',
    type: 'trap',
    level: 'B2',
    topic: '高频易混坑',
    headlinePre: '写邮件最易错，',
    headlineMark: 'affect 还是 effect？',
    headlineSub: '1 秒记牢动词与名词，以后写英文再也不犹豫',
    chunk: 'affect your focus',
    stem: "Lack of sleep can seriously _____ your focus the next day.",
    fullSentence: "Lack of sleep can seriously affect your focus the next day.",
    clue: "这里缺一个动词「影响」，选 affect 还是 effect？",
    options: [
      { label: "affect", hint: "动词 · 影响（Action）" },
      { label: "effect", hint: "名词 · 效果/结果（End）" }
    ],
    answerIndex: 0,
    tip: "一秒不混：A 开头的 affect = Action（动作，动词“影响”）；E 开头的 effect = End result（结果，名词“效果”）。",
    needsVisual: false
  },
  {
    id: 'starter_d2',
    type: 'deconstruct',
    level: 'B1',
    topic: '实用句型',
    headlinePre: '提建议神句块，',
    headlineMark: '与其等不如先做',
    headlineSub: '掌握 Instead of + doing 语块，对比表达超丝滑',
    chunk: 'Instead of waiting for',
    fullSentence: "Instead of waiting for the perfect moment, start with what you already have.",
    backbone: "Start with what you already have.",
    zh: "与其苦等完美时机，不如先用手头现有的条件开始。",
    pattern: "Instead of + doing A, do B",
    patternZh: "与其做 A，不如做 B（给建议、做对比最好用的句型）",
    chunkWords: [
      { word: 'instead of', ipa: '/ɪnˈsted əv/', zh: '与其…不如（后必接 doing）' },
      { word: 'start with', ipa: '/stɑːrt wɪð/', zh: '先从…着手开始' }
    ],
    sentenceChunks: [
      { en: 'Instead of waiting', zh: '与其干等', core: true },
      { en: 'for the perfect moment,', zh: '所谓完美时机，' },
      { en: 'start with', zh: '不如先着手用' },
      { en: 'what you already have.', zh: '你手头已有的条件。' }
    ],
    swapExamples: [
      { en: "Instead of memorizing long lists, learn words in short sentences.", zh: "与其死背长单词表，不如在短句里记词。" },
      { en: "Instead of worrying all night, write down one small next step.", zh: "与其整晚焦虑，不如写下一个微小行动。" }
    ],
    needsVisual: true,
    visualMotif: 'bridge',
    visualPrompt: 'Serene editorial landscape photograph of a wooden boardwalk bridge across a calm misty lake toward sunrise, no text',
    visualCaption: '先迈第一步：Instead of waiting, start now'
  },
  {
    id: 'starter_c3',
    type: 'collocation',
    level: 'B1',
    topic: '日常高频',
    headlinePre: '周末回血，',
    headlineMark: '给大脑充个电',
    headlineSub: '老外说“休息恢复精力”，最爱用 recharge 语块',
    chunk: 'recharge your batteries',
    word: 'recharge',
    ipa: '/ˌriːˈtʃɑːrdʒ/',
    pos: 'v.',
    zh: '重新充电；恢复精力',
    hook: 're-（再次）+ charge（充电）：既能给手机充电，也能说给自己周末“回血”。',
    chunkWords: [
      { word: 're- + charge', ipa: '/ˌriːˈtʃɑːrdʒ/', zh: '再充电 → 恢复元气' },
      { word: 'batteries', ipa: '/ˈbætəriz/', zh: '比喻人的精力条/电量' }
    ],
    collocations: [
      { en: 'recharge your batteries', zh: '给自己充充电、回回血' },
      { en: 'need a weekend to recharge', zh: '需要一个周末恢复精力' }
    ],
    exampleEn: "I'm turning off work notifications tonight so I can properly recharge.",
    exampleZh: "我今晚要把工作通知都关掉，好好给自己充充电。",
    sentenceChunks: [
      { en: "I'm turning off", zh: '我要关掉' },
      { en: 'work notifications tonight', zh: '今晚的工作提醒' },
      { en: 'so I can properly recharge.', zh: '好让我彻底充个电。', core: true }
    ],
    needsVisual: true,
    visualMotif: 'wave',
    visualPrompt: 'Calm cinematic real photograph of gentle turquoise ocean waves rolling onto warm sunlit sand at sunset, no text',
    visualCaption: '给大脑和身体回回血：recharge your batteries'
  }
];

export const PRESET_TOPICS = {
  workplace: {
    id: 'workplace',
    label: '💼 职场高频地道替换',
    level: 'B1-B2',
    description: '开会、写邮件、同步进度直接能用的自然表达',
    cards: [
      {
        id: 'wp_u1',
        type: 'upgrade',
        level: 'B1',
        topic: '职场高频替换',
        basicPhrase: "Let's talk about this later.",
        nativePhrase: "Let's circle back to this",
        ipa: "/ˈsɜːrkl bæk/",
        zh: "我们稍后再回头讨论这个",
        whyBetter: "硅谷和外企开会最高频的礼貌收尾句：不打断当前议题，又不显得敷衍。",
        exampleEn: "Great point—let's circle back to this right after we confirm the budget.",
        exampleZh: "很好的观点，我们确认完预算后马上回头聊这个。",
        needsVisual: true,
        visualMotif: 'compass',
        visualPrompt: 'Minimalist modern illustration of a sleek circular compass arrow looping gracefully back to a glowing bookmark point, warm amber and cobalt tones, no text',
        visualCaption: '绕一圈再精准回到这个话题'
      },
      {
        id: 'wp_c1',
        type: 'collocation',
        level: 'B1',
        topic: '职场高频替换',
        word: 'on the same page',
        ipa: '/ɒn ðə seɪm peɪdʒ/',
        pos: 'idiom',
        zh: '达成共识；信息对齐',
        hook: '所有人翻到“同一页”= 同步了最新进度、想法一致，不再各说各话。',
        collocations: [
          { en: 'make sure we are on the same page', zh: '确保我们信息对齐' },
          { en: 'get everyone on the same page', zh: '让大家达成共识' }
        ],
        exampleEn: "Let's do a quick 5-minute sync just to make sure we're on the same page.",
        exampleZh: "咱们花 5 分钟快速对齐一下，确保大家理解一致。",
        needsVisual: true,
        visualMotif: 'bridge',
        visualPrompt: 'Clean editorial illustration of two aligned open pages connected by a glowing teal bridge beam, crisp minimalist style, no text',
        visualCaption: '翻到同一页 = 团队信息完全对齐'
      },
      {
        id: 'wp_d1',
        type: 'deconstruct',
        level: 'B2',
        topic: '职场高频替换',
        fullSentence: "Could you walk me through how this feature works from a user's perspective?",
        backbone: "Could you walk me through how this feature works?",
        zh: "你能从用户的视角，一步步带我过一下这个功能是怎么运转的吗？",
        pattern: "Could you walk me through + ...?",
        patternZh: "你能一步步带我过一遍……吗？（比 explain 更温和、更像同事协作）",
        swapExamples: [
          { en: "Could you walk me through the timeline for next week?", zh: "你能带我过一下下周的时间线吗？" },
          { en: "Let me walk you through the main updates in two minutes.", zh: "我花两分钟带你过一下核心更新。" }
        ],
        needsVisual: true,
        visualMotif: 'steps',
        visualPrompt: 'Warm editorial illustration of clear numbered stepping stones lighting up one by one along a smooth path, soft blue and coral palette, no text',
        visualCaption: 'walk someone through = 一步步带人走一遍'
      },
      {
        id: 'wp_t1',
        type: 'trap',
        level: 'B1',
        topic: '职场高频替换',
        stem: "Thanks for the quick _____ — that saves us a lot of time.",
        fullSentence: "Thanks for the quick heads-up — that saves us a lot of time.",
        clue: "想感谢同事「提前打招呼 / 提前提醒」，最地道的词是？",
        options: [
          { label: "heads-up", hint: "提前提醒 / 预警" },
          { label: "notice", hint: "正式通知 / 公告" }
        ],
        answerIndex: 0,
        tip: "同事私聊提前提醒用 heads-up 最亲切地道；notice 偏官方公告或辞职通知（give two weeks' notice）。",
        needsVisual: false
      },
      {
        id: 'wp_u2',
        type: 'upgrade',
        level: 'B2',
        topic: '职场高频替换',
        basicPhrase: "I will tell you when I have news.",
        nativePhrase: "I'll keep you in the loop",
        ipa: "/kiːp juː ɪn ðə luːp/",
        zh: "有新进展我会随时同步你",
        whyBetter: "比 tell you later 显得靠谱得多，传达“我把你放在核心信息圈里，不会忘”。",
        exampleEn: "I'm still waiting on the client's reply, but I'll keep you in the loop.",
        exampleZh: "我还在等客户回复，有消息我第一时间同步你。",
        needsVisual: false
      }
    ]
  },
  daily: {
    id: 'daily',
    label: '☕ 日常口语救命句',
    level: 'B1',
    description: '聊天、点单、表达情绪时最自然顺口的高频表达',
    cards: [
      {
        id: 'dy_u1',
        type: 'upgrade',
        level: 'B1',
        topic: '日常口语救命句',
        basicPhrase: "I am very tired today.",
        nativePhrase: "I'm totally wiped out",
        ipa: "/ˈwaɪpt aʊt/",
        zh: "我今天彻底累瘫了",
        whyBetter: "和朋友吐槽时说 very tired 太课本腔；wiped out（精疲力竭）生动自然一百倍。",
        exampleEn: "After running errands all afternoon, I'm totally wiped out.",
        exampleZh: "跑了一下午杂事，我现在彻底累瘫了。",
        needsVisual: true,
        visualMotif: 'battery',
        visualPrompt: 'Soft warm editorial illustration of a cozy couch with a sleepy cloud and low battery icon resting peacefully, pastel cream and coral tones, no text',
        visualCaption: '电量彻底清空 = totally wiped out'
      },
      {
        id: 'dy_c1',
        type: 'collocation',
        level: 'B1',
        topic: '日常口语救命句',
        word: 'catch up',
        ipa: '/kætʃ ʌp/',
        pos: 'phr. v.',
        zh: '叙旧聊天；补回落下的进度',
        hook: '跟很久没见的朋友约饭聊天，英文里不说 chat together，最地道的就是 catch up！',
        collocations: [
          { en: 'catch up over coffee', zh: '喝杯咖啡叙叙旧' },
          { en: 'catch up on sleep', zh: '周末补补觉' }
        ],
        exampleEn: "It's been ages! Let's catch up over coffee sometime next week.",
        exampleZh: "好久不见啦！下周找时间喝杯咖啡叙叙旧吧。",
        needsVisual: true,
        visualMotif: 'coffee',
        visualPrompt: 'Warm overhead editorial photograph of two ceramic latte cups on a sunlit wooden cafe table with morning light, authentic photography, no text',
        visualCaption: '约咖啡叙旧：catch up over coffee'
      },
      {
        id: 'dy_d1',
        type: 'deconstruct',
        level: 'B1',
        topic: '日常口语救命句',
        fullSentence: "No worries at all—take your time and text me whenever you're ready.",
        backbone: "Take your time and text me whenever you're ready.",
        zh: "完全没关系，慢慢来，你准备好了随时给我发消息就行。",
        pattern: "No worries at all — take your time.",
        patternZh: "完全没事，慢慢来（高情商回应别人迟到或道歉的万能句）",
        swapExamples: [
          { en: "No worries at all, traffic is crazy around this hour.", zh: "完全没事，这个点路上堵得要命。" },
          { en: "Take your time—there's no rush to decide today.", zh: "慢慢来，今天不着急做决定。" }
        ],
        needsVisual: false
      },
      {
        id: 'dy_t1',
        type: 'trap',
        level: 'B1',
        topic: '日常口语救命句',
        stem: "I'm really looking forward to _____ you this weekend!",
        fullSentence: "I'm really looking forward to seeing you this weekend!",
        clue: "老外最常考错的语法细节：look forward to 后面接什么？",
        options: [
          { label: "seeing", hint: "介词 to + doing" },
          { label: "see", hint: "动词原形" }
        ],
        answerIndex: 0,
        tip: "这里的 to 是介词（朝向），所以后面必须接动名词 seeing，写成 look forward to see 是一眼露馅的经典错！",
        needsVisual: false
      },
      {
        id: 'dy_u2',
        type: 'upgrade',
        level: 'B1',
        topic: '日常口语救命句',
        basicPhrase: "Let's decide later depending on the situation.",
        nativePhrase: "Let's play it by ear",
        ipa: "/pleɪ ɪt baɪ ɪər/",
        zh: "咱们到时候看情况再定吧",
        whyBetter: "原意是“不看乐谱，凭耳朵即兴演奏”，日常约周末、定行程超常用！",
        exampleEn: "The weather looks unpredictable, so let's just play it by ear.",
        exampleZh: "这天气看着说不准，咱们到时候见机行事吧。",
        needsVisual: true,
        visualMotif: 'compass',
        visualPrompt: 'Playful minimalist illustration of floating musical notes drifting around a gentle cloud and sun, warm yellow and sky blue tones, no text',
        visualCaption: '随听随弹 = 到时候看情况随机应变'
      }
    ]
  },
  reading: {
    id: 'reading',
    label: '📰 轻松外刊与思维表达',
    level: 'B2',
    description: '把高阶观点用简洁地道的方式说出来（拒绝晦涩生僻词）',
    cards: [
      {
        id: 'rd_d1',
        type: 'deconstruct',
        level: 'B2',
        topic: '轻松读外刊',
        fullSentence: "Good sleep is far from a luxury; it is the foundation of clear thinking.",
        backbone: "Good sleep is the foundation of clear thinking.",
        zh: "优质睡眠绝非奢侈品，它是清晰思考的基石。",
        pattern: "X is far from Y; it is ...",
        patternZh: "X 远非 Y，而是……（外刊最爱的“先破后立”高分句型）",
        swapExamples: [
          { en: "Saying no is far from rude; it is a sign of healthy boundaries.", zh: "说不绝非没礼貌，而是健康边界感的体现。" },
          { en: "Learning a language is far from a sprint; it is a daily rhythm.", zh: "学语言绝非百米冲刺，而是一种日常节奏。" }
        ],
        needsVisual: true,
        visualMotif: 'bridge',
        visualPrompt: 'Editorial minimalist illustration of a calm moonlight bridge resting on solid stone pillars above still water, deep blue and mint palette, no text',
        visualCaption: '先破后立：far from A; it is B'
      },
      {
        id: 'rd_c1',
        type: 'collocation',
        level: 'B2',
        topic: '轻松读外刊',
        word: 'trade-off',
        ipa: '/ˈtreɪd ɒf/',
        pos: 'n.',
        zh: '权衡；取舍（有得必有失）',
        hook: '做产品、做人生选择都绕不开 trade-off：你用一点 A 去换一点 B。',
        collocations: [
          { en: 'a clear trade-off between A and B', zh: 'A 与 B 之间的明显取舍' },
          { en: 'weigh the trade-offs', zh: '权衡利弊得失' }
        ],
        exampleEn: "Working remotely offers flexibility, but there's always a trade-off with team bonding.",
        exampleZh: "远程办公很灵活，但在团队凝聚力上总要有所取舍。",
        needsVisual: true,
        visualMotif: 'plate',
        visualPrompt: 'Clean balanced editorial illustration of a minimalist scale balancing a glowing clock and a tiny cozy house, warm ivory and emerald palette, no text',
        visualCaption: '有得必有失：weigh the trade-offs'
      },
      {
        id: 'rd_u1',
        type: 'upgrade',
        level: 'B2',
        topic: '轻松读外刊',
        basicPhrase: "This problem happens everywhere.",
        nativePhrase: "This challenge is surprisingly common",
        ipa: "/sərˈpraɪzɪŋli ˈkɒmən/",
        zh: "这个难题其实出奇地普遍",
        whyBetter: "用副词 surprisingly + common 取代绝对化的 everywhere，表达立刻更有分寸感和说服力。",
        exampleEn: "Feeling stuck after two weeks of learning a skill is surprisingly common.",
        exampleZh: "学一项技能两周后遇到瓶颈，其实出奇地普遍。",
        needsVisual: false
      },
      {
        id: 'rd_t1',
        type: 'trap',
        level: 'B2',
        topic: '轻松读外刊',
        stem: "The new app is _____ simple—even my parents figured it out in a minute.",
        fullSentence: "The new app is remarkably simple—even my parents figured it out in a minute.",
        clue: "想夸产品「惊人地简洁」，选 remarkably 还是 hardly？",
        options: [
          { label: "remarkably", hint: "惊人地、非常" },
          { label: "hardly", hint: "几乎不（表否定！）" }
        ],
        answerIndex: 0,
        tip: "别把 hardly 记成“努力地”！hardly = 几乎不（否定词）；夸东西“出奇地好/简单”用 remarkably 或 surprisingly。",
        needsVisual: false
      }
    ]
  }
};

// Lightweight built-in practical B1-B2 mini-lexicon for zero-config user text enrichment
const PRACTICAL_LEXICON = {
  ephemeral: {
    ipa: '/ɪˈfemərəl/',
    pos: 'adj.',
    level: 'B2',
    zh: '短暂的；转瞬即逝的',
    hook: 'epi-（在…之上）+ hemer（一天）= 只有一天寿命的，像清晨露水或爆款热点一样转瞬即逝。',
    collocations: [
      { en: 'ephemeral trends', zh: '昙花一现的潮流' },
      { en: 'ephemeral beauty', zh: '转瞬即逝的美' }
    ],
    exampleEn: "Most viral trends on social media are ephemeral, fading within a week.",
    exampleZh: "社交媒体上大多数爆红潮流都转瞬即逝，一周内就凉了。",
    motif: 'wave'
  },
  resilient: {
    ipa: '/rɪˈzɪliənt/',
    pos: 'adj.',
    level: 'B2',
    zh: '有韧性的；能迅速恢复的',
    hook: 're-（回）+ sil（跳）= 像弹簧或竹子一样，被压弯后能迅速弹回来。',
    collocations: [
      { en: 'build resilient habits', zh: '养成抗打断的好习惯' },
      { en: 'stay resilient under pressure', zh: '在压力下保持韧性' }
    ],
    exampleEn: "Consistent sleep helps your brain stay resilient during stressful weeks.",
    exampleZh: "规律睡眠能帮大脑在高压周里依然保持韧性。",
    motif: 'bridge'
  },
  exacerbate: {
    ipa: '/ɪɡˈzæsərbeɪt/',
    pos: 'v.',
    level: 'B2',
    zh: '使恶化；让情况雪上加霜',
    hook: '比 make it worse 高一档的外刊高频词：ex-（彻底）+ acerb（尖锐/苦涩）= 把痛点弄得更刺痛。',
    collocations: [
      { en: 'exacerbate the problem', zh: '让问题雪上加霜' },
      { en: 'exacerbate stress', zh: '加剧焦虑压力' }
    ],
    exampleEn: "Scrolling your phone at midnight can exacerbate sleep problems.",
    exampleZh: "半夜刷手机只会让睡眠问题雪上加霜。",
    motif: 'fire'
  },
  procrastinate: {
    ipa: '/prəˈkræstɪneɪt/',
    pos: 'v.',
    level: 'B2',
    zh: '拖延；把事往后推',
    hook: 'pro-（向前）+ crastin（明天）= 什么事都推到“明天再说”。',
    collocations: [
      { en: 'stop procrastinating', zh: '别再拖延了' },
      { en: 'procrastinate on a big task', zh: '对一项大任务一拖再拖' }
    ],
    exampleEn: "We often procrastinate not because we're lazy, but because a task feels too vague.",
    exampleZh: "我们拖延往往不是因为懒，而是因为任务太模糊无从下手。",
    motif: 'steps'
  },
  consolidate: {
    ipa: '/kənˈsɒlɪdeɪt/',
    pos: 'v.',
    level: 'B2',
    zh: '巩固；整合强化',
    hook: 'con-（一起）+ solid（坚固）= 把松散的知识点压实变牢固。',
    collocations: [
      { en: 'consolidate new memories', zh: '巩固新记忆' },
      { en: 'consolidate your skills', zh: '夯实你的技能' }
    ],
    exampleEn: "Deep sleep is when your brain consolidates what you learned during the day.",
    exampleZh: "深度睡眠正是大脑巩固白天所学知识的时候。",
    motif: 'steps'
  },
  deprivation: {
    ipa: '/ˌdeprɪˈveɪʃn/',
    pos: 'n.',
    level: 'B2',
    zh: '匮乏；剥夺（尤指睡眠不足）',
    hook: '日常最常见搭配就是 sleep deprivation（睡眠不足），读健康和科技文章几乎必遇。',
    collocations: [
      { en: 'chronic sleep deprivation', zh: '长期睡眠不足' },
      { en: 'effects of sleep deprivation', zh: '缺觉带来的后果' }
    ],
    exampleEn: "Even mild sleep deprivation makes it harder to stay patient and focused.",
    exampleZh: "哪怕轻微缺觉，也会让人更难保持耐心和专注。",
    motif: 'battery'
  },
  deliberate: {
    ipa: '/dɪˈlɪbərət/',
    pos: 'adj.',
    level: 'B2',
    zh: '刻意的；深思熟虑的',
    hook: '不是随便做做，而是有意识、有目标地做——比如“刻意练习（deliberate practice）”。',
    collocations: [
      { en: 'deliberate practice', zh: '刻意练习' },
      { en: 'a deliberate choice', zh: '深思熟虑的选择' }
    ],
    exampleEn: "Ten minutes of deliberate practice beats an hour of passive scrolling.",
    exampleZh: "十分钟刻意练习，胜过一小时漫无目的地刷屏。",
    motif: 'compass'
  },
  perspective: {
    ipa: '/pərˈspektɪv/',
    pos: 'n.',
    level: 'B1',
    zh: '视角；看问题的角度',
    hook: 'per-（穿透）+ spect（看）= 换个角度看透全局，职场讨论高频词。',
    collocations: [
      { en: 'from a user perspective', zh: '从用户视角来看' },
      { en: 'put things in perspective', zh: '客观看待事情' }
    ],
    exampleEn: "Talking to someone outside your team can give you a fresh perspective.",
    exampleZh: "和团队外的人聊一聊，往往能给你一个全新的视角。",
    motif: 'compass'
  },
  sustainable: {
    ipa: '/səˈsteɪnəbl/',
    pos: 'adj.',
    level: 'B2',
    zh: '可持续的；能长期坚持的',
    hook: 'sus-（在下面）+ tain（托住）= 下面稳稳托住，才能长期持续下去。',
    collocations: [
      { en: 'a sustainable pace', zh: '能长期坚持的节奏' },
      { en: 'sustainable growth', zh: '可持续增长' }
    ],
    exampleEn: "The best study plan is a sustainable one you can follow even on tired days.",
    exampleZh: "最好的学习计划，是累的时候也能坚持下去的可持续节奏。",
    motif: 'steps'
  },
  overwhelmed: {
    ipa: '/ˌoʊvərˈwelmd/',
    pos: 'adj.',
    level: 'B1',
    zh: '不堪重负的；被淹没的',
    hook: 'over-（超过）+ whelm（淹没）= 任务/信息多到像大浪一样把自己淹没了。',
    collocations: [
      { en: 'feel overwhelmed by work', zh: '被工作压得喘不过气' },
      { en: 'avoid getting overwhelmed', zh: '避免陷入信息过载' }
    ],
    exampleEn: "Break the project into three small steps whenever you feel overwhelmed.",
    exampleZh: "觉得喘不过气的时候，把项目拆成三个小步骤。",
    motif: 'plate'
  }
};

const SIMPLE_STOP_WORDS = new Set([
  'the','and','for','that','with','this','from','have','your','what','when','where','which',
  'their','there','about','would','could','should','into','more','than','very','just','also',
  'only','some','many','much','such','most','make','makes','made','take','takes','took',
  'being','been','were','will','they','them','then','these','those','because','while',
  'through','before','after','every','other','still','even','over','under','between',
  'people','things','something','anything','really','actually','always','never','often'
]);

const PATTERN_RULES = [
  {
    re: /\bfar from\b/i,
    pattern: 'X is far from Y',
    patternZh: 'X 远非 Y（比 not 更地道有力）',
    swaps: [
      { en: 'The task is far from finished.', zh: '这项任务还远未完成。' },
      { en: 'Learning English is far from boring when you read topics you love.', zh: '读自己喜欢的话题时，学英语绝不无聊。' }
    ]
  },
  {
    re: /\binstead of\b/i,
    pattern: 'Instead of + doing A, do B',
    patternZh: '与其做 A，不如做 B（最实用的对比建议句型）',
    swaps: [
      { en: 'Instead of checking email first, finish one key task.', zh: '与其先看邮件，不如先完成一件核心任务。' },
      { en: 'Instead of translating word by word, read for the main idea.', zh: '与其逐词翻译，不如先抓住主旨。' }
    ]
  },
  {
    re: /\brather than\b/i,
    pattern: 'do A rather than B',
    patternZh: '选择做 A 而不是 B（清晰表态常用句型）',
    swaps: [
      { en: 'Focus on everyday phrases rather than rare words.', zh: '聚焦日常实用短语，而不是生僻词。' },
      { en: 'Listen to short clips rather than long lectures.', zh: '听短音频片段，而不是冗长讲座。' }
    ]
  },
  {
    re: /\bnot only\b/i,
    pattern: 'not only A, but also B',
    patternZh: '不仅 A，而且 B（递进强调句型）',
    swaps: [
      { en: 'Reading aloud not only builds confidence, but also improves rhythm.', zh: '朗读不仅建立自信，还能改善语感节奏。' },
      { en: 'Short breaks not only rest your eyes, but also boost creativity.', zh: '短暂休息不仅放松眼睛，还能激发灵感。' }
    ]
  },
  {
    re: /\bmore than\b/i,
    pattern: 'A matters more than B',
    patternZh: 'A 比 B 更重要（简短有力的观点句型）',
    swaps: [
      { en: 'Daily consistency matters more than talent.', zh: '每天坚持比天赋更重要。' },
      { en: 'Real context matters more than isolated flashcards.', zh: '真实语境比孤立背单词卡更重要。' }
    ]
  },
  {
    re: /\bwhen it comes to\b/i,
    pattern: 'When it comes to + doing/noun, ...',
    patternZh: '说到 / 一提到……（引出话题最顺口的句型）',
    swaps: [
      { en: 'When it comes to speaking, confidence beats perfection.', zh: '说到口语，自信胜过完美。' },
      { en: 'When it comes to habits, start embarrassingly small.', zh: '一提到养习惯，起步越小越好。' }
    ]
  }
];

// ============================================================================
// Optional Free Dictionary Lookup (Zero-Key Real IPA + Real Definition)
// ============================================================================

async function lookupFreeDictionary(word) {
  const clean = String(word || '').toLowerCase().replace(/[^a-z-]/g, '');
  if (!clean || clean.length < 3) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) return null;
    const arr = await res.json().catch(() => null);
    const entry = Array.isArray(arr) ? arr[0] : null;
    if (!entry) return null;
    const ipa = entry.phonetic || (entry.phonetics || []).find(p => p?.text)?.text || '';
    const audioUrl = (entry.phonetics || []).find(p => p?.audio)?.audio || '';
    const meaning = (entry.meanings || [])[0];
    const defObj = meaning?.definitions?.[0];
    return {
      word: clean,
      ipa,
      audioUrl,
      pos: meaning?.partOfSpeech ? `${meaning.partOfSpeech.slice(0, 4)}.` : '',
      enDef: defObj?.definition || '',
      exampleEn: defObj?.example || ''
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// Card Visual Materialization (AI Image -> Real Web Photo -> Curated Real JPG)
// ============================================================================

async function attachVisualToCard(card, { allowAiImage = true, allowWebPhoto = true } = {}) {
  if (!card || !card.needsVisual) return card;
  if (card.imageUrl && (card.imageUrl.startsWith('/images/') || card.imageUrl.startsWith('/assets/feed/'))) {
    return card;
  }

  const cfg = getConfig();
  const keyBase = card.nativePhrase || card.word || card.pattern || card.id || 'card';
  const motif = card.visualMotif || (
    card.type === 'upgrade' ? 'fire'
      : card.type === 'deconstruct' ? 'steps'
        : card.type === 'collocation' ? 'bulb'
          : 'compass'
  );

  // Tier 1: Real AI Direct Image Generation (when IMAGE_API_KEY is configured)
  if (allowAiImage && cfg.imageApiKey && card.visualPrompt) {
    try {
      const img = await generateMnemonicImage({
        kind: 'word',
        target: `feed_${String(keyBase).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28)}`,
        meaning: card.zh || card.patternZh || '',
        formula: card.visualCaption || '',
        imageHint: card.visualPrompt,
        triggerReason: '后台备课视觉导演实景生图'
      });
      if (img?.url) {
        return { ...card, imageUrl: img.url, imageSource: 'ai' };
      }
    } catch {
      // Gracefully fall through to real web photo / curated photo
    }
  }

  // Tier 2: Real Web Photo Search & Local Disk Cache (for custom user-fed / LLM queries)
  const webQuery = card.visualQuery || (card.isUserFed ? (card.word || card.nativePhrase || '') : '');
  if (allowWebPhoto && webQuery) {
    const cachedWebUrl = await fetchWebPhotoToCache({
      query: webQuery,
      key: `${card.id || keyBase}_${webQuery}`
    });
    if (cachedWebUrl) {
      return { ...card, imageUrl: cachedWebUrl, imageSource: 'web_photo' };
    }
  }

  // Tier 3: Bundled High-Res Curated Real Editorial Photographs (/assets/feed/*.jpg)
  return {
    ...card,
    imageUrl: getCuratedPhotoUrl(motif),
    imageSource: 'photo'
  };
}

// ============================================================================
// Starter Pack Hydration (Guarantees Rich B1-B2 Real-Photo Cards on First Launch!)
// ============================================================================

export function ensureStarterPack() {
  const store = getPreparedFeedStore();
  // Remove legacy starter packs if present so users immediately get v4 chunk-first photography cards
  store.packs = (store.packs || []).filter(p => !['pack_starter_b1_v1', 'pack_starter_b1_v2', 'pack_starter_b1_v3'].includes(p.id));

  const existing = store.packs.find(p => p.id === STARTER_PACK_ID);
  if (existing && Array.isArray(existing.cards) && existing.cards.length >= 6) {
    existing.cards.forEach(c => {
      if (c.needsVisual && (!c.imageUrl || c.imageUrl.endsWith('.svg'))) {
        c.imageUrl = getCuratedPhotoUrl(c.visualMotif || 'compass');
        c.imageSource = 'photo';
      }
    });
    return existing;
  }

  const hydratedCards = STARTER_CARDS_RAW.map(c => {
    if (!c.needsVisual) return { ...c };
    return {
      ...c,
      imageUrl: getCuratedPhotoUrl(c.visualMotif || 'compass'),
      imageSource: 'photo'
    };
  });

  const starterPack = {
    id: STARTER_PACK_ID,
    title: '新手体验包 · 实用 B1–B2 语块海报',
    subtitle: '精选 10 张以 Chunk 语块拆解单词与例句的实景信息图卡',
    level: 'B1-B2',
    sourceKind: 'starter',
    isStarter: true,
    createdAt: Date.now(),
    cards: hydratedCards
  };

  store.packs = [starterPack, ...store.packs.filter(p => p.id !== STARTER_PACK_ID)];
  savePreparedFeedStore(store);
  return starterPack;
}

// ============================================================================
// Stage 1A: Real LLM Director Curation (when LLM_API_KEY is configured)
// ============================================================================

async function curateCardsWithLLM({ sourceText, topic, level = 'B1', knownWords = [], painWords = [] }) {
  const levelGuide =
    level === 'A2' || level === 'B1'
      ? 'B1 轻松实用级（日常沟通、常见职场表达，坚决避开生僻 GRE/C2 学术难词，每张卡看完 3 秒就能在生活里用上）'
      : level === 'B2'
        ? 'B1-B2 实用进阶（地道职场、科技/生活外刊高频表达，清晰易懂）'
        : 'B2-C1 深度外刊级（高阶同义升级、长难句逻辑拆解）';

  const systemPrompt = `你是顶级的英语学习产品内容编导兼信息图海报设计师（面向中文母语学习者，采用“以 Chunk 语块为单位拆解单词与例句”的三步知识海报结构）。
你的任务是把用户投喂的素材或主题，精编成 5 张**高获得感、零废话、立刻能用上**的竖屏语块海报卡，并为最有画面感的 2~3 张卡设计真实摄影配图脚本。

难度严格控制在：${levelGuide}。
用户已掌握（不要重复教）：${knownWords.slice(0, 30).join(', ') || '无'}
用户近期遗忘痛点词（可自然融入 1 个）：${painWords.slice(0, 6).join(', ') || '无'}

每张卡片必须以 **Chunk（地道语块）** 为核心，同时包含：
- "headlinePre": "海报大标题前半句（4-7字）", "headlineMark": "黄底高亮核心短语（5-9字）", "headlineSub": "一句话副标题"
- "chunk": "核心英文语块（2-5词）"
- "chunkWords": [{"word":"语块内关键单词","ipa":"/音标/","zh":"放在该语块里的直白含义"}]（2个）
- "sentenceChunks": [{"en":"按意群切分的英文片段","zh":"对应中文","core":true或false}]（把完整例句拆成 3-4 个可直接跟读的语块，核心语块标 core:true）

你只能使用以下 4 种卡型（尽量混搭）：
1. "upgrade"（地道升级卡·告别中式英语）：
   { "type":"upgrade", "level":"B1", "topic":"...", "headlinePre":"...", "headlineMark":"...", "headlineSub":"...", "chunk":"核心地道语块", "basicPhrase":"中式/平庸说法", "nativePhrase":"地道自然说法", "ipa":"...", "zh":"准确中文意思", "whyBetter":"1句大白话讲清为什么这样说更地道", "chunkWords":[{"word":"...","ipa":"...","zh":"..."}], "exampleEn":"完整例句", "exampleZh":"精准中文翻译", "sentenceChunks":[{"en":"...","zh":"...","core":true}], "needsVisual":true/false, "visualMotif":"plate|battery|steps|fire|bulb|bridge|wave|coffee|compass", "visualQuery":"2-4 English keywords for real photo search", "visualPrompt":"Cinematic natural light real editorial photograph prompt, shallow depth of field, no text", "visualCaption":"10字以内中文画面说明" }
2. "collocation"（高频搭配语块卡）：
   { "type":"collocation", "level":"B1", "topic":"...", "headlinePre":"...", "headlineMark":"...", "headlineSub":"...", "chunk":"核心搭配语块", "word":"核心词", "ipa":"...", "pos":"v./n./adj./phr.", "zh":"准确中文释义", "hook":"1句超好记的大白话记忆钩子", "chunkWords":[{"word":"...","ipa":"...","zh":"..."}], "collocations":[{"en":"高频搭配1","zh":"中文"},{"en":"高频搭配2","zh":"中文"}], "exampleEn":"真实自然例句", "exampleZh":"精准中文翻译", "sentenceChunks":[{"en":"...","zh":"...","core":true}], "needsVisual":true/false, "visualMotif":"...", "visualQuery":"...", "visualPrompt":"...", "visualCaption":"..." }
3. "deconstruct"（原句语块剥壳卡）：
   { "type":"deconstruct", "level":"B1", "topic":"...", "headlinePre":"...", "headlineMark":"...", "headlineSub":"...", "chunk":"核心句型语块", "fullSentence":"完整英文好句（不超过24词）", "backbone":"核心主干", "zh":"信达雅中文意译", "pattern":"万能句型骨架", "patternZh":"一句话说明怎么用", "chunkWords":[{"word":"...","ipa":"...","zh":"..."}], "sentenceChunks":[{"en":"...","zh":"...","core":true}], "swapExamples":[{"en":"日常替换例句1","zh":"中文"},{"en":"日常替换例句2","zh":"中文"}], "needsVisual":true/false, "visualMotif":"...", "visualQuery":"...", "visualPrompt":"...", "visualCaption":"..." }
4. "trap"（真实易混陷阱 2 选 1）：
   { "type":"trap", "level":"B1", "topic":"...", "headlinePre":"...", "headlineMark":"...", "headlineSub":"...", "chunk":"正确核心语块", "stem":"带 _____ 的日常例句", "fullSentence":"完整正确句子", "clue":"简短中文提示", "options":[{"label":"选项A","hint":"短说明"},{"label":"选项B","hint":"短说明"}], "answerIndex":0或1, "tip":"1句一针见血的区分口诀", "needsVisual":false }

硬性要求：
- 只返回合法 JSON：{ "title": "精装卡包短标题（12字内）", "subtitle": "18字内亮点副标题", "cards": [ ...5张卡... ] }
- 所有字段必须完整有真干货，严禁出现"待解析"或占位废话！
- 精选恰好 2~3 张卡设置 "needsVisual": true，其余设为 false。`;

  const userPrompt = sourceText
    ? `请根据用户投喂的以下英语素材，以 Chunk 语块为单位，为他后台精编 5 张 ${level} 难度海报刷流卡：\n\n${sourceText.slice(0, 3500)}`
    : `请围绕主题「${topic || '职场与日常地道表达'}」，以 Chunk 语块为单位，为用户后台精编 5 张 ${level} 难度海报刷流卡。`;

  const raw = await callLLM({
    systemPrompt,
    userPrompt,
    temperature: 0.45,
    maxTokens: 3200
  });
  const parsed = extractJsonFromText(raw);
  if (!parsed || !Array.isArray(parsed.cards) || parsed.cards.length === 0) {
    throw new Error('LLM 未返回有效精编卡包');
  }

  const validTypes = new Set(['upgrade', 'collocation', 'deconstruct', 'trap']);
  const stamp = Date.now().toString(36);
  const cards = parsed.cards
    .filter(c => c && validTypes.has(c.type))
    .slice(0, 6)
    .map((c, idx) => ({
      ...c,
      id: `prep_${stamp}_${idx}`,
      level: c.level || level || 'B1',
      isUserFed: Boolean(sourceText)
    }));

  if (!cards.length) throw new Error('LLM 卡包解析后为空');

  return {
    title: String(parsed.title || (sourceText ? '我的投喂精编包' : `${topic || '今日'}精装卡包`)).slice(0, 26),
    subtitle: String(parsed.subtitle || `后台 AI 精编 · ${cards.length} 张 ${level} 实用卡`).slice(0, 48),
    cards
  };
}

// ============================================================================
// Stage 1B: Zero-Config Smart Curator (No LLM API Key Required!)
// Always delivers genuine, useful B1-B2 cards — NEVER empty placeholders!
// ============================================================================

async function curateCardsZeroConfig({ sourceText, topic, level = 'B1', knownWords = [] }) {
  const stamp = Date.now().toString(36);
  const cleanText = String(sourceText || '').replace(/\s+/g, ' ').trim();

  // 1. Preset topic shortcut (workplace / daily / reading)
  const topicKey = String(topic || '').toLowerCase();
  if (!cleanText && PRESET_TOPICS[topicKey]) {
    const preset = PRESET_TOPICS[topicKey];
    return {
      title: preset.label,
      subtitle: preset.description,
      cards: preset.cards.map((c, idx) => ({ ...c, id: `${preset.id}_${stamp}_${idx}` }))
    };
  }

  // If topic text mentions workplace / daily / reading without sourceText
  if (!cleanText) {
    const pick = /职场|工作|邮件|面试|work/i.test(topic || '')
      ? PRESET_TOPICS.workplace
      : /口语|日常|聊天|daily/i.test(topic || '')
        ? PRESET_TOPICS.daily
        : PRESET_TOPICS.reading;
    return {
      title: topic ? `✨ ${String(topic).slice(0, 14)} · 精装包` : pick.label,
      subtitle: pick.description,
      cards: pick.cards.map((c, idx) => ({ ...c, id: `topic_${stamp}_${idx}` }))
    };
  }

  const cards = [];
  const knownSet = new Set((knownWords || []).map(w => String(w).toLowerCase()));
  const wordsInText = (cleanText.match(/[A-Za-z][A-Za-z'-]{2,}/g) || []);
  const sentences = (cleanText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleanText]).map(s => s.trim()).filter(Boolean);

  // Single word input
  if (wordsInText.length <= 2 && cleanText.length <= 36 && !/[.!?]/.test(cleanText)) {
    const wk = wordsInText[0]?.toLowerCase() || cleanText.toLowerCase();
    const lex = PRACTICAL_LEXICON[wk];
    if (lex) {
      cards.push({
        id: `fed_${stamp}_0`,
        type: 'collocation',
        level: lex.level || level,
        topic: '📥 我的投喂',
        word: wk,
        ipa: lex.ipa,
        pos: lex.pos,
        zh: lex.zh,
        hook: lex.hook,
        collocations: lex.collocations,
        exampleEn: lex.exampleEn,
        exampleZh: lex.exampleZh,
        needsVisual: true,
        visualMotif: lex.motif || 'bulb',
        visualCaption: `${wk}：${lex.zh.slice(0, 14)}`,
        isUserFed: true
      });
    } else {
      const dict = await lookupFreeDictionary(wk);
      cards.push({
        id: `fed_${stamp}_0`,
        type: 'collocation',
        level: level || 'B1',
        topic: '📥 我的投喂',
        word: wk,
        ipa: dict?.ipa || '',
        pos: dict?.pos || 'word',
        zh: dict?.enDef ? `核心释义：${dict.enDef.slice(0, 72)}` : `自定义重点词：${wk}`,
        hook: dict?.enDef
          ? `记住这个核心含义：${dict.enDef}`
          : `在真实短句里连读两遍「${wk}」，比孤立拼写记得牢 3 倍。`,
        collocations: [
          { en: `use "${wk}" naturally`, zh: '在句中自然运用' },
          { en: `hear "${wk}" in context`, zh: '在语境中听辨' }
        ],
        exampleEn: dict?.exampleEn || `Try using "${wk}" in one short sentence about your day today.`,
        exampleZh: dict?.exampleEn ? '来自实时英英词典真实语境例句（轻点句子可跟读发音）' : '试着把刚投喂的词放进一句关于今天生活的短句里。',
        needsVisual: true,
        visualMotif: 'bulb',
        visualCaption: `重点记忆：${wk}`,
        isUserFed: true
      });
    }

    // Add 1 practical companion card so single-word pack still feels rich
    const companion = STARTER_CARDS_RAW.find(c => c.type === 'trap') || STARTER_CARDS_RAW[0];
    cards.push({ ...companion, id: `fed_${stamp}_1`, topic: '顺带避坑' });

    return {
      title: `精编词卡 · ${wk}`,
      subtitle: '后台已为你补全发音、搭配与记忆钩子',
      cards
    };
  }

  // Sentence or passage input:
  // 1. Deconstruct best sentence(s) with detected real patterns
  const usedSentIdx = new Set();
  for (let i = 0; i < sentences.length && cards.length < 2; i++) {
    const s = sentences[i];
    if (s.length < 18) continue;
    const matchedRule = PATTERN_RULES.find(r => r.re.test(s));
    if (matchedRule || i === 0) {
      usedSentIdx.add(i);
      const shortBackbone = s.length > 78 ? `${s.split(/[,;—]/)[0].trim()}.` : s;
      cards.push({
        id: `fed_${stamp}_d_${i}`,
        type: 'deconstruct',
        level: level || 'B1',
        topic: '📥 投喂原句剥壳',
        fullSentence: s,
        backbone: shortBackbone,
        zh: matchedRule
          ? `句型核心：${matchedRule.patternZh}（点击句子可听原音跟读）`
          : '先抓主干意思，再听一遍原音建立语感（配置 LLM Key 后自动生成信达雅整句精译）。',
        pattern: matchedRule ? matchedRule.pattern : '核心主干跟读法',
        patternZh: matchedRule ? matchedRule.patternZh : '先抓主谓宾主干，再把修饰语一块一块接上去',
        swapExamples: matchedRule ? matchedRule.swaps : [
          { en: 'Read the backbone aloud first, then add the details.', zh: '先大声读出主干，再顺滑加上细节修饰。' }
        ],
        needsVisual: cards.length === 0,
        visualMotif: 'steps',
        visualCaption: matchedRule ? matchedRule.pattern : '剥开修饰看主干',
        isUserFed: true
      });
    }
  }

  // 2. Extract high-value words from text (prioritizing rich built-in PRACTICAL_LEXICON first, then dictionaryapi)
  const uniqueTokens = [];
  const seen = new Set();
  for (const tok of wordsInText) {
    const clean = tok.toLowerCase().replace(/^'+|'+$/g, '');
    if (clean.length < 5 || SIMPLE_STOP_WORDS.has(clean) || knownSet.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    uniqueTokens.push(clean);
  }

  // Prioritize known rich lexicon hits
  const lexHits = uniqueTokens.filter(w => Boolean(PRACTICAL_LEXICON[w]));
  const otherHits = uniqueTokens.filter(w => !PRACTICAL_LEXICON[w]).sort((a, b) => b.length - a.length);
  const chosenWords = [...lexHits, ...otherHits].slice(0, 3);

  let visualBudget = 1; // already spent 1 on first deconstruct card
  for (let i = 0; i < chosenWords.length; i++) {
    const wk = chosenWords[i];
    const lex = PRACTICAL_LEXICON[wk];
    const srcSent = sentences.find(s => new RegExp(`\\b${wk}`, 'i').test(s)) || sentences[0] || '';
    if (lex) {
      cards.push({
        id: `fed_${stamp}_w_${i}`,
        type: 'collocation',
        level: lex.level || level,
        topic: '📥 投喂核心词',
        word: wk,
        ipa: lex.ipa,
        pos: lex.pos,
        zh: lex.zh,
        hook: lex.hook,
        collocations: lex.collocations,
        exampleEn: srcSent || lex.exampleEn,
        exampleZh: srcSent ? `原句精读 · ${lex.zh}` : lex.exampleZh,
        needsVisual: visualBudget < 2,
        visualMotif: lex.motif || 'bulb',
        visualCaption: `${wk} · ${lex.zh.slice(0, 12)}`,
        isUserFed: true
      });
      if (visualBudget < 2) visualBudget++;
    } else {
      const dict = await lookupFreeDictionary(wk);
      cards.push({
        id: `fed_${stamp}_w_${i}`,
        type: 'collocation',
        level: level || 'B2',
        topic: '📥 投喂核心词',
        word: wk,
        ipa: dict?.ipa || '',
        pos: dict?.pos || 'word',
        zh: dict?.enDef ? dict.enDef.slice(0, 78) : `来自你投喂的重点表达「${wk}」`,
        hook: dict?.enDef
          ? `在你的原句里重点听读「${wk}」，把词义和句子画面绑在一起记。`
          : `在原句里高频复现「${wk}」，先听原音再尝试用自己的话复述。`,
        collocations: [
          { en: wk, zh: '轻点听标准发音' }
        ],
        exampleEn: srcSent || dict?.exampleEn || `Notice how "${wk}" is used naturally here.`,
        exampleZh: '来自你刚刚投喂的真实上下文语境',
        needsVisual: visualBudget < 2,
        visualMotif: 'compass',
        visualCaption: `上下文聚焦：${wk}`,
        isUserFed: true
      });
      if (visualBudget < 2) visualBudget++;
    }
  }

  // 3. Add 1 quick trap quiz card based on extracted word so user actively tests recall
  if (chosenWords.length >= 1) {
    const target = chosenWords[0];
    const targetLex = PRACTICAL_LEXICON[target];
    const srcSent = sentences.find(s => new RegExp(`\\b${target}`, 'i').test(s));
    if (srcSent) {
      const stem = srcSent.replace(new RegExp(`\\b${target}[a-z]*\\b`, 'i'), '_____');
      const distractor = target === 'exacerbate' ? 'improve'
        : target === 'resilient' ? 'fragile'
          : target === 'deprivation' ? 'abundance'
            : 'ignore';
      cards.push({
        id: `fed_${stamp}_t_0`,
        type: 'trap',
        level: level || 'B2',
        topic: '⚡ 投喂语境秒测',
        stem,
        fullSentence: srcSent,
        clue: targetLex ? `填入表示「${targetLex.zh}」的词：` : '结合刚刚读过的原句，选出准确表达：',
        options: [
          { label: target, hint: targetLex ? targetLex.zh.slice(0, 12) : '原句核心词' },
          { label: distractor, hint: '干扰项' }
        ],
        answerIndex: 0,
        tip: targetLex
          ? `${target}（${targetLex.zh}）：${targetLex.hook}`
          : `原句使用的是 ${target}，多读一遍完整原句就能把语感锁死！`,
        needsVisual: false,
        isUserFed: true
      });
    }
  }

  const firstChunk = cleanText.slice(0, 24).trim();
  return {
    title: `📥 ${firstChunk}${cleanText.length > 24 ? '…' : ''}`,
    subtitle: `已提纯 ${cards.length} 张精装图文卡，可直接置顶开刷`,
    cards
  };
}

// ============================================================================
// Asynchronous Serialized Background Worker Queue
// ============================================================================

const jobQueue = [];
let workerRunning = false;

function updateJobRecord(jobId, patch) {
  const store = getPreparedFeedStore();
  const idx = store.jobs.findIndex(j => j.id === jobId);
  if (idx !== -1) {
    store.jobs[idx] = { ...store.jobs[idx], ...patch, updatedAt: Date.now() };
    savePreparedFeedStore(store);
    return store.jobs[idx];
  }
  return null;
}

async function processNextJob() {
  if (workerRunning) return;
  const next = jobQueue.shift();
  if (!next) return;

  workerRunning = true;
  const { jobId, payload } = next;
  const cfg = getConfig();

  try {
    updateJobRecord(jobId, {
      status: 'drafting',
      stage: cfg.llmApiKey ? '后台 LLM 正在精编内容与分镜…' : '后台正在提纯重点搭配与句型…',
      progress: 1,
      totalSteps: 4
    });

    let curated;
    if (cfg.llmApiKey) {
      try {
        curated = await curateCardsWithLLM(payload);
      } catch {
        curated = await curateCardsZeroConfig(payload);
      }
    } else {
      curated = await curateCardsZeroConfig(payload);
    }

    const visualCards = curated.cards.filter(c => c.needsVisual);
    const totalPaint = Math.max(1, visualCards.length);
    let painted = 0;

    updateJobRecord(jobId, {
      status: 'painting',
      stage: cfg.imageApiKey
        ? `视觉导演正在后台配图 (0/${totalPaint})…`
        : `正在封装专属概念插画 (0/${totalPaint})…`,
      progress: 2,
      totalSteps: 4
    });

    const enrichedCards = [];
    for (const card of curated.cards) {
      if (card.needsVisual) {
        const withImg = await attachVisualToCard(card, { allowAiImage: true });
        enrichedCards.push(withImg);
        painted++;
        updateJobRecord(jobId, {
          status: 'painting',
          stage: cfg.imageApiKey
            ? `视觉导演正在后台配图 (${painted}/${totalPaint})…`
            : `正在封装专属概念插画 (${painted}/${totalPaint})…`,
          progress: 3,
          totalSteps: 4
        });
      } else {
        enrichedCards.push(card);
      }
    }

    const packId = `pack_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const newPack = {
      id: packId,
      title: curated.title,
      subtitle: curated.subtitle,
      level: payload.level || 'B1',
      topic: payload.topic || '',
      sourceKind: payload.sourceText ? 'user_fed' : 'topic_prep',
      usedLLM: Boolean(cfg.llmApiKey),
      usedAiImage: enrichedCards.some(c => c.imageSource === 'ai'),
      createdAt: Date.now(),
      cards: enrichedCards
    };

    const store = getPreparedFeedStore();
    store.packs = [newPack, ...store.packs.filter(p => p.id !== packId)];
    savePreparedFeedStore(store);

    updateJobRecord(jobId, {
      status: 'ready',
      stage: `精装卡包已备好（${enrichedCards.length} 张图文卡）`,
      progress: 4,
      totalSteps: 4,
      packId,
      packTitle: newPack.title,
      cardCount: enrichedCards.length
    });
  } catch (err) {
    updateJobRecord(jobId, {
      status: 'error',
      stage: `备课失败：${err?.message || '请稍后重试'}`,
      error: err?.message || 'Unknown error'
    });
  } finally {
    workerRunning = false;
    if (jobQueue.length > 0) {
      setImmediate(processNextJob);
    }
  }
}

export function enqueueFeedPrepJob({
  sourceText = '',
  topic = '',
  level = 'B1',
  knownWords = [],
  painWords = []
} = {}) {
  ensureStarterPack();
  const cleanText = String(sourceText || '').trim();
  const cleanTopic = String(topic || '').trim();
  const normalizedLevel = ['A2', 'B1', 'B2', 'C1'].includes(String(level || '').toUpperCase())
    ? String(level).toUpperCase()
    : 'B1';

  if (!cleanText && !cleanTopic) {
    const err = new Error('请提供要学习的英文内容或选择一个主题');
    err.statusCode = 400;
    throw err;
  }

  const jobId = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const presetLabel = PRESET_TOPICS[cleanTopic.toLowerCase()]?.label;
  const label = presetLabel || (cleanText
    ? `${cleanText.slice(0, 22)}${cleanText.length > 22 ? '…' : ''}`
    : cleanTopic);

  const job = {
    id: jobId,
    title: label,
    level: normalizedLevel,
    sourceKind: cleanText ? 'user_fed' : 'topic_prep',
    status: 'queued',
    stage: '已加入后台备课队列…',
    progress: 0,
    totalSteps: 4,
    packId: null,
    cardCount: 0,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  const store = getPreparedFeedStore();
  store.jobs = [job, ...store.jobs.slice(0, 11)];
  savePreparedFeedStore(store);

  jobQueue.push({
    jobId,
    payload: {
      sourceText: cleanText,
      topic: cleanTopic,
      level: normalizedLevel,
      knownWords: Array.isArray(knownWords) ? knownWords : [],
      painWords: Array.isArray(painWords) ? painWords : []
    }
  });

  setImmediate(processNextJob);
  return job;
}

export function getPreparedFeedSnapshot() {
  ensureStarterPack();
  const store = getPreparedFeedStore();
  const cfg = getConfig();
  return {
    ok: true,
    llmReady: Boolean(cfg.llmApiKey),
    imageReady: Boolean(cfg.imageApiKey),
    plan: store.plan,
    packs: store.packs,
    jobs: store.jobs,
    presets: Object.values(PRESET_TOPICS).map(p => ({
      id: p.id,
      label: p.label,
      level: p.level,
      description: p.description
    }))
  };
}

export function updateDailyPrepPlan({ topic, level, autoPrep, triggerNow = false, knownWords = [], painWords = [] } = {}) {
  ensureStarterPack();
  const store = getPreparedFeedStore();
  const nextPlan = {
    topic: String(topic || store.plan?.topic || 'workplace').trim(),
    level: ['A2', 'B1', 'B2', 'C1'].includes(String(level || '').toUpperCase())
      ? String(level).toUpperCase()
      : (store.plan?.level || 'B1'),
    autoPrep: autoPrep !== undefined ? Boolean(autoPrep) : Boolean(store.plan?.autoPrep ?? true),
    updatedAt: Date.now()
  };
  store.plan = nextPlan;
  savePreparedFeedStore(store);

  let job = null;
  if (triggerNow) {
    job = enqueueFeedPrepJob({
      topic: nextPlan.topic,
      level: nextPlan.level,
      knownWords,
      painWords
    });
  }

  return { ok: true, plan: nextPlan, job };
}

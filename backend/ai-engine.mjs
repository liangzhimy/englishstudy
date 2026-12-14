import dns from 'node:dns/promises';
import net from 'node:net';
import { getConfig } from './storage.mjs';

const DEFAULT_LLM_TIMEOUT_MS = 45_000;
const URL_FETCH_TIMEOUT_MS = 15_000;
const MAX_URL_BYTES = 2 * 1024 * 1024;
const MAX_ARTICLE_CHARS = 3500;
const MAX_REDIRECTS = 3;

function createHttpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isTransientStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

/**
 * Robustly extracts a JSON object or array from LLM output, handling markdown
 * code fences, prose wrappers, and balanced bracket scanning.
 */
export function extractJsonFromText(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('Model returned empty content');

  const candidates = [];
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match;
  while ((match = fenceRegex.exec(raw)) !== null) {
    if (match[1] && match[1].trim()) candidates.push(match[1].trim());
  }
  candidates.push(raw);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {}

    const balanced = sliceBalancedJson(candidate);
    if (balanced) {
      try {
        return JSON.parse(balanced);
      } catch {
        // Attempt gentle cleanup of trailing commas before } or ]
        const cleaned = balanced.replace(/,\s*([}\]])/g, '$1');
        try {
          return JSON.parse(cleaned);
        } catch {}
      }
    }
  }

  throw new Error('Model did not return valid JSON');
}

function sliceBalancedJson(str) {
  const start = str.search(/[{\[]/);
  if (start === -1) return null;

  const stack = [];
  let inString = false;
  let escaped = false;

  for (let i = start; i < str.length; i++) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch === '{' ? '}' : ']');
    } else if (ch === '}' || ch === ']') {
      if (stack.length === 0 || stack[stack.length - 1] !== ch) return null;
      stack.pop();
      if (stack.length === 0) {
        return str.slice(start, i + 1);
      }
    }
  }

  // Fallback to outermost matching brace if stream clipped slightly
  const openCh = str[start];
  const closeCh = openCh === '{' ? '}' : ']';
  const last = str.lastIndexOf(closeCh);
  return last > start ? str.slice(start, last + 1) : null;
}

/**
 * OpenAI-compatible chat completions client with AbortController timeout (45s)
 * and 1 automatic retry on transient 5xx / timeout / network failures.
 */
export async function callLLM({
  systemPrompt,
  userPrompt,
  model,
  apiKey,
  baseUrl,
  maxTokens = 2600,
  temperature = 0.3,
  timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
  retries = 1
}) {
  const cfg = getConfig();
  const key = apiKey || cfg.llmApiKey;
  const base = (baseUrl || cfg.llmBaseUrl).replace(/\/+$/, '');
  const mdl = model || cfg.llmModel;
  if (!key) throw createHttpError('未配置大模型 API Key', 503);

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('LLM request timed out')), timeoutMs);

    try {
      const res = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`
        },
        body: JSON.stringify({
          model: mdl,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature,
          max_tokens: maxTokens
        })
      });

      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        const err = new Error(`LLM HTTP ${res.status}: ${errTxt.slice(0, 220)}`);
        err.statusCode = res.status >= 400 && res.status < 500 ? res.status : 502;
        if (attempt < retries && isTransientStatus(res.status)) {
          lastError = err;
          await sleep(600 * (attempt + 1));
          continue;
        }
        throw err;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || '';
      return { content, model: data?.model || mdl, usage: data?.usage || null };
    } catch (err) {
      lastError = err?.name === 'AbortError'
        ? createHttpError(`LLM 请求超时（>${Math.round(timeoutMs / 1000)}s）`, 504)
        : err;

      const isNonRetryable4xx =
        typeof err?.statusCode === 'number' &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        !isTransientStatus(err.statusCode);

      if (attempt < retries && !isNonRetryable4xx) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('LLM request failed');
}

// ============================================================================
// 1. ANALYZE PASSAGE
// ============================================================================

export async function analyzePassage({ text, threshold = 'B2', knownWords = [], override = {} } = {}) {
  if (!text || String(text).trim().length < 10) {
    throw createHttpError('请输入至少一句英文材料', 400);
  }

  const systemPrompt = `你是顶级英语词源学与语块教学专家。用户会给你一段英文材料，请你做精准提纯并严格返回纯 JSON（不要额外解释）：
要求：
1. 自动过滤普通基础词（A1-B1简单词）以及用户已掌握的熟词，仅提取难度 >= ${threshold} 的高价值核心词（最多 8 个）。
2. 为每个提取出的难词：拆解词根词缀（parts 数组中标出 root:true），给出精准中文释义、简洁英文释义、高频搭配 usage、原句 sourceSentence、2个带细微差别的近义词、反义词，以及 3~4 个同根衍生家族词（siblings）方便生成词根树！同时给出一段简短英文视觉助记画面描述（imageHint，用于后续按需生图，画面具象无文字）。
3. 提取材料中有价值的 Chunk 地道词组（2~5 个），并为每个 Chunk 联想出：同义升级替换（synonyms）、反义对立（antonyms）、同结构衍生（cousins），方便一次记住一串词组。
4. 提取值得仿写的高分句型（1~3 个）。
5. 标记材料中哪些句子属于“低信息密度/简单无重点句”（lowValueIndices，从0开始的句子序号数组）。

严格按以下 JSON Schema 返回：
{
  "lowValueIndices": [1],
  "roots": [
    {
      "id": "spect",
      "root": "-spect- / -spic-",
      "origin": "拉丁语 specere",
      "meaning": "看、审视",
      "metaphor": "一句生动的核心意象记忆法",
      "imageHint": "Minimalist editorial illustration of a glowing beam of light revealing hidden layers, clean soft studio aesthetic, no text"
    }
  ],
  "words": [
    {
      "word": "introspection",
      "ipa": "/ˌɪntrəˈspekʃn/",
      "pos": "n.",
      "level": "C2",
      "rootId": "spect",
      "parts": [{"t":"intro-","m":"向内"},{"t":"spect","m":"看","root":true},{"t":"-ion","m":"名词"}],
      "formula": "intro- (向内) + spect (看) + -ion",
      "zh": "内省；自我反省",
      "en": "Examining one's own thoughts and feelings.",
      "usage": "deep introspection · engage in introspection",
      "sourceSentence": "原文包含该词的完整句子",
      "examples": [{"en": "地道例句", "zh": "中文翻译"}],
      "synonyms": [{"w": "self-reflection", "note": "偏日常反思"}],
      "antonyms": ["extroversion"],
      "siblings": [
        {"word": "retrospective", "zh": "回顾的；追溯的", "formula": "retro-(向后)+spect(看)+-ive", "level": "C1"}
      ],
      "imageHint": "Minimalist warm editorial illustration of a person gazing into a calm mirror reflecting a starry inner cosmos, clean modern book cover style, no text"
    }
  ],
  "chunks": [
    {
      "id": "chunk_unique_id",
      "phrase": "be conducive to",
      "matchedText": "原文匹配到的片段",
      "zh": "有助于……",
      "register": "学术写作",
      "example": "原文或地道例句",
      "exampleZh": "中文翻译",
      "synonyms": [{"phrase": "pave the way for", "zh": "为……铺平道路", "level": "C1"}],
      "antonyms": [{"phrase": "be detrimental to", "zh": "对……有害"}],
      "cousins": [{"phrase": "be amenable to", "zh": "乐于接受……的"}]
    }
  ],
  "patterns": [
    {
      "id": "pat_unique_id",
      "name": "Far from + V-ing, S + V",
      "tag": "先破后立",
      "template": "Far from [myth], [Subject] [truth].",
      "why": "修辞亮点简析",
      "prompt": "给用户的仿写题目",
      "sourceSentence": "原文句子"
    }
  ]
}`;

  const safeKnown = Array.isArray(knownWords) ? knownWords.slice(0, 60).join(', ') : '';
  const userPrompt = `过滤门槛：${threshold}\n用户已认识的熟词（请跳过）：${safeKnown}\n\n英文材料：\n${String(text).trim()}`;

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 3200
  });
  const parsed = extractJsonFromText(content);
  return { ...parsed, _meta: { model, poweredBy: 'live_llm' } };
}

// ============================================================================
// 2. EXPAND ROOT TREE
// ============================================================================

export async function expandRoot({ query, override = {} } = {}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) throw createHttpError('请输入要联想的单词或词根', 400);

  const systemPrompt = `你是顶级英语词源学大师。用户输入一个英文单词或词根，请你深度剖析其核心词根，并联想出 5~6 个最有学习价值（B2-C2/GRE/雅思高频）的同根衍生词，组成一棵完整的词根记忆树。严格返回纯 JSON：
{
  "root": {
    "id": "英文小写词根ID",
    "root": "-xxx- / -yyy-",
    "origin": "拉丁语/希腊语词源",
    "meaning": "核心含义（中文）",
    "metaphor": "画面感极强的核心意象记忆法",
    "imageHint": "Clean editorial illustration depicting the core root metaphor visually, studio lighting, minimalist modern art, strictly no text or letters"
  },
  "words": [
    {
      "word": "单词",
      "ipa": "/音标/",
      "pos": "词性",
      "level": "C1",
      "rootId": "与上面root.id一致",
      "parts": [{"t":"前缀","m":"含义"},{"t":"词根","m":"含义","root":true},{"t":"后缀","m":"词性"}],
      "formula": "构词公式",
      "zh": "精准中文释义",
      "en": "简明英文释义",
      "usage": "高频搭配",
      "examples": [{"en": "地道英文例句", "zh": "中文翻译"}],
      "synonyms": [{"w": "近义词", "note": "细微语义区别"}],
      "antonyms": ["反义词"],
      "imageHint": "Minimalist visual mnemonic scene for this word, soft modern editorial illustration, strictly no text"
    }
  ]
}`;

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt: `请为「${cleanQuery}」生成深度词根解析与同根衍生记忆树。`,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 2800
  });
  const parsed = extractJsonFromText(content);
  return { ...parsed, _meta: { model } };
}

// ============================================================================
// 3. EXPAND CHUNK ASSOCIATIVE CLUSTER (NEW)
// ============================================================================

export async function expandChunk({ query, override = {} } = {}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) throw createHttpError('请输入要联想的英文词组或中文表达', 400);

  const systemPrompt = `你是顶级英语语块（Lexical Chunks）与外刊表达专家。用户输入一个英文短语/词组，或一个中文表达，请你提炼出最地道的核心英文 Chunk，并围绕它构建完整的“语块联想家族”，帮助学习者一次记牢一串地道表达。
严格返回纯 JSON（不要额外解释）：
{
  "id": "chunk_英文下划线短ID",
  "phrase": "最地道的核心英文 Chunk 表达",
  "zh": "精准中文释义",
  "register": "学术写作 | 外刊精粹 | 职场高频 | 地道口语",
  "example": "自然地道的英文原汁例句（清晰包含该 Chunk）",
  "exampleZh": "例句的自然中文翻译",
  "synonyms": [
    {"phrase": "同义升级表达1", "zh": "中文释义", "level": "C1"},
    {"phrase": "同义升级表达2", "zh": "中文释义", "level": "C1"},
    {"phrase": "同义升级表达3", "zh": "中文释义", "level": "C2"}
  ],
  "antonyms": [
    {"phrase": "反义对立表达1", "zh": "中文释义"},
    {"phrase": "反义对立表达2", "zh": "中文释义"}
  ],
  "cousins": [
    {"phrase": "同结构/同核心词衍生表达1", "zh": "中文释义"},
    {"phrase": "同结构/同核心词衍生表达2", "zh": "中文释义"},
    {"phrase": "同结构/同核心词衍生表达3", "zh": "中文释义"}
  ]
}
要求：synonyms 严格提供 3 组，antonyms 严格提供 2 组，cousins 严格提供 3 组。`;

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt: `请为「${cleanQuery}」生成完整的 Chunk 语块联想家族（含 3 个同义升级、2 个反义对立、3 个同结构衍生）。`,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 1800
  });

  const parsed = extractJsonFromText(content);
  const slug = String(parsed.phrase || cleanQuery)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  const cluster = {
    id: parsed.id || `chunk_${slug || 'expr'}_${Date.now().toString(36)}`,
    phrase: parsed.phrase || cleanQuery,
    zh: parsed.zh || '',
    register: parsed.register || '外刊精粹',
    example: parsed.example || '',
    exampleZh: parsed.exampleZh || '',
    synonyms: Array.isArray(parsed.synonyms) ? parsed.synonyms.slice(0, 3) : [],
    antonyms: Array.isArray(parsed.antonyms) ? parsed.antonyms.slice(0, 2) : [],
    cousins: Array.isArray(parsed.cousins) ? parsed.cousins.slice(0, 3) : []
  };

  return {
    ...cluster,
    chunk: { ...cluster },
    _meta: { model }
  };
}

// ============================================================================
// 4. GENERATE INTERACTIVE QUIZ
// ============================================================================

export async function generateQuiz({ words = [], chunks = [], focus = 'mixed', count = 5, override = {} } = {}) {
  const safeCount = Math.max(1, Math.min(12, Number(count) || 5));

  const systemPrompt = `你是专业英语精学教练。请根据用户当前正在学习的词汇和 Chunk 词组，生成 ${safeCount} 道高质量、有区分度的互动练习题，帮助用户真正掌握词根构词逻辑与 Chunk 语境运用。
题型涵盖（按 focus="${focus}" 分配）：
- "root_build"：词根构词推义题（给出构词拆解线索或同根生词，4选1选出精准语义）
- "root_nuance"：同根形近词/近义词辨析题（在真实外刊语境中选最贴切的词）
- "chunk_upgrade"：Chunk 语块地道升级/语境填空题（给出中文或平庸表达，选出最地道精准的 Chunk）

严格返回纯 JSON：
{
  "title": "本组练习标题",
  "questions": [
    {
      "id": "q1",
      "type": "root_build | root_nuance | chunk_upgrade",
      "tag": "词根推义 | 语境辨析 | Chunk 升级",
      "targetWord": "对应的目标词或Chunk",
      "stem": "清晰的英文语境题干（挖空处用 _____ 表示）",
      "hint": "简短中文提示或词根线索",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "answerIndex": 0,
      "explanation": "一针见血的解析：说明词根逻辑或为什么其他干扰项不合适"
    }
  ]
}`;

  const wSummary = (Array.isArray(words) ? words : [])
    .slice(0, 10)
    .map(w => (typeof w === 'string' ? w : `${w.word} (${w.formula || ''}: ${w.zh || ''})`))
    .join('\n');
  const cSummary = (Array.isArray(chunks) ? chunks : [])
    .slice(0, 8)
    .map(c => (typeof c === 'string' ? c : `${c.phrase} (${c.zh || ''})`))
    .join('\n');

  const userPrompt = `练习方向：${focus}\n用户正在学的词根词汇：\n${wSummary || 'introspection, conducive, proliferate, exacerbate, resilient'}\n\n用户正在学的 Chunk 词组：\n${cSummary || 'be conducive to, at the expense of, shed light on, far from'}\n\n请生成 ${safeCount} 道高质量选择题。`;

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 2200
  });
  const parsed = extractJsonFromText(content);
  return { ...parsed, _meta: { model } };
}

// ============================================================================
// 5. AI WRITING COACH (NEW)
// ============================================================================

export async function reviewWriting({ text, targetWords = [], targetChunks = [], override = {} } = {}) {
  const cleanText = String(text || '').trim();
  if (cleanText.length < 5) {
    throw createHttpError('请输入至少一句英文造句或段落以进行 AI 点评', 400);
  }

  const systemPrompt = `你是母语级英语写作教练（《经济学人》编辑水准）。请精细批改用户的英文微写作，重点评估：
1. 语法与搭配准确度
2. 是否自然地运用了目标词（targetWords）和目标语块（targetChunks）
3. 表达是否摆脱中式英语，具备地道外刊/学术张力

严格返回纯 JSON（不要额外解释）：
{
  "score": 85,
  "cefrLevel": "B2 | C1 | C2",
  "praise": "真诚具体的中文肯定，指出用户写得最出彩的地方",
  "fixes": [
    {
      "original": "原文中可改进的短语或分句",
      "improved": "更地道精准的英文表达",
      "reason": "简明中文说明（搭配/语法/语域）"
    }
  ],
  "polishedVersion": "保留用户原意的母语级整体润色版本（英文）",
  "nativeTip": "一条高价值、可复用的母语表达或词汇升级技巧（中文）"
}`;

  const wList = (Array.isArray(targetWords) ? targetWords : []).map(w => (typeof w === 'string' ? w : w?.word)).filter(Boolean).slice(0, 12);
  const cList = (Array.isArray(targetChunks) ? targetChunks : []).map(c => (typeof c === 'string' ? c : c?.phrase)).filter(Boolean).slice(0, 10);

  const userPrompt = [
    `目标词汇：${wList.length ? wList.join(', ') : '（无特定指定）'}`,
    `目标 Chunk：${cList.length ? cList.join(', ') : '（无特定指定）'}`,
    '',
    '用户英文习作：',
    cleanText
  ].join('\n');

  const { content, model } = await callLLM({
    systemPrompt,
    userPrompt,
    model: override.model,
    apiKey: override.apiKey,
    baseUrl: override.baseUrl,
    maxTokens: 1600
  });

  const parsed = extractJsonFromText(content);
  const rawScore = Number(parsed.score);
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 80;

  return {
    score,
    cefrLevel: parsed.cefrLevel || 'B2',
    praise: parsed.praise || '表达清晰，勇于主动输出是记忆巩固的关键一步！',
    fixes: Array.isArray(parsed.fixes)
      ? parsed.fixes.map(f => ({
          original: String(f?.original || ''),
          improved: String(f?.improved || ''),
          reason: String(f?.reason || '')
        }))
      : [],
    polishedVersion: parsed.polishedVersion || cleanText,
    nativeTip: parsed.nativeTip || '',
    _meta: { model }
  };
}

// ============================================================================
// 6. SAFE PUBLIC URL READER & SSRF GUARD (NEW)
// ============================================================================

function parseIpv4Parts(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map(p => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function isPrivateIpv4(ip) {
  const p = parseIpv4Parts(ip);
  if (!p) return true;
  const [a, b, c] = p;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIpv6(ip) {
  const lower = ip.toLowerCase().split('%')[0];
  if (lower === '::' || lower === '::1') return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  const mappedDotted = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedDotted) return isPrivateIpv4(mappedDotted[1]);

  const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    return isPrivateIpv4(v4);
  }

  // Unique local fc00::/7, link-local fe80::/10, multicast ff00::/8, loopback variants
  const firstGroup = lower.split(':')[0];
  if (firstGroup) {
    const val = parseInt(firstGroup, 16);
    if (!Number.isNaN(val)) {
      if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7
      if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10
      if ((val & 0xff00) === 0xff00) return true; // ff00::/8
      if (val === 0x0064 && lower.startsWith('64:ff9b:')) return true; // NAT64
    }
  }

  // Catch expanded loopback 0:0:0:0:0:0:0:1 or unspecified 0:0:0:0:0:0:0:0
  if (/^(0+:){6,7}0*[01]$/.test(lower)) return true;

  return false;
}

function isPrivateOrReservedIp(ip) {
  const clean = String(ip || '').replace(/^\[|\]$/g, '');
  const kind = net.isIP(clean);
  if (kind === 4) return isPrivateIpv4(clean);
  if (kind === 6) return isPrivateIpv6(clean);
  return true;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }

  // Reject integer / hex / octal IPv4 obfuscation (e.g. http://2130706433 or http://0x7f000001)
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) return true;

  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host);
  }
  return false;
}

export async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw createHttpError('无效的 URL 格式，请输入完整的 http(s) 链接', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw createHttpError('仅支持公开的 http:// 或 https:// 网页链接', 400);
  }

  if (parsed.username || parsed.password) {
    throw createHttpError('不允许携带认证凭据的 URL', 400);
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) {
    throw createHttpError('安全限制：禁止抓取本地回环或内网地址', 400);
  }

  // Resolve DNS and confirm every address is public (prevents DNS rebinding / internal aliases)
  if (!net.isIP(hostname)) {
    let records;
    try {
      records = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw createHttpError(`无法解析目标域名：${hostname}`, 400);
    }
    if (!records || records.length === 0) {
      throw createHttpError(`无法解析目标域名：${hostname}`, 400);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw createHttpError('安全限制：目标域名解析到内网或保留 IP 地址', 400);
      }
    }
  }

  return parsed;
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©'
};

function decodeHtmlEntities(str) {
  return String(str || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (full, ent) => {
    const lower = ent.toLowerCase();
    if (NAMED_ENTITIES[lower]) return NAMED_ENTITIES[lower];
    if (lower.startsWith('#x')) {
      const cp = parseInt(lower.slice(2), 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (lower.startsWith('#')) {
      const cp = parseInt(lower.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    return full;
  });
}

function stripTags(html) {
  return decodeHtmlEntities(
    String(html || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function extractReadableArticle(html) {
  const source = String(html || '');

  // Extract title from <title>, og:title, or <h1>
  const titleMatch =
    source.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ||
    source.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    source.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleMatch ? stripTags(titleMatch[1]).slice(0, 140) : '';

  // Remove non-content regions first
  let cleaned = source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|canvas|template|form|nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Prefer <article> or <main> if substantial
  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const bodyMatch = cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  let scope = cleaned;
  if (articleMatch && stripTags(articleMatch[1]).length >= 200) {
    scope = articleMatch[1];
  } else if (mainMatch && stripTags(mainMatch[1]).length >= 200) {
    scope = mainMatch[1];
  } else if (bodyMatch) {
    scope = bodyMatch[1];
  }

  // Extract paragraph blocks from <p> tags
  const paragraphs = [];
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = pRegex.exec(scope)) !== null) {
    const txt = stripTags(m[1]);
    if (txt.length >= 28 && /[A-Za-z]{3,}/.test(txt)) {
      paragraphs.push(txt);
    }
  }

  let text = '';
  if (paragraphs.length > 0) {
    text = paragraphs.join('\n\n');
  } else {
    // Fallback for pages without clean <p> markup
    text = decodeHtmlEntities(
      scope
        .replace(/<\/(div|section|li|h[1-6]|blockquote|br|tr)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
    )
      .split(/\n+/)
      .map(line => line.replace(/\s+/g, ' ').trim())
      .filter(line => line.length >= 25 && /[A-Za-z]{3,}/.test(line))
      .join('\n\n');
  }

  if (text.length > MAX_ARTICLE_CHARS) {
    const sliced = text.slice(0, MAX_ARTICLE_CHARS);
    const lastStop = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('\n\n'));
    text = (lastStop > MAX_ARTICLE_CHARS * 0.6 ? sliced.slice(0, lastStop + 1) : sliced).trim();
  }

  return { title, text: text.trim() };
}

async function readResponseTextLimited(res, maxBytes = MAX_URL_BYTES) {
  if (!res.body) return (await res.text()).slice(0, maxBytes);
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      const keep = value.subarray(0, Math.max(0, value.byteLength - (total - maxBytes)));
      if (keep.byteLength > 0) chunks.push(keep);
      try { await reader.cancel(); } catch {}
      break;
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
}

export async function fetchReadableUrl({ url } = {}) {
  if (!url || !String(url).trim()) {
    throw createHttpError('请提供要抓取的网页链接', 400);
  }

  let currentUrl = (await assertSafePublicUrl(url)).toString();
  let response = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('URL fetch timed out')), URL_FETCH_TIMEOUT_MS);

    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'LexiRootReader/1.0 (+https://github.com/lexiroot)',
          'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw createHttpError('网页抓取超时，请稍后重试或直接粘贴正文', 504);
      }
      throw createHttpError(`网页连接失败：${err?.message || 'network error'}`, 502);
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw createHttpError('网页重定向缺少目标地址', 502);
      if (hop === MAX_REDIRECTS) throw createHttpError('网页重定向次数过多', 502);
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafePublicUrl(nextUrl)).toString();
      continue;
    }
    break;
  }

  if (!response || !response.ok) {
    throw createHttpError(`网页返回错误状态 HTTP ${response?.status || 502}`, 502);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType && !/(text\/html|text\/plain|application\/xhtml\+xml)/.test(contentType)) {
    throw createHttpError(`不支持的网页内容类型：${contentType.split(';')[0]}`, 400);
  }

  const rawBody = await readResponseTextLimited(response, MAX_URL_BYTES);
  if (contentType.includes('text/plain')) {
    const text = rawBody.replace(/\r\n/g, '\n').trim().slice(0, MAX_ARTICLE_CHARS);
    if (text.length < 30) throw createHttpError('未能从该链接提取到有效英文正文', 422);
    return { title: new URL(currentUrl).hostname, text, url: currentUrl, charCount: text.length };
  }

  const { title, text } = extractReadableArticle(rawBody);
  if (!text || text.length < 30) {
    throw createHttpError('该网页正文受限或内容过短，建议直接复制正文粘贴导入', 422);
  }

  return {
    title: title || new URL(currentUrl).hostname,
    text,
    url: currentUrl,
    charCount: text.length
  };
}

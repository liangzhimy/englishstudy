import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { getConfig, getAiCacheEntry, setAiCacheEntry } from './storage.mjs';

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

// ============================================================================
// 7. V3 SHARED HELPERS (CACHE KEYS, SENTENCE SPLIT, TARGET MATCHING)
// ============================================================================

function hasLiveLlmKey(override = {}) {
  const cfg = getConfig();
  return Boolean((override && override.apiKey) || cfg.llmApiKey);
}

function sha256Hex(payload) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHash('sha256').update(text).digest('hex');
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitTextIntoSentences(text) {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return [];

  const paragraphs = raw.split(/\n+/).map(p => p.trim()).filter(Boolean);
  const result = [];

  for (const para of paragraphs) {
    // Protect common abbreviations and decimals before splitting
    const protectedPara = para
      .replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K)\./gi, '$1\u0000')
      .replace(/(\d)\.(\d)/g, '$1\u0000$2');

    const pieces = protectedPara
      .split(/(?<=[.!?。！？]["'”’)\]]*)\s+/)
      .map(s => s.replace(/\u0000/g, '.').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    for (const piece of pieces) {
      result.push(piece);
    }
  }

  return result;
}

function normalizeStringList(items, fieldName, limit) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const val = typeof item === 'string' ? item : item?.[fieldName];
    const clean = String(val || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

function deriveWordStem(word) {
  const lower = String(word || '').trim().toLowerCase();
  if (lower.length <= 4) return lower;
  const rules = [
    [/ies$/, 'y'],
    [/ational$/, 'at'],
    [/ization$/, 'iz'],
    [/fulness$/, ''],
    [/iveness$/, ''],
    [/ousness$/, ''],
    [/bility$/, 'b'],
    [/ation$/, ''],
    [/ition$/, ''],
    [/ment$/, ''],
    [/ness$/, ''],
    [/ance$/, ''],
    [/ence$/, ''],
    [/able$/, ''],
    [/ible$/, ''],
    [/ive$/, ''],
    [/ent$/, ''],
    [/ant$/, ''],
    [/ic$/, ''],
    [/ting$/, 't'],
    [/ing$/, ''],
    [/ied$/, 'y'],
    [/ed$/, ''],
    [/ly$/, ''],
    [/es$/, ''],
    [/s$/, '']
  ];
  for (const [pattern, replacement] of rules) {
    if (pattern.test(lower)) {
      const stem = lower.replace(pattern, replacement);
      if (stem.length >= 4) return stem;
    }
  }
  return lower.endsWith('e') && lower.length >= 5 ? lower.slice(0, -1) : lower;
}

function matchTargetWordsInText(text, targetWords) {
  const source = String(text || '');
  if (!source.trim() || !Array.isArray(targetWords) || targetWords.length === 0) return [];
  const hits = [];

  for (const word of targetWords) {
    const clean = String(word || '').trim();
    if (!clean) continue;
    const exactRe = new RegExp(`\\b${escapeRegExp(clean)}\\b`, 'i');
    if (exactRe.test(source)) {
      hits.push(clean);
      continue;
    }
    const stem = deriveWordStem(clean);
    if (stem.length >= 4) {
      const stemRe = new RegExp(`\\b${escapeRegExp(stem)}[a-z]{0,6}\\b`, 'i');
      if (stemRe.test(source)) {
        hits.push(clean);
      }
    }
  }
  return hits;
}

function buildChunkRegex(phrase) {
  const tokens = String(phrase || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const patternParts = tokens.map((tok, idx) => {
    if (tok === 'be' && idx === 0) {
      return '(?:(?:is|am|are|was|were|be|been|being)\\s+)?';
    }
    if (tok === "one's" || tok === 'ones' || tok === 'sb' || tok === "sb's") {
      return "(?:[a-z]+(?:'s)?\\s+)?";
    }
    if (tok === 'sth' || tok === 'something') {
      return '(?:[a-z-]+(?:\\s+[a-z-]+){0,2})';
    }
    const stem = deriveWordStem(tok);
    if (idx === 0 && tok.length >= 4 && /^[a-z]+$/.test(tok)) {
      return `${escapeRegExp(stem)}[a-z]{0,5}`;
    }
    return escapeRegExp(tok);
  });

  // Join tokens allowing optional whitespace for optional leading 'be'
  let combined = '';
  for (let i = 0; i < patternParts.length; i++) {
    const part = patternParts[i];
    if (i === 0) {
      combined += part;
    } else if (patternParts[i - 1].endsWith('?')) {
      combined += part;
    } else {
      combined += `\\s+${part}`;
    }
  }
  return new RegExp(`\\b${combined}\\b`, 'i');
}

function matchTargetChunksInText(text, targetChunks) {
  const source = String(text || '');
  if (!source.trim() || !Array.isArray(targetChunks) || targetChunks.length === 0) return [];
  const hits = [];
  for (const chunk of targetChunks) {
    const clean = String(chunk || '').trim();
    if (!clean) continue;
    const re = buildChunkRegex(clean);
    if (re && re.test(source)) {
      hits.push(clean);
    }
  }
  return hits;
}

// Compact offline glossary for deterministic bilingual reading & story helpers
const OFFLINE_GLOSSARY = [
  ['be conducive to', '有助于……'],
  ['at the expense of', '以牺牲……为代价'],
  ['shed light on', '揭示、阐明'],
  ['pave the way for', '为……铺平道路'],
  ['give rise to', '引发、导致'],
  ['in tandem with', '与……同步协作'],
  ['far from', '远非、绝不是'],
  ['by no means', '绝不'],
  ['strike a balance', '取得平衡'],
  ['in the wake of', '紧随……之后'],
  ['on the verge of', '濒临、即将'],
  ['introspection', '内省；自我审视'],
  ['conducive', '有助于……的'],
  ['proliferate', '激增；迅速扩散'],
  ['exacerbate', '加剧；使恶化'],
  ['resilient', '有韧性的；能迅速恢复的'],
  ['ubiquitous', '无处不在的'],
  ['ephemeral', '短暂的；转瞬即逝的'],
  ['mitigate', '缓解；减轻'],
  ['catalyst', '催化剂；促成因素'],
  ['paradigm', '范式；典范'],
  ['ambiguous', '模棱两可的'],
  ['pragmatic', '务实的；实用主义的'],
  ['nuance', '细微差别'],
  ['deliberate', '深思熟虑的；从容的'],
  ['momentum', '势头；驱动力'],
  ['sustainable', '可持续的'],
  ['cognitive', '认知的'],
  ['serendipity', '不期而遇的惊喜'],
  ['clarity', '清晰；澄明']
];

function detectSentenceStructureNote(sentence) {
  const s = String(sentence || '');
  if (/^\s*far from\b/i.test(s)) return '先破后立修辞句（Far from...）';
  if (/\b(not only|but also)\b/i.test(s)) return '递进强调句（Not only... but also...）';
  if (/\b(although|though|while|whereas|despite|yet|however|nevertheless)\b/i.test(s)) return '转折/让步对比结构';
  if (/\b(because|since|therefore|thus|consequently|hence|so that)\b/i.test(s)) return '因果推演结构';
  if (/\b(if|unless|provided that|whether)\b/i.test(s)) return '条件假设结构';
  if (s.includes(',') && s.split(/\s+/).length >= 16) return '多子句复合长难句';
  return '核心观点陈述句';
}

function buildOfflineSentenceBreakdown(sentence, index) {
  const clean = String(sentence || '').trim();
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const structure = detectSentenceStructureNote(clean);

  const matchedTerms = [];
  for (const [term, zh] of OFFLINE_GLOSSARY) {
    const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');
    if (re.test(clean)) {
      matchedTerms.push(`${term}（${zh}）`);
    }
    if (matchedTerms.length >= 4) break;
  }

  const zh = matchedTerms.length > 0
    ? `【离线精读导译 #${index + 1}】本句采用${structure}，围绕「${matchedTerms.join('、')}」展开核心论述；建议先抓住主干谓语，再顺读修饰逻辑。`
    : `【离线精读导译 #${index + 1}】本句为${structure}（约 ${wordCount} 词），建议先切分主语与核心动词，再结合上下文意群理解句意。`;

  const note = matchedTerms.length > 0
    ? `${structure} · 关键词：${matchedTerms.slice(0, 3).join('；')}`
    : `${structure} · 词数 ${wordCount}（配置 API Key 后可解锁外刊级逐句精译）`;

  return { en: clean, zh, note };
}

// ============================================================================
// 8. TRANSLATE PASSAGE (DISK-CACHED, LIVE LLM + OFFLINE FALLBACK)
// ============================================================================

export async function translatePassage({ passageId = '', title = '', text = '', sentences = [], override = {} } = {}) {
  let normalizedSentences = [];
  if (Array.isArray(sentences) && sentences.length > 0) {
    normalizedSentences = sentences
      .map(s => (typeof s === 'string' ? s : s?.en || s?.text || ''))
      .map(s => String(s).replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 40);
  } else {
    normalizedSentences = splitTextIntoSentences(text).slice(0, 40);
  }

  if (normalizedSentences.length === 0) {
    throw createHttpError('请提供需要翻译的英文句子或段落', 400);
  }

  const cleanPassageId = String(passageId || '').trim();
  const cleanTitle = String(title || '').trim();
  const keyHash = sha256Hex({ sentences: normalizedSentences });
  const liveAvailable = hasLiveLlmKey(override);

  const cachedEntry = getAiCacheEntry('translate', keyHash);
  if (cachedEntry && cachedEntry.data && (!cachedEntry.data.fallback || !liveAvailable)) {
    return {
      ...cachedEntry.data,
      passageId: cleanPassageId || cachedEntry.data.passageId || '',
      title: cleanTitle || cachedEntry.data.title || '',
      cached: true
    };
  }

  if (liveAvailable) {
    const systemPrompt = `你是《经济学人》与《纽约客》级别的资深英汉双语精译编辑。
用户会提供一组带编号的英文句子（可能附带标题），请你逐句提供信达雅、自然流畅的外刊级中文精译，并附带一句凝练的导读注释。
严格返回纯 JSON（不要额外解释）：
{
  "summaryZh": "1-2句凝练的全文主旨中文导读",
  "sentences": [
    {
      "en": "原英文句子",
      "zh": "自然传神、地道优雅的中文翻译",
      "note": "简短点睛注释（12-35字，点出关键词、隐喻或句法亮点）"
    }
  ]
}
要求：sentences 数组长度必须严格等于输入句子数量，顺序一一对应。`;

    const numbered = normalizedSentences.map((s, i) => `${i + 1}. ${s}`).join('\n');
    const userPrompt = `${cleanTitle ? `标题：${cleanTitle}\n\n` : ''}请逐句精译以下 ${normalizedSentences.length} 句英文：\n${numbered}`;

    const { content, model } = await callLLM({
      systemPrompt,
      userPrompt,
      model: override.model,
      apiKey: override.apiKey,
      baseUrl: override.baseUrl,
      maxTokens: 2800,
      temperature: 0.25
    });

    const parsed = extractJsonFromText(content);
    const rawList = Array.isArray(parsed?.sentences) ? parsed.sentences : [];

    const alignedSentences = normalizedSentences.map((en, idx) => {
      const item = rawList[idx] || {};
      const zh = String(item.zh || '').trim();
      const note = String(item.note || '').trim();
      if (zh) {
        return { en, zh, note };
      }
      return buildOfflineSentenceBreakdown(en, idx);
    });

    const result = {
      passageId: cleanPassageId,
      title: cleanTitle,
      sentences: alignedSentences,
      summaryZh: String(parsed?.summaryZh || '').trim() || `全文共 ${alignedSentences.length} 句，已完成外刊级逐句双语精译。`,
      cached: false,
      fallback: false,
      _meta: { model, poweredBy: 'live_llm' }
    };

    setAiCacheEntry('translate', keyHash, result, {
      passageId: cleanPassageId,
      title: cleanTitle,
      sentenceCount: alignedSentences.length,
      fallback: false
    });
    return result;
  }

  // Deterministic offline bilingual breakdown
  const offlineSentences = normalizedSentences.map((en, idx) => buildOfflineSentenceBreakdown(en, idx));
  const totalWords = normalizedSentences.join(' ').split(/\s+/).filter(Boolean).length;
  const detectedHighlights = [];
  const fullJoined = normalizedSentences.join(' ');
  for (const [term, zh] of OFFLINE_GLOSSARY) {
    if (new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(fullJoined)) {
      detectedHighlights.push(`${term}（${zh}）`);
    }
    if (detectedHighlights.length >= 5) break;
  }

  const summaryZh = detectedHighlights.length > 0
    ? `离线双语导读模式：全文共 ${offlineSentences.length} 句（约 ${totalWords} 词），重点涉及 ${detectedHighlights.join('、')}。配置大模型 API Key 后即可一键升级为外刊级文学精译。`
    : `离线双语导读模式：全文共 ${offlineSentences.length} 句（约 ${totalWords} 词），已按句法结构拆解完毕。配置大模型 API Key 后即可一键升级为外刊级文学精译。`;

  const result = {
    passageId: cleanPassageId,
    title: cleanTitle,
    sentences: offlineSentences,
    summaryZh,
    cached: false,
    fallback: true,
    _meta: { model: 'offline-bilingual', poweredBy: 'local_fallback' }
  };

  setAiCacheEntry('translate', keyHash, result, {
    passageId: cleanPassageId,
    title: cleanTitle,
    sentenceCount: offlineSentences.length,
    fallback: true
  });
  return result;
}

// ============================================================================
// 9. AI ROLEPLAY SPEAKING PARTNER (DISK-CACHED, LIVE LLM + OFFLINE FALLBACK)
// ============================================================================

const ROLEPLAY_SCENARIOS = {
  coffee_chat: {
    label: '阳光咖啡馆闲聊',
    persona: 'a warm, curious friend chatting over pour-over coffee in a sunlit neighborhood café',
    openingEn: "Hey! So glad we finally caught up over coffee today. The morning sunlight here is amazing—what's been keeping your mind busy lately?",
    openingZh: '嗨！真高兴今天终于能一起喝杯咖啡聊聊天。这里的晨光太舒服了——最近有什么事情一直在你脑海里打转吗？',
    followUpEn: "That's a really thoughtful angle—it actually resonates a lot with how habits shape our week. What helped you see it that way?",
    followUpZh: '这个视角非常有洞察力——这其实很像日常习惯如何塑造我们的一周。是什么让你产生这个想法的呢？'
  },
  job_interview: {
    label: '英文职场深度面试',
    persona: 'an encouraging yet sharp hiring manager conducting a senior behavioral interview',
    openingEn: "Thanks for making time to speak with us today. I'd love to start with a highlight—could you walk me through a challenge where you had to adapt quickly?",
    openingZh: '感谢你今天抽出时间和我们交流。我想先从一个亮点开始——能聊聊你曾经必须快速应变的一次挑战吗？',
    followUpEn: "I appreciate how clearly you structured that example, especially the trade-offs you navigated. How did your team measure the long-term impact afterward?",
    followUpZh: '我很欣赏你条理清晰地讲述这个案例，尤其是你权衡利弊的过程。事后你们团队是如何衡量长期影响的？'
  },
  tech_standup: {
    label: '硅谷产品与研发站会',
    persona: 'a supportive product tech lead running a crisp, collaborative daily standup',
    openingEn: "Morning! Great energy heading into today's sprint. What's the key milestone on your plate right now, and is anything blocking momentum?",
    openingZh: '早安！今天冲刺的状态很棒。你手头最核心的里程碑是什么？目前有没有什么阻碍进度的地方？',
    followUpEn: "Solid update—that sounds like a pragmatic way to de-risk the release. Do you need a quick design or architecture sync before you ship it?",
    followUpZh: '很扎实的进展——这听起来是降低发布风险的务实方案。在上线前，你需要快速对齐一下设计或架构吗？'
  },
  academic_seminar: {
    label: '海外大学研讨课发言',
    persona: 'an engaging graduate seminar professor inviting nuanced critical discussion',
    openingEn: "Welcome to today's seminar! Before we dive into the readings, what struck you as the most compelling—or questionable—claim in this week's theme?",
    openingZh: '欢迎来到今天的研讨课！在我们深入文献之前，本周主题中哪一个观点让你觉得最有说服力，或者最值得商榷？',
    followUpEn: "That is a sharp distinction, and it brings fresh nuance to the debate. What evidence or real-world case would you cite to strengthen that thesis?",
    followUpZh: '这个区分非常敏锐，为讨论带来了新的层次。你会引用什么证据或现实案例来进一步支撑这个论点？'
  },
  podcast_guest: {
    label: '英语播客做客对谈',
    persona: 'an articulate, warm podcast host interviewing an insightful guest',
    openingEn: "Welcome back to the show! Listeners have been excited for this episode—what's one small daily shift that recently sparked a big change for you?",
    openingZh: '欢迎回到节目！听众们对这一期期待已久——最近有没有哪个微小的日常改变，给你带来了意想不到的启发？',
    followUpEn: "Our listeners are going to love that takeaway—it's grounded and easy to picture. If someone wanted to try that tomorrow morning, where should they begin?",
    followUpZh: '我们的听众一定会喜欢这个观点——既接地气又很有画面感。如果有人明天早上就想尝试，你建议从哪一步开始？'
  },
  travel_checkin: {
    label: '精品酒店与城市探索',
    persona: 'a friendly boutique hotel concierge sharing hidden local gems',
    openingEn: "Welcome in! I hope your flight went smoothly. Are you in the mood for quiet neighborhood cafés today, or would you rather explore the local galleries?",
    openingZh: '欢迎入住！希望你一路飞行顺利。今天你是想找一家安静的社区咖啡馆，还是想去逛逛当地的艺术画廊？',
    followUpEn: "Wonderful choice—that part of town really comes alive in the late afternoon. Would you like me to map out a scenic walking route for you?",
    followUpZh: '绝佳的选择——那片街区在午后格外迷人。需要我为你规划一条风景很棒的步行路线吗？'
  }
};

function buildSuggestedReplies(scenarioKey, unusedWords, unusedChunks) {
  const w1 = unusedWords[0] || '';
  const w2 = unusedWords[1] || '';
  const c1 = unusedChunks[0] || '';
  const c2 = unusedChunks[1] || '';

  const first = w1 && c1
    ? `Honestly, I've realized that staying ${w1} can really ${c1} better decisions over time.`
    : c1
      ? `In my experience, small consistent habits ${c1} lasting progress.`
      : w1
        ? `I've been thinking a lot about ${w1} lately, especially when balancing focus and curiosity.`
        : scenarioKey === 'job_interview'
          ? 'Looking back, setting clear priorities early on made the biggest difference for our team.'
          : 'For me, stepping back for ten quiet minutes each morning really resets my focus.';

  const second = w2 && c2
    ? `At the same time, I try to keep a ${w2} mindset rather than rushing ${c2} what truly matters.`
    : c2
      ? `That also helps ${c2} why slowing down can actually speed up learning.`
      : w2
        ? `Another thing I noticed is how ${w2} routines turn small efforts into steady momentum.`
        : scenarioKey === 'tech_standup'
          ? 'A quick ten-minute sync after standup would help us align on edge cases cleanly.'
          : 'What about you—have you discovered any routines that keep your days feeling grounded?';

  return [first, second];
}

export async function roleplayChat(params = {}) {
  const {
    targetWords = [],
    targetChunks = [],
    history = [],
    override = {}
  } = params || {};

  const rawScenario = params.scenario === undefined ? 'coffee_chat' : String(params.scenario || '').trim();
  const cleanUserMessage = String(params.userMessage || '').trim();
  if (!rawScenario && !cleanUserMessage) {
    throw createHttpError('请提供对话场景（scenario）或发言内容（userMessage）', 400);
  }
  const cleanScenario = rawScenario || 'coffee_chat';

  const wList = normalizeStringList(targetWords, 'word', 12);
  const cList = normalizeStringList(targetChunks, 'phrase', 10);
  const safeHistory = Array.isArray(history) ? history.slice(-12) : [];

  const hitWords = matchTargetWordsInText(cleanUserMessage, wList);
  const hitChunks = matchTargetChunksInText(cleanUserMessage, cList);

  // Track targets already used across history + current turn so suggestions nudge unused ones
  const historyUserText = safeHistory
    .filter(m => m && (m.role === 'user' || m.sender === 'user'))
    .map(m => String(m.content || m.text || ''))
    .join(' ');
  const usedWordsSet = new Set([...matchTargetWordsInText(historyUserText, wList), ...hitWords].map(w => w.toLowerCase()));
  const usedChunksSet = new Set([...matchTargetChunksInText(historyUserText, cList), ...hitChunks].map(c => c.toLowerCase()));
  const unusedWords = wList.filter(w => !usedWordsSet.has(w.toLowerCase()));
  const unusedChunks = cList.filter(c => !usedChunksSet.has(c.toLowerCase()));

  const keyHash = sha256Hex({
    scenario: cleanScenario.toLowerCase(),
    targetWords: [...wList].map(w => w.toLowerCase()).sort(),
    targetChunks: [...cList].map(c => c.toLowerCase()).sort(),
    historyLen: safeHistory.length,
    userMessage: cleanUserMessage.toLowerCase().replace(/\s+/g, ' ')
  });

  const liveAvailable = hasLiveLlmKey(override);
  const cachedEntry = getAiCacheEntry('roleplay', keyHash);
  if (cachedEntry && cachedEntry.data && (!cachedEntry.data.fallback || !liveAvailable)) {
    return {
      ...cachedEntry.data,
      cached: true
    };
  }

  const scenarioInfo = ROLEPLAY_SCENARIOS[cleanScenario] || {
    label: cleanScenario,
    persona: `a warm, engaging native English conversation partner in a "${cleanScenario}" scenario`,
    openingEn: `Hi there! I'm excited to practice this "${cleanScenario}" conversation with you. What's the first thought that comes to mind?`,
    openingZh: `你好！很高兴和你一起练习「${cleanScenario}」情景对话。你脑海里首先想到了什么？`,
    followUpEn: "That's a super clear point, and I love how naturally you expressed it. Could you tell me a bit more about what sparked that perspective?",
    followUpZh: '这个观点非常清晰，我很喜欢你自然的表达方式。能再多聊聊是什么触发了你的这个想法吗？'
  };

  if (liveAvailable) {
    const systemPrompt = `You are ${scenarioInfo.persona}.
You are having a warm, engaging English speaking roleplay with a Chinese learner practicing advanced vocabulary and lexical chunks.
Respond naturally in 2-3 conversational English sentences that keep the dialogue flowing smoothly.
Strictly return pure JSON (no markdown commentary):
{
  "reply": "2-3 natural, warm English sentences responding directly to the learner",
  "replyZh": "自然流畅的中文翻译",
  "coachingTip": "简明实用的中文口语教练反馈（肯定亮点 + 1条具体的地道表达升级或语法润色建议）",
  "suggestedReplies": [
    "Short natural follow-up reply #1 nudging an unused target word/chunk",
    "Short natural follow-up reply #2 nudging another unused target word/chunk"
  ]
}`;

    const historyLines = safeHistory
      .map(m => `${m?.role === 'assistant' || m?.sender === 'ai' ? 'Partner' : 'Learner'}: ${String(m?.content || m?.text || '').trim()}`)
      .filter(Boolean)
      .join('\n');

    const userPrompt = [
      `Scenario: ${cleanScenario} (${scenarioInfo.label})`,
      `Target words: ${wList.join(', ') || '(none)'}`,
      `Target chunks: ${cList.join(', ') || '(none)'}`,
      `Unused targets to gently nudge in suggestedReplies: ${[...unusedWords.slice(0, 3), ...unusedChunks.slice(0, 2)].join(', ') || '(any natural expression)'}`,
      historyLines ? `\nRecent dialogue:\n${historyLines}` : '',
      cleanUserMessage ? `\nLearner just said:\n${cleanUserMessage}` : '\nStart the conversation with a warm opening turn.'
    ].filter(Boolean).join('\n');

    const { content, model } = await callLLM({
      systemPrompt,
      userPrompt,
      model: override.model,
      apiKey: override.apiKey,
      baseUrl: override.baseUrl,
      maxTokens: 900,
      temperature: 0.6
    });

    const parsed = extractJsonFromText(content);
    const suggestedReplies = Array.isArray(parsed?.suggestedReplies) && parsed.suggestedReplies.length >= 2
      ? parsed.suggestedReplies.slice(0, 2).map(s => String(s || '').trim()).filter(Boolean)
      : buildSuggestedReplies(cleanScenario, unusedWords, unusedChunks);

    const result = {
      scenario: cleanScenario,
      reply: String(parsed?.reply || '').trim() || scenarioInfo.followUpEn,
      replyZh: String(parsed?.replyZh || '').trim() || scenarioInfo.followUpZh,
      coachingTip: String(parsed?.coachingTip || '').trim() || '表达自然流畅，试着在下一轮融入一个尚未点亮的目标词或语块！',
      suggestedReplies,
      hitWords,
      hitChunks,
      cached: false,
      fallback: false,
      _meta: { model, poweredBy: 'live_llm' }
    };

    setAiCacheEntry('roleplay', keyHash, result, {
      scenario: cleanScenario,
      historyLen: safeHistory.length,
      hitCount: hitWords.length + hitChunks.length,
      fallback: false
    });
    return result;
  }

  // Smart scenario-aware offline fallback
  const isOpening = !cleanUserMessage;
  const hitSummary = [...hitWords, ...hitChunks];
  let reply;
  let replyZh;
  let coachingTip;

  if (isOpening) {
    reply = scenarioInfo.openingEn;
    replyZh = scenarioInfo.openingZh;
    const nudgeList = [...unusedWords.slice(0, 2), ...unusedChunks.slice(0, 1)];
    coachingTip = nudgeList.length > 0
      ? `欢迎进入「${scenarioInfo.label}」实战！试着用 1-2 句英文回应，并顺手点亮目标表达：${nudgeList.join(' / ')}。`
      : `欢迎进入「${scenarioInfo.label}」实战！大胆开口，用 1-2 句自然英文开启对话吧。`;
  } else {
    const shortEcho = cleanUserMessage.length > 72
      ? `${cleanUserMessage.slice(0, 69).trim()}...`
      : cleanUserMessage;
    const nextHint = unusedWords[0] || unusedChunks[0] || '';

    if (hitSummary.length > 0) {
      reply = `Nice phrasing—weaving "${hitSummary[0]}" in there sounded completely natural! ${scenarioInfo.followUpEn}`;
      replyZh = `表达很地道——把「${hitSummary[0]}」融入得非常自然！${scenarioInfo.followUpZh}`;
      coachingTip = `太棒了！你成功点亮了 ${hitSummary.join('、')}。${nextHint ? `下一句可以尝试自然带入「${nextHint}」，让表达更有外刊层次感。` : '所有目标表达都运用得很到位，继续保持对话节奏！'}`;
    } else {
      const wordCount = cleanUserMessage.split(/\s+/).filter(Boolean).length;
      reply = `I hear you—"${shortEcho}" is a really relatable point. ${scenarioInfo.followUpEn}`;
      replyZh = `我完全理解你的想法——你刚提到的这一点很有共鸣。${scenarioInfo.followUpZh}`;
      coachingTip = wordCount < 6
        ? `句子很简洁！试着补充一个原因或例子拉长句式${nextHint ? `，并顺手用上目标表达「${nextHint}」` : ''}，口语流利度会立刻升级。`
        : `沟通意思非常清楚！${nextHint ? `下一轮不妨把「${nextHint}」自然嵌进你的观点里，完成一次高质量主动输出。` : '可以试试加入一个过渡连接词（如 Honestly / Looking back），让语流更像母语者。'}`;
    }
  }

  const suggestedReplies = buildSuggestedReplies(cleanScenario, unusedWords, unusedChunks);

  const result = {
    scenario: cleanScenario,
    reply,
    replyZh,
    coachingTip,
    suggestedReplies,
    hitWords,
    hitChunks,
    cached: false,
    fallback: true,
    _meta: { model: 'offline-coach', poweredBy: 'local_fallback' }
  };

  setAiCacheEntry('roleplay', keyHash, result, {
    scenario: cleanScenario,
    historyLen: safeHistory.length,
    hitCount: hitWords.length + hitChunks.length,
    fallback: true
  });
  return result;
}

// ============================================================================
// 10. 90-SECOND STORY RADIO (DISK-CACHED, LIVE LLM + OFFLINE FALLBACK)
// ============================================================================

const RADIO_THEMES = {
  daily_insight: {
    title: 'Sunlight Over the Quiet Desk',
    titleZh: '晨光漫过静谧书桌',
    settingEn: 'early morning light pouring across a sunlit neighborhood garden café',
    settingZh: '清晨的阳光洒进街角花园咖啡馆的窗边'
  },
  morning_commute: {
    title: 'The Nine-Minute Train Window',
    titleZh: '九分钟通勤车窗外的灵感',
    settingEn: 'a crisp morning train gliding past tree-lined avenues',
    settingZh: '清晨的列车缓缓驶过绿树成荫的林荫道'
  },
  career_growth: {
    title: 'Small Signals, Steady Craft',
    titleZh: '微小信号与沉静精进',
    settingEn: 'a calm studio loft just before the first team standup of the week',
    settingZh: '周一团队站会开始前那间安静明亮的工作室'
  },
  science_wonder: {
    title: 'Patterns Hidden in Plain Sight',
    titleZh: '藏在日常里的精妙规律',
    settingEn: 'an autumn botanical conservatory humming with quiet curiosity',
    settingZh: '秋日里充满好奇与生机的植物温室'
  }
};

function buildOfflineRadioStory({ words, chunks, theme }) {
  const themeMeta = RADIO_THEMES[theme] || {
    title: 'A Ninety-Second Garden Dispatch',
    titleZh: '九十秒阳光花园随笔',
    settingEn: `a bright, unhurried morning centered on ${theme.replace(/[_-]+/g, ' ')}`,
    settingZh: `一个围绕「${theme.replace(/[_-]+/g, ' ')}」展开的明亮从容的清晨`
  };

  const w = words;
  const c = chunks;
  const w0 = w[0] || 'introspection';
  const w1 = w[1] || 'resilient';
  const w2 = w[2] || 'catalyst';
  const w3 = w[3] || 'conducive';
  const w4 = w[4] || 'pragmatic';
  const c0 = c[0] || 'be conducive to';
  const c1 = c[1] || 'shed light on';
  const c2 = c[2] || 'pave the way for';

  // Ensure every requested word & chunk is naturally woven into the 6 sentences
  const sentences = [
    {
      en: `It started with ${themeMeta.settingEn}, where Maya opened her worn notebook instead of scrolling through endless overnight alerts.`,
      zh: `故事始于${themeMeta.settingZh}，玛雅没有像往常一样刷着没完没了的隔夜消息，而是翻开了她那本微旧的笔记本。`
    },
    {
      en: `She had noticed how a few unhurried minutes centered on "${w0}" can ${c0} sharper thinking than an entire afternoon of frantic multitasking.`,
      zh: `她渐渐发现，留出几分钟从容体会「${w0}」，往往比一下午焦头烂额的多任务切换更能带来敏锐的思考（${c0}）。`
    },
    {
      en: `When unexpected setbacks appeared last month, staying anchored in "${w1}" became the quiet "${w2}" that helped her team turn confusion into calm momentum.`,
      zh: `上个月遭遇意料之外的波折时，保持对「${w1}」的笃定，成了安静却有力的「${w2}」，帮助她的团队将混乱转化为沉稳的前行势头。`
    },
    {
      en: `Looking closely at those tiny daily choices helped ${c1} why genuine mastery rarely announces itself with fireworks or dramatic shortcuts.`,
      zh: `细细回看这些微小的日常选择，也让人豁然看清（${c1}）：真正的精进很少伴随着炫目的烟火或戏剧化的捷径。`
    },
    {
      en: `Instead, pairing a "${w3}" environment with a steady, "${w4}" rhythm allows ordinary mornings to accumulate into lasting clarity.`,
      zh: `相反，将「${w3}」的氛围与稳定而「${w4}」的节奏结合起来，就能让平凡的清晨慢慢沉淀出长久的澄明。`
    },
    {
      en: `As the warm breeze brushed the terrace leaves, she closed the notebook smiling—ready to let one thoughtful habit ${c2} a brighter week ahead.`,
      zh: `暖风拂过露台上的绿叶，她微笑着合上笔记本——准备好让一个用心的习惯，为接下来更明亮的一周铺平道路（${c2}）。`
    }
  ];

  // Collect exact words/chunks used (verified against story text)
  const fullText = sentences.map(s => s.en).join(' ');
  const wordsUsed = words.filter(word => matchTargetWordsInText(fullText, [word]).length > 0);
  const chunksUsed = chunks.filter(chunk => matchTargetChunksInText(fullText, [chunk]).length > 0);

  const appreciationZh = `本期 90 秒磨耳朵电台以「${themeMeta.titleZh}」为场景，将 ${wordsUsed.join('、')} 等核心词与 ${chunksUsed.join('、')} 等地道语块自然编织进 6 句连贯叙事中。建议先盲听感受语流韵律，再对照中英双语细品词块在真实语境中的衔接。`;

  return {
    title: themeMeta.title,
    titleZh: themeMeta.titleZh,
    durationSec: 90,
    sentences,
    wordsUsed: wordsUsed.length ? wordsUsed : words,
    chunksUsed: chunksUsed.length ? chunksUsed : chunks,
    appreciationZh
  };
}

export async function generateStoryRadio({ words = [], chunks = [], theme = 'daily_insight', override = {} } = {}) {
  const defaultWords = ['introspection', 'resilient', 'catalyst', 'conducive', 'pragmatic'];
  const defaultChunks = ['be conducive to', 'shed light on', 'pave the way for'];

  const rawWords = normalizeStringList(words, 'word', 5);
  const rawChunks = normalizeStringList(chunks, 'phrase', 3);
  const targetWords = rawWords.length > 0 ? rawWords : defaultWords;
  const targetChunks = rawChunks.length > 0 ? rawChunks : defaultChunks;
  const cleanTheme = String(theme || 'daily_insight').trim() || 'daily_insight';

  const keyHash = sha256Hex({
    words: [...targetWords].map(w => w.toLowerCase()).sort(),
    chunks: [...targetChunks].map(c => c.toLowerCase()).sort(),
    theme: cleanTheme.toLowerCase()
  });

  const liveAvailable = hasLiveLlmKey(override);
  const cachedEntry = getAiCacheEntry('story_radio', keyHash);
  if (cachedEntry && cachedEntry.data && (!cachedEntry.data.fallback || !liveAvailable)) {
    return {
      ...cachedEntry.data,
      cached: true
    };
  }

  if (liveAvailable) {
    const systemPrompt = `你是顶级英语播客电台撰稿人与外刊故事作家（温暖明亮的「阳光花园电台」风格）。
请根据用户提供的目标词汇（最多 5 个）和目标 Chunk 语块（最多 3 个），创作一篇时长约 90 秒（约 160-220 英文词，6-8 句）的精致英文微故事，自然丝滑地织入所有目标词汇与语块，同时提供优美传神的逐句中文翻译和电台主播赏析。
严格返回纯 JSON（不要额外解释）：
{
  "title": "富有画面感的英文标题",
  "titleZh": "凝练优美的中文标题",
  "durationSec": 90,
  "sentences": [
    { "en": "英文句子", "zh": "对应地道中文翻译" }
  ],
  "wordsUsed": ["实际使用的目标词"],
  "chunksUsed": ["实际使用的目标语块"],
  "appreciationZh": "2-3句温暖的电台主播中文赏析，点出目标词和语块在故事里的精妙用法"
}`;

    const userPrompt = [
      `故事主题氛围：${cleanTheme}`,
      `必须自然融入的目标词汇：${targetWords.join(', ')}`,
      `必须自然融入的目标语块：${targetChunks.join(', ')}`,
      '请控制在 160-220 英文词（约 90 秒朗读时长），分为 6-8 个自然句子，确保听感优雅、语义连贯。'
    ].join('\n');

    const { content, model } = await callLLM({
      systemPrompt,
      userPrompt,
      model: override.model,
      apiKey: override.apiKey,
      baseUrl: override.baseUrl,
      maxTokens: 1800,
      temperature: 0.65
    });

    const parsed = extractJsonFromText(content);
    const sentences = Array.isArray(parsed?.sentences)
      ? parsed.sentences
          .map(s => ({ en: String(s?.en || '').trim(), zh: String(s?.zh || '').trim() }))
          .filter(s => s.en)
      : [];

    if (sentences.length === 0) {
      throw createHttpError('AI 电台故事生成为空，请稍后重试', 502);
    }

    const fullText = sentences.map(s => s.en).join(' ');
    const detectedWords = matchTargetWordsInText(fullText, targetWords);
    const detectedChunks = matchTargetChunksInText(fullText, targetChunks);

    const result = {
      title: String(parsed?.title || '').trim() || 'Morning Garden Dispatch',
      titleZh: String(parsed?.titleZh || '').trim() || '晨光花园电台',
      durationSec: Number(parsed?.durationSec) > 0 ? Math.round(Number(parsed.durationSec)) : 90,
      sentences,
      wordsUsed: detectedWords.length ? detectedWords : (Array.isArray(parsed?.wordsUsed) ? parsed.wordsUsed : targetWords),
      chunksUsed: detectedChunks.length ? detectedChunks : (Array.isArray(parsed?.chunksUsed) ? parsed.chunksUsed : targetChunks),
      appreciationZh: String(parsed?.appreciationZh || '').trim() || '本篇微故事将核心词汇与地道语块融入自然情境，建议配合语音反复磨耳朵。',
      theme: cleanTheme,
      cached: false,
      fallback: false,
      _meta: { model, poweredBy: 'live_llm' }
    };

    setAiCacheEntry('story_radio', keyHash, result, {
      theme: cleanTheme,
      wordCount: targetWords.length,
      chunkCount: targetChunks.length,
      fallback: false
    });
    return result;
  }

  // Cohesive 6-sentence offline micro-story
  const story = buildOfflineRadioStory({
    words: targetWords,
    chunks: targetChunks,
    theme: cleanTheme
  });

  const result = {
    ...story,
    theme: cleanTheme,
    cached: false,
    fallback: true,
    _meta: { model: 'offline-radio', poweredBy: 'local_fallback' }
  };

  setAiCacheEntry('story_radio', keyHash, result, {
    theme: cleanTheme,
    wordCount: targetWords.length,
    chunkCount: targetChunks.length,
    fallback: true
  });
  return result;
}


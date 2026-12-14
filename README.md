# LexiRoot AI · 手机端词根语块与视觉助记 App（PWA）

零第三方依赖的 Node.js 全栈手机端英语精学 App，原生支持添加到 iPhone / Android 主屏幕（PWA），接入 OpenAI 兼容大模型与生图模型（默认配置 `https://beeapi.ai` 的 `gpt-6-sol` + `gpt-image-2.5`）。

## 核心能力

- **AI 资料提纯精读**（`POST /api/ai/analyze`）：自动过滤基础简单词、标出低信息密度句、提取难词词根家族与同根兄弟词、提取 Chunk 词组联想簇及高分句型。
- **AI 无限词根树联想**（`POST /api/ai/expand-root`）：输入任意英文单词或词根，实时生成完整竖向手机词根树。
- **AI 词根与 Chunk 专项练习**（`POST /api/ai/generate-quiz`）：基于当前在学词库动态生成词根推义、语境辨析与 Chunk 升级选择题，答错自动标记重点并可触发助记生图。
- **智能生图时机引擎 + 本地永久缓存**（`POST /api/ai/generate-image`）：生成的 PNG 自动永久缓存在 `data/images/`，永不重复计费，支持 4 种生图时机策略：
  1. **痛点自动触发（推荐默认）**：刷卡点「忘记」或练习答错时后台自动生图，几张卡后重练瞬间视觉锁死。
  2. **词根母图优先**：1 张词根意象母图锚定整棵词根树（1 图记 6 词，省 80% 生图成本）。
  3. **入库预生成 Top 3**：导入新文章后静默为最难的 3 个高阶词提前生图，不阻塞精读。
  4. **纯手动按需生图**：点击单词卡片/词根树上的「生成助记图」按钮才调用。

## 启动方式

```bash
cp .env.example .env
# 在 .env 中填入你的 LLM_API_KEY 与 IMAGE_API_KEY
node server.mjs
```

手机访问部署地址后，在 Safari（iOS）点击「分享 → 添加到主屏幕」或在 Chrome（Android）点击「安装应用」，即可作为独立全屏 App 使用。

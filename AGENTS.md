# AGENTS.md — Project Rules & Workflow Conventions

## 1. Git Commit & Push Rule (Mandatory)
- **After every completed implementation (feature, UI update, or bug fix), always commit and push to the remote branch (`origin/main`) automatically** once automated tests pass — do not wait to ask for confirmation.
- Before committing:
  1. Run all verification suites:
     ```bash
     node tests/e2e-ui-audit.mjs && node tests/smoke-test.mjs && node tests/fsrs-benchmark.mjs
     ```
  2. Confirm `git status` contains only intended project files (never commit `.env`, API keys, or runtime `data/` files).
  3. Write a concise, descriptive commit message and push immediately (`git push origin main`).

## 2. Core Product & UX Principles
- **Single-Hand Minimalist Portrait UX**:
  - Keep every screen ultra-clean with **at most 1–2 primary action buttons** placed in the **bottom thumb zone**.
  - Avoid top header action clutter; keep the bottom navigation bar ergonomic (`[ 刷 ] [ ＋ ] [ 读 ] [ 树 ]`).
- **Iceberg Architecture**:
  - Ultra-simple surface interaction (TikTok/Douyin-style vertical swipe), backed by genuinely deep learning systems underneath (FSRS-v4 spaced repetition, asynchronous background LLM curation & visual art direction, passage slicing, contextual reinforcement).
- **Content Quality & Default Experience**:
  - Never cold-start with an empty feed; always ship ready-to-swipe curated starter content.
  - Keep default difficulty approachable and immediately practical (**B1–B2**), not overly academic.
  - Never surface placeholder copy (such as "待 AI 解析" or "连接 AI 可补全") to users; always provide complete, useful zero-config fallbacks alongside full LLM + AI image upgrades.

## 3. Technical Quality Gates
- **Zero Dead-Link Actions**: Every emitted `data-action="..."` in `public/js/` must have a matching handler.
- **Minimum Font Size**: Keep all font sizes `>= 12px` across HTML, CSS, Tailwind classes, and SVGs.
- **PWA Cache Hygiene**: Whenever adding or removing frontend files under `public/`, update `CORE_ASSETS` and bump the cache version in `public/sw.js`.
- **Scoped Tab Handlers**: Keep bottom navigation delegation scoped to `nav.app-tabbar [data-tab]` so sub-tab buttons inside sheets/screens do not close modals.

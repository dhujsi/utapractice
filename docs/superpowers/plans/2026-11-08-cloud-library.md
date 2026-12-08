# 账号歌单与搜索 Implementation Plan

> For agentic workers: use superpowers:subagent-driven-development; one implementation task at a time, Sol visual comparison, final fresh code review.

**Goal:** Read account playlists, expose supported search categories, remove import prompts, reproduce playlist-detail structure and My typography.
**Architecture:** Existing shared HTML/classic JS + Python bridge; separate catalog normalization and cloud UI modules; preserve audio/session APIs.
**Tech Stack:** Python urllib/http.server, vanilla JS/CSS, Android WebView74, Node/Playwright.
**Spec:** docs/superpowers/specs/2026-11-08-cloud-library-design.md

## Global Constraints
No cloud account writes or auto-download; no secrets in responses/artifacts; no original library writes; no automation/ADB restarts. Mi6 user10 only writable QA. K30 only actual idle including BlackFlow; Sol comparisons. Existing branch codex/mobile-player. Explicit HTTP delivery; no infrastructure changes.

## Review Focus
- Old query/category/detail responses never overwrite current state.
- Login expires and upstream unavailable stay distinguishable from empty data; cookies never returned.
- Pagination bounded, total/more correct, duplicates don't compound; unknown kinds rejected.
- Removing import UI doesn't strand empty library or break legacy DOM listeners/native contracts.
- New assets included Chrome74 APK; cloud download targets correct chosen song; remote data text escaped.

### Task 1: Read-only catalog bridge
Files: new netease_catalog.py/tests/test_netease_catalog.py; modify netease_bridge.py,Dockerfile.netease.
- [ ] Add meaningful failing tests for schemas, bounded params, no secret leaks, accountUID/error, pagination and upstream endpoints.
- [ ] Implement exact spec interfaces, preserve oldmusic songs response/playlist/download; include module in Dockerfile.
- [ ] Run relevantPython suite; commit explicit files; taskcode review gate.

### Task 2: Search/account/playlist UI
Files: new web_static/cloud-library.js/.css; modify netease.js,player-ui.js,templates/index.html,shell.css,app.js as necessary; meaningful browser tests and npm check.
- [ ] Sol measurements/reference audit provided by controller; no screenshot backgrounds.
- [ ] Add behavior regression tests first for race/pagination/Back/empty/import removal.
- [ ] Implement specUI using Task1 contracts; keep actual local audio and multi-source lyric editor.
- [ ] Run check/Node/browser tests, commit explicit files, taskcode review gate.

### Task 3: Native proof/delivery
- [ ] Read-only realcatalog probing without modifying runningservices; fixtures clearly labeled; no false fullsearch claim.
- [ ] Build0.6.0/code17, Java/Python/assets/signature/hash checks, installMi6user10, capture changed surfaces and Sol overlayaudit.
- [ ] Fresh broad code audit, fix bounded findings; finalHTTP/ZIP/APK, docs/localcommits, preservebranch.

2026-11-09范围收窄：用户明确暂不做热搜/建议和特意开发的新功能。撤下discovery/suggest，保留已写现成搜索/歌单接口适配；优先完成字号、歌单详情外观、胶囊及导入入口撤下。分类详情按接口复用通用页，不做完整视频播放器/历史等扩展。

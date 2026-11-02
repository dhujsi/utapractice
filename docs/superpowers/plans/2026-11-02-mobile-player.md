# Mobile Player Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for focused implementation/review. User authorized autonomous decisions and execution.

**Goal:** Deliver a polished mobile-first shared Web/APK music player with reliable playback and retained lyric workflows.

**Architecture:** Existing Flask and Android APIs remain. Shared HTML/CSS is redesigned; a standalone pure playback-state module handles queues/persistence. app.js composes API, audio and UI; netease.js retains online workflows.

**Tech Stack:** Vanilla JavaScript, CSS, HTML dialog, Flask, Android WebView, Node test runner, browser QA.

**Spec:** `docs/design/mobile-player.md`

## Global Constraints
- Preserve shared Web/APK, API/SongDocument contracts and all import/edit/generation flows.
- Real data only; no fake catalog, artwork claims or paid generation triggered by tests.
- One audio element; 320px–desktop layout, safe areas, 44px controls, keyboard access.
- User authorized all reversible implementation decisions; no repeated approvals.
- Separate file ownership for parallel tasks; coordinator owns integration and docs.

## Review Focus
- Out-of-order song requests and stale Android audio download completions.
- Empty/unplayable queues, final track and one-track shuffle behavior.
- Storage corruption/unavailability and stale song restoration.
- User scrolling/seeking while paused or A-B looping.
- Dialog focus, small-height screens, hidden controls and Android asset packaging.

### Task 1: Playback correctness
Files: `web_static/app.js`, `tests/audio_behavior.test.js`.
- [ ] Add executed regression tests reproducing rapid song changes, deferred-download intent and paused A-B seek.
- [ ] Add request identity, matching pending audio intent and preserve source rate/time/play state.
- [ ] Cache lyric nodes, allow keyboard selection, pause scroll following after user scrolling.
- [ ] Run scoped tests and report integration interfaces; review changes.

### Task 2: Queue and session module
Files: `web_static/player-core.js`, `tests/player_core.test.js`.
Interfaces: global/CommonJS `UtaPlayer`, `nextTrack({queue,current,mode,direction,ended,random})`, `reconcileQueue(queue,songs)`, `buildQueue(songs)`, `readSession(storage)`, `writeSession(storage,snapshot)`; mode values `sequence`, `repeat-all`, `repeat-one`, `shuffle`.
- [ ] Test sequence boundaries, repeat, shuffle without self-repeat, no-audio exclusion and storage validation/failure.
- [ ] Implement pure module with no DOM dependencies, no runtime packages.
- [ ] Verify Node tests and review.

### Task 3: Full visual shell
Files: `templates/index.html`, `web_static/app.css`, `web_static/netease.css`.
- [ ] Use Gemini-assisted design and image concept to rebuild all surfaces with shared tokens.
- [ ] Preserve existing input IDs/online workflow elements; add documented player/nav/sheet control IDs.
- [ ] Ensure hidden semantics, forms, accessibility and narrow/short-screen behavior.
- [ ] Review markup consistency before integration.

### Task 4: Integration and regression
Files: `web_static/app.js`, `android/app/build.gradle`, manifest, test scripts.
- [ ] Integrate queue module, custom transport/seek/mini-player, library menus, full-player navigation and sessions.
- [ ] Add guarded Media Session handlers and live status/loading/error states.
- [ ] Remove obsolete sidebar behavior and update tests to real contracts.
- [ ] Browser-test navigation, actual audio, queue, dialogs, import UI, empty states at mobile/tablet/desktop sizes.
- [ ] Run Python/Node checks and Android build; verify APK includes every resource.

### Task 5: Review and delivery
- [ ] Independent whole-change review, fix material findings and verify affected flows.
- [ ] Update README, architecture, WORKLOG, HANDOFF and DECISIONS with verified behavior and limits.
- [ ] Commit scoped functional changes in Chinese; deliver screenshot and build evidence.

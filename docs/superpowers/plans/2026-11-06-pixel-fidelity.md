# 网易云整页叠图还原 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans; 用户已全权授权执行，无须再次设计确认。

**Goal:** 对全部页面恢复真实网易云外观并给出真机叠图证据。
**Architecture:** 保留共享HTML/CSS/classic JS和Android WebView74；新增首页/我的、拆分搜索根/结果状态，现有API/数据层保持。内容可替换但结构不擅自删减。
**Tech Stack:** Flask, JavaScript, CSS, Android Java, Playwright, Pillow。
**Spec:** docs/superpowers/specs/2026-11-06-pixel-fidelity-design.md；测量表docs/design/netease-pixel-measurements.md。

## Global Constraints
- 用户指定对比使用Sol；实现Astra。不得把模型建议变成新确认流程。
- 仅米6d4bad679/用户10，Root独占ADB；不重启共享ADB，不操作其他设备。
- 继续WebView74与既有API、队列/媒体/导入/本地注音；原用户歌库不用于可写测试。
- 仅首页/搜索/我的三根导航；legacy library路由兼容；所有页面必须截图对照。
- 不做BACKLOG批处理，不推送/部署，不改运维配置；使用既有ShareBox交付。
- 原图不修改；每个页面输出原图/新图/50%叠图/完整差分，不用自定尺寸或测试通过宣称视觉通过。

## Review Focus
- 新首页/我的/本地音乐路由对Android Back、深链及共享音频的影响。
- 搜索根/结果切换、重复计数和未选中结果不覆盖草稿。
- 字号极值、持久化损坏/禁用、ruby长句及活动句跟随。
- 玩家菜单与列表菜单目标、队列重排/移除、延迟异步焦点恢复。
- 老WebView flex gap/SVG/弹层/横屏与系统栏；所有页覆盖不能只挑好看的页。

### Task 1: Astra实现整套耦合UI与行为回归
**Files:** templates/index.html; web_static/app.css/player.css/player-ui.js/netease.css及必要shared JS; scripts/test-player-browser.cjs; tests相关行为验证。可新增shell.css但不得新框架。
**Interfaces:** 保留所有现有API和主要DOM ID；UtaShell.navigate支持home/mine/library/search/settings/practice；library保持本地音乐子页，默认home。
- [x] 读spec、测量及实际原图，并记录现有失败证据；为新增路由/字号持久化写实际DOM行为回归，先验证失败。
- [x] 完成首页/搜索根/我的骨架、mini/底栏、所有菜单/设置比例和字号控制；不删层次凑近似。
- [x] 更新既有浏览器回归按新入口操作，覆盖Review Focus，不削减核心断言。
- [x] npm run check、npm test、npm run test:browser通过；记录截图差异与功能限制，按明确文件提交。

### Task 2: Sol生成每页叠图并做视觉审查
**Files:** scripts/compare-ui.py(或仅任务临时工具)；docs/qa/pixel-fidelity-0.5.0.md；dist/qa-mi6-0.5.0产物。
**Interfaces:** manifest行包含id/reference/actual/template/regions/content_notes；原始PNG保持不改，输出overlay/diff和每页核对表。
- [x] Root构建/安装0.5.0，逐个真实操作所有可达页并保存完整PNG；同时保存字号三档、横屏、空库等状态。
- [x] Sol逐页实际查看原图/新图/50%overlay/diff；发现偏差给明确坐标、字体墨迹和容器修正；Root将修正交回同一Astra实现者。
- [x] 对原图/新图尺寸不一致给明确错误，拒绝自动拉伸；保留完整差分，允许另有结构mask但标注。
- [x] 清点每个原有/新增dialog与设置二级页是否有覆盖；不可遗漏，必要内容替换单列说明。

### Task 3: 整体核验与可访问交付
**Files:** package.json/package-lock.json; android/app/build.gradle; README/HANDOFF/WORKLOG/DECISIONS; docs/qa。
- [x] 版本0.5.0/code16，Android构建、相关功能回归、APK资源校验，最终只读代码审查一轮；Sol负责视觉比对。
- [x] 安装最终包，复核修复状态/字体偏好/旋转与临时转发恢复；保留已授权QA素材，不触原歌库。
- [x] 报告与全部依赖复制到既有ShareBox，Chrome实际HTTP打开并验证每个图片链接；给普通网页链接和APK。
- [x] 更新文档并提交，报告真实验收边界，不把功能通过当用户视觉认可。

最终执行记录：2026-11-08全部三任务完成；产品a8bc25d、图库换行修正3c567c3。47实机状态/235项Sol观察，整轮代码及修正复审通过；241声明HTTP链接全部成功，桌面/手机宽度图库验收通过。细微视觉/业务差异及未验媒体行为保留在docs/qa/pixel-fidelity-0.5.0.md；未声称用户接受。

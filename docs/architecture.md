# 架构说明

## 目标

UtaPractice 是本地优先应用。Web 和 APK 应表现为同一个产品，而不是两套功能相近的实现。

## 分层

```text
共享界面（HTML / CSS / JavaScript）
           │ /api/*
     ┌─────┴─────┐
 Flask Web API   Android 本地 API
     │                 │
 文件歌库 / AI任务    APK 私有目录
     │
 网易云同源代理 ── netease_bridge ── NCM API
```

共享界面负责展示、交互和播放器状态。Flask 与 Android 分别实现相同的核心 API。Android Bridge 承接文件选择、WebView 无法读取请求体的本地写入、音频地址与按需下载、同步及 A-B 保活等平台能力。音频仍由页面内唯一的 `<audio id="audio">` 播放，页面切换不会重建音频元素。

## 共享前端模块

| 文件 | 职责 |
|---|---|
| `templates/index.html`、`web_static/app.css`、`web_static/netease.css` | 页面结构、响应式布局、原生 dialog 弹出面板、歌词与唱片视觉 |
| `web_static/player-core.js` | 无 DOM 依赖的队列构建、清理、切歌规则和会话数据校验；浏览器导出 `UtaPlayer`，Node 使用 CommonJS 测试 |
| `web_static/app.js` | API 调用、歌曲与歌词状态、音频加载和播放意图、A-B、导入、编辑、注音生成与 Android Bridge 适配 |
| `web_static/player-ui.js` | 导航、歌库、全屏及迷你播控、队列和歌曲菜单、会话恢复、Media Session；通过 `UtaShell` 提供导航和返回入口 |
| `web_static/lyrics-ruby.js`、`lyrics-ui.js` | 本地读音转换与唯一对齐、预览和应用、异步编辑版本保护 |
| `web_static/netease.js` | 网易云登录、搜索、下载和批量歌单任务 |

脚本先加载 `player-core.js`、WanaKana 与 `lyrics-ruby.js`，再加载 `app.js → lyrics-ui.js → player-ui.js → netease.js`。`player-ui.js` 复用 `app.js` 的歌曲状态与音频操作，通过 `utapractice:songchange`、`utapractice:librarychange`、`utapractice:playbackchange` 更新界面；重命名事件原位更新队列键。修改音频加载或保存行为时，应保持这些通知和播放意图一致。

## 页面与播放器

底部导航提供“我的音乐”“找歌”“设置”；全屏播放器使用内部页面标识 `practice`，从歌曲行或迷你播放器进入。全屏页面支持唱片 / 歌词切换，离开后显示迷你播放器。导航使用浏览器历史；浏览器返回时关闭弹出面板并回到历史页面。Android 返回键调用 `UtaShell.handleBack()`，优先关闭面板，随后按同一历史返回。

“我的音乐”负责搜索、学习状态筛选、全部播放和本地导入。“找歌”保留歌词来源搜索、网易云下载、批量导入及折叠的“歌词工坊 · 校对与注音”。网易云账号、AI 配置、生成任务和 APK 本机同步集中在“设置”。

队列、歌曲更多、导入和练习设置使用原生 `dialog`。歌词独立滚动，手动滚动暂停自动跟随；“回到当前歌词”恢复跟随。仅歌词歌曲可以阅读、编辑与记录学习状态，其音频播放控件禁用。

## 播放状态与恢复

- 队列使用歌曲存储键，过滤重复项和不可播放歌曲。可按需下载的远端音频也可加入队列；歌库更新后重新核对队列。
- 模式为 `sequence`、`repeat-all`、`repeat-one`、`shuffle`。单曲循环仅影响自然播放结束，手动上一首 / 下一首仍可切歌；顺序模式越过队列边界时停止。有效 A-B 循环先于自动切歌执行。
- 连续选歌采用最新请求生效。歌曲读取、音频元数据和 Android 下载完成事件都必须对应当前歌曲与音源，过期响应不能替换当前播放内容。
- 等待下载或更换音源时保留最新的播放 / 暂停意图、进度、倍速与当前 A-B 区间；下载期间暂停不得在完成后意外自动播放。
- 会话以 `utapractice.player.v1` 写入本机 `localStorage`，包含歌曲、进度、倍速、队列、模式、唱片 / 歌词视图、显示模式、假名开关与对齐。数据读取时校验并规范化，存储损坏或不可用不阻断播放器。
- 恢复会话始终保持暂停，等待音频元数据后应用进度。会话属于当前浏览器 / WebView，不属于服务端歌曲文档或多设备同步数据。

Media Session 通过能力检测注册元数据、播放状态、进度以及播放 / 暂停、停止、上一首 / 下一首、seek 操作；不支持的动作单独忽略，不影响页面内播控。Android 仍是 WebView 客户端，尚未引入原生前台媒体服务；后台播放、锁屏、耳机按钮和来电中断行为需在目标真机验证。

## 数据约束

- 一首歌以规范化存储键为主键；存储键不是展示名称。
- 正式歌曲文件只有一种写入格式：`<存储键>.json` SongDocument，包含 `schema_version`、`title`、`artists`、`album`、`source` 和 `lyrics`。
- API 保留 `name` 作为文件键兼容字段，UI 始终优先展示文档内的 `title` 与 `artists`。
- 音频和歌词同名即属于同一首歌。
- 歌词草稿位于 `<歌名>.lyrics_source.json`，只保存编辑状态和任务历史，不是第二份正式歌词。
- AI 成功后原子替换正式 JSON；失败时保留上一版正式歌词。
- `.lrc` 及其翻译、罗马音伴侣文件仅作为旧数据读取入口。
- 旧的歌词数组 JSON 读取时自动兼容；旧的 `artist - title` 文件名只在缺少元数据时做一次兜底推断，不再作为长期数据协议。
- 删除歌曲使用可恢复归档；任务记录删除不影响已生成歌词。

## API 约束

- JSON 写接口必须校验输入并返回明确的 4xx；外部服务失败返回 502/503。
- Web 和 APK 对同一操作返回相同的核心字段。
- `/api/sync/manifest` 只返回歌曲摘要与 `document_version`、`audio_version`，APK 依据版本跳过未变化数据。
- 新功能必须先确定 API 合约，再分别实现 Flask 和 Android。
- 任何用户凭据都不能进入公开响应、日志、仓库或 APK 静态资源。

## 运行约束

- Docker 正式入口是 `web_app:app`，由 Gunicorn 单进程多线程运行。
- 当前任务队列和锁是进程内实现，因此不能开启多个 Gunicorn worker。
- 服务重启时，运行中的任务会标记为失败，用户可以重试。
- 项目面向可信局域网；需要公网部署时必须在反向代理层增加认证和 TLS。

## UI 约束

- 桌面、手机网页和 APK 共用同一页面；布局以手机为基础，覆盖 320px 小屏、横屏和平板 / 桌面。
- 用户界面使用“歌词草稿”“生成并应用”等产品语言，内部格式名只在编辑器等必要位置出现。
- 异步操作必须有进行中、成功、失败状态；危险操作必须使用应用内确认对话框。
- 所有功能必须可用键盘操作，并提供可辨识的焦点状态和无障碍名称。

## 开发验证与资源打包

验证入口在仓库根目录：

| 命令 | 范围 |
|---|---|
| `npm run check` | 共享 JavaScript 语法检查 |
| `npm test` | 队列 / 会话、音频竞态与共享界面行为 |
| `.venv/bin/python -m unittest discover -s tests -p 'test_*.py'` | 后端存储、API、歌词与网易云相关行为 |
| `npm run test:browser` | 临时 Flask 服务与独立歌库上的真实浏览器播放和交互 |
| `./android/gradlew -p android assembleDebug` | Android 编译与共享静态资源打包 |

浏览器测试使用临时端口和测试歌曲，不修改用户数据；网易云请求使用测试响应。`UTA_PYTHON`、`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 和 `UTA_SCREENSHOT_DIR` 分别用于指定 Python、浏览器和截图目录。安装依赖和浏览器的方法见 [README](../README.md#验证与-apk-构建)。

Android 的 `syncWebAppAssets` 在 `preBuild` 前将模板及 `web_static/` 下的 `*.css`、`*.js`、`*.webmanifest`、`*.svg` 和 `vendor/` 的 JS、许可证复制到生成资源目录，再随 APK 打包。新增共享模块或图标时应检查该复制规则和 APK 内的 `assets/webapp/`；不维护第二份手工复制的前端。

## 本地注音合约

`lyrics-ruby.js` 使用本地 `vendor/wanakana.min.js` 转换已有读音，以唯一对齐为接受条件。`lyrics-ui.js` 管理待校对行、预览失效与应用；默认按钮及网易云下载后预览均不提交 AI 任务。

`POST /api/lyrics-workspace/<name>/apply-local` 同时由 Flask 与 Android 本地 API 实现。客户端携带预览时的三个 LRC 源字段和歌词列表；服务端比较源快照，拒绝改字、改时、非法 HTML 或缺行结果，从已存草稿取得翻译和罗马音，保存正式歌曲与生成预览。源草稿改变后必须重新预览。

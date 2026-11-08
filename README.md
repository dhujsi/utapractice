# UtaPractice 练歌房

本地优先的音乐播放器与练歌工具。Web 与 Android APK 共用一套移动优先界面和 API 合约，支持播放队列、同步歌词、升降调、A-B 循环、在线搜索、网易云下载和本地注音（AI 辅助可选）。

## 页面与使用流程

| 入口 | 功能 |
|---|---|
| 首页 | 本地音乐与练习收藏入口；横向推荐卡和歌单卡 |
| 搜索 | 搜索入口与结果页分开；多源歌词搜索、网易云单曲下载；工具菜单进入歌词工坊、歌单导入或下载设置 |
| 我的 | 本地音乐、最近队列与学习分类；“本地”进入完整歌库，支持搜索、分类、全部播放和导入 |
| 我的 → 左上菜单 | 网易云账号与连接、AI 服务设置、生成任务；APK 中另有“本机同步” |
| 全屏播放器 | 点歌曲或迷你播放器进入，默认显示同步歌词，调整进度、速度、A-B、练习设置，管理播放队列 |

切换到底部其他页面后，音乐继续播放，迷你播放器仍可控制播放和打开队列。歌曲更多菜单提供下一首播放、开始练习、标记已学会、本地注音、编辑歌词、重命名和归档。

1. 在“我的 → 本地”导入本地音频和歌词，或在“搜索”下载歌曲。
2. 选择歌曲进入全屏播放器。歌词可点击或用键盘跳转；手动滚动后可点击“回到当前歌词”恢复跟随。
3. 需要注音时，在歌曲菜单选择“本地注音”，或在“搜索 → 右上工具 → 歌词工坊”点击“预览本地注音”。检查读音与待校对行，再点击“应用到歌曲”。无需 AI Key。
4. 下载、导入、粘贴或注音后的歌词统一保存为 `songs/<存储键>.json`，包含歌名、歌手、专辑、来源和歌词；播放器读取同一份文档。

`.lrc`、`.zh.lrc` 和 `.roma.lrc` 只用于读取旧歌库；新数据不会再写成这些格式。

## 本地注音

已有的罗马音通过随应用打包的 WanaKana 转为假名，再用原文假名锚点对齐汉字。原文、时间轴和翻译保持不变；缺少读音、长音拼写不明确或存在多种对齐方式的行保留原文，并逐行提示校对。可直接在读音栏填入假名后重新预览。

预览不会修改歌曲；应用时 Web 与 APK 都会重新校验源草稿、文字与时间，过期预览不会覆盖新草稿。默认流程不联网调用模型、不依赖 AI 配置。歌词工坊保留折叠的“AI 辅助（可选）”手动入口，供需要推测缺失读音时使用。

## 播放与恢复

播放队列支持顺序播放、列表循环、单曲循环和随机播放，并可插入下一首或移除歌曲。手动上一首 / 下一首可以离开单曲循环；顺序模式在队列末尾停止，A-B 循环优先于自动切歌。

当前歌曲、播放位置、倍速、队列、播放模式及歌词显示偏好保存在当前浏览器或 WebView 的本地存储中。重新打开后恢复为暂停状态；存储不可用时仍可正常使用播放器。

播放器下方的练习设置可独立调整原文字号（14–28）、译文字号（10–20）和行距（1.2–2），默认18/12/1.5。外观偏好与播放会话分开保存；切歌和重启保留，恢复默认按钮可重置。假名随原文缩放，调节字号保持底部播控位置。

支持 Media Session 的浏览器可接收歌曲信息和系统播放、暂停、上一首、下一首及进度控制。APK 仍使用 WebView 和共享音频元素，尚未引入原生前台媒体服务；后台、锁屏和耳机控制需要在目标 Android 真机上验证。

## 批量导入网易云歌单

在“搜索 → 工具 → 歌单导入”打开已有批量导入，输入歌单 URL 或数字 ID，预览曲目后选择上方音质并开始导入。导入任务在桥接服务后台逐首运行；页面可显示进度、跳过与失败明细，刷新页面后可恢复查看最近任务。失败曲目不会阻断后续歌曲，重新导入会沿用已有音频并刷新歌词。

每首歌直接调用单曲 `download_song()`：复用音频下载/跳过/覆盖判断、网易云原文/翻译/罗马音获取与时间轴合并、SongDocument 保存。重名但不同网易云歌曲 ID 使用不同文件键，避免覆盖。没有可用歌词的歌曲仍可导入音频；本地注音可从每首歌的更多菜单打开，不会自动触发 AI。

桥接 API：`GET /api/netease/playlist?input=<URL或ID>` 预览；`POST /api/netease/playlist-import`（JSON：`input`、`level`）启动；`GET /api/netease/playlist-import/<任务ID>` 查询进度；`GET /api/netease/playlist-import/latest` 恢复最近任务。歌单最多 2000 首，同时只运行一个批量任务。任务记录保存在 `data/netease/playlist_jobs.json`，服务重启时未完成任务标记为中断，可重新导入。

## 正式组件

- `web_app.py`：Flask API、歌库存储、歌词搜索与 AI 任务。
- `netease_bridge.py`：网易云登录、搜索、音频和歌词下载桥接。
- `templates/index.html`、`web_static/app.css`、`web_static/player.css`、`web_static/netease.css`：Web 与 APK 共用页面和样式。
- `web_static/player-core.js`：独立的队列规则与播放会话存储。
- `web_static/app.js`：歌曲 API、音频加载、歌词、导入编辑及 AI 工作流。
- `web_static/player-ui.js`：页面导航、全屏 / 迷你播放器、队列与弹出面板、会话恢复及 Media Session。
- `web_static/lyrics-ruby.js`、`lyrics-ui.js`：离线读音转换、保守对齐、预览与应用。
- `web_static/netease.js`：网易云账号、搜索、下载及歌单导入界面。
- `android/`：本地优先 Android 壳和 APK 内置 API 实现。
- `tests/`、`scripts/test-player-browser.cjs`：Python / Node 行为测试和真实浏览器回归。

项目只有一个正式 Web 界面：`/`。手机浏览器使用同一个响应式页面，不维护第二套轻量前端。

## Docker 运行

```bash
docker compose up --build
```

打开 <http://localhost:8502>。Compose 会启动主应用、网易云桥接和它依赖的 NCM API。

持久化数据位于 `data/`：

```text
data/songs/                 音频与正式歌词 JSON
data/songs_archived/        归档歌曲
data/song_db.json           练习状态与备注
data/lyrics_jobs.json       AI 任务记录
data/settings.local.json    AI 服务设置（包含 API Key，不要提交）
data/netease/session.json   网易云会话（不要提交）
```

## 本地开发

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
PORT=8501 .venv/bin/python web_app.py
```

Windows PowerShell：

```powershell
py -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
$env:PORT = "8501"
.\.venv\Scripts\python.exe web_app.py
```

只启动主应用时，网易云功能需要另行运行桥接服务，或设置 `NETEASE_BRIDGE_BASE` 指向已有桥接地址。

## 歌曲文档 JSON

正式歌曲文件是一个统一的 SongDocument。`name` 只作为 API 和文件存储键，展示用的歌名、歌手不再从文件名猜测：

```json
{
  "schema_version": 1,
  "title": "歌曲名",
  "artists": ["歌手名"],
  "album": "专辑名",
  "source": {"provider": "netease", "song_id": "123"},
  "lyrics": [
    {
      "time": 12.34,
      "original_html": "<ruby>歌<rt>うた</rt></ruby>",
      "translation": "歌词翻译",
      "roman": "uta"
    }
  ]
}
```

服务端会校验时间和注音标签；前端渲染时只保留安全的 ruby 标签。旧的“歌词数组 JSON”仍可读取，下一次保存时会转成该格式。

APK 同步先读取 `/api/sync/manifest` 的版本索引，只下载发生变化的歌曲 JSON；音频按版本增量下载并发执行，未变化的音频不会重复传输。

## 配置

常用环境变量：

| 变量 | 默认值 | 用途 |
|---|---:|---|
| `PORT` | `8501` | 主应用端口 |
| `DATA_DIR` | 项目根目录 | 歌库、归档、设置和任务记录的统一数据目录 |
| `NETEASE_BRIDGE_BASE` | `http://127.0.0.1:8503` | 网易云桥接地址 |
| `NETEASE_PROXY_TIMEOUT` | `130` | 网易云代理超时秒数 |
| `MAX_UPLOAD_BYTES` | `1073741824` | 单次上传上限 |
| `CORS_ALLOW_ORIGIN` | 空 | 需要跨域调用 API 时显式设置 |

## 验证与 APK 构建

前端检查需要 Node.js 20 或更新版本。先安装 Python 开发依赖及锁定的 Node 依赖；浏览器测试可以使用本机 Chrome，或安装 Playwright Chromium：

```bash
npm ci
npx playwright install chromium
```

在仓库根目录运行：

```bash
npm run check
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
npm run test:browser
```

`npm run check` 检查共享 JavaScript 文件的语法；`npm test` 执行队列、存储、音频状态、歌词编辑、读音对齐和共享界面行为测试。`npm run test:browser` 自动启动临时 Flask 服务，用独立歌库验证真实音频、页面切换、队列、弹出面板、恢复和响应式布局，不读写用户歌库。可通过 `UTA_PYTHON` 指定 Python、`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定浏览器；设置 `UTA_SCREENSHOT_DIR` 可保存截图。在线网易云接口在该浏览器流程中被替代为测试响应，真实登录与下载需另行验证。

Android 构建需要 Node.js 20+（先运行 `npm ci`）、JDK 17 和包含 API 35 的 Android SDK，并配置 `ANDROID_HOME` 或 `android/local.properties`。在仓库根目录运行：

```bash
./android/gradlew -p android assembleDebug
```

原生导入的文件提交、异常回滚和格式识别测试：`./android/gradlew -p android testDebugUnitTest`。实际系统选择器验收可使用独立的 [测试素材来源](tests/android-fixtures/README.md)，不会打入正式 APK。

Windows 使用 `android\gradlew.bat -p android assembleDebug`。APK 输出为 `android/app/build/outputs/apk/debug/app-debug.apk`。构建前的 `syncWebAppAssets` 会打包共享 HTML 和全部静态资源，并通过锁定的 esbuild 将应用脚本转换为 Chromium 74 语法；生成目录由单个任务管理，避免增量构建混入旧脚本。页面改动需要重新构建 APK。安装 debug 包后应补充真机播放、后台与锁屏检查。

## 安全边界

本项目面向本机或可信局域网。网易云桥接没有公网身份认证，不应直接暴露到互联网。AI 与网易云凭据只保存在本地数据目录或 APK 私有目录。

更详细的架构约束见 [架构说明](docs/architecture.md)，APK 合约见 [APK 本地后端](docs/apk-local-backend.md)。

米 6（Android 9 / WebView 74）真机 UI 验收和已知边界见 [验收记录](docs/qa/mi6-0.2.1.md)。debug 包支持 WebView 调试，release 包不主动开启调试。

0.2.2 补充了原生文件选择、空文件重试、BOM 歌词与 Activity 回收后的实际验收，见 [原生导入记录](docs/qa/mi6-0.2.2.md)。

0.3.0已被用户否定。0.4.0直接对照真实网易云9.6.20重做暖灰歌词页、无圈主播放、单行mini、文字导航、队列、歌曲菜单及设置二级导航，见 [历史0.4规范](docs/design/netease-fidelity.md) 和 [逐页核对与验证范围](docs/qa/netease-fidelity-0.4.0.md)。搜索先显示结果，选中歌曲或歌词后才进入下载或工坊；分享发送歌名/歌手文字。随后恢复PVE到Ubuntu的USB透传，0.4.1已实际安装到米6/WebView74并补齐各页截图、触摸、返回和原生分享选择器检查，见 [0.4.1真机记录](docs/qa/mi6-0.4.1.md)。历史安装包 `dist/utapractice-0.4.1-debug.apk`，原图对照入口 `dist/qa-mi6-0.4.1/index.html`。真实单曲下载及后台媒体行为仍待验证，视觉仍由用户判断。


0.5.0恢复首页／搜索／我的三根页，新增独立歌词字号/行距、分离列表与播放器菜单，按同机原图输出整页半透明叠图和未遮罩差分。最终版已装米6，47状态复拍和Sol逐页复核完成，见[本轮规范](docs/superpowers/specs/2026-11-06-pixel-fidelity-design.md)和[本轮验收记录](docs/qa/pixel-fidelity-0.5.0.md)。

[打开0.5.0逐页对照](http://192.168.68.100:17861/utapractice-ui-0.5.0/)：含235项中文观察、可调透明度、完整原图/实机/差分、APK和离线截图包。歌词播放器可分别调整原文字号14–28、译文10–20、行距1.2–2，默认18/12/1.5，切歌与重启后保留。视觉残差和功能验证边界见验收记录。

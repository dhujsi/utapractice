# 技术决策

## 2026-11-06：以真实客户端截图重建歌词主界面

以官方网易云9.6.20在米6上的原始截图作为排版、控件和菜单结构依据，取代首轮AI概念图的视觉基线。依据用户明确反馈，取消唱片和双模式切换，歌词成为默认内容；A-B、速度、练习设置降为紧凑工具行，“已学会”进入歌曲菜单并明确操作目标，不切换当前播放。`player.css` 独立管理播放器，页面与弹层继续共享 `app.css`。

迷你播放器用明确尺寸和 flex 居中，修复旧WebView button grid/padding引起的偏移；导航与迷你播放器之间留8px间距，避免实际高度撑开导致遮挡。保留系统字体缩放和旧会话读取兼容，不迁移歌曲数据。测试通过仅说明行为和已测布局，不等于视觉获得用户认可；0.3.0当前等待米6重新连接后安装与截图复测。

## 2026-11-05：原生导入分离文件准备与提交，使用独立文档来源验收

将可独立验证的流复制和多文件异常回滚放到纯 Java `ImportFiles`，BOM / MIME 识别放到 `ImportFormats`。音频流关闭且非空后才提交，已有有效音频不覆盖；后续元数据写入失败恢复原文件。导入、改名和删除持有相同的 Activity 写锁。此选择保障可捕获异常后的重试，不承诺多文件提交抗断电或进程强杀。

待导入的歌曲关联、歌手和类型通过 savedInstanceState 恢复。原生选择器仍为单选。另建不参与正式构建的 `tests/android-fixtures` DocumentsProvider，仅提供自制素材，使用系统选择器真实点击完成验收；不在正式桥接中加入绕过文件选择器的调试接口。

## 2026-11-05：以米 6 现有 WebView 74 为 APK 兼容基线

真机启动暴露 optional chaining / nullish 语法错误、缺失 DOM API 和 CSS 能力。保留现代共享源码，在单个 Gradle `syncWebAppAssets` 任务中调用锁定版本的 esbuild 转换应用脚本为 Chrome 74；保持 classic script 的加载顺序和共享词法变量。生成器只清理专属输出中的资源，约束输出路径，避免增量构建保留过期脚本。测试递归解析包括 vendor 在内的全部 APK 脚本，并验证资源重新生成。

运行时通过 `compat.js` 检测并补齐实际依赖的能力；CSS 提供明确尺寸与定位回退。唱片布局放在按钮内部元素上以避开旧 Chromium 对按钮 grid 的限制。调试能力仅在 debug APK 启用；不以升级用户系统 WebView 代替应用修复。

歌词触摸先记录起点，移动超过 8px 才暂停跟随并显示恢复按钮，避免 touchstart 新出现的覆盖层抢走原歌词的 click。真实 ADB 触摸与截图作为米 6 验收依据；现代 Playwright 回归补充检查点击、滑动、活动行和横竖屏几何约束。

## 2026-10-11：歌单批量导入复用网易云桥接的单曲管线

批量任务放在现有 `netease_bridge.py`，逐首调用 `download_song()`，不复制音频下载和歌词对齐逻辑。任务顺序执行并持久化进度；同时只运行一个批量任务，避免同名文件并发写入。AI 注音需要用户在“找歌 → 歌词工坊 · 校对与注音”中逐首提交，避免歌单导入隐式产生大量付费 AI 任务。

## 2026-11-03：移动优先播放器使用共享界面与独立队列模块

首页调整为“我的音乐”，与“找歌”“设置”组成底部导航；全屏播放器作为独立视图，返回后由迷你播放器继续控制同一个音频元素。队列、歌曲菜单、导入和练习设置使用原生 `dialog`，保留 Web 与 APK 的共同界面，不引入第二套移动前端。

将无 DOM 依赖的队列规则和会话校验放入 `web_static/player-core.js`，通过 CommonJS 暴露给 Node 行为测试。`app.js` 继续负责 API、歌词、音频加载与 Android 适配；新增 `player-ui.js` 负责导航、列表、弹出面板、播控、会话恢复和 Media Session。沿用现有 Flask / Android API 与 SongDocument，不迁移歌库数据。

播放会话保存在当前浏览器 / WebView 的 `localStorage`，重新打开后保持暂停。存储不可用不影响播放；异步选歌、下载和元数据事件以当前请求为准，避免过期响应切回旧歌曲。队列提供顺序、列表循环、单曲循环和随机模式，A-B 循环优先于自动切歌。

Media Session 采用逐项能力检测，增强浏览器提供的系统播控。Android 本轮继续使用 WebView，没有引入原生前台媒体服务；系统后台、锁屏与耳机行为留给真机验证。构建通过 `syncWebAppAssets` 同步共享 JS、CSS、Manifest 与 SVG，开发检查统一使用 `npm run check`、`npm test`、`npm run test:browser`、Python unittest 和 Android `assembleDebug`。

## 2026-11-03：注音默认使用已有读音在本地转换

依据用户反馈，将 AI 从默认注音和下载后注音流程移除。共享 JS 引擎使用 vendored WanaKana 5.3.1（MIT）转换罗马音，以唯一假名锚点对齐汉字；无法确定的行保留原文并提示校对，不自动猜读音。AI 只保留折叠的显式手动入口。

预览与应用分离。新增共享 `/api/lyrics-workspace/<name>/apply-local` 合约，在 Flask 与 Android 检查 LRC 快照、逐行文字、时间、安全标签，保留 SongDocument 元数据。无需增加运行时服务、字典下载或新后端依赖。详见 `docs/design/local-readings.md`。

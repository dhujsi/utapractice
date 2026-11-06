# 练歌房 Android APK

这是本地优先的 Android 客户端。

APK 使用原 Web UI：构建时会把仓库根目录的 `templates/index.html` 和全部 `web_static/` 资源打进 APK。应用脚本通过 esbuild 转换为 Chromium 74 语法，支持已实测的米 6 / Android 9 / WebView 74。Android 侧提供本地后端、文件导入、在线代理和可选同步，不另写一套播放器界面。

## 工作方式

- APK 内置原 Web UI，不依赖手机浏览器打开网页。
- 首次安装后本地库为空。
- 没有服务器时也可以直接在歌库页导入音频、导入歌词、输入歌词、编辑歌词、保存练习状态。
- Web UI 仍然调用 `/api/...`；APK 内部用本地文件实现核心读写接口。
- 在线时可以在“设置 → 本机同步” 中填写可选同步后端地址并点击同步，例如：

```text
http://your-server.local:8502
```

- 同步先读取轻量歌库索引，只拉取新增或发生变化的歌曲 JSON；音频按 `audio_version` 增量下载，并发执行，未变化的音频不会重复传输。
- 同步是附加能力：同步失败不会影响本地歌库读写。
- AI 生成和歌词搜索需要联网，但直接由 APK 本地后端调用对应服务，不依赖可选同步服务器。

## 本地能力

- `/api/songs` 返回本机歌库，空库返回 `[]`。
- `/api/songs/<name>/meta` 本地保存已学会、音域备注和默认 Key。
- `/api/songs/<name>/lyrics` 本地保存 JSON 歌词编辑结果。
- `/api/songs/<name>/rename` 同步重命名本地歌词、音频、草稿和任务记录。
- `/api/upload/lyrics-text` 本地保存粘贴的 LRC/JSON 歌词。
- `/api/settings` 本地保存 OpenAI 兼容 Base URL、模型和 API Key 状态。
- `/api/settings/test` 直接用本地保存的 OpenAI 兼容配置测试连接，不经过同步服务器。
- 音频和歌词文件导入通过 Android 文件选择器复制到 App 私有目录。
- `/api/songs/<name>/audio` 从本机音频缓存返回并支持 HTTP Range。
- 导入或粘贴的 LRC 会立即转换为同名正式 JSON；AI 完成后也直接覆盖该 JSON。

## 构建

需要 Node.js 20+、JDK 17 和 Android SDK 35。在仓库根目录先执行 `npm ci`，再执行：

```powershell
cd android
.\gradlew.bat assembleDebug
```

产物：

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

这是 debug 签名包，适合自己安装测试；正式分发需要 release 签名。

原生导入单元测试：在仓库根目录运行 `./android/gradlew -p android testDebugUnitTest`。使用真实临时文件验证空输入、异常回滚、已有文件保护与重试，并检查 BOM / MIME 转换。实际文件选择器测试用独立 [DocumentsProvider 素材 APK](../tests/android-fixtures/README.md)，验收后卸载。

## 真机 UI 调试

只在 debug 包开启 WebView 调试。用 `adb -s <目标序列号> shell pidof com.utapractice.app` 取得 PID，再转发 `localabstract:webview_devtools_remote_<PID>` 进行 DOM/控制台检查；截图用同一序列号的 `adb exec-out screencap -p`。多台手机连接时始终指定 `-s`。安装重启后需要重新获取 PID。

真机验收应检查实际 WebView 版本、触摸歌词跳转、键盘遮挡、长标题及横屏；桌面浏览器通过不代表 APK 已通过。详情见 [米 6 验收记录](../docs/qa/mi6-0.2.1.md)。

0.2.2 的导入与进程回收测试见 [原生导入验收](../docs/qa/mi6-0.2.2.md)。

首轮记录（后续已完成下方0.4.1补测）：0.3.0视觉已被用户否定。0.4.0（versionCode14）直接对照真实网易云截图，提供暖灰歌词页、无圈播放、单行mini、文字导航、队列底部模式、歌曲菜单及设置二级页；新增原生文字分享选择器，系统栏颜色与页面对应。安装包 `dist/utapractice-0.4.0-debug.apk`。米6离线，本版尚未实机安装，WebView74兼容复测与分享选择器待验证，见 [本轮逐页核对](../docs/qa/netease-fidelity-0.4.0.md)。

2026-11-06补测：米6在PVE宿主机正常，重新挂接仅该设备的USB透传后恢复。0.4.1/code15已安装到用户10，原WebView74中实际验证了页面、触摸、返回、短横屏和原生文字分享选择器；队列模式底部留白已按原图修为20px。最新包 `dist/utapractice-0.4.1-debug.apk`，详见 [真机记录](../docs/qa/mi6-0.4.1.md)。

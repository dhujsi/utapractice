# 交接

当前分支：`codex/mobile-player`。移动播放器与本地注音改版已完成，版本 0.2.0；尚未部署或推送。

已完成：歌库/找歌/设置、全屏唱片与歌词、迷你播放器、播放队列和四种模式、歌曲菜单、会话恢复、媒体会话和播放竞态修复。设计与验收范围见 `docs/design/mobile-player.md`，计划见 `docs/superpowers/plans/2026-11-02-mobile-player.md`。用户已授权自主实施。

默认注音已改成本地规则流程：歌曲菜单“本地注音”或“找歌 → 歌词工坊 → 预览本地注音”，检查后应用。WanaKana 随 Web/APK 打包；只使用已有日语罗马音/假名，不猜缺失读音。不确定行提示校对，AI 保留折叠的手动入口。实现与约束见 `docs/design/local-readings.md`。

验证：133 项 Node、29 项 Python、17 项实际浏览器检查通过，Android debug 构建成功，12 个共享资源已与 APK 内文件逐字节核对。测试命令见 README；GitHub Actions 工作流已添加，但尚未推送运行。

安装包：`dist/utapractice-0.2.0-debug.apk`（也位于标准 Gradle 输出目录）。仅在本地预览 `127.0.0.1:18651`，其数据来自 `.build/mobile-qa/data` 歌库副本；未修改原歌库、服务器部署或外部服务。

仍需在目标 Android 真机验证后台/锁屏/耳机/来电行为。APK 仍基于 WebView，未引入原生前台媒体服务。网易云真实登录、付费音频下载与 AI 服务未在自动化中调用。

原批量任务继续在 `netease_bridge.py` 中顺序调用 `download_song()`；进度位于 `STATE_PATH` 同目录的 `playlist_jobs.json`。任务中断后可重新导入；相同源 ID 沿用现有文件键。

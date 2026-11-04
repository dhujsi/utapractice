# 交接

当前分支：`codex/mobile-player`。移动播放器、本地注音改版及米 6 真机 UI 修复已完成，版本 0.2.1（versionCode 11）；尚未部署或推送。

已完成：歌库/找歌/设置、全屏唱片与歌词、迷你播放器、播放队列和四种模式、歌曲菜单、会话恢复、媒体会话和播放竞态修复。设计与验收范围见 `docs/design/mobile-player.md`，计划见 `docs/superpowers/plans/2026-11-02-mobile-player.md`。用户已授权自主实施。

默认注音已改成本地规则流程：歌曲菜单“本地注音”或“找歌 → 歌词工坊 → 预览本地注音”，检查后应用。WanaKana 随 Web/APK 打包；只使用已有日语罗马音/假名，不猜缺失读音。不确定行提示校对，AI 保留折叠的手动入口。实现与约束见 `docs/design/local-readings.md`。

验证：137 项 Node、32 项 Python、20 项实际浏览器检查通过，Android debug 构建成功，15 个生成资源已与 APK 内文件逐字节核对。测试命令见 README；GitHub Actions 工作流已添加，但尚未推送运行。

安装包：`dist/utapractice-0.2.1-debug.apk`（也位于标准 Gradle 输出目录），已安装米 6。APK 生成器要求先 `npm ci`，构建时将应用脚本转换为 Chrome 74 语法；不要把原始 JS 手工覆盖到生成目录。仅 debug 构建开放 WebView 调试。

真机：MI 6 / Android 9 / WebView 74，ADB 序列号 `d4bad679`、Android 当前用户 10。测试只针对这台手机，不能操作另外连接的设备。真实截图及问题对照：`dist/qa-mi6-0.2.1/index.html`（29 张最终截图），便携包 `dist/utapractice-0.2.1-screenshots.zip`。详见 `docs/qa/mi6-0.2.1.md`。

米 6 现场修复了旧脚本启动失败、CSS 布局回退、歌词点击失效、活动行定位、弹层与键盘遮挡、长标题横竖屏越界、标题重命名和系统栏配色。手机当前停在歌库、暂停播放，保留两首明确标记的验收素材；原用户旋转设置已恢复，临时同步地址和 ADB 转发已清理，临时服务已停止。临时数据位于 `/tmp/utapractice-mi6/data`，未修改项目原歌库、服务器部署或外部服务。

仍需在目标 Android 真机验证后台/锁屏/耳机/来电行为。APK 仍基于 WebView，未引入原生前台媒体服务。网易云真实登录、搜索和下载未在本轮调用。原生文件选择器已实际打开并取消，受当前用户存储限制，选择文件后复制入库尚未完成验证；音频通过真实同步接口入库并播放。付费 AI 未调用，本地注音已经实际预览和应用。

原批量任务继续在 `netease_bridge.py` 中顺序调用 `download_song()`；进度位于 `STATE_PATH` 同目录的 `playlist_jobs.json`。任务中断后可重新导入；相同源 ID 沿用现有文件键。

# 交接

当前分支：`codex/mobile-player`。移动播放器、本地注音、米 6 真机 UI 及原生导入可靠性修复已完成，版本 0.2.2（versionCode 12）；尚未部署或推送。

已完成：歌库/找歌/设置、全屏唱片与歌词、迷你播放器、播放队列和四种模式、歌曲菜单、会话恢复、媒体会话和播放竞态修复。设计与验收范围见 `docs/design/mobile-player.md`，计划见 `docs/superpowers/plans/2026-11-02-mobile-player.md`。用户已授权自主实施。

默认注音已改成本地规则流程：歌曲菜单“本地注音”或“找歌 → 歌词工坊 → 预览本地注音”，检查后应用。WanaKana 随 Web/APK 打包；只使用已有日语罗马音/假名，不猜缺失读音。不确定行提示校对，AI 保留折叠的手动入口。实现与约束见 `docs/design/local-readings.md`。

验证：137 项 Node、32 项 Python、20 项实际浏览器和 13 项 Android JVM 检查通过，Android debug 构建成功，15 个生成资源已与 APK 内文件逐字节核对。测试命令见 README；GitHub Actions 包含前后端及 Android 检查，但尚未推送运行。

安装包：`dist/utapractice-0.2.2-debug.apk`（也位于标准 Gradle 输出目录），已安装米 6。APK 生成器要求先 `npm ci`，构建时将应用脚本转换为 Chrome 74 语法；不要把原始 JS 手工覆盖到生成目录。仅 debug 构建开放 WebView 调试。

真机：MI 6 / Android 9 / WebView 74，ADB 序列号 `d4bad679`、Android 当前用户 10。测试只针对这台手机，不能操作另外连接的设备。截图总入口：`dist/qa-mi6-0.2.2/index.html`，含 12 张本轮导入过程截图，并链接此前 29 张各页面截图；完整便携包 `dist/utapractice-0.2.2-screenshots.zip`。记录见 `docs/qa/mi6-0.2.1.md` 与 `docs/qa/mi6-0.2.2.md`。

米 6 现场修复了旧脚本启动失败、CSS 布局回退、歌词点击失效、活动行定位、弹层与键盘遮挡、长标题横竖屏越界、标题重命名和系统栏配色。手机当前停在歌库、暂停播放，保留两首明确标记的验收素材；原用户旋转设置已恢复，临时同步地址和 ADB 转发已清理，临时服务已停止。临时数据位于 `/tmp/utapractice-mi6/data`，未修改项目原歌库、服务器部署或外部服务。

0.2.2 已验证真实系统选择器到入库和播放：空 WAV 拒绝与同名重试、BOM JSON、LRC、保留注音和元数据、已有音频保护，以及选择器期间进程被回收后恢复关联。`ImportFiles` 做文件提交和异常回滚，`ImportFormats` 处理 BOM/MIME；不是抗断电的多文件事务。独立测试源 `tests/android-fixtures` 已卸载，临时导入的三首歌曲已清理。

仍需在目标 Android 真机验证后台/锁屏/耳机/来电行为。APK 仍基于 WebView，未引入原生前台媒体服务。网易云真实登录、搜索和下载未在本轮调用。付费 AI 未调用，本地注音已经实际预览和应用。

原批量任务继续在 `netease_bridge.py` 中顺序调用 `download_song()`；进度位于 `STATE_PATH` 同目录的 `playlist_jobs.json`。任务中断后可重新导入；相同源 ID 沿用现有文件键。

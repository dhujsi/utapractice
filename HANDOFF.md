# 交接

当前分支：`codex/mobile-player`，未推送或部署。2026-11-06正在完成0.3.0（versionCode13）视觉重做；0.2.2仍是米6最后安装版本。**米6当前断开，本版尚未安装或实机截图，视觉尚未由用户验收。**

用户明确否定0.2.2的歌词排版、唱片/歌词切换、“已学会”位置、图标与整体视觉。已实际下载官方网易云9.6.20、校验签名并只安装到米6用户10，以游客模式逐页截图，8张原图位于 `docs/design/references/netease-9.6.20/`；“我的”页受登录限制。当前规范为 `docs/design/netease-reference.md`，取代首轮AI概念图；实施计划 `docs/superpowers/plans/2026-11-05-player-visual-rebuild.md`。

0.3.0采用歌词默认内容，删除整个唱片与切换条；“已学会”放入歌曲菜单，保存菜单目标而不切当前歌曲。播放器样式独立为 `player.css`；歌词18/27.9/上下8px、译文12px，A-B/速度/练习设置一行，底部五个播控。统一歌库/弹层尺度与灰色占位封面；mini与导航各56px、相距8px，图标改flex居中。保留系统字体缩放和旧会话读取，未迁移歌库。

当前浏览器截图和真实网易云、旧米6的对照入口为 `dist/qa-player-0.3.0/index.html`，明确标记新图为浏览器。详细检查与待补实机项见 `docs/qa/player-0.3.0.md`。独立审查发现的空歌词入口、宽屏/短屏重叠、触控尺寸与悬停问题均已修正；额外补齐旋转后当前句居中。最终137项Node、32项Python、23项浏览器、13项Java通过，APK构建与16个资源校验通过。安装包 `dist/utapractice-0.3.0-debug.apk`，SHA256 `d7b6bc6162bd49e346a56d03da044e9d6f6227c8c59f9a17fa0f41e6bf49b376`；对照图便携包 `dist/utapractice-0.3.0-screenshots.zip`。

下一步硬件依赖：只操作 `adb -s d4bad679`、Android用户10；重连后安装0.3.0，核对WebView74字体/控件位置并逐页实测截图，恢复旋转设置并清理转发。不要操作其他连接设备。设备离线期间不声称已经完成本版真机验证。

歌单导入后歌词匹配等批处理记录于 `BACKLOG.md`，仅备忘、暂不实施、任务待新建。Sol Extra High可按统一规范承担模块实现；没有切换当前会话模型。

下面为0.2.2功能/真机基线和仍适用的边界，不能当作0.3.0验证结论。

默认注音已改成本地规则流程：歌曲菜单“本地注音”或“找歌 → 歌词工坊 → 预览本地注音”，检查后应用。WanaKana 随 Web/APK 打包；只使用已有日语罗马音/假名，不猜缺失读音。不确定行提示校对，AI 保留折叠的手动入口。实现与约束见 `docs/design/local-readings.md`。

0.2.2历史验证：137 项 Node、32 项 Python、20 项实际浏览器和 13 项 Android JVM 检查通过，Android debug 构建成功，15 个生成资源已与 APK 内文件逐字节核对。测试命令见 README；GitHub Actions 包含前后端及 Android 检查，但尚未推送运行。

安装包：`dist/utapractice-0.2.2-debug.apk`（也位于标准 Gradle 输出目录），已安装米 6。APK 生成器要求先 `npm ci`，构建时将应用脚本转换为 Chrome 74 语法；不要把原始 JS 手工覆盖到生成目录。仅 debug 构建开放 WebView 调试。

真机：MI 6 / Android 9 / WebView 74，ADB 序列号 `d4bad679`、Android 当前用户 10。测试只针对这台手机，不能操作另外连接的设备。截图总入口：`dist/qa-mi6-0.2.2/index.html`，含 12 张本轮导入过程截图，并链接此前 29 张各页面截图；完整便携包 `dist/utapractice-0.2.2-screenshots.zip`。记录见 `docs/qa/mi6-0.2.1.md` 与 `docs/qa/mi6-0.2.2.md`。

米 6 现场修复了旧脚本启动失败、CSS 布局回退、歌词点击失效、活动行定位、弹层与键盘遮挡、长标题横竖屏越界、标题重命名和系统栏配色。手机当前停在歌库、暂停播放，保留两首明确标记的验收素材；原用户旋转设置已恢复，临时同步地址和 ADB 转发已清理，临时服务已停止。临时数据位于 `/tmp/utapractice-mi6/data`，未修改项目原歌库、服务器部署或外部服务。

0.2.2 已验证真实系统选择器到入库和播放：空 WAV 拒绝与同名重试、BOM JSON、LRC、保留注音和元数据、已有音频保护，以及选择器期间进程被回收后恢复关联。`ImportFiles` 做文件提交和异常回滚，`ImportFormats` 处理 BOM/MIME；不是抗断电的多文件事务。独立测试源 `tests/android-fixtures` 已卸载，临时导入的三首歌曲已清理。

仍需在目标 Android 真机验证后台/锁屏/耳机/来电行为。APK 仍基于 WebView，未引入原生前台媒体服务。网易云真实登录、搜索和下载未在本轮调用。付费 AI 未调用，本地注音已经实际预览和应用。

原批量任务继续在 `netease_bridge.py` 中顺序调用 `download_song()`；进度位于 `STATE_PATH` 同目录的 `playlist_jobs.json`。任务中断后可重新导入；相同源 ID 沿用现有文件键。

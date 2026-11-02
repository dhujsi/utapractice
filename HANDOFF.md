# 交接

当前分支：`codex/mobile-player`。基于已有歌单批量导入版本进行移动播放器改版，尚未部署或推送。

设计与验收范围见 `docs/design/mobile-player.md`，实施计划见 `docs/superpowers/plans/2026-11-02-mobile-player.md`。用户已授权自主实施，不需要再次请求设计确认。当前正在并行实现视觉界面、播放可靠性、队列与会话恢复，再进行浏览器和 APK 验证。

批量任务在 `netease_bridge.py` 中顺序调用原有 `download_song()`；进度位于 `STATE_PATH` 同目录的 `playlist_jobs.json`。任务中断后可重新导入；相同源 ID 沿用现有文件键。AI 注音仍使用现有单曲“歌词制作”任务，批量导入只自动处理网易云原文/翻译/罗马音。

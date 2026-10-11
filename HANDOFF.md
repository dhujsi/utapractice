# 交接

当前分支：`codex/playlist-batch-import`。歌单批量导入代码、界面与测试已完成，尚未部署或推送。

批量任务在 `netease_bridge.py` 中顺序调用原有 `download_song()`；进度位于 `STATE_PATH` 同目录的 `playlist_jobs.json`。任务中断后可重新导入；相同源 ID 沿用现有文件键。AI 注音仍使用现有单曲“歌词制作”任务，批量导入只自动处理网易云原文/翻译/罗马音。

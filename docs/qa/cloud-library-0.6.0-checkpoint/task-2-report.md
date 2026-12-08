# Task 2 — 目录 UI 与歌单外观

状态：实现与自查完成，提交 `77eff4c`（12个显式文件），提交后工作区干净；等待主代理代码 gate、原生构建和实机视觉验证。沿用交接时的全部未提交实现，没有重开任务。

## 范围与接口

- 新增 `web_static/cloud-library.js/.css`，在现有 shell 中增加 `#catalog/{kind}/{id}` 页面；Back、Forward、刷新恢复目录身份，不因打开目录选中本地歌曲。
- `UtaNetease.request(path, options)` 复用现有 Android/直连/同源 transport；`UtaNetease.chooseSong(song)` 保存选中歌曲快照并打开既有下载选项。下载仍显式触发，搜索变化不会替换下载目标；原失败提示、进度和本地注音流程保留。
- 目录使用 `/api/netease/search`、`/account/playlists`、`/catalog/detail` 的 Task 1 契约。查询和详情对象身份防止迟到响应覆盖；分页按 type/id 去重，上限 offset 10000；错误、未登录、真实空列表分别显示，并有重试入口。
- 我的入口加载账号只读歌单，按 owned 区分创建/收藏。其他现成分类复用通用列表，不增加视频播放器、热搜、建议、搜索历史、语音输入或云端写入。
- 删除全部 root-prompt 节点/样式与可见独立导入入口；保留导入 dialog/协议和上下文歌词修复。现有 39 项浏览器检查更新导航及导入进入方式，未删除音频编辑断言。

## 外观

- 我的工具字级 12.5px、快捷项 11.5px、音乐主标签保留 16px 并用 600 字重；近期文字前加锁图标。
- 本地/目录页采用内容区 244px 绿色 hero、98px 封面、62px 歌曲行、44px 行封面、固定头部和滚动工具条；筛选面板按需打开；隐藏根导航，mini-player 距底部 26px。没有广告占位或登录胶囊。
- 页头右上角已确认使用 `#i-more` 并旋转 90°，为纵向三点；其实际动作沿用播放队列。云端工具栏显示歌曲列表，不假装云端歌曲已经可整单播放；本地页保留播放全部。
- 亲自查看 `search-playlists-reference.png` 并结合 Sol 测量：修正分类栏为内容区 y=47 / 高28px；移除成功目录结果上方多余计数行，首封面 x=16 / y≈89.3 / 48×48px，相当于 DPR3 加72px状态栏后的 x48/y340/144方形。保留真实加载、警告、错误和空结果信息。
- 搜索分类仍包含本产品的歌词和现成 API 分类，来源/筛选控件也保留；没有假装与官方分类顺序、品牌按钮及社交指标完全相同。完整原生字墨比较仍交给主代理/Sol。
- MainActivity 只增加展开/折叠歌单的状态栏、导航栏配色。自查另修正页面跳转外观同步时机，避免折叠歌单返回我的后状态栏颜色残留。

## 验证及 RED/GREEN 归属

- 交接日志已读取：`/tmp/uta-task2-node.log` 为135项通过/0失败；`/tmp/uta-task2-browser.log` 为39项通过；`/tmp/uta-task2-cloud.log` 为8项通过。以上是前任执行证据，本代理未冒称亲历其 RED 或重跑完整旧套件。
- 发现当前脚本的搜索首图位置断言在旧日志之后已变化；亲自运行针对性检查得到 RED：首封面 y131，而目标为89。修正分类栏、成功状态行和结果间距后 GREEN。
- 亲自增加并观察另一 RED：滚动后的目录跳转我的，最后外观仍为 `playlist-collapsed` 而非 `mine`。将 navigate 的 syncAppearance 放到视图切换/滚动/导航事件之后后 GREEN。
- 最新亲自运行 `npm run test:cloud-browser`：8/8通过，日志 `/tmp/uta-task2-cloud-final.log`。覆盖快速查询/分类竞争、分页去重、账号断开/网络失败/空/重试、详情竞争/Back/Forward/刷新、捕获下载目标、无导入/胶囊、局部筛选、320/360/390布局/固定工具条/系统栏恢复以及歌词响应竞争。
- 最新亲自运行 `npm run check`、`node --check scripts/test-cloud-browser.cjs`、`git diff --check`：均 exit 0。最终小改动只跑相关目录套件，未无故重跑全套。
- Browser 技能已读，但当前可调用工具中没有 Node REPL/Browser 执行工具；按本任务明确授权沿用项目隔离 Playwright 脚本。目录测试拦截全部请求并使用 QA fixture，不读取真实账号或写实际歌库。

## 限制与后续 gate

未运行 ADB、构建 APK、改版本、改后端、部署/重启服务、写云端或消费 AI。浏览器成功不能替代真实 WebView74/原生字墨验收；新 JS/CSS 打包、MainActivity 编译和最终截图由主代理验证。上游 video 不可用等真实能力限制沿用 Task1 报告，不声称十类真实搜索全通。测试和报告没有个人歌单名称、头像、账号ID或令牌。

显式提交文件：MainActivity.java、package.json、scripts/test-player-browser.cjs、scripts/test-cloud-browser.cjs、templates/index.html、tests/lyrics_ui.test.js、web_static/app.js、web_static/netease.js、web_static/player-ui.js、web_static/shell.css、web_static/cloud-library.js、web_static/cloud-library.css。本报告按既有 .superpowers 忽略策略留存工作区。

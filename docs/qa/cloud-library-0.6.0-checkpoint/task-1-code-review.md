# Task 1 code gate

Review: `6ae35df..c41a540`（`c41a5405dde42120bf6867b5bc77bf3e252f64ab`），2026-11-09。

## 审查边界（先于结论）

仅审查本次四文件：`netease_catalog.py`、`tests/test_netease_catalog.py`、`netease_bridge.py` 的目录接线差异、`Dockerfile.netease`。以当前收窄 spec、Task 1 report 和保存的 diff 为准。现成搜索/详情接口包装属于允许范围；热搜、建议和新播放器交互不属于范围。

本 gate 不判断字号、歌单 UI、原图相似度、前端竞态、APK/ADB、部署，以及未改动的历史登录/导入/下载实现；也不把真实 video 未验证提升成“十类真实可用”。不要求另起账号体系、云同步或专属分类页面。

遵照本次审查约束，没有重跑测试、真实账号探测或 ADB，没有修改产品代码。测试结果为实现报告所记载的证据，不声称由本 reviewer 重新执行。

## Spec: ✅

- 十种搜索分类及八种详情分支有明确映射；旧 music `songs` 兼容字段沿用原 `normalize_search_song`（catalog:134–140、184–206；bridge:700–712）。原 playlist/download 接口未在差异中改动。
- 账号 UID 取自 `/login/status`，调用方 uid/cookie 不进入上游参数。账号返回只投影身份和歌单字段；正常的未登录、登录失效、连接失败与真正空列表可区分（catalog:110–132、227–249）。
- 路径、kind、ID、分页与搜索词均限制；三个新增路由只能到常量只读路径。没有云端写入、保存 Cookie、自动下载或批任务调用。媒体/封面 URL 限 HTTP(S)、有主机且无用户信息，未输出 HTML（catalog:18–22、51–80、251–255、307–326）。此处不把媒体签名 URL 本身当作登录 Cookie。
- 错误经 `CatalogError` 转成明确 HTTP 状态与公开文案，不转发传输异常内容；缺失搜索结构不会伪装空结果。HTTP401/403/404 有专门映射。删除 discovery/suggest 的路由、路径白名单及测试证明符合收窄要求。
- 账号/用户歌单先取 offset=0 的至多 10000 项快照，按 ID 去重后本地切页；more 仅覆盖实际已读快照，截断有 warning。radio 首批结果的局限也明确披露。一般上游分页按原始行消耗计算，页内去重不会错误重读同一偏移；offset/limit 有界（catalog:178–225）。
- Dockerfile 第 5 行复制新增模块，避免桥接镜像启动时缺少 import。

## Quality: Approved

**Critical：无。Important：无。** 可以进入 Task 2，无需为本 gate 扩大后端范围。

已有 fixture 覆盖搜索类型/真实空值/错误区别、隐私投影、参数白名单、UID 来源、账号连续分页及去重、八种详情、旧 music 接口和路由错误。报告明确区分此前 RED 与本代理亲历 RED，并报告项目 `.venv` 全 55 项通过；未将系统 Python 缺依赖伪称为产品失败。真实只读证据为账号 20/20/2、42 个唯一 ID，9 类搜索标准化成功；video 上游空结构正确报 `upstream_invalid`，video 详情仅 fixture 验证。此限制应继续保留在最终交付说明中。

**Minor（明确后置，不阻塞）：** catalog:199 的 radio 快照在本地切片后才由 `page/items` 去重；若上游首批本身含跨切片重复 ID，两个请求仍可能返回同一 ID。catalog:264、271 的 playlist 分支按唯一 ID 切片却保留原 trackCount；若 trackIds 自身含重复 ID，尾页可能多提示一次 more 后得到空页。当前报告没有证明正常上游会触发这两种形状；账号主路径已在切片前去重且有回归，因此不以此阻塞当前字体/歌单 UI 优先事项。后续有真实复现时再统一本地快照的唯一项 total/more，前端累积列表继续按实体 ID 去重。

# Task 1 — 只读目录桥接

状态：实现完成，等待主代理代码审查。提交：`c41a540`（增加只读网易云目录与账号歌单接口）。仅提交授权的 4 文件：netease_catalog.py、tests/test_netease_catalog.py、netease_bridge.py、Dockerfile.netease。保留上一代理既有实现，未重开任务。

## 范围与契约

已按最新收窄范围删除 discovery/suggest 方法、路由、上游白名单和对应功能测试；404 回归证明不会访问上游。原 status、playlist、download 等接口保留。

- `GET /api/netease/search?kind=&q=&offset=&limit=`：kind 为 music / album / artist / playlist / user / mv / lyrics / radio / video / voice，默认 music。返回 `{kind,items,total,offset,limit,more}`；music/lyrics 另有兼容 `songs`。item 为 `{id,type,title,subtitle,cover,count?,song?}`，歌词 item 的 type 为 music。voice 使用 `/search` 的 data.resources[].baseInfo。
- `GET /api/netease/account/playlists?offset=&limit=`：仅从 login/status 取得 UID，忽略调用方 uid/cookie。返回 `{connected,profile,items,offset,limit,more,warning?}`；profile 为 `{userId,nickname,avatarUrl}`，每个 item 带 owned。
- `GET /api/netease/catalog/detail?kind=&id=&offset=&limit=`：允许 playlist / album / artist / user / radio / mv / video / voice。返回 `{kind,id,title,subtitle,cover,description,items,songs,total,offset,limit,more,mediaUrl?,warning?}`。
- offset 0..10000、limit 1..100；显式参数/路径白名单，失败以 `{error,code}` 和真实 HTTP 状态输出。既支持 JSON 状态，也将 urllib HTTP401/403/404 映射成登录/访问/不存在错误，异常信息不转发。

## 分页修正及限制

真实 `/user/playlist` 的 limit=2 被忽略：offset=0/2/40/42 分别返回 42/39/1/0 条且 more=false。透传分页会跳过一项。现账号/用户歌单固定读取 offset=0、limit=10000 的有界快照，先按 ID 去重再本地切页；上游若仍截断附 warning，只在已取得快照内提供后续页。每个 HTTP 请求重新读快照，不做长期账号缓存；账号内容在两次请求间变化仍可能影响一致性。

radio 搜索的上游 limit/offset 不可靠，固定首批查询、本地切页；保留原始 total，并附首批受限 warning，不假装可读全部计数。

## 测试证据

- 接手时 20 个既有 catalog 测试 GREEN；先前 RED 阶段来自上一个代理交接，当前代理未重新冒称见证。
- 当前代理亲自观察 RED：移除路由回归收到 502 而非404；账号模拟42项的连续分页缺第3项；HTTP401误归类 upstream_unavailable；跨页重复ID未消除。
- 对应修正后 GREEN：catalog 23项；最终 `.venv/bin/python -m unittest discover -s tests -q` 全55项通过（0.301s）。`git diff --check` 通过。
- 首次系统 python3 全套因缺 librosa 导致 test_local_ruby/test_web_api 导入失败；改用既有项目 .venv 后全套通过，未安装/更换依赖。
- 测试用临时目录/注入传输，未写用户歌库、账号状态或消费付费AI。

## 真实只读探测（2026-11-09）

通过 docker exec 将当前模块源码仅加载进一次性 Python 进程内，复用运行桥接的 ncm_request；未部署文件、重启服务、写Cookie或执行登录/下载。报告不含账号名、ID、头像或令牌。

- 账号三页 20/20/2，more=true/true/false，共42个唯一ID，无重漏。
- 10个搜索分类中9个实际标准化成功；本次 video(1014) 上游HTTP200但 result={}，适配器明确返回 upstream_invalid。不能将“HTTP200”宣传为10类全部可用。
- 公开搜索结果的 playlist / album / artist / user / radio / mv / voice 详情均真实成功；MV返回可用媒体URL但未播放或下载。video详情只有fixture契约验证，未证实真实可用。
- localhost:3000 为不相关鉴权服务，未用其401冒充网易云结果。

未修改主代理文档/引用、UI、ADB、基础设施或其他文件；本报告在既有 gitignore 下留存。

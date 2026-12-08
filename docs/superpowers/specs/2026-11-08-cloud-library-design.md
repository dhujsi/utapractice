# 账号歌单、完整分类搜索与歌单详情外观

用户在0.5.0验收后明确要求：删除去登录胶囊；修正我的字级；本地音乐参考打开歌单；尽可能实现网易云搜索页可用接口；账号歌单替代独立导入页。沿用用户全权授权，继续既有分支，保留播放器/字号/练习。比较使用Sol。

## 选择与边界
采用现有增强版网易云API+Python桥接+共享WebView界面，增加有白名单的只读目录接口与独立cloud模块。相比抓取官方App会话或重写服务，此方案复用已登录桥接账号，实测42个账号歌单可读取；不提取手机Cookie，不登录/退出账号，不修改云端收藏/关注，不隐式下载或启动批处理。独立导入用户入口撤下，底层协议/文件导入代码保留兼容，不删数据。

K30只有mower和BlackFlow均无任务且剩余休息至少10分钟时才借用，并留2分钟归还余量；不停止/重启自动化。当前BlackFlow占用，先用米6游客可访问的公开歌单和原图，绝不伪称使用已登录K30。手机号/账号令牌不得出现在报告。

## 目录接口（桥接/api/netease/）
沿用status、playlist、download。新增search?kind=&q=&limit=&offset=、account/playlists?offset=&limit=、catalog/detail?kind=&id=&offset=&limit=。只读无任意路径代理，参数白名单/有界分页，错误不能伪装空结果，任何返回剥离Cookie/令牌。

search kind: music(1)、album(10)、artist(100)、playlist(1000)、user(1002)、mv(1004)、lyrics(1006)、radio(1009)、video(1014)、voice(2000)。综合由明确分类摘要组成，不假装官方个性化排序；原多源歌词搜索继续保留。返回统一{kind,items,total,offset,limit,more,songs?}；items{id,type,title,subtitle,cover,count?,song?}，song沿用normalize_search_song。music兼容原songs响应。account/playlists从login/status获得UID，返回{connected,profile,items,offset,limit,more}；不接受调用方任意UID冒充当前账号。catalog/detail对白名单playlist/album/artist/user/radio/mv/video/voice读取相应公开详情，统一{kind,id,title,subtitle,cover,description,items,songs,total,offset,limit,more,mediaUrl?}；缺失/受限明确错误。视频地址仅媒体返回，不能插入任意HTML。

## 界面
去掉首页/搜索/我的悬浮导入/登录prompt，mini+三根导航保留。我的按实测字墨修正，不以用户昵称长短当字号测量；新增账号歌单分创建/收藏及错误/登录/连接状态，账号身份进入真实设置。所有导入触发入口撤下或替换为账号歌单/搜索；后台DOM保留供旧合约，但不出现可见独立导入页。

本地歌库采用歌单详情结构：页头、封面与标题/歌曲数/描述、固定播放全部工具行、序号/歌名/歌手行，原搜索/分类/队列/更多/练习能力保留。云端歌单同结构详情，读取/分页，不自动整单下载；单曲沿用显式下载弹层、失败/版权提示。本轮不伪装云端音频已在手机离线可用。

搜索保留既有入口及多源歌词流程，增加现有搜索接口可直接提供的分类结果/分页；不做热搜、建议、历史、语音、视频播放器等新交互。优先让单曲、歌单结果与已存在的下载/歌单链路真实可用，专辑/歌手等既有详情接口可用时复用同一个简洁目录视图。非核心分类的完整专属页后置，不用新功能稀释UI修正。

2026-11-09用户补充明确：登录仅为参考正确的歌单打开页；不把这句话扩张为账号体系工程。真实公开歌单详情已在米6游客打开并截图；K30不是必要前提。账号歌单只读列表复用/user/playlist，不加同步、云端编辑或自动批处理。

## 验证
真实上游只读探测与隔离fixture行为测试区分；不使用用户歌库写测试、不消费付费AI。Backend分页/无权/异常/未知kind/隐私/歌曲标准化有测试；浏览器覆盖快速切查询/分类/详情、分页去重、账号失效/连接失败、旧导入入口不可见、Back、320/360/390与WebView74兼容。最终构建0.6.0并装米6用户10，原图/实机/50%叠图/完整差分由Sol检查变化页面。既有ShareBox交付，真实账号相关截图需脱敏或使用QA素材，不发布个人歌单名称/头像。

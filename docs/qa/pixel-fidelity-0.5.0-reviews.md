# 0.5.0 独立复核记录

产品范围：34d630a..e2c5d59；最终产品修正a8bc25d。此记录不代替用户视觉验收。

## Sol视觉组A

A组最终视觉核对（a8bc25d；Mi6 user10，1080×1920，DPR3，fontscale1.05）

已实际查看全部16张最终contact及其参考/实机/50%原位叠图/未遮罩绝对差图；对首页、我的、播放器、设置头部和mini、AI/同步字段另看原图尺寸局部。未调用ADB、未改产品或源图。

交付意见：在已声明封面、业务字段、歌曲及三列根导航差异的范围内可交付；没有发现阻塞级裁切、操作相撞、长歌名吞掉艺术家或AI/同步标签折行。完整业务不同的页仅按声明模块判断，不宣称全页像素一致。

低严重度残差（P3）：
- home推荐字墨：参考(332,127)–(421,169)，实机(334,132)–(430,178)，下移5–9px、字墨略大；下划线同y207–213，实际右移5px。菜单墨框由(48,131)–(94,169)变为(48,135)–(96,177)。
- mine顶部菜单：参考(48,127)–(102,173)，实机(49,133)–(101,179)，下移6px；顶部加号/搜索仍有少量轮廓差。
- settings及同组二级页返回图标：参考(55,128)–(80,172)，实机约(58,135)–(80,177)，偏下且稍窄；同词设置标题字墨基本重合。
- mini队列、播放器分享/循环/前后曲等仍有笔画端点和描边差异；真实动作替换部分不应按原图标语义逐像素强求。

边界：search-music本次为明确网络不可用状态，无法凭空确认成功结果行；search-filters为不同表单面板，实机顶y488对参考y617，已明确记录。歌手卡、VIP权益、原生特有动作及封面未伪造。16×5条具体中文观察见final-group-a-zh.json，所有原始PNG保留。


## Sol视觉组B

# 最终视觉复核 B组

构建：a8bc25d；APK SHA-256：928a5c8714a5f06c0add66fc0bde12f4b99b873020a0b757eb84f95c7b0d1416。

已实际查看分配的16张最终contact图，每张包含参考/实际/50%叠加/原始差分，并补看8张原尺寸图检查字体、滑杆和输入内容。逐页严格五条中文观察见 final-group-b-zh.json，与manifest五个区域顺序对应。坐标均为1080×1920原始物理像素；“约”表示按可见字墨或边界量测，非CSS计算值。

交付结论：在manifest声明的原生模块和真实业务替换范围内，本组没有发现需阻止交付的明显排版、文字遮挡或控件裁切问题；可作为该限定范围的最终视觉验收。不能称16页整页逐像素相同：操作列表被导入表单、元数据表、真实编辑器和本地注音预览替换，差分中的这些内容差异已明确保留。

非阻断残差：设置类返回箭头相对模板约右移3px、下移7px且较灰；工坊相邻卡片间隔36px较模板48px少12px；歌词滑杆拇指48px较模板44px大4px，音高拇指约42px较模板小2px；滑杆左端54px较模板47px右移7px；找歌工具动作文字约右移13px、144px节拍较模板150px少6px、图标较小。通用面板标题实际字墨约38–39px对模板40px，属于轻微字形/基线残差。

Important未决项：本组可见范围内未发现新的Important视觉阻断。静态图不证明动作执行成功或数据不被修改；取消不改歌、音高播放变化、导入等功能结论应引用主任务功能验证。本组不运行ADB、不编辑产品。

覆盖边界：import-lyrics首帧只到专辑字段上沿，其LRC/JSON和提交区域由最终 import-lyrics-lower（C组）覆盖；workshop-editor首帧为校对中段滚动，底部由最终 workshop-editor-lower（C组）覆盖。lyric-type/practice/pitch是练习面板不同展开/滚动状态，首帧下沿不是完整设置清单。workshop-preview内部预览视口截到0:12行，顶部刷新/应用入口完整；没有据此声称全部12行已在同一帧显示。rename未显示键盘，本报告仅覆盖无键盘状态。


## Sol视觉组C

# C组最终只读视觉复核

构建：a8bc25d；APK SHA-256：928a5c8714a5f06c0add66fc0bde12f4b99b873020a0b757eb84f95c7b0d1416。

已实际查看分配的15张四联图（参考、米6实际、50%叠图、完整绝对差图），对确认面板、系统分享、最大字号长句、练习下滚、登录/连接及导入/AI区域追加原分辨率核对。每页严格5条、共75条逐区域中文观察在 final-group-c-zh.json，顺序与 final-group-c.json 的regions一致。

交付判断：本组没有尚未关闭的Important/阻断布局、横向溢出或最大字号挤压固定播控问题。系统选择器与分享器按已声明Android9同机0.4.1系统模板验收；不能据此宣称网易云UI复刻。系统分享首轮实际截图只有变暗播放器，已通知主代理重拍；最终重生成四联图已目视确认真实选择器，面板区域差图为黑，原证据缺失已关闭。

保留的内容/结构差异：确认归档面板与参考更多操作列表业务不同；无匹配库页面有搜索、练习分类、根导航，参考为空库子页；账号登录、连接、导入及工坊为真实表单，而参考设置页只提供卡片/字级模块；播放器曲名、时长、歌词及话筒/快捷控制内容不同。以上均已逐区域记录，不能解释成整页逐像素等价。

次要残差：返回、分享、播控和底栏图标有少量轮廓/基线差；实际库底色偏蓝灰，空状态文案/按钮有约十余至30像素纵差；AI结果卡间距约37而非参考48物理像素；下滚导入标签与练习上游滑块在视口边界有部分裁边；最大字号长句末尾单独一字成行，但七组ruby与两行译文不撞行、未越界。

最大/最小字号是用户控制的主动差异，固定播放器几何与网易云播放器模板比较，不能把字号差描述成伪造或等值复刻。切歌/重启两图支持大字号渲染仍在；精确28/20/2持久化值须由主任务设置读取证据支撑。长句图按已声明真实编辑器持久化的QA fixture核对，本次只读复核未操作歌词、ADB或产品文件，恢复情况采用主任务声明。

开放重要问题：无。此结论限本组15页与声明模块，非全产品/功能通行证。


## 执行判断与代价

- 延用既有功能分支：原实现和真机验收均在此分支；若分支混入未识别变动，后续需要额外拆分提交。
- 用户指定真实网易云原图优先于概念图：参考若过期，需按更新原图重测和返工。
- 用户要求Sol负责比较、Astra负责实现：若模型分工造成遗漏，由最终整轮复核补查；不以模型名称证明质量。
- 原生状态栏桥接属于本轮UI范围：若其他Android版本行为不同，需要跨版本回归。
- 产品代码与哈希固定后并行只读审查/实机复拍：若复拍再改代码，必须重新构建并补拍受影响状态。本轮补拍分享器仅修正证据，无代码变化。
- 按用户“其他全权决定”与已有工作范围保留当前分支，完成本地提交和既有ShareBox交付；不推送或合并。若之后要发布仍需单独处理发布流程。

## Astra最终整轮代码审查

# Final whole-workstream code review

**Decision: Approved for the reviewed code scope. No new Critical or Important findings.**

Reviewed on 2026-11-08. Base `34d630a`; candidate `e2c5d5980b7f56ca2280548ef0f7f734dfbeba3b`; branch `codex/mobile-player`.

## Scope and method

- Read the immutable packaged `review-34d630a..e2c5d59.diff` in bounded sequential chunks, plus the current design specification and implementation plan. Consulted source only for cross-file context and sections insufficiently represented in the diff. The first output truncated part of the Android change; the affected current Java methods were inspected directly. SVG path detail truncated by output limits was not used to make a visual judgment.
- Reviewed the entire changed implementation, rather than relying on the earlier scoped approval: home/search/mine and local-library routing; search root/results and history; nested settings; player versus list menus; queue reorder/reverse and category playback; lyric appearance preferences; HTML/CSS integration; Android system-bar bridge; version/build integration; and `scripts/compare-ui.py`.
- Inspected the existing Android asset generator and compatibility layer to confirm the new stylesheet and nested cover assets follow the existing recursive copy path, and classic JavaScript still passes through the existing `chrome74` compilation target. Checked API/DOM continuity at the touched call sites.
- Read-only product review. No product edits, ADB, screenshots/image inspection, external authentication, user-library writes, or service changes. The only reviewer-created file is this report.

## Findings

### Critical

None found.

### Important

None found.

The reviewed changes preserve the existing single audio element and queue/session mechanisms. Font preferences use three separate keys, finite bounded numeric validation, independent defaults, and guarded storage access; CSS applies them to lyrics without changing the fixed transport layout. New collection playback builds its queue from the selected category and disables the action when that category has no playable audio. Reorder/reverse operations change queue order without selecting another song.

The new root/child routes retain `library` as a supported initial route and `UtaShell.navigate` target. The inspected Back paths distinguish the library's parent, search root/results, player return state, settings detail, and dialogs. Reentered search results insert their own root history entry. Menu layout changes retain shared action nodes and the selected menu-song target; the new information action does not select or mutate a song.

No new arbitrary HTML construction from song metadata, credential logging, or expanded network/API capability was found in this range. The Android appearance bridge accepts only appearance inputs and updates system bars on the UI thread. Existing API/input nodes remain present after settings regrouping.

The comparison generator validates all page dimensions before output creation, refuses resizing, preserves source file bytes when copying, generates the 50% blend and full absolute difference without masks/alignment, escapes displayed metadata, and rewrites image paths in its exported manifest to relative gallery paths. The 4x difference is clearly separate from the unmodified difference. Metrics are not treated as visual acceptance.

### Minor / deferred

- `scripts/compare-ui.py:67` and `:88`: preflight checks image headers/dimensions, while full decoding occurs during generation after output writes begin. A corrupted image with a readable header, or a later I/O failure, can therefore leave partial output. This does not invalidate the supplied successfully generated PNG comparisons or the dimension-mismatch rejection; the comment at line 55 is stronger than the general failure behavior. Optional future robustness work is to fully decode during preflight and publish through a staging directory. Not a release blocker for this reviewed evidence set.

## Verification evidence and limits

The executor supplied passing results of 135 Node checks, 39 browser checks, 32 Python checks, and 13 Java checks, with all 21 generated assets equal to the packaged APK. The executor also supplied final installation on Mi 6 / Android user 10, 47 captured native states, and completed min/max font, track-switch, process-restart, long-ruby fixture/restore, and landscape checks. These are attributed execution results; this audit did not rerun already-green suites or independently repeat native operations.

The added browser regressions were inspected for meaningful assertions: route history and Forward behavior, category-scoped playable queues, disabled storage/invalid values, font extremes/centering/transport positions, long text, real menu actions, narrow settings fields, and empty-library recovery. Tests do not substitute for the delegated visual review.

At review completion, HEAD remained the packaged candidate. Concurrent edits were confined to the executor's delivery/QA documentation and observations artifact; these pending delivery metadata changes were intentionally excluded.

## Declined to judge

- Pixel fidelity, screenshot quality, and whether the user accepts the appearance: explicitly assigned to Sol; this audit did not inspect images.
- Final HTTP gallery availability, download/link completeness, APK handoff metadata, and the executor's in-progress documentation: separate delivery checks, not finalized at this review boundary.
- Real external login/download, native background/lock-screen/headset behavior, and live synchronization: not newly implemented here and not exercised by this read-only audit; supplied evidence explicitly limits these claims.
- Historical branch-origin work, unrelated backend behavior, and wider infrastructure/security posture: outside the bounded `34d630a..e2c5d59` workstream.

The executor should make the final readiness ruling on those separate areas.

## Readiness

No code blocker found for this candidate within the stated scope. Code approval does not assert pixel identity, successful external services, final delivery completion, or user visual acceptance. Complete the separately assigned visual and delivery checks before reporting the overall workstream delivered.


## 范围裁定

最终代码审查未审图片，由Sol47状态核对补齐；HTTP可用性和交付链接由控制端另做实际检查。真实网易云登录/下载和后台媒体行为未在本轮完成，保留为明确限制，不以UI审核代替。历史后端和基础设施不是本轮代码改动，未扩张审查范围；代价是不能据此声称全项目上线验收完成。

比较工具遇到损坏文件或后期I/O失败时可能留下部分输出，作为次要健壮性项保留；本轮235张派生图完整生成、像素验算通过，不受影响。若日后发生该失败，需要重跑生成，不能交付半成品；本轮另将过强注释改为准确的预校验范围。

## 报告窄屏修正与复审

# Gallery final narrow-screen fix

Commit: `3c567c3` — 修复对照图库长说明在窄屏溢出

Only tracked file changed: `scripts/compare-ui.py` (two lines). Root documentation changes remain untouched and unstaged. No public ShareBox or dist report was modified.

## Cause and fix

Chrome/Playwright at 390 × 844 rendered the existing `dist/qa-mi6-0.5.0/index.html` with document scrollWidth 577. The only overflowing paragraph/list element was the top `p.meta` containing the unbroken APK SHA256 token: clientWidth 366, scrollWidth 565, computed overflow-wrap normal. Evidence: `gallery-before-wrap.json`.

Expanded the existing `code{overflow-wrap:anywhere}` selector to `p,li,code`, covering notes, ordinary paragraphs, and review observations. Corrected the validation comment to describe metadata, image-header, and region-bound checks before output creation; no atomic-output behavior was added.

## Focused verification

- Python `compile()` passed for the modified generator.
- `git diff --check` passed.
- A temporary copy of the existing final gallery used the modified generator's exact STYLE and a base URL pointing to the original dist images. Chrome successfully decoded the first four comparison images.
- At 390 × 844, document scrollWidth is now exactly 390, with zero overflowing paragraph/list elements.
- The same page remained at scrollWidth 390 with zero offenders after adding unbroken 800–1100-character strings independently to metadata, an observation, and an ordinary paragraph.
- Evidence: `gallery-after-wrap.html`, `gallery-after-wrap.json` in this directory.
- No product/Android/ADB changes or broad suite rerun. Original 50% blend, raw diff, and no-resizing behavior are untouched.

Root should regenerate the final report and ZIP, copy to the existing HTTP directory, and rerun the final HTTP verification.


# Final scoped code re-review

**Decision: Approved. No Critical or Important findings in this fix.**

Reviewed on 2026-11-08. Scope: exact two-line change in `scripts/compare-ui.py`, base `e2c5d59`, candidate `3c567c3`. This does not reopen the previously approved broad review.

## Finding and resolution

The reported 390px gallery overflow came from an unbroken APK SHA256 token in a paragraph. At `scripts/compare-ui.py:43`, extending the existing `overflow-wrap:anywhere` rule from `code` to `p,li,code` covers that metadata paragraph and the same failure mode in review observations and ordinary notes. This allows long tokens to wrap without truncating or changing their contents. The change is confined to gallery text; image dimensions, overlay positioning, and generation logic are unchanged.

The line 55 comment now accurately describes preflight validation of metadata, image headers, and region bounds. It no longer promises atomic output behavior that the generator does not provide.

## Evidence and regression assessment

Inspected `git diff e2c5d59..3c567c3 -- scripts/compare-ui.py` and `/tmp/utapractice-pixel-fidelity/gallery-final-fix.md`. The implementer's focused evidence reports document scrollWidth changing from 577 to 390 at a 390px viewport, remaining 390 with long metadata/observation/paragraph stress strings, and zero overflowing paragraph/list elements. Python compilation and `git diff --check` passed; the first four gallery images decoded successfully. These results are attributed to the implementer and were not rerun in this review.

No regression is apparent in the two changed lines. No imaging logic, product code, Android behavior, or source evidence was changed.

## Deferred and declined to judge

- Late image-decoding or I/O failure can still leave partial output. The prior minor robustness observation remains deferred; this patch corrects the comment only.
- Final regenerated gallery/ZIP and HTTP delivery checks belong to the executor and were not judged here.
- Product tests, ADB, images/pixel fidelity, and the earlier broad scope were intentionally not revisited.

The narrow overflow fix is ready for the executor's final gallery regeneration and HTTP verification.


最终执行确认：重新生成47页报告与ZIP，241个声明链接全部HTTP200；1280×900及390×844实际Chrome打开、代表性五组图片各自解码、47节/235观察、透明度73%、无横向溢出或页面JS错误。原图/实机字节和47组叠图/绝对差分再次验算通过。既有ShareBox根/favicon.ico自动请求404属于宿主站图标缺失，已精确记录，未修改全局服务。

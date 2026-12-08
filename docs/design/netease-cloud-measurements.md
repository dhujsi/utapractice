# 我的字级与歌单详情实测

2026-11-08/09，Sol只读测量。原图来自米6游客模式，用户明确排除悬浮登录胶囊。

# My page: native screenshot typography measurements

Read-only comparison by the delegated Sol reviewer. No ADB calls or product edits.

Sources:
- Original: `/home/er/gits/utapractice/docs/design/references/netease-9.6.20/pixel/mine.png`
- Actual: `/tmp/utapractice-pixel-fidelity/actual/mine.png`
- Both PNGs are **1080 × 1920 physical pixels**. Root reports the same Android font scale 1.05 and DPR 3.
- Native, unresized comparison crops: `/tmp/utapractice-cloud-library/mine-typography-native-crops.png`.
- Reproducible measurement: `python3 /tmp/utapractice-cloud-library/measure_mine_typography.py`.

## Measurement method

All measurements below use identical words, isolated from icons, badges and underlines. Coordinates are physical pixels, with boxes `[left, top, right-exclusive, bottom-exclusive]`. The primary ink box includes pixels with at least 50% foreground coverage, inferred from the green channel between the measured flat foreground/background colors. This controls for antialiasing and different text colors. The 10% coverage box is included as a sensitivity check; the size mismatch survives this check. No 300 px thumbnail was used to judge font size.

| Same word / CSS selector | Current CSS size / weight | Original 50% ink box; W×H | Actual 50% ink box; W×H | Original → actual 10% W×H |
|---|---|---|---|---|
| 音乐 / `.mine-tabs button.active` | 16 px / 700 | `[184,1068,282,1115]`; **98×47** | `[181,1068,277,1114]`; **96×46** | 99×48 → 98×47 |
| 近期 / `.mine-tools > button.active` | 14 px / 700 | `[98,1211,171,1246]`; **73×35** | `[50,1210,133,1250]`; **83×40** | 74×36 → 83×41 |
| 创建 / `.mine-tools > button` | 14 px / 400 | `[254,1212,328,1246]`; **74×34** | `[174,1211,256,1249]`; **82×38** | 74×35 → 83×39 |
| 本地 / `.mine-shortcuts button` | 12 px / 400 | `[360,760,428,792]`; **68×32** | `[358,758,429,791]`; **71×33** | 69×32 → 72×33 |

The current tools row is materially oversized: 近期 is about 14% wider and 14% taller at the 50% threshold; 创建 is about 11% wider and 12% taller. 本地 is slightly oversized, about 4% wider and 3% taller. 音乐 is already the right scale and is **heavier**, so a blanket My-page font shrink is not supported.

Foreground alpha sums (equivalent fully covered physical pixels): 音乐 original 1783.91, actual 1957.57 (**+9.7% despite a slightly smaller ink box**). This supports reducing tab weight separately from size. 近期 original 1170.28, actual 1710.18; 创建 original 804.63, actual 1088.38; 本地 original 656.94, actual 689.63. These are raster comparisons, not proof of the installed effective font face or exact native font weight.

## Targeted correction candidates

1. Set `.mine-tools > button` from **14 px to 12.5 px** first. Width/height ratios independently put 创建 at 12.5–12.6 px and 近期 at about 12.3–12.5 px. Preserve the row height; changing text size should not move the entire row.
2. Set `.mine-shortcuts button` from **12 px to 11.5 px** first. Height and width ratios suggest 11.5–11.6 px. Original 本地 ink begins y760, actual y758; recapture after the size change before adding a baseline offset.
3. Keep `.mine-tabs button` **16 px**. Trial active weight **600**, then capture the actual Android result and compare 音乐 again. The original screenshot does not support increasing or substantially shrinking this label. A weight change may have no effect if the effective Android face lacks that weight; verify the rendered result rather than assuming CSS means a distinct font.
4. Recheck 近期 weight after its 12.5 px change. Its area still suggests excess weight beyond the size difference; trial active **600** if it remains visibly heavier. Do not assume the tab and tools row share exactly the same native weight.
5. Typography color is already close on the light panel: 音乐 flat ink `(15,15,36)` in both; 近期 original `(38,38,57)` vs actual `(39,39,58)`; 创建 `(130,131,143)` vs `(129,131,143)`. Shortcut 本地 original ink is `(203,190,190)` vs actual `(211,189,189)`; if matching that label, original is approximately `#cbbebe`, current CSS `#d3bdbd` is redder.

Layout findings must be handled independently: original 近期 starts x98, current x50. The original has a lock icon before that word. Original 创建 starts x254, current x174. Font reduction alone cannot reproduce these horizontal anchors. Current 音乐 is centered about four physical pixels left of reference (ink centers 229 vs233). Keep these small offsets separate from font scale.

Do **not** compare width of original profile text “立即登录” to current “本地音乐人”: the text and glyph count differ. This review does not derive identity font size from that invalid comparison. Current `.mine-identity` is 20 px / 700 (`shell.css:67`), but a same-text capture is needed before an exact identity size/weight claim.

## Explicit floating prompt removal

User feedback explicitly asks to remove the login/import floating prompt. The reference contains the original login prompt, but fidelity to that reference does not override the newer removal instruction.

Current equivalent is `.root-prompt`, text **“把喜欢的音乐留在身边”** with the **“导入音乐”** button. It appears **three times** in `templates/index.html`: home (line 31), My (line 34), and search (line 50). The global fixed placement is `shell.css:55–56`; a search-results hiding rule is at line 100 and a narrow-width override at line 285. Remove those three floating prompt elements and their now-unused styling references. Keep the ordinary toolbar/import controls, because the removal request targets the floating prompt. On the supplied actual screenshot, it occupies approximately x48–1032/y1455–1587 and obscures the next collection row.

The user's local-music navigation request is separate: `#mineLocal` currently has `data-page="library"` and `#mineCollection` is the My collection entry. Root is capturing the playlist-detail reference and owns that flow correction; this measurement task does not introduce a replacement design.


# Playlist: original Mi 6 measurements

Read-only measurement of the **official NetEase Cloud Music 9.6.20 public playlist, Mi 6 `d4bad679`, Android user 10, guest mode**. These are not logged-in K30 references; K30 was in use by BlackFlow. No ADB or product edits were made for this review. The completed My typography report was not repeated.

Sources, all inspected at original size:
- `/home/er/gits/utapractice/docs/design/references/netease-9.6.20/cloud/playlist-detail-reference.png`
- `/home/er/gits/utapractice/docs/design/references/netease-9.6.20/cloud/playlist-scrolled-reference.png`
- `/home/er/gits/utapractice/docs/design/references/netease-9.6.20/cloud/search-playlists-reference.png`
- Native hero/list crops in this directory were also inspected.

All originals are **1080×1920 physical pixels, DPR 3**, with reported Android system font scale 1.05. Coordinates below are screen coordinates, boxes have exclusive right/bottom. Divide physical pixels by 3 for screen-equivalent CSS pixels. If the web content origin starts beneath the 72 px Android status bar, subtract **24 CSS px** from screen-equivalent y coordinates; do not add a fake system status bar. Font sizes below are starting estimates, not proof of the native text-size API or installed face. Verify glyph ink in the rendered Android capture.

## Five module checks

### 1. Header and collapsed header

The expanded header has no centered title. Its icon centers are approximately **(81,138), (859,139), (1003.5,138)** physical, or **(27,46), (286.3,46.3), (334.5,46)** CSS. The back icon is a narrow open chevron, not a horizontal shaft arrow. The last icon is three vertical dots.

| Visible ink | Physical box; size | CSS ink size |
|---|---|---|
| Back chevron | `[66,112,95,164]`; 29×52 | 9.7×17.3 |
| Search ring + handle | `[831,111,887,167]`; 56×56 | 18.7×18.7 |
| Vertical dots | `[999,111,1008,165]`; 9×54 | 3×18 |

Use roughly **40–44 CSS px hit boxes**; SVG paths should reproduce the ink extents independently. Header icon strokes are approximately 6 physical px / 2 CSS px with round ends. Expanded foreground is `#f4f6f4`. Scrolled foreground is `#0f0f24` on `#f7f9fc`. The scrolled centered, single-line title has ink `[324,118,732,163]` for “Yorushika | ヨルシ...” and should ellipsize before the search control. Start at **16 CSS px / 700**. Header controls keep their positions on collapse.

### 2. Hero art, title and metadata

The green hero ends at **y804 / 268 CSS px** at the center of the screenshot. Its lower panel has top corners around **24 physical / 8 CSS px**. Background is approximately a vertical green gradient, **`#586a58` at the top → `#637763` near y804**; implement the background in CSS rather than embedding a screenshot.

Cover: **x60 y246, 294×294 physical** → **left20 top82, 98×98 CSS px**, corner radius about **14 physical / 4.7 CSS px**. A shallow, lighter backing tab appears behind its top edge at x69/y237, approximately 276×18 physical. Title block starts **x390 / 130 CSS px**, giving a **36 physical / 12 CSS px gap** after the cover. Available right edge is about x1020 / 340 CSS px.

| Text | Physical glyph ink | Initial CSS target |
|---|---|---|
| Hero title line 1 | `[391,236,1009,284]`; 618×48 | 18 px / 700 |
| Hero title line 2 “全收录” | `[392,303,540,351]`; 148×48 | same, line advance ≈67 physical / 22.3 CSS px |
| Creator text | `[454,393,780,428]`; 326×35 | 12 px / 600; `#c6cec6` |
| Category text | `[841,393,1019,428]`; 178×35 | 12 px / 600; same color |
| Description line 1 | `[392,468,956,502]`; 564×34 | 12 px / 400; approx `#9aa59a` |
| Description line 2 | `[392,519,997,555]`; 605×36 | same; line advance ≈51 physical / 17 CSS px |

Creator avatar is approximately **x393 y389, 42×42 physical / 14×14 CSS px**. Text begins x453 / 151 CSS px. Vertical category divider is around x813/y393–425. The description wraps to two lines and then truncates. For local music, use actual local title/count/description rather than copying public playlist names, creator claims, categories, or VIP claims.

### 3. Three hero action pills

Pills are **x60,390,720; y612; 294×120 physical**, respectively → **left20,130,240; top204; 98×40 CSS px**. Gap is **36 physical / 12 CSS px**, radius **60 physical / 20 CSS px**. Their fill is a slightly lighter translucent green (approximately `#718471` here). Keep the group horizontally balanced.

| Visible element | Physical ink box |
|---|---|
| Share arrow | `[158,650,218,694]`; 60×44 |
| Comment bubble | `[494,646,546,698]`; 52×52 |
| Save/add box | `[800,646,850,698]`; 50×52 |
| Counts “8”, “7”, “372” | `[237,654,257,687]`, `[568,654,587,686]`, `[873,654,941,686]` |

Start count type at **14 CSS px / 700**, `#f4f6f4`; icon ink approximately **18 CSS px** (share 20 px wide). Only give these positions truthful existing local actions. Public social counts are measurements, not application data.

### 4. Play-all toolbar and scrolled state

The original promotional row occupies **y804–942 / 268–314 CSS px** and is 138 physical / 46 CSS px tall. **Omit this fake-ad row in the app.** Consequently the unscrolled toolbar and tracks should move upward by **46 CSS px** relative to the original absolute y coordinates below; preserve their internal geometry. Do not reserve an unexplained 46 px blank gap.

Toolbar background is `#f7f9fc`. Its main anchors in the original:
- Red play circle **x57 y1000, 114×114 physical** → **left19 top333.3, 38×38 CSS px**; fill approximately `#ff373a`. White triangle ink is about x101–135/y1037–1077 (11.3×13.3 CSS px).
- “播放全部” ink **`[213,1001,413,1048]`**, width200/height47 physical. Text container left **x210 / 70 CSS px**. Start **16 CSS px / 700**, `#0f0f24`.
- Count text begins x210, with “144首” ink around **x213/y1077–1110**. Start **12 CSS px / 400**, `#9a9ba5`. Public VIP copy is not applicable to local songs.
- Right icons: heart/sparkle **`[719,1032,768,1081]`** (16.3 CSS square); download **`[844,1030,896,1081]`** (17.3×17 CSS); list/check **`[973,1037,1019,1079]`** (15.3×14 CSS). Their approximate centers are **(744,1056), (870,1056), (996,1058)** physical → **x248,290,332 CSS px**. Use about 2 CSS px rounded strokes, foreground `#262639`.

In the scrolled reference the same play circle begins **y244** and title ink begins **y245**; all toolbar contents have shifted by **756 physical / 252 CSS px**. The first partly hidden song art resumes at **y396**, and the next complete row cover starts **y504**. Pin the toolbar below the persistent header and let the song list slide beneath it; do not leave the expanded hero visible on collapse. Reference observations alone do not establish an exact scroll threshold.

### 5. Track rows and persistent player

Unscrolled cover anchors: **(48,1179), (48,1365), (48,1551)** physical, **132×132** each → **left16, top393/455/517, size44 CSS px**. Full row step is **186 physical / 62 CSS px**. After omitting the promo row, first cover screen-equivalent top becomes **347 CSS px**. Art radius is approximately **9 physical / 3 CSS px**.

Text container starts **x210 / 70 CSS px**, a **30 physical / 10 CSS px gap** after the art. First title ink starts x213/y1197. Second title “雪国” ink is **`[214,1384,301,1425]`**, height41 physical. Set titles initially to **16 CSS px / 400**, `#0f0f24`, single line with ellipsis. Japanese glyph ink varies by glyph; do not shrink a row merely because “パドドゥ” has less black height than “雪国”.

Metadata is **12 CSS px / 400**, `#838490`. Second row metadata ink **`[398,1451,642,1485]`** (“ヨルシカ - 幻燈”), height34 physical. In rows without badges, metadata should begin at x210. Native VIP/quality badges occupy the beginning of that line, but must not be falsely attached to local files. Original badge outline height is about **36 physical / 12 CSS px**, text about **9 CSS px**. Title-to-metadata ink-top difference is about **67 physical / 22.3 CSS px**.

Right overflow dots center around **x1011 / 337 CSS px**. On row 1, ink dots occupy about y1242–1266; three circles roughly 7 physical / 2.3 CSS px each with 16 physical / 5.3 CSS px center spacing. Align their group to cover center, separate from title text sizing.

The native bottom mini player is **x48 y1710, 984×132 physical** → **left16 top570, 328×44 CSS px**, white with pill radius22 CSS px; disc 44 CSS px square at its left edge. It contains actual current-track text and play/queue controls. The native login capsule at y1554–1686 is **explicitly omitted per user instruction**; never reproduce it or replace it with an import prompt.

## Optional search-playlists cross-check

This was inspected only as corroborating public playlist content; current scope does not add hot search, suggestions, or new search features. First public result art: **x48 y340, 144×144 physical / 48×48 CSS px**, radius about4 CSS px. Results step186 physical / 62 CSS px; title container left222 physical / 74 CSS px. First result title ink is approximately **`[223,364,832,404]`**. Start search-result titles **14 CSS px**, normal weight with matched-word highlight `#ff3a3a` / 600. Metadata ink on result2 **`[225,617,724,654]`**, starting **12 CSS px / 400**, `#6b6c7a`.

Implementation priority remains **My typography corrections and making My → local music open a playlist view**. No screenshot backgrounds, fake ads, social counts, VIP claims, floating login/import capsule, or new discovery features are called for by these measurements.

#!/usr/bin/env python3
"""Make an honest, portable pixel comparison gallery without resizing sources.

Manifest paths are relative to the manifest file. Each page has id, name,
reference, actual, template, content_notes, and observations. Optional regions
are named [left, top, right, bottom] physical-pixel rectangles, never masks.
Metrics describe differences; they do not decide whether a UI is acceptable.
"""
import argparse
import html
import json
import re
import shutil
from pathlib import Path

from PIL import Image, ImageChops, ImageEnhance, ImageStat


def esc(value):
    return html.escape(str(value), quote=True)


def metrics(reference, actual):
    diff = ImageChops.difference(reference, actual)
    return {"mean_absolute_rgb": round(sum(ImageStat.Stat(diff).mean) / 3, 3)}


def resolve(root, value):
    return (root / value).resolve()


STYLE = """
:root{font-family:system-ui,sans-serif;color:#242435;background:#f4f7fa}
body{max-width:1480px;margin:0 auto;padding:24px}h1{font-size:24px}h2{font-size:20px}
a{color:#b32337}nav{display:flex;flex-wrap:wrap;gap:8px;margin:24px 0}
nav a{padding:8px 12px;background:white;border-radius:6px;text-decoration:none}
section{background:white;border-radius:10px;padding:18px;margin:24px 0;scroll-margin-top:16px}
.meta{color:#686875;font-size:14px;line-height:1.65}.warning{color:#b32337}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
figure{margin:0;min-width:0}figcaption{font-size:13px;padding:8px 0}
img{display:block;width:100%;height:auto;background:#eee}.blend{position:relative}
.blend img+img{position:absolute;top:0;left:0;opacity:.5}.opacity{width:100%}
details{margin:16px 0}li{line-height:1.6}p,li,code{overflow-wrap:anywhere}
@media(max-width:760px){body{padding:12px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}section{padding:12px}}
"""


def generate(manifest_path, output, require_reviewed=False):
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    pages = manifest["pages"]
    if not pages:
        raise ValueError("Empty page inventory")
    validated = []
    ids = set()
    # Validate page metadata, image headers, and region bounds before creating output.
    for page in pages:
        key = page["id"]
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", key) or key in ids:
            raise ValueError(f"Invalid or duplicate page id: {key}")
        ids.add(key)
        for field in ("name", "template", "content_notes"):
            if not page.get(field):
                raise ValueError(f"{key}: missing {field}")
        if require_reviewed and len(page.get("observations", [])) < 5:
            raise ValueError(f"{key}: needs five actual review observations")
        paths = [resolve(manifest_path.parent, page[field]) for field in ("reference", "actual")]
        with Image.open(paths[0]) as ref, Image.open(paths[1]) as actual:
            if ref.size != actual.size:
                raise ValueError(f"{key}: dimensions differ {ref.size} vs {actual.size}; resizing refused")
            width, height = ref.size
        for region in page.get("regions", []):
            left, top, right, bottom = region["box"]
            if not (0 <= left < right <= width and 0 <= top < bottom <= height):
                raise ValueError(f"{key}: region outside image: {region}")
        validated.append((page, paths, (width, height)))
    output.mkdir(parents=True, exist_ok=True)
    (output / "images").mkdir(exist_ok=True)
    sections, results = [], []
    for page, paths, dimensions in validated:
        key = page["id"]
        prefix = f"images/{key}"
        # Byte-identical copies preserve the full original evidence.
        for suffix, source in zip(("reference", "actual"), paths):
            destination = output / f"{prefix}-{suffix}.png"
            if source != destination.resolve():
                shutil.copyfile(source, destination)
        with Image.open(paths[0]) as source_ref, Image.open(paths[1]) as source_actual:
            reference, actual = source_ref.convert("RGB"), source_actual.convert("RGB")
            Image.blend(reference, actual, .5).save(output / f"{prefix}-overlay.png")
            difference = ImageChops.difference(reference, actual)
            difference.save(output / f"{prefix}-diff.png")
            ImageEnhance.Brightness(difference).enhance(4).save(output / f"{prefix}-diff-4x.png")
            region_metrics = []
            for region in page.get("regions", []):
                region_metrics.append({"name": region["name"], "box": region["box"],
                                       **metrics(reference.crop(region["box"]), actual.crop(region["box"]))})
            results.append({"id": key, "size": dimensions, **metrics(reference, actual),
                            "regions": region_metrics, "review_observations": page.get("observations", [])})
        images = []
        for suffix, label in (("reference", "网易云原图／所用模板"), ("actual", "米6实测"),
                              ("overlay", "50%叠图（未对齐、未缩放）"), ("diff", "完整绝对差分（未遮罩）")):
            src = f"{prefix}-{suffix}.png"
            images.append(f'<figure><figcaption>{label}</figcaption><a href="{src}"><img loading="lazy" src="{src}" alt="{esc(page["name"])} — {label}" width="{dimensions[0]}" height="{dimensions[1]}"></a></figure>')
        observations = "".join(f"<li>{esc(note)}</li>" for note in page.get("observations", [])) or '<li class="warning">待 Sol 逐项审核，尚未宣称视觉通过。</li>'
        sections.append(f'''<section id="{key}"><h2>{esc(page["name"])}</h2>
<p class="meta">{dimensions[0]} × {dimensions[1]} · 模板：{esc(page["template"])}</p>
<p class="meta">内容／状态差异：{esc(page["content_notes"])}</p>
<div class="grid">{"".join(images)}</div>
<details><summary>交互叠图：拖动透明度，检查边界重影</summary>
<label>新版透明度 <output>50%</output><input class="opacity" type="range" min="0" max="100" value="50" aria-label="{esc(page["name"])}新版透明度"></label>
<div class="blend" style="max-width:540px"><img loading="lazy" src="{prefix}-reference.png" alt="原图"><img loading="lazy" src="{prefix}-actual.png" alt="新版叠层"></div></details>
<p><a href="{prefix}-diff-4x.png">查看4倍亮度差分</a> · <a href="#{key}">本页链接</a></p><ul>{observations}</ul></section>''')
    nav = "".join(f'<a href="#{esc(p["id"])}">{esc(p["name"])}</a>' for p in pages)
    reviewed = sum(len(p.get("observations", [])) >= 5 for p in pages)
    title = manifest.get("title", "UtaPractice 米6逐页叠图")
    downloads = " · ".join(f'<a href="{esc(item["href"])}">{esc(item["label"])}</a>'
                           for item in manifest.get("downloads", []))
    document = f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(title)}</title><style>{STYLE}</style>
<h1>{esc(title)}</h1><p>共 {len(pages)} 个页面／状态，已记录五项观察 {reviewed} 项。原图与实测图尺寸相同，未拉伸、平移或遮罩；点击图片打开完整分辨率。</p>
<p class="meta">{esc(manifest.get("notes", ""))}</p><p class="meta">差分包含不同歌曲、图片、系统时间和业务内容；全屏误差不能作为视觉质量的分数。模板不同的业务页只比较明确列出的组件。</p>
<p>{downloads}</p><nav>{nav}</nav>{"".join(sections)}
<script>document.querySelectorAll('.opacity').forEach(function(input){{input.addEventListener('input',function(){{var d=input.closest('details');d.querySelector('.blend img+img').style.opacity=input.value/100;d.querySelector('output').textContent=input.value+'%';}});}});</script></html>'''
    (output / "index.html").write_text(document, encoding="utf-8")
    (output / "metrics.json").write_text(json.dumps(results, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    portable = {**manifest, "pages": [{**page,
                "reference": f'images/{page["id"]}-reference.png',
                "actual": f'images/{page["id"]}-actual.png'} for page in pages]}
    (output / "manifest.json").write_text(json.dumps(portable, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    return len(pages), reviewed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--require-reviewed", action="store_true")
    args = parser.parse_args()
    try:
        count, reviewed = generate(args.manifest.resolve(), args.output.resolve(), args.require_reviewed)
    except (ValueError, KeyError, OSError) as error:
        parser.exit(1, f"Comparison failed: {error}\n")
    print(f"Generated {count} equal-size comparisons; {reviewed} have five review observations: {args.output / 'index.html'}")


if __name__ == "__main__":
    main()

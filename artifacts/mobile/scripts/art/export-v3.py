"""Export the V3 artwork into assets/illustrations/v3 (D-036, D-040).

Source: Figma file XWm4FNdJxwVt4VG5vo8oeV. The raw image fills come from the Figma MCP `download_assets` tool;
the three celebration drawings are exported as SVG, their backdrop rects removed, and rendered on transparency.

Usage:  python scripts/art/export-v3.py <src-dir>
Writes: assets/illustrations/v3/<id>.webp and the matching entries of assets/illustrations/manifest.json
"""
import json
import os
import sys

from PIL import Image

# (source file, id, figma node, figma name, max px)
ASSETS = [
    ("waving", "dove-v3-wave", "213:16", "Mascot / waving welcome", 1024),
    ("dawn", "forest-dawn", "314:6", "Dawn / wake", 1024),
    ("day", "forest-day", "314:8", "Daylight / memorize", 1024),
    ("golden", "forest-golden", "314:10", "Golden hour / confess", 1024),
    ("twilight", "forest-twilight", "314:12", "Twilight / rest", 1024),
    ("tree", "scripture-tree", "321:2", "The living tree", 1280),
    ("branch", "scripture-branch", "321:4", "Branch by branch", 1280),
    ("book-hero", "open-bible", "321:3", "Mastery / scripture in the heart", 1280),
    ("grove", "golden-grove", "328:7", "Golden grove / confession hero", 1280),
    ("flame", "streak-flame", "272:24", "User supplied orange streak flame", 512),
    ("mastery-book-t", "mastery-book", "349:1007", "Verse mastery medallion", 768),
    ("golden-tree-t", "golden-olive-tree", "349:1233", "Pathway crown / golden tree", 768),
    ("twin-stars-t", "twin-stars", "349:1766", "Two interlocking Scripture stars", 768),
]

src = sys.argv[1]
root = os.path.join(os.path.dirname(__file__), "..", "..")
out = os.path.join(root, "assets", "illustrations", "v3")
os.makedirs(out, exist_ok=True)
path = os.path.join(root, "assets", "illustrations", "manifest.json")
with open(path, encoding="utf-8") as f:
    manifest = json.load(f)
ids = {a[1] for a in ASSETS}
manifest["assets"] = [a for a in manifest["assets"] if a["id"] not in ids]
for file, id_, node, name, max_px in ASSETS:
    im = Image.open(os.path.join(src, f"{file}.png"))
    transparent = im.mode == "RGBA" and im.getextrema()[3][0] < 255
    if transparent:
        im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
    else:
        im = im.convert("RGB")
    im.thumbnail((max_px, max_px), Image.LANCZOS)
    rel = f"assets/illustrations/v3/{id_}.webp"
    im.save(os.path.join(root, rel), quality=86, method=6)
    size = os.path.getsize(os.path.join(root, rel))
    manifest["assets"].append({"id": id_, "file": rel, "figmaName": name, "figmaTileId": node, "figmaNodeId": node,
                               "width": im.width, "height": im.height, "transparent": transparent, "bytes": size})
    print(f'  "{id_}": {{ width: {im.width}, height: {im.height} }}, // {size // 1024} KB')
with open(path, "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)
    f.write("\n")

"""Export the founder's Figma asset library into assets/illustrations (G3.5 redesign).

Source: Figma file XWm4FNdJxwVt4VG5vo8oeV, page 0:1, frame 1:2 ("48 supplied assets").
The original PNG fills are fetched per group frame with the Figma MCP `download_assets`
tool (raw images), saved as <src>/<group>/<NN>.png, then matched to their Figma tiles
by eye against each group's export (the raw-image order is not the tree order).
The table below is that mapping.

Usage:  python scripts/art/export-figma-library.py <src-dir>
Writes: assets/illustrations/<folder>/<id>.webp and assets/illustrations/manifest.json

Each image: transparent margins trimmed (alpha > 8), scaled so its longest side is at
most `max_px` (never upscaled), saved as WebP (quality 90, alpha kept). Opaque
images (scenes) are not trimmed.
"""
import json
import os
import sys

from PIL import Image

# (group, raw file, folder, id, figma tile id, figma image node id, figma name, max px)
ASSETS = [
    # 01 Dove master & poses (frame 1:7)
    ("01", "06", "companion", "dove-mascot", "1:11", "1:12", "Bible Wake dove mascot", 1024),
    ("01", "03", "companion", "dove-front-wings-closed", "1:14", "1:15", "dove front wings closed", 1024),
    ("01", "01", "companion", "dove-front-wings-slightly-open", "1:17", "1:18", "dove front wings slightly open", 1024),
    ("01", "05", "companion", "dove-front-wings-open", "1:20", "1:21", "dove front wings open", 1024),
    ("01", "02", "companion", "dove-front-wings-open-happy", "1:23", "1:24", "dove front facing wings open happy", 1024),
    ("01", "15", "companion", "dove-front-curious", "1:27", "1:28", "dove front facing wings closed curios", 1024),
    ("01", "11", "companion", "dove-front-grumpy", "1:30", "1:31", "dove front facing wings closed grumpu", 1024),
    ("01", "12", "companion", "dove-front-sleepy", "1:33", "1:34", "dove front facing wings closed sleepy", 1024),
    ("01", "14", "companion", "dove-waving", "1:36", "1:37", "dovewaving", 1024),
    ("01", "04", "companion", "dove-left-facing", "1:39", "1:40", "dove left facing", 1024),
    ("01", "09", "companion", "dove-left-wings-open", "1:43", "1:44", "dove left facing wings open", 1024),
    ("01", "08", "companion", "dove-left-wings-open-happy", "1:46", "1:47", "dove left facing wings open happy", 1024),
    ("01", "10", "companion", "dove-right-facing", "1:49", "1:50", "dove right facing wings closed", 1024),
    ("01", "16", "companion", "dove-right-wings-open", "1:52", "1:53", "dove right facing wings open", 1024),
    ("01", "07", "companion", "dove-front-olive-branch", "1:55", "1:56", "dove front wings closed love branch", 1024),
    ("01", "13", "companion", "dove-flying-olive-branch", "1:59", "1:60", "dove flyting olive branch", 1024),
    # 02 Fledgling (frame 1:62)
    ("02", "02", "companion", "fledgling-front-wings-closed", "1:66", "1:67", "fleding front wings closed", 1024),
    ("02", "03", "companion", "fledgling-waving", "1:69", "1:70", "fleding waving", 1024),
    ("02", "01", "companion", "fledgling-front-olive-branch", "1:72", "1:73", "fedling front wings closed love branch", 1024),
    # 03 Storyline regions & home (frame 1:75)
    ("03", "04", "scenes", "ark-no-nest", "1:79", "1:80", "ark no nest", 1536),
    ("03", "01", "scenes", "ark-with-nest", "1:82", "1:83", "ark with nest", 1536),
    ("03", "06", "scenes", "nest", "1:85", "1:86", "nest", 768),
    ("03", "03", "scenes", "noah-release-dove", "1:88", "1:89", "noah release dove", 1536),
    ("03", "07", "scenes", "noah-release-dove-wide", "1:91", "1:92", "noah release dove different angle", 1536),
    ("03", "05", "scenes", "shore", "1:95", "1:96", "shore", 1536),
    ("03", "09", "scenes", "mountains", "1:98", "1:99", "mountains", 1536),
    ("03", "08", "scenes", "olive-tree-no-nest", "1:101", "1:102", "olive tree no nest", 1536),
    ("03", "02", "scenes", "dove-in-nest", "1:104", "1:105", "dove in nest", 1536),
    # 04 Environment layers (frame 1:107)
    ("04", "01", "environments", "water", "1:111", "1:112", "water", 1536),
    ("04", "02", "environments", "cloud-bigger", "1:114", "1:115", "cloud bigger", 768),
    ("04", "04", "environments", "cloud-strip", "1:117", "1:118", "cloud strip", 1024),
    ("04", "03", "environments", "morning-sun", "1:120", "1:121", "morning sun", 512),
    ("04", "05", "environments", "bright-sun", "1:123", "1:124", "bright sun", 512),
    ("04", "06", "environments", "evening-sun", "1:127", "1:128", "evening sun", 512),
    ("04", "07", "environments", "moon", "1:130", "1:131", "moon", 512),
    ("04", "08", "environments", "star", "1:133", "1:134", "star", 512),
    # 05 Collectibles & rewards (frame 1:136)
    ("05", "01", "collectibles", "white-feather", "1:140", "1:141", "White Feather", 512),
    ("05", "02", "collectibles", "leaf", "1:143", "1:144", "Leaf", 512),
    ("05", "03", "collectibles", "rock", "1:146", "1:147", "Rock", 512),
    ("05", "05", "collectibles", "pink-shell", "1:149", "1:150", "Pink Shell", 512),
    ("05", "04", "collectibles", "yellow-flower", "1:152", "1:153", "Yellow Flower", 512),
    ("05", "06", "collectibles", "blue-butterfly", "1:156", "1:157", "Blue Butterfly", 512),
    ("05", "07", "collectibles", "golden-drop", "1:159", "1:160", "Golden Drop", 512),
    # 06 Dove accessories (frame 1:162)
    ("06", "02", "cosmetics", "scarf", "1:166", "1:167", "scarf", 768),
    ("06", "01", "cosmetics", "bandana", "1:169", "1:170", "bandana", 768),
    ("06", "03", "cosmetics", "bow-tie", "1:172", "1:173", "bow tie", 768),
    ("06", "04", "cosmetics", "flower-crown", "1:175", "1:176", "flower crown", 768),
    ("06", "05", "cosmetics", "explorer-hat", "1:178", "1:179", "explorer hat", 768),
]


def main(src: str) -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    out_root = os.path.normpath(os.path.join(here, "..", "..", "assets", "illustrations"))
    manifest = []
    for group, raw, folder, asset_id, tile, node, name, max_px in ASSETS:
        im = Image.open(os.path.join(src, group, f"{raw}.png"))
        has_alpha = im.mode == "RGBA" and im.getextrema()[3][0] < 255
        if has_alpha:
            bbox = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
            if bbox:
                im = im.crop(bbox)
        else:
            im = im.convert("RGB")
        im.thumbnail((max_px, max_px), Image.LANCZOS)
        rel = f"{folder}/{asset_id}.webp"
        path = os.path.join(out_root, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        im.save(path, "WEBP", quality=90, method=6)
        manifest.append(
            {
                "id": asset_id,
                "file": f"assets/illustrations/{rel}",
                "figmaName": name,
                "figmaTileId": tile,
                "figmaNodeId": node,
                "width": im.width,
                "height": im.height,
                "transparent": has_alpha,
                "bytes": os.path.getsize(path),
            }
        )
    with open(os.path.join(out_root, "manifest.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(
            {
                "source": "Figma XWm4FNdJxwVt4VG5vo8oeV, page 0:1, frame 1:2 (the founder's asset library)",
                "generatedBy": "scripts/art/export-figma-library.py",
                "assets": manifest,
            },
            f,
            indent=2,
        )
        f.write("\n")
    print(len(manifest), "assets,", sum(a["bytes"] for a in manifest) // 1024, "KiB")


if __name__ == "__main__":
    main(sys.argv[1])

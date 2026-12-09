"""Builds the Ark deck scene layers (asset registry `scene.ark`) from the
founder's private art: 03-story/ark-no-nest.png and nest.png.

Portrait canvas 1440x3120 (DESIGN_DIRECTION §8.7). The source is scaled by S
and anchored to the bottom, so the deck fills the lower part and the horizon
sits on the same line in every layer.
The art folder is private (docs/private/art/figma, never committed); only the
output layers ship. Needs Python 3 with Pillow and NumPy.
Usage (from artifacts/mobile):
  python scripts/art/build-ark-layers.py ../../docs/private/art/figma assets/scenes/ark
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

art, out = sys.argv[1], sys.argv[2]
W, H, S = 1440, 3120, 1.85
src = Image.open(f"{art}/03-story/ark-no-nest.png").convert("RGB")
sw, sh = round(src.width * S), round(src.height * S)
big = src.resize((sw, sh), Image.LANCZOS)
x0 = (sw - W) // 2
big = big.crop((x0, 0, x0 + W, sh))
top = H - sh                      # canvas y of source row 0
horizon = top + round(300 * S)    # sky meets sea at source row 300
a = np.asarray(big).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]

def save(arr, name):
    Image.fromarray(arr.astype(np.uint8), "RGBA").save(f"{out}/{name}.png", optimize=True)

def canvas():
    return np.zeros((H, W, 4), np.float32)

# sky: the source sky band, extended upward with a gentle gradient.
sky = canvas()
band = a[: horizon - top]
sky[top:horizon, :, :3] = band
sky[top:horizon, :, 3] = 255
top_col = band[:4].mean(axis=(0, 1))
deep = np.array([38, 132, 236], np.float32)
for y in range(top):
    t = y / max(top - 1, 1)
    sky[y, :, :3] = deep * (1 - t) + top_col * t
    sky[y, :, 3] = 255
sky[horizon:, :, :3] = band[-1].mean(axis=0)  # keep the layer opaque below the horizon too
sky[horizon:, :, 3] = 255
save(sky, "sky")

# near: the deck and rail, keyed out of the blue sea by colour (warm wood vs blue water).
warm = np.clip((r - b + 25) / 50, 0, 1)
warm[: horizon - top + 4] = 0
alpha = Image.fromarray((warm * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
near = canvas()
near[top:, :, :3] = a
near[top:, :, 3] = np.asarray(alpha, np.float32)
save(near, "near")

# sea: the water from the horizon down; where the deck covers it, fill with the
# mean water colour of that row so the layer is complete on its own.
seaa = canvas()
water = (warm < 0.5)
rows = a[horizon - top:]
wmask = water[horizon - top:]
fill = np.array([np.where(m[:, None], row, 0).sum(0) / max(m.sum(), 1) for row, m in zip(rows, wmask)])
last = fill[0]
for i in range(len(fill)):
    if wmask[i].sum() < 20:
        fill[i] = last
    last = fill[i]
seaa[horizon:, :, :3] = np.where(wmask[..., None], rows, fill[:, None, :])
seaa[horizon:, :, 3] = 255
save(seaa, "sea")

# far: a soft haze on the horizon line (P1 puts the distant coastline here).
far = canvas()
ys = np.arange(H)[:, None]
haze = np.exp(-((ys - horizon + 10) ** 2) / (2 * 38.0 ** 2)) * 0.32 * 255
far[..., :3] = 255
far[..., 3] = haze
save(far, "far")

# mid: part of the Ark (roof or mast) is not in the supplied art; ship an empty layer.
save(canvas(), "mid")

# fallback: everything flattened (also used with Reduce Motion: no parallax).
flat = Image.new("RGBA", (W, H))
for n in ("sky", "sea", "far", "mid", "near"):
    flat.alpha_composite(Image.open(f"{out}/{n}.png"))
flat.convert("RGB").save(f"{out}/fallback.png", optimize=True)

# nest: the temporary nest, its soft halo cut to a clean edge and trimmed.
nest = Image.open(f"{art}/03-story/nest.png").convert("RGBA")
n = np.asarray(nest).astype(np.float32)
na = n[..., 3]
na = np.clip((na - 150) / 60, 0, 1) * 255
n[..., 3] = na
clean = Image.fromarray(n.astype(np.uint8), "RGBA")
clean = clean.crop(clean.getchannel("A").getbbox())
clean.thumbnail((720, 720), Image.LANCZOS)
clean.save(f"{out}/nest.png", optimize=True)

# Palette PNGs: the flat storybook style survives 256 colours, at about a tenth of the size.
for name in ("sky", "sea", "near", "fallback", "nest"):
    img = Image.open(f"{out}/{name}.png")
    method = Image.FASTOCTREE if img.mode == "RGBA" else Image.MEDIANCUT
    img.quantize(colors=256, method=method, dither=Image.FLOYDSTEINBERG).save(f"{out}/{name}.png", optimize=True)
print("horizon", horizon, "deck top", top, "nest", clean.size)

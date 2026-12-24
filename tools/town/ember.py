"""The town's own colour: everybody wears the same ember red and orange. Only the hue of the cloth in Meshy's picture turns;
folds, stitches, seams, cream, leather, skin, hair and eyes stay as Meshy made them."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RED = (160, 54, 24)
ORANGE = (186, 80, 24)
# who: [(which cloth, from this part of the height, up to that part, its new colour)]
CLOTH = {
    "maja": [("green", 0.12, 0.8, RED)],
    "jory": [("blue", 0.3, 0.9, RED)],
    "halvard": [("blue", 0.1, 0.82, RED)],
    "berta": [("purple", 0.1, 0.78, RED)],
    "baker": [("blue", 0.14, 0.6, ORANGE), ("yellow", 0.14, 0.82, ORANGE)],
    "farmer": [("green", 0.3, 0.83, RED)],
    "girl": [("blue", 0.2, 0.7, ORANGE)],
    "boy": [("blue", 0.2, 0.75, RED), ("yellow", 0.25, 0.75, ORANGE)],
    "ferenc": [("blue", 0.2, 0.92, RED)],
}


def ramp(v, a, z):
    return np.clip((v - a) / (z - a), 0, 1)


def cloth(kind, c, wide=0):
    """How much of each point is this cloth, 0 to 1. wide: also its faded edges."""
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    if kind == "blue":
        return ramp(b - r, -4 - wide, 6 - wide)
    if kind == "green":
        return ramp(g / np.maximum(r, 1), 0.78 - wide / 200, 0.86 - wide / 200) * ramp(g - b, 4, 12) * ramp(r, 150, 115)
    if kind == "purple":
        return ramp(b - g, 0 - wide / 2, 10 - wide / 2) * ramp(r - g, 8, 20)
    return ramp(g / np.maximum(r, 1), 0.52, 0.58) * ramp(b / np.maximum(r, 1), 0.36, 0.28) * ramp(r, 50, 80)  # yellow


def dress(file, people):
    """file: the colour picture of a sheet. people: who -> (corners' heights (n, 3) from 0 to 1, corners on the picture (n, 3, 2))."""
    picture = Image.open(file).convert("RGB")
    size = picture.width
    c = np.asarray(picture).astype("f4")
    out = c.copy()
    for who, (high, uv) in people.items():
        for kind, low, top, color in CLOTH.get(who, []):
            only = Image.new("L", (size, size))
            d = ImageDraw.Draw(only)
            middle = high.mean(1)
            for t in uv[(middle > low) & (middle < top)]:
                d.polygon([(x * size, (1 - y) * size) for x, y in t], fill=255, outline=255)
            k = cloth(kind, c)
            near = Image.fromarray((k * 255).astype("u1")).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.5))
            k = np.maximum(k, np.asarray(near) / 255 * cloth(kind, c, 18)) * (np.asarray(only.filter(ImageFilter.MaxFilter(5))) / 255)
            light = c @ np.array([0.3, 0.55, 0.15], "f4")
            usual = np.median(light[k > 0.8])
            new = np.array(color, "f4") * (light / usual)[..., None] ** 0.9
            out += (np.clip(new, 0, 255) - c) * k[..., None]
            print(who, kind, "part of the picture", round(float((k > 0.5).mean()), 3), "light", round(float(usual)))
    Image.fromarray(out.clip(0, 255).astype("u1")).save(file)

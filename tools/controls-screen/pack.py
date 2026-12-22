"""Shrink the rendered pieces to the sizes the game shows and write them to src/ui/."""
from PIL import Image
from paths import OUT, UI
WIDTH = {**{f'medal-{n}': 288 for n in ('move', 'look', 'jump', 'strike', 'hold', 'three')},
         'controller': 1240, 'wood': 1024, 'mouse': 200, 'key': 192, 'key-lit': 192}
for name, w in WIDTH.items():
    im = Image.open(OUT/f'{name}.png'); im = im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)
    if name == 'wood': im = im.convert('RGB')
    im.save(UI/f'{name}.webp', quality=74 if name == 'wood' else 86, alpha_quality=92, method=6)

# The frame at the panel's shape (1240 x 770), corners kept and beams stretched. As a CSS border
# image it would show hairline seams between the parts when the panel is scaled.
CORNER, PANEL, CSS_CORNER = 238, (1240, 770), 150
im = Image.open(OUT/'frame.png'); k = CORNER/CSS_CORNER; w, h = (round(v*k) for v in PANEL); c = CORNER
def cuts(n): return [(0, c), (c, n-c), (n-c, n)]
out = Image.new('RGBA', (w, h))
for (x0, x1), (X0, X1) in zip(cuts(im.width), cuts(w)):
    for (y0, y1), (Y0, Y1) in zip(cuts(im.height), cuts(h)):
        out.paste(im.crop((x0, y0, x1, y1)).resize((X1-X0, Y1-Y0), Image.LANCZOS), (X0, Y0))
out.save(UI/'frame.webp', quality=86, alpha_quality=92, method=6)

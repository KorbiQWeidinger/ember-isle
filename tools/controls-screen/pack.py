"""Shrink the rendered pieces to the sizes the game shows and write them to src/ui/."""
import numpy as np
from PIL import Image
from paths import OUT, UI
WIDTH = {**{f'medal-{n}': 288 for n in ('move', 'look', 'jump', 'strike', 'hold', 'three')}, 'mouse': 200}
for name, w in WIDTH.items():
    im = Image.open(OUT/f'{name}.png')
    im.resize((w, round(im.height*w/im.width)), Image.LANCZOS).save(UI/f'{name}.webp', quality=86, alpha_quality=92, method=6)

# The stone of the keys: the flat middle of one, mirrored so that it repeats without joints. src/keys.css does the rest.
key = np.asarray(Image.open(OUT/'key.png').convert('RGB').resize((192, 192), Image.LANCZOS)).astype(float)[46:146, 46:146]
stone = np.concatenate([np.concatenate([key, key[:, ::-1]], 1), np.concatenate([key[::-1], key[::-1, ::-1]], 1)])
stone = (stone - stone.mean((0, 1)))*1.25 + (98, 89, 80)
Image.fromarray(stone.clip(0, 255).astype('uint8')).save(UI/'stone.webp', quality=82)

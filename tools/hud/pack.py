"""Shrink the rendered pieces to the sizes the game shows and write them to src/ui/."""
from PIL import Image
from paths import OUT, UI
WIDTH = {'btn-form': 224, 'btn-jump': 288, 'btn-menu': 144, 'crest-fox': 256, 'crest-elf': 256, 'stick-base': 400,
         'stick-knob': 192, 'controller': 1240, 'frame': 1100, 'phone': 1240, 'wood': 1024, 'mouse': 200, 'key': 192, 'key-lit': 192}
for name, w in WIDTH.items():
    im = Image.open(OUT/f'{name}.png'); im = im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)
    if name == 'wood': im = im.convert('RGB')
    im.save(UI/f'{name}.webp', quality=74 if name == 'wood' else 86, alpha_quality=92, method=6)

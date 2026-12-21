"""Compress the ground textures for the web. usage: pack.py workdir outdir"""
import sys
from PIL import Image

for name, quality in (("grass_color", 80), ("dirt_color", 80), ("ground_normal", 72)):
    Image.open(f"{sys.argv[1]}/{name}.png").save(f"{sys.argv[2]}/{name}.webp", quality=quality, alpha_quality=75, exact=True)

#!/bin/sh
# Rebuilds the pine in public/props/. Needs Node, Python 3.13 and `pip install bpy numpy scipy pillow`.
set -e
cd "$(dirname "$0")"
OUT="${1:-../out/pine}"
mkdir -p "$OUT"
[ -f "$OUT/needles.png" ] || python3 textures.py "$OUT"
python3 build.py "$OUT"
python3 impostor.py "$OUT"
npx -y @gltf-transform/cli@4 optimize "$OUT/pine_raw.glb" "$OUT/pine.glb" \
  --compress quantize --simplify false --palette false --instance false --join false --flatten false --texture-compress false
cp "$OUT/pine.glb" ../../public/props/pine.glb
python3 - "$OUT" ../../public/props <<'PY'
import sys
from PIL import Image
out, pub = sys.argv[1:]
for src, dst, q in (("needles", "pine-needles", 86), ("needles_n", "pine-needles-n", 80), ("bark", "pine-bark", 82),
                    ("bark_n", "pine-bark-n", 82), ("far", "pine-far", 84), ("far_n", "pine-far-n", 78)):
    Image.open(f"{out}/{src}.png").save(f"{pub}/{dst}.webp", quality=q, method=6, exact=True)
PY

#!/bin/sh
# Rebuilds public/props/cottage.glb. Needs Node, Python 3.13 and `pip install bpy numpy scipy pillow`.
set -e
cd "$(dirname "$0")"
OUT="${1:-../out/cottage}"
python3 textures.py "$OUT/textures"
python3 build.py "$OUT"
python3 check_faces.py "$OUT"
npx -y @gltf-transform/cli@4 optimize "$OUT/cottage_raw.glb" ../../public/props/cottage.glb \
  --compress quantize --texture-compress webp --simplify false --palette false --instance false

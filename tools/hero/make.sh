#!/bin/sh
# Rebuild public/hero.glb from the concept sheet views. Needs Python 3.13, see requirements.txt.
#   tools/hero/make.sh [work dir]
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$(mktemp -d)}
python "$here/build.py" "$out"
python "$here/rig.py" "$out" "$out/hero-raw.glb"
npx -y @gltf-transform/cli@4 webp "$out/hero-raw.glb" "$out/hero-webp.glb" --quality 90
npx -y @gltf-transform/cli@4 meshopt "$out/hero-webp.glb" "$here/../../public/hero.glb" --level medium
echo "wrote public/hero.glb; the Blender file is $out/hero.blend"

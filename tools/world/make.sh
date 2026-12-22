#!/bin/bash
# Rebuilds public/world.glb, public/props/slam.glb, blade.glb and guide.glb. Needs the downloads listed in README.md
# in one folder, as <name>.glb (rune.usdz).
# Usage: make.sh <folder with the downloads> <work folder>
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
IN=$(realpath "$1")
mkdir -p "$2/points" "$2/levels"
WORK=$(realpath "$2")
NAMES=$(cd "$HERE" && python3 -c "from pieces import PIECES; print(*PIECES)")
for f in "$IN"/*.glb "$IN"/*.usdz; do python3 "$HERE/unpack.py" "$f" "$WORK/points/$(basename "${f%.*}").npz"; done
python3 "$HERE/reduce.py" "$WORK/points" "$WORK/levels" $NAMES
pack() { # file, pieces
  python3 "$HERE/pack.py" "$WORK/levels" "$WORK/raw.glb" "${@:2}"
  npx -y @gltf-transform/cli@4 webp "$WORK/raw.glb" "$WORK/small.glb" --quality 80
  npx -y @gltf-transform/cli@4 meshopt "$WORK/small.glb" "$HERE/../../public/$1" --level medium
}
pack world.glb $(printf '%s\n' $NAMES | grep -v '^slam\|^blade\|^altar\|^tome')
pack props/slam.glb slam_spike slam_needles
pack props/blade.glb blade
pack props/guide.glb altar tome_cover tome_spine

#!/bin/bash
# Rebuilds public/menu/ from the downloads listed in README.md, in one folder as seal.glb, satchel.glb, tome.glb, map.glb and controller.glb.
# Usage: make.sh <folder with the downloads> <work folder>
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
IN=$(realpath "$1")
mkdir -p "$2/points" "$2/levels"
WORK=$(realpath "$2")
for name in seal satchel tome map; do python3 "$HERE/../world/unpack.py" "$IN/$name.glb" "$WORK/points/$name.npz" & done
python3 "$HERE/controller.py" "$IN/controller.glb" "$WORK/points/controller.npz"
wait
python3 "$HERE/bake.py" "$WORK/points" "$WORK/levels"
"$HERE/pack.sh" "$WORK"

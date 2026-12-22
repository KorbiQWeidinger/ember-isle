#!/bin/bash
# Rebuilds public/world.glb. Needs the downloads listed in README.md in one folder, named by collection
# (conifer.glb, tree.glb, ice.glb, crown.glb, letters.glb, azure.glb, spire.glb, gate.glb, wall.glb).
# Usage: make.sh <folder with the downloads> <work folder>
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
IN=$(realpath "$1")
mkdir -p "$2/points" "$2/levels"
WORK=$(realpath "$2")
NAMES=$(cd "$HERE" && python3 -c "from pieces import PIECES; print(*PIECES)")
for f in "$IN"/*.glb; do python3 "$HERE/unpack.py" "$f" "$WORK/points/$(basename "$f" .glb).npz"; done
python3 "$HERE/reduce.py" "$WORK/points" "$WORK/levels" $NAMES
python3 "$HERE/pack.py" "$WORK/levels" "$WORK/raw.glb" $NAMES
npx -y @gltf-transform/cli@4 webp "$WORK/raw.glb" "$WORK/small.glb" --quality 80
npx -y @gltf-transform/cli@4 meshopt "$WORK/small.glb" "$HERE/../../public/world.glb" --level medium

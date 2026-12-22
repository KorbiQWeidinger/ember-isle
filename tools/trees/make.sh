#!/bin/bash
# Rebuilds public/trees.glb. Usage: make.sh <folder with the downloads> <work folder>
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
NAMES="pine_spire pine_tall pine_cedar pine_fir oak_great oak_golden oak_red"
mkdir -p "$2/raw"
python3 "$HERE/unpack.py" "$1" "$2/raw" $NAMES
python3 "$HERE/cards.py" "$2" $NAMES
python3 "$HERE/pack.py" "$2" "$2/raw.glb" $NAMES
npx -y @gltf-transform/cli@4 meshopt "$2/raw.glb" "$HERE/../../public/trees.glb" --level medium

#!/bin/sh
# Rebuild the rocks and ground textures. Needs: pip install bpy numpy scipy scikit-image xatlas pillow
set -e
cd "$(dirname "$0")"
work=${1:-/tmp/ember-terrain}
public=../../public
mkdir -p "$work" "$public/ground"
work=$(cd "$work" && pwd)
python3 sculpt.py "$work"
python3 bake.py "$work" cliff:2400:2048:cliff_near cliff:560:1024:cliff_far boulder:150:512:boulder
python3 export.py "$work" "$(cd "$public" && pwd)/props/cliff.glb" "$work/cliff.blend" cliff_near cliff_far boulder cliff_moss
python3 ground.py "$work" 1024
python3 pack.py "$work" "$public/ground"

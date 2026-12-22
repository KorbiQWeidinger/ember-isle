#!/bin/bash
# The last step of make.sh: puts the shrunken things into public/menu/.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
OUT="$HERE/../../public/menu"
mkdir -p "$OUT"
python3 "$HERE/../world/pack.py" "$1/levels" "$1/raw.glb" seal satchel tome map controller
npx -y @gltf-transform/cli@4 webp "$1/raw.glb" "$1/small.glb" --quality 82
npx -y @gltf-transform/cli@4 meshopt "$1/small.glb" "$OUT/things.glb" --level medium
python3 -c "
import sys, numpy as np
from PIL import Image
Image.fromarray(np.load(sys.argv[1])['0_glow'][..., 0]).resize((512, 512)).save(sys.argv[2], quality=80)" "$1/levels/seal.npz" "$OUT/seal-glow.webp"
ls -l "$OUT"

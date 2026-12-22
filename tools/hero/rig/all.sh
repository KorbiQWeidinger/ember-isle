set -e; python3 weights.py | grep -E 'under|joints|rror'; node assemble.mjs B.glb | tail -1; bash pack.sh 2>/dev/null; cp heroine.glb /home/user/ember-isle/public/elf.glb

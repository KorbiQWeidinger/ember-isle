#!/bin/sh
# Rebuilds her and her clothes. Run in an empty work folder that holds src/body.glb, src/clothes.glb and ember-man.glb (README).
#   sh <repository>/tools/heroine/make.sh <repository>
set -e
T=$(cd "$(dirname "$0")" && pwd)
python3 $T/split.py
python3 $T/reduce.py body 90000 4096 & A=$!
(python3 $T/reduce.py coat 40000 2048 && python3 $T/reduce.py band 5000 1024) & B=$!
(python3 $T/reduce.py trousers 12000 2048 && python3 $T/reduce.py bootR 9000 1024 && python3 $T/reduce.py bootL 9000 1024) & C=$!
wait $A; wait $B; wait $C
python3 $T/fill.py body coat trousers bootR bootL band
python3 $T/weights.py
python3 $T/dress.py
python3 $T/repair.py
python3 $T/flatten.py
python3 $T/skirt.py
for n in body coat band trousers bootL bootR; do python3 $T/ao.py $n; done
python3 $T/boots.py
python3 $T/export.py "$1"

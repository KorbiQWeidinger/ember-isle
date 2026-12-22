# B.glb to the file the game loads
set -e; G="npx -y @gltf-transform/cli@4"
$G resize B.glb p1.glb --width 2048 --height 2048 >/dev/null; $G webp p1.glb p2.glb --quality 88 >/dev/null; $G resample p2.glb p3.glb >/dev/null; $G meshopt p3.glb heroine.glb --level medium >/dev/null; ls -l heroine.glb

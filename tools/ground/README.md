# The ground and the small plants

`public/ground/` holds four pictures of the ground that repeat without a seam (dry grass, moss, path, fallen leaves), each
with its height in the alpha channel, their slopes, and a sheet with four leaves. `public/plants.glb` holds grass, a fern
and mushrooms. No good free ground was to be found, so the ground is made of community models, photographed from above:
thousands of copies of the grass, the moss of the boulder, pebbles, and leaves drawn by `leaves.py`.

| Name | Download | Source | Author |
| --- | --- | --- | --- |
| grass | `Meshy_AI_Dry_Grass_Clump_20260902_texture.glb` | [page](https://www.meshy.ai/posts/Dry-Grass-Clump-01a063de-c01e-719a-98e2-3786483ebd6f) | RaBBiT_Studios |
| fern | `Meshy_AI_Golden_Fern_Fronds_20261128_texture.glb` | [page](https://www.meshy.ai/posts/01a21fd6-2715-7434-b8e7-f79ef4f32f66) | amridder22 |
| redcaps | `Meshy_AI_Mushroom_Cluster_3D_20261205_texture.glb` | [page](https://www.meshy.ai/posts/redcap-mushroom-cluster-3d-01a24fb0-e442-7452-8fdb-2270738378c3) | QuietSable |
| rocks | `Meshy_AI_Mossy_Rocks_20260716_texture.glb` | [page](https://www.meshy.ai/posts/019f6e7b-74ae-708f-b8e0-f525f3017d87) | terraarwilre |
| monolith | `Meshy_AI_Mossbound_Monolith_20260915_texture.glb` | [page](https://www.meshy.ai/posts/mossy-rock-01a0a700-d59b-7756-8e73-cff9f6195b02) | blakeboubel |

All are published in Meshy's community under CC0 (shown on each page, looked up on 2026-12-22): free to use and change, also commercially, without naming the author. We name them anyway. The moss comes from
`monolith`, the pebbles from `rocks`. Packing smooths the pictures into flat strokes, so that they look painted.

```sh
pip install numpy pillow scipy fast-simplification xatlas
P=work/points                                             # points of each download:
python tools/ground/points.py download.glb $P/grass.npz   # grass, fern, monolith, rocks, tree (any oak)
python tools/ground/leaves.py $P
for t in grass moss path litter; do python tools/ground/bake.py $P $t; done
python tools/ground/bake.py $P pack public/ground/
python tools/world/unpack.py redcaps.glb work/plants/redcaps.npz   # $P/grass.npz and $P/fern.npz belong there too
python tools/ground/plants.py work/plants work/plants.glb
npx @gltf-transform/cli meshopt work/plants.glb public/plants.glb --level medium
```

How the four grounds are spread and blended, and where the plants grow, is in `src/terrain.js`.

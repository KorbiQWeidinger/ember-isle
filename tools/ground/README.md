# The ground and the small plants

`public/ground/` holds four pictures of the ground that repeat without a seam (dry grass, moss, path, fallen leaves), each
with its height in the alpha channel, their slopes, and a sheet with four leaves. `public/plants.glb` holds grass, a fern
and mushrooms. No good free ground was to be found, so the ground is made of community models, photographed from above:
thousands of copies of the grass, the moss of the boulder, pebbles, and leaves drawn by `leaves.py`.

| Name | Download | Source | Author |
| --- | --- | --- | --- |
| grass | `Meshy_AI_Dry_Grass_Clump_20260902_texture.glb` | [page](https://www.meshy.ai/posts/Dry-Grass-Clump-01a063de-c01e-719a-98e2-3786483ebd6f) | RaBBiT_Studios |
| fern | `Meshy_AI_Golden_Fern_Fronds_20261128_texture.glb` | [page](https://www.meshy.ai/posts/01a21fd6-2715-7434-b8e7-f79ef4f32f66) | amridder22 |
| mushroom, mushrooms | `Meshy_AI_Realistic_Mushroom_Cluster_3D_20261126_image-to-3d-texture.glb` | [page](https://www.meshy.ai/posts/01a24e73-7551-768a-8d73-28a5c1c29993) | jonathanlanguilla |

All are published in Meshy's community under CC0 (shown on each page, looked up on 2026-12-22): free to use and change, also commercially, without naming the author. We name them anyway. The moss comes from `monolith`, the pebbles from
`heap` (see `tools/world/README.md`).

```sh
pip install numpy pillow scipy fast-simplification xatlas
P=work/points                                             # points of each download:
python tools/ground/points.py download.glb $P/grass.npz   # grass, fern, mushroom, monolith, rocks (heap), tree (any oak)
python tools/ground/leaves.py $P
for t in grass moss path litter; do python tools/ground/bake.py $P $t; done
python tools/ground/bake.py $P pack public/ground/
python tools/world/unpack.py mushrooms.glb work/plants/mushrooms.npz   # $P/grass.npz and $P/fern.npz belong there too
python tools/ground/plants.py work/plants work/plants.glb
npx @gltf-transform/cli meshopt work/plants.glb public/plants.glb --level medium
```

How the four grounds are spread and blended, and where the plants grow, is in `src/terrain.js`.

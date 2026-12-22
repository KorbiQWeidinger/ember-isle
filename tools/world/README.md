# Rocks, ice, wood, gate, wall, the golem's shards, the ember blade, the altar and the book

`public/world.glb` and `slam.glb`, `blade.glb` and `guide.glb` in `public/props/` hold 18 pieces, most of them in two or three
levels of detail. The untouched downloads (up to 275 MB each) are not in the repository; they are in the project files.
`make.sh` expects them in one folder as `<name>.glb`:

| Name | Download | Source | Author |
| --- | --- | --- | --- |
| stump | `Meshy_AI_Mossy_Stump_20261203_texture.glb` | [page](https://www.meshy.ai/posts/01a23a69-240e-77d3-ba5a-e2fada3f16d5) | Caleb Boone |
| log | `Meshy_AI_hollow_oak_log_20261219_image-to-3d-texture.glb` | [page](https://www.meshy.ai/posts/01a28fd2-c8b2-71cf-ba26-6df1b03d62da) | semertkoc |
| boulder | `Meshy_AI_Mossy_Boulder_Mesh_20261101_texture.glb` | [page](https://www.meshy.ai/posts/01a1a875-57f5-771a-a033-b63ef79bb0a3) | axx.s |
| crag | `Meshy_AI_Tall_Rock_Formation_Mesh_20261101_texture.glb` | [page](https://www.meshy.ai/posts/01a1a874-9172-75ba-b6a5-94bcb4c13b4d) | axx.s |
| rune (`.usdz`) | `Meshy_AI_Frost_Rune_Monolith_20261209_texture.usdz` | [page](https://www.meshy.ai/posts/rune-4-01a25cb1-63e6-74fd-a32b-172975949fa4) | dainis |
| emberfang | `Meshy_AI_Emberfang_20260823_texture.glb` | [page](https://www.meshy.ai/posts/Emberfang-01a02e17-ff1f-7b8a-9237-06699ac9086a) | RaBBiT_Studios |
| wall | `Meshy_AI_Mossy_Stone_Wall_20261128_texture.glb` | [page](https://www.meshy.ai/posts/01a22241-3913-72d1-85fe-37175a16501a) | cosmic.cinder589 |
| frostspire | `Meshy_AI_Frostspire_Crystals_20260918_texture_remesh_tri.glb` | [page](https://www.meshy.ai/posts/01a0b4a7-f5ea-760a-a9e3-cb995e34e57a) | arielfaber123 |
| citadel | `Meshy_AI_Glacial_Citadel_20260805_texture.glb` | [page](https://www.meshy.ai/posts/ice-019ff356-0d9d-72cc-8329-65cc0407415c) | Sleeplessdust |
| waterfall | `Meshy_AI_Frozen_Waterfall_Column_20261115_image-to-3d-texture.glb` | [page](https://www.meshy.ai/posts/icyfall-01a1e078-0421-7486-b89a-ca98232ada1e) | hans.stringuer |
| spike | `Meshy_AI_Leaning_Cantilever_Spike_20261209_texture.glb` | [page](https://www.meshy.ai/posts/just-ice-spikes-01a2587e-9e8d-776a-951b-0a74e0401b8f) | ZEN_0 |
| needles | `Meshy_AI_Needle_Spike_Bundle_20261209_texture.glb` | [page](https://www.meshy.ai/posts/just-ice-spikes-01a2587e-9e8d-776a-951b-0a74e0401b8f) | ZEN_0 |
| altar | `Meshy_AI_Frozen_Rune_Altar_20261115_texture.glb` | [page](https://www.meshy.ai/posts/stylized-frozen-stone-altar-01a1f7e0-06b2-753a-863c-69fdbeba02b1) | DriftingOtter |
| tome | `Meshy_AI_Gilded_Fleur_de_Lis_Tome_20260831_texture.glb` | [page](https://www.meshy.ai/posts/tomo-de-libro-de-fantasia-01a057d1-1c72-7061-9ee4-83e32f5f8973) | eksaber87 |

All are published in Meshy's community under CC0 (shown on each page, looked up on 2026-12-22): free to use and change, also commercially, without naming the author. We name them anyway.

Three more are Korbi's own: `ice.glb` (`Meshy_AI_Ice_20261205_texture.glb`), `crown.glb`
(`Meshy_AI_Ice_Crystal_Crown_20261201_texture.glb`) and `gate.glb` (`meshy/world/village-gate.glb`, made for this scene).

```sh
pip install numpy pillow scipy fast-simplification xatlas usd-core
tools/world/make.sh downloads/ work/
```

1. `unpack.py` reads a download and samples extra points on its surface, so the colours stay sharp.
2. `pieces.py` lists which download becomes which piece, its size in metres, its triangle budget and small changes of colour.
3. `reduce.py` reduces it, unwraps it and bakes colour and normals from the sampled points. Downloads that are already light
   (`own=True`) keep their own mesh and picture up close.
4. `pack.py` puts all levels into one file.

Where the pieces stand is decided in `src/scenery.js`; paths, clearing and gate are in `src/layout.js`.

`loading-pictures.cjs` photographs the game's own crystal, cold and lit, for the loading screen
(`public/loading/*.webp`). It needs Playwright with Chromium.

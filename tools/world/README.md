# The first scene's trees, rocks, ice, gate and wall

`public/world.glb` holds 21 pieces, most of them in two or three levels of detail. They come from Korbi's Meshy downloads and two
models made with Meshy for this scene. The untouched downloads (4 to 275 MB each) are not in the repository; they are in
the project files. `make.sh` expects them in one folder under these names:

| Name | Download |
| --- | --- |
| `conifer.glb` | `Meshy_AI_Conifer_Collection_20261201_texture.glb` |
| `tree.glb` | `Meshy_AI_Evolution_Of_A_Tree_20261204_texture.glb` |
| `ice.glb` | `Meshy_AI_Ice_20261205_texture.glb` |
| `crown.glb` | `Meshy_AI_Ice_Crystal_Crown_20261201_texture.glb` |
| `letters.glb` | `Meshy_AI_Frozen_Letters_20261115_texture.glb` |
| `azure.glb` | `Meshy_AI_Azure_Glacier_20260922_texture.glb` |
| `spire.glb` | `Meshy_AI_Frostspire_Shard_20261114_texture.glb` |
| `gate.glb` | `meshy/world/village-gate.glb`, made for this scene |
| `wall.glb` | `meshy/world/stone-wall.glb`, made for this scene |

```sh
pip install numpy pillow scipy fast-simplification xatlas
tools/world/make.sh downloads/ work/
```

1. `unpack.py` reads a download and samples extra points on its surface, so the colours stay sharp.
2. `pieces.py` lists which part of which download becomes which piece, its size in metres and its triangle budget.
3. `reduce.py` cuts each piece out, reduces it, unwraps it and bakes colour and normals from the sampled points.
4. `pack.py` puts all levels into one file.

Where the pieces stand is decided in `src/scenery.js`; paths, clearing and gate are in `src/layout.js`.

`loading-pictures.cjs` photographs the game's own crystal, cold and lit, for the loading screen
(`public/loading/*.webp`). It needs Playwright with Chromium.

# The trees

`public/trees.glb` holds seven trees in three levels of detail. `make.sh <downloads> <work>` rebuilds it (about five minutes,
8 GB of memory). The downloads have up to 8 million triangles each and are in the project files, under their own names:

| Name | Download | Source | Author |
| --- | --- | --- | --- |
| pine_spire | `Meshy_AI_Stylized_European_Pine_Tree_20261006_image-to-3d-texture.glb` | [page](https://www.meshy.ai/posts/01a11370-0c77-768d-977e-04c6902dd8e3) | kawaviking90 |
| pine_tall | `Meshy_AI_Lone_Evergreen_20261013_texture.glb` | [page](https://www.meshy.ai/posts/01a1716e-b926-7287-8ef9-2de4071082fb) | alcon21801 |
| pine_cedar | `Meshy_AI_Ancient_Cedar_Majesty_20261013_texture.glb` | [page](https://www.meshy.ai/posts/01a1716d-d284-7667-8f9f-4ecb06c5c7c3) | alcon21801 |
| pine_fir | `Meshy_AI_pine_tree_3d_20260822_image-to-3d-texture.glb` | [page](https://www.meshy.ai/posts/01a074ba-c9c1-720e-a6af-59137924ec81) | ae86kuwno |
| oak_great | `Meshy_AI_Autumn_Sentinel_20261122_texture.glb` | [page](https://www.meshy.ai/posts/01a233af-6a11-77a5-a4ad-f19691f85f13) | shmatshenko |
| oak_golden | `Meshy_AI_Golden_Canopy_20261129_texture.glb` | [page](https://www.meshy.ai/posts/01a26080-95f5-7398-918d-833a30ef6ace) | interestingservice |
| oak_red | `Meshy_AI_courtyard_tree_oak_100k_20261206_texture_remesh_tri.glb` | [page](https://www.meshy.ai/posts/01a2644e-2d50-7188-8ba8-bb6db4e82987) | hubi.urbaniak |

All are published in Meshy's community under CC0 (shown on each page, looked up on 2026-12-22): free to use and change, also commercially, without naming the author. We name them anyway.

1. `sources.py` lists the trees: size, how to tell bark from leaves, and the colour of the leaves in the game.
2. `unpack.py` reads a download.
3. `cards.py` makes the three levels. The thick wood stays a mesh. Leaves and needles are small flat cards with sprays painted
   by `crowns.py`, placed where the download has its foliage. From far away a tree is three crossed pictures of the whole of it.
4. `pack.py` puts them into one file. The pictures keep the colour under their clear parts, so do not run them through
   another optimizer.

The material (wind, light through the leaves, snow) is in `src/trees.js`, the planting plan in `src/scenery.js`.

# Pine tree

The pine from the concept picture, built with scripts only. Rebuild it with `./make.sh`
(delete `needles.png` in the output folder to redraw the textures as well).

- `textures.py`: boughs, hanging sprays and a cone, modelled needle by needle in Blender and
  photographed from above onto one cut-out sheet (`sheet.py` says where); bark drawn in numpy.
- `build.py`: the tree, 8.6 m tall, in a near and a mid version that share the same boughs.
- `impostor.py`: photographs the tree from eight sides for the far version.
- `review.py`: renders to hold against the picture.

| Version | Triangles | Used up to (from the camera, tree of normal size) |
| --- | --- | --- |
| near | 5,264 | 8.5 m |
| mid | 1,032 | 22 m |
| far | 2 | the fog |

`src/forest.js` draws them and `src/planting.js` decides where they stand.
**Guessed**, because the picture does not show it: the back of the tree and its real height.
The mossy soil disc from the picture is left out, so the game's own ground shows between the roots.

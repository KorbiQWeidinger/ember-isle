# Cliffs and autumn ground

The first two pieces of the terrain concept picture (rock block, grass and dirt tile), built with
scripts only. `./make.sh` rebuilds everything in a few minutes.

- `sculpt.py`: the cliff block (3.5 x 3.3 x 3.2 m, 21 stones, moss, roots) and a loose boulder as
  distance fields. Stone positions of the front and right side were read off the picture by eye.
- `bake.py`: reduces the sculpt to game meshes and paints colour and normal textures by sampling the
  distance field directly, which takes seconds instead of minutes in Cycles. Shade is part of the colour.
- `export.py`: packs `public/props/cliff.glb`: `cliff_near` (2,400 triangles), `cliff_far` (560) and
  `boulder` (150). Also writes a .blend.
- `ground.py`, `pack.py`: tiling 2 m textures in `public/ground/`. The moss is 60,000 modelled blades
  rendered from above. `ground_normal` holds the grass normal in R G and the dirt normal in B A.
- `review.py`: renders baked meshes from about the picture's angle.

The layout (island outline, wall, path, mounds) and the drawing are in `src/terrain.js`.

**Guessed**, because the picture does not show it: the back and left side of the block, and the real
sizes (the block is 3 m here so that a wall of them towers over the player).

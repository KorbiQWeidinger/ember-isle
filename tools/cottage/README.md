# Thatched cottage

`public/props/cottage.glb`, built from the concept picture with scripts only: every
texture is drawn in Python and every part is modelled in Blender. Rebuild it with
`./make.sh`.

- `textures.py`: wood, stone, plaster, thatch, the cut-out sheet (straw, leaves, moss,
  grass, flowers, log ends) and the lattice window.
- `build.py`, `parts.py`: the model. Contact shade is baked into vertex colours.
- `check_faces.py`: fails if a part is inside out (it would be invisible in the game).
- `review.py`: renders. The view `ref` uses the camera solved from the picture, so it can
  be laid over the picture directly.

About 73,000 triangles, 7 materials, 3.3 MB. Sizes were read off the picture (walls 7.55 x
4.42 m, 7.1 m to the chimney top). **Guessed**, because the picture does not show them:
the back wall, the right end, the back of the roof and the inside of the chimney.
There is no interior; the door does not open.

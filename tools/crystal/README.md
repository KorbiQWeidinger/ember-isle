# Glowing crystal

Built in Blender (5.3, run from Python) from the props concept sheet, following the
[blender-image-to-3d](https://github.com/majidmanzarpour/blender-game-skills) skill.
Output: `public/props/crystal.glb`, 1.37 m tall, front facing +Z, origin at ground centre.

```sh
pip install bpy numpy scipy scikit-image xatlas pillow
python ../lantern/fit.py                      # the picture's camera (same sheet as the lantern)
python fit.py                                 # measures the pedestal -> cam.npy
python sculpt.py 0.0017 hi.npz                # detailed pedestal: carving, chips, cracks, moss
python review.py hi.npz out.png               # render from the picture's camera, beside the picture
python build.py hi.npz 5000 1024 ../../public/props/crystal.glb crystal.blend
```

- `parts.py` holds the gem's facets, the runes, the rings and their engraving as numbers.
- The model has separate objects for `Pedestal`, `Crystal` (with `Runes`), `Ring_A` and `Ring_B`,
  which `src/crystal.js` moves. Ring B is 3.5 % wider, so the rings never touch.
- In the game the gem gets its own shader; the glow colours in the file are a stand-in for other viewers.
- The back and right sides are not in the picture and are invented.

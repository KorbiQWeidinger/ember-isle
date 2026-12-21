# Stone lantern

Built in Blender (5.3, run from Python) from the props concept sheet, following the
[blender-image-to-3d](https://github.com/majidmanzarpour/blender-game-skills) skill.
Output: `public/props/lantern.glb`, 1.7 m tall, front facing +Z, origin at ground centre.

```sh
pip install bpy numpy scipy scikit-image xatlas
python fit.py                                   # camera and measurements from ref.png -> cam.npy
python sculpt.py 0.0025 hi.npz                  # detailed stone: chips, cracks, carvings, moss
python bake.py hi.npz 9000 2048 bake            # game mesh, UVs, baked textures
python export.py bake ../../public/props/lantern.glb lantern.blend
python review.py lantern.glb out.png            # render from the picture's own camera
```

- The camera of the concept image was recovered from the corners of each stone (`fit.py`),
  so every size comes from the picture. Only the total height (1.7 m) is a choice.
- The picture shows the front and left sides. The back and right sides are invented:
  same shapes, different chips, cracks and moss.
- The flame, coals, sparks and light are drawn in the game (`src/lantern.js`), not in the model.

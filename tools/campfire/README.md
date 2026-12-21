# Campfire

Built in Blender (5.3, run from Python) from the props concept sheet (`ref.png`), following the
[blender-image-to-3d](https://github.com/majidmanzarpour/blender-game-skills) skill.
Output: `public/props/campfire.glb`, about 1 m across, origin at ground centre, picture side facing +Z.

```sh
pip install bpy numpy scipy scikit-image xatlas
python sculpt.py 0.0022 hi                      # 11 stones, 5 split logs, branch, stick, coals, pebbles
python review.py hi out.png 4 0                 # quick look from the picture's camera (last number: turn, degrees)
python bake.py hi 2048 bake                     # game mesh, UVs, baked textures (about 1.5 min)
python export.py bake ../../public/props/campfire.glb campfire.blend
python review.py campfire.glb out.png
```

- `layout.py` turns picture positions into metres. Scale comes from the lantern in the same
  picture; the view angle is the one that makes the stone ring round.
- `look.py` holds the materials, the picture's camera and the light. It reuses `../lantern/scene.py`.
- The picture shows one side. The back stones, the backs of the logs and how far away
  each log stands are invented.
- Parts are baked standing apart so neighbours don't print onto each other; only the
  contact shadows (AO) are baked with the fire assembled.
- Flames, sparks, light and the embers' pulsing are drawn in the game (`src/campfire.js`).

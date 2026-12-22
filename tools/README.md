# Making the hero

`public/hero.glb` is built in code from the three views in `reference/`, with Blender 5.3 running as
a Python module. Everything runs on a CPU in about a minute:

```sh
pip install -r tools/hero/requirements.txt   # Python 3.13
tools/hero/make.sh work-dir                  # also leaves work-dir/hero.blend to open in Blender
```

- `hero/body.py`, `head.py`, `hair.py`: the shapes. Sizes are metres measured on the sheet.
- `hero/bake.py`: packs the UVs and projects the front, side and back views onto the model, taking
  only pixels where the model and the picture show the same part. Unseen areas are filled with the
  colour of the nearest seen part and matching cloth or leather grain.
- `hero/motion.py`: the clips `idle`, `walk` (1.5 m/s), `run` (3.4 m/s) and `leap`.
- `hero/rig.py`: skeleton, weights, clips and export.

Not visible on the sheet, so guessed: her left side (mirrored from the right), the back under the
hair, the insides of the coat, and the scarf ends hanging straight (the sheet shows them blowing).

# The earlier scout model

`public/scout.glb` is generated from the character sheet views in `reference/`.
Everything runs on a CPU; the whole pipeline takes a few minutes.

1. **Shape**: [TripoSR](https://github.com/VAST-AI-Research/TripoSR) (MIT licence) turns the
   front view into a mesh: `pipeline/gen.py 320`. In TripoSR's `tsr/models/isosurface.py`,
   swap `torchmcubes` for `skimage.measure.marching_cubes` (no compiler needed) and use
   `transformers==4.46.3`. Weights: `stabilityai/TripoSR` on Hugging Face.
2. **Orient**: `pipeline/orient.py raw.glb oriented.glb`: y up, facing +z, 1.45 m tall.
3. **Texture**: `pipeline/bake.py oriented.glb textured.glb 24000 1024` reduces the mesh to
   24k triangles, unwraps it, and projects the front, side and back views onto it, checking
   which parts each view actually sees. The sheet's back view is drawn mirrored, so it is
   projected mirrored.
4. **Rig**: `python rig.py -- textured.glb scout.glb` with Blender as a Python module
   (`pip install bpy`) welds the UV seams, trims the wind-blown scarf tail, adds a
   19-bone skeleton and automatic skin weights, and exports a GLB with a JPEG texture.

The walk, run and idle motion is not baked into the file: `src/scout.js` turns the bones
in code, so speed and turning blend smoothly.

Hunyuan3D-2 was considered and not used: its licence does not apply in the EU, UK or South Korea.

Her head and hair (`tools/hero/`): `sculpt_head.py` is the fine sculpt, `skin.py` the game mesh with its
painted skin and eyes, `locks.py` and `hairdo.py` the hair, laid out lock by lock. `headbuild.py` hands them to `rig.py`;
run on its own (`python headbuild.py OUT_DIR .0008`) it writes `head.glb` for close-up review.

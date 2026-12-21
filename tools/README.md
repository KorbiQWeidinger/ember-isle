# Making the scout's 3D model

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

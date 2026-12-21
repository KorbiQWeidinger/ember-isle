# Making the fox

`public/fox.glb` is built from code, measured against the standing fox on the concept sheet.
It needs Python 3.13 and `pip install bpy==5.3.1 numpy scipy scikit-image pillow`. About a minute in total:

```sh
mkdir -p /tmp/fox
python tools/fox/shape.py /tmp/fox .002            # body as a distance field, 880k triangles
python tools/fox/surface.py /tmp/fox 2048          # 9k triangle game mesh, UVs, painted coat, fur directions
python tools/fox/rig.py /tmp/fox public/fox.glb    # 30 bones, weights, clips, export
```

- **Scale:** metres, faces +z in the game, origin on the ground between the paws, ear tips at 0.87 m.
- **Clips (30 fps, in place):** `idle` 6 s, `walk` 0.7 m/s, `trot` 1.6 m/s, `run` 5 m/s, and the one-shot `leap` (1 s).
- **Fur:** each vertex has `_FUR`, a vector along the lie of the fur whose length is the hair length in metres.
  `src/fox.js` uses it to draw 16 shells in one instanced call.
- **Not shown in the concept art, so inferred:** the back view, the belly, the insides of the legs, and all motion
  except the leap pose.

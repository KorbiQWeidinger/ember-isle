# Making the ice wolf

`public/wolf.glb` is built from code, traced from the wolf's concept sheet (`ref.jpg`).
It needs Python 3.13 and `pip install bpy==5.3.1 numpy scipy scikit-image pillow xatlas`.

```sh
mkdir -p /tmp/wolf
python tools/wolf/shape.py /tmp/wolf                     # bare body as a distance field
python tools/wolf/dress.py /tmp/wolf                     # stones, face plates, crystals, teeth, eyes; 14k triangles
python tools/wolf/surface.py /tmp/wolf 2048              # UVs, painted colour, normal, glow and roughness maps
python tools/wolf/rig.py /tmp/wolf public/wolf.glb       # 31 bones, weights, clips, export (and ice-wolf.blend)
```

- **Scale:** metres, faces +z in the game, origin on the ground between the paws, 1.27 m to the top of the crest.
- **Clips (30 fps, in place):** loops `idle` 6 s, `alert` 3 s, `walk` 0.9 m/s, `trot` 2.3 m/s, `run` 6 m/s;
  one-shots `howl` 4 s and `leap` 1.1 s.
- **Colour:** the stone is painted lighter and greyer than the art, because the game's light darkens and warms it.
- **Not shown in the concept art, so inferred:** the belly, the insides of the legs, the size, and all motion except
  the leap and the snarl.

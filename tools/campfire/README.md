# Campfire

Built in Blender (5.3, run from Python) from the props concept sheet (`ref.png`), following the
[blender-image-to-3d](https://github.com/majidmanzarpour/blender-game-skills) skill.
Output: `public/props/campfire.glb`, about 1 m across, origin at ground centre, picture side facing +Z.

```sh
pip install bpy numpy scipy scikit-image xatlas pillow
python sculpt.py 0.0022 hi                      # 11 stones, 5 split logs, branch, stick, coals, pebbles
python review.py hi out.png 4 0                 # quick look from the picture's camera (last number: turn, degrees)
python bake.py hi 2048 bake                     # game mesh, UVs, baked textures (about 1.5 min)
python export.py bake bake/plain.glb campfire.blend
python settle.py bake/plain.glb  # once per fresh export
python patina.py bake/plain.glb ../../public/props/campfire.glb
python review.py ../../public/props/campfire.glb out.png
```

- `layout.py` turns picture positions into metres. Scale comes from the lantern in the same
  picture; the view angle is the one that makes the stone ring round.
- `look.py` holds the materials, the picture's camera and the light. It reuses `../lantern/scene.py`.
- The ten stones in the picture are traced: corners in `TRACED`, ridges and hollows on their
  faces in `RELIEF` (`sculpt.py`). The stone at the back, the hidden sides and how far away each log
  stands are invented.
- The game mesh is simplified from a clean version of each part (`*_clean.npz`). Cracks, chips and
  charcoal blocks go into the textures.
- Parts are baked standing apart so neighbours don't print onto each other; only the
  contact shadows (AO) are baked with the fire assembled.
- Colours are set greyer than the picture because the game's light adds saturation. Check them in
  the game, not in Blender.
- Flames, smoke, sparks, light and the embers' pulsing are drawn in the game (`src/campfire.js`).


## Reviewing the final shape

Run `settle.py` on a fresh GLB after export. This pass works on the joined
game mesh, preserving the baked maps and UVs. It tapers and tilts each stone,
seats the fork on the right-hand stone and lowers the split logs into the coals.
The .blend retains the pre-adjustment geometry. The hidden contact points and
the slopes of the stones are estimates from the single front view.

Check the right and rear views as well as the reference view. The fork should
rest on the ring and the centre logs. In game, look for a pale heart and
separate amber tips, with blackened wood still visible between the flames.

## Stone and fire

![Campfire and lantern under game lighting](review/lantern.jpg)

The lantern sets the stone palette and the shape of the five chisel strokes.
`patina.py` projects those strokes onto three outer faces and bakes the cut
into the colour and normal maps. The moss fades toward the hot centre.
Exposed wood ends have growth rings aligned to each log's axis. The pass
reuses the existing atlas, material and geometry. Rerun it from the settled
`bake/plain.glb` to avoid compressing the WebP textures repeatedly.

![Material comparison](review/comparison.jpg)
![Fire in motion](review/flames.gif)

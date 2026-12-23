# Wardrobe

The dressing room is at `/wardrobe/`. There is one character, one skeleton and one mixer; clothes are added to them.

- `src/wardrobe/manifest.json`: the body, its moves, and every item (id, slot, file, body and rig it fits, covered regions).
  An item with `"asset": null` shows as not made yet.
- `src/wardrobe/garment.js`: checks a garment's joints against the live skeleton (name, parent, bind pose within 0.5 mm),
  renumbers them and binds the cloth to that skeleton. The joints in the garment's file are dropped.
- `src/wardrobe/wardrobe.js`: one garment per slot, each file loaded once and kept.
- `src/wardrobe/menu.js`: the menu. He stands in the A pose of his skeleton, a garment is dragged onto him to put it on and
  clicked to take it off. Esc, I, the hanger, Menu on a controller or three fingers open it.
- `src/wardrobe/player.js`, `src/followCamera.js`, `src/controls.js`, `src/gamepad.js`: walking about, from the old game
  (branch `game-v1`). The keys and gestures are at the top of `src/controls.js`.
- `public/wardrobe/ember-man-regions.json`: which triangles of the body a region covers. `public/models/ember-man.glb`
  is the file as delivered plus three moves, see below; the regions file also holds a checksum, so a new body needs a new regions file.

## The rig and its moves

The character is `ember-man-rig2-walk-run.glb` (project files, `ember-man/`; 56 joints, walk and run). Idle, jump and crouch come
from `ember-man-moves.glb`, an earlier rig (24 joints) of the same body. The mesh, skeleton, weights and pictures stay as delivered:

```sh
python3 tools/wardrobe/moves.py ember-man-moves.glb ember-man-rig2-walk-run.glb public/models/ember-man.glb \
  Idle_11 Regular_Jump Cautious_Crouch_Walk_Forward_inplace
```

Then run `refit.py` again for every garment, as below.

## Add a garment

1. Make it on the rig of `ember-man.glb`. The files as delivered stay out of the repository; the trousers' ones are in
   the project files, `ember-man/`. If the file also holds a character, take the garment out of it first:

   ```sh
   node tools/wardrobe/extract.mjs ember-man-trousers-fit.glb "Ember travel trousers" raw.glb
   ```

   A garment made for the earlier rig is moved to this one, as both trousers were (`armored.glb` likewise):

   ```sh
   python3 tools/wardrobe/rebind.py ember-man-moves.glb public/models/ember-man.glb raw.glb travel.glb
   ```

2. Fit it to the body (trousers only so far). The waistband and the cuffs are laid close around the shirt and the ankles, take
   over the joint weights of the skin under them, and get a little more room where one of the moves needs it. Material,
   texture coordinates and everything more than 11 cm from an edge stay as delivered. It takes about 40 seconds and prints
   the distances before and after:

   ```sh
   pip install numpy scipy
   rm public/wardrobe/ember-man-regions.json   # then run it for every garment, so that the region is what all of them cover
   BODY=public/models/ember-man.glb; OUT=public/wardrobe
   python3 tools/wardrobe/refit.py $BODY travel.glb $OUT/travel-trousers.glb $OUT/ember-man-regions.json lower-body
   python3 tools/wardrobe/refit.py $BODY armored.glb $OUT/armored-trousers.glb $OUT/ember-man-regions.json lower-body
   ```

3. Add it to the manifest, take its `picture` for the menu with `tools/wardrobe/pictures.cjs` and build again.

## Check

`check.cjs` tests swaps mid-stride, walking and the menu with every kind of input, downloads and the fit in all moves in a real browser; how to run it is at its top. It takes a few
minutes, or about 80 seconds with its parts run side by side, and saves close-ups of waist, knees and cuffs in `tools/out/wardrobe/`.

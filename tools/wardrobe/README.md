# Wardrobe

The dressing room is at `/wardrobe/`. There is one character, one skeleton and one mixer; clothes are added to them.

- `src/wardrobe/manifest.json`: the body, its moves, and every item (id, slot, files, body and rig it fits, covered regions).
  An item can have several files, such as a coat with its belt and arm guards: they go on and off together.
  An item with `"assets": null` shows as not made yet.
- `src/wardrobe/garment.js`: checks a garment's joints against the live skeleton (name, parent, bind pose within 0.5 mm),
  renumbers them and binds the cloth to that skeleton. The joints in the garment's file are dropped.
- `src/wardrobe/wardrobe.js`: one item per slot, each file loaded once and kept.
- `src/wardrobe/menu.js`: the menu. He stands in the A pose of his skeleton, a garment is dragged onto him to put it on and
  clicked to take it off. Esc, I, the hanger, Menu on a controller or three fingers open it.
- `src/wardrobe/player.js`, `src/followCamera.js`, `src/controls.js`, `src/gamepad.js`: walking about, from the old game
  (branch `game-v1`). The keys and gestures are at the top of `src/controls.js`.
- `public/wardrobe/ember-man-regions.json`: which triangles of the body a region covers. `public/models/ember-man.glb`
  is the delivered file cleaned up, plus three moves, see below; the regions file also holds a checksum, so a new body needs a new regions file.

## The rig and its moves

The character is `ember-man-rig2-walk-run.glb` (project files, `ember-man/`; 56 joints, walk and run). `retouch.py` cleans up
flaws of the model (neckline, hem of the shirt, edge of the beard, small toes, skin that came through at the armpits) and tints the eyes. Idle comes from `rig3-api/idle-243.glb`, Meshy's
"Idle 3" on a rig of the same body made through its API; jump and crouch come from `ember-man-moves.glb`, the first rig (24 joints):

```sh
python3 tools/wardrobe/retouch.py ember-man-rig2-walk-run.glb clean.glb   # needs Pillow too
python3 tools/wardrobe/moves.py rig3-api/idle-243.glb clean.glb idle.glb "Armature|Idle_3|baselayer=Idle_3"
python3 tools/wardrobe/moves.py ember-man-moves.glb idle.glb public/models/ember-man.glb \
  Regular_Jump Cautious_Crouch_Walk_Forward_inplace
```

More moves can be ordered on the API rig (its task id is in the project notes) and carried over the same way.
Then run `refit.py` again for every garment, as below.

## Add a garment

1. Make it on the rig of `ember-man.glb`. The files as delivered stay out of the repository; the trousers' ones are in
   the project files, `ember-man/`. If the file also holds a character, take the garment out of it first:

   ```sh
   node tools/wardrobe/extract.mjs ember-man-trousers-fit.glb "Ember travel trousers" raw.glb
   ```

   A garment made for the earlier rig is moved to this one, as both trousers were (`armored.glb` likewise):

   ```sh
   python3 tools/wardrobe/rebind.py ember-man-moves.glb ember-man-rig2-walk-run.glb raw.glb travel.glb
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

## Coats, belt, arm guards and boots

They were fitted by the scripts in `tools/outfit/` ([how](../outfit/README.md)), not by `refit.py`. `refit.py` writes only the region it is
called with, so when trousers are refitted, take the other regions over from the old file.

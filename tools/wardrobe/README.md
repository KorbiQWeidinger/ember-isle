# Wardrobe

The dressing room is at `/wardrobe/`. There is one character, one skeleton and one mixer; clothes are added to them.

- `src/wardrobe/manifest.json`: the body, its moves, and every item (id, slot, file, body and rig it fits, covered regions).
  An item with `"asset": null` shows as not made yet.
- `src/wardrobe/garment.js`: checks a garment's joints against the live skeleton (name, parent, bind pose within 0.5 mm),
  renumbers them and binds the cloth to that skeleton. The joints in the garment's file are dropped.
- `src/wardrobe/wardrobe.js`: one garment per slot, each file loaded once and kept.
- `public/wardrobe/ember-man-regions.json`: which triangles of the body a region covers. `public/models/ember-man-moves.glb`
  is the original file and is never changed; the file also holds a checksum, so a new body needs a new regions file.

## Add a garment

1. Fit it to `ember-man-moves.glb` and export one GLB with the garment, the character without the covered body parts, and the
   same rig. Such fitting files stay out of the repository (the trousers' one is in the project files, `ember-man/`).
2. Take the garment out of it:

   ```sh
   node tools/wardrobe/extract.mjs public/models/ember-man-moves.glb ember-man-trousers-fit.glb "Ember travel trousers" \
     public/wardrobe/travel-trousers.glb public/wardrobe/ember-man-regions.json lower-body
   ```

   This rewrites the regions file with that one region. If a garment covers something else, write to another file and copy
   its region over.
3. Add it to the manifest.

## Check

`check.cjs` tests swaps mid-stride, downloads and the fit in a real browser; how to run it is at its top. It takes about a
minute and saves close-ups of waist, knees and cuffs in `tools/out/wardrobe/`.

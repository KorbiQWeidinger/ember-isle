# Outfit set

How the first set of clothes got from one picture to the wardrobe. The caped coat, belt, arm guard and boot were made together:
one picture with four pieces (`ember-outfit/front.png` in the project files), one Meshy call, split here. The Ember Coat is
Korbi's own model and went through the same fitting. Nothing is modelled by hand: the scripts only split, reduce, fit and repair.

Run in an empty work folder, with `set.glb` (`ember-outfit/set-meshy-original.glb`) and `kc.glb`
(`ember-outfit/korbi-coat/navy-coat-original.glb`) from the project files in it. Needs `pip install bpy numpy scipy pillow xatlas`.
`T` is this folder.

```sh
python3 $T/split.py                       # four unconnected parts and the three shared pictures
python3 $T/reduce.py coat 26000 2048      # 2.2 million triangles to 26,000, the detail baked into pictures; likewise
                                          # boot 6000 1024, guard 4000 1024, belt 5000 1024
python3 $T/uncap.py                       # opens the coat, which came closed at the waist
python3 $T/textures.py                    # the pictures of kc.glb
python3 $T/warp.py coat                   # lays the coat on his body by matching sections of arms and torso; likewise kc
python3 $T/hide.py                        # which skin each coat covers
python3 $T/fit.py coat                    # room for body and both trousers in every move, joint weights, a report; likewise kc
python3 $T/lining.py
python3 $T/accessories.py                 # belt around the wider coat, arm guards and boots, each made once and mirrored
python3 $T/regions.py                     # writes regions.json: copy it to public/wardrobe/ember-man-regions.json
python3 $T/occlusion.py coat belt guard   # soft shadow in folds and under other pieces, with the pieces worn together;
                                          # likewise kc belt guard; belt coat; guard coat; boot
python3 $T/export.py public/wardrobe      # one GLB a garment, with the joints of ember-man.glb
```

`python3 $T/frames.py out.png coat,belt,guard,boot rest Running:0.7` draws him in some moments, before anything is exported.

- Colours: Meshy's cloth and leather came out paler than in the picture of the man, so `export.py` darkens them (`GRADE`),
  measured on patches in the page's own light. The light is in `src/wardrobe/room.js`; there is no tone mapping, because the
  film curve turned brown into orange.
- A coat, the belt and the arm guards are one item in the wardrobe (`assets` in the manifest) but stay separate files, so that
  another outfit can be put together from them.
- The skirt follows the legs under it, blurred over a few centimetres. It does not swing on its own.
- Regions are disjoint, because the page gives a triangle to one region only: `upper-body` is what both coats cover,
  `wrists` only the Ember Coat.
- The belt fits around both coats, so it stands off the slimmer one a little.

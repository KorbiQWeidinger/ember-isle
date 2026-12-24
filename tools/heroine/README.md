# The heroine

She stands in the dressing room at `/wardrobe/`: her body with the hair band, and three garments (tunic with belt and arm guards,
trousers, boots). All of it was made by Meshy from pictures; the scripts here only split, reduce, place, rig and repair.
Her reference is `red-haired-heroine-concept.png` (Ember Isle project, uploaded by Korbi).

**Fitting rule:** clothes are not pressed onto the skin. A piece is scaled, turned and moved as a whole until it lies on the
concept picture (`cfg` in `place.py`). The only bends: the sleeves turn 8 degrees back at the shoulder, onto her arms, and the hair at
the root of the ponytail is drawn through the band. The skin under a garment is hidden, so it cannot come through.

## Build

Needs `pip install bpy numpy scipy pillow xatlas trimesh opencv-python-headless`, about 4 minutes. In an empty folder outside the repository:

- `src/body.glb`, `src/clothes.glb`: as delivered by Meshy (project files, `heroine/source/`)
- `ember-man.glb`: `public/models/ember-man.glb` of pull request 44 or 49, for his skeleton and moves (also in `heroine/source/`)

```sh
sh <repository>/tools/heroine/make.sh <repository>
```

`split.py`, `reduce.py`, `fill.py`: single pieces, 1.7 million triangles down to 165,000 with the detail baked into pictures.
`place.py`: where each piece goes. `skel.py`, `weights.py`, `dress.py`: her joints and what follows which joint.
`clips.py`: the Ember man's moves on her joints. `skirt.py`: the skirt. `repair.py`, `flatten.py`: flaws of the pictures.
`ao.py`: soft shadow in folds. `export.py`: the files of the site; `grade.json` brings the colours to the picture's.

`frames.py out.png 25/6,205/6 Walking:.1 Running:.6` draws moments of the moves before anything is exported.

## Skeleton

The Ember man's 56 joints by name, order and direction, placed on her body, plus `Skirt00` to `Skirt11` around the belt under the
hips. `skirt.py` works out for each moment of each move how far every one of these has to open so that the legs stay behind the
cloth, and writes that into the clips. A new long garment for her can use the same joints.

## Look

`compare.cjs` takes the page through the camera of the concept picture (16 degrees from her right, 4 m away), to lay beside it.
There is no tone mapping. The light is in `src/wardrobe/room.js`; the colours in `grade.json` were measured in that light, so
change both together.

## Check

`check.cjs` tries the page in a browser; `pictures.cjs` takes the menu's pictures. How to run them is at their top.

## Add a garment

Give it an entry in `src/wardrobe/manifest.json` with the regions of the body it covers (`upper-body`, `legs`, `feet`).
`garment.js` refuses a file whose joints differ from hers.

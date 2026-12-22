# Ferenc the innkeeper

`public/innkeeper.glb` and `public/props/innkeeper-tools.glb` were made on Meshy. Sources and scripts are in the project files under
`innkeeper/`: `work/model/` has the scripts, `work/game/` the finished files in full size (`ferenc-with-mouth.glb`, `tools.glb`), `rigged/` one file
for each move, `props/` the hammer and the spoon as Meshy made them.

His head is a Meshy model of its own, because a face on a full figure comes out poor. In short:

1. `align.py`, `place.py`: the head onto the body. `soft.py`, `relax.py`, `fit2.py`: its shape onto the approved picture.
2. `tone.py`, `raster2.py`, `bodycol.py`: colours. `join.py`: head and body into one, cut under the collar. `n/red2.mjs`: 80,000 triangles.
3. `skin.py`: the weights from the body that Meshy had rigged. `n/assemble.mjs`: skeleton and clips.
4. `n/props.mjs`: hammer and spoon with the foot of the handle at the origin, the handle along +Y.

5. `mouth.mjs` (here): opens his mouth under the teeth, adds a jaw.

Then for both, with 2048 pixels for him and 1024 for the tools:

```sh
npx -y @gltf-transform/cli@4 resize ferenc-with-mouth.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 meshopt b.glb public/innkeeper.glb --level medium
```

The ladle, the loops on his belt and the mug are built in `src/innkeeper.js`.

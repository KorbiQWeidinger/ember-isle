# Ferenc the innkeeper

`public/innkeeper.glb` and `public/props/innkeeper-tools.glb` were made on Meshy. Sources and scripts are in the project files under
`innkeeper/`: `work/model/` has the scripts, `work/game/` the finished files in full size (`ferenc-with-mouth.glb`, `tools.glb`), `rigged/` one file
for each move, `props/` the hammer and the spoon as Meshy made them.

His head is a Meshy model of its own, because a face on a full figure comes out poor. In short:

1. `align.py`, `place.py`: the head onto the body. `soft.py`, `relax.py`, `fit2.py`: its shape onto the approved picture.
2. `tone.py`, `raster2.py`, `bodycol.py`: colours. `join.py`: head and body into one, cut under the collar. `n/red2.mjs`: 80,000 triangles.
3. `skin.py`: the weights from the body that Meshy had rigged. `n/assemble.mjs`: skeleton and clips.
4. `n/props.mjs`: hammer and spoon with the foot of the handle at the origin, the handle along +Y. `polish.py`: dents, lighter wraps.
   `n/props3.mjs`: ladle, mug and belt holder cut out of one Meshy model (`props2/`) and put into the same file, the ladle bent into
   shape. `dress.py`: carved grain and the pine on the spoon, hammer marks on the ladle, planks under the mug.
5. `mouth.mjs` (here): opens his mouth under the teeth, adds a jaw.

Then for both, with 2048 pixels:

```sh
npx -y @gltf-transform/cli@4 resize ferenc-with-mouth.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 meshopt b.glb public/innkeeper.glb --level medium
```

Getting up is the clip "Arise" from the heroine's file. The brass rings and the arm that brings the mug to his lips are in `src/innkeeper.js`.

## Spoken lines

Recorded with a ready-made ElevenLabs voice. Bring each to the same loudness and list it in `src/innkeeper-lines.js`; his gallery page then shows it as a move, and `src/speech.js` plays it and moves his mouth:

```sh
ffmpeg -i line.mp3 -af loudnorm=I=-16:TP=-1.5:LRA=9 -ar 44100 -ac 1 -b:a 96k public/voices/ferenc/<id>.mp3
```

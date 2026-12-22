# Elder and his staff

`public/elder.glb` and `public/props/staff.glb` were made on Meshy from Korbi's concept art. The sources are in the project files
under `elder/`: `work/elder-body-meshy-original.glb` (2.5 million triangles), `staff.glb`, and `rigged/` with the skeleton and one
file for each move. Prompts and prices: `elder/pictures-and-prompts.md`.

```sh
npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer
python tools/elder/head.py elder-body-meshy-original.glb fixed.glb base.png   # head to the front, grey brows
python tools/elder/tunic.py base.png base.jpg                                 # lighter tunic
node tools/elder/reduce.mjs fixed.glb elder-60k.glb 60000
```

`elder-60k.glb` then went to Meshy for its skeleton, with these settings, and for six moves:
`rigging create --model-url elder-60k.glb --height-meters 1.8 --data '{"skeleton_template":"mixamo","include_fingers":true}'`.

```sh
node tools/elder/combine.mjs all.glb base.jpg idle=0.glb walk=121.glb talkhands=313.glb talkright=314.glb talklong=308.glb cast=125.glb
npx -y @gltf-transform/cli@4 resize all.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 prune b.glb c.glb
npx -y @gltf-transform/cli@4 resample c.glb d.glb
node tools/elder/mouth.mjs d.glb e.glb                                        # opens his mouth, adds a jaw
npx -y @gltf-transform/cli@4 meshopt e.glb public/elder.glb --level medium
```

The staff: put its foot at the origin, reduce it to 8,000 triangles, then the same last steps without the mouth, with 1024 pixels.
`src/staff.js` holds the places of its crystal and eyes in metres.

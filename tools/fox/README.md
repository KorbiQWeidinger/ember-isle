# Fox

`public/fox.glb` is Korbi's own Meshy model "Ember Rune Fox", downloaded from meshy.ai with its rig and 15 clips.
The untouched download (17.8 MB) is not in the repository; it is in the project files as
`meshy/fox-rigged/ember-rune-fox-15-clips.glb`.

```sh
python tools/fox/build.py ember-rune-fox-15-clips.glb raw.glb     # needs numpy
npx -y @gltf-transform/cli@4 resize raw.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 prune b.glb c.glb
npx -y @gltf-transform/cli@4 resample c.glb d.glb
npx -y @gltf-transform/cli@4 meshopt d.glb public/fox.glb --level medium
```

`build.py` puts all clips on the same spot, lifts paws that dip under the floor, joins the two jump clips into
one `leap` and sets the size (0.87 m at the ear tips). It prints the ground speed of each gait; `src/fox.js` uses them.

Clips: idle, stretch, sniff, sit, alert, look, eat, walk, trot, run, sprint, attack, dead, leap.
See one in the game with `?form=fox&pose=side&clip=sit`. `eat`, `sprint`, `attack` and `dead` are not used in play yet.

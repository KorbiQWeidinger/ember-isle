# Golem

`public/golem.glb` is Korbi's own Meshy model "Crystal Stone Golem", downloaded from meshy.ai with its rig and 17 clips.
The untouched download (59 MB) is not in the repository; it is in the project files as
`Meshy_AI_RiggedCrystalGolem_20261222_animated_mixamo_All_animation.glb`.

```sh
python tools/golem/build.py meshy-golem.glb raw.glb     # needs numpy
npx -y @gltf-transform/cli@4 resize raw.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 prune b.glb c.glb
npx -y @gltf-transform/cli@4 resample c.glb d.glb
npx -y @gltf-transform/cli@4 meshopt d.glb public/golem.glb --level medium
```

`build.py` puts the clips on the ground, takes the travel out of walk and run, cuts the roar out of a long shouting scene
and sets his height (3.2 m). It prints the ground speed of his steps and when and where the slam lands; `src/golem.js`
uses them. The glow of the ice and runes is not in the file: `src/golem.js` finds them by their colour.

In play: idle, walk, run, roar, slam. In the file for the fight to come: kick, cast, fallback, fallfront, rise.
Left out, still in the download: turn, spin, shrug, sitting, stage walk, walk to sit.

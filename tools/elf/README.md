# Elf

`public/elf.glb` is Korbi's own Meshy model "Emberleaf Wanderer", downloaded from meshy.ai with its rig and 19 clips.
The untouched download (20.7 MB) is not in the repository; it is in the project files as
`meshy/emberleaf-wanderer-19-clips.glb`.

```sh
python tools/elf/build.py emberleaf-wanderer-19-clips.glb raw.glb     # needs numpy
npx -y @gltf-transform/cli@4 resize raw.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 prune b.glb c.glb
npx -y @gltf-transform/cli@4 resample c.glb d.glb
npx -y @gltf-transform/cli@4 meshopt d.glb public/elf.glb --level medium
```

The download has no standing idle, leap or jump. `build.py` makes them: the idle from the first pose of the backflip,
with breathing, a shift of weight and a look around; the leap from the backflip's take-off and landing with a running
stride in between; the jump the same way, with 0.7 s in the air and then the landing. It also puts every clip on the ground and sets her height (1.65 m). It prints the ground speed of
walk and run; `src/elf.js` uses them.

Clips in play: idle, walk, run, leap, jump. Also in the file, not used yet: backstep, sneakright, backflip, block, guard,
cheer, pushup, rise, knockback, dead, fall, climbup, climbdown, rope, ladder, climbleft, climbright.
See one in the game with `?pose=side&clip=guard`.

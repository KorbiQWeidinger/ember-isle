# Elf

`public/elf.glb` is Korbi's own Meshy model "Elf Adventurer Clean", downloaded from meshy.ai with its rig and 20 clips.
The untouched download (45.7 MB) is not in the repository; it is in the project files as
`Meshy_AI_Elf_Adventurer_Clean_Rigged_20261222_animate (1).glb`.

```sh
python tools/elf/build.py meshy-elf.glb raw.glb     # needs numpy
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

Clips in play: idle, walk, run, leap, jump. Also in the file, not used yet: strut, backstep, sneakback, backflip, cast, sit,
rise, knockback, shock, dead, fall, climbup, climbdown, rope, climbleft, climbright.
See one in the game with `?pose=side&clip=cast`.

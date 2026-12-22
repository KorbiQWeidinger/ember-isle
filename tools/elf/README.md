# Elf

The hero before the present one. Still used: her clips are carried over to the new hero, see `tools/hero/`.

`public/elf.glb` is Korbi's own Meshy model "Emberleaf Wanderer", downloaded from meshy.ai with its rig and 19 clips.
The untouched download (20.7 MB) is not in the repository; it is in the project files as
`meshy/emberleaf-wanderer-19-clips.glb`.

```sh
python tools/elf/build.py emberleaf-wanderer-19-clips.glb wanderer-extra/ raw.glb     # needs numpy
npx -y @gltf-transform/cli@4 resize raw.glb a.glb --width 2048 --height 2048
npx -y @gltf-transform/cli@4 webp a.glb b.glb --quality 88
npx -y @gltf-transform/cli@4 prune b.glb c.glb
npx -y @gltf-transform/cli@4 resample c.glb d.glb
npx -y @gltf-transform/cli@4 meshopt d.glb public/elf.glb --level medium
```

`meshy/wanderer-extra/` in the project files holds four animations made for her through Meshy's API: Idle (0),
Regular_Jump (466), Triple_Combo_Attack (105) and Right_Hand_Sword_Slash (219). Meshy put them on a simpler skeleton
of its own, so `build.py` moves them onto hers. They become `look`, `jump`, `combo` and `slash`.

The download has no standing idle and no leap. `build.py` makes them: the idle from the first pose of the backflip,
with breathing, a shift of weight and a look around; the leap from the backflip's take-off and landing with a running
stride in between; the running jump the same way. It also puts every clip on the ground and sets her height (1.65 m).
It prints the ground speed of walk and run, which `src/elf.js` uses, and how far she would travel in the extras: that
is taken out, because the game moves her.

Clips in play: idle, look, walk, run, leap, jump, runjump, knockback, rise. Not used yet: combo, slash.
Also in the file, not used yet: backstep, sneakright, backflip, block, guard,
cheer, pushup, dead, fall, climbup, climbdown, rope, ladder, climbleft, climbright.
See one in the game with `?pose=side&clip=guard`.

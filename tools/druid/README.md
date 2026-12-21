# Druid → scout, step by step

Source: `druid-rigged.glb` (CC0, grab3d.com; Meshy auto-rig, 24 bones, walk/run clips).

Run in a work folder holding the source as `in.glb`:

    gltf-transform weld in.glb a.glb
    gltf-transform simplify a.glb b.glb --ratio 0.2 --error 0.0005
    gltf-transform resize b.glb c.glb --width 1024 --height 1024
    python prep.py      # arrays from c.glb
    python step1.py     # -> s1.glb (public/druid1.glb)

Step 1: removes the antler crown (pieces near the scalp are pulled onto it and
painted as hair) and the staff (pale and asymmetric parts on her left/back;
its lower end is flattened onto the skirt), drops floating bits, and adds a
hair-coloured skull cap bound to the Head bone to cover gaps.

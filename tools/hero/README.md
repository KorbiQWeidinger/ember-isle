# The heroine: from Meshy to `public/elf.glb`

Made on Meshy from Korbi's concept art. Sources are in the project files under `hero-new/`.
The scripts still have the paths of the machine they ran on (`/tmp/...`, `/mnt/project-files/...`).

1. `head.py`, `reduce.mjs`, `face.py`, `cloth.py`, `put.py`: corrections of the first full-body model. Its head was replaced later.
2. `join/`: sharper pictures of her head (`conv.py`, `up.py`, `strands.py`), and the head model joined to the body; see its README.
3. Meshy's skeleton and six clips: `hero-new/rigged/` (rigged with fingers, Mixamo names).
4. `rig/`, in one folder with those files and `elfraw.glb`, the uncompressed output of `tools/elf/build.py`:
   - `weights.py`: Meshy ties her chin to the neck, so all weights above the belt are redone. The head is one piece. Hair, braids,
     ponytail and tunic get 18 bones of their own, with their end in the extras as `tail`; `src/sway.js` swings them.
     Meshy leaves no jacket and scarf beneath hair, so an under layer is made for when the hair moves away.
     `hemcut.py` finds where the trousers end and the tunic begins, which are one skin in Meshy's model.
   - `clips.py`: her clips, on the ground and on the spot, and those carried over from the hero before her. Prints the pace of
     `walk` and `run` (`WALK_PACE`, `RUN_PACE` in `src/elf.js`). It needs `A.glb`, the output of `assemble.mjs`, for the bones.
   - `assemble.mjs`, `pack.sh`: one file, 2048 pixel textures, compressed. `all.sh` runs everything but the clips.
   - `pose.cjs` (poses of a GLB) and `stage.cjs` (her in the game's own code) render pictures to check.

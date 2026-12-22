# Ember Isle

A free browser game, built for phones first (Three.js + Vite).

**Step 1:** the scout walking around in an empty space.

- **Phone:** drag anywhere to walk, push further to run. A second finger turns and tilts the camera.
  In Safari, Share → *Add to Home Screen* runs it full screen like an app.
- **Desktop:** WASD or the arrow keys, Shift to run, right-drag to turn the camera.
- **Controller (Xbox and similar):** left stick to walk, push further to run; right stick turns and tilts the camera.
  Pair it with the computer or phone, open the game and press any button so the browser notices it.
- **Model check views:** `?pose=front`, `?pose=side`, `?pose=back`, `?pose=three`. Add `?walk` to make her walk in a circle.
  `?at=x,z,facing` starts somewhere else, for example `?at=6,-10.8,197` in front of the cottage.

## Develop

```sh
npm install
npm run dev      # open the printed network URL on your phone (same Wi-Fi)
npm run build    # output in dist/; pushing to main deploys GitHub Pages
```

## Code

- `src/character.js`: loads `public/hero.glb` (the elf hero, about 4 MB), blends her idle, walk and
  run clips by speed, plays one-shot clips (`play("leap")`) and swings her hair, braids and scarf.
- `src/heroLook.js`: how light falls on her skin and hair.
- `src/controls.js`: floating thumb joystick, camera drag and keyboard, combined with the controller.
- `src/gamepad.js`: reads a game controller's sticks and buttons.
- `src/props.js`: list of scenery models with their position and colliders; add new props here.
- `src/cottage.js`: the cottage's chimney smoke and lamp light.
- `src/lantern.js`: the stone lantern's flame, sparks and firelight.
- `src/crystal.js`: the floating crystal's inner fire, its moving rings, embers and light.
- `src/main.js`: scene, lighting, floor, movement and the follow camera.
- `tools/`: how the model is generated from the character sheet (see `tools/README.md`);
  `tools/lantern/`, `tools/cottage/` and `tools/crystal/` build the scenery in Blender.

## Characters

The player is the elf hero from the concept sheet, modelled, textured and animated by the scripts
in `tools/hero` (see `tools/README.md`). Two earlier stand-ins are kept but not loaded:
`public/dragonkin.glb` (CC0, from grab3d.com) and the first scout (`src/scout.js`, `public/scout.glb`).

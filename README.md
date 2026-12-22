# Ember Isle

A free browser game, built for phones first (Three.js + Vite).

**Step 1:** the elf and her fox form walking around in an empty space.

- **Phone:** drag on the left half to walk, push further to run. Drag on the right half to turn and tilt the camera.
  Buttons on the right jump and change form.
  In Safari, Share → *Add to Home Screen* runs it full screen like an app.
- **Desktop:** WASD or the arrow keys, Shift to run, right-drag to turn the camera.
- **Controller (Xbox and similar):** left stick to walk, push further to run; right stick turns and tilts the camera.
  Pair it with the computer or phone, open the game and press any button so the browser notices it.
- **Jump:** press A on a controller, Space, or the arrow button. Works for forms that have a `jump()`, see `src/fox.js`;
  the button is grey while the form has none.
- **Change form:** press Y on a controller, F, or the flame button. You start as the elf;
  the other form is the fox.
- **Controls screen:** Menu on a controller, Esc, or the menu button. The game waits while it is open.
- **Model check views:** `?pose=front`, `?pose=side`, `?pose=back`, `?pose=three`. Add `?walk` to make her walk in a circle.
  `?at=x,z,facing` starts somewhere else, for example `?at=6,-10.8,197` in front of the cottage,
  `?form=fox` to start in the other form, `?clip=sit` to repeat one of that form's clips or `?burn=0.45` to freeze the change.

## Develop

```sh
npm install
npm run dev      # open the printed network URL on your phone (same Wi-Fi)
npm run build    # output in dist/; pushing to main deploys GitHub Pages
```

## Code

- `src/scout.js`: loads `public/scout.glb` (her rigged model, about 1.2 MB) and animates
  walk, run and idle by turning her bones.
- `src/elf.js`: loads `public/elf.glb`, the hero, and blends her clips by speed; prepared by `tools/elf/`.
- `src/fox.js`: loads `public/fox.glb` and blends its clips by speed; prepared by `tools/fox/`.
- `src/transform.js`: holds both forms and plays the burning leap between them.
- `src/controls.js`: floating thumb joystick, camera drag, touch buttons and keyboard, combined with the controller.
- `src/hud.js`, `src/hud.css`: the form crest, touch buttons and controls screen; pictures in `src/ui/`, made by `tools/hud/`.
- `src/gamepad.js`: reads a game controller's sticks and buttons.
- `src/props.js`: list of scenery models with their position and colliders; add new props here.
- `src/cottage.js`: the cottage's chimney smoke and lamp light.
- `src/lantern.js`: the stone lantern's flame, sparks and firelight.
- `src/crystal.js`: the floating crystal's inner fire, its moving rings, embers and light.
- `src/main.js`: scene, lighting, floor, movement and the follow camera.
- `tools/`: how the model is generated from the character sheet (see `tools/README.md`);
  `tools/lantern/`, `tools/cottage/` and `tools/crystal/` build the scenery in Blender;
  `tools/hud/` carves the HUD's buttons and frames.

The first scout (`src/scout.js`, `public/scout.glb`) is kept but not loaded.

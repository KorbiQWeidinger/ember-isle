# Ember Isle

A free browser game, built for phones first (Three.js + Vite).

**Step 1:** walking around a small autumn island.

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

- `src/scout.js`: loads `public/scout.glb` (her rigged model, about 1.2 MB) and animates
  walk, run and idle by turning her bones.
- `src/controls.js`: floating thumb joystick, camera drag and keyboard, combined with the controller.
- `src/gamepad.js`: reads a game controller's sticks and buttons.
- `src/props.js`: list of scenery models with their position and colliders; add new props here.
- `src/cottage.js`: the cottage's chimney smoke and lamp light.
- `src/lantern.js`: the stone lantern's flame, sparks and firelight.
- `src/crystal.js`: the floating crystal's inner fire, its moving rings, embers and light.
- `src/terrain.js`: the island: autumn ground, path, cliffs, grass, stones and leaves. `groundHeight(x, z)`
  and `isOpenGround(x, z, clearance)` tell where new things can stand.
- `src/main.js`: scene, lighting, movement and the follow camera.
- `tools/`: how the model is generated from the character sheet (see `tools/README.md`);
  `tools/lantern/`, `tools/cottage/`, `tools/crystal/` and `tools/terrain/` build the scenery in Blender.

## Temporary character

The game currently uses `public/dragonkin.glb` (CC0, from grab3d.com, rigged with
walk and run clips; decimated to 60k triangles and 1024 px textures with
glTF-Transform) through `src/character.js`. The earlier scout (`src/scout.js`,
`public/scout.glb`) is kept but not loaded.

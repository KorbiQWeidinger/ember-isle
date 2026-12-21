# Ember Isle

A free browser game, built for phones first (Three.js + Vite).

**Step 1:** the scout walking around in an empty space.

- **Phone:** drag anywhere to walk, push further to run. A second finger turns the camera.
  In Safari, Share → *Add to Home Screen* runs it full screen like an app.
- **Desktop:** WASD or the arrow keys, Shift to run, right-drag to turn the camera.
- **Model check views:** `?pose=front`, `?pose=side`, `?pose=back`, `?pose=three`. Add `?walk` to make her walk in a circle.

## Develop

```sh
npm install
npm run dev      # open the printed network URL on your phone (same Wi-Fi)
npm run build    # output in dist/; pushing to main deploys GitHub Pages
```

## Code

- `src/scout.js`: loads `public/scout.glb` (her rigged model, about 1.2 MB) and animates
  walk, run and idle by turning her bones.
- `src/controls.js`: floating thumb joystick, camera drag and keyboard.
- `src/props.js`: list of scenery models with their position and colliders; add new props here.
- `src/lantern.js`, `src/campfire.js`: the flames, sparks and firelight of the stone lantern and the campfire.
- `src/fire.js`: what both fires share (noise, shader material, sparks).
- `src/main.js`: scene, lighting, floor, movement and the follow camera.
- `tools/`: how the model is generated from the character sheet (see `tools/README.md`);
  `tools/lantern/` and `tools/campfire/` build those props in Blender.

## Temporary character

The game currently uses `public/dragonkin.glb` (CC0, from grab3d.com, rigged with
walk and run clips; decimated to 60k triangles and 1024 px textures with
glTF-Transform) through `src/character.js`. The earlier scout (`src/scout.js`,
`public/scout.glb`) is kept but not loaded.

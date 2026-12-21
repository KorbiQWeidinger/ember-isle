# Ember Isle

A free browser game, built for phones first (Three.js + Vite).

**Step 1:** the scout walking around in an empty space.

- **Phone:** drag anywhere to walk, push further to run. A second finger turns and tilts the camera.
  In Safari, Share → *Add to Home Screen* runs it full screen like an app.
- **Desktop:** WASD or the arrow keys, Shift to run, right-drag to turn the camera.
- **Change form:** tap the round fox button, or press Space or F. She leaps, burns away and lands as a fox (and back).
  The fox trots and runs faster than she does.
- **Model check views:** `?pose=front`, `?pose=side`, `?pose=back`, `?pose=three`. Add `?walk` to make her walk in a circle,
  `?form=fox` to start as the fox, `?burn=0.45` to freeze the change at that second,
  or `?at=x,z,facing` to start somewhere else, for example `?at=6,-10.8,197` in front of the cottage.

## Develop

```sh
npm install
npm run dev      # open the printed network URL on your phone (same Wi-Fi)
npm run build    # output in dist/; pushing to main deploys GitHub Pages
```

## Code

- `src/scout.js`: loads `public/scout.glb` (her rigged model, about 1.2 MB) and animates
  walk, run and idle by turning her bones.
- `src/fox.js`: loads `public/fox.glb`, blends its clips by speed and draws the fur as shells.
- `src/transform.js`: holds both forms and plays the burning leap between them (burn line, embers, flames, wisps).
- `src/controls.js`: floating thumb joystick, camera drag and keyboard.
- `src/props.js`: list of scenery models with their position and colliders; add new props here.
- `src/cottage.js`: the cottage's chimney smoke and lamp light.
- `src/lantern.js`: the stone lantern's flame, sparks and firelight.
- `src/main.js`: scene, lighting, floor, movement and the follow camera.
- `tools/`: how the model is generated from the character sheet (see `tools/README.md`);
  `tools/fox/`, `tools/lantern/` and `tools/cottage/` build the fox and the scenery in Blender.

## Temporary character

The game currently uses `public/dragonkin.glb` (CC0, from grab3d.com, rigged with
walk and run clips; decimated to 60k triangles and 1024 px textures with
glTF-Transform) through `src/character.js`. The earlier scout (`src/scout.js`,
`public/scout.glb`) is kept but not loaded.

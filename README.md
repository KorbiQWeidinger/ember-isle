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

- `src/scout.js`: the character, built in code from simple shapes, plus her walk, run and idle animation.
  It is a stand-in until there is a real rigged model. The game only needs an object with
  `root` and `update(dt, speed, turnRate)`, so a GLB with skeletal animations can replace it later.
- `src/controls.js`: floating thumb joystick, camera drag and keyboard.
- `src/main.js`: scene, lighting, floor, movement and the follow camera.

## Generating the real model (Meshy)

The shape-built scout in `src/scout.js` is temporary. `tools/meshy.mjs` sends the three views in
`tools/reference/` (cut from the character sheet) to Meshy's API, rigs the result and downloads
the model and its walk/run animations into `tools/out/`. It needs a session on the
"Ember Isle (Meshy access)" environment with a Meshy API key saved as a network secret for
`api.meshy.ai`. Run it with `NODE_USE_ENV_PROXY=1 node tools/meshy.mjs`.
After that, compress the GLB and load it in place of `createScout()`.

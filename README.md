# Ember Isle — Echoes of the Ancients

A single-island 3D adventure for WebGL 2 browsers. Collect three embers, slash the large guardian and return to the northern gate. Each ember heals you. Defeat returns you to the trail with your progress intact.

Run `npm ci` and `npm run dev` with Node 24. Build with `npm run build`. Serve dist over HTTP. For the smoke test serve dist on localhost port 8000 and run `node test.mjs` with Chromium at /usr/bin/chromium.

## GitHub Pages

Push the source including .github/workflows/pages.yml to main and set Settings → Pages → Source to GitHub Actions. Run the workflow manually if needed. The workflow publishes dist using relative URLs. No server API or player accounts are required.

## Play

Move with WASD, arrows, touch joystick, D-pad or left stick. Slash with Space or A and dash with Shift or B. Open the menu with Escape, Start or ☰. On mobile pair a standard gamepad before opening the game and press a button to activate it. Support varies by browser.

Progress autosaves every 2.5 seconds and on page exit in localStorage. Download a JSON backup from the menu before changing browser or device. Loading replaces current progress. Enemy health persists but enemies return to their starting positions on load.

## Asset gallery

Visit `/assets/` to orbit, zoom and pan across the model lineup. Fox scout is an experimental study. Game fox is the current player. Run `python3 -m http.server 8175 --directory dist` after building, then `node gallery-test.mjs` with Chromium installed.

## License and asset provenance

Original code and procedural models are MIT licensed (see LICENSE). The game and gallery build their meshes, colors and motion in game.js and models.js from geometry and animation math. No third-party model, texture, animation or audio files are bundled. Three.js and its addons are MIT licensed under the notice in public/three-license.txt, copied to the deployed site.

Contributions should document the creator, source URL and redistribution license of any imported asset and include required notices. Only submit material you have the right to redistribute and modify.

# Ember Isle · The Glass Tide

An interactive 3D character study. Tap or click to change between human and fox, drag to turn, or use Space or gamepad A. This scene does not read or overwrite saves from the island prototype. The previous game and gallery are preserved at commit 36c97ca.

Use Node 24, run `npm ci`, then `npm run dev`. Run `npm run build` for static hosting. For the touch smoke test, serve dist with `python3 -m http.server 8175 --directory dist` and run `node test.mjs` with Chromium at /usr/bin/chromium. GitHub Actions deploys main to Pages.

## Story sketch

The lighthouse caught a wave before it could break over the harbor. Each night its keeper burns a memory to keep the water still. Mara, a courier, finds a parcel addressed to a sister she no longer remembers. Her fox form can follow scents left behind by people the island has forgotten.

## Attribution

All character geometry, materials and animation are original procedural work in models.js and game.js under the MIT license. The designs were developed with AI-generated concept art. No external character meshes, textures, music or animations are bundled. Three.js is distributed with its MIT notice in public/three-license.txt. Contributions should include provenance and redistribution terms for any new assets.

## Fox model study

Open `/fox/` to inspect the separate Blender model. Drag to orbit and pinch to zoom. The pose controls move the camera and Pause freezes the idle animation. Reduced motion starts paused.

The MIT-licensed geometry, armature and materials in `public/mara.glb` were made procedurally for this project. Rebuild from the repository root with Blender 4.3.2 using `blender -b -t 4 -P art/fox.py`. Set SAVE_BLEND to an output path to also save a Blender scene. The script replaces public/mara.glb. The browser adds skinned fur in fox/groom.js, the woven collar and simulated cloth ends in fox/scarf.js, and idle movement in fox/view.js. The GLB contains the base coat and idle rig only. The existing transformation page still uses the earlier prototype.

To smoke test the viewer, serve dist on port 8290 and run `node fox-test.mjs`. Screenshots are saved one directory above the repo.

The glade is a static background generated for Ember Isle with OpenAI image generation. The reference picture is not bundled. Lighting, floating pollen, contact shadows and fur are rendered in WebGL. The GLB includes the clasp, while the scarf is created at runtime. Each end uses a fixed 120 Hz constrained chain with gravity, wind and a simplified shoulder boundary. Run `node scarf-test.mjs` to check attachment, finite coordinates and wind response over twelve simulated seconds.

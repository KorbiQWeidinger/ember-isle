# Ember Isle · The Glass Tide

Tap the character, press Space or gamepad A to switch between the auburn scout and the red fox. Drag horizontally to turn. Open `/?form=fox` to start as the fox. The legacy `/fox/` viewer redirects there.

Build with Node 24, `npm ci` and `npm run build`. Serve dist over HTTP. For smoke tests use port 8175, Chromium at /usr/bin/chromium, and run `node test.mjs` for touch controls and `node check.mjs` for turntable captures in /tmp. Pages publishes main.

The character geometry is built at runtime in models.js from cross-sections, with front, back and profile texture projections. The fox leap uses vertex deformation. Texture projections can stretch where the reference views do not cover the model. The older GLB, Blender scripts and scarf simulation are from a different design and are not loaded by the current scene.

## Provenance

Original procedural code is MIT licensed. Three.js is distributed with its notice in public/three-license.txt. Texture sheets scout.png, brush.png and muzzle.png were generated with OpenAI image generation from the player's supplied character reference for this project. The earlier glade background was also AI generated. No rights to third-party source material are claimed. Include creator, provenance, permission and any required attribution for new assets.

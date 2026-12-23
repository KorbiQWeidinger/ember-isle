# Ember Isle

A free browser game, built for phones first (Three.js + Vite).

This is the first try of the game, kept on the branch `game-v1`. `main` starts fresh with an empty page.

**Chapter one, "Frost at the gate":** a golden evening at the edge of the village. The hero walks through the gate to the
last burning ember crystal. It goes out, winter breaks over the island and the golem wakes. When he knocks her down for the
first time she gets up as a fox. Beaten, he kneels, the crystal burns again, the snow draws back
and the ice in him turns to amber. At the very end something with wings passes over her. All of it without a word.

- **Phone:** drag on the left half to walk, push further to run. Drag on the right half to turn and tilt the camera.
  In Safari, Share → *Add to Home Screen* runs it full screen like an app.
- **Desktop:** WASD or the arrow keys, Shift to run, right-drag to turn the camera.
- **Controller (Xbox and similar):** left stick to walk, push further to run; right stick turns and tilts the camera.
  Pair it with the computer or phone, open the game and press any button so the browser notices it.
- **Jump:** press A on a controller, Space, or flick up on the right half of a phone. Works for forms that have a `jump()`, see `src/fox.js`.
- **Change form:** press Y on a controller, F, or hold a thumb still on the right half. You start as the elf;
  the other form is the fox. She only finds it when the golem first knocks her down; `?form=fox` starts with it.
- **Strike:** X on a controller, left click or J, or a short tap on the right half. Keep pressing for a combo; the fourth blow hits twice as hard.
- **Golem:** he sleeps beside the crystal in the clearing beyond the gate and wakes when its fire dies. When he raises his fist, run off the frost or
  jump over the wave, then strike while he catches his breath. At other times his stone turns most of the blow.
  Nothing is shown in numbers: ember cracks spread over him, and frost creeps up on you with each slam you take. Five are too many.
  `?golem=off` leaves him out.
- **Jump into the story:** `?moment=evening`, `dying`, `frost`, `fight`, `thaw` or `free`.
- **Menu:** Menu on a controller, Esc, or a tap with three fingers. The game waits while it is open. It shows her health as ember crystals,
  her stamina (nothing uses it up yet) and four carved stones: push the stick or an arrow key towards one, then A, Enter or Space, or just tap it.
  Down are the controls, left the story; the map and her things are frozen until they exist. B or Esc goes back.
  Nothing is ever drawn over the picture while playing: no buttons, bars or hints.
- **Model check views:** `?pose=front`, `?pose=side`, `?pose=back`, `?pose=three`. Add `?walk` to make her walk in a circle.
  `?at=x,z,facing` starts somewhere else, for example `?at=-4.2,-30,172` in front of the crystal,
  `?form=fox` to start in the other form, `?clip=sit` to repeat one of that form's clips or `?burn=0.45` to freeze the change.

## The asset gallery

The place to look at, try out and refine every model and every fight, on a plain gray floor.

- `/assets` shows the groups, `/assets/<group>` the models in one, six at a time. The search goes through all of them.
- `/assets/<nr>` is one model alone: drag to turn it, wheel or pinch to come closer. If it moves, its movements are listed at the side;
  those under "Not in the game yet" exist in the file but nothing uses them. `?move=<n>` opens it with one of them.
- `/play/<nr>` lets you control a character, with its controls shown at the bottom.
- `/fight/<nr>` asks for an opponent, `/fight/<nr>/vs/<nr>` is the fight. After a defeat it starts again a few seconds later.
- **Getting around:** Esc or B goes back, Q and E or LB and RB turn to the previous and next model (or group), up and down go through the
  movements, A plays and X fights.
- **Add a model:** put it at the end of `src/gallery/catalogue.js`; to replace one, change its line, so that it keeps its number. A new kind of
  character also needs a loader with its movements in `src/gallery/assets.js`, and its file a line in `SIZES` in `src/loading.js`.
- **Make it playable:** give it a body in `src/gallery/fighters.js`. As an opponent it needs what `src/golem.js` or `src/rival.js` offers.

## The story guide

`/story` is the whole story and `/story/1` chapter one as a walkthrough, in a book on a lectern of ice. It is where story and chapters
are written and refined: every word is in `src/story/content.js`, and `tools/story/README.md` says how to add chapters, characters and pictures.

- **Leave:** Esc or B leads back to where she stood in the game (`src/place.js`).
- **Turn pages:** pull a page over, tap its outer edge, use the arrow keys, or A and LB, the stick or the D-pad on a controller.
- **Jump:** tap a line of the contents or a ribbon at the edge; up and down go from chapter to chapter.
- **Look closer:** pinch, two taps, the mouse wheel, Enter or Y.

## Develop

```sh
npm install
npm run dev      # open the printed network URL on your phone (same Wi-Fi)
npm run build    # output in dist/; pushing to main deploys GitHub Pages
```

Pages with an address of their own, such as `/assets` and `/story`, are listed in `vite.config.js`.

## Code

- `src/scout.js`: loads `public/scout.glb` (her rigged model, about 1.2 MB) and animates
  walk, run and idle by turning her bones.
- `src/elf.js`: loads `public/elf.glb`, the hero, and blends her clips by speed; prepared by `tools/hero/`.
- `src/sway.js`: swings her hair, braids and tunic.
- `src/elder.js`: the village elder: blends his clips, turns his face to the hero, calls his staff and holds it, moves his mouth when he talks; `public/elder.glb`
  is prepared by `tools/elder/`. So far he is only in the gallery, and he has no voice yet.
- `src/innkeeper.js`: Ferenc the innkeeper: blends his clips, hangs hammer, spoon and ladle on his belt or puts them in his hand, fights with them, moves his mouth when he talks; `public/innkeeper.glb` and
  `public/props/innkeeper-tools.glb` are prepared as in `tools/innkeeper/`. So far he is only in the gallery, and he has no voice yet.
- `src/staff.js`: his staff, which grows out of embers and burns away again.
- `src/voice.js`: how loud a voice is, which moves the mouth of whoever speaks.
- `src/fox.js`: loads `public/fox.glb` and blends its clips by speed; prepared by `tools/fox/`.
- `src/transform.js`: holds both forms and plays the burning leap between them.
- `src/golem.js`: the first enemy: loads `public/golem.glb` (prepared by `tools/golem/`) and decides what he does.
- `src/kneel.js`: makes the clip in which he goes down on his knee.
- `src/wings.js`: the winged shadow at the end of chapter one, built in code.
- `src/slam.js`: his ground slam: warning frost, wave, ice and dust.
- `src/fight.js`: the player's attacks, wounds, recovery and starting again; forms fight if they have an `attack()`, see `src/elf.js`.
- `src/sword.js`: the hero's ember blade, its grip and the streak behind it.
- `src/tumble.js`: the player's fall and getting up when the wave hits her.
- `src/player.js`, `src/followCamera.js`: how she walks, runs and jumps, and the camera behind her. `src/duel.js`: hitting,
  being knocked down and starting again. The game and the gallery share all three.
- `src/gallery/`: the gallery: `catalogue.js` (what it shows), `assets.js` (how each kind is loaded), `grid.js`, `viewer.js`.
  Its page is `assets/index.html`. `src/studio.js` is the gray floor and its light.
- `src/story/`: the story guide, see `tools/story/README.md`. Its page is `story/index.html`.
- `src/controls.js`: floating thumb joystick, camera drag, touch gestures and keyboard, combined with the controller.
- `src/menu/`: the menu. `menu.js` opens it and moves through it, `stage.js` is its 3D scene, `backdrop.js` the blurred world behind it,
  `controls-page.js` the page with the controls. The things on the stones are prepared by `tools/menu/`.
- `src/look.css`: colours and type of everything around the game. `src/keys.js`: pictures of keys, buttons and gestures, made by `tools/controls-screen/`.
- `src/gamepad.js`: reads a game controller's sticks and buttons.
- `src/props.js`: list of scenery models with their position and colliders; add new props here.
- `src/layout.js`: where everything is: start, gate, paths, clearing, crystal, golem.
- `src/chapter.js`: chapter one, moment by moment.
- `src/winter.js`: snow, rime and ice on everything, spreading from the crystal and thawing again; falling snow.
- `src/sky.js`: sky, mountains, fog and sun, from golden evening to deep winter.
- `src/terrain.js`: the ground, its paths, grass, ferns, mushrooms and leaves (prepared by `tools/ground/`), and the edge of the walkable land. `src/shadowEdge.js` softens shadows at their border.
- `src/scenery.js`: where trees, rocks, ice, gate and walls stand (`public/world.glb`, prepared by `tools/world/`), drawn in levels of detail.
- `src/trees.js`: the material of the trees: wind, light, snow (`public/trees.glb`, prepared by `tools/trees/`).
- Most of these models are free ones (CC0) from Meshy's community; the READMEs in `tools/` list every source and author.
- `src/loading.js`, `src/loading.css`: downloads models; the crystal on the loading screen lights up as they arrive.
- `src/cottage.js`: the cottage's chimney smoke and lamp light.
- `src/lantern.js`: the stone lantern's flame, sparks and firelight.
- `src/crystal.js`: the floating crystal's inner fire, its moving rings, embers and light.
- `src/audio.js`: the way out for music and sounds; starts them after the first click, tap or key press.
- `src/music.js`: the moods "calm", "frost", "fight" and "warm", their tracks in `public/music/` and how they blend.
- `src/main.js`: puts it all together: movement, follow camera and the drawing loop.
- `tools/`: how the model is generated from the character sheet (see `tools/README.md`);
  `tools/lantern/`, `tools/cottage/` and `tools/crystal/` build the scenery in Blender;
  `tools/music/` cuts songs into loops;
  `tools/story/` takes the pictures for the guide;
  `tools/controls-screen/` carves the pictures of the controls;
  `tools/menu/` prepares the things in the menu.

The first scout (`src/scout.js`, `public/scout.glb`) is kept but not loaded.

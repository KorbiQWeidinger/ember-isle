# The opening: woods and town

Start at `/` (also reachable from `/town/`). The story, its scenes and its 116 lines are Korbi's to approve; names are working names.
Rules: no text and no controls on the screen, nobody chooses an answer. People speak when she comes close, she answers by herself, and she may walk away at any time.

## The place (`src/town/plan.js`)

She wakes up at home, north-east of the square with the ember crystal (0, -2). The main street leads from there south to the one gate (0, 30) and the woods. Around it: inn (west), forge (east), workshop (north-west), her home (north-east). The mountains stand behind the square. All walkable ground is flat at y = 0.

## Houses are put together from one kit (`src/town/kit.js`)

A house is a line of letters: `front: "WWdW"` is window, window, door, window. A wall piece is 2.5 m wide and 2.7 m high, every body is two pieces deep. Pieces: `wall`, `wall-window`, `wall-door`, `wall-open`, `door` (hinge at x = 0), `roof` (one slope, from the ridge down), `gable`, `chimney`, `floor`. Origin: middle of the foot, outside to +z. The pieces come from Meshy's sheets (`public/town/*.glb`), each with lighter versions for further away.
Every house with a door can be entered, through a short dark moment (`pass` in `main.js`, `crossing` in `kit.js`). From outside a house is always whole. In a room only that room is drawn: everything out of doors is on a layer the camera then doesn't see, and the camera looks in from the front, where the light falls in at the door. During the attack the doors are shut (`houses.shut`). The forge is open and has no room.

## What happens (`src/town/story.js`)

One routine per chapter: `wake` (three knocks out of an old evening, her bed, Halvard, the first step out of the door), `town` (free, until she has listened to five people), `feast`, `attack`, `doors`, `ember`, `morning`. Walking out of the gate at the end opens the final fight as a new page, which also gives the phone all memory back.
`/?at=ember` begins with that chapter. When the cold wins, `attack`, `doors` and `ember` start again.
The wolves (`src/town/wolves.js`) are enemies like those of the final fight; at most two jump at the same time, and a beaten one thaws and runs away. The first six never leave her a way out in `ember`: there she is meant to nearly freeze before the crystal helps her.

## The people (`src/town/people.js`)

Three sheets with three people each and one each for the smith's son and Ferenc (with Berta's pole), one shared set of pictures per sheet, movements named `who|movement`. The extra townspeople in `plan.js` borrow a body (`model`). Everybody in the town wears the same red and orange: `tools/town/ember.py` recolours only the cloth of Meshy's pictures, `sheet.py` calls it.

Everybody talks when she comes near (`talk`), and has a word for her when she comes back later (`again`). `small` people don't count for the evening to come.
`memory` in the story: when Ferenc has spoken and she stands at the table in the inn, she remembers the evening three years ago when four friends sat there.
Lines without ElevenLabs recordings keep their scene timing and remain silent.

## From a sheet of Meshy's to the game (`tools/town/`)

1. `split.py <sheet>`: the big model into its separate pieces. 2. `sheet.py <sheet>`: fewer triangles, one shared set of pictures, sizes in metres.
3. People: Meshy's skeleton (`rigging create` with the mixamo template), then `people.py <sheet>` carries movements over from characters that have them (`plain.mjs` unpacks those for Blender). The wolf: `wolf.py`.
4. `gltf-transform meshopt --level medium` into `public/town/`, and an entry in `assets/town.json`. Look at the result: `pieces.cjs`, `moves.cjs`.

## Walking and menu

The same as in the final fight, one version of each: `src/boss/player.js`, `BEHIND` in `src/boss/camera.js`, `src/menu/` (`page.js` puts the markup into both pages). In the town she starts with four lumps of ice in the menu; the sword thaws when Kol gives it to her. While the menu is open the houses' pictures leave the graphics card (`stock.rest("town")`).

## Heights

Everything is reckoned on flat ground: positions, blows and jumps count y from the ground (y = 0). Only drawing adds the height, `place.floor(x, z)`: the bodies in `player.js`, `foe.js` and `people.js`, the camera, and `fx.pieces` (`fixed: true` for what is already a point in the world). So the final fight, which is flat, is the same code.
`src/town/levels.js` holds the ledges and stairs of the coming gorge, not used by the game yet; `node tools/town/levels.mjs` checks that everything can be reached and prints a map.

## Trying it out

`node tools/town/look.cjs <folder> <views>` takes pictures without a graphics card; see the top of the file.

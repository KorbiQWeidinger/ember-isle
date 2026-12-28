# The opening: woods and town

At `/town/`, behind Start on the [start screen](start-screen.md). The story, its scenes and its 116 lines are Korbi's to approve; names are working names.
Rules: no text and no controls on the screen, nobody chooses an answer. People speak when she comes close, she answers by herself, and she may walk away at any time.

## The place (`src/town/plan.js`, `levels.js`, `gorge.js`)

A hamlet of six houses in a small gorge, on ledges at different heights. In the middle the round square with the ember crystal (0, -0.6), under which the stream runs. From it stairs go to the inn (west), the lantern maker's tower (north), the forge (north-east) and on to the elder's hall, the highest house, where she wakes up; to the mill (east); and down to the yard with the turf cottage and the one gate (-5, 20.6).
`levels.js` holds the ledges, the stairs and the stream, and what follows from them: how high the ground is (`floorAt`), where it ends (`offGround`), the slopes (`landAt`), the way over the stairs (`nextTo`; people and wolves use it as `place.next`). `gorge.js` puts Meshy's cliffs, stairs, fences, cobbles, turf and water where these say. `plan.js` says who and what stands where.
After changing any of them: `node tools/town/levels.mjs`. It checks that every ledge and door can be reached and that nothing hangs over an edge, and prints a map.

The slopes around it are steps of rock (`planCrags` in `gorge.js`) with dense woods (`woods.js`) that keep away from the ledges, so that the camera behind her has room. The plaza lies twice, the second one turned and a little lower, so that its gaps show stones and no pit. `POST` in `plan.js` is the size of the lamp posts and what hangs on them.

## Houses (`src/town/kit.js`)

From outside each house is one model of Meshy's (`HOUSES`). Behind its door lies a room, far away (x > 300, level ground), put together from one kit (`ROOMS`): `front: "WWdW"` is window, window, door, window. A wall piece is 2.5 m wide and 2.7 m high, every room is two pieces deep. In the story `house.toWorld` is a place in the room, `house.front` one before the house.
Every house with a door can be entered, through a short dark moment (`pass` in `main.js`, `crossing` in `kit.js`). In a room only that room is drawn: everything out of doors is on a layer the camera then doesn't see, and the camera looks in from the front, where the light falls in at the door. During the attack the doors are shut (`houses.shut`). The forge is open and has no room. The furniture of a room is in `FURNITURE`; what belongs to one house only comes from the sheet `rooms`. Its pictures and those of the walls are the set `rooms` in the stock, which goes away when the wolves come.
The hall has a second room, the `loft`: Ylvi's bedroom. `INNER` holds the doors between two rooms. It has a front wall, a ceiling and a sun of its own for the camera that flies in (`closes`, `sun`, `houses.closed`).

## What happens (`src/town/story.js`)

One routine per chapter: `dawn` (the opening, [cinematics.md](cinematics.md)), `wake` (three knocks out of an old evening, her bed, Halvard, the first step out of the door), `town` (free, until she has listened to five people and remembered at the inn, or a while without the inn), `feast`, `attack`, `doors`, `ember`, `morning`. Walking out of the gate at the end opens the final fight as a new page, which also gives the phone all memory back.
`/town/?at=ember` begins with that chapter. When the cold wins, `attack`, `doors` and `ember` start again.
The wolves (`src/town/wolves.js`) are enemies like those of the final fight; at most two jump at the same time, and a beaten one thaws and runs away. The first six never leave her a way out in `ember`: there she is meant to nearly freeze before the crystal helps her.

## The cats (`src/town/cats.js`)

One model with joints and four movements (idle, walk, sit, sleep), as many cats as `CATS` in `plan.js` names, each in its own `coat`: black and white with green eyes, or cream. Meshy's colours are those of a fox, which Ylvi is, so no cat keeps them. Korbi: "sleeping should be a rigged pose and we should use that one cat model and do color variations". They live by themselves until the feast begins; a sequence may lead one (`way`).

## The people (`src/town/people.js`)

Three sheets with three people each and one each for the smith's son and Ferenc (with Berta's pole), one shared set of pictures per sheet, movements named `who|movement`. The extra townspeople in `plan.js` borrow a body (`model`). Everybody in the town wears the same red and orange: `tools/town/ember.py` recolours only the cloth of Meshy's pictures, `sheet.py` calls it.

Everybody talks when she comes near (`talk`), and has a word for her when she comes back later (`again`). `small` people don't count for the evening to come.
`memory` in the story: when Ferenc has spoken and she stands at the table in the inn, she remembers the evening three years ago when four friends sat there.
Lines without ElevenLabs recordings keep their scene timing and remain silent.

## From a sheet of Meshy's to the game (`tools/town/`)

1. `split.py <sheet>`: the big model into its separate pieces. 2. `sheet.py <sheet>`: fewer triangles, one shared set of pictures, sizes in metres.
3. People: Meshy's skeleton (`rigging create` with the mixamo template), then `people.py <sheet>` carries movements over from characters that have them (`plain.mjs` unpacks those for Blender). The wolf: `wolf.py`.
4. `smaller.py` for the pictures of what a phone has to hold all the time, then `gltf-transform meshopt --level medium` into `public/town/`, and an entry in `assets/town.json`. Look at the result: `pieces.cjs`, for the pieces and for the movements.

## Walking and menu

The same as in the final fight, one version of each: `src/core/play.js` runs both, with `src/boss/player.js`, `src/core/camera.js` and `src/menu/`. `src/town/main.js` only says what is the town's own: `part` there. In the town she starts with four lumps of ice in the menu; the sword thaws when Kol gives it to her. While the menu is open the houses' pictures leave the graphics card (`rests` in `main.js`).

## Heights

Everything is reckoned on flat ground: positions, blows and jumps count y from the ground (y = 0). Only drawing adds the height, `place.floor(x, z)`: the bodies in `player.js`, `foe.js` and `people.js`, the camera, and `fx.pieces` (`fixed: true` for what is already a point in the world). So the final fight, which is flat, is the same code.
The camera rises where the ground rises behind her (`rise` in `src/core/camera.js`), so that it does not end up in a flight of stairs.

## Trying it out

`node tools/town/look.cjs <folder> <views>` takes pictures without a graphics card; see the top of the file.

## What keeps it fast

One picture took about 15 to 19 ms on an M4 Pro at 2880 × 1800 (final fight 15), and takes 4 to 5 since PR 94. Town and fight share all of it:

- `core/still.js`: shadows of what stands still are drawn once (`stands: true` in `light.shade`), only people and wolves are drawn anew. `createSky` reckons while loading how much sky each corner sees. Lamps that are out or far away cost nothing.
- `core/detail.js`: `strew` draws only those copies the camera sees, coarser from afar. People and dragons get coarser levels with their seams kept, or their skin tears. Moving water gets none.
- `core/finish.js`: the glow is made from ever smaller pictures.
- `stage.load` draws Meshy's closed models from outside only. Skinned ones keep both sides, for clothes.
- `core/walk.js`: what stands still has no speed, which Babylon's character controller asked for hundreds of times for each wolf.

## What stays in the browser
GitHub Pages marks every file as new with each deploy. So `src/core/files.js`, through which every model, picture, sound and list is fetched, keeps each file under a sign of its content (`tools/assets/signs.mjs` hands the signs to the build): after an update only what has changed comes over the net. Previews share the store with the live site. Once the game runs and everything later has been fetched, `tidy()` throws away what this version no longer has. The dev server keeps nothing. The code itself is left to the browser. Whoever fetches something new does it with `fetchFile()`.

## What a page waits for

Every model comes in two files, `cat.shape.glb` and `cat.pictures.glb`: nobody makes or keeps them, `tools/assets/split.mjs` does it during the build and the dev server when asked. Three quarters of a page are pictures, and most of those belong to later chapters. So all shapes are loaded, but only the pictures whose set is wanted: a page says that at its beginning with `stock.expect()` (`SCENERY` in both `main.js`). The set `SOON` follows first of all once somebody plays, then all others. Voices and sounds in the same way: `HEARD` in `src/town/main.js` says which ones a chapter begins with. **A new model with pictures nobody sees at the beginning gets a set**, or everybody waits for it.

## Phones

A phone throws a page away that holds too much. On touch screens every model and picture comes as a file of its own, `cat.phone.shape.glb` instead of `cat.shape.glb`: pictures at 1024 (normal maps at 512) that stay packed on the graphics card too (ASTC, about an eighth of the room). Nobody makes or keeps these files: `tools/assets/phone.mjs` makes them from `public/` during the build, and the dev server when asked. A new model needs nothing. A new picture that lies on a model like its own (`stage.skin`) belongs into a folder `characters/`, or into `SKIN` there. A phone that cannot read them gets the ordinary files. A page hands its graphics memory back when it is left. The start screen and the town are there together, so what the town does not need at once comes later: the set `props` (healer's garden, morning things, cats) and `night` (nightclothes), hidden until their pictures are there. Pictures come in the order in which their sets were asked for; the opening asks for those of the village from second 22.6 on (`fetch` in `dawn.js`), or a slow phone would show Ylvi's window before its pictures. The picture follows the size of the canvas, not of the window: an iPhone tells the window too early when it is turned. Sounds take twenty times the room when they are unpacked: spoken lines and the sounds of the sequences stay packed (`loadLine` in `src/boss/sound.js`) until they are said or played, or until `unpack` is called ahead of them. A picture with a set of its own is only fetched when its set is needed, or once somebody plays. `node tools/check/phone.cjs` checks proportions, unpacked sounds and graphics memory of all pages, and nothing goes live without it.

To measure: open `?inspect&at=town` on a Mac, set the size, call `town.draw()` 30 times and read one pixel. That waits for the graphics card. A hidden tab gives wrong numbers.

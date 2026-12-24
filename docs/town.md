# The opening: woods and town

Page `/town/`. The story, its scenes and its 80 or so lines are Korbi's to approve; names are working names.
Rules: no text and no controls on the screen, nobody chooses an answer. People speak when she comes close, she answers by herself, and she may walk away at any time.

## The place (`src/town/plan.js`)

She comes from the woods in the south, down the path to the one gate (0, 30), through the main street to the square with the ember crystal (0, -2). Around it: inn (west), forge (east), workshop (north-west), her home (north-east). The mountains stand behind the square. All walkable ground is flat at y = 0.

## Houses are put together from one kit (`src/town/kit.js`)

A house is a line of letters: `front: "WWdW"` is window, window, door, window. A wall piece is 2.5 m wide and 2.7 m high, every body is two pieces deep. Pieces: `wall`, `wall-window`, `wall-door`, `wall-open`, `door` (hinge at x = 0), `roof` (one slope, from the ridge down), `gable`, `chimney`, `floor`. Origin: middle of the foot, outside to +z. The real pieces replace the grey boxes of `standInKit()` under the same names and sizes.
Every house can be entered. While she is inside, its roof, upper floor and front are not drawn and the camera looks in from the front.

## What happens (`src/town/story.js`)

One routine per chapter: `woods`, `town` (free, until she has listened to five people), `feast`, `attack`, `doors`, `ember`, `morning`. Walking out of the gate at the end opens the final fight as a new page, which also gives the phone all memory back.
`/town/?at=ember` begins with that chapter. When the cold wins, `attack`, `doors` and `ember` start again.
The wolves (`src/town/wolves.js`) are enemies like those of the final fight; at most two jump at the same time, and a beaten one thaws and runs away. The first six never leave her a way out in `ember`: there she is meant to nearly freeze before the crystal helps her.

## Stand-ins

`public/town/standin/`: trees, stones, grass, ground and two people of the first game. Houses, wall, gate, crystal and everybody without a model are simple shapes. The browser's own voice reads the lines until they are recorded (`src/town/talk.js`).

## Trying it out

`node tools/town/look.cjs <folder> <views>` takes pictures without a graphics card; see the top of the file.

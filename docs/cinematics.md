# Sequences

Korbi directs the story, one numbered sequence at a time. A sequence is a file of data, such as `src/town/SC001.js`; `src/core/cinema.js` plays it, and the place that shows it says what its events mean (`src/town/dawn.js` for SC001, `src/town/morning.js` for SC002). Nothing in a sequence is invented here: no lines, no people, no meaning.

## The fields

All times are seconds of the sequence, places are metres in the world.

| Field | What it is |
| --- | --- |
| `id`, `from`, `length` | Name, the first second with a picture, the end |
| `music`, `volume`, `fade` | One recording. It is the clock: the picture follows it |
| `camera` | Moves `{ from, to, ride, lag, path: [{ t, from, at, fov, rest, tall }] }`. Where two overlap, one goes over into the other, so there is no cut. `ride`: told from somebody who moves, or, if the ride has `into`, in the measures of a room that is seen somewhere else. `tall`: what differs on an upright screen |
| `focus` | Where the light and the most detail are |
| `sounds` | `{ t, name, at, volume, rate }` from `src/<place>/<id>/<name>.mp3` |
| `events` | `{ t, do, value }`: once, at that second |
| `tracks` | `{ from, to, do, soft }`: runs from 0 to 1 |
| `lines` | `{ t, id, text }`, ids like `SC001_YLVI_001`, recorded beforehand. Subtitles are off until somebody turns them on in the menu, on the page with the controls |
| `people`, `cats` | Who goes where: `{ way: [{ t, at: [x, z], rest }], face: [[t, x, z]] }`, played by `morning.js` |
| `cut` | From this second on the camera is in the room itself, before that it looks in through the window |
| `skips` | `false`: cannot be skipped |

Everything an event leaves behind also happens when it is skipped. Holding the button for 0.7 s skips; so does Escape or Menu.

## Rules

- One calm sound at a time, the music above all (Korbi on the first version: "too many overlapping noises").
- Hands hold what is carried and let go only when it lies (`src/core/reach.js`: `createHold` brings palm, wrist and fingers to a thing, `createSteps` takes real steps in any direction). Feet are measured, not guessed: `STANDS` in `src/core/dawnwing.js` is the soles, not the tail.
- Look at every sequence wide and upright.

## Sequence 001, The Dawnwing and the Morning Bell

To 5.2 s the flight's dive, then out of the clouds close to the town (Korbi, 2026-12-28: not so high that one sees the empty land around it). The name is not shown again, the start screen has just had it. The theme was cut by the same 6.7 s, where its melody repeats itself (project files, aythra/scripts/theme-short.py). `src/town/gate.js` holds gate, bar, tower, bell and rope, and stays in the game; everything else of `dawn.js` is gone when the sequence ends. SC002 goes on from its last picture.

## Sequence 002, A Village Awakens

One shot from the gate to Ylvi's bedroom. `morning.js` leads people of the town along their ways and gives them things to hold (`grips`, `carries`, `waters`); in the end everybody is again as the game knows them. Things of the sheet `morning-props` exist only here; herbs, pots, curtains and the cats stay in the town.

- **Rooms behind windows.** The healer's workroom and the bedroom are the pieces of the real rooms, a little smaller, behind Meshy's window frame; a shader shows only what one sees through its opening. At `cut` the camera is in the real room at the same spot, so nobody sees the change. The curtains (`curtained` in `kit.js`) make way for it.
- **Waking up.** `rests` in `morning.js` puts her hips and feet where they belong and reckons the rest. She wears her nightclothes (`game.dress`) until she gets dressed in SC003. Never less than nightshirt and long trousers.
- **After it** the chapter `first` begins at once (SC003): she stands beside her bed, and the light of the morning becomes day within 90 s (`place.dawn`). The old waking up (`wake`) is still there for `/town/?at=wake`.

By hand: `/town/?at=dawn` plays both, `/town/?inspect&at=dawn` waits for `town.step(1 / 30)` and `town.draw()`; `town.cinema.time` is the second.

## Sequence 003, The First Morning

The first one that is played. `src/town/SC003.js` holds the words, the places and the kinds of line, `src/town/first.js` what happens with them. It is the chapter `first`; when Oruun has smiled, the chapter `town` goes on.

- **Three kinds of voice**, `KINDS` in `src/core/voice.js`: `SPOKEN_DIALOGUE` moves lips and goes before all else, `ENVIRONMENTAL_VOICE`, and `INNER_THOUGHT`, which is heard close by in the middle while the world grows quieter, never talks over anybody and leaves lips and hands alone. A new kind is one line there.
- **What she can look at** are the `sights`. One whose `piece` is not in the room (`FURNITURE.loft` in `plan.js`) does not exist: put Meshy's piece there and its thought is there too. `src/core/spots.js` lights up the nearest one and shows its key.
- **Her clothes** hang on `clothes-rack`; `rack-empty` takes its place while she wears them (`hang` in `src/town/main.js`, in every chapter). The menu has a page for them (`src/items/clothes.js`).
- **The map, the drawing and the portrait** are flat pictures from Meshy, `PAPERS` in `src/town/main.js`.
- **Oruun calls** after 9.5 s, or at once when she goes to the stairs; a thought may end first. His voice comes from there, duller the further away she is.
- **What is kept**: `marks` in `src/progress.js`: `cinematic`, `control`, `called`, `dressed`, `taught`, `thoughts`, `task`, `down`, `arrived`, `greeted`.
- **The view out of the window** is a picture of our own village in the opening, `public/town/morning.webp`. When the village changes much, take it again.
- **Oruun's smile** is `src/town/smile.js`: his face has no joints, so a shader moves the points around mouth and brows.

By hand: `/town/?at=first`. `node tools/town/first.cjs` plays it in ten orders, with loading the page again, skipping and subtitles, and says what went wrong; `inspect&keep` keeps progress as in the real game.

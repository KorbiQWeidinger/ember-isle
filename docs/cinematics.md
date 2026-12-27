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
| `lines` | `{ t, id, text }`, ids like `SC001_YLVI_001`, recorded beforehand. Subtitles are off unless `localStorage["aythra-subtitles"]` is `on` |
| `people`, `cats` | Who goes where: `{ way: [{ t, at: [x, z], rest }], face: [[t, x, z]] }`, played by `morning.js` |
| `cut` | From this second on the camera is in the room itself, before that it looks in through the window |
| `skips` | `false`: cannot be skipped |

Everything an event leaves behind also happens when it is skipped. Holding the button for 0.7 s skips; so does Escape or Menu.

## Rules

- One calm sound at a time, the music above all (Korbi on the first version: "too many overlapping noises").
- Hands hold what is carried and let go only when it lies (`src/core/reach.js`: `createHold` brings palm, wrist and fingers to a thing, `createSteps` takes real steps in any direction). Feet are measured, not guessed: `STANDS` in `src/core/dawnwing.js` is the soles, not the tail.
- Look at every sequence wide and upright.

## Sequence 001, The Dawnwing and the Morning Bell

To 5.2 s the flight's dive, then the valley. `src/town/gate.js` holds gate, bar, tower, bell and rope, and stays in the game; everything else of `dawn.js` is gone when the sequence ends. SC002 goes on from its last picture.

## Sequence 002, A Village Awakens

One shot from the gate to Ylvi's bedroom. `morning.js` leads people of the town along their ways and gives them things to hold (`grips`, `carries`, `waters`); in the end everybody is again as the game knows them. Things of the sheet `morning-props` exist only here; herbs, pots, curtains and the cats stay in the town.

- **Rooms behind windows.** The healer's workroom and the bedroom are the pieces of the real rooms, a little smaller, behind Meshy's window frame; a shader shows only what one sees through its opening. At `cut` the camera is in the real room at the same spot, so nobody sees the change. The curtains (`curtained` in `kit.js`) make way for it.
- **Waking up.** `rests` in `morning.js` puts her hips and feet where they belong and reckons the rest. She wears her nightclothes (`game.dress`) until she walks out of her room, then day clothes. Never less than nightshirt and long trousers.
- **After it** the chapter `town` begins at once: she stands beside her bed, and the light of the morning becomes day within 90 s (`place.dawn`). The old waking up (`wake`) is still there for `/town/?at=wake`.

By hand: `/town/?at=dawn` plays both, `/town/?inspect&at=dawn` waits for `town.step(1 / 30)` and `town.draw()`; `town.cinema.time` is the second.

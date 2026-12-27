# Sequences

Korbi directs the story, one numbered sequence at a time. A sequence is a file of data, such as `src/town/SC001.js`; `src/core/cinema.js` plays it, and the place that shows it says what its events mean (`src/town/dawn.js` for SC001). Nothing in a sequence is invented here: no lines, no people, no meaning.

## The fields

All times are seconds of the sequence, places are metres in the world.

| Field | What it is |
| --- | --- |
| `id`, `from`, `length` | Name, the first second with a picture, the end |
| `checkpoint` | The chapter that follows, also for whoever skips |
| `music`, `volume`, `fade` | One recording. It is the clock: the picture follows it |
| `camera` | Moves `{ from, to, ride, lag, path: [{ t, from, at, fov, rest, tall }] }`. Where two overlap, one goes over into the other, so there is no cut. `ride`: told from somebody who moves. `tall`: what differs on an upright screen |
| `focus` | Where the light and the most detail are |
| `sounds` | `{ t, name, at, volume, rate }` from `src/<place>/<id>/<name>.mp3` |
| `events` | `{ t, do, value }`: once, at that second |
| `tracks` | `{ from, to, do, soft }`: runs from 0 to 1 |
| `lines` | `{ t, id, text }`, ids like `SC001_YLVI_001`, recorded beforehand. Subtitles are off unless `localStorage["aythra-subtitles"]` is `on` |
| `skips` | `false`: cannot be skipped |

Everything an event leaves behind also happens when it is skipped. Holding the button for 0.7 s skips; so does Escape or Menu.

## Rules

- One calm sound at a time, the music above all (Korbi on the first version: "too many overlapping noises").
- Hands hold what is carried and let go only when it lies (`src/core/reach.js`: `createHold` brings palm, wrist and fingers to a thing, `createSteps` takes real steps in any direction). Feet are measured, not guessed: `STANDS` in `src/core/dawnwing.js` is the soles, not the tail.
- Look at every sequence wide and upright.

## Sequence 001, The Dawnwing and the Morning Bell

To 5.2 s the flight's dive, then the valley. `src/town/gate.js` holds gate, bar, tower, bell and rope, and stays in the game; everything else of `dawn.js` is gone when the sequence ends. It ends in sunlight in the open gate; until Korbi's next sequence the old waking up follows.

By hand: `/town/?at=dawn` plays it, `/town/?inspect&at=dawn` waits for `town.step(1 / 30)` and `town.draw()`; `town.cinema.time` is the second.

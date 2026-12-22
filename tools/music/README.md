# Music

`sketch.py` plays the four moods of chapter one with simulated instruments (needs numpy and ffmpeg).
They are sketches: they show the mood, the theme and the blending until better recordings replace them.

To replace a track, put the new file at `public/music/<mood>.mp3` and set its line in `src/music.js`:

- It rings out after a last full bar: `loop` is the second at which that bar ends.
- It plays at full strength up to its end: leave `loop` out and set `lap`, for example `lap: 3`, to blend the end into the start.

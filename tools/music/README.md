# Music

`sketch.py` plays the four moods of chapter one with simulated instruments (needs numpy and ffmpeg).
They are sketches: they show the mood, the theme and the blending until better recordings replace them.

`calm.mp3` is no sketch any more: made with ElevenMusic on the free plan
([the song](https://elevenmusic.io/tracks/XDUpzGTUG7bfAzr5)). Its terms ask for the credit "Made with ElevenMusic",
which stands on the controls screen. The loop is 24 bars at 70 BPM:

    tools/music/cut.sh song.wav calm 1.714 82.286 1.714 -21

`cut.sh` does the same for the next songs; put their `loop` and `lap` into `src/music.js`.

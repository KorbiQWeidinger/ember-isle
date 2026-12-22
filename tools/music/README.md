# Music

The songs are made with [ElevenMusic](https://elevenmusic.io) on the free plan. Its terms ask for the credit
"Made with ElevenMusic", which stands on the controls screen. All four are in D at 70 BPM (a bar is 3.4286 s),
so they blend into each other. `cut.sh` cuts a loop out of each and sets its loudness (needs ffmpeg and bc):

    cut.sh calm.wav  calm  1.714 82.286 1.714 -21   # https://elevenmusic.io/tracks/XDUpzGTUG7bfAzr5
    cut.sh frost.wav frost 45.0  27.429 1.714 -24   # https://elevenmusic.io/tracks/4AAikAg8owPskdZM
    cut.sh fight.wav fight 26.97 54.857 0.429 -17   # https://elevenmusic.io/tracks/6GqfQVkmjQ6mhk7-
    cut.sh warm.wav  warm  44.86 34.286 1.714 -19   # https://elevenmusic.io/tracks/-LlEieOPzof0IzEs

The songs for frost and fight open with the calm tune, their loops begin where they leave it.
Put the loop and lap of a new song into `src/music.js`.

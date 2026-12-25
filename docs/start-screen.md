# The start screen

At `/` (`src/title/`). The heroine stands in the temple's court, the dragon behind her, evening over the mountains. All of it is loaded from the final fight's models and pictures; nothing is made for this screen alone. What stands near the gate is behind the camera and is not fetched (`BEHIND`).

- **Start** begins with the waking up at `/town/`. **Continue** is only there when a chapter has been kept, and is then chosen first. A Start by mistake costs nothing: the kept chapter stays until she is awake. When one is chosen the dragon roars and the next page opens, which gives a phone all its memory back.
- Controller: stick or cross, A. Keyboard: arrows or W and S, Enter or Space. Mouse and touch: the words themselves.
- `src/progress.js` keeps the page and the chapter in the browser, nothing else: whoever continues begins that chapter again. The town and the fight report their chapter in every step. The end of the fight forgets it.
- `/town/` and `/fight/` without `?at=` also go on at the kept chapter, so loading the page again loses nothing. `?at=` wins, `?inspect` ignores it.
- Old links such as `/?at=ember` lead on to `/town/`.

`VIEWS` in `main.js` holds the camera for wide and high screens, `HERO` and `DRAGON` where they stand. Pictures without a graphics card: `node tools/title/look.cjs <folder> '[{"name":"wide"}]'`.

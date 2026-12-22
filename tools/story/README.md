# The guide at /story

The book is `src/story/`: `content.js` holds every word and the order of the pages, `pages.js` prints them, `book.js`
bends the paper, `cover.js` puts the seal of the game on the binding, `lectern.js` sets up the altar (both are models from `tools/world/`), `sounds.js` the paper sounds and `main.js` the flight to it and the controls.

**To change the story** edit `src/story/content.js`; how it works is explained at its top. A new chapter gets its tab, its line in
the contents and its address `/story/<n>` by itself. In development the browser's console says when a page is too long.

Pictures are `public/story/<name>.webp`:

- `node tools/story/pictures.cjs [names]` takes pictures in the game: `village` (the map from above), `gate`, `hero` and so on.
- `python3 tools/story/island.py public/story/island.webp` draws the map of the island.
- `step-01` to `step-12` are frames of films of chapter one.
- `brenna`, `halvard`, `kol`, `golem` and `ember` are cut from Korbi's concept art.
- `dragon`, `witch`, `caves`, `temple`, `climb` and `spring` are paintings made with Meshy (text to image, 9 credits each).

`public/music/story.mp3` is an ElevenMusic song made for the book ("Blue Dusk Clearing", D, 70 BPM), a little compressed and set to
-23 LUFS. Its credit is on the contents page.

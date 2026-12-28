# The start screen, and the sky between the pages

There is one sky (`src/sky/`): the Dawnwing flies above the clouds at sunrise. At `/` it is the picture behind the words, and while any page loads it lies over that page (`src/core/page/loading.html`). No bars, no numbers, no black.

- **What comes when** (Korbi, 2026-12-27): a bank of clouds; the mountains stand behind it before it parts and never grow or fade in; the bird flies in, the name appears, then the game loads, and only when it is ready the words Start and Continue appear. No text before that. The times are `AFTER` in `flight.js`.
- `flight.js` is the picture, kept going by `fly.js`, in `worker.js` beside the page, so that it does not stutter while the page loads. Where a browser cannot do that, or the first clouds are not there after 10 s, the start screen draws it itself. If that fails too, there is the empty sky and the name in plain letters, and the game loads all the same. `clouds.js`: the clouds, cut from Korbi's painted sunrise, always turned to the camera; the town's opening uses them too. `title.js`: the name in letters of stone, and Start and Continue, which stand where the page has its two buttons (`sky.words()`). `music.js`: the flight's music and a little wind, after the first touch or key.
- `regions.js`: colours for each part of the world. A new place is one line there and one in `regionOf()`.
- `dives.js`: when it folds its wings and when all is white. `FALL` is where the bird is in the picture at that moment. The flight ends with it, and the opening (`SC001.js`) and `src/core/arrival.js` begin with it. **Whoever changes one end changes the other, or the bird jumps.**
- `sky.js` ties it to the pages: `fall()` dives at once, `dive()` waits until the page is ready and the clouds are closed, `unname()` flies on without the words, `ascend()` leaves a page through the clouds.

**Start** begins the opening. **Continue** is only there when a chapter has been kept, and is then chosen first. The page one will most likely want loads behind the flight, and a click dives in the same moment. With a saved game in the town both words lead there: it is loaded once, and its chapter is set up only after the choice (`otherOf()` in `progress.js`, `asks` in `play.js`). Two towns, one for each word, were what an iPhone threw away on 2026-12-27. With a saved fight the two words lead to different pages, and a phone has no room for both: there they appear as soon as the bird is there, the chosen page loads after the choice, and the bird flies on until it is ready. **Start never leaves the page**: a new page would be a second loading, and looks like a crash (Korbi, 2026-12-27). A Start by mistake costs nothing: the kept chapter stays until she is awake.

**Coming back** (`src/core/arrival.js`): out of the clouds with the bird, which flies on, while the camera sinks to where she stands, about 3 s. The world wakes on the way down, so no wolf bites before one sees it. In a room only the clouds open.

- Controller: stick or cross, A. Keyboard: arrows or W and S, Enter or Space. Mouse and touch: the words themselves.
- `src/progress.js` keeps the page and the chapter in the browser, nothing else: whoever continues begins that chapter again. The end of the fight forgets it.
- `/town/` and `/fight/` without `?at=` also go on at the kept chapter. `?at=` wins, `?inspect` ignores it. `?inspect&arrive` shows the way down with a clock turned by hand.

**How does it run?** `?debug` shows the numbers in a corner of any page: pictures a second, the slowest one, how long the page works on one, its size, what is drawn, what the pictures take up. **It does not start on some phone?** `?debug=log` also shows what the page does and what it did before it was thrown away. Both hold from page to page until the start screen is opened without them; otherwise nobody sees anything (`src/core/page/debug.js`, `src/core/meter.js`).

Pictures without a graphics card: `node tools/title/look.cjs start.jpg '[{"t":0},{"t":12},{"unname":1,"dive":"opening","t":2}]'`.

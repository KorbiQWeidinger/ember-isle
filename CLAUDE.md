# Ember Isle: rules for everyone who works here, Claude above all

## Every visible asset comes from Meshy, in our art style

Korbi has said this many times. It has no exceptions for "simple" things: floors, ground, grass, paths, snow, sky, plants,
props and menu scenery count too.

1. **Picture first.** Make a picture in our style, from our own reference pictures (project files,
   `ember-belt-pouch/references/` and `final-boss/temple/pictures/`). Korbi sees it before anything becomes 3D, unless they said otherwise.
2. **Then the mesh**, by Meshy from that picture.
3. **Then fit it.** Splitting, scaling, reducing, rigging and repairing Meshy's pieces is our work. Modelling, sculpting or painting
   something new in Blender or in code is not. Neither are free models from elsewhere, or models of the first game (`game-v1`).
4. **Compose.** Large things are put together from reusable pieces: walls, roofs, windows, doors, slabs, plants.
5. **Credits short? Ask Korbi for them, with the number, and wait.** They would rather spend credits than see something ugly.
   A missing piece is left out. It is never replaced by something home-made "for now".
6. **Korbi never gets to see stand-ins**, on a preview, in a picture or in a video. Try things out with them on your own machine only.

## The check

`npm run build` starts with `node tools/assets/check.mjs`, so what breaks the rule gets no preview and cannot go live. It wants

- every model and picture of the site on a list in `assets/`, with the picture it was made from and Meshy's model, and
- every shape or picture that code makes on such a list too, with its purpose.

When it stops you, order the piece from Meshy. Do not get around it: no made-up origin on a list, no shape hidden from the search, no
weaker check, no higher `OLD`. How to write a list: [assets/README.md](assets/README.md).

## Everything exists once

Korbi: "There should not be changes in two places - so avoid duplicating logic!" The start screen, the town and the final fight are one game.

1. **Look for it before you build it.** If something like it exists anywhere in `src/`, use that and extend it. Nobody writes a second version,
   not for one page, not "for now". What two pages need moves into a shared file in the same change.
2. **Where shared things live.** `src/core/`: `stage.js` (graphics card, picture, loading, clock), `play.js` (one moment of the game: her blows, menu,
   effects, sounds around her), `things.js` (what she carries), `camera.js`, `light.js`, `still.js` (shadows and sky light of what stands still), `finish.js` (glow, smooth edges, colours), `detail.js` (fewer triangles far away, `strew` for many of one piece), `snow.js`, `fade.js`, `voice.js` (who speaks, and what she thinks), `words.js` (subtitles, task and prompts), `spots.js` (what she can use), `files.js` (fetches every file), `breath.js` (heavy work in portions, so that the bird flies on), `walk.js` (walking and walls, by Babylon.js's physics), `space.js` (copies and parts of models),
   `babylon.js` (the one place that imports the engine), `telling.js` (how stories run), `page/` (what
   the HTML pages have in common). `src/boss/` also holds shared parts from when there was only the fight: `player.js`, `cast.js`, `foe.js`, `effects.js`, `hit.js`,
   `sound.js`, `stock.js` and more. `src/items/` and `src/menu/` are shared too.
3. **A page keeps only what is its own**: its place, people, enemies and story. `src/town/main.js` and `src/boss/main.js` hand that to `createPlay` as `part`.
   If you are about to write the same line into both, it belongs into `src/core/`.
4. **A change to a shared file is checked in both places**, the town and the fight, before it is merged.

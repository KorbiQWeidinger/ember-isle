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

# Ember Isle

A free browser game. This branch is a fresh start: an empty start page, the setup that puts it online, and a
dressing room for the Ember man at `/wardrobe/` ([how it works](tools/wardrobe/README.md)).

The first version of the game, with all its models, music, tools and notes, is on the branch
[`game-v1`](https://github.com/KorbiQWeidinger/ember-isle/tree/game-v1).

## Develop

```sh
npm install
npm run dev      # open the printed network URL on your phone (same Wi-Fi)
npm run build    # output in dist/; pushing to main deploys GitHub Pages
```

To play the first version: `git checkout game-v1`, then the same commands.

## Previews

Every open pull request is online at `https://ember-isle.korbis.dev/pr-preview/pr-<number>/` until it is closed. The top
of its description shows the link and whether it is ready. A preview is the pull request merged with
main, and is built again whenever main changes. With merge conflicts outside the notes (`.md`) there is
no new preview until they are solved.

The preview lives in a folder, not at the root. Addresses such as `/models/hero.glb` are moved there after the build
(`.github/preview/preview.mjs`); code that reads `location.pathname` has to allow for `import.meta.env.BASE_URL`.

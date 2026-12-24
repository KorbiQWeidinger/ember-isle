# Ember Isle

A free browser game. This is a fresh start: the start page is the [final boss fight](docs/final-boss.md), and there is a
dressing room for the heroine at `/wardrobe/` ([how she is made](tools/heroine/README.md)).

The beginning of the story, the woods and the town, is being built at `/town/` ([docs/town.md](docs/town.md)).

The first version of the game, with all its models, music, tools and notes, is on the branch
[`game-v1`](https://github.com/KorbiQWeidinger/ember-isle/tree/game-v1).

## Assets

Every visible asset is made by Meshy from a picture in our art style ([CLAUDE.md](CLAUDE.md)). The build checks it against the lists in
[assets/](assets/README.md) and stops when something is on none of them.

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

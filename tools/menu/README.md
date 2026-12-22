# The things in the menu

The carved stone, the satchel, the rolled map, the book and the wooden controller of `src/menu/`, all in `public/menu/things.glb`, and
where the carving glows, `public/menu/seal-glow.webp`. Blocks of ice, icicles, crystals and light are made in `src/menu/stage.js`.

They come from Meshy's community page, where each is marked as free to use (CC0). Download them there as GLB, by hand:

| File | Model | By | Used for |
| --- | --- | --- | --- |
| `seal.glb` | [Ancient Floral Stone Seal](https://www.meshy.ai/posts/01a1ac0c-f0d5-735b-b386-a4dc691e30ff) | ganagaoti | the four stones and what she stands on |
| `satchel.glb` | [Weathered Brown Leather Satchel](https://www.meshy.ai/posts/weathered-brown-leather-satchel-01a1ee77-630a-7298-8153-c31c07e7acb2) | bravefern | Items |
| `map.glb` | [Rolled Map](https://www.meshy.ai/posts/rolled-map-01a1176f-c629-700a-8c82-e1634cca6d16) | dhinesh18x | Map |
| `controller.glb` | [Xbox controller](https://www.meshy.ai/posts/xbox-controller-01a081d4-e76b-74d5-a918-06e2e457e2e3) | noah.bood | Controls; only its shape, `controller.py` carves it out of wood |
| `tome.glb` | [Tomo de libro de fantasia](https://www.meshy.ai/posts/tomo-de-libro-de-fantasia-01a057d1-1c72-7061-9ee4-83e32f5f8973) | eksaber87 | Story |

```sh
pip install numpy scipy pillow
tools/menu/make.sh <folder with the downloads> <work folder>
```

It takes about two minutes and shrinks them with the scripts of `tools/world/`. `pieces.py` says how detailed each one stays.
The buttons in `controller.py` and `PAD` in `src/menu/stage.js` have the same places: change them together.

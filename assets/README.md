# Where every asset comes from

One list per order or feature, so that pull requests do not get in each other's way. `node tools/assets/check.mjs` reads all of them.

```json
{
  "assets": [
    {
      "picture": "project files, opening/town/house-kit-1.png",
      "meshy": "project files, opening/town/house-kit-1-meshy-original.glb",
      "files": ["public/town/wall.glb", "public/town/door.glb"]
    }
  ],
  "code": [
    { "file": "src/town/ground.js", "shape": "PlaneGeometry", "count": 1, "as": "carrier", "why": "flat ground under Meshy's meadow picture" }
  ]
}
```

**assets**: `picture` is the picture in our style, `meshy` the model Meshy made from it (its file or task number). For a flat picture such as
a floor or the sky, `meshy` is the picture's own order. Something Korbi gave us as it is has `korbi` instead of `meshy`.

**code**: what code may still make, and nothing else:

| `as` | Meaning |
| --- | --- |
| `carrier` | a plain surface that only carries a picture from Meshy |
| `effect` | snowflakes, sparks, darkening of the screen: no object |
| `unseen` | never on the screen, such as a canvas for reading a picture |
| `old` | home-made and visible, from before the rule. Only in `old.json`. It waits for a Meshy piece, and there may only ever be fewer |

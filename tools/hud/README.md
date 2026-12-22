# HUD pieces

Buttons, crests, keys, the panel frame and the controller picture, after the crest on the lodge gable
and the bronze and stone of the forge. Each piece is a height field carved in numpy, with bronze, stone,
wood or glowing ember on it, rendered from above by Blender's Cycles.

```sh
pip install bpy numpy scipy pillow fonttools brotli
cd tools/hud
python3 icons.py          # the symbols as masks: flame, fox, elf, jump, menu, rune
python3 round.py          # buttons, crests, stick; or name some: python3 round.py flame jump
python3 flat.py           # frame, wood, keys, controller, phone, mouse, crystals
python3 pack.py           # shrink them into src/ui/
```

Renders go to `tools/out/hud/`. Each takes about half a minute on four CPU cores.

- `relief.py`: the materials and the render. To change the light or the ember colour, look here.
- `pip` in `flat.py` makes the ember crystals planned for health. The game does not use them yet.
- `src/ui/touch-view.webp` is a screenshot of the game on a phone (844 x 390). Take a new one when the touch buttons change.

Fonts: Almendra Bold and Alegreya Sans, SIL Open Font License, texts beside them in `src/ui/`.

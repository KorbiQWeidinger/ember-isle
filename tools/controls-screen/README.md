# Pictures for the controls screen

Keys, the panel frame, the controller, the mouse and a medal for each touch gesture, after the crest on
the lodge gable and the bronze and stone of the forge. Each piece is a height field carved in numpy, with
bronze, stone, wood or glowing ember on it, rendered from above by Blender's Cycles.

```sh
pip install bpy numpy scipy pillow fonttools brotli
cd tools/controls-screen
python3 icons.py          # the symbols as masks
python3 round.py          # the medals; or name some: python3 round.py move hold
python3 flat.py           # frame, wood, keys, controller, mouse
python3 pack.py           # shrink them into src/ui/
```

Renders go to `tools/out/controls-screen/`. Each takes about half a minute on four CPU cores.
To change the light or the ember colour, look in `relief.py`.

Fonts: Almendra Bold and Alegreya Sans, SIL Open Font License, texts beside them in `src/ui/`.

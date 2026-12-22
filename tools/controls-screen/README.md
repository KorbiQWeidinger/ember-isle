# Pictures of the controls

The mouse, the stone of the keys and a medal for each touch gesture, for the controls page and the gallery, after the crest on
the lodge gable and the bronze and stone of the forge. Each piece is a height field carved in numpy, with
bronze, stone, wood or glowing ember on it, rendered from above by Blender's Cycles.

```sh
pip install bpy numpy scipy pillow fonttools brotli
cd tools/controls-screen
python3 icons.py          # the symbols as masks
python3 round.py          # the medals; or name some: python3 round.py move hold
python3 flat.py           # mouse and keys; the frame, wood and controller in it are from an older controls screen
python3 pack.py           # shrink them into src/ui/
```

Renders go to `tools/out/controls-screen/`. Each takes about half a minute on four CPU cores.
To change the light or the ember colour, look in `relief.py`.

Fonts: Marcellus and Alegreya Sans, SIL Open Font License, texts beside them in `src/ui/`.

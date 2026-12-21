# Stylised scout (work in progress)

Hand-built by code instead of generated: `head.py` "sculpts" the head from blended
signed-distance shapes (`sdf.py`): skull, face, nose, lips, elf ears, hair locks, braids,
ponytail, eyes with painted irises, lids and brows. The skin colour (blush, lips, freckles)
is baked into a texture. Output: a GLB of separate parts (skin, hair, metal, brows, lids, eyes).

    python head.py out.glb   # needs numpy, scikit-image, trimesh, fast-simplification, xatlas, pillow

Not used by the game yet.

"""The seven downloads (all CC0, see README.md) and how each tree is built from its download.

height: metres in the game. bark(colours, places): which of them are wood. leaves: the middle colour of the leaves in the
game, so that the trees belong together. wood: a tint of the bark. flat: above 1 the clumps are wide and low, like boughs.
"""
import numpy as np


def not_green(c, p):
    return c[:, 1] < c[:, 0] * 1.02


def grey_brown(limit):
    """Bark is much less vivid than autumn leaves."""
    return lambda c, p: (c.max(1) - c.min(1)) / (c.max(1) + 1) < limit


def trunk(c, p):
    """Its bark is as green as its needles, so the place decides."""
    return (p[:, 1] < 1.7) | ((np.hypot(p[:, 0] - 0.16, p[:, 2]) < 0.70 - 0.05 * p[:, 1]) & (p[:, 1] < 8))


TREES = {
    "pine_spire": dict(file="Meshy_AI_Stylized_European_Pine_Tree_20261006_image-to-3d-texture.glb", height=11.0, bark=not_green, leaves=(72, 88, 50), flat=1.5),
    "pine_tall": dict(file="Meshy_AI_Lone_Evergreen_20261013_texture.glb", height=12.0, bark=trunk, leaves=(70, 86, 52), wood=(0.78, 0.70, 0.62), flat=1.5),
    "pine_cedar": dict(file="Meshy_AI_Ancient_Cedar_Majesty_20261013_texture.glb", height=13.0, bark=not_green, leaves=(80, 94, 56), wood=(0.80, 0.74, 0.70), flat=1.3),
    "pine_fir": dict(file="Meshy_AI_pine_tree_3d_20260822_image-to-3d-texture.glb", height=9.0, bark=not_green, leaves=(76, 92, 48), wood=(0.85, 0.80, 0.76), flat=1.5),
    "oak_great": dict(file="Meshy_AI_Autumn_Sentinel_20261122_texture.glb", height=9.5, bark=grey_brown(0.5), leaves=(176, 104, 50), wood=(0.80, 0.76, 0.72)),
    "oak_golden": dict(file="Meshy_AI_Golden_Canopy_20261129_texture.glb", height=8.5, bark=grey_brown(0.62), leaves=(198, 146, 58), wood=(0.9, 0.86, 0.82)),
    "oak_red": dict(file="Meshy_AI_courtyard_tree_oak_100k_20261206_texture_remesh_tri.glb", height=7.5, bark=grey_brown(0.6), leaves=(170, 96, 50)),
}

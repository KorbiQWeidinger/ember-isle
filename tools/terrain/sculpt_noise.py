"""Smooth random field shared by the sculpt and the bake."""
import numpy as np
from scipy.ndimage import map_coordinates


def noise(P, cell, seed):
    """Smooth random field, features about `cell` metres wide, about -1..1. P is (..., 3)."""
    lat = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32)).astype(np.float32)
    q = np.asarray(P, np.float32) / cell
    f = np.floor(q)
    t = q - f
    q = f + t * t * (3 - 2 * t)
    return map_coordinates(lat, np.moveaxis(q, -1, 0), order=1, mode="grid-wrap")

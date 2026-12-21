"""Smooth random field shared by the sculpt and the bake."""
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree


def noise(P, cell, seed):
    """Smooth random field, features about `cell` metres wide, about -1..1. P is (..., 3)."""
    lat = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32)).astype(np.float32)
    q = np.asarray(P, np.float32) / cell
    f = np.floor(q)
    t = q - f
    q = f + t * t * (3 - 2 * t)
    return map_coordinates(lat, np.moveaxis(q, -1, 0), order=1, mode="grid-wrap")


def facet_slope(P, cell, seed, slope):
    """Tilt of the flat flake each point lies on: split stone, flakes about `cell` metres wide."""
    rng = np.random.default_rng(seed)
    n = int(4.4 ** 3 / cell ** 3)
    c = rng.uniform(-2.2, 2.2, (n, 3)).astype(np.float32) + [0, 0, 1.6]
    tilt = rng.normal(0, slope, (n, 3)).astype(np.float32)
    return tilt[cKDTree(c).query(P, workers=-1)[1]]

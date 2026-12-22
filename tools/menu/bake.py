"""Shrinks the menu's things with tools/world/reduce.py and packs them into one GLB. See README.md."""
import io
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

import pieces

sys.path.insert(1, str(Path(__file__).parent.parent / "world"))
import reduce  # finds this folder's pieces.py first

points, out = sys.argv[1:3]


def one(name):
    from scipy.spatial import cKDTree

    spec = pieces.PIECES[name]
    piece = pieces.load_piece(points, name)
    save = reduce.level(piece, cKDTree(piece[2]), *spec["levels"][0])
    if "glow" in spec:
        size = spec["levels"][0][1]
        tri, bary = reduce.raster(save["uv"], save["f"], size)
        q = (save["p"][save["f"][tri]] * bary[..., None]).sum(2)
        glow = spec["glow"](q.reshape(-1, 3)).reshape(size, size) * (tri >= 0)
        save["glow"] = np.repeat((glow * 255).astype(np.uint8)[..., None], 3, 2)
    np.savez(f"{out}/{name}.npz", **{f"0_{k}": v for k, v in save.items()})


if __name__ == "__main__":
    with Pool(4) as pool:
        pool.map(one, sys.argv[3:] or list(pieces.PIECES), chunksize=1)

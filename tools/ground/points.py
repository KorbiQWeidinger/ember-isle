"""Reads a Meshy download and keeps what the bakes need: many coloured points on its surface.

  python points.py download.glb folder/name.npz [points]

Writes P, N, C (position, normal, colour) of the points. The mesh itself is only needed by mushrooms.py, which reads it again.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).parent.parent / "world"))
from unpack import read, sample

if __name__ == "__main__":
    P, N, U, F, img = read(sys.argv[1])
    count = int(float(sys.argv[3])) if len(sys.argv) > 3 else 3_000_000
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    del a, b, c
    rng = np.random.default_rng(1)
    t = F[rng.choice(len(F), count, p=area / area.sum())]
    w = rng.dirichlet((1, 1, 1), count).astype(np.float32)[:, :, None]
    np.savez(sys.argv[2], P=(P[t] * w).sum(1), N=(N[t] * w).sum(1), C=sample(img, (U[t] * w).sum(1)))
    print(sys.argv[2], len(F), "triangles, texture", img.shape)

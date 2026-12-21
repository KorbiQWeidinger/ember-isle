"""Small orthographic z-buffer used for reviews and for projecting the concept sheet."""
import numpy as np
from numba import njit


def tris(F):
    a = F[:, [0, 1, 2]]
    b = F[F[:, 2] != F[:, 3]][:, [0, 2, 3]]
    return np.concatenate([a, b])


@njit(cache=True)
def zbuffer(P, D, T, ID, h, w, zb, ib):
    """P pixel coords (n,2), D depth (greater = nearer), T triangles, ID per triangle."""
    for k in range(T.shape[0]):
        a, b, c = T[k]
        x0, y0, x1, y1, x2, y2 = P[a, 0], P[a, 1], P[b, 0], P[b, 1], P[c, 0], P[c, 1]
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-12:
            continue
        lx, hx = int(max(0, np.floor(min(x0, x1, x2)))), int(min(w - 1, np.ceil(max(x0, x1, x2))))
        ly, hy = int(max(0, np.floor(min(y0, y1, y2)))), int(min(h - 1, np.ceil(max(y0, y1, y2))))
        for y in range(ly, hy + 1):
            for x in range(lx, hx + 1):
                px, py = x + .5, y + .5
                l0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / den
                l1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / den
                l2 = 1 - l0 - l1
                if l0 < -1e-6 or l1 < -1e-6 or l2 < -1e-6:
                    continue
                d = l0 * D[a] + l1 * D[b] + l2 * D[c]
                if d > zb[y, x]:
                    zb[y, x] = d
                    ib[y, x] = ID[k]


def vertex_normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for i in range(3):
        np.add.at(N, T[:, i], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-15)

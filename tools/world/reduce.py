"""Turns one piece of a Meshy model (up to 2 million triangles) into light game models that look the same.

For each level of detail: cut the triangles down, unfold what is left, then carry colour and fine relief over
from the original's nearest points. Input: the .npz files written by unpack.py. Output: .npz with one entry per level.
"""
import sys

import fast_simplification
import numpy as np
import xatlas
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

from pieces import PIECES, load_piece, own_level


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def vertex_normals(p, f):
    n = np.zeros_like(p)
    face = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    return unit(n)


def mend(p, n, tree, N):
    """Where the sheets of a thin part fold together, normals cancel out: those come from the original."""
    weak = np.linalg.norm(n, axis=1) < 0.5
    if weak.any():
        near = tree.query(p[weak], k=8, workers=2)[1]
        first = N[near[:, 0]]
        same = ((N[near] * first[:, None]).sum(-1) > 0)[:, :, None]
        n[weak] = unit((N[near] * same).sum(1) + first * 1e-3)
    return n


def raster(uv, f, size):
    """Which triangle, and where in it, lies under each texel."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), np.float32)
    t = uv[f] * size - 0.5
    lo = np.clip(np.floor(t.min(1)).astype(int), 0, size - 1)
    hi = np.clip(np.ceil(t.max(1)).astype(int), 0, size - 1)
    for i, (a, b, c) in enumerate(t):
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        ys, xs = np.mgrid[lo[i, 1] : hi[i, 1] + 1, lo[i, 0] : hi[i, 0] + 1]
        v = ((xs - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ys - a[1])) / det
        w = ((b[0] - a[0]) * (ys - a[1]) - (xs - a[0]) * (b[1] - a[1])) / det
        u = 1 - v - w
        m = (u >= -0.02) & (v >= -0.02) & (w >= -0.02)
        tri[ys[m], xs[m]] = i
        bary[ys[m], xs[m]] = np.stack([u[m], v[m], w[m]], -1)
    return tri, bary


def level(piece, tree, triangles, size, relief):
    P, F, _, N, C = piece
    p, f = P, F
    # As gently as the number of triangles allows: a rough cut leaves splinters.
    for rough in (5, 6, 7, 8, 9):
        if len(F) > triangles:
            p, f = fast_simplification.simplify(P.astype(np.float32), F, target_count=triangles, agg=rough)
        if len(f) < triangles * 1.15:
            break
    n = mend(p, vertex_normals(p, f), tree, N)
    chart = xatlas.ChartOptions()
    chart.max_iterations = 2
    chart.normal_deviation_weight = 1.0  # few, large islands
    chart.max_cost = 4.0
    pack = xatlas.PackOptions()
    pack.resolution = size
    pack.padding = 3
    pack.bilinear = True
    atlas = xatlas.Atlas()
    atlas.add_mesh(p, f.astype(np.uint32), n)
    atlas.generate(chart, pack)
    vm, f2, uv = atlas[0]
    f2 = f2.astype(np.int64)
    p, n = p[vm], n[vm]

    tri, bary = raster(uv, f2, size)
    ys, xs = np.nonzero(tri >= 0)
    corners = f2[tri[ys, xs]]
    b = bary[ys, xs][:, :, None]
    q = (p[corners] * b).sum(1)
    qn = unit((n[corners] * b).sum(1))
    # The nearest point of the original that faces the same way (leaves are thin: the back is close too).
    d, near = tree.query(q, k=6, workers=2)
    facing = (N[near] * qn[:, None]).sum(-1)
    best = np.argmin(d * (1 + 3 * (facing < 0.1)) + 1e-4 * (1 - facing), axis=1)
    # Its neighbours on the same side smooth out the grain.
    beside = ((N[near] * N[near[np.arange(len(near)), best]][:, None]).sum(-1) > 0.5) / (d + np.median(d) * 0.5) ** 2
    beside /= beside.sum(1, keepdims=True) + 1e-12
    mixed = (C[near].astype(np.float32) * beside[:, :, None]).sum(1)
    near = near[np.arange(len(near)), best]

    hole = distance_transform_edt(tri < 0, return_indices=True, return_distances=False)
    out = {"p": p, "n": n, "uv": uv, "f": f2}
    img = np.zeros((size, size, 3), np.uint8)
    img[ys, xs] = np.clip(mixed, 0, 255).round()
    out["color"] = img[hole[0], hole[1]]
    if relief:
        # Same tangent frame as three.js derives in the shader: from position and uv across the triangle.
        a, bb, c = (p[f2[:, k]] for k in range(3))
        ua, ub, uc = (uv[f2[:, k]] for k in range(3))
        e1, e2, d1, d2 = bb - a, c - a, ub - ua, uc - ua
        det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
        det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
        T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det
        B = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det
        t = tri[ys, xs]
        nt = unit(T[t] - qn * (T[t] * qn).sum(-1, keepdims=True))
        nb = unit(B[t] - qn * (B[t] * qn).sum(-1, keepdims=True))
        hn = N[near]
        tn = np.stack([(hn * nt).sum(-1), (hn * nb).sum(-1), np.maximum((hn * qn).sum(-1), 0.15)], -1)
        img = np.zeros((size, size, 3), np.uint8)
        img[:] = (128, 128, 255)
        img[ys, xs] = np.round(unit(tn) * 127.5 + 127.5)
        out["normal"] = img[hole[0], hole[1]]
    print(f"  {len(f2)} triangles, {len(p)} corners, {atlas.chart_count} islands, {len(ys) / size**2:.0%} of the texture used", flush=True)
    return out


if __name__ == "__main__":
    source, out, *names = sys.argv[1:]
    for name in names:
        piece = load_piece(source, name)
        print(name, len(piece[1]), "triangles before", flush=True)
        tree = cKDTree(piece[2])
        save = {}
        for i, (triangles, size, relief) in enumerate(PIECES[name]["levels"]):
            own = PIECES[name].get("own") and i == 0
            for k, v in (own_level(source, name, size) if own else level(piece, tree, triangles, size, relief)).items():
                save[f"{i}_{k}"] = v
        np.savez(f"{out}/{name}.npz", **save)

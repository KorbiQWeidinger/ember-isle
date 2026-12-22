"""Turns one unpacked tree (up to 8 million triangles) into three light versions that keep every leaf.

  python cards.py work/ name...        writes work/name.npz

The thick wood stays a real mesh. Everything else, leaves, needles and twigs, is photographed onto cards: the crown is
divided into clumps, and each clump is drawn onto two crossed cards that bend with it. The outline of the leaves then comes
from the pictures and not from triangles. From far away a tree is three pictures of the whole of it that cross.
"""
import sys
from pathlib import Path

import fast_simplification
import numpy as np
from scipy.cluster.vq import kmeans2
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from sources import TREES

sys.path.append(str(Path(__file__).parent.parent / "world"))
import xatlas  # noqa: E402
from reduce import mend, raster, unit, vertex_normals  # noqa: E402

POINTS = 9_000_000
#         clumps, grid of each card, picture, wood triangles, wood picture
LEVELS = [(78, 3, 2048, 1700, 704), (30, 2, 1024, 1000, 256)]
FAR = (256, 512)  # one of the three pictures


def mostly(P, F, yes, cell=0.12):
    """How much of the surface around each triangle says yes."""
    c = P[F[:, 0]]
    q = np.floor((c - P.min(0)) / cell).astype(np.int64)
    k = np.unique(q[:, 0] << 40 | q[:, 1] << 20 | q[:, 2], return_inverse=True)[1]
    area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
    return (np.bincount(k, area * yes) / np.maximum(np.bincount(k, area), 1e-12))[k]


def wood_of(P, F, W, color, bark):
    wood = mostly(P, F, bark(color[F[:, 0]], P[F[:, 0]])) > 0.6
    f = W[F[wood]]
    n = W.max() + 1
    label = connected_components(coo_matrix((np.ones(len(f) * 2, bool), (f[:, [0, 1]].T.ravel(), f[:, [1, 2]].T.ravel())), (n, n)), False)[1]
    part = label[f[:, 0]]
    size = np.bincount(part)
    big = size[part] > max(0.02 * size.max(), 300)
    index = np.nonzero(wood)[0]
    keep = np.zeros(len(F), bool)
    keep[index[big]] = True
    return keep


def grade(c, target, leaf):
    """Brings the leaves to the island's colours; their light and dark stay."""
    mean = np.median(c[leaf], 0) if leaf.any() else np.median(c, 0)
    out = c * (np.array(target, np.float32) / np.maximum(mean, 1))
    grey = (out @ np.array([0.3, 0.6, 0.1], np.float32))[:, None]
    out = out * 0.88 + grey * np.array(target, np.float32) / (np.array(target) @ [0.3, 0.6, 0.1]) * 0.12
    return np.clip(out, 0, 255)


def photograph(p, c, right, up, out, lo, size, density):
    """Straight view of points along -out. Returns colour, cover (0 to 1) and depth at a third of the drawn resolution... twice as fine."""
    w, h = np.maximum(np.ceil(size * density).astype(int), 4)
    W, H = w * 2, h * 2
    x = ((p @ right - lo[0]) * density * 2).astype(np.int64)
    y = ((p @ up - lo[1]) * density * 2).astype(np.int64)
    d = (p @ out).astype(np.float32)
    ok = (x >= 0) & (y >= 0) & (x < W) & (y < H)
    x, y, d, c = x[ok], y[ok], d[ok], c[ok]
    k = (H - 1 - y) * W + x
    order = np.argsort(d, kind="stable")
    depth = np.full(W * H, -np.inf, np.float32)
    img = np.zeros((W * H, 3), np.float32)
    depth[k[order]] = d[order]
    img[k[order]] = c[order]
    seen = np.isfinite(depth)
    # Where a leaf lies deeper than what is around it, it is in the shade.
    dd = np.where(seen, depth, 0).reshape(H, W)
    s = seen.reshape(H, W).astype(np.float32)
    blur = max(3.0, 0.10 * density)
    around = gaussian_filter(dd, blur) / np.maximum(gaussian_filter(s, blur), 1e-3)
    shade = np.clip(1.0 + (dd - around) / 0.16, 0.5, 1.12)
    img = img.reshape(H, W, 3) * shade[..., None]
    half = lambda a: a.reshape(h, 2, w, 2, -1).sum((1, 3))
    n = half(s)
    return half(img * s[..., None]) / np.maximum(n, 1), np.clip(n[..., 0] / 2.6, 0, 1), half(dd * s)[..., 0] / np.maximum(n[..., 0], 1), n[..., 0]


def shelves(sizes, width, height, corner):
    """Places rectangles on an atlas with a free square of `corner` pixels at the lower right. None if they do not fit."""
    place = [None] * len(sizes)
    x = y = row = 2
    row = 0
    for i in sorted(range(len(sizes)), key=lambda i: -sizes[i][1]):
        w, h = sizes[i]
        limit = width - (corner if y + max(row, h) > height - corner else 0)
        if x + w + 2 > limit:
            x, y, row = 2, y + row + 4, 0
        limit = width - (corner if y + h > height - corner else 0)
        if x + w + 2 > limit or y + h + 2 > height:
            return None
        place[i] = (x, y)
        x += w + 4
        row = max(row, h)
    return place


def crown_normal(p, base, top):
    """Outwards from a point low inside the crown, so that light runs softly over it."""
    middle = np.array([0, base + 0.35 * (top - base), 0])
    return unit((p - middle) * [1, 0.75, 1] + [0, 0.25 * (top - base) * 0.4, 0])


def build(name, clumps, grid, size, wood_triangles, wood_size, d):
    spec = TREES[name]
    rng = np.random.default_rng(7)
    p, c = d["p"], d["c"]
    base, top = np.percentile(p[:, 1], (1, 100))
    flat = np.array([1, spec.get("flat", 1.0), 1])
    some = p[rng.choice(len(p), 40_000, replace=False)] * flat
    centre = kmeans2(some, clumps, iter=25, minit="++", seed=3)[0]
    tree = cKDTree(centre)
    near, which = tree.query(p * flat, k=2, workers=2)
    cards = []
    for k in range(len(centre)):
        # A little of the neighbours too, so that no gap shows between two clumps.
        mine = (which[:, 0] == k) | ((which[:, 1] == k) & (near[:, 1] < near[:, 0] * 1.22))
        q = p[mine]
        if len(q) < 2000:
            continue
        m = q.mean(0)
        axes = np.linalg.svd((q[:: max(1, len(q) // 5000)] - m), full_matrices=False)[2]
        a, b, n = axes
        for out, across in ((n, b), (b, n)):
            up = across if out is n else a
            right = np.cross(up, out)
            u, v = (q - m) @ right, (q - m) @ up
            lo = np.array([np.percentile(u, 0.3), np.percentile(v, 0.3)])
            hi = np.array([np.percentile(u, 99.7), np.percentile(v, 99.7)])
            cards.append((mine, m, right, up, out, lo, hi - lo))
    area = sum(s[0] * s[1] for *_, s in cards)
    density = np.sqrt((size * size - wood_size**2) * 0.93 / area)
    while True:
        sizes = [tuple(np.maximum(np.ceil(s * density).astype(int), 4)) for *_, s in cards]
        place = shelves(sizes, size, size, wood_size)
        if place:
            break
        density *= 0.985
    color = np.zeros((size, size, 3), np.float32)
    cover = np.zeros((size, size), np.float32)
    V, NN, UV, FF = [], [], [], []
    count = 0
    for (mine, m, right, up, out, lo, s), (w, h), (x, y) in zip(cards, sizes, place):
        img, cov, depth, n = photograph(p[mine] - m, c[mine], right, up, out, lo, s, density)
        img, cov, depth, n = img[:h, :w], cov[:h, :w], depth[:h, :w], n[:h, :w]
        # Fades towards the rim, or the card would show a straight edge.
        yy, xx = np.mgrid[0 : cov.shape[0], 0 : cov.shape[1]]
        color[y : y + img.shape[0], x : x + img.shape[1]] = img
        rim = np.minimum(np.minimum(xx, cov.shape[1] - 1 - xx), np.minimum(yy, cov.shape[0] - 1 - yy))
        cover[y : y + img.shape[0], x : x + img.shape[1]] = cov * np.clip(rim / 2, 0, 1)
        soft = max(2.0, 0.18 * max(w, h))
        bend = gaussian_filter(depth * n, soft) / np.maximum(gaussian_filter(n, soft), 1e-3)
        for j in range(grid + 1):
            for i in range(grid + 1):
                fx, fy = i / grid, j / grid
                z = bend[min(int((1 - fy) * h), h - 1), min(int(fx * w), w - 1)]
                V.append(m + right * (lo[0] + fx * s[0]) + up * (lo[1] + fy * s[1]) + out * z * 0.85)
                UV.append(((x + fx * s[0] * density) / size, (y + h - fy * s[1] * density) / size))
        for j in range(grid):
            for i in range(grid):
                o = count + j * (grid + 1) + i
                FF += [(o, o + 1, o + grid + 2), (o, o + grid + 2, o + grid + 1)]
        count += (grid + 1) ** 2
    V, UV = np.array(V, np.float32), np.array(UV, np.float32)
    out = [(V, crown_normal(V, base, top).astype(np.float32), UV, np.array(FF))]

    if len(d["wf"]):
        wp, wn, wuv, wf, wood = wood_mesh(name, d, wood_triangles, wood_size)
        out.append((wp, wn, (wuv * wood_size + size - wood_size) / size, wf))
        color[-wood_size:, -wood_size:] = wood
        cover[-wood_size:, -wood_size:] = 1
    # Under the clear parts lies the colour of the nearest leaf: no dark or pale line round the leaves.
    hole = distance_transform_edt(cover < 0.35, return_indices=True, return_distances=False)
    color = color[hole[0], hole[1]]
    print(f"  {len(cards)} cards, {sum(len(o[3]) for o in out)} triangles, {density:.0f} px/m, {(cover > 0.5).mean():.0%} covered", flush=True)
    return join(out), np.dstack([np.clip(color, 0, 255), cover * 255]).round().astype(np.uint8)


def join(parts):
    start = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
    return dict(p=np.concatenate([q[0] for q in parts]), n=np.concatenate([q[1] for q in parts]), uv=np.concatenate([q[2] for q in parts]), f=np.concatenate([q[3] + s for q, s in zip(parts, start)]))


def wood_mesh(name, d, triangles, size):
    # As gently as the number of triangles allows: a rough cut leaves splinters at the ends of the branches.
    for rough in (5, 6, 7, 8, 9):
        p, f = fast_simplification.simplify(d["wp"], d["wf"], target_count=triangles, agg=rough)
        if len(f) < triangles * 1.25:
            break
    # Triangles up in the crown of a leaf tree that span through the air between two branches go.
    middle = np.concatenate([p[f].mean(1)] + [(p[f[:, k]] + p[f[:, (k + 1) % 3]]) / 2 for k in range(3)])
    off = d["wtree"].query(middle, workers=2)[0].reshape(4, -1).max(0)
    if name.startswith("oak"):
        f = f[(off < 0.16) | (p[f][:, :, 1].min(1) < 3)]
    n = mend(p, vertex_normals(p, f), d["wtree"], d["wn"])
    chart = xatlas.ChartOptions()
    chart.max_iterations = 2
    chart.normal_deviation_weight = 1.0
    chart.max_cost = 4.0
    pack = xatlas.PackOptions()
    pack.resolution = size
    pack.padding = 2
    pack.bilinear = True
    atlas = xatlas.Atlas()
    atlas.add_mesh(p, f.astype(np.uint32), n)
    atlas.generate(chart, pack)
    vm, f, uv = atlas[0]
    f = f.astype(np.int64)
    p, n = p[vm], n[vm]
    tri, bary = raster(uv, f, size)
    ys, xs = np.nonzero(tri >= 0)
    q = (p[f[tri[ys, xs]]] * bary[ys, xs][:, :, None]).sum(1)
    qn = unit((n[f[tri[ys, xs]]] * bary[ys, xs][:, :, None]).sum(1))
    dist, near = d["wtree"].query(q, k=4, workers=2)
    c = d["wc"][near].mean(1)
    # The relief of the bark as light and dark: creases that face away from the smooth surface are darker.
    facing = np.clip((d["wn"][near] * qn[:, None]).sum(-1).mean(1), 0, 1)
    c = c * (0.55 + 0.5 * facing[:, None])
    img = np.zeros((size, size, 3), np.float32)
    img[ys, xs] = c
    hole = distance_transform_edt(tri < 0, return_indices=True, return_distances=False)
    return p.astype(np.float32), n.astype(np.float32), uv, f, img[hole[0], hole[1]]


def far(d):
    """Three pictures of the whole tree, crossing in its middle."""
    p = np.concatenate([d["p"], d["wp"]])
    c = np.concatenate([d["c"], d["wc"] * 0.85])
    top = p[:, 1].max()
    reach = np.percentile(np.hypot(p[:, 0], p[:, 2]), 99.8)
    w, h = FAR
    atlas = np.zeros((h, w * 4, 4), np.float32)
    parts = []
    base = np.percentile(d["p"][:, 1], 1)
    for i in range(3):
        a = i * np.pi / 3
        right = np.array([np.cos(a), 0, -np.sin(a)])
        out = np.array([np.sin(a), 0, np.cos(a)])
        # Drawn at its own scale in each direction, to fill the picture.
        q = p * 1.0
        s = np.stack([(q @ right + reach) / (2 * reach), q[:, 1] / top, q @ out], -1)
        img, cov, _, _ = photograph(s * [w / h, 1, 0.3], c, np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0]), np.zeros(2), np.array([w / h, 1.0]), h)
        rim = np.minimum(np.arange(w), w - 1 - np.arange(w))
        atlas[:, i * w : (i + 1) * w, :3] = img[:h, :w]
        atlas[:, i * w : (i + 1) * w, 3] = cov[:h, :w] * np.clip(rim / 2, 0, 1)
        rows = np.array([0, 0.5, 1.0])
        v = np.array([right * (e * 2 - 1) * reach + [0, r * top, 0] for r in rows for e in (0, 0.5, 1)], np.float32)
        uv = np.array([((i + e) / 4, 1 - r) for r in rows for e in (0, 0.5, 1)], np.float32)
        f = np.array([t for j in (0, 1) for k in (0, 1) for t in ((j * 3 + k, j * 3 + k + 1, j * 3 + k + 4), (j * 3 + k, j * 3 + k + 4, j * 3 + k + 3))])
        parts.append((v, crown_normal(v + out * reach * 0.3, base * 0.5, top).astype(np.float32), uv, f))
    atlas = atlas[:, : w * 4]
    hole = distance_transform_edt(atlas[..., 3] < 0.35, return_indices=True, return_distances=False)
    atlas[..., :3] = atlas[hole[0], hole[1], :3]
    atlas[..., 3] *= 255
    return join(parts), np.clip(atlas, 0, 255).round().astype(np.uint8)


def prepare(work, name):
    spec = TREES[name]
    P, N, U, F, W, img = (np.load(f"{work}/raw/{name}/{k}.npy") for k in ("P", "N", "U", "F", "W", "img"))
    at = lambda uv: img[np.clip(uv[:, 1] * img.shape[0], 0, img.shape[0] - 1).astype(int), np.clip(uv[:, 0] * img.shape[1], 0, img.shape[1] - 1).astype(int)].astype(np.float32)
    color = at(U)
    wood = wood_of(P, F, W, color, spec["bark"])
    rng = np.random.default_rng(1)

    def points(f, count):
        area = np.linalg.norm(np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]), axis=1)
        t = f[rng.choice(len(f), count, p=area / area.sum())]
        w = rng.dirichlet((1, 1, 1), count).astype(np.float32)[:, :, None]
        return (P[t] * w).sum(1), unit((N[t] * w).sum(1)), at((U[t] * w).sum(1))

    p, _, c = points(F[~wood], POINTS)
    c = grade(c, spec["leaves"], ~spec["bark"](c, p))
    wp, wn, wc = points(F[wood], 1_000_000)
    wc = wc * np.array(spec.get("wood", (1, 1, 1)), np.float32)
    # Darker towards the inside of the crown, where little light arrives.
    axis = np.hypot(p[:, 0], p[:, 2])
    band = np.clip((p[:, 1] / p[:, 1].max() * 40).astype(int), 0, 39)
    wide = np.array([np.percentile(axis[band == b], 92) if (band == b).sum() > 100 else 1.0 for b in range(40)])
    c *= np.clip(0.55 + 0.5 * axis / np.maximum(wide[band], 0.3), 0.5, 1.08)[:, None]
    first, inverse = np.unique(W[F[wood]], return_index=True, return_inverse=True)[1:]
    corner = F[wood].ravel()[first]
    f = inverse.reshape(-1, 3)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    print(name, f"{wood.sum()} of {len(F)} triangles are thick wood", flush=True)
    return dict(p=p, c=c, wp=P[corner], wf=f, wc=wc, wn=wn, wtree=cKDTree(wp), wcloud=wp)


if __name__ == "__main__":
    work, *names = sys.argv[1:]
    for name in names:
        d = prepare(work, name)
        save = {}
        for i, level in enumerate(LEVELS):
            mesh, picture = build(name, *level, d)
            save |= {f"{i}_{k}": v for k, v in mesh.items()} | {f"{i}_picture": picture}
        d["wp"], simplified = d["wcloud"], d["wp"]
        mesh, picture = far(d)
        save |= {f"2_{k}": v for k, v in mesh.items()} | {"2_picture": picture}
        np.savez(f"{work}/{name}.npz", **save)

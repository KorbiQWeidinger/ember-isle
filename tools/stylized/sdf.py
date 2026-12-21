# Tiny signed-distance "sculpting" kit (numpy). Units: metres.
import numpy as np


def V(*a):
    return np.array(a, dtype=np.float32)


def norm(v):
    v = np.asarray(v, np.float32)
    return v / np.linalg.norm(v)


def sphere(p, c, r):
    return np.linalg.norm(p - c, axis=-1) - r


def ellipsoid(p, c, r):
    q = (p - c) / r
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / r, axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def capsule(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    pa, ba = p - a, b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - (ra + (rb - ra) * h)


def torus(p, c, axis, R, r):
    axis = norm(axis)
    q = p - c
    y = q @ axis
    xz = np.linalg.norm(q - y[..., None] * axis, axis=-1)
    return np.sqrt((xz - R) ** 2 + y**2) - r


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def chain(p, pts, r0, r1, k=0.0):
    """Tapered tube through a list of points (a hair clump, a braid core...)."""
    pts = [V(*q) for q in pts]
    n = len(pts) - 1
    d = None
    for i in range(n):
        ra = r0 + (r1 - r0) * i / n
        rb = r0 + (r1 - r0) * (i + 1) / n
        di = capsule(p, pts[i], pts[i + 1], ra, rb)
        d = di if d is None else (np.minimum(d, di) if k == 0 else smin(d, di, k))
    return d


def catmull(pts, samples=24):
    """Smooth a few control points into many (for flowing clumps)."""
    P = [np.asarray(q, np.float32) for q in pts]
    P = [P[0]] + P + [P[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, max(2, samples // (len(P) - 3)), endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(P[-2])
    return out


def mesh_from_sdf(f, lo, hi, step, smooth=4):
    import trimesh
    from skimage.measure import marching_cubes
    lo, hi = np.asarray(lo, np.float32), np.asarray(hi, np.float32)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    xs = [lo[i] + np.arange(n[i], dtype=np.float32) * step for i in range(3)]
    vol = np.empty(n, np.float32)
    for i in range(n[0]):  # slab by slab keeps memory low
        Y, Z = np.meshgrid(xs[1], xs[2], indexing="ij")
        pts = np.stack([np.full_like(Y, xs[0][i]), Y, Z], -1)
        vol[i] = f(pts)
    v, faces, _, _ = marching_cubes(vol, 0.0, spacing=(step, step, step))
    m = trimesh.Trimesh(v + lo, faces[:, ::-1], process=True)
    if m.volume < 0:
        m.invert()
    if smooth:
        trimesh.smoothing.filter_taubin(m, iterations=smooth)
    return m


def ao(f, verts, normals, steps=5, dist=0.012):
    """Cheap ambient occlusion from the SDF: darkens creases and gaps."""
    occ = np.zeros(len(verts), np.float32)
    w = 1.0
    for i in range(1, steps + 1):
        h = dist * i / steps
        d = f(verts + normals * h)
        occ += w * np.clip(h - d, 0, None) / h
        w *= 0.6
    return np.clip(1 - occ * 0.55, 0.35, 1)


def lock(p, pts, r0, r1, center, flat=2.4, axis=False):
    """A flat hair lock: wide along the head surface, thin away from it.
    Only evaluated near its own bounding box (big speed-up)."""
    pts = np.array(pts, np.float32)
    lo = pts.min(0) - r0 * 1.5
    hi = pts.max(0) + r0 * 1.5
    d = np.full(p.shape[:-1], 1.0, np.float32)
    m = np.all((p > lo) & (p < hi), axis=-1)
    if not m.any():
        return d
    q = p[m]
    best = np.full(len(q), 1.0, np.float32)
    n = len(pts) - 1
    for i in range(n):
        a, b = pts[i], pts[i + 1]
        ba = b - a
        h = np.clip(((q - a) @ ba) / max(ba @ ba, 1e-12), 0, 1)
        c = a + h[:, None] * ba
        e = q - c
        nr = c - center
        if axis:
            nr[:, 1] = 0
        nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-9
        en = np.sum(e * nr, 1)
        et = e - en[:, None] * nr
        r = r0 + (r1 - r0) * (i + h) / n
        di = np.sqrt(np.sum(et * et, 1) + (flat * en) ** 2) / flat ** 0.5 - r / flat ** 0.5
        best = np.minimum(best, di)
    d[m] = best
    return d


def oriented_ellipsoid(p, c, axes, radii):
    """Ellipsoid with its own axes (3 unit vectors)."""
    q = p - c
    local = np.stack([q @ axes[0], q @ axes[1], q @ axes[2]], -1)
    return ellipsoid(local, np.zeros(3, np.float32), np.asarray(radii, np.float32))

"""Mesh helpers for the hero build. Coordinates: x = her left, f = forward, z = up, metres.

Every measurement in body.py/head.py/hair.py was read off the concept sheet views in
tools/reference (747 px per metre, front view centred on px 348, side on 185, back on 321).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

PARTS = []


class Part:
    """A mesh piece: V (n,3), F (m,4) quads (tri = repeated last index), UV per vertex in metres."""

    def __init__(self, name, V, F, UV, **kw):
        self.name, self.V, self.F, self.UV = name, np.asarray(V, float), np.asarray(F, int), np.asarray(UV, float)
        self.kw = kw
        PARTS.append(self)

    def mirrored(self, name):
        V = self.V.copy()
        V[:, 0] *= -1
        F = np.where((self.F[:, 2] == self.F[:, 3])[:, None], self.F[:, [0, 2, 1, 1]], self.F[:, ::-1])
        q = Part(name, V, F, self.UV.copy(), **self.kw)
        if hasattr(self, 'N'):
            q.N = self.N * [-1, 1, 1]
        if hasattr(self, 'isl'):
            q.isl = self.isl.copy()
        return q


def table(rows):
    """Smooth interpolation of measured rows [(key, a, b, ...)], returns f(key) -> array."""
    r = np.array(sorted(rows), float)
    return PchipInterpolator(r[:, 0], r[:, 1:], axis=0, extrapolate=True)


def sgnpow(v, p):
    return np.sign(v) * np.abs(v) ** p


def ring(cx, w, front, back, z, n=48, p=2.3, mid=None):
    """Horizontal cross section. Starts at the back (seam) and runs counter-clockwise seen from above."""
    t = np.linspace(0, 2 * np.pi, n + 1)
    s, c = np.sin(t), -np.cos(t)
    m = (front + back) / 2 if mid is None else mid
    x = cx + w * sgnpow(s, 2 / p)
    f = m + np.where(c > 0, front - m, m - back) * sgnpow(c, 2 / p)
    return np.stack([x, f, np.broadcast_to(np.asarray(z, float), x.shape)], 1)


def grid_faces(rows, cols):
    i = np.arange(rows - 1)[:, None] * cols + np.arange(cols - 1)[None]
    i = i.ravel()
    return np.stack([i, i + 1, i + cols + 1, i + cols], 1)


def grid_uv(G):
    """UVs in metres for a grid (rows, cols, 3): keeps mean lengths so texel density stays even."""
    du = np.linalg.norm(np.diff(G, axis=1), axis=2)
    dv = np.linalg.norm(np.diff(G, axis=0), axis=2)
    u = np.concatenate([[0], np.cumsum(du.mean(0))])
    v = np.concatenate([[0], np.cumsum(dv.mean(1))])
    U, V = np.meshgrid(u, v)
    return np.stack([U, V], 2).reshape(-1, 2)


def grid_part(name, G, flip=False, **kw):
    G = np.asarray(G, float)
    r, c = G.shape[:2]
    F = grid_faces(r, c)
    return Part(name, G.reshape(-1, 3), F[:, ::-1] if flip else F, grid_uv(G), **kw)


def loft(name, tab, zs, n=48, p=2.3, cx=0.0, disp=None, **kw):
    """Stack horizontal rings from a table z -> (halfwidth, front, back[, cx])."""
    G = []
    for z in zs:
        v = tab(z)
        G.append(ring(v[3] if len(v) > 3 else cx, v[0], v[1], v[2], z, n, p))
    G = np.array(G)
    if disp is not None:
        G = disp(G)
    # zs ascending with rings counter-clockwise gives outward normals
    return grid_part(name, G, flip=zs[0] > zs[-1], **kw)


def frames(P, up):
    """Tangent, side and up vectors along a polyline."""
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    up = np.broadcast_to(np.asarray(up, float), P.shape)
    S = np.cross(T, up)
    S /= np.linalg.norm(S, axis=1, keepdims=True) + 1e-12
    return T, S, np.cross(S, T)


def spline(pts, n, k=None):
    pts = np.asarray(pts, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts[:, :3], axis=0), axis=1) ** 0.7)])
    return PchipInterpolator(d / d[-1], pts, axis=0)(np.linspace(0, 1, n) if k is None else k)


def sweep(name, pts, n, sides=12, up=(0, 1, 0), p=2.0, disp=None, cap=True, twist=0.0, build=True, start=0.0, **kw):
    """Tube along a spline. pts rows = (x, f, z, a, b): a = radius across, b = radius along up."""
    Q = spline(pts, n)
    P, a, b = Q[:, :3], Q[:, 3], Q[:, 4]
    T, S, U = frames(P, up)
    t = np.linspace(0, 2 * np.pi, sides + 1) + start
    tw = np.linspace(0, twist, n)[:, None]
    c, s = sgnpow(np.cos(t[None] + tw), 2 / p), sgnpow(np.sin(t[None] + tw), 2 / p)
    G = P[:, None] + S[:, None] * (a[:, None] * c)[..., None] + U[:, None] * (b[:, None] * s)[..., None]
    if disp is not None:
        G = disp(G, P)
    if cap:
        G = np.concatenate([np.repeat(P[:1, None], sides + 1, 1), G, np.repeat(P[-1:, None], sides + 1, 1)])
    if not build:
        return G
    return grid_part(name, G, flip=True, **kw)


def join(name, parts, **kw):
    """Merge parts (already registered) into one; islands stay separate and are stacked in UV."""
    V, F, UV, n, off = [], [], [], 0, 0.0
    isl = []
    for i, q in enumerate(parts):
        V.append(q.V)
        F.append(q.F + n)
        UV.append(q.UV)
        isl.append(np.full(len(q.V), i))
        n += len(q.V)
        PARTS.remove(q)
    p = Part(name, np.concatenate(V), np.concatenate(F), np.concatenate(UV), **kw)
    p.isl = np.concatenate(isl)
    return p


def rim(p, r, c):
    """Close a sheet made of two (r, c) grids. The edge strip has its own vertices and borrows the
    texture along the outer border, so nothing stretches across the atlas."""
    idx = np.arange(r * c).reshape(r, c)
    loop = np.concatenate([idx[0, :], idx[1:, -1], idx[-1, ::-1][1:], idx[::-1, 0][1:]])
    n, m, o = len(p.V), len(loop), r * c
    p.V = np.concatenate([p.V, p.V[loop], p.V[loop + o]])
    p.UV = np.concatenate([p.UV, p.UV[loop], p.UV[loop]])
    p.isl = np.concatenate([p.isl, np.zeros(2 * m, int)])
    a, b = np.arange(m - 1) + n, np.arange(1, m) + n
    p.F = np.concatenate([p.F, np.stack([a + m, b + m, b, a], 1)])
    return p


def ribbon(name, P, N, width, thick, bevel=0.25, **kw):
    """Flat strap: centre line P, outward normals N, rounded rectangular section."""
    P, N = np.asarray(P, float), np.asarray(N, float)
    N = N / np.linalg.norm(N, axis=1, keepdims=True)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    S = np.cross(T, N)
    S /= np.linalg.norm(S, axis=1, keepdims=True)
    w = np.broadcast_to(width, len(P))[:, None] / 2
    b = thick * bevel * 1.6
    prof = [(-1, -0.4, 0), (-1, 0.55, 0), (-1, 1, b), (0, 1.0, 0), (1, 1, -b), (1, 0.55, 0), (1, -0.4, 0)]
    G = np.stack([P + S * (w * s + e) + N * (thick * h) for s, h, e in prof], 1)
    # end caps
    c0, c1 = G[:1].copy(), G[-1:].copy()
    m0 = np.repeat((P[:1] - N[:1] * thick * 0.4)[:, None], len(prof), 1)
    m1 = np.repeat((P[-1:] - N[-1:] * thick * 0.4)[:, None], len(prof), 1)
    G = np.concatenate([m0, c0, G, c1, m1])
    return grid_part(name, G, flip=False, **kw)


def fix_winding(part, inside=None):
    """Orient all faces consistently outward using signed volume."""
    V, F = part.V, part.F
    a, b, c, d = (V[F[:, i]] for i in range(4))
    vol = np.einsum('ij,ij->', a, np.cross(b, c)) + np.einsum('ij,ij->', a, np.cross(c, d))
    if vol < 0:
        part.F = F[:, ::-1]
    return part


def fbm(P, scale, seed=0):
    """Cheap smooth pseudo noise in [-1, 1] from summed sines."""
    r = np.random.RandomState(seed)
    o = np.zeros(P.shape[:-1])
    for i in range(6):
        d = r.normal(size=3)
        d /= np.linalg.norm(d)
        o += np.sin((P @ d) * scale * (1 + 0.55 * i) + r.uniform(0, 6.28)) / (1 + 0.55 * i)
    return o / 2.6

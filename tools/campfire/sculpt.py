"""Sculpt every stone, log, branch and the bed of coals as signed distance fields, mesh them and paint masks per vertex.
Positions come from the concept picture (layout.py). Writes one .npz per part.
usage: sculpt.py voxel_size outdir"""
import os, sys
from multiprocessing import Pool
import numpy as np
from scipy.ndimage import map_coordinates, uniform_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes, label
from layout import at, ground, project

CORE = np.array([0, .02, .10])                      # heart of the fire


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smin(a, b, k): return -smax(-a, -b, k)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def vnoise(P, cell, seed):
    """Smooth random field, about -1..1. `cell` in metres, one number or one per axis."""
    lat = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32)).astype(np.float32)
    q = P / np.asarray(cell, np.float32) + 11.3
    f = np.floor(q); t = q - f
    return map_coordinates(lat, np.moveaxis(f + t * t * (3 - 2 * t), -1, 0), order=1, mode="grid-wrap")


def grid(lo, hi, H):
    n = [int((b - a) / H) + 2 for a, b in zip(lo, hi)]
    ax = [np.float32(a) + np.arange(m, dtype=np.float32) * H for a, m in zip(lo, n)]
    return np.stack(np.meshgrid(*ax, indexing="ij"), -1)


def chips(d, P, rng, count, depth, size):
    """Knock flat facets off the edges: planes cut slightly into random surface points."""
    near = np.argwhere(np.abs(d) < .003); sharp = (uniform_filter(d, 7) - d)[tuple(near.T)]
    near = near[sharp > np.quantile(sharp, .80)]          # on the ridges only: a chip in a flat face would be a crater
    g = np.stack(np.gradient(d), -1)
    for i in rng.choice(len(near), count):
        c = tuple(near[i]); p = P[c]; n = g[c] + rng.normal(0, .28 * np.linalg.norm(g[c]) + 1e-6, 3); n = n / (np.linalg.norm(n) + 1e-9)
        R = rng.uniform(.5, 1) * size; dep = rng.uniform(.4, 1) * depth; q = P - p; r2 = (q ** 2).sum(-1) / R ** 2
        d = np.where(r2 < 1, smax(d, q @ n.astype(np.float32) + dep - (dep + .8 * R) * r2 * r2, .003), d)
    return d


def mesh(d, lo, H, M=np.eye(3), t=np.zeros(3)):
    """Surface, normals and shape masks in world space. M: columns are the local axes in the world."""
    lab, n = label(d < 0, return_num=True)
    if n > 1:                                       # keep the one connected solid
        keep = np.argmax(np.bincount(lab.ravel())[1:]) + 1; d = np.where((lab > 0) & (lab != keep), H * .5, d)
    d = np.pad(d, 1, constant_values=.02); lo = np.asarray(lo) - H
    V, F, _, _ = marching_cubes(d, 0, spacing=(H,) * 3, allow_degenerate=False)
    fld = lambda Q: map_coordinates(d, (Q / H).T, order=1, mode="nearest")
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for a in range(3): np.add.at(N, F[:, a], fn)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    if fld(V + N * H).mean() < 0: N = -N; F = F[:, ::-1]
    o = dict(open1=np.clip(fld(V + N * .008) / .008, 0, 1), open2=np.clip(fld(V + N * .028) / .028, 0, 1),
             convex=np.clip((.012 + fld(V - N * .012)) / .012 * 1.6, 0, 1))
    L = V + lo
    return dict(V=(L @ M.T + t).astype(np.float32), F=F.astype(np.int32), N=(N @ M.T).astype(np.float32), lc=L.astype(np.float32), **o)


# ---------------------------------------------------------------- stones
# Corners of every visible stone, traced from the picture: (px, py, depth). Depth runs from -1 (the stone's
# front) to 1 (its back); None = standing on the ground there. First: centre of the stone, half width, half depth.
TRACED = [
    ((.026, -.400, .125, .100), [(795, 557, None), (820, 559.5, None), (842, 557, None), (791, 547, -.3), (792, 534, -.1), (848.5, 546, 0), (846, 537, .1),
        (794, 536.5, -.6), (813, 536.5, -.85), (832, 530.5, -.45), (836, 524, .3), (830, 521.5, .65), (818, 524, .75), (800, 531, .4), (823, 549, -1.05), (837, 548, -.75)]),
    ((-.225, -.335, .118, .095), [(747, 550, None), (760, 554.5, None), (778, 554.5, None), (787, 551, None), (738, 543, -.1), (739, 527, 0), (790, 545, 0), (790, 528, .2),
        (741, 524, .1), (752, 527.5, -.6), (772, 529.5, -.9), (786, 523.5, 0), (768, 518, .7), (752, 519.5, .7), (760, 549, -1.0), (777, 543, -.98)]),
    ((-.375, -.165, .105, .100), [(712, 539, None), (722, 543.5, None), (738, 543, None), (708, 527, 0), (716, 507, -.1), (724, 509, -.5), (738, 501.5, .5), (744, 503, .5),
        (752, 513, .2), (754, 518.5, 0), (732, 526, -1.0), (743, 527, -.6), (741, 538, -.5)]),
    ((-.440, .045, .085, .100), [(704, 526, None), (709, 531, None), (701.5, 517, -.1), (703, 508, 0), (710, 497, .3), (722, 492, .6), (734, 493.5, .5), (738, 501, 0),
        (712, 503, -.4), (716, 507, -.7), (728, 503, -.6)]),
    ((-.375, .225, .095, .095), [(719, 481.5, .4), (728, 479.5, .7), (745, 480.5, .6), (750, 484, .2), (714, 491, 0), (714, 497, -.2), (719, 486, -.4), (732, 489, -.75),
        (755, 497, -.1), (748, 506, -.5), (736, 497, -1.0)]),
    ((-.245, .385, .092, .090), [(741, 480, 0), (747, 471, .2), (758, 466.8, .6), (768, 467, .7), (778, 470.5, .4), (781, 478, .1), (752, 474, -.4), (758, 480, -.8), (758, 487, -1), (772, 479, -.7)]),
    ((.195, .405, .085, .085), [(838, 476, 0), (844, 470.5, .4), (858, 470, .6), (868, 475, .4), (873, 481, .1), (848, 478, -.6), (860, 479, -.7), (862, 487, -1)]),
    ((.345, .215, .085, .090), [(868, 489, .2), (876, 486, .5), (889, 486.5, .5), (898, 491, .2), (901, 496, 0), (872, 494, -.5), (883, 493, -.6), (886, 503, -1), (874, 505, -.9)]),
    ((.430, -.090, .098, .105), [(904, 540, None), (913, 540.5, None), (922, 538, None), (926.5, 524, 0), (921, 505, .2), (915, 499, .5), (891, 497, .6), (887, 504, .2), (886, 510, -.1),
        (900, 512, -.55), (911, 513, -.7), (918, 503, 0), (915, 533, -1.0), (897, 527, -.4), (903, 528, -.8)]),
    ((.282, -.300, .125, .100), [(868, 552, None), (877, 554, None), (889, 554, None), (900, 548, None), (850, 525, .1), (850, 531, -.2), (852, 546, -.2), (858, 516, .4), (868, 512.5, .7),
        (889, 513, .6), (894, 518, .1), (884, 520, -.45), (870, 520, -.45), (866, 530, -.85), (869, 535, -1.0), (882, 533, -1.05), (903, 533, 0), (904, 541, 0), (901, 525, .2)]),
    # not in the picture: the gap at the back, behind the fire
    ((-.030, .455, .100, .078), [(800, 478, -.2), (806, 472, .4), (822, 471, .6), (830, 479, .1), (812, 480, -.8), (826, 487, -.9)])]


# Ridges and hollows on the faces of the stones, traced the same way: (px, py, millimetres out of the stone).
# Straight planes run between them, which gives the broken facets of the picture.
RELIEF = {
    0: [(815, 531, 0), (828, 527, 0), (813, 537, 7), (818, 542.5, 7), (823, 549, 7), (803, 544, -6), (811, 549, -5), (805, 554, 1), (832, 531, 5), (836.5, 536.5, 5), (841, 544, 5), (838, 550, 5), (828, 541, -4), (831, 547, -2), (845, 543, -4), (829, 555, 0)],
    1: [(758, 524, 0), (768, 526, 0), (778, 524, 0), (752, 528, 7), (754, 535, 8), (757, 543, 8), (759, 550, 6), (745, 537, -5), (749, 546, -5), (766, 533, -5), (772, 538, -7), (772, 530.5, 3), (775, 536, 8), (777, 544.5, 8), (764, 541, 1), (770, 546, 1), (783, 532, -4), (784, 543, -5), (767, 551, 1)],
    2: [(724, 510, 7), (727, 516, 8), (730, 522, 8), (732, 526.5, 7), (717, 520, -6), (720, 530, -5), (714, 533, -3), (736, 513, -4), (741, 518, -4), (741, 525, 3), (736, 534, -5), (727, 536, 1)],
    3: [(712, 503, 4), (709, 514, -5), (716, 506, 4)],
    4: [(734, 489, 6), (736, 497, 7), (724, 490, -5), (744, 492, -5)],
    5: [(756, 474, 5), (759, 481, 7), (759, 488, 6), (751, 480, -5), (768, 478, -4)],
    7: [(883, 492, 5), (886, 499, 5), (878, 496, -4)],
    8: [(904, 505, 0), (912, 506, 0), (911, 513, 5), (912, 522, 8), (914, 530, 8), (916, 535, 6), (903, 518, -6), (906, 525, -3), (902, 528, 4), (909, 534, -7), (919, 519, -5), (921, 530, -4)],
    9: [(872, 521, 6), (866, 530, 7), (867, 536, 5), (861, 524.5, -6), (857, 537, -6), (869, 535, 5), (880, 533, 7), (876, 541, -5), (884, 547, -2), (886, 540, 5), (893, 529, -4), (896, 540, -3), (888, 521, 2), (880, 516, 0), (889, 515, 0), (868, 516, 0), (873, 549, 1)]}


def relief(k, P):
    from scipy.interpolate import LinearNDInterpolator
    (cx, cy, hx, hy), pts = TRACED[k]
    if k not in RELIEF: return np.float32(0)
    p = np.array([(x, y, 0) for x, y, _ in pts if not any(np.hypot(x - a, y - b) < 3 for a, b, _ in RELIEF[k])] + RELIEF[k], float)
    f = LinearNDInterpolator(p[:, :2], p[:, 2] * .0013, 0)
    return (f(project(P)) * sstep(cy + .5 * hy, cy - .1 * hy, P[..., 1])).astype(np.float32)


def hull(k):
    """Planes of the traced stone; the side we cannot see is filled with plain corners."""
    from scipy.spatial import ConvexHull
    (cx, cy, hx, hy), pts = TRACED[k]; rng = np.random.default_rng(k)
    V = [ground(x, y) if t is None else at(x, y, cy + (t if t > -.5 else 1.35 * t + .175) * hy) for x, y, t in pts]
    top = max(v[2] for v in V)
    for sx in (-1, 1):
        V += [[cx + sx * hx * rng.uniform(.5, .75), cy + hy * rng.uniform(.7, .95), 0], [cx + sx * hx * rng.uniform(.6, .85), cy + hy * rng.uniform(.8, 1.0), top * rng.uniform(.45, .65)]]
        if not any(t is None for *_, t in pts): V += [[cx + sx * hx * .72, cy - hy * .75, 0]]
    V = np.array(V); V[:, 2] = np.maximum(V[:, 2], 0); h = ConvexHull(V)
    tri = V[h.simplices]; area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1); keep = []
    for i in np.argsort(-area):                      # nearly equal facets become one clean plane
        n, o = h.equations[i, :3], h.equations[i, 3]
        if n[2] < -.95: continue
        for m in keep:
            if m[0] @ n > np.cos(np.radians(13)): break
        else: keep.append((n, -(V @ n).max()))
    return keep, V.min(0), V.max(0)


def stone(H, k, seed, fine=True):
    planes, lo, hi = hull(k); rng = np.random.default_rng(seed); lo = [lo[0] - .015, lo[1] - .015, -.012]; P = grid(lo, hi + .015, H); d = None
    for n, o in planes:
        p = P @ n.astype(np.float32) + np.float32(o); d = p if d is None else smax(d, p, rng.uniform(.002, .005))
    near = np.abs(d) < .03; d[near] -= relief(k, P[near])
    if fine:
        W = P + np.float32(seed * .37)
        d = d + .0012 * vnoise(W, .045, seed) + .0010 * vnoise(W, .018, seed + 1) + .0005 * vnoise(W, .008, seed + 3)
        d = chips(d, P, rng, 9, .0040, .032)
    d = np.maximum(d, -P[..., 2])
    o = mesh(d, lo, H); o["lc"] += seed * .7
    # every facet has its own shade, like the painted one: lightest towards the game's sun
    f = np.argmax(np.stack([o["V"] @ n + off for n, off in planes]), 0); sun = np.array([5, -6, 10]) / 12.7
    o["facet"] = np.array([.5 + .5 * n @ sun + rng.uniform(-.12, .12) for n, _ in planes])[f]
    o["convex"] = o["convex"] * sstep(.010, .022, o["V"][:, 2])
    inward = np.clip(-(o["N"][:, :2] * o["V"][:, :2]).sum(1) / np.hypot(*o["V"][:, :2].T), 0, 1)
    o["soot"] = np.clip(inward * 1.2 * sstep(.12, .02, o["V"][:, 2]) + .25 * inward, 0, 1)
    return o


# ---------------------------------------------------------------- split logs
# picture position and depth of the low end and the high end; half thickness; faces (angle, distance, 1 = split 0 = bark); roll; seed
LOGS = [
    ((790, 520, -.215), (821, 457, .035), .053, [(90, .80), (8, .95), (-62, 1.0), (180, 1.02), (232, .95), (285, .9)], -40, 1),
    ((858, 516, -.170), (818, 474, .050), .047, [(80, .78), (20, 1.0), (150, .98), (200, 1.0), (262, .9), (318, .95)], 22, 2),
    ((750, 503, .000), (806, 475, .080), .043, [(95, .82), (30, .98), (165, .95), (225, 1.0), (290, .92)], 14, 3),
    ((876, 501, .200), (826, 474, .040), .040, [(88, .85), (22, .95), (160, 1.0), (235, .92), (300, 1.0)], -10, 4),
    ((837, 502, .290), (792, 463, .030), .042, [(75, .9), (15, .95), (130, 1.0), (195, .92), (255, 1.0), (320, .95)], 20, 5)]


def frame(axis, roll=0):
    """Local x along the log, y sideways, z up."""
    x = axis / np.linalg.norm(axis); y = np.cross([0, 0, 1], x); y /= np.linalg.norm(y); z = np.cross(x, y)
    c, s = np.cos(np.radians(roll)), np.sin(np.radians(roll))
    return np.stack([x, c * y + s * z, -s * y + c * z], 1)


def blocks(P, cell, seed):
    """Distance to the borders between cells: charcoal breaks into such blocks. Only for the given points."""
    rng = np.random.default_rng(seed); Q = P / np.asarray(cell); lo = np.floor(Q.min(0)) - 1; n = (np.ceil(Q.max(0)) + 1 - lo).astype(int)
    pts = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing="ij"), -1).reshape(-1, 3) + lo + rng.uniform(.12, .88, (n.prod(), 3))
    dist, i = cKDTree(pts).query(Q, k=2, workers=1); return (dist[:, 1] - dist[:, 0]).astype(np.float32), i[:, 0]


def heat(W, N, seed, more=0.0):
    """How burnt the wood is here: most towards the heart of the fire and underneath."""
    v = CORE - W; r = np.linalg.norm(v, axis=-1); face = (N * v).sum(-1) / (r + 1e-6)
    return sstep(.40, .58, more * sstep(.30, .16, r) + sstep(.36, .10, r) * (.80 + .36 * face - .30 * np.clip(N[..., 2], 0, 1)) + .12 * vnoise(W, .055, seed))


def log(H, low, high, r, faces, roll, seed, fine=True):
    rng = np.random.default_rng(seed + 100); more = (.24, .16, .20, .16, .05)[seed - 1]
    a, b = at(*low), at(*high); M = frame(b - a, roll); Lg = np.linalg.norm(b - a)
    lo = [-.02, -r - .02, -r - .02]; P = grid(lo, [Lg + .02, r + .02, r + .02], H)
    yz = P[..., 1:]; W3 = P + np.float32(seed * 3.1)
    bend = .006 * np.sin(P[..., 0] / Lg * 3.1 + seed)
    d = None; th = np.arctan2(yz[..., 1], yz[..., 0])
    for ang, off in faces:
        ang = np.radians(ang + rng.uniform(-5, 5)); n = np.array([np.cos(ang), np.sin(ang)], np.float32)
        p = yz @ n - r * off + bend * n[1] + .0035 * vnoise(np.stack([P[..., 0], yz @ np.array([-n[1], n[0]]), P[..., 0] * 0 + ang], -1) + seed, (.16, .03, 1), seed)
        d = p if d is None else smax(d, p, .007)
    rad = np.linalg.norm(yz, axis=-1)
    d = smax(d, rad - r * 1.10, .010)
    g1 = vnoise(W3, (.22, .0085, .0085), seed + 1); g2 = vnoise(W3, (.12, .0038, .0038), seed + 2)
    if fine: d = d + .0014 * g1 + .0006 * g2
    if fine: d = np.maximum(d, .0013 - np.abs(vnoise(W3, (.40, .024, .024), seed + 3)) * .030 - np.maximum(-d - .006, 0) * 1.0)     # long splits along the grain
    for e, (s, tilt) in enumerate(((-P[..., 0], rng.uniform(-.2, .2, 2)), (P[..., 0] - Lg, rng.uniform(-.25, .25, 2)))):
        d = smax(d, s + yz @ tilt.astype(np.float32) + fine * (.0012 * g2 + .0015 * vnoise(W3, .02, seed + 4 + e)), .004)
        for k in range(3 * fine):                                                                  # drying cracks from the heart of each end
            an = rng.uniform(0, 6.28); w = .0011 * np.clip(1 + s / .03, 0, 1); n = np.array([-np.sin(an), np.cos(an)], np.float32); t = np.array([np.cos(an), np.sin(an)], np.float32)
            d = np.maximum(d, np.where((yz @ t) > 0, w - np.abs(yz @ n + .002 * g1), -1))
    near = np.abs(d) < .016; Q = P[near]; W = Q @ M.T + a
    dirv = np.concatenate([np.zeros((len(Q), 1), np.float32), Q[:, 1:]], 1); dirv /= np.linalg.norm(dirv, axis=1, keepdims=True) + 1e-6
    ch = heat(W, dirv @ M.T, seed, more); hot = ch > .02
    f, _ = blocks(Q[hot], (.038, .026, .026), seed)
    cut = np.zeros(len(Q), np.float32); cut[hot] = ch[hot] * (.0062 * sstep(.20, .02, f) + .0015)
    if fine: d[near] = d[near] + cut
    o = mesh(d, lo, H, M, a); L = o["lc"]
    o["char"] = heat(o["V"], o["N"], seed, more); f, i = blocks(L, (.038, .026, .026), seed)
    o["ash"] = o["char"] * sstep(.12, .24, f) * (np.random.default_rng(seed).uniform(0, 1, i.max() + 1)[i] > .45) * sstep(-.35, .25, o["N"][:, 2])
    v = CORE - [0, 0, .06] - o["V"]; r_ = np.linalg.norm(v, axis=1); face = (o["N"] * v).sum(1) / r_
    o["ember"] = o["char"] * np.maximum(sstep(.20, .03, f), .45 * sstep(.2, .8, face)) * sstep(.27, .13, r_) * sstep(.0, .55, face)
    o["end"] = np.clip(sstep(.7, .85, np.abs(o["N"] @ M[:, 0])), 0, 1)
    ang = np.degrees(np.arctan2(L[:, 2], L[:, 1])) % 360
    o["bark"] = sstep(r * .90, r * .99, np.hypot(L[:, 1], L[:, 2])) * sstep(200, 215, ang) * (1 - o["end"])
    o["lc"] = L + seed * 1.3
    return o


# ---------------------------------------------------------------- branch, stick
def limb(H, chains, seed, grain=1.0, twist=9.0, fine=True):
    """chains: lists of (x, y, z, radius); smooth union of round cones with twisted weathered grain."""
    from scipy.interpolate import CubicSpline
    segs = []
    for c in chains:
        c = np.array(c, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c[:, :3], axis=0), axis=1))]
        q = np.linspace(0, s[-1], max(4, int(s[-1] / .022))); m = CubicSpline(s, c)(q) if len(c) > 2 else np.stack([np.interp(q, s, c[:, k]) for k in range(4)], 1)
        segs.append((m, q))
    A = np.concatenate([m for m, _ in segs]); lo = np.maximum((A[:, :3] - A[:, 3:]).min(0) - .015, [-9, -9, -.004]); hi = (A[:, :3] + A[:, 3:]).max(0) + .015
    P = grid(lo, hi, H); sh = P.shape[:3]; P = P.reshape(-1, 3)
    # work only near the limb
    near = cKDTree(A[:, :3]).query(P, distance_upper_bound=.055, workers=1)[0] < .055; Q = P[near]
    d = np.full(len(Q), 1., np.float32); lc = np.zeros((len(Q), 3), np.float32); best = d.copy()
    for ci, (m, q) in enumerate(segs):
        dc = np.full(len(Q), 1., np.float32); l = np.zeros((len(Q), 3), np.float32)
        for (p0, p1, s0, s1) in zip(m[:-1], m[1:], q[:-1], q[1:]):
            ab = p1[:3] - p0[:3]; ln = np.linalg.norm(ab); raw = (Q - p0[:3]) @ (ab / ln); t = np.clip(raw / ln, 0, 1)
            first, last = s0 == 0, s1 == q[-1]
            off = Q - p0[:3] - t[:, None] * ab; dd = np.linalg.norm(off, axis=1) - (p0[3] + (p1[3] - p0[3]) * t)
            if first and ci == 0: dd = np.maximum(dd, -raw)                                            # broken, flat ends
            if last: dd = np.maximum(dd, raw - ln)
            u = dd < dc; dc[u] = dd[u]
            fr = frame(ab + [1e-4, 0, 0]); a = (s0 + t[u] * ln) * twist; oy, oz = off[u] @ fr[:, 1], off[u] @ fr[:, 2]
            l[u] = np.stack([s0 + raw[u], oy * np.cos(a) + oz * np.sin(a), -oy * np.sin(a) + oz * np.cos(a)], 1) + [ci * .9, 0, 0]
        u = dc < best; best[u] = dc[u]; lc[u] = l[u]; d = smin(d, dc, .016)
    g = vnoise(lc + seed, (.13, .0065, .0065), seed); g2 = vnoise(lc + seed, (.06, .0032, .0032), seed + 1)
    d = d + .0035 * grain * vnoise(Q, .045, seed + 2) + fine * grain * (.0021 * g + .0008 * g2)
    D = np.full(len(P), .05, np.float32); D[near] = d; D = D.reshape(sh)
    o = mesh(D, lo, H); i = cKDTree(Q[::2]).query(o["V"], workers=1)[1]; V = o["V"]
    o["lc"] = lc[::2][i] + seed; o["ember"] = o["ash"] = o["bark"] = o["end"] = np.zeros(len(V), np.float32)
    v = CORE + [0, 0, .10] - V; r = np.linalg.norm(v, axis=1)
    o["char"] = .55 * sstep(.20, .10, r + .03 * vnoise(V, .03, seed)) * sstep(-.4, .6, (o["N"] * v).sum(1) / r)
    return o


def branch(H, fine=True):
    c = lambda *p: [(*at(x, y, d), r) for x, y, d, r in p]
    return limb(H, [
        c((914, 493, .030, .0310), (902, 484, .034, .0305), (890, 475, .034, .0290), (876, 465, .032, .0260), (864, 457, .030, .0255), (847, 452, .020, .0215),
          (830, 446, .000, .0190), (817, 438, -.010, .0170), (804, 432, -.020, .0150), (790, 425, -.040, .0125)),
        c((866, 458, .028, .0190), (863.5, 448, .020, .0150), (862, 439, .008, .0120), (855, 429.5, -.010, .0085)),
        c((861.5, 441, .010, .0110), (864, 438.5, .012, .0070)),
        c((890, 477, .028, .0160), (895, 474.5, .015, .0120), (900, 472, .000, .0095)),
        c((888, 480, .020, .0170), (878, 482.5, -.010, .0110), (867, 485, -.045, .0050)),
        c((903, 482, .045, .0170), (909, 485, .070, .0140), (916, 488, .092, .0105)),
        c((795, 428, -.035, .0100), (791, 423.5, -.020, .0060))], 61, fine=fine)


def stick(H, fine=True):
    o = limb(H, [[(*at(828, 511, -.160), .0125), (*at(846, 532, -.320), .0165), (*at(858, 547, -.430), .0170), (*at(866, 555.5, -.505), .0165)]], 71, .75, 4, fine)
    o["char"] = sstep(-.24, -.18, o["V"][:, 1] + .02 * vnoise(o["V"], .012, 5)); return o


# ---------------------------------------------------------------- bed of ash and coals
def bed(H):
    rng = np.random.default_rng(9); R = .385; lo = [-R, -R, -.006]; P = grid(lo, [R, R, .125], H); sh = P.shape[:3]
    r = np.hypot(P[..., 0], P[..., 1]); W = P
    top = .040 * sstep(.36, .10, r) + .004 + .0055 * vnoise(W * [1, 1, 0], .05, 1) + .0022 * vnoise(W * [1, 1, 0], .012, 2)
    d = (P[..., 2] - top) * .8
    d = smax(d, r - .372 + .012 * vnoise(W * [1, 1, 0], .06, 3), .006)
    hot = np.zeros(sh, np.float32)
    lumps = [(*at(822.5, 513.5, -.165), .034, 1)]                                          # the ash-grey block in front
    while len(lumps) < 95:
        a = rng.uniform(0, 6.283); q = .30 * rng.uniform(0, 1) ** .62; s = rng.uniform(.012, .027) * (1.15 - q)
        lumps.append((q * np.cos(a), q * np.sin(a), .040 * sstep(.36, .10, q) + .004 + s * rng.uniform(.1, .75), s, 0))
    for x, y, z, s, big in lumps:
        i = [slice(max(0, int((c - 1.9 * s - l) / H)), max(0, int((c + 1.9 * s - l) / H) + 2)) for c, l in zip((x, y, z), lo)]
        Q = P[tuple(i)] - np.array([x, y, z], np.float32); e = None
        if 0 in Q.shape: continue
        U = np.linalg.qr(rng.normal(0, 1, (3, 3)))[0] if not big else frame(np.array([-.35, 1, .55]), 20)
        dim = np.array([1.35, .9, .8]) if not big else np.array([1.25, .8, .7])
        for ax_ in range(3):
            for sg in (-1, 1):
                n = U[:, ax_] * sg + rng.normal(0, .13, 3); n /= np.linalg.norm(n); p = Q @ n.astype(np.float32) - s * dim[ax_] * rng.uniform(.8, 1.05)
                e = p if e is None else smax(e, p, s * .22)
        e = e + .10 * s * vnoise(Q + x * 9, .009, 4)
        if big: e = np.maximum(e, .0016 - np.abs(vnoise(Q, .016, 8)) * .02 - np.maximum(-e - .004, 0))
        d[tuple(i)] = smin(d[tuple(i)], e, .0025)
    d = np.maximum(d, -P[..., 2])
    o = mesh(d, lo, H); V = o["V"]; r = np.hypot(V[:, 0] - .0, V[:, 1] + .02)
    n = vnoise(V, .035, 6) * .06
    o["glow"] = sstep(.25, .08, r + n)                                                     # hot only in the middle, under the logs
    o["ember"] = o["glow"] * np.clip(1.15 * sstep(.85, .35, o["open2"]) + .6 * sstep(.25, -.3, o["N"][:, 2]) * sstep(.045, .02, V[:, 2]), 0, 1)
    big = np.linalg.norm(V - at(822.5, 513.5, -.165), axis=1) < .06
    o["ember"][big] *= sstep(.045, .02, V[big, 2]); o["ash"] = np.where(big, 1., sstep(.25, .8, o["N"][:, 2]) * sstep(-.1, .5, vnoise(V, .018, 7)))
    return o


def pebbles(H, k):
    x, y, s = [(783.5, 555.5, .019), (911, 545, .013), (704, 541, .010), (745, 562, .008)][k]
    g = ground(x, y); o = stone(H * 1.6, (1, 0, 8, 9)[k], 50 + k); V = o["V"]                 # a stone of the ring, shrunk
    c = np.array([*(V[:, :2].min(0) + V[:, :2].max(0)) / 2, 0]); o["V"] = ((V - c) * (s / .11) + g).astype(np.float32); o["soot"][:] = 0; return o


def build(job):
    name, fn, args, H, out = job
    o = globals()[fn](H, *args); np.savez(f"{out}/{name}.npz", **o)
    if fn in ("log", "stone", "branch", "stick"):    # the same shape without cracks and chips: the game mesh is made from this
        c = globals()[fn](H * 1.3, *args, fine=False); np.savez(f"{out}/{name}_clean.npz", **{k: c[k] for k in "VF"})
    return name, len(o["V"])


if __name__ == "__main__":
    H, out = float(sys.argv[1]), sys.argv[2]; os.makedirs(out, exist_ok=True)
    jobs = [("bed", "bed", (), H, out), ("branch", "branch", (), H, out), ("stick", "stick", (), H, out)]
    jobs += [(f"log{i}", "log", a, H, out) for i, a in enumerate(LOGS)] + [(f"stone{i:02}", "stone", (i, i * 7 + 3), H, out) for i in range(len(TRACED))]
    jobs += [(f"pebble{i}", "pebbles", (i,), H, out) for i in range(4)]
    with Pool(4) as p:
        for r in p.imap_unordered(build, jobs, 1): print(*r, flush=True)

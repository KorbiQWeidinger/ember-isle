"""Sculpt every stone, log, branch and the bed of coals as signed distance fields, mesh them and paint masks per vertex.
Positions come from the concept picture (layout.py). Writes one .npz per part.
usage: sculpt.py voxel_size outdir"""
import os, sys
from multiprocessing import Pool
import numpy as np
from scipy.ndimage import map_coordinates, uniform_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes, label
from layout import at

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
# x, y, half width (along the ring), half depth, height, turn (degrees), seed
STONES = [
    (.028, -.405, .136, .100, .135, 2, 3), (-.222, -.340, .122, .100, .132, -22, 12), (-.375, -.170, .112, .098, .150, -58, 5),
    (-.440, .045, .105, .088, .140, -88, 8), (-.385, .225, .102, .090, .135, 58, 21), (-.250, .385, .104, .090, .152, 32, 6),
    (-.030, .455, .110, .080, .112, 3, 30), (.195, .405, .100, .085, .142, -28, 17), (.365, .222, .110, .086, .112, -58, 33),
    (.428, -.090, .122, .098, .158, 78, 41), (.282, -.300, .132, .102, .146, 38, 14)]


def stone(H, x, y, hx, hy, h, turn, seed):
    rng = np.random.default_rng(seed); pad = .02; hx, hy, h = hx * .92, hy * .92, h * .93
    lo = [-hx - pad, -hy - pad, -.012]; P = grid(lo, [hx + pad, hy + pad, h + pad], H)
    E = np.array([hx, hy, h * .56]); C = np.array([0, 0, h * .44], np.float32)
    dirs = []
    a0 = rng.uniform(0, 60)
    for i in range(5): dirs.append((a0 + i * 72 + rng.uniform(-20, 20), rng.uniform(-2, 24), rng.uniform(.80, .95)))       # flanks
    for i in range(3): dirs.append((a0 + 36 + i * 120 + rng.uniform(-30, 30), rng.uniform(34, 54), rng.uniform(.68, .82)))  # shoulders
    for i in range(4): dirs.append((a0 + i * 90 + rng.uniform(-25, 25), rng.uniform(-48, -34), rng.uniform(.80, .90)))    # undercut
    dirs.append((rng.uniform(0, 360), rng.uniform(72, 82), .86))
    d = None; q = 1.25
    for az, el, s in dirs:
        az, el = np.radians([az, el]); n = np.array([np.cos(az) * np.cos(el), np.sin(az) * np.cos(el), np.sin(el)])
        off = ((np.abs(E * n) ** q).sum()) ** (1 / q) * s
        p = (P - C) @ n.astype(np.float32) - off
        d = p if d is None else smax(d, p, rng.uniform(.002, .007))
    W = P + np.float32(seed * .37)
    d = d + .0016 * vnoise(W, .050, seed) + .0011 * vnoise(W, .020, seed + 1)
    d = chips(d, P, rng, 12, .0036, .045)
    lay = P @ np.array([.25, .15, .95], np.float32) + .006 * vnoise(W, .05, seed + 5)       # faint layering in the rock
    d = d + .0009 * vnoise(np.stack([lay * 9, W[..., 0], W[..., 1]], -1), .06, seed + 2) + .0008 * vnoise(W, .009, seed + 3)
    d = np.maximum(d, -P[..., 2])
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    M = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])
    o = mesh(d, lo, H, M, np.array([x, y, 0])); o["lc"] += seed * .7
    inward = np.clip(-(o["N"][:, :2] * o["V"][:, :2]).sum(1) / np.hypot(*o["V"][:, :2].T), 0, 1)
    o["soot"] = np.clip(inward * 1.2 * sstep(.13, .02, o["V"][:, 2]) + .35 * inward, 0, 1)
    return o


# ---------------------------------------------------------------- split logs
# picture position and depth of the low end and the high end; half thickness; faces (angle, distance, 1 = split 0 = bark); roll; seed
LOGS = [
    ((790, 520, -.215), (821, 457, .035), .053, [(90, .80), (8, .95), (-62, 1.0), (180, 1.02), (232, .95), (285, .9)], -24, 1),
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
    return sstep(.40, .58, more * sstep(.30, .16, r) + sstep(.36, .10, r) * (.80 + .36 * face - .30 * np.clip(N[..., 2], 0, 1)) + .13 * vnoise(W, .045, seed) + .06 * vnoise(W, .014, seed + 1))


def log(H, low, high, r, faces, roll, seed):
    rng = np.random.default_rng(seed + 100); more = (0, .16, .20, .16, .05)[seed - 1]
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
    d = d + .0017 * g1 + .0008 * g2
    d = np.maximum(d, .0011 - np.abs(vnoise(W3, (.40, .024, .024), seed + 3)) * .030 - np.maximum(-d - .006, 0) * 1.0)     # long splits along the grain
    for e, (s, tilt) in enumerate(((-P[..., 0], rng.uniform(-.2, .2, 2)), (P[..., 0] - Lg, rng.uniform(-.25, .25, 2)))):
        d = smax(d, s + yz @ tilt.astype(np.float32) + .0016 * g2 + .003 * vnoise(W3, .02, seed + 4 + e), .004)
        for k in range(3):                                                                  # drying cracks from the heart of each end
            an = rng.uniform(0, 6.28); w = .0011 * np.clip(1 + s / .03, 0, 1); n = np.array([-np.sin(an), np.cos(an)], np.float32); t = np.array([np.cos(an), np.sin(an)], np.float32)
            d = np.maximum(d, np.where((yz @ t) > 0, w - np.abs(yz @ n + .002 * g1), -1))
    near = np.abs(d) < .016; Q = P[near]; W = Q @ M.T + a
    dirv = np.concatenate([np.zeros((len(Q), 1), np.float32), Q[:, 1:]], 1); dirv /= np.linalg.norm(dirv, axis=1, keepdims=True) + 1e-6
    ch = heat(W, dirv @ M.T, seed, more); hot = ch > .02
    f, _ = blocks(Q[hot], (.030, .019, .019), seed)
    cut = np.zeros(len(Q), np.float32); cut[hot] = ch[hot] * (.0045 * sstep(.24, .0, f) + .0020)
    d[near] = d[near] + cut
    o = mesh(d, lo, H, M, a); L = o["lc"]
    o["char"] = heat(o["V"], o["N"], seed, more); f, i = blocks(L, (.030, .019, .019), seed)
    o["ash"] = o["char"] * sstep(.25, .6, f) * (np.random.default_rng(seed).uniform(0, 1, i.max() + 1)[i] > .35) * sstep(-.8, .0, o["N"][:, 2])
    v = CORE - [0, 0, .06] - o["V"]; r_ = np.linalg.norm(v, axis=1); face = (o["N"] * v).sum(1) / r_
    o["ember"] = o["char"] * sstep(.24, .02, f) * sstep(.33, .16, r_) * sstep(-.3, .4, face)
    o["end"] = np.clip(sstep(.7, .85, np.abs(o["N"] @ M[:, 0])), 0, 1)
    ang = np.degrees(np.arctan2(L[:, 2], L[:, 1])) % 360
    o["bark"] = sstep(r * .90, r * .99, np.hypot(L[:, 1], L[:, 2])) * sstep(200, 215, ang) * (1 - o["end"])
    o["lc"] = L + seed * 1.3
    return o


# ---------------------------------------------------------------- branch, stick
def limb(H, chains, seed, grain=1.0, twist=9.0):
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
    d = d + grain * (.0021 * g + .0008 * g2) + .0035 * grain * vnoise(Q, .045, seed + 2)
    d = np.maximum(d, .0009 * grain - np.abs(vnoise(lc + seed, (.26, .015, .015), seed + 3)) * .022 - np.maximum(-d - .004, 0))
    D = np.full(len(P), .05, np.float32); D[near] = d; D = D.reshape(sh)
    o = mesh(D, lo, H); i = cKDTree(Q[::2]).query(o["V"], workers=1)[1]; V = o["V"]
    o["lc"] = lc[::2][i] + seed; o["ember"] = o["ash"] = o["bark"] = o["end"] = np.zeros(len(V), np.float32)
    v = CORE + [0, 0, .10] - V; r = np.linalg.norm(v, axis=1)
    o["char"] = .55 * sstep(.20, .10, r + .03 * vnoise(V, .03, seed)) * sstep(-.4, .6, (o["N"] * v).sum(1) / r)
    return o


def branch(H):
    c = lambda *p: [(*at(x, y, d), r) for x, y, d, r in p]
    return limb(H, [
        c((914, 493, .030, .0310), (902, 484, .034, .0305), (890, 475, .034, .0290), (876, 465, .032, .0260), (864, 457, .030, .0255), (847, 452, .020, .0215),
          (830, 446, .000, .0190), (817, 438, -.010, .0170), (804, 432, -.020, .0150), (790, 425, -.040, .0125)),
        c((866, 458, .028, .0190), (863.5, 448, .020, .0150), (862, 439, .008, .0120), (855, 429.5, -.010, .0085)),
        c((861.5, 441, .010, .0110), (864, 438.5, .012, .0070)),
        c((890, 477, .028, .0160), (895, 474.5, .015, .0120), (900, 472, .000, .0095)),
        c((888, 480, .020, .0170), (878, 482.5, -.010, .0110), (867, 485, -.045, .0050)),
        c((903, 482, .045, .0170), (909, 485, .070, .0140), (916, 488, .092, .0105)),
        c((795, 428, -.035, .0100), (791, 423.5, -.020, .0060))], 61)


def stick(H):
    o = limb(H, [[(*at(828, 511, -.160), .0125), (*at(846, 532, -.320), .0165), (*at(858, 547, -.430), .0170), (*at(866, 555.5, -.505), .0165)]], 71, .75, 4)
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
    while len(lumps) < 125:
        a = rng.uniform(0, 6.283); q = .30 * rng.uniform(0, 1) ** .62; s = rng.uniform(.008, .021) * (1.15 - q)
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
    o["glow"] = sstep(.31, .14, r + n)                                                     # red-hot in the middle
    o["ember"] = o["glow"] * np.clip(sstep(.92, .55, o["open2"]) + sstep(.75, .3, o["open1"]) + .75 * sstep(.35, -.3, o["N"][:, 2]), 0, 1)
    big = np.linalg.norm(V - at(822.5, 513.5, -.165), axis=1) < .06
    o["ember"][big] *= sstep(.045, .02, V[big, 2]); o["ash"] = np.where(big, 1., sstep(.25, .8, o["N"][:, 2]) * sstep(-.1, .5, vnoise(V, .018, 7)))
    return o


def pebbles(H, k):
    x, y, s = [(783.5, 555.5, .019), (911, 545, .013), (704, 541, .010), (745, 562, .008)][k]
    from layout import ground
    g = ground(x, y); o = stone(H * 1.6, 0, 0, .10, .08, .115, 30 * k, 50 + k)          # a full-size stone, shrunk
    o["V"] = o["V"] * (s / .10) + g.astype(np.float32); o["soot"][:] = 0; return o


def build(job):
    name, fn, args, H, out = job
    o = globals()[fn](H, *args); np.savez(f"{out}/{name}.npz", **o); return name, len(o["V"])


if __name__ == "__main__":
    H, out = float(sys.argv[1]), sys.argv[2]; os.makedirs(out, exist_ok=True)
    jobs = [("bed", "bed", (), H, out), ("branch", "branch", (), H, out), ("stick", "stick", (), H, out)]
    jobs += [(f"log{i}", "log", a, H, out) for i, a in enumerate(LOGS)] + [(f"stone{i:02}", "stone", a, H, out) for i, a in enumerate(STONES)]
    jobs += [(f"pebble{i}", "pebbles", (i,), H, out) for i in range(4)]
    with Pool(4) as p:
        for r in p.imap_unordered(build, jobs, 1): print(*r, flush=True)

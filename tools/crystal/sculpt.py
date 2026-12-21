"""Sculpt the pedestal as a signed distance field, mesh it and paint masks per vertex.
Sizes come from fit.py; the back and right sides are invented (same shapes, other damage).
usage: sculpt.py voxel_size out.npz"""
import sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.interpolate import CubicSpline
from skimage.measure import marching_cubes

H = float(sys.argv[1]); OUT = sys.argv[2]
rng = np.random.default_rng(4)
L, Z0, Z1 = .265, -.012, .425
nx = int(2 * L / H) + 1; nz = int((Z1 - Z0) / H) + 1
ax = (np.arange(nx) * H - L).astype(np.float32); az = (np.arange(nz) * H + Z0).astype(np.float32)
X, Y, Z = np.meshgrid(ax, ax, az, indexing="ij", sparse=True)
aX, aY = np.abs(X), np.abs(Y)
FACE = [(X, -Y), (-Y, -X), (-X, Y), (Y, X)]     # (along, outwards): front, left, back, right


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * .25


def lattice(cell, seed):
    n = [int(np.ceil(s / cell)) + 3 for s in (2 * L, 2 * L, Z1 - Z0)]
    return np.random.default_rng(seed).uniform(-1, 1, n).astype(np.float32)


def sample(lat, cell, P):
    c = [(P[..., 0] + L) / cell + .5, (P[..., 1] + L) / cell + .5, (P[..., 2] - Z0) / cell + .5]
    c = [np.floor(q) + (lambda f: f * f * (3 - 2 * f))(q - np.floor(q)) for q in c]
    return map_coordinates(lat, c, order=1, mode="nearest")


def chip(d, p, n, depth, R):
    """Knock a flat facet off the stone at p; n points outwards."""
    n = np.asarray(n, float) / np.linalg.norm(n)
    s = tuple(slice(max(0, int((p[a] - R + (L if a < 2 else -Z0)) / H)),
                    max(0, int((p[a] + R + (L if a < 2 else -Z0)) / H) + 2)) for a in range(3))
    dx, dy, dz = X[s[0]] - p[0], Y[:, s[1]] - p[1], Z[:, :, s[2]] - p[2]
    if 0 in (dx.size, dy.size, dz.size): return
    r2 = (dx * dx + dy * dy + dz * dz) / (R * R)
    d[s] = smax(d[s], dx * n[0] + dy * n[1] + dz * n[2] + depth - (depth + .85 * R) * r2 * r2, .003)


def turn(q, u, o): return [(u, -o), (-o, -u), (-u, o), (o, u)][q]


def stone(profile, k, chips, size, corner=True):
    """Square stone with half width w(z) from [(z, w), ...], its edges knocked about."""
    z, w = np.array(profile).T
    f = lambda t: np.interp(t, z, w)
    slope = 1 / np.sqrt(1 + np.minimum(np.gradient(f(az), H) ** 2, 4))
    d = smax((smax(aX, aY, k * 1.4) - f(Z)) * slope[None, None], np.maximum(z[0] - Z, Z - z[-1]), k).astype(np.float32)
    lo, hi = max(z[0], 0), z[-1]
    for q in range(4):
        if corner:
            for t in rng.uniform(lo, hi, max(2, int((hi - lo) / .03))):
                chip(d, (*turn(q, f(t), f(t)), t), (*turn(q, .7, .7), rng.normal(0, .25)), rng.uniform(.002, .009) * size, rng.uniform(.03, .07) * size)
        for t, up in ((lo, -1), (hi, 1)):
            for u in rng.uniform(-1, 1, chips):
                chip(d, (*turn(q, u * f(t), f(t)), t), rng.normal(0, .2, 3) + [*turn(q, 0, .7), .7 * up],
                     rng.uniform(.003, .010) * size, rng.uniform(.03, .08) * size)
    return d


base = stone([(-.012, .234), (.064, .231)], .016, 8, 1.25)
step = stone([(.05, .200), (.100, .197)], .012, 6, .9)
neck = stone([(.290, .158), (.300, .161), (.345, .166)], .009, 4, .6)
cap = stone([(.340, .190), (.398, .192)], .018, 7, 1.35)

# body: flared, with a carved panel between two corner posts on every side
wz, ww = np.array([(.09, .180), (.12, .173), (.16, .162), (.208, .153), (.26, .148), (.31, .147)]).T
W = np.interp(Z, wz, ww)
body = stone(list(zip(wz, ww)), .009, 0, 1.0)
ZC, HZ, HU = .203, .082, .083


def knot():
    """Relief of the panel, 1 = raised strand, on a grid of u, v in -1..1 (traced from the concept)."""
    S = [([(-1.02, .20), (-.62, -.05), (-.30, -.36), (0, -.68), (.30, -.36), (.62, -.05), (1.02, .20)], .125),      # lower chevron
         ([(-.40, 1.05), (-.16, .62), (.12, .26), (.44, -.10), (.60, -.27)], .12),                              # crossed strands
         ([(.40, 1.05), (.16, .62), (-.12, .26), (-.44, -.10), (-.60, -.27)], .12),
         ([(-1.05, -.22), (-.66, -.40), (-.38, -.66), (-.22, -1.05)], .12),                                       # bottom arcs
         ([(1.05, -.22), (.66, -.40), (.38, -.66), (.22, -1.05)], .12)]
    for s in (-1, 1):
        S += [([(s * .92, .86), (s * .56, .86), (s * .66, .62), (s * .84, .44), (s * .84, .64)], .062),              # hooks in the corners
              ([(s * .92, -.52), (s * .90, -.88), (s * .58, -.88), (s * .66, -.70), (s * .76, -.72)], .066)]
    n = 401; g = np.linspace(-1, 1, n); U, V = np.meshgrid(g, g, indexing="ij"); best = np.full((n, n), -9.)
    for c, w in S:
        c = np.array(c); hard = w < .08
        t = np.linspace(0, len(c) - 1, 90)
        p = np.stack([np.interp(t, np.arange(len(c)), c[:, i]) for i in (0, 1)], 1) if hard else CubicSpline(np.arange(len(c)), c)(t)
        for u, v in p: best = np.maximum(best, w - np.hypot(U - u, V - v))
    dia = .17 - (np.abs(U) * 1.15 + np.abs(V - .02)) * .8
    best = np.maximum(best, dia)
    return np.clip(best / .05 + .5, 0, 1).astype(np.float32)


K = knot()
for q, (U, O) in enumerate(FACE):
    aU = np.abs(U)
    s = lambda e, w: np.clip(e / w + .5, 0, 1)
    dz = np.maximum(np.abs(Z - ZC) - HZ, 0)
    inpanel = s(.101 - aU, .004) * s(.305 - Z, .004) * s(Z - .100, .004)
    groove = np.clip(1 - np.abs(aU - .101) / .0055, 0, 1)
    field = s(HU - aU, .003) * s(HZ - np.abs(Z - ZC), .003)
    k = map_coordinates(K, [np.broadcast_to((np.clip(U / HU, -1, 1) + 1) * 200, body.shape),
                            np.broadcast_to((np.clip((Z - ZC) / HZ, -1, 1) + 1) * 200, body.shape)], order=1)
    cut = .007 * inpanel + .011 * groove + .0095 * field * (1 - k)
    body = np.where(O > .09, np.maximum(body, (O - W + cut) * .8), body)
    del k, cut
# the big breaks one sees on the posts in the picture
for p, n, dep, R in [((-.152, -.152, .225), (-.8, -.5, .2), .013, .055), ((-.165, -.165, .15), (-.4, -.9, .1), .008, .06),
                     ((.150, -.150, .235), (.9, -.4, .2), .011, .05), ((-.150, .150, .25), (-.9, .4, 0), .010, .05), ((.155, .155, .19), (.6, .7, .2), .012, .055)]:
    chip(body, p, n, dep, R)

# cap: a ring cut round a shallow dish, and the broken notch in the front edge
r = np.hypot(X, Y)
cap = np.maximum(cap, Z - (.397 - .0065 * np.clip(1 - np.abs(r - .136) / .006, 0, 1) - .004 * np.clip((.132 - r) / .02, 0, 1)))
for p, n, dep, R in [((.055, -.195, .395), (.1, -.7, .7), .015, .045), ((-.195, .02, .395), (-.7, 0, .7), .013, .04), ((-.12, -.195, .39), (0, -.8, .6), .008, .07)]:
    chip(cap, p, n, dep, R)

D = base
for d in (step, body, neck, cap): np.minimum(D, d, out=D)
del step, body, neck, cap


def crack(q, line, w, width=.0034, depth=.015):
    """V-shaped crack along a (u, z) polyline on face q; w = half width of the stone there."""
    U, O = FACE[q]; pts = []
    for a, b in zip(line[:-1], line[1:]):
        a, b = np.array(a), np.array(b); n = max(2, int(np.linalg.norm(b - a) / .013))
        pts += [a + (b - a) * t + rng.normal(0, .002, 2) for t in np.linspace(0, 1, n, endpoint=False)]
    pts.append(np.array(line[-1])); best = np.float32(9)
    for a, b in zip(pts[:-1], pts[1:]):
        ab = b - a; t = np.clip(((U - a[0]) * ab[0] + (Z - a[1]) * ab[1]) / (ab @ ab), 0, 1)
        best = np.minimum(best, np.hypot(U - a[0] - t * ab[0], Z - a[1] - t * ab[1]))
    inside = w - O
    np.maximum(D, -np.where(O > .02, np.maximum(best - width * np.clip(1 - inside / depth, 0, 1.4), inside - depth), 1), out=D)


crack(0, [(.055, .40), (.062, .372), (.085, .35), (.10, .335)], .192, .0045, .02)
crack(1, [(-.02, .40), (-.012, .37), (-.02, .335)], .192, .004, .018)
crack(2, [(-.07, .40), (-.05, .37), (-.055, .335)], .192)
crack(3, [(.06, .40), (.05, .372), (.075, .335)], .192, .004)
crack(0, [(.085, .105), (.105, .07), (.13, .035), (.135, .0)], .232, .0028, .030)
crack(0, [(.045, .066), (.025, .03), (.01, .0)], .232, .0028, .016)
crack(1, [(.05, .066), (.06, .035), (.045, .0)], .232, .0028, .016)
crack(2, [(.09, .105), (.075, .05), (.09, .0)], .232, .0028, .030)
crack(3, [(-.06, .066), (-.07, .03), (-.05, .0)], .232, .0028, .016)

near = np.abs(D) < .02                          # hand-hewn unevenness
i, j, l = np.nonzero(near); P = np.stack([ax[i], ax[j], az[l]], -1)
for cell, amp, seed in ((.085, .0022, 1), (.034, .0009, 2), (.013, .0006, 3)): D[near] += amp * sample(lattice(cell, seed), cell, P)
D -= .0012
D = np.maximum(D, -Z)
V, F, _, _ = marching_cubes(D, 0, spacing=(H, H, H), allow_degenerate=False)
V = (V + [-L, -L, Z0]).astype(np.float32)
fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
if (fn * V[F[:, 0]]).sum() < 0: F = F[:, ::-1]; fn = -fn
N = np.stack([np.bincount(F.ravel(), np.repeat(fn[:, a], 3), len(V)) for a in range(3)], 1).astype(np.float32)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
field = lambda P: map_coordinates(D, [(P[:, 0] + L) / H, (P[:, 1] + L) / H, (P[:, 2] - Z0) / H], order=1, mode="nearest")

# masks: openness (0 in crevices) at two scales, worn edges, and a little moss low down
open1 = np.clip(field(V + N * .008) / .008, 0, 1); open2 = np.clip(field(V + N * .030) / .030, 0, 1)
convex = 1 - np.clip(-field(V - N * .008) / .008, 0, 1)
n1, n2, n3 = (sample(lattice(c, s), c, V) for c, s in ((.075, 11), (.028, 12), (.009, 13)))
up = np.clip(N[:, 2], 0, 1)
low = np.clip((.17 - V[:, 2]) / .10, 0, 1)
ledge = np.exp(-((V[:, 2, None] - np.array([.064, .102])) / .016) ** 2).max(1)
m = .55 * up * low + .7 * (1 - open2) * low + .5 * ledge + .6 * n1 + .35 * n2 + .2 * n3 - .86 - .8 * convex
m = np.where((N[:, 2] < -.5) | (V[:, 2] > .3), 0, m)
moss = np.clip(m / .4 + .1, 0, 1); moss = moss * moss * (3 - 2 * moss)
np.savez(OUT, V=V, F=F.astype(np.int32), moss=moss, open1=open1, open2=open2, convex=convex, inside=np.zeros(len(V)), var=n1)
print("verts", len(V), "tris", len(F), V.min(0), V.max(0), "moss", moss.mean())

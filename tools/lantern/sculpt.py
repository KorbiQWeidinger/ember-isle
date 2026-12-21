"""Sculpt the lantern stone as a signed distance field, mesh it, and paint masks per vertex.
Dimensions come from the camera fit of the concept image (fit.py). Writes stone.npz.
usage: sculpt.py voxel_size out.npz"""
import sys
import numpy as np
from scipy.ndimage import zoom, map_coordinates
from skimage.measure import marching_cubes

H = float(sys.argv[1]); OUT = sys.argv[2]
rng = np.random.default_rng(7)
L = 0.36; Z0, Z1 = -0.015, 1.72
nx = int(2 * L / H) + 1; nz = int((Z1 - Z0) / H) + 1
ax = (np.arange(nx) * H - L).astype(np.float32)
az = (np.arange(nz) * H + Z0).astype(np.float32)


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def lattice(cell, seed):
    """Smooth random volume with features about `cell` metres wide, value range about -1..1."""
    r = np.random.default_rng(seed)
    n = [int(np.ceil(s / cell)) + 3 for s in (2 * L, 2 * L, Z1 - Z0)]
    return r.uniform(-1, 1, n).astype(np.float32)


def sample(lat, cell, P, order=1):
    c = [(P[..., 0] + L) / cell + 0.5, (P[..., 1] + L) / cell + 0.5, (P[..., 2] - Z0) / cell + 0.5]
    if order == 1:  # smoothstep for a softer look than plain trilinear
        c = [np.floor(q) + (lambda f: f * f * (3 - 2 * f))(q - np.floor(q)) for q in c]
    return map_coordinates(lat, c, order=order, mode="nearest")


D = np.full((nx, nx, nz), 1.0, np.float32)


def region(zlo, zhi, half=None, pad=0.03):
    k = slice(max(0, int((zlo - pad - Z0) / H)), min(nz, int((zhi + pad - Z0) / H) + 1))
    h = min(L, (half or L) + pad)
    i = slice(max(0, int((L - h) / H)), min(nx, int((L + h) / H) + 2))
    X, Y, Z = np.meshgrid(ax[i], ax[i], az[k], indexing="ij", sparse=True)
    return (i, i, k), X, Y, Z


def chip(d, X, Y, Z, idx, p, n, depth, R):
    """Knock a flat facet off an edge at p; n points out of the stone."""
    lo = [max(0, int((p[a] - R * 1.05 + (L if a < 2 else -Z0)) / H) - idx[a].start) for a in range(3)]
    hi = [int((p[a] + R * 1.05 + (L if a < 2 else -Z0)) / H) + 2 - idx[a].start for a in range(3)]
    s = tuple(slice(l, max(l, h)) for l, h in zip(lo, hi))
    x, y, z = X[s[0]], Y[:, s[1]], Z[:, :, s[2]]
    if 0 in (x.size, y.size, z.size): return
    dx, dy, dz = x - p[0], y - p[1], z - p[2]
    h = dx * n[0] + dy * n[1] + dz * n[2]
    r2 = (dx * dx + dy * dy + dz * dz) / (R * R)
    d[s] = smax(d[s], h + depth - (depth + .85 * R) * r2 * r2, 0.003)   # flat in the middle, gone before R


def wear(d, X, Y, Z, idx, w, zlo, zhi, count=5, size=1.0, vertical=True, reach=1.0):
    size *= 1.12
    """Chips along the four vertical corners and the top and bottom edges of a square stone."""
    for q in range(4):
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][q]
        rot = lambda a, b: (a * c - b * s, a * s + b * c)
        if vertical:
            for z in rng.uniform(zlo, zhi, max(2, int((zhi - zlo) / 0.035))):
                px = rot(w(z), w(z)); nn = rng.normal(0, .22, 3) + [*rot(.7, .7), 0]
                chip(d, X, Y, Z, idx, (*px, z), nn / np.linalg.norm(nn), rng.uniform(.002, .010) * size, rng.uniform(.03, .08) * size)
        for z, up in ((zlo, -1), (zhi, 1)):
            for t in rng.uniform(-reach, reach, count):
                px = rot(w(z), t * w(z)); nn = rng.normal(0, .22, 3) + [*rot(.7, 0), .7 * up]
                chip(d, X, Y, Z, idx, (*px, z), nn / np.linalg.norm(nn), rng.uniform(.002, .009) * size, rng.uniform(.03, .09) * size)


def tier(profile, k=0.014, chips=5, size=1.0, zs=None):
    """Square stone with half width w(z) from [(z, w), ...]."""
    z, w = np.array(profile).T
    f = lambda q: np.interp(q, z, w)
    idx, X, Y, Z = region(z[0], z[-1], w.max())
    slope = np.gradient(f(az[idx[2]]), H); slope = 1 / np.sqrt(1 + np.minimum(slope ** 2, 4))
    side = (smax(np.abs(X), np.abs(Y), k * 1.4) - f(Z)) * slope[None, None]
    d = smax(side, np.maximum(z[0] - Z, Z - z[-1]), k).astype(np.float32)
    lo, hi = zs or (z[0], z[-1])
    wear(d, X, Y, Z, idx, f, lo, hi, chips, size)
    return idx, X, Y, Z, d


def put(idx, d): D[idx] = np.minimum(D[idx], d)


def face_coords(X, Y, q):
    """u along the face, out = distance outwards, for face q (0 front -Y, 1 left -X, 2 back, 3 right)."""
    return [(X, -Y), (-Y, -X), (-X, Y), (Y, X)][q]


def crack(q, line, zlo, zhi, w, width=0.0035, depth=0.014):
    """Cut a V-shaped crack along a (u, z) polyline on face q of the current field."""
    idx, X, Y, Z = region(zlo, zhi, 0.30)
    U, O = face_coords(X, Y, q)
    best = None
    pts = []
    for a, b in zip(line[:-1], line[1:]):     # jitter so it does not look ruled
        a, b = np.array(a), np.array(b)
        n = max(2, int(np.linalg.norm(b - a) / 0.014))
        for t in np.linspace(0, 1, n, endpoint=False): pts.append(a + (b - a) * t + rng.normal(0, .0022, 2))
    pts.append(np.array(line[-1]))
    for i, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
        ab = b - a; t = np.clip(((U - a[0]) * ab[0] + (Z - a[1]) * ab[1]) / (ab @ ab), 0, 1)
        dist = np.hypot(U - a[0] - t * ab[0], Z - a[1] - t * ab[1]) + 0.0025 * i / len(pts)
        best = dist if best is None else np.minimum(best, dist)
    inside = w(Z) - O                         # depth below the nominal face
    cut = np.maximum(best - width * np.clip(1 - inside / depth, 0, 1.4), inside - depth)
    D[idx] = np.maximum(D[idx], -np.where(O > 0.02, cut, 1.0))


# --- stones, bottom to top (metres) ---
base = [(-.01, .290), (.098, .290), (.112, .284)]
put(*[tier(base, .018, 7, 1.25, (0.0, .11))[i] for i in (0, 4)])
tier2 = [(.09, .240), (.205, .237), (.262, .172)]
idx, X, Y, Z, d = tier(tier2, .016, 7, 1.2, (.116, .205))
for q in range(4):                             # joints between the blocks of this course
    U, O = face_coords(X, Y, q)
    for u in ((-.168, .178) if q % 2 == 0 else (.165, -.15)):
        d = np.maximum(d, -np.maximum(np.abs(U - u) - .004, .222 - O))
put(idx, d)
ped = [(.250, .176), (.262, .181), (.298, .182), (.330, .168), (.370, .147), (.42, .130), (.484, .1235),
       (.54, .129), (.585, .147), (.612, .157), (.642, .156)]
put(*[tier(ped, .012, 6, 1.0)[i] for i in (0, 4)])
plat = [(.640, .150), (.652, .163), (.690, .199), (.712, .226), (.716, .252), (.790, .252)]
put(*[tier(plat, .012, 8, 1.1, (.718, .790))[i] for i in (0, 4)])
put(*[tier([(.77, .214), (.820, .213)], .008, 4, .6)[i] for i in (0, 4)])

# firebox: four pillars with a recessed frame round each opening
idx, X, Y, Z, d = tier([(.80, .190), (1.25, .190)], .010, 0, 1.0, (.83, 1.2))
bx = lambda a, b, hz, zc: np.maximum(np.maximum(np.abs(X) - a, np.abs(Y) - b), np.abs(Z - zc) - hz)
for w, zlo, zhi, dep in ((.139, .853, 1.193, .182), (.127, .865, 1.180, 0)):
    zc, hz = (zlo + zhi) / 2, (zhi - zlo) / 2
    cut = np.minimum(bx(w, 1, hz, zc), bx(1, w, hz, zc)) if dep == 0 else np.minimum(
        np.maximum(bx(w, 1, hz, zc), dep - np.abs(Y)), np.maximum(bx(1, w, hz, zc), dep - np.abs(X)))
    d = smax(d, -cut, .006)
d = smax(d, -bx(.143, .143, .17, 1.02), .01)   # hollow inside
put(idx, d)

# roof
idx, X, Y, Z = region(1.225, 1.50)
aX, aY = np.abs(X), np.abs(Y)
m = np.maximum(aX, aY); s = (np.minimum(aX, aY) / np.maximum(m, 1e-4)) ** 2.6
face = np.interp(m, [0, .085, .12, .15, .20, .25, .32], [1.50, 1.490, 1.462, 1.424, 1.362, 1.318, 1.288])
ridge = np.interp(m, [0, .085, .123, .186, .233, .287, .332], [1.50, 1.494, 1.466, 1.380, 1.338, 1.330, 1.348])
top = face + (ridge - face) * s
bar = np.clip((.024 - np.abs(aX - aY)) / .010, 0, 1)
top = top + .013 * bar * bar * (3 - 2 * bar)    # raised hip ridge


def strokes():
    """Flame carving, traced from the concept: image px on the front roof face -> (u, m)."""
    S = [[(622, 138), (652, 182), (680, 235), (716, 276)],
         [(728, 222), (768, 280), (768, 325), (742, 352)],
         [(642, 192), (616, 248), (645, 305), (688, 334), (720, 340)],
         [(570, 240), (594, 298), (650, 345), (738, 385)],
         [(800, 285), (823, 320), (796, 355), (764, 384)]]
    S = [[(238 + .595 * x, 286 + .595 * y) for x, y in c] for c in S]
    out = []
    for c in S:
        c = np.array(c, float); t = np.linspace(0, len(c) - 1, 200)
        from scipy.interpolate import CubicSpline
        p = CubicSpline(np.arange(len(c)), c)(t)
        out.append((np.c_[(p[:, 0] - 650 - 551 * ((p[:, 1] - 440) / 150 * .135)) / 918, .135 + (p[:, 1] - 365) / 150 * .135], np.sin(np.linspace(.25, np.pi - .25, 200))))
    return out


g = np.linspace(-L, L, 721); GU, GM = np.meshgrid(g, g, indexing="ij")
carve = np.zeros_like(GU)
for p, taper in strokes():
    for (u, v), t in zip(p, taper):
        carve = np.maximum(carve, np.clip(1 - np.hypot(GU - u, GM - v) / (.0098 * (.45 + .55 * t)), 0, 1))
for q in range(4):
    U, O = face_coords(X, Y, q)
    c = map_coordinates(carve, [(np.broadcast_to(U, m.shape) + L) / (2 * L) * 720,
                                (np.broadcast_to(O, m.shape) + L) / (2 * L) * 720], order=1)
    top = top - .017 * np.sqrt(c) * (O > 0.05)
lim = .304 + np.clip((Z - 1.231) / .11, 0, 1) * (.012 + .022 * s)
bottom = 1.231 + .010 * s * np.clip((m - .2) / .1, 0, 1)
d = smax(smax((Z - top) * .82, bottom - Z, .008), m - lim, .010).astype(np.float32)
fw = lambda z: .312
wear(d, X, Y, Z, idx, fw, 1.236, 1.288, 9, 1.1, vertical=False, reach=.68)  # leave the upswept corners thick
for sx in (-1, 1):
    for sy in (-1, 1):
        nn = np.array([sx * .75, sy * .75, .25]) + rng.normal(0, .12, 3)      # blunt the upswept tips
        chip(d, X, Y, Z, idx, (sx * .336, sy * .336, 1.335), nn / np.linalg.norm(nn), .006, .09)
put(idx, d)

put(*[tier([(1.46, .091), (1.526, .089)], .008, 4, .7, (1.485, 1.526))[i] for i in (0, 4)])
idx, X, Y, Z = region(1.51, 1.70, .1)
fz, fr = np.array([(1.51, .078), (1.53, .078), (1.546, .070), (1.572, .084), (1.600, .090), (1.622, .083), (1.645, .062),
                   (1.668, .040), (1.690, .029), (1.700, .016), (1.703, 0)]).T
d = np.maximum((np.hypot(X, Y) - np.interp(Z, fz, fr)) * .75, Z - 1.697).astype(np.float32)
for _ in range(26):
    a = rng.uniform(0, 2 * np.pi); z = rng.uniform(1.56, 1.69); r = np.interp(z, fz, fr)
    nn = np.array([np.cos(a), np.sin(a), (z - 1.61) * 9]); nn /= np.linalg.norm(nn)
    chip(d, X, Y, Z, idx, (r * np.cos(a), r * np.sin(a), z), nn, rng.uniform(.002, .005), .04)
put(idx, d)

# --- cracks, traced from the concept on the front, invented on the hidden sides ---
wp = lambda z: np.interp(z, *np.array(ped).T); con = lambda w: (lambda z: w)
zz = lambda y: .298 + (1610 - y) / 1121; uu = lambda x: (x - 598) / 918
K = lambda *p: [(uu(x), zz(y)) for x, y in p]
crack(0, K((700, 1380), (655, 1412), (628, 1432), (622, 1480), (566, 1520), (560, 1606)), .28, .52, wp, .005, .018)
crack(0, K((622, 1480), (655, 1520), (680, 1572)), .28, .45, wp, .0035)
crack(0, K((570, 1330), (590, 1365)), .48, .58, wp, .004)
crack(1, [(.02, .44), (-.03, .38), (-.05, .32), (-.09, .28)], .26, .46, wp, .004)
crack(2, [(-.10, .60), (-.04, .55), (-.02, .47), (.05, .42), (.06, .33)], .30, .62, wp, .005, .018)
crack(3, [(.12, .33), (.06, .37), (.03, .45), (-.02, .48)], .30, .50, wp, .004)
crack(0, [(-.10, .79), (-.055, .765), (-.02, .735), (.0, .715)], .70, .80, con(.252), .004)
crack(2, [(.12, .79), (.08, .755), (.09, .715)], .70, .80, con(.252), .004)
crack(0, [(.10, .11), (.05, .07), (.055, .03), (.03, .0)], .0, .12, con(.290), .005, .018)
crack(3, [(-.10, .11), (-.06, .06), (-.09, .0)], .0, .12, con(.290), .005)
crack(1, [(.13, .11), (.10, .05), (.12, .0)], .0, .12, con(.290), .004)

# hand-hewn unevenness
X, Y, Z = np.meshgrid(ax, ax, az, indexing="ij", sparse=True)
for cell, amp, seed in ((.085, .0034, 1), (.034, .0015, 2), (.013, .0006, 3)):
    lat = lattice(cell, seed)
    for k in range(0, nz, 64):
        ks = slice(k, k + 64); near = np.abs(D[:, :, ks]) < .02
        i, j, l = np.nonzero(near)
        D[:, :, ks][near] += amp * sample(lat, cell, np.stack([ax[i], ax[j], az[ks][l]], -1))
D -= .0018                                    # the noise and chips eat a little: match the measured outline
D = np.maximum(D, -az[None, None])             # flat underside
V, F, N, _ = marching_cubes(D, 0, spacing=(H, H, H), allow_degenerate=False)
V = (V + [-L, -L, Z0]).astype(np.float32)
from scipy.sparse import coo_matrix            # keep the one connected stone, drop loose crumbs
from scipy.sparse.csgraph import connected_components
_, lab = connected_components(coo_matrix((np.ones(len(F)), (F[:, 0], F[:, 1])), shape=(len(V),) * 2) + coo_matrix((np.ones(len(F)), (F[:, 1], F[:, 2])), shape=(len(V),) * 2), directed=False)
main = np.argmax(np.bincount(lab)); keep = lab == main; remap = np.cumsum(keep) - 1
F = remap[F[keep[F[:, 0]]]]; V = V[keep]
F = F[:, ::-1] if ((np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]) * V[F[:, 0]]).sum() < 0) else F
fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
N = np.zeros_like(V)
for a in range(3): np.add.at(N, F[:, a], fn)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12


def field(P): return map_coordinates(D, [(P[:, 0] + L) / H, (P[:, 1] + L) / H, (P[:, 2] - Z0) / H], order=1, mode="nearest")


# masks: openness (0 in crevices, 1 on edges) at two scales, then moss
open1 = np.clip(field(V + N * .010) / .010, 0, 1); open2 = np.clip(field(V + N * .035) / .035, 0, 1)
edge = np.clip((-field(V - N * .008) / .008), 0, 1)      # below 1 near convex edges
convex = 1 - edge
nz1 = sample(lattice(.075, 11), .075, V); nz2 = sample(lattice(.028, 12), .028, V); nz3 = sample(lattice(.009, 13), .009, V)
up = np.clip(N[:, 2], 0, 1); side = 1 - np.abs(N[:, 2])
inside = (np.maximum(np.abs(V[:, 0]), np.abs(V[:, 1])) < .150) & (V[:, 2] > .84) & (V[:, 2] < 1.22)
ledge = np.exp(-((V[:, 2, None] - np.array([.215, .118, .285, .83, .795, 1.30, 1.49])) / .022) ** 2).max(1)
drip = np.clip(sample(lattice(.045, 14), .045, V * [1, 1, .35] + [0, 0, .5]) * 1.5, 0, 1) * np.exp(-np.abs(((V[:, 2] + .01) % .1) - .05) / .1)
m = 1.05 * up * (up > .25) + .75 * (1 - open2) * (N[:, 2] > -.4) + .45 * ledge * (N[:, 2] > -.3) + .95 * drip * side
m += .55 * nz1 + .35 * nz2 + .22 * nz3 - .66 - .9 * convex
m -= .55 * ((V[:, 2] > 1.31) & (V[:, 2] < 1.47) & (np.abs(np.abs(V[:, 0]) - np.abs(V[:, 1])) > .09))  # keep the carvings readable
m = np.where(inside | (N[:, 2] < -.55), 0, m)
moss = np.clip(m / .40 + .1, 0, 1); moss = moss * moss * (3 - 2 * moss)
tuft = .6 + .4 * sample(lattice(.0065, 15), .0065, V) + .35 * nz3
V += N * (moss ** 1.5 * .0050 * np.clip(tuft, .1, 1.5))[:, None].astype(np.float32)
V[:, 2] = np.maximum(V[:, 2], 0)
np.savez(OUT, V=V, F=F.astype(np.int32), moss=moss, open1=open1, open2=open2, convex=convex, inside=inside, var=nz1)
print("verts", len(V), "tris", len(F), "bounds", V.min(0), V.max(0), "moss", moss.mean())

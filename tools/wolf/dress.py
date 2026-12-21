"""Step 2: stone facets, stone scales, ice crystals, teeth and claws; the game mesh.

    python dress.py <work dir>

Reads shape.npz, writes wolf.npz: one low-poly mesh with a `part` per face corner set and
part-local coordinates that surface.py paints from. Scales and crystals sit where the side
view shows them; the second side is a mirror image, and the belly and the insides of the
legs are inferred.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape
from scipy.spatial import cKDTree

BODY, SCALE, ICE, TOOTH, EYE = range(5)
rng = np.random.default_rng(11)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        for k in range(3):
            n[:, k] += np.bincount(f[:, i], c[:, k], len(v))
    return unit(n)


TAIL = np.array([q for q, _ in shape.TAIL])


def along_tail(p):
    best, pos, way = np.full(len(p), 9.0), np.zeros(len(p)), np.zeros_like(p)
    for i, (a, b) in enumerate(zip(TAIL, TAIL[1:])):
        ab = b - a
        t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
        d = np.linalg.norm(p - a - t[:, None] * ab, axis=1)
        m = d < best
        best[m], pos[m], way[m] = d[m], (i + t[m]) / (len(TAIL) - 1), ab / np.linalg.norm(ab)
    return pos, best, way


def masks(p, n):
    """Where things are. p, n with x >= 0."""
    x, f, z = p.T
    tp, td, tw = along_tail(p)
    m = dict(tailpos=tp, taildir=tw)
    m["tail"] = (td < .085) & (f < -.47) & ((x < .068) | (f < -.60)) & (z > .2)
    line = f - .62 + (z - .92) * .30                          # face begins in front of this
    ear = (np.linalg.norm(p - np.clip((p - shape.EAR[0]) @ (shape.EAR[1] - shape.EAR[0]) / .033, -.1, 1)[:, None]
                          * (shape.EAR[1] - shape.EAR[0]) - shape.EAR[0], axis=1) < .068) & (z > 1.03)
    m["ear"], m["face"] = ear, line
    limb = ((f > .16) & (f < .50) & (x > .10) & (z < .62)) | ((f < -.16) & (x > .06) & (z < .60) & ~m["tail"])
    m["limb"] = limb
    return m


# ---- stone facets ------------------------------------------------------------------

def poisson(p, radius, order=None):
    """Greedy pick of points no closer than their own radius."""
    tree = cKDTree(p)
    dead = np.zeros(len(p), bool)
    out = []
    for i in (rng.permutation(len(p)) if order is None else order):
        if not dead[i]:
            out.append(i)
            dead[tree.query_ball_point(p[i], radius[i])] = True
    return np.array(out)


def cell_size(p, n):
    m = masks(p, n)
    x, f, z = p.T
    s = np.full(len(p), .100)
    s = np.where((z < .50), .070, s)
    s = np.where((z < .30), .055, s)
    s = np.where((z < .13), .035, s)
    s = np.where(m["face"] > .02, .046, s)
    s = np.where(f > .84, .026, s)
    return s


def facet_strength(p):
    x, f, z = p.T
    k = .85 - .30 * ss(.50, .20, z) - .35 * ss(.16, .10, z)
    belly = ss(.70, .62, z + .25 * np.maximum(f, 0)) * ss(.17, .12, x) * ss(-.25, -.15, f) * ss(.35, .25, f)
    k = k * (1 - .7 * belly)
    k = np.where(f > .60, k * (1 - .55 * ss(.62, .80, f)), k)
    eye = np.linalg.norm(p - shape.EYE, axis=1)
    k = k * ss(.026, .05, eye)
    mouth = (f > .74) & (x < .07) & (z < .88)
    return np.where(mouth | masks(p, p)["ear"], 0, k)


class Stones:
    """Voronoi cells on the body; each is pushed towards a slightly tilted plane."""

    def __init__(self, v, n):
        ids = np.nonzero(v[:, 0] >= 0)[0]
        ids = ids[rng.permutation(len(ids))[:60000]]
        q = v[ids]
        pick = poisson(q, cell_size(q, n[ids]))
        self.c = q[pick]
        near = cKDTree(q)
        avg = np.array([n[ids][near.query_ball_point(c, .02)].mean(0) for c in self.c])
        self.n = unit(unit(avg) + rng.normal(0, .10, avg.shape))
        t = unit(np.cross(self.n, rng.normal(0, 1, self.n.shape) * [.6, .6, 1.4]))
        self.n1, self.n2 = unit(self.n + .30 * t), unit(self.n - .22 * t)
        self.tree = cKDTree(self.c)
        self.size = cell_size(self.c, self.n)
        self.tone = rng.random(len(self.c))
        self.bare = coat(self.c, self.n)[0] == 0           # no bulges underneath scales

    def look(self, p):
        """Cell of each point, distance to the nearest joint between stones."""
        warp = .006 * np.sin(p[:, [1, 2, 0]] * 55 + 1.7 * p[:, [2, 0, 1]] * 37)
        d, i = self.tree.query(p + warp, k=2)
        gap = np.linalg.norm(self.c[i[:, 1]] - self.c[i[:, 0]], axis=1)
        return i[:, 0], (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.maximum(gap, 1e-6))

    def height(self, p, n):
        i, joint = self.look(p)
        # two planes meeting in a ridge, like a split stone
        drop = np.minimum(*[((self.c[i] - p) * q[i]).sum(1) / np.maximum((n * q[i]).sum(1), .5) for q in (self.n1, self.n2)])
        size = self.size[i]
        k = facet_strength(p) * self.bare[i]
        # Flat in the middle, bevelled down to the joint: keeps the surface in one piece.
        h = np.clip(drop + .10 * size, -.12 * size, .24 * size) * k * ss(0, .15 * size, joint)
        groove = np.maximum(1 - joint / (.0045 + .03 * size), 0) ** 1.3
        return h - groove * .07 * size * np.minimum(k * 1.6, 1)


# ---- building blocks: every part is (v, f, uvw, tone, base) ---------------------------
# uvw: u = 0 base .. 1 tip, v = -1 .. 1 across, w = free for the painter

parts = []


def add(kind, v, f, uvw, tone, icy, base, both=True):
    v, f, uvw = np.asarray(v, float), np.asarray(f, int), np.asarray(uvw, float)
    parts.append((kind, v, f, uvw, tone, icy, np.asarray(base, float)))
    if both:
        s = np.array([-1, 1, 1.0])
        parts.append((kind, v * s, f[:, ::-1], uvw, tone, icy, np.asarray(base, float) * s))


def frame(way, up):
    way = unit(way)
    up = unit(up - way * (up @ way))
    return way, up, np.cross(way, up)


def scale(at, way, up, length, width, lift, icy, thick=.18, both=True):
    """A stone feather: ridge along the middle, broken outline, underside for thickness."""
    up = unit(up)
    w, n, s = frame(way - up * (way @ up), up)                # lie along the surface, then lift
    w = unit(w * np.cos(lift) + n * np.sin(lift))
    n = np.cross(s, w)
    j = lambda a: rng.uniform(-a, a)
    W, T = width / 2, width * thick
    pts = [(0, -.62, 0), (0, .62, 0), (.05, 0, 1),
           (.34 + j(.05), -1 + j(.08), .02), (.34 + j(.05), 1 + j(.08), .02),
           (.70 + j(.05), -.62 + j(.10), .02), (.72 + j(.05), .60 + j(.10), .02),
           (.42 + j(.06), j(.12), 1.15), (1, j(.10), .05), (.42, 0, -.55)]
    v = [at + w * a * length + s * b * W + n * c * T for a, b, c in pts]
    f = [(0, 3, 2), (3, 7, 2), (1, 2, 4), (4, 2, 7), (3, 5, 7), (4, 7, 6), (5, 8, 7), (6, 7, 8),
         (3, 9, 5), (5, 9, 8), (8, 9, 6), (6, 9, 4)]
    v = np.array(v)
    # face the right way round
    if np.cross(v[3] - v[0], v[2] - v[0]) @ n < 0:
        f = [q[::-1] for q in f]
    uvw = [(a, b, max(c, 0)) for a, b, c in pts]
    add(SCALE, v, f, uvw, rng.random(), icy, at, both)


def crystal(base, tip, width, sides=5, both=True, waist=.42, flat=.72, up=None, sink=.25):
    """A pointed ice prism: narrow foot, widest at the waist, off-centre tip."""
    base, tip, width = np.asarray(base, float), np.asarray(tip, float), width * 1.2
    L = np.linalg.norm(tip - base)
    w, n, s = frame(tip - base, np.array([1.0, 0, .01]) if up is None else np.asarray(up, float))
    foot = base - w * L * sink
    v, uvw, f = [], [], []
    off = rng.uniform(0, np.pi)
    for u, r in ((0, .62), (waist + sink * .4, 1.0)):
        for i in range(sides):
            a = off + i * 2 * np.pi / sides + rng.uniform(-.14, .14)
            R = width / 2 * r * rng.uniform(.88, 1.1)
            uu = u + (rng.uniform(-.07, .07) if u else 0)
            v.append(foot + w * uu * L * (1 + sink) + (n * np.cos(a) * flat + s * np.sin(a)) * R)
            uvw.append((uu, np.sin(a), i / sides))
    v.append(tip)
    uvw.append((1, 0, 0))
    for i in range(sides):
        k = (i + 1) % sides
        f += [(i, k, sides + k), (i, sides + k, sides + i), (sides + i, sides + k, 2 * sides)]
    v = np.array(v)
    c = v.mean(0)
    a, b, d = v[f[2][0]], v[f[2][1]], v[f[2][2]]
    if np.cross(b - a, d - a) @ ((a + b + d) / 3 - c) < 0:
        f = [q[::-1] for q in f]
    add(ICE, v, f, uvw, rng.random(), 1.0, base, both)


def spike(base, tip, r, bend, kind=TOOTH, sides=5, both=True, flat=1.0, up=(1.0, 0, 0)):
    """Tooth or claw: a cone with one bend."""
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    w, n, s = frame(tip - base, np.asarray(up, float))
    L = np.linalg.norm(tip - base)
    mid = base + w * L * .55 + np.asarray(bend, float)
    v, uvw, f = [], [], []
    for c, R, u in ((base - w * L * .25, r, 0), (mid, r * .56, .55)):
        for i in range(sides):
            a = i * 2 * np.pi / sides
            v.append(c + (n * np.cos(a) * flat + s * np.sin(a)) * R)
            uvw.append((u, np.sin(a), 0))
    v.append(tip)
    uvw.append((1, 0, 0))
    for i in range(sides):
        k = (i + 1) % sides
        f += [(i, k, sides + k), (i, sides + k, sides + i), (sides + i, sides + k, 2 * sides)]
    v = np.array(v)
    a, b, d = v[f[0][0]], v[f[0][1]], v[f[0][2]]
    if np.cross(b - a, d - a) @ ((a + b + d) / 3 - v.mean(0)) < 0:
        f = [q[::-1] for q in f]
    add(kind, v, f, uvw, rng.random(), 1.0, base, both)


# ---- scales --------------------------------------------------------------------------

def coat(p, n):
    """Which scale grows at each point: length, width, lift, how icy, and which way."""
    x, f, z = p.T
    m = masks(p, n)
    side, zero = np.ones(len(p)), np.zeros(len(p))
    face = m["face"]
    L, W, lift, icy = zero.copy(), zero.copy(), np.full(len(p), .20), zero.copy()
    e = np.zeros_like(p)

    def put(mask, length, width, li, ice, *way):
        L[mask], W[mask], lift[mask], icy[mask] = [np.broadcast_to(q, mask.shape)[mask] for q in (length, width, li, ice)]
        e[mask] = np.stack([np.broadcast_to(q, mask.shape)[mask] for q in way], 1)
    # plates along the back and the rump
    back = (f > -.45) & (f < .22) & (n[:, 2] > .30) & (z > .80)
    put(back, .155, .165, .07, 0, .22 * n[:, 0], -1, -.10)
    # mane
    shoulder = (f < .47) & (x > .15) & (z < .86)
    mane = (f > .20) & (face < -.015) & (z > .60) & ~shoulder & ~m["limb"]
    low = ss(.86, .66, z)
    put(mane, .150 - .02 * low, .098, .24, .12 + .5 * low * ss(.38, .5, f), .25 * side, -1, -.30 - 1.1 * low)
    # throat and breast point down
    breast = (f > .34) & (face < -.03) & (z < .74) & (n[:, 1] > .15) & (x < .16) & (z > .52)
    put(breast, .135, .085, .22, .55, .10 * side, -.30, -1)
    fringe = (z < .56) & (z > .46) & (f > .12) & (f < .42) & (x < .09) & (n[:, 2] < -.3)
    put(fringe, .11, .07, .5, .6, zero, -.9, -.45)
    # crown between the ears
    crown = (face > -.02) & (f < .800) & (z > .975) & ~m["ear"] & (n[:, 2] > .2)
    put(crown, .078, .060, .13, .05, .25 * side, -1, .25)
    # cheeks: icy spikes, up at the top and down at the jaw
    cheek = (face > -.03) & (f < .775) & (x > .055) & (z < .945) & (z > .74) & (n[:, 0] > .25)
    put(cheek, .105, .056, .34, .75 * ss(.97, .86, z), .55 * side, -1, (z - .885) * 6)
    chin = (f > .66) & (f < .80) & (z < .80) & (n[:, 2] < -.2) & (x < .07)
    put(chin, .085, .05, .30, .8, .1 * side, -.8, -.8)
    # tail
    t = m["tailpos"]
    tail = m["tail"] | ((x < .06) & (f < -.42) & (z > .7) & (n[:, 1] < .2) & (t > .02))
    put(tail, .150 + .03 * t, .088, .16 + .16 * t, ss(.40, .72, t), *m["taildir"].T)
    # brow and forehead, small plates
    fore = (face > .0) & (f < .865) & (z > .930) & (x < .075) & ~m["ear"] & (n[:, 2] > .25) & ~crown
    put(fore, .062, .042, .10, 0, .30 * side, -1, .15)
    L[np.linalg.norm(p - shape.EYE, axis=1) < .074] = 0
    return L, W, lift, icy, e


def scales(hv, hn):
    ids = np.nonzero((hv[:, 0] >= 0) & (hv[:, 2] > .2))[0]
    ids = ids[rng.permutation(len(ids))[:70000]]
    p, n = hv[ids], hn[ids]
    L, W, lift, icy, e = coat(p, n)
    ok = np.nonzero(L > 0)[0]
    r = np.minimum(L * .46, W * .66)
    # from tail tip to nose, so that neighbours are laid like roof tiles
    pick = ok[poisson(p[ok], r[ok])]
    for i in pick:
        c = p[i].copy()
        nn = n[i].copy()
        both = True
        if c[0] < W[i] * .28:                                 # one scale on the middle line
            c[0], nn[0], both = 0, 0, False
            e[i][0] = 0
        g = rng.uniform(.84, 1.16)
        way = e[i] + rng.normal(0, .07, 3) * [both, 1, 1]
        scale(c - nn * .08 * L[i], way, nn, L[i] * g, W[i] * g, lift[i] * rng.uniform(.75, 1.3), float(icy[i]), both=both)


def brows(hv, hn):
    """The frown: one long plate over each eye and a smaller one behind it."""
    scale(np.array([.020, .868, .953]), np.array([.66, -.66, .40]), np.array([.10, .62, .78]), .135, .044, .10, .05, .34)
    scale(np.array([.062, .805, 1.000]), np.array([.50, -.85, .20]), np.array([.55, .2, .8]), .095, .048, .10, .05, .25)
    scale(np.array([.088, .800, .915]), np.array([.35, -1, .02]), np.array([.9, .35, .1]), .090, .044, .20, .25, .25)
    # cheekbone plates under the eye, laid on the skin
    half = hv[:, 0] > 0
    side, X, N = cKDTree(hv[half][:, 1:]), hv[half][:, 0], hn[half]
    for f, z, way, l, w, lift, icy in ((.862, .912, (.30, -1, -.06), .105, .042, .10, .10), (.822, .885, (.30, -1, -.22), .100, .046, .16, .45)):
        ids = side.query_ball_point((f, z), .006)
        k = ids[int(np.argmax(X[ids]))]
        scale(np.array([X[k] - .004, f, z]), np.array(way), N[k], l, w, lift, icy, .24)


# ---- crystals ------------------------------------------------------------------------

def crystals(hv):
    side = cKDTree(hv[hv[:, 0] >= 0][:, 1:])
    X = hv[hv[:, 0] >= 0][:, 0]

    def at_side(f, z):
        return max(X[side.query_ball_point((f, z), .012)], default=.1)

    def top(x, f):
        q = hv[(abs(hv[:, 0] - x) < .012) & (abs(hv[:, 1] - f) < .012)]
        return q[:, 2].max()

    # (f, z) of base and tip and the width, read off the side view; crest on the middle line
    for f0, f1, z1, w in ((.355, .205, 1.272, .125), (.535, .438, 1.228, .090), (.620, .568, 1.175, .055), (.235, .080, 1.150, .100),
                          (.145, .030, 1.045, .070), (-.150, -.215, .998, .060), (-.265, -.350, .985, .070), (-.055, -.115, .985, .048),
                          (.060, -.020, .995, .050), (-.36, -.43, .945, .045), (.445, .365, 1.165, .080)):
        crystal((0, f0, top(0, f0) - .01), (0, f1, z1), w, 6, both=False, flat=.62)
    for x, f0, x1, f1, z1, w in ((.075, .430, .115, .292, 1.135, .088), (.070, .540, .100, .425, 1.160, .066), (.080, .300, .125, .200, 1.120, .074),
                                 (.110, .345, .175, .235, 1.055, .060), (.060, .190, .100, .085, 1.060, .056), (.065, .620, .085, .545, 1.125, .044),
                                 (.110, .480, .165, .385, 1.085, .052)):
        crystal((x, f0, top(x, f0) - .01), (x1, f1, z1), w, 5)
    # shoulders: a crown of blades, the largest leaning out and back
    for f0, z0, f1, z1, out, w in ((.350, .800, .232, 1.068, .075, .100), (.300, .770, .180, .910, .080, .074), (.415, .795, .405, .955, .060, .066),
                                   (.345, .745, .310, .860, .055, .062), (.430, .745, .442, .850, .045, .048), (.375, .705, .365, .795, .040, .046),
                                   (.265, .735, .175, .815, .055, .046), (.415, .690, .412, .752, .022, .034), (.468, .700, .470, .748, .015, .026)):
        x = at_side(f0, z0) - .012
        crystal((x, f0, z0), (x + out, f1, z1), w, 5)
    # forearms
    for f0, z0, f1, z1, out, w in ((.225, .425, .130, .565, .050, .052), (.255, .355, .150, .435, .045, .046), (.285, .375, .225, .445, .040, .040),
                                   (.265, .290, .185, .355, .035, .036), (.305, .310, .255, .375, .032, .034), (.290, .235, .235, .285, .022, .026)):
        x = at_side(f0 + .03, z0) - .014
        crystal((x, f0 + .02, z0), (x + out, f1, z1), w, 5)
    # splinters set flat into the thigh
    for f0, z0, f1, z1, w in ((-.345, .655, -.400, .800, .066), (-.312, .685, -.318, .742, .026), (-.352, .600, -.392, .652, .036), (-.415, .690, -.438, .730, .026)):
        x = at_side(f0, z0) - .010
        crystal((x, f0, z0), (at_side(f1, z1) + .022, f1, z1), w, 5, sink=.1)
    # hocks
    for f0, z0, f1, z1, w in ((-.490, .235, -.548, .335, .044), (-.488, .160, -.542, .238, .034)):
        crystal((.166, f0, z0), (.182, f1, z1), w, 5)
    # chips between the back plates
    for f0, z0, f1, z1, w in ((.080, .880, .035, .945, .040), (-.09, .85, -.13, .905, .034)):
        x = at_side(f0, z0) - .010
        crystal((x, f0, z0), (x + .03, f1, z1), w, 5)
    # blades that end the tail
    d = unit(TAIL[-1] - TAIL[-3])
    for x0, k, u, x1, l, w in ((0, -.080, 0, 0, .245, .085), (.024, -.12, .012, .055, .185, .062), (0, -.13, .035, 0, .190, .062), (.018, -.10, -.045, .035, .165, .058)):
        b = TAIL[-1] + d * k + np.array([x0, 0, u])
        crystal(b, b + d * l + np.array([x1 - x0, 0, u * 1.6]), w, 5, both=x0 > 0, up=(1, 0, 0))


def teeth_and_claws():
    # upper row, front to back; the corner tooth is the long one
    spike((.031, .912, .846), (.034, .918, .772), .0125, (0, .006, 0))
    for x, f, l in ((.009, .938, .022), (.021, .930, .024)):
        spike((x, f, .848), (x, f + .003, .846 - l), .0062, (0, .002, 0), sides=4)
    for x, f, l in ((.040, .884, .030), (.045, .860, .034), (.050, .835, .038), (.053, .808, .032), (.055, .784, .024)):
        spike((x, f, .850), (x + .002, f, .847 - l), .0105, (0, 0, 0), sides=4, flat=.6)
    # lower row, along the open jaw
    a, b = np.array([0, .846, .735]), np.array([0, .752, .802])
    up = unit(np.array([0, .45, 1.0]))
    spike(a + [.024, -.004, 0], a + [.030, .012, .066], .0110, (0, .004, 0))
    for x, l in ((.007, .022), (.016, .024)):
        spike(a + [x, .012, -.004], a + [x, .022, l], .0058, (0, .001, 0), sides=4)
    for t, x, l in ((.22, .031, .026), (.42, .036, .030), (.62, .040, .030), (.82, .044, .024)):
        q = a + (b - a) * t + [x, 0, 0]
        spike(q, q + up * l, .0100, (0, 0, 0), sides=4, flat=.6)
    for (px, pf), s, l in ((shape.FORE_PAW, 1.14, .058), (shape.HIND_PAW, 1.0, .050)):
        for dx, df in shape.TOES:
            q = np.array([px + dx * s, pf + df + .052, .030])
            spike(q, q + [dx * .10, l, -.024], .0135, (0, 0, .010))


def eyes():
    v, f = [], []
    A, B = 8, 5
    for i in range(B + 1):
        t = np.pi * .52 * i / B
        for j in range(A):
            a = 2 * np.pi * j / A
            v.append((np.sin(t) * np.cos(a), np.cos(t), np.sin(t) * np.sin(a)))
    v = np.array(v)
    uvw = np.stack([v[:, 0], v[:, 2], v[:, 1]], 1)
    for i in range(B):
        for j in range(A):
            k = (j + 1) % A
            a, b, c, d = i * A + j, i * A + k, (i + 1) * A + k, (i + 1) * A + j
            f += [(a, b, c), (a, c, d)] if i else [(a, c, d)]
    # fills the slanted socket cut in shape.py
    way = np.array([.565, .825, 0])
    rx = np.array([.825, -.565, .42 * .825])
    rz = np.array([0, 0, 1.0])
    w = v[:, [0]] * rx * .033 + v[:, [1]] * way * .023 + v[:, [2]] * rz * .0155 + shape.EYE - way * .002
    f = np.array(f)
    a, b, c = w[f[-1]]
    if np.cross(b - a, c - a) @ ((a + b + c) / 3 - shape.EYE) < 0:
        f = f[:, ::-1]
    add(EYE, w, f, uvw, 0, 1.0, shape.EYE)


def decimate(v, f, target, keep):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("body")
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.astype(np.float32).ravel())
    me.loops.add(len(f) * 3)
    me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, len(f) * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    ob = bpy.data.objects.new("body", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    g = ob.vertex_groups.new(name="keep")
    lv = np.round(keep * 10)
    for k in range(1, 11):
        ids = np.nonzero(lv == k)[0]
        if len(ids):
            g.add(ids.tolist(), k / 10, "REPLACE")
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio, m.vertex_group, m.invert_vertex_group, m.vertex_group_factor = target / len(f), "keep", True, .7
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="d")
    me = ob.data
    out = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", out)
    t = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", t)
    return out.reshape(-1, 3), t.reshape(-1, 3)


if __name__ == "__main__":
    work = sys.argv[1]
    d = np.load(work + "/shape.npz")
    hv, hf = d["v"].astype(float), d["f"]
    hn = normals(hv, hf)
    M = np.array([-1, 1, 1.0])
    a, an = np.abs(hv) * [1, 0, 0] + hv * [0, 1, 1], np.where(hv[:, :1] < 0, hn * M, hn)
    st = Stones(hv, hn)
    h = st.height(a, an)
    sv = hv + hn * h[:, None]
    sn = normals(sv, hf)
    scales(sv, hn)
    brows(sv, hn)
    crystals(sv)
    teeth_and_claws()
    eyes()
    keep = np.clip(ss(.70, .78, a[:, 1]) * .9 + ss(.12, .08, a[:, 2]) * .45, 0, 1)
    bv, bf = decimate(sv, hf, 9000, keep)
    V, F, U, K, T, I, B, part = [bv], [bf], [np.zeros((len(bv), 3))], [np.zeros(len(bv))], [np.zeros(len(bv))], [np.zeros(len(bv))], [bv], [np.zeros(len(bv))]
    n = len(bv)
    for k, (kind, v, f, uvw, tone, icy, base) in enumerate(parts):
        V.append(v); F.append(f + n); U.append(uvw)
        K.append(np.full(len(v), kind)); T.append(np.full(len(v), tone)); I.append(np.full(len(v), icy))
        B.append(np.tile(base, (len(v), 1))); part.append(np.full(len(v), k + 1))
        n += len(v)
    V, F = np.concatenate(V), np.concatenate(F)
    count = {n: sum(len(q[2]) for q in parts if q[0] == k) for n, k in (("scales", SCALE), ("ice", ICE), ("teeth+claws", TOOTH), ("eyes", EYE))}
    print("triangles", len(F), "body", len(bf), count, "scales:", sum(q[0] == SCALE for q in parts))
    np.savez(work + "/wolf.npz", v=V.astype(np.float32), f=F.astype(np.int32), uvw=np.concatenate(U).astype(np.float32),
             kind=np.concatenate(K).astype(np.int8), tone=np.concatenate(T).astype(np.float32), icy=np.concatenate(I).astype(np.float32),
             base=np.concatenate(B).astype(np.float32), part=np.concatenate(part).astype(np.int32),
             hv=sv.astype(np.float32), hn=sn.astype(np.float32), hf=hf, smooth=hv.astype(np.float32), sn=hn.astype(np.float32),
             sc=st.c, snn=st.n, ssize=st.size, stone=st.tone)

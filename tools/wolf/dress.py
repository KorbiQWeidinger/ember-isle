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


TALL = np.array([1, 1, .50])                                # stones are about twice as tall as wide


class Stones:
    """Voronoi cells on the body; each is pushed towards a slightly tilted plane."""

    def __init__(self, v, n):
        ids = np.nonzero(v[:, 0] >= 0)[0]
        ids = ids[rng.permutation(len(ids))[:60000]]
        q = v[ids]
        pick = poisson(q * TALL, cell_size(q, n[ids]) * .82)
        self.c = q[pick]
        near = cKDTree(q)
        avg = np.array([n[ids][near.query_ball_point(c, .02)].mean(0) for c in self.c])
        self.n = unit(unit(avg) + rng.normal(0, .10, avg.shape))
        t = unit(np.cross(self.n, rng.normal(0, .35, self.n.shape) + [0, 0, 1.0]))   # ridges run up and down
        self.n1, self.n2 = unit(self.n + .30 * t), unit(self.n - .22 * t)
        self.tree = cKDTree(self.c * TALL)
        self.size = cell_size(self.c, self.n)
        self.tone = rng.random(len(self.c))
        self.bare = coat(self.c, self.n)[0] == 0           # no bulges underneath scales

    def look(self, p):
        """Cell of each point, distance to the nearest joint between stones."""
        warp = .006 * np.sin(p[:, [1, 2, 0]] * 55 + 1.7 * p[:, [2, 0, 1]] * 37)
        d, i = self.tree.query((p + warp * .5) * TALL, k=2)
        gap = np.linalg.norm((self.c[i[:, 1]] - self.c[i[:, 0]]) * TALL, axis=1)
        return i[:, 0], (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.maximum(gap, 1e-6))

    def planes(self, p, n, i):
        return [((self.c[i] - p) * q[i]).sum(1) / np.maximum((n * q[i]).sum(1), .5) for q in (self.n1, self.n2)]

    def height(self, p, n):
        i, joint = self.look(p)
        # two planes meeting in a ridge, like a split stone
        a, b = self.planes(p, n, i)
        drop = np.minimum(a, b)
        size = self.size[i]
        k = facet_strength(p) * self.bare[i]
        # Flat in the middle, bevelled down to the joint: keeps the surface in one piece.
        h = np.clip(drop + .10 * size, -.12 * size, .24 * size) * k * ss(0, .09 * size, joint)
        groove = np.maximum(1 - joint / (.0045 + .03 * size), 0) ** 1.3
        return h - groove * .06 * size * np.minimum(k * 1.6, 1)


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
    # behind the ears and between them; everything in front of that is traced in face_plates()
    crown = (face > -.02) & (f < .715) & (z > 1.03) & ~m["ear"] & (n[:, 2] > .2)
    put(crown, .085, .066, .15, .05, .25 * side, -1, .25)
    cheek = (face > -.03) & (f < .660) & (x > .055) & (z < 1.0) & (z > .74) & (n[:, 0] > .25)
    put(cheek, .115, .070, .26, .5 * ss(.97, .82, z), .40 * side, -1, (z - .900) * 4)
    chin = (f > .64) & (f < .74) & (z < .80) & (n[:, 2] < -.2) & (x < .07)
    put(chin, .085, .05, .30, .8, .1 * side, -.8, -.8)
    # tail
    t = m["tailpos"]
    tail = m["tail"] | ((x < .06) & (f < -.42) & (z > .7) & (n[:, 1] < .2) & (t > .02))
    put(tail, .150 + .03 * t, .088, .16 + .16 * t, ss(.40, .72, t), *m["taildir"].T)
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


def side_view(u, v):
    """Pixel of the enlarged side view of the head (crop 500,300 - 615,420 of the sheet at 6.26x) to (f, z)."""
    return .465 + .000719 * np.asarray(u, float), 1.2075 - .00072 * np.asarray(v, float)


def front_view(u, v):
    """Pixel of the enlarged front view of the head (crop 62,280 - 185,420 at 5.36x) to (x, z)."""
    return (np.asarray(u, float) - 327) * .0007, .947 - (np.asarray(v, float) - 378) * .0007


class Skin:
    """Finds the skin behind a point of the side view (looking along x) or of the front view (along f)."""

    def __init__(self, hv, hn):
        m = (hv[:, 0] >= -.004) & (hv[:, 1] > .55)
        self.v, self.n = hv[m], hn[m]
        self.side, self.front = cKDTree(self.v[:, 1:]), cKDTree(self.v[:, [0, 2]])

    def at(self, a, z, view):
        tree, axis = (self.side, 0) if view == "side" else (self.front, 1)
        for r in (.005, .010, .020, .040):
            ids = [i for i in tree.query_ball_point((a, z), r) if self.n[i, axis] > .1]
            if ids:
                i = ids[int(np.argmax(self.v[ids, axis]))]
                near = cKDTree(self.v).query(self.v[i], k=40)[1]
                p = self.v[i].copy()
                p[2] = z
                p[1 if view == "side" else 0] = a
                return p, unit(self.n[near].mean(0))
        i = tree.query((a, z))[1]                             # just past the outline: the nearest edge
        return self.v[i].copy(), self.n[i]


def plate(skin, view, outline, ridge, rim=.006, high=.016, icy=0.0, both=True):
    """A stone plate traced from the art: outline and ridge are pixels; each outline point may
    carry its own height above the skin."""
    to = side_view if view == "side" else front_view
    rows = [(*to(q[0], q[1]), q[2] if len(q) > 2 else rim) for q in outline]
    P = [skin.at(a, z, view) + (h,) for a, z, h in rows]
    R = [skin.at(*to(q[0], q[1]), view) for q in ridge]
    n = len(P)
    v = [p + d * h for p, d, h in P] + [p - d * .014 for p, d, h in P] + [p + d * high for p, d in R]
    f = []
    apex = [2 * n + int(np.argmin([np.linalg.norm(p - q) for q, _ in R])) for p, _, _ in P]
    for i in range(n):
        k = (i + 1) % n
        f.append((i, k, apex[k]))
        if apex[i] != apex[k]:
            f.append((i, apex[k], apex[i]))
        f += [(i, n + i, n + k), (i, n + k, k)]
    v = np.array(v)
    out = np.mean([d for _, d, _ in P], 0)
    if np.cross(v[f[0][1]] - v[f[0][0]], v[f[0][2]] - v[f[0][0]]) @ out < 0:
        f = [q[::-1] for q in f]
    uvw = [(.62, 1, 0)] * n + [(.2, 1, 0)] * n + [(.62, 0, 1)] * len(R)
    add(SCALE, v, f, uvw, rng.random(), icy, v[:n].mean(0) * ([1, 1, 1] if both else [0, 1, 1]), both)


def leaf(base, tip, up, width, icy, thick=.24):
    """A cheek spike with a given root and tip."""
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    way = tip - base
    up = np.asarray(up, float)
    scale(base, way, unit(up - way * (up @ way) / (way @ way)), np.linalg.norm(way), width, 0, icy, thick)


def face_plates(hv, hn):
    skin = Skin(hv, hn)
    # heavy brow: its lower edge stands off the skin and hangs over the eye
    plate(skin, "side", [(380, 250, .016), (440, 252), (505, 292), (548, 346, .006), (543, 372, .008), (505, 343, .013), (462, 315, .016), (402, 303, .015)],
          [(430, 280), (505, 318)], high=.022)
    # the plate under the eye, ending in a point towards the ear
    plate(skin, "side", [(312, 350, .026), (405, 340, .010), (436, 380, .004), (512, 404, .003), (488, 424), (425, 428, .008), (372, 392, .014)],
          [(395, 372), (450, 402)], high=.018)
    # temple
    plate(skin, "side", [(224, 312, .030), (300, 288, .012), (332, 262, .010), (384, 280, .006), (398, 326, .006), (318, 338, .014)], [(335, 302)], high=.022)
    # forehead: the kite in the middle and its neighbours
    plate(skin, "front", [(327, 176, .012), (388, 262), (356, 318, .004), (327, 338, .003), (298, 318, .004), (266, 262)], [(327, 215), (327, 300)], high=.017, both=False)
    plate(skin, "front", [(405, 172, .014), (446, 238, .008), (418, 288, .004), (382, 246, .004), (372, 205, .008)], [(408, 232)], high=.016)
    plate(skin, "front", [(352, 120, .014), (392, 172, .008), (368, 218, .004), (330, 172, .004)], [(362, 168)], high=.016)
    # cheek spikes, standing out sideways
    for a, b, x, w, icy in (((345, 372), (172, 395), .205, .068, .75), ((355, 446), (186, 490), .200, .070, .85), ((398, 522), (248, 567), .168, .056, .85),
                            ((425, 582), (303, 606), .128, .042, .80), ((290, 420), (120, 455), .200, .062, .55), ((300, 505), (150, 548), .175, .060, .70)):
        (f0, z0), (f1, z1) = side_view(*a), side_view(*b)
        root, up = skin.at(f0, z0, "side")
        leaf(root - up * .010, (x, f1, z1), up, w, icy)
    for a, b, w in (((372, 424), (292, 438), .024), ((388, 476), (322, 489), .019)):
        (f0, z0), (f1, z1) = side_view(*a), side_view(*b)
        p0, up = skin.at(f0, z0, "side")
        crystal(p0, skin.at(f1, z1, "side")[0] + up * .022, w, 5, sink=.1)
    # dark tufts in the ears
    e0, e1 = shape.EAR.astype(float)
    n = unit(shape.EAR_FACE.astype(float))
    s = np.cross(unit(e1 - e0), n)
    for k, h, w in ((-.034, .070, .026), (-.008, .090, .028), (.022, .064, .026)):
        b = e0 + s * k + n * .004
        leaf(b, b + unit(e1 - e0) * h - s * k * .5 + n * .010, n, w, 0)
    # torn fringe under the chin
    for f0, z0, f1, z1, x in ((.838, .716, .815, .680, .012), (.812, .728, .782, .698, .026), (.782, .742, .748, .712, .038)):
        leaf((x, f0, z0), (x * 1.25, f1, z1), (.5, 0, -.8), .034, .8)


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
    lip = lambda f: float(np.interp(f, *shape.LIP))
    spike((.036, .903, lip(.905) + .012), (.037, .892, lip(.905) - .056), .0125, (0, .010, 0))
    for x, f, l in ((.008, .926, .020), (.021, .920, .024)):
        spike((x, f, lip(f) + .010), (x, f - .002, lip(f) - l), .0068, (0, .002, 0), sides=4)
    for x, f, l in ((.043, .878, .024), (.047, .856, .026), (.052, .833, .026), (.057, .810, .022), (.061, .788, .016)):
        spike((x, f, lip(f) + .003), (x - .002, f - .003, lip(f) - l), .0095, (0, 0, 0), sides=4, flat=.6)
    # lower row, along the open jaw
    a, b = np.array([0, .846, .738]), np.array([0, .765, .806])
    up = unit(np.array([0, .55, 1.0]))
    spike(a + [.030, -.002, 0], a + [.034, .010, .054], .0115, (0, .006, 0))
    for x, l in ((.007, .016), (.018, .020)):
        spike(a + [x, .012, -.004], a + [x, .018, l], .0058, (0, .001, 0), sides=4)
    for t, x, l in ((.22, .037, .020), (.42, .043, .023), (.62, .049, .022), (.82, .054, .017)):
        q = a + (b - a) * t + [x, 0, 0]
        spike(q, q + up * l, .0095, (0, 0, 0), sides=4, flat=.6)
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
    rx = np.array([.825, -.565, .40 * .825])
    rz = np.array([0, 0, 1.0])
    w = v[:, [0]] * rx * .036 + v[:, [1]] * way * .018 + v[:, [2]] * rz * .0140 + shape.EYE - way * .002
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
    e = np.concatenate([hf[:, [0, 1]], hf[:, [1, 2]], hf[:, [2, 0]]])
    deg = np.bincount(e[:, 0], minlength=len(sv))[:, None]
    soft = sv
    for _ in range(14):
        soft = np.stack([np.bincount(e[:, 0], soft[e[:, 1], k], len(sv)) for k in range(3)], 1) / deg
    hollow = ((soft - sv) * sn).sum(1)                         # metres: above 0 in a crease, below 0 on an edge
    scales(sv, hn)
    face_plates(sv, hn)
    crystals(sv)
    teeth_and_claws()
    eyes()
    keep = np.clip(ss(.74, .79, a[:, 1]) * .8 + ss(.12, .08, a[:, 2]) * .45, 0, .8)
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
             hollow=hollow.astype(np.float32), hv=sv.astype(np.float32), hn=sn.astype(np.float32), hf=hf, smooth=hv.astype(np.float32), sn=hn.astype(np.float32),
             sc=st.c, sn1=st.n1, sn2=st.n2, ssize=st.size, stone=st.tone)

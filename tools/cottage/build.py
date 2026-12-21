"""Models the thatched cottage from the concept picture and exports it for the game.

  python3 textures.py out/textures
  python3 build.py out                (needs `pip install bpy`, Python 3.13)

Units are metres, Z up, front towards -Y, origin at ground centre. The camera of the
concept picture was solved first (azimuth 33.4, elevation 3.8, see review.py), so the
sizes marked "measured" are read off the picture. The back wall and the right end are
not visible in it: they repeat the visible construction.
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise as mnoise
from mathutils.bvhtree import BVHTree

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "out")
rng = np.random.default_rng(21)
V = Vector

# Measured
L, W = 7.55, 4.42            # wall length and depth
HL, HW = L / 2, W / 2
ZP, ZT = 0.785, 3.0          # plinth top, wall plate
OV, EV = 0.56, 0.50          # roof overhang at the gables and eaves
ZRIDGE, ZEAVE = 5.80, 3.36   # top of the thatch
BX0, BX1 = -1.50, 1.32       # front bay
BXM = -0.09
BY = -3.44                   # bay front wall
BRY = -4.09                  # bay roof front edge
BHALF = 1.86                 # bay roof half width
ZBR, ZBE = 5.10, 3.26        # bay ridge and eave, top of thatch
DECK = 0.74

# Tints multiply the textures.
OAK, OAK_D, OAK_L = (0.82, 0.78, 0.76), (0.58, 0.53, 0.5), (1.08, 1.02, 0.96)
CARVED = (0.82, 0.70, 0.62)
MOSS = (0.74, 0.80, 0.40)


class Geo:
    def __init__(self):
        self.v, self.f, self.uv, self.c, self.smooth = [], [], [], [], []

    def add(self, verts, faces, uvs, colors, smooth=True):
        """uvs: one list per face. colors: one per vertex."""
        b = len(self.v)
        self.v += [tuple(p) for p in verts]
        self.f += [tuple(b + i for i in f) for f in faces]
        self.uv += uvs
        self.c += [tuple(c) for c in colors]
        self.smooth += [smooth] * len(faces)


G = {k: Geo() for k in ("wood", "stone", "plaster", "thatch", "cards", "window", "iron")}


def tinted(c, k):
    return tuple(x * k for x in c)


def nz(p, f, seed=0.0):
    return mnoise.noise(V((p[0] * f + seed, p[1] * f - seed * 1.7, p[2] * f + seed * 0.6)))


# BUILDING BLOCKS

def sweep(path, size, up=(0, 0, 1), mat="wood", tint=OAK, bevel=0.018, wobble=0.006, caps=True, uvs=1.0, taper=None):
    """A timber along a path: rectangular section w (sideways) x h (along up) with chamfered edges."""
    path = [V(p) for p in path]
    w, h = size
    g, n = G[mat], len(path)
    tint = tinted(tint, rng.uniform(0.86, 1.12))
    seed, ou, ov = rng.uniform(0, 90), rng.random(), rng.random()
    verts, cols, dist = [], [], [0.0]
    for a, b in zip(path, path[1:]):
        dist.append(dist[-1] + (b - a).length)
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        side = t.cross(V(up)).normalized()
        u2 = side.cross(t).normalized()
        k = taper(dist[i] / dist[-1]) if taper else 1
        kw, kh = k if isinstance(k, tuple) else (k, k)
        a, b = w * kw / 2, h * kh / 2
        bv = min(bevel, a * 0.6, b * 0.6)
        for x, y in ((-a + bv, -b), (a - bv, -b), (a, -b + bv), (a, b - bv), (a - bv, b), (-a + bv, b), (-a, b - bv), (-a, -b + bv)):
            q = p + side * x + u2 * y
            q += (side * nz(q, 1.7, seed) + u2 * nz(q, 1.7, seed + 9)) * wobble * 2
            verts.append(q)
            cols.append(tinted(tint, 1 + 0.16 * nz(q, 2.3, seed)))
    per = [0]
    for x, y in ((w, 0), (bevel, 0), (0, h), (bevel, 0), (w, 0), (bevel, 0), (0, h), (bevel, 0)):
        per.append(per[-1] + x + y)
    faces, uv = [], []
    for i in range(n - 1):
        for j in range(8):
            k = (j + 1) % 8
            faces.append((i * 8 + 8 + j, i * 8 + 8 + k, i * 8 + k, i * 8 + j))
            u0, u1 = ou + dist[i] / 1.5 * uvs, ou + dist[i + 1] / 1.5 * uvs
            v0, v1 = ov + per[j] / 0.75 * uvs, ov + per[j + 1] / 0.75 * uvs
            uv.append([(u1, v0), (u1, v1), (u0, v1), (u0, v0)])
    g.add(verts, faces, uv, cols)
    if caps:
        for e, order in ((0, range(8)), (n - 1, range(7, -1, -1))):
            vs = [verts[e * 8 + j] for j in order]
            c = sum(vs, V()) / 8
            g.add(vs, [tuple(range(8))], [[(ou + (q - c).x * 0.3 + (q - c).y * 0.3, ov + (q - c).z * 1.2) for q in vs]],
                  [tinted(tint, 1.12)] * 8, smooth=False)


def beam(a, b, w, h, up=(0, 0, 1), n=None, **kw):
    a, b = V(a), V(b)
    n = n or max(1, min(5, round((b - a).length / 0.75)))
    sweep([a.lerp(b, i / n) for i in range(n + 1)], (w, h), up, **kw)


def brace(a, b, bulge, w, h, up, n=6, **kw):
    """A curved timber from a to b, bowed by the vector bulge."""
    a, b, m = V(a), V(b), V(bulge)
    sweep([a.lerp(b, i / n) + m * math.sin(math.pi * i / n) for i in range(n + 1)], (w, h), up, **kw)


def stone(c, size, rot=0.0, n=2, tint=(1, 1, 1), skip=None, moss=0.3, power=5.0, rough=0.07):
    """A rounded, slightly lumpy block. skip drops one hidden side, e.g. '+y'."""
    c, half = V(c), V(size) / 2
    R = Matrix.Rotation(rot, 3, "Z")
    seed = rng.uniform(0, 99)
    ou, ov = rng.random(2)
    tint = tinted(tint, rng.uniform(0.78, 1.14))
    warm = rng.uniform(-0.04, 0.05)
    tint = (tint[0] + warm, tint[1] + warm * 0.4, tint[2] - warm)
    idx, verts, cols, faces, uv = {}, [], [], [], []
    low = min(size)
    for ax in range(3):
        for s in (-1, 1):
            if skip == ("+" if s > 0 else "-") + "xyz"[ax]:
                continue
            b, d = (ax + 1) % 3, (ax + 2) % 3
            for i in range(n):
                for j in range(n):
                    face, fuv = [], []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        k = [0, 0, 0]
                        k[ax], k[b], k[d] = s * n, 2 * (i + di) - n, 2 * (j + dj) - n
                        k = tuple(k)
                        if k not in idx:
                            p = V(k) / n
                            r = (abs(p.x) ** power + abs(p.y) ** power + abs(p.z) ** power) ** (1 / power)
                            p = p / r
                            q = V((p.x * half.x, p.y * half.y, p.z * half.z))
                            q *= 1 + rough * 1.6 * nz(p, 1.1, seed)
                            q += V((nz(p, 1.9, seed + 3), nz(p, 1.9, seed + 5), nz(p, 1.9, seed + 7))) * low * rough
                            q = R @ q + c
                            idx[k] = len(verts)
                            verts.append(q)
                            m = moss + 0.75 * nz(q, 1.6, 4) + 0.35 * nz(q, 5, 8) + 0.25 * p.z - 0.25 * min(q.z, 1.5) - 0.12
                            m = min(max(m * 2.2 - 0.35, 0), 0.9)
                            cols.append(tuple(tint[a] * (1 - m) + MOSS[a] * m for a in range(3)))
                        face.append(idx[k])
                        q = verts[idx[k]] - c
                        fuv.append((ou + q[b] / 1.1, ov + q[d] / 1.1))
                    if s < 0:
                        face.reverse(), fuv.reverse()
                    faces.append(tuple(face))
                    uv.append(fuv)
    G["stone"].add(verts, faces, uv, cols)


def grid_face(mat, o, du, dv, nu, nv, uvscale, tint, jitter=0.0, keep=None, colour=None):
    """A subdivided flat panel, normal = du x dv."""
    o, du, dv = V(o), V(du), V(dv)
    nrm = du.cross(dv).normalized()
    verts, cols, uvc = [], [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            p = o + du * (i / nu) + dv * (j / nv)
            uvc.append((p.dot(du.normalized()) / uvscale, p.dot(dv.normalized()) / uvscale))
            p = p + nrm * nz(p, 1.3, 5) * jitter
            verts.append(p)
            cols.append(colour(p) if colour else tint)
    faces = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            f = (a, a + 1, a + nu + 2, a + nu + 1)
            m = sum((verts[k] for k in f), V()) / 4
            if keep is None or keep(m):
                faces.append(f)
    G[mat].add(verts, faces, [[uvc[k] for k in f] for f in faces], cols)


CELL = {"leaf1": (0, 512), "leaf2": (256, 512), "moss1": (512, 512), "grass": (768, 512),
        "flowers": (0, 768), "log": (256, 768), "cut": (512, 768), "moss2": (768, 768)}


def cell_uv(name, s=1.0):
    x, y = CELL[name]
    m = 128 - 124 * s
    return [((x + a) / 1024, 1 - (y + b) / 1024) for a, b in ((m, 256 - m), (256 - m, 256 - m), (256 - m, m), (m, m))]


def card(c, right, up, uv, tint=(1, 1, 1), bend=None):
    """A flat cut-out. bend lifts the far corners so leaves are not perfectly flat."""
    c, r, u = V(c), V(right) / 2, V(up) / 2
    vs = [c - r - u, c + r - u, c + r + u, c - r + u]
    if bend:
        vs[0] = vs[0] + V(bend)
        vs[2] = vs[2] + V(bend)
    G["cards"].add(vs, [(0, 1, 2, 3)], [uv], [tint] * 4)


def fringe(p, along, down, width, length, tint):
    """Loose straw hanging from p in the direction down."""
    p, a, d = V(p), V(along).normalized() * width, V(down).normalized() * length
    row = rng.integers(2)
    span = min(width * 0.75, 0.95)
    u0 = rng.uniform(0, 1 - span)
    u1 = u0 + span
    if rng.random() < 0.5:
        u0, u1 = u1, u0
    vt, vb = 1 - (row * 256 + 3) / 1024, 1 - (row * 256 + 253) / 1024
    vs = [p - a / 2 + d, p + a / 2 + d, p + a / 2, p - a / 2]
    dark = tinted(tint, 0.86)
    G["cards"].add(vs, [(0, 1, 2, 3)], [[(u0, vb), (u1, vb), (u1, vt), (u0, vt)]], [tint, tint, dark, dark])


def cylinder(c, r, h, mat="iron", tint=(0.2, 0.2, 0.21), seg=10, r2=None, axis=(0, 0, 1), caps=True, uvs=1.5):
    lathe(c, [(0, r), (h, r if r2 is None else r2)], mat, tint, seg, axis, caps, uvs)


def lathe(c, prof, mat, tint, seg=12, axis=(0, 0, 1), caps=True, uvs=1.5, vertical_grain=False):
    """prof: (height, radius) from bottom to top."""
    c, ax = V(c), V(axis).normalized()
    s = ax.orthogonal().normalized()
    t = ax.cross(s)
    ou = rng.random()
    verts = [c + ax * z + (s * math.cos(6.28318 * i / seg) + t * math.sin(6.28318 * i / seg)) * r for z, r in prof for i in range(seg)]
    faces, uv, n = [], [], len(prof)
    for j in range(n - 1):
        for i in range(seg):
            k = (i + 1) % seg
            faces.append((j * seg + i, j * seg + k, j * seg + seg + k, j * seg + seg + i))
            a0, a1 = i / seg * 2, (i + 1) / seg * 2
            z0, z1 = prof[j][0] / uvs, prof[j + 1][0] / uvs
            uv.append([(ou + z0, a0), (ou + z0, a1), (ou + z1, a1), (ou + z1, a0)])
    G[mat].add(verts, faces, uv, [tinted(tint, 0.9 + 0.2 * nz(p, 9)) for p in verts])
    if caps:
        for j, order in ((0, range(seg - 1, -1, -1)), (n - 1, range(seg))):
            vs = [verts[j * seg + i] for i in order]
            G[mat].add(vs, [tuple(range(seg))], [[((p - c).x / uvs, (p - c).y / uvs * 2) for p in vs]], [tinted(tint, 0.85)] * seg, smooth=False)


def ring(c, R, r, normal, mat="iron", tint=(0.2, 0.2, 0.21), seg=14, sub=6):
    c, n = V(c), V(normal).normalized()
    s = n.orthogonal().normalized()
    t = n.cross(s)
    verts = []
    for i in range(seg):
        d = s * math.cos(6.28318 * i / seg) + t * math.sin(6.28318 * i / seg)
        for j in range(sub):
            a = 6.28318 * j / sub
            verts.append(c + d * (R + r * math.cos(a)) + n * r * math.sin(a))
    faces = [(i * sub + j, (i + 1) % seg * sub + j, (i + 1) % seg * sub + (j + 1) % sub, i * sub + (j + 1) % sub) for i in range(seg) for j in range(sub)]
    G[mat].add(verts, faces, [[(0, 0)] * 4 for _ in faces], [tint] * len(verts))


# ROOF SHAPE

def sag(x):
    return 0.17 * math.cos(max(-1, min(1, x / (HL + OV))) * math.pi / 2) ** 1.3


class Slope:
    """One side of a thatched roof. s runs along the ridge, t from ridge (0) to eave (1)."""

    def __init__(self, bay, side):
        self.bay, self.side = bay, side
        self.s0, self.s1 = (BRY, -0.45) if bay else (-HL - OV, HL + OV)
        self.run = BHALF if bay else HW + EV

    def base(self, s, t):
        d = -0.10 * math.sin(math.pi * t)
        if self.bay:
            return V((BXM + self.side * self.run * t, s, ZBR + (ZBE - ZBR) * t + d))
        return V((s, self.side * self.run * t, (ZRIDGE - sag(s)) * (1 - t) + (ZEAVE - 0.3 * sag(s)) * t + d))

    def frame(self, s, t):
        e = 1e-3
        down = (self.base(s, t + e) - self.base(s, t - e)).normalized()
        along = V((0, 1, 0)) if self.bay else V((1, 0, 0))
        n = along.cross(down).normalized()
        if n.z < 0:
            n = -n
        return along, down, n

    def length(self):
        return (self.base((self.s0 + self.s1) / 2, 1) - self.base((self.s0 + self.s1) / 2, 0)).length


def roof_height(bay, x, y):
    if bay:
        t = abs(x - BXM) / BHALF
        return -9 if t > 1.02 or y < BRY or y > -0.45 else Slope(True, 1).base(y, t).z
    t = abs(y) / (HW + EV)
    return -9 if t > 1.02 or abs(x) > HL + OV else Slope(False, 1).base(x, t).z


def hidden(bay, p, margin=0.10):
    """True where one roof lies underneath the other."""
    return p.z < roof_height(not bay, p.x, p.y) - margin


THICK = 0.17


def thatch(sl, courses):
    ln = sl.length()
    ns = round((sl.s1 - sl.s0) / 0.17)
    out = [0, .12, .45, .78, .95, 1.0]
    lift = [.035, .055, .085, .125, .14, .10]
    g = G["thatch"]
    seed = rng.uniform(0, 50)
    ou = rng.random()
    # Which way round a face must be wound to look outwards
    al, dn, n = sl.frame((sl.s0 + sl.s1) / 2, 0.5)
    flip = dn.cross(al).dot(n) < 0
    for k in range(courses):
        t0, t1 = k / courses, (k + 1) / courses
        last = k == courses - 1
        verts, cols, uvc = [], [], []
        rows = len(out) + 1 + (1 if last else 0)
        for i in range(ns + 1):
            s = sl.s0 + (sl.s1 - sl.s0) * i / ns
            rag = 0.022 * mnoise.noise(V((s * 1.3, k * 7.3, seed))) + 0.014 * mnoise.noise(V((s * 6, k * 3.1, seed)))
            puff = 1 + 0.35 * mnoise.noise(V((s * 1.1, k * 5.7, seed + 3)))
            al, dn, n = sl.frame(s, (t0 + t1) / 2)
            wob = al * 0.03 * mnoise.noise(V((s * 3, k, seed + 8)))
            shade = 1 + 0.16 * mnoise.noise(V((s * 0.9, k * 1.9, seed + 5)))
            for j in range(rows):
                if j < len(out):
                    o = out[j]
                    t = t0 + (t1 + rag * (j > 2) - t0) * o
                    off = lift[j] * puff * (1.5 if last and j > 2 else 1)
                    kk = 0.80 + 0.26 * o
                elif j == len(out):          # lip turns under
                    t, off, kk = t1 + rag - 0.012, 0.0 if not last else -THICK, 0.55
                else:                        # underside back to the wall
                    t, off, kk = t1 - 0.10, -THICK - 0.02, 0.4
                p = sl.base(s, min(t, 1.04)) + n * off + wob
                verts.append(p)
                cols.append((shade * kk, shade * kk * 0.985, shade * kk * 0.95))
                uvc.append((ou + s / 1.15, -(t * ln + (0.12 if j == len(out) else 0.3 if j > len(out) else 0)) / 1.15 + k * 0.37))
        faces, uv = [], []
        for i in range(ns):
            for j in range(rows - 1):
                a = i * rows + j
                f = (a, a + 1, a + rows + 1, a + rows)
                if flip:
                    f = f[::-1]
                if hidden(sl.bay, sum((verts[q] for q in f), V()) / 4):
                    continue
                faces.append(f)
                uv.append([uvc[q] for q in f])
        g.add(verts, faces, uv, cols)
        # Loose straw: two layers over the lower edge, one lying on the course.
        for layer, (o, off, tilt, lnk) in enumerate(((0.62, 0.150, -0.12, 0.40), (0.78, 0.172, -0.03, 0.34), (0.22, 0.09, 0.03, 0.36))):
            s = sl.s0 - 0.03 + rng.uniform(0, 0.2)
            while s < sl.s1 + 0.02:
                al, dn, n = sl.frame(s, (t0 + t1) / 2)
                rag = 0.022 * mnoise.noise(V((s * 1.3, k * 7.3, seed)))
                puff = 1 + 0.35 * mnoise.noise(V((s * 1.1, k * 5.7, seed + 3)))
                t = t0 + (t1 - t0) * (o + rng.uniform(-0.06, 0.06)) + rag
                p = sl.base(s, t) + n * off * puff * (1.35 if last and layer < 2 else 1)
                d = dn + n * (tilt + rng.normal(0, 0.05)) + al * rng.normal(0, 0.16) + V((0, 0, (-0.35, -0.12)[layer] if last and layer < 2 else 0))
                if not hidden(sl.bay, p, 0.02):
                    q = rng.uniform(0.86, 1.12)
                    fringe(p, al + dn * rng.normal(0, 0.05), d, rng.uniform(0.5, 0.75), lnk * rng.uniform(0.85, 1.2), (q, q * 0.99, q * 0.95))
                s += rng.uniform(0.32, 0.46)
    # Cut ends along the gable edges, with straw sticking out.
    for s, sign in ((sl.s0, -1),) if sl.bay else ((sl.s0, -1), (sl.s1, 1)):
        n_ = courses * 3
        verts = []
        for i in range(n_ + 1):
            t = i / n_
            al, dn, n = sl.frame(s, min(max(t, 0.02), 0.98))
            f_ = (t * courses) % 1 if t < 1 else 1
            verts += [sl.base(s, t) + n * (0.03 + 0.10 * f_), sl.base(s, t) - n * THICK]
        faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n_)]
        q = [verts[i] for i in faces[0]]
        if (q[1] - q[0]).cross(q[3] - q[0]).dot(al * sign) < 0:
            faces = [f[::-1] for f in faces]
        g.add(verts, faces, [[(q % 2 * 0.2, q // 2 * ln / n_ / 1.15) for q in f] for f in faces], [(0.62, 0.6, 0.56)] * len(verts))
        t = 0.0
        while t < 1:
            al, dn, n = sl.frame(s, min(max(t, 0.02), 0.98))
            # One layer lies on the slope and splays past the edge, two hang over the cut side.
            q = rng.uniform(0.85, 1.08)
            p = sl.base(s, t) + n * (0.13 + rng.uniform(0, 0.03)) - al * sign * 0.16
            fringe(p, dn * 0.35 - al * sign, dn + al * sign * rng.uniform(0.28, 0.42) - n * 0.08, 0.46, 0.36, (q, q, q * 0.96))
            for inset in (0.0, 0.03):
                q = rng.uniform(0.7, 0.98)
                p = sl.base(s, t + rng.uniform(-.02, .02)) + n * 0.12 + al * sign * (0.012 - inset)
                fringe(p, dn, -n + dn * rng.uniform(0.5, 1.1) + al * sign * rng.uniform(0.0, 0.28), 0.40, 0.34, (q, q, q * 0.95))
            t += 0.075


def surface(bay, side, s, t, off=0.13):
    sl = Slope(bay, side)
    al, dn, n = sl.frame(s, t)
    return sl.base(s, t) + n * off, al, dn, n


exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "parts.py")).read())


# BAKED CONTACT SHADE AND EXPORT

def material(name):
    m = bpy.data.materials.new("Cottage_" + name)
    m.use_nodes = True
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = os.path.join(OUT, "textures")

    def image(f, data=False):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(tex, f + ".png"))
        if data:
            n.image.colorspace_settings.name = "Non-Color"
        return n
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    rough = dict(wood=0.82, stone=0.93, plaster=0.95, thatch=0.95, cards=0.9, window=0.35, iron=0.5)[name]
    bs.inputs["Roughness"].default_value = rough
    if name == "iron":
        nt.links.new(vc.outputs[0], bs.inputs["Base Color"])
        bs.inputs["Metallic"].default_value = 0.35
        return m
    t = image({"cards": "cards", "window": "window_color"}.get(name, name + "_color"))
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
    mul.inputs[0].default_value = 1
    nt.links.new(t.outputs[0], mul.inputs[6])
    nt.links.new(vc.outputs[0], mul.inputs[7])
    nt.links.new(mul.outputs[2], bs.inputs["Base Color"])
    if name == "cards":
        gt = nt.nodes.new("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        gt.inputs[1].default_value = 0.4
        nt.links.new(t.outputs[1], gt.inputs[0])
        nt.links.new(gt.outputs[0], bs.inputs["Alpha"])
    elif name == "window":
        nt.links.new(image("window_emissive").outputs[0], bs.inputs["Emission Color"])
        bs.inputs["Emission Strength"].default_value = 1.15
        m.use_backface_culling = True
    else:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(image(name + "_normal", True).outputs[0], nm.inputs["Color"])
        nt.links.new(nm.outputs[0], bs.inputs["Normal"])
        m.use_backface_culling = True
    return m


def occlusion(rays=40, reach=1.1):
    """Darkens creases: per vertex share of blocked rays, against everything but the loose cards."""
    vs, fs = [], []
    for k, g in G.items():
        if k == "cards":
            continue
        b = len(vs)
        vs += g.v
        fs += [tuple(b + i for i in f) for f in g.f]
    b = len(vs)
    vs += [(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)]
    fs.append((b, b + 1, b + 2, b + 3))
    tree = BVHTree.FromPolygons(vs, fs)
    u = (np.arange(rays) + 0.5) / rays
    phi = np.arange(rays) * 2.399963
    dirs = np.stack([np.sqrt(u) * np.cos(phi), np.sqrt(u) * np.sin(phi), np.sqrt(1 - u)], -1)
    res = {}
    for k, g in G.items():
        v = np.array(g.v)
        n = np.zeros_like(v)
        for f in g.f:
            a = np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]])
            for i in f:
                n[i] += a
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        if k == "cards":
            n[:] = n * np.where(n[:, 2:] < 0, -1, 1)
        ao = np.ones(len(v))
        for i in range(len(v)):
            nn = V(n[i])
            if nn.length < 0.5:
                continue
            s = nn.orthogonal().normalized()
            t = nn.cross(s)
            o = V(v[i]) + nn * 0.012
            hit = 0.0
            for d in dirs:
                h = tree.ray_cast(o, s * d[0] + t * d[1] + nn * d[2], reach)
                if h[0] is not None:
                    hit += 1 - 0.6 * h[3] / reach
            ao[i] = 1 - hit / rays
        res[k] = np.clip(0.22 + 0.98 * ao, 0, 1.05)
    return res


def finish():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    ao = occlusion()
    col = bpy.context.scene.collection
    obs = []
    for k, g in G.items():
        me = bpy.data.meshes.new("Cottage_" + k)
        me.from_pydata(g.v, [], g.f)
        uv = me.uv_layers.new(name="UVMap")
        uv.data.foreach_set("uv", np.array([c for f in g.uv for c in f], np.float32).ravel())
        c = np.ones((len(g.v), 4), np.float32)
        c[:, :3] = np.array(g.c) * (ao[k][:, None] if k != "window" else 1)
        # Darkness in creases turns slightly warm instead of grey.
        ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        ca.data.foreach_set("color", np.clip(c, 0, 1).ravel())
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
        me.polygons.foreach_set("use_smooth", g.smooth)
        me.materials.append(material(k))
        ob = bpy.data.objects.new("Cottage_" + k, me)
        col.objects.link(ob)
        if k in ("wood", "stone", "iron"):
            bpy.context.view_layer.objects.active = ob
            ob.select_set(True)
            if k != "stone":
                bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
            md = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
            md.keep_sharp = True
            md.weight = 70
            bpy.ops.object.modifier_apply(modifier="wn")
            ob.select_set(False)
        obs.append(ob)
        me.calc_loop_triangles()
        print(f"{k:8} {len(me.vertices):6} verts {len(me.loop_triangles):6} tris")
    print("total tris", sum(len(o.data.loop_triangles) for o in obs))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "cottage.blend"))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "cottage_raw.glb"), export_format="GLB", export_yup=True,
                              export_apply=True, export_vertex_color="ACTIVE", export_image_format="AUTO", export_tangents=False)


finish()

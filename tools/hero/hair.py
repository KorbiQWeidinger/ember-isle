"""Hair: a dark scalp cap plus tapered clumps, real three strand braids, a ponytail and loose strands."""
import numpy as np
from geo import *
from body import BODY, sheet

pi = np.pi
C = np.array([0, -.002, 1.500])
R = np.random.RandomState(11)
TIE = np.array([0, -.080, 1.594])


def surf(d):
    """Radius of the combed hair surface in direction d (unit vectors)."""
    a = np.where(d[..., 1] > 0, .1140, .1030)
    return 1 / np.sqrt((d[..., 0] / .1010) ** 2 + (d[..., 1] / a) ** 2 + (d[..., 2] / np.where(d[..., 2] > 0, .1220, .150)) ** 2)


def dirv(az, el):
    az, el = np.radians(az), np.radians(el)
    return np.stack([np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)], -1)


def hairline(az):
    return np.interp(np.abs(az), [0, 14, 28, 42, 52, 64, 76, 95, 180], [28.5, 28, 23, 8, -4, -18, -26, -45, -52])


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


ALL = []


def clump(pts, w, th, n=10, wave=0, freq=1.0, cen=C, tip=.10, root=.75, tint=None, sides=5, up=None, bone='head'):
    """One lock: lens shaped tube, widest near the root third, tapering to the tip."""
    k = np.linspace(0, 1, n)
    P = spline(np.asarray(pts, float), n)[:, :3]
    if up is None:
        up = unit(P - cen)
    T, S, U = frames(P, up)
    ph = R.uniform(0, 6.28)
    L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
    P = P + S * (wave * k * np.sin(ph + k * L * freq * 60))[:, None] + U * (wave * .5 * k * np.cos(ph + 1 + k * L * freq * 60))[:, None]
    T, S, U = frames(P, up)
    prof = np.interp(k, [0, .25, .6, 1], [root, 1, .85, tip])
    a = np.linspace(0, 2 * pi, sides + 1)
    c, s = np.cos(a), np.sin(a)
    s = np.where(s < 0, s * .5, s)
    G = P[:, None] + S[:, None] * (w / 2 * prof[:, None] * c)[..., None] + U[:, None] * (th * prof[:, None] * s)[..., None]
    p = grid_part('c', G, flip=True)
    u = (np.arange(sides + 1) / sides * np.clip(w * 5.5, .02, .2) + R.uniform(0, .78))
    p.UV = np.stack(np.broadcast_arrays(u[None], k[:, None]), 2).reshape(-1, 2).copy()
    t = R.uniform(.88, 1.10) if tint is None else tint
    p.tint = np.repeat(t * np.interp(k, [0, .25, 1], [.82, .95, 1.12]), sides + 1)
    p.k = np.repeat(k, sides + 1)
    rad = S[:, None] * c[None, :, None] + U[:, None] * np.maximum(s, -.2)[None, :, None]
    p.N = unit(unit(rad) * .55 + U[:, None] * .65).reshape(-1, 3)
    ALL.append((p, bone))
    return p


def cap():
    G = []
    az = np.linspace(-180, 180, 49)
    for v in np.linspace(0, 1, 13):
        lo = hairline(az)
        el = lo + (89 - lo) * v
        d = dirv(az, el)
        G.append(C + d * (surf(d) * np.interp(v, [0, .1, 1], [.90, .955, .965]))[:, None])
    p = grid_part('cap', np.array(G)[:, ::-1])
    p.tint = np.full(len(p.V), .55)
    p.UV = np.stack([np.tile(np.linspace(0, .98, 49), 13), np.repeat(np.linspace(0, 1, 13), 49)], 1)
    p.k = np.zeros(len(p.V))
    p.N = unit(p.V - C)
    ALL.append((p, 'head'))


def curtain():
    """Dark inner layer so no light shows between the locks beside the neck."""
    G = []
    for z, w, b in [(1.500, .088, -.088), (1.45, .086, -.092), (1.40, .086, -.098), (1.35, .092, -.108), (1.30, .098, -.118)]:
        t = np.linspace(-1.75, 1.75, 23)
        G.append(np.stack([w * np.sin(t), -.012 + (b + .012) * np.cos(t), np.full(23, z)], 1))
    G = np.array(G)
    for H in (G, G[:, ::-1] * [.97, .97, 1]):
        p = grid_part('cur', H)
        p.tint = np.full(len(p.V), .5)
        p.k = np.zeros(len(p.V))
        p.N = (H.reshape(-1, 3) - [0, -.01, 1.4]) * (1 if H is G else -1)
        p.UV = np.stack([np.tile(np.linspace(.1, .5, 23), 5), np.repeat(np.linspace(0, 1, 5), 23)], 1)
        ALL.append((p, 'back'))


def slerp_path(d0, d1, puff, n=7, r0=.80, r1=.93):
    k = np.linspace(0, 1, n)[:, None]
    d = unit(d0 * (1 - k) + d1 * k)
    r = surf(d) * (np.interp(k[:, 0], [0, .16, .8, 1], [r0, 1.0, 1.0, r1]) + puff * np.sin(k[:, 0] * pi) ** .8)
    return C + d * r[:, None]


def swept():
    """Combed back from the hairline to the tie."""
    td = unit(TIE - C)
    for az in np.linspace(-104, 104, 37):
        el = hairline(az) if abs(az) < 72 else np.interp(abs(az), [72, 104], [-8, 6])
        d0 = dirv(az + R.uniform(-2, 2), el - 2.5 + R.uniform(-.8, 1.0))
        puff = np.interp(abs(az), [0, 45, 104], [.075, .05, .02]) + R.uniform(-.012, .012)
        clump(slerp_path(d0, td, puff), R.uniform(.026, .034), .0062, n=12, wave=.0045, freq=.9, tip=.5, root=.30)
    for i in range(40):  # looser locks on top
        az = R.uniform(-85, 85)
        el = (hairline(az) if abs(az) < 72 else -2) + R.uniform(2, 26)
        puff = np.interp(abs(az), [0, 45, 104], [.105, .080, .045]) + R.uniform(-.01, .02)
        clump(slerp_path(dirv(az, el), td, puff, r0=.97), R.uniform(.011, .020), .0050, n=11, wave=.007, freq=1.4, tip=.4, root=.3)


def pony():
    ax = unit(np.array([0, -.80, .55]))
    for i in range(50):
        a = R.uniform(0, 2 * pi)
        q = np.sqrt(R.uniform(0, 1))
        e1, e2 = np.array([1., 0, 0]), np.cross(ax, [1., 0, 0])
        o = e1 * np.cos(a) * q + e2 * np.sin(a) * q
        up = o[2]
        p0 = TIE - ax * .006 + o * .010
        p1 = TIE + ax * .030 + o * np.array([.030, .022, .020])
        reach = R.uniform(.060, .122) + .012 * up
        p2 = np.array([o[0] * .062, TIE[1] - reach * .72, TIE[2] + .016 + .032 * up])
        dz = R.uniform(.08, .19) - .02 * up
        p3 = np.array([o[0] * .075 + R.uniform(-.012, .012), TIE[1] - reach - .004, TIE[2] - dz * .5])
        p4 = np.array([o[0] * .070 + R.uniform(-.015, .015), TIE[1] - reach * R.uniform(.7, 1.15) + .004, TIE[2] - dz])
        clump([p0, p1, p2, p3, p4], R.uniform(.018, .030), .0065, n=13, wave=.0125, freq=.72, cen=TIE + [0, -.02, -.07], tip=.06, root=.45, bone='pony')
    for i in range(12):  # flyaway ends
        s = R.choice([-1, 1])
        x = R.uniform(.005, .05) * s
        z = R.uniform(-.09, .03)
        y = -R.uniform(.09, .115)
        clump([TIE + [x * .3, -.03, .01], TIE + [x, y * .8, z + .02], TIE + [x * 1.3, y, z - .015], TIE + [x * 1.5, y - .022, z - .012 + R.uniform(-.01, .02)]], .008, .003, n=10, wave=.003, tip=.05, root=.4, cen=TIE + [0, -.02, -.07], bone='pony')
    # leather and brass tie
    t = np.linspace(0, 2 * pi, 17)
    e1, e2 = np.array([1., 0, 0]), np.cross(ax, [1., 0, 0])
    G = []
    for h, r in [(-.010, .0135), (-.010, .0165), (-.004, .0175), (0, .0160), (.004, .0175), (.010, .0165), (.010, .0135)]:
        G.append(TIE + ax * (h + .004) + (e1 * np.cos(t)[:, None] + e2 * np.sin(t)[:, None]) * r)
    p = fix_winding(grid_part('hairtie', np.array(G), bone='head', cls='brass'))


def back_limit(x, z):
    """Forward most position allowed for loose back hair so it stays outside the clothes."""
    v = BODY(np.minimum(z, 1.34))
    u = np.clip(np.abs(x) / np.maximum(v[..., 0], .13), 0, .97)
    m = -.03
    return np.where(z < 1.37, m + (v[..., 2] - m) * (1 - u ** 2.3) ** .5 - .034, .2)


def long_hair():
    for layer, cnt in ((0, 23), (1, 23)):
        for a in np.linspace(-1, 1, cnt):
            a = a + R.uniform(-.03, .03)
            az = 180 - a * 82  # from behind one ear to the other
            s = np.sign(a) if a else 1
            r = dirv(az, R.uniform(4, 16) if layer else R.uniform(-8, 6))
            p0 = C + r * surf(r) * .95
            r1 = dirv(az, -26)
            p1 = C + r1 * surf(r1) * (.97 + .05 * layer)
            zend = np.interp(abs(a), [0, .5, .85, 1], [1.195, 1.205, 1.265, 1.30]) + R.uniform(-.03, .035)
            x2 = np.sin(a * 1.45) * .108
            pts = [p0, p1]
            for q in (.30, .62, 1.0):
                z = 1.42 + (zend - 1.42) * q
                x = x2 * (1 + .22 * q) + R.uniform(-.006, .006)
                f = np.interp(q, [0, .3, .62, 1], [-.098, -.125, -.146, -.150]) * np.sqrt(max(0, 1 - (abs(x) / .165) ** 2.2)) - .008 * layer
                f = min(f, float(back_limit(np.array(x), np.array(z))) - .006 * layer)
                pts.append((x, f, z))
            clump(pts, R.uniform(.024, .036), .0072, n=15, wave=.0105, freq=.55, tip=.07, root=.6, cen=np.array([0, -.03, 1.36]), bone='back')


def braid(pts, r, w, turns, name=None, bone='head', cen=C):
    """Three strands woven round a centre line."""
    n = int(turns * 7)
    P = spline(np.asarray(pts, float), n)[:, :3]
    up = unit(P - cen)
    T, S, U = frames(P, up)
    k = np.linspace(0, turns * 2 * pi, n)
    tp = np.interp(np.linspace(0, 1, n), [0, .12, .75, 1], [.85, 1, .92, .70])[:, None]
    for j in range(3):
        a = k + j * 2 * pi / 3
        Q = P + S * (w * np.sin(a))[:, None] * tp + U * (w * .62 * np.sin(2 * a))[:, None] * tp
        q = clump(Q, r * 2.0, r * .95, n=n, tip=.95, root=.95, sides=5, up=U, tint=[.92, 1.04, 1.0][j], bone=bone)
        # darker where a strand dives under the others
        q.tint = q.tint * np.repeat(np.interp(np.sin(2 * a), [-1, .2, 1], [.62, .95, 1.10]), 6)


def bead(c, d, r, h, cls):
    d = unit(np.asarray(d, float))
    sweep('bead', [(*(c - d * h), r * .85, r * .85), (*(c - d * h * .8), r, r), (*c, r * 1.08, r * 1.08), (*(c + d * h * .8), r, r), (*(c + d * h), r * .85, r * .85)], 6, 10, up=(0, 1, .1), bone=None, cls=cls)
    return PARTS[-1]


def tuft(c, d, L, r, n, bone, cen):
    d = unit(np.asarray(d, float))
    for i in range(n):
        o = R.normal(size=3) * r * .55
        o -= d * (o @ d)
        clump([c + o * .5, c + d * L * .30 + o * 1.7, c + d * L * .68 + o * 1.6, c + d * L * R.uniform(.85, 1.12) + o * .7], r * 1.15, r * .50, n=8, wave=.002, tip=.06, root=.6, cen=cen, bone=bone)


def braids():
    for s in (1, -1):
        m = np.array([s, 1, 1])
        sd = 'L' if s > 0 else 'R'
        # front braids over the scarf
        path = np.array([(.082, -.022, 1.462), (.093, -.012, 1.415), (.100, .022, 1.365), (.103, .068, 1.325), (.099, .092, 1.290)]) * m
        cen = np.array([0, -.02, 1.33])
        braid(path, .0068, .0088, 4.2, bone='braid.' + sd, cen=cen)
        b = bead(path[-1] + [0, .001, -.004], (0, .25, -1), .0095, .0070, 'cord')
        b.kw['bone'] = 'braid.' + sd
        tuft(path[-1] + [0, .002, -.008], (-.05 * s, .22, -1), .072, .0125, 8, 'braid.' + sd, cen)
        # thin braids at the back with metal beads
        path = np.array([(.086, -.070, 1.512), (.092, -.112, 1.455), (.087, -.139, 1.405), (.083, -.153, 1.365)]) * m
        cen = np.array([0, -.03, 1.42])
        braid(path, .0052, .0062, 4.6, bone='back', cen=cen)
        b = bead(path[-1] + [0, -.001, -.004], (0, -.2, -1), .0085, .0080, 'steel')
        b.kw['bone'] = 'back'
        tuft(path[-1] + [0, -.002, -.010], (0, -.16, -1), .070, .0100, 5, 'back', cen)
        # braid running back above the ear
        path = np.array([(.0905, .052, 1.530), (.1025, .018, 1.527), (.1030, -.022, 1.524), (.088, -.062, 1.535), (.052, -.093, 1.556)]) * m
        braid(path, .0078, .0094, 4.0)
        # locks between face and ear
        for i in range(5):
            j = i * .007
            clump(np.array([(.0800, .050 - j, 1.525), (.0875, .040 - j, 1.480), (.0890, .026 - j, 1.430), (.0880, .010 - j, 1.385), (.0920, -.012 - j, 1.335)]) * m, .0135, .0045, n=12, wave=.0030, freq=.8, tip=.12, root=.5)
        # strands framing the face
        clump(np.array([(.030, .106, 1.566), (.050, .1085, 1.545), (.0610, .1010, 1.523), (.0680, .0900, 1.500)]) * m, .0085, .0028, n=10, wave=.001, tip=.05, root=.8)
        clump(np.array([(.040, .101, 1.568), (.062, .0985, 1.542), (.0725, .0860, 1.512), (.0790, .0720, 1.478)]) * m, .0095, .0030, n=10, wave=.0012, tip=.05, root=.8)
        clump(np.array([(.062, .086, 1.548), (.0800, .0720, 1.500), (.0850, .0580, 1.455), (.0800, .0500, 1.415), (.0755, .0460, 1.392)]) * m, .0070, .0026, n=12, wave=.0015, tip=.05, root=.8)
        clump(np.array([(.0890, -.004, 1.470), (.1090, .002, 1.452), (.1230, .000, 1.425), (.1210, -.004, 1.400), (.1120, -.006, 1.380)]) * m, .0035, .0020, n=12, wave=.001, tip=.1, root=.8)
    for i in range(10):  # flyaways on the crown
        a, e = R.uniform(-90, 90), R.uniform(38, 70)
        d0, d1 = dirv(a, e), dirv(a + R.uniform(-30, 30), e + 26)
        q = slerp_path(d0, d1, .10, r0=1.0, r1=1.13)
        clump(q, .0028, .0016, n=9, wave=.002, tip=.1, root=.6)


def build():
    cap(); curtain(); swept(); long_hair(); pony(); braids()
    groups = {}
    for p, b in ALL:
        groups.setdefault(b, []).append(p)
    for b, ps in groups.items():
        t = np.concatenate([p.tint for p in ps])
        k = np.concatenate([p.k for p in ps])
        q = join('hair_' + b, ps, bone='hair_' + b, cls='hair', kind='hair')
        q.tint, q.k, q.N = t, k, np.concatenate([p.N for p in ps])

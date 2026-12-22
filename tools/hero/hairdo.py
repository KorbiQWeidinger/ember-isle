"""Her hair laid out lock by lock: combed back into a high ponytail, long waves behind, braids and loose
strands round the face. Positions are read off the three views of the sheet."""
import numpy as np
from geo import frames, spline
from locks import OUT, lock, solid, unit, TILES
from hair import surf, dirv, slerp_path, C, TIE
from body import BODY

pi = np.pi
R = np.random.RandomState(21)
M = lambda a, s: np.array(a, float) * [s, 1, 1]


def hairline(az):
    return np.interp(np.abs(az), [0, 14, 28, 42, 52, 64, 76, 95, 180], [25.5, 25, 20.5, 9, 1, -3, 0, -10, -52])


def tube(P, r, up, b, bone, q=0., sides=8, rep=2.2, squash=.8):
    """Closed rope strand (braids): opaque, strand texture running along it."""
    P = np.asarray(P, float); n = len(P)
    T, S, U = frames(P, up)
    a = np.linspace(0, 2 * pi, sides + 1)
    r = np.broadcast_to(r, n)[:, None]
    rad = S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]
    G = P[:, None] + S[:, None] * (r * np.cos(a))[..., None] + U[:, None] * (r * squash * np.sin(a))[..., None]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    u = (7 + .06 + .88 * np.abs(np.linspace(-1, 1, sides + 1))) / TILES
    uv = np.stack(np.broadcast_arrays(u[None], (.02 + .96 * (L / L[-1]))[:, None]), 2).reshape(-1, 2)
    i = (np.arange(n - 1)[:, None] * (sides + 1) + np.arange(sides)[None]).ravel(); C_ = sides + 1
    F = np.concatenate([np.stack([i, i + C_ + 1, i + 1], 1), np.stack([i, i + C_, i + C_ + 1], 1)])
    V, N = G.reshape(-1, 3), rad.reshape(-1, 3)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (fn * N[F[:, 0]]).sum() < 0:
        F = F[:, ::-1]
    solid(V, F, N, np.repeat(np.broadcast_to(b, n), C_), bone, q, uv)


def cap():
    G = []
    az = np.linspace(-180, 180, 61)
    for v in np.linspace(0, 1, 13):
        lo = np.where(np.abs(az) > 58, np.interp(np.abs(az), [58, 70, 82, 100, 112, 126, 180], [-2, -4, -16, -22, -26, -46, -52]), hairline(az) - 1)
        d = dirv(az, lo + (89 - lo) * v)
        G.append(C + d * (surf(d) * np.interp(v, [0, .06, .2, 1], [.80, .90, .955, .965]))[:, None])
    G = np.array(G)
    V = G.reshape(-1, 3)
    i = (np.arange(12)[:, None] * 61 + np.arange(60)[None]).ravel()
    F = np.concatenate([np.stack([i, i + 1, i + 62], 1), np.stack([i, i + 62, i + 61], 1)])
    N = unit(V - C)
    if (np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]) * N[F[:, 0]]).sum() < 0:
        F = F[:, ::-1]
    uv = np.stack([np.tile((7.05 + .9 * np.abs(((np.linspace(0, 6, 61)) % 2) - 1)) / TILES, 13), np.repeat(np.linspace(0, 1, 13), 61)], 1)
    solid(V, F, N, .42, 'head', -.7, uv)


def curtain():
    G = np.array([np.stack([w * np.sin(t), -.012 + (b + .012) * np.cos(t), np.full(23, z)], 1)
                  for z, w, b in [(1.520, .070, -.090), (1.45, .072, -.092), (1.40, .070, -.096), (1.35, .070, -.102), (1.31, .070, -.108)] for t in [np.linspace(-1.2, 1.2, 23)]])
    V = G.reshape(-1, 3)
    i = (np.arange(4)[:, None] * 23 + np.arange(22)[None]).ravel()
    F = np.concatenate([np.stack([i, i + 1, i + 24], 1), np.stack([i, i + 24, i + 23], 1)])
    uv = np.stack([np.tile(np.linspace(7.05, 7.95, 23) / TILES, 5), np.repeat(np.linspace(0, 1, 5), 23)], 1)
    solid(V, np.concatenate([F, F[:, ::-1]]), unit(V - [0, -.01, 1.4]), .48, 'back', -.9, uv)


def swept():
    td = unit(TIE - C)
    # three layers: a full under layer, looser locks above it, and fine strands on top
    for lay, (cnt, w0, w1, dp) in enumerate(((52, .030, .038, 0), (56, .016, .026, .040), (40, .010, .016, .070))):
        for az in np.linspace(-128, 128, cnt):
            az = az + R.uniform(-2.5, 2.5)
            a = abs(az)
            el = hairline(az) if a < 70 else np.interp(a, [70, 84, 102, 128], [0, 4, 9, 14])
            el = el + (R.uniform(-1.5, .8) if lay == 0 else R.uniform(-1, 3) if lay == 1 else R.uniform(0, 16))
            puff = np.interp(a, [0, 45, 102], [.085, .06, .03]) + dp + R.uniform(-.012, .014)
            P = slerp_path(dirv(az, el), td, puff, n=9, r0=.86 if lay < 2 else .93, r1=.92)
            # locks lean over their neighbours before they reach the tie
            sw = np.sin(np.linspace(0, 1, 9) * pi) * R.uniform(-.012, .012)
            P = P + np.cross(unit(P - C), td) * sw[:, None]
            t = [R.randint(4), R.randint(4), 4 + R.randint(2)][lay]
            lock(P, R.uniform(w0, w1), tile=t, n=14, wave=[.0015, .005, .008][lay], cycles=R.uniform(.8, 1.6), root=.55, tip=.55, lift=.0008 * lay,
                 light=(.50 + .10 * lay, .74 + .10 * lay), R=R, tone=[-.35, .05, .45][lay] + R.uniform(-.2, .25), arch=.20)
    # baby hairs along the forehead
    for i in range(0):
        az = R.uniform(-62, 62)
        el = hairline(az) - .5
        P = slerp_path(dirv(az, el), dirv(az * 1.06 + R.uniform(-9, 9), el + R.uniform(14, 24)), .07, n=6, r0=.885, r1=1.05)
        lock(P, R.uniform(.007, .012), tile=6, n=7, wave=.001, root=.9, tip=.5, light=(.9, 1), R=R, tone=.4, cols=2)


def pony():
    ax = unit(np.array([0, -.62, .78]))
    e1 = np.array([1., 0, 0]); e2 = np.cross(ax, e1)
    cen = TIE + [0, -.01, -.10]
    # a dozen big waves, each made of several locks that move together
    G_ = 15
    for c in range(G_):
        a = (c + .5) / G_ * 2 * pi * 1.0 + R.uniform(-.15, .15)
        out_ = R.uniform(.55, 1) if c % 3 else R.uniform(.1, .5)
        ph, cy, amp = R.uniform(0, 6.28), R.uniform(1.25, 1.7), R.uniform(.012, .018)
        back, drop = R.uniform(.055, .100), R.uniform(.11, .21)
        side = np.cos(a) * out_
        for lay in (0, 0, 1, 1, 1, 2):
            o = (e1 * np.cos(a) + e2 * np.sin(a)) * out_
            j = R.normal(size=3) * [.0055, .0045, .004] * (1 if lay else .5)
            d = drop * R.uniform(.82, 1.12)
            P = [TIE - ax * .008 + o * .010, TIE + ax * (.028 + .010 * np.sin(a) * out_) + o * [.032, .018, .014] + j * .4,
                 TIE + np.array([side * .064, -back * .62, .034 + .016 * np.sin(a) * out_]) + j,
                 TIE + np.array([side * .092, -back * .95, -.030]) + j * 1.3,
                 TIE + np.array([side * .104, -back * .95, -.03 - d * .52]) + j * 1.4,
                 TIE + np.array([side * .100, -back * 1.02, -.03 - d]) + j * 1.0]
            lock(P, [R.uniform(.026, .034), R.uniform(.018, .026), R.uniform(.009, .013)][lay], 'pony', tile=[R.randint(4), R.randint(4), 4 + R.randint(2)][lay],
                 n=26, wave=amp, cycles=cy, phase=ph + R.normal() * .18, cen=cen, root=.35, tip=.38, light=(.55, 1.0), R=R, tone=[-.40, .0, .35][lay] + R.uniform(-.15, .2), arch=.20, k0=.22, cols=3)
    for i in range(12):   # ends that flick out
        s = R.choice([-1, 1]); z = R.uniform(-.13, .01); y = -R.uniform(.075, .105)
        P = [TIE + [0, -.02, .02], TIE + [.03 * s, y * .7, .02 + z * .3], TIE + [R.uniform(.03, .07) * s, y, z], TIE + [R.uniform(.05, .095) * s, y - .022, z - .014 + R.uniform(-.008, .02)]]
        lock(P, .010, 'pony', tile=5, n=16, wave=.005, cen=cen, root=.4, tip=.4, light=(.7, 1), R=R, tone=.5, cols=2)
    # leather and brass tie
    t = np.linspace(0, 2 * pi, 21)
    G = np.array([TIE + ax * (h + .006) + (e1 * np.cos(t)[:, None] + e2 * np.sin(t)[:, None]) * r for h, r in
                  [(-.011, .0125), (-.011, .0170), (-.007, .0182), (-.003, .0168), (0, .0164), (.003, .0168), (.007, .0182), (.011, .0170), (.011, .0125)]])
    return G, ax


def back_limit(x, z):
    v = BODY(np.minimum(z, 1.34)); u = np.clip(np.abs(x) / np.maximum(v[..., 0], .13), 0, .97)
    return np.where(z < 1.37, -.03 + (v[..., 2] + .03) * (1 - u ** 2.3) ** .5 - .034, .2)


def long_hair():
    G_ = 17
    for c in range(G_):
        a0 = -1 + 2 * c / (G_ - 1)
        ph, cy, amp = R.uniform(0, 6.28), R.uniform(1.4, 1.9), R.uniform(.011, .017)
        zend = np.interp(abs(a0), [0, .5, .85, 1], [1.185, 1.20, 1.245, 1.275]) + R.uniform(-.030, .030)
        for lay in (0, 0, 1, 1, 1, 2):
            a = np.clip(a0 + R.normal() * (.045 if lay else .03), -1, 1)
            low = max(0, abs(a) - .80) / .20
            r = dirv(180 - a * 78, (R.uniform(8, 16) if lay else R.uniform(-2, 8)) - 14 * low); p0 = C + r * surf(r) * .95
            r1 = dirv(180 - a * 76, -24 - 12 * low); p1 = C + r1 * surf(r1) * (.94 + .02 * lay)
            pts = [p0, p1]
            for q in (.28, .60, 1.0):
                z = 1.41 + (zend + R.uniform(-.010, .010) - 1.41) * q
                x = np.sin(a * 1.5) * .098 * (1 + .22 * q)
                f = np.interp(q, [0, .28, .6, 1], [-.095, -.120, -.143, -.150]) * np.sqrt(max(0, 1 - (abs(x) / .170) ** 2.2)) - .006 * lay
                pts.append((x, min(f, float(back_limit(np.array(x), np.array(z))) - .006 * lay), z))
            lock(pts, [R.uniform(.036, .044), R.uniform(.022, .032), R.uniform(.010, .015)][lay], 'back', tile=[R.randint(4), R.randint(4), 4 + R.randint(2)][lay], n=26,
                 wave=amp * (.8 + .15 * lay), cycles=cy, phase=ph + R.normal() * .2, cen=(0, -.02, 1.36), root=.7, tip=.38, light=(.50, .98), R=R,
                 tone=[-.45, -.05, .30][lay] + R.uniform(-.15, .2), arch=.20, k0=.15, cols=3)


def braid(pts, r, w, turns, bone='head', cen=C, tone=.1):
    n = int(turns * 9)
    P = spline(np.asarray(pts, float), n)[:, :3]
    up = unit(P - cen); T, S, U = frames(P, up)
    k = np.linspace(0, turns * 2 * pi, n)
    tp = np.interp(np.linspace(0, 1, n), [0, .10, .75, 1], [.8, 1, .92, .70])
    for j in range(3):
        a = k + j * 2 * pi / 3
        Q = P + S * (w * np.sin(a) * tp)[:, None] + U * (w * .60 * np.sin(2 * a) * tp)[:, None]
        b = np.interp(np.sin(2 * a), [-1, .1, 1], [.45, .78, 1.0])
        tube(Q, r * tp, U, b, bone, tone + [-.12, .1, 0][j])
    for i in range(int(turns * 2.2)):   # little hairs that escape the weave
        c = R.uniform(.05, .9); p = P[int(c * (n - 1))]; u = U[int(c * (n - 1))]; t = T[int(c * (n - 1))]; s = S[int(c * (n - 1))] * R.choice([-1, 1])
        lock([p + s * w * .6, p + t * .010 + s * (w + r) * 1.05 + u * .002, p + t * .024 + s * (w + r) * R.uniform(.9, 1.35) + u * .003], .0035, bone, tile=6, n=6, cols=2, cen=cen, root=.6, tip=.4, light=(.7, .95), R=R, tone=.5)


def ring(c, d, prof):
    d = unit(np.asarray(d, float)); a = unit(np.cross(d, [0, 1, .1])); b = np.cross(d, a); t = np.linspace(0, 2 * pi, 15)
    return np.array([c + d * h + (a * np.cos(t)[:, None] + b * np.sin(t)[:, None]) * r for h, r in prof])


def tuft(c, d, L, r, n, bone, cen):
    d = unit(np.asarray(d, float))
    for i in range(n):
        o = R.normal(size=3) * r * .6; o -= d * (o @ d)
        lock([c + o * .35, c + d * L * .28 + o * 1.6, c + d * L * .66 + o * 1.5, c + d * L * R.uniform(.85, 1.15) + o * .8], r * 1.5, bone, tile=R.randint(6), n=9, wave=.0022, cen=cen, root=.45, tip=.5,
             light=(.6, 1), R=R, tone=R.uniform(-.2, .5), arch=.25)


def braids():
    trims = []
    for s in (1, -1):
        sd = 'L' if s > 0 else 'R'; b = 'braid.' + sd
        path = M([(.080, -.030, 1.440), (.091, -.014, 1.405), (.099, .022, 1.362), (.103, .068, 1.325), (.099, .094, 1.290)], s)
        cen = np.array([0, -.02, 1.33])
        braid(path, .0062, .0086, 4.0, b, cen)
        trims.append(('cord', b, ring(path[-1] + [0, .001, -.004], (0, .25, -1), [(-.008, .0062), (-.007, .0088), (0, .0098), (.007, .0088), (.008, .0062)])))
        tuft(path[-1] + [0, .002, -.008], (-.05 * s, .22, -1), .076, .0120, 12, b, cen)
        path = M([(.074, -.075, 1.512), (.080, -.114, 1.455), (.077, -.141, 1.405), (.074, -.157, 1.365)], s)
        cen = np.array([0, -.03, 1.42])
        braid(path, .0050, .0062, 4.6, 'back', cen)
        trims.append(('steel', 'back', ring(path[-1] + [0, -.001, -.006], (0, -.2, -1), [(-.010, .0060), (-.009, .0092), (-.004, .0098), (0, .0088), (.004, .0098), (.009, .0092), (.010, .0060)])))
        tuft(path[-1] + [0, -.002, -.014], (0, -.16, -1), .080, .0105, 9, 'back', cen)
        braid(M([(.0800, .056, 1.536), (.0985, .024, 1.532), (.1010, -.018, 1.527), (.090, -.058, 1.535), (.056, -.090, 1.556)], s), .0072, .0092, 4.2)
        # hair in front of the ear, falling from the temple to the scarf
        for i in range(9):
            j = i * .0052
            P = M([(.0560, .084 - j, 1.588), (.0940, .066 - j, 1.552), (.0985, .049 - j, 1.505), (.0915, .037 - j * 1.05, 1.450), (.0870, .024 - j, 1.400), (.0890, .010 - j, 1.345), (.0930, .004 - j, 1.300 + .02 * R.uniform(-1, 1))], s)
            P = P + R.uniform(-.0015, .0015, P.shape)
            if j > .030:      # behind this the ear begins: end above it
                continue
            lock(P, R.uniform(.016, .022), tile=R.randint(4), n=22, wave=R.uniform(.003, .006), cycles=R.uniform(1.4, 2), root=.8, tip=.3, light=(.60, 1.0), R=R, tone=R.uniform(-.1, .7), arch=.2, k0=.2)
        # fringe: soft tapering strands that part above the forehead and curve out past the brow
        for P, w, t, tn in (([(.002, .100, 1.576), (.026, .1130, 1.566), (.0470, .1125, 1.548), (.0580, .1065, 1.525), (.0590, .1040, 1.506)], .014, 1, .15),
                            ([(.006, .100, 1.577), (.034, .1120, 1.565), (.0550, .1075, 1.545), (.0660, .0980, 1.518), (.0690, .0930, 1.496)], .016, 2, .30),
                            ([(.012, .098, 1.577), (.044, .1080, 1.565), (.0640, .0990, 1.541), (.0745, .0870, 1.508), (.0775, .0790, 1.476)], .017, 0, .25),
                            ([(.020, .096, 1.577), (.054, .1010, 1.564), (.0730, .0880, 1.535), (.0815, .0750, 1.495), (.0830, .0680, 1.455), (.0795, .0640, 1.425)], .016, 3, .40),
                            ([(-.004, .102, 1.574), (.016, .1150, 1.564), (.0350, .1165, 1.548), (.0460, .1130, 1.530)], .008, 5, .35),
                            ([(.004, .101, 1.576), (.030, .1150, 1.562), (.0500, .1130, 1.540), (.0570, .1080, 1.518), (.0545, .1070, 1.500)], .006, 5, .5),
                            ([(.050, .092, 1.560), (.0765, .0790, 1.522), (.0840, .0670, 1.475), (.0810, .0600, 1.435), (.0750, .0570, 1.402)], .010, 5, .5),
                            ([(.0860, -.030, 1.440), (.0990, -.012, 1.430), (.1130, -.006, 1.410), (.1120, -.010, 1.380), (.1030, -.016, 1.350)], .011, 4, .45)):
            for e in range(2 if w > .012 else 1):
                Q = M(P, s) + R.uniform(-.0015, .0015, (len(P), 3)) + [0, .001 * e, 0]
                lock(Q, w * (1 if e == 0 else .5), tile=t if e == 0 else 5, n=22, wave=.0035, cycles=1.3, phase=1.0 + .3 * e, root=.5, tip=.22, light=(.62, 1.0), R=R, tone=tn + .15 * e, arch=.24, cols=3)
    # middle braid at the back
    path = np.array([(0, -.128, 1.440), (0, -.146, 1.405), (0, -.158, 1.372)]); cen = np.array([0, -.03, 1.40])
    braid(path, .0056, .0070, 2.4, 'back', cen)
    trims.append(('brass', 'back', ring(path[-1] + [0, -.001, -.004], (0, -.2, -1), [(-.006, .0062), (-.005, .0092), (0, .0098), (.005, .0092), (.006, .0062)])))
    tuft(path[-1] + [0, -.002, -.010], (0, -.10, -1), .110, .0125, 11, 'back', cen)
    for i in range(26):   # stray hairs on the crown
        a, e = R.uniform(-95, 95), R.uniform(25, 70)
        P = slerp_path(dirv(a, e), dirv(a + R.uniform(-28, 28), e + 28), .12, n=7, r0=1.0, r1=1.14)
        lock(P, .007, tile=6, n=9, wave=.003, root=.7, tip=.4, light=(.8, 1), R=R, tone=.8, cols=2)
    return trims


def build():
    """Returns the trims (tie, beads) as (class, bone, ring grid)."""
    OUT.clear()
    cap(); curtain(); swept(); long_hair()
    tie, _ = pony()
    return [('brass', 'head', tie)] + braids()

"""Clothes, limbs and gear. Heights and widths are measured on the concept sheet views."""
import numpy as np
from geo import *

pi = np.pi
# z -> halfwidth, front, back  (front and side views; the back under the arms is inferred)
BODY = table([
    (1.345, .055, .020, -.075), (1.325, .085, .026, -.088), (1.30, .125, .038, -.102), (1.275, .150, .054, -.112),
    (1.25, .150, .070, -.116), (1.20, .141, .097, -.115), (1.15, .135, .113, -.108), (1.10, .129, .120, -.100),
    (1.05, .124, .117, -.092), (1.00, .128, .118, -.095), (.95, .140, .122, -.108), (.90, .158, .128, -.120),
    (.85, .174, .132, -.130), (.80, .189, .137, -.138), (.75, .203, .142, -.145), (.70, .213, .148, -.152),
    (.64, .218, .152, -.158), (.55, .222, .155, -.162)])
P_BODY = 2.35


def body_pt(th, z, off=0.0):
    """Point on the garment surface. th = 0 front, +pi/2 her left, pi back."""
    th, z = np.broadcast_arrays(np.asarray(th, float), np.asarray(z, float))
    v = BODY(z)
    s, c = np.sin(th), np.cos(th)
    m = (v[..., 1] + v[..., 2]) / 2
    p = np.stack([v[..., 0] * sgnpow(s, 2 / P_BODY),
                  m + np.where(c > 0, v[..., 1] - m, m - v[..., 2]) * sgnpow(c, 2 / P_BODY), z], -1)
    if np.any(off):
        p = p + body_n(th, z) * np.asarray(off)[..., None]
    return p


def body_n(th, z):
    e = .02
    a = body_pt(th + e, z) - body_pt(th - e, z)
    b = body_pt(th, z + e / 4) - body_pt(th, z - e / 4)
    n = np.cross(b, a)
    return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12)


def th_of(x, z, back=False):
    """Angle whose garment point has the given x."""
    w = BODY(z)[..., 0]
    s = np.clip(np.abs(x) / w, 0, 1) ** (P_BODY / 2)
    t = np.arcsin(s)
    t = np.where(back, pi - t, t)
    return np.sign(x) * t


def sheet(name, G, thick, **kw):
    """Closed cloth panel: outer grid G (outward normals), inner copy offset inwards, rim around."""
    G = np.asarray(G, float)
    dx, dy = np.gradient(G, axis=1), np.gradient(G, axis=0)
    N = np.cross(dx, dy)
    N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
    I = G - N * thick
    r, c = G.shape[:2]
    out = grid_part(name, G)
    inn = grid_part(name + '_in', I, flip=True)
    p = join(name, [out, inn], **kw)
    return rim(p, r, c)


def strap(name, way, n, width, thick, off, **kw):
    """Strap over the garment. way = [(th, z)], th continuous."""
    w = spline([(t, z, 0) for t, z in way], n)
    P = body_pt(w[:, 0], w[:, 1], off)
    return ribbon(name, P, body_n(w[:, 0], w[:, 1]), width, thick, **kw)


def fur(name, tab_or_pts, count, length, width, seed, keep=None, down=(0, 0, -1), flare=.55, kind='fur', **kw):
    """Tufts of fur: bent three sided spikes rooted on a surface. tab_or_pts() -> positions, normals."""
    r = np.random.RandomState(seed)
    P, N = tab_or_pts(r, count)
    if keep is not None:
        k = keep(P)
        P, N = P[k], N[k]
    V, F, UV, NN = [], [], [], []
    down = np.broadcast_to(np.asarray(down, float), P.shape)
    for i, (p, n) in enumerate(zip(P, N)):
        L, W = length * r.uniform(.65, 1.25), width * r.uniform(.7, 1.3)
        d = down[i] + r.normal(size=3) * .22
        s = np.cross(n, d)
        s /= np.linalg.norm(s) + 1e-9
        a = p - n * .004 - d * L * .12
        b = p + (d * .5 + n * flare * .55) * L
        t = p + (d * 1.0 + n * flare * .35 + s * r.uniform(-.3, .3)) * L
        rows = [(a, W), (b, W * .75)]
        o = len(V)
        u0 = r.uniform(0, .9)
        for j, (c, w) in enumerate(rows):
            V += [c - s * w, c + n * w * .9, c + s * w]
            UV += [(u0, j * .5), (u0 + .03, j * .5), (u0 + .06, j * .5)]
        V.append(t)
        UV.append((u0 + .03, 1.0))
        NN += [n + .22 * q for q in (-s, n, s, -s, n, s)] + [n]
        for q in range(2):
            F.append((o + 3 + q, o + 3 + q + 1, o + q + 1, o + q))
            F.append((o + 3 + q + 1, o + 3 + q, o + 6, o + 6))
    p = Part(name, V, F, UV, kind=kind, **kw)
    p.N = np.array(NN)
    return p


def on_loft(tab, z0, z1, p=2.3, off=0.0, cx=None):
    def f(r, n):
        th = r.uniform(0, 2 * pi, n)
        z = r.uniform(z0, z1, n)
        v = tab(z)
        s, c = np.sin(th), np.cos(th)
        m = (v[:, 1] + v[:, 2]) / 2
        P = np.stack([v[:, 3] + v[:, 0] * sgnpow(s, 2 / p), m + (v[:, 1] - v[:, 2]) / 2 * sgnpow(c, 2 / p), z], 1)
        N = np.stack([s, c, 0 * s], 1)
        return P + N * off, N
    return f


def on_tube(pts, k0, k1, off=0.0):
    pts = np.asarray(pts, float)

    def f(r, n):
        k = r.uniform(k0, k1, n)
        Q = spline(pts, n, k)
        P, a, b = Q[:, :3], Q[:, 3], Q[:, 4]
        D = spline(pts, n, k + .01)[:, :3] - P
        D /= np.linalg.norm(D, axis=1, keepdims=True)
        S = np.cross(D, (0, 1, 0))
        S /= np.linalg.norm(S, axis=1, keepdims=True)
        U = np.cross(S, D)
        th = r.uniform(0, 2 * pi, n)
        N = S * np.cos(th)[:, None] + U * np.sin(th)[:, None]
        return P + S * ((a + off) * np.cos(th))[:, None] + U * ((b + off) * np.sin(th))[:, None], N
    return f


def cloth(amp, scale, seed, band=None):
    """Displacement for wrinkles: mostly horizontal ripples."""
    def d(G, P=None):
        n = np.cross(np.gradient(G, axis=1), np.gradient(G, axis=0))
        n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-12
        c = G.mean(1, keepdims=True)
        n *= np.sign(np.sum(n * (G - c), 2, keepdims=True))
        w = 1.0 if band is None else band(G)[..., None]
        k = fbm(G * np.array([.45, .45, 1.6]), scale, seed)
        k[:, -1] = k[:, 0]
        return G + n * (k[..., None] * amp * w)
    return d


def torso():
    zs = np.concatenate([np.linspace(.93, 1.24, 15), np.linspace(1.255, 1.345, 8)])
    loft('tunic', BODY, zs, n=52, p=P_BODY, bone='torso', disp=cloth(.0022, 38, 1))
    # undershirt in the collar opening is painted by the front view

    def panel(name, sx, off, z_top, edge, hem, thick, back_gap, n=24, m=14, **kw):
        """Half of a skirt from its front edge around the side to the back slit."""
        G = []
        for v in np.linspace(1, 0, m):  # bottom row first so normals point out
            row = []
            for u in np.linspace(0, 1, n):
                z = z_top
                for _ in range(4):
                    e = th_of(edge(z), z)
                    e = e * sx
                    b = pi - th_of(back_gap(z), z)
                    th = e + (b - e) * u
                    z = z_top + (hem(th) - z_top) * v
                fold = np.sin(th * 9 + 1) * .004 * v ** 1.5 + np.sin(th * 5 + 2) * .004 * v
                p = body_pt(sx * th, z, off + fold)
                row.append(p)
            G.append(row)
        G = np.array(G)
        if sx < 0:
            G = G[:, ::-1]
        return sheet(name, G, thick, **kw)

    lerp = lambda a, b: (lambda k: np.interp(k, a, b))
    gap = lambda z: np.interp(z, [.64, .80, .9], [.012, .003, .002])
    hem = lambda th: np.interp(th, [.45, 1.2, 1.7, 2.4, 3.1], [.645, .690, .712, .690, .650])
    panel('coat.L', 1, .004, .95, lerp([.64, .70, .80, .90], [.080, .066, .038, .008]), hem, .006, gap, bone='skirt', cls='coat')
    panel('coat.R', -1, .004, .95, lerp([.64, .70, .80, .88], [-.092, -.084, -.058, -.034]), hem, .006, gap, bone='skirt', cls='coat')
    hem2 = lambda th: np.interp(th, [.10, .5, .9, 1.4, 1.8, 2.5, 3.1], [.556, .590, .600, .618, .620, .600, .580])
    panel('under.L', 1, -.009, .94, lerp([.55, .70, .90], [.018, .001, -.030]), hem2, .005, gap, bone='skirt', cls='under')
    hem3 = lambda th: np.interp(th, [.10, .5, .9, 1.4, 1.8, 2.5, 3.1], [.600, .598, .600, .618, .620, .600, .580])
    panel('under.R', -1, -.012, .94, lerp([.55, .70, .90], [-.010, -.012, -.014]), hem3, .005, gap, bone='skirt', cls='under')
    # cream front panel
    G = []
    for v in np.linspace(1, 0, 12):
        row = []
        for u in np.linspace(0, 1, 8):
            zb = np.interp(u, [0, 1], [.588, .560])
            z = .94 + (zb - .94) * v
            x = np.interp(z, [.56, .94], [-.135, -.085]) * (1 - u) + np.interp(z, [.56, .72, .94], [-.044, -.020, -.012]) * u
            row.append(body_pt(th_of(x, z), z, -.004 + .003 * np.sin(u * 7) * v))
        G.append(row)
    sheet('cream', G, .004, bone='skirt', cls='cream')


LEG = table([
    (.80, .078, .085, -.100, .082), (.70, .076, .075, -.092, .092), (.60, .072, .064, -.083, .098), (.55, .070, .062, -.081, .100),
    (.50, .069, .058, -.080, .101), (.465, .071, .056, -.086, .105), (.435, .064, .046, -.085, .106), (.41, .054, .036, -.082, .110)])
WRAP = table([(.425, .053, .036, -.084, .111), (.39, .057, .033, -.094, .113), (.36, .053, .024, -.099, .115), (.33, .047, .014, -.099, .118)])
BOOT = table([
    (.345, .047, .014, -.102, .119), (.30, .050, .014, -.108, .121), (.25, .051, .010, -.110, .122), (.225, .048, .003, -.108, .124),
    (.20, .046, .003, -.106, .126), (.17, .047, .002, -.104, .126), (.15, .045, .001, -.104, .128), (.12, .046, .010, -.106, .129),
    (.09, .049, .024, -.110, .130)])


def legs():
    knee = lambda G: .5 + 1.0 * np.exp(-((G[..., 2] - .455) / .035) ** 2)
    loft('trouser.L', LEG, np.concatenate([[.405], np.linspace(.415, .60, 13), [.66, .72, .80]]), n=28, p=2.1, bone='leg',
         disp=cloth(.0032, 55, 5, knee))
    r = loft('wrap.L', WRAP, np.linspace(.33, .425, 9), n=26, p=2.1, bone='leg')
    V = r.V  # bandage layers: stepped rings, slanted
    a = np.arctan2(V[:, 0] - .114, V[:, 1] + .035)
    step = ((V[:, 2] + .012 * np.sin(a + .8)) / .024) % 1
    n = np.stack([np.sin(a), np.cos(a), 0 * a], 1)
    r.V = V + n * (step[:, None] * .004)

    def lace(G):
        n = G - G.mean(1, keepdims=True)
        n[..., 2] = 0
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        z = G[..., 2]
        k = -.0035 * np.exp(-((z - .205) / .008) ** 2) - .003 * np.exp(-((z - .155) / .008) ** 2) + .0015 * np.sin(z * 210)
        return G + n * k[..., None]
    loft('boot.L', BOOT, np.linspace(.085, .34, 20), n=28, p=2.2, bone='leg', disp=lace)
    # foot, lofted heel to toe: f -> halfwidth, top, centre x
    FT = table([(-.112, .012, .050, .127), (-.106, .028, .078, .127), (-.085, .038, .108, .128), (-.05, .043, .122, .130), (-.01, .045, .118, .134),
                (.03, .049, .092, .140), (.07, .052, .066, .147), (.105, .048, .056, .150), (.125, .036, .046, .151), (.136, .014, .030, .151)])
    G = []
    for f in [-.112, -.106, -.095, -.075, -.05, -.02, .01, .04, .07, .095, .115, .128, .136]:
        w, top, cx = FT(f)
        t = np.linspace(0, 2 * pi, 25)
        s, c = np.sin(t), -np.cos(t)
        z = np.where(c > 0, .024 + (top - .024) * np.abs(c) ** (2 / 2.1), .024 - .024 * np.abs(c) ** (2 / 6))
        x = cx + w * sgnpow(s, 2 / 2.5) * np.where(z < .016, 1.06, 1.0)
        G.append(np.stack([x, np.full_like(x, f) + np.where(z < .016, np.sign(f) * .002, 0), z], 1))
    G = np.array(G)
    G = np.concatenate([np.repeat(G[:1].mean(1, keepdims=True), 25, 1), G, np.repeat(G[-1:].mean(1, keepdims=True), 25, 1)])
    fix_winding(grid_part('foot.L', G, bone='leg'))
    def puff(z0, z1, amt, v=False):
        def d(G):
            c = G.mean(1, keepdims=True)
            n = G - c
            n[..., 2] = 0
            n /= np.linalg.norm(n, axis=2, keepdims=True)
            u = (G[..., 2] - z0) / (z1 - z0)
            a = amt * np.sin(np.clip(u, 0, 1) ** .75 * pi) ** .6 + fbm(G, 120, 3) * amt * .16
            a[:, -1] = a[:, 0]
            if v:  # the cuff opens over the laces at the front
                a = a - amt * 1.3 * np.exp(-(n[..., 0] / .30) ** 2) * (n[..., 1] > 0) * np.clip(1.3 - u, 0, 1)
            return G + n * a[..., None]
        return d
    loft('furbase.L', BOOT, np.linspace(.258, .356, 9), n=32, p=2.2, bone='leg', cls='furbase', disp=puff(.258, .356, .021, True))
    loft('furbase2.L', BOOT, np.linspace(.090, .124, 5), n=26, p=2.2, bone='leg', cls='furbase', disp=puff(.090, .124, .008))
    fur('furboot.L', on_loft(BOOT, .275, .348, 2.2, .018), 330, .040, .0055, 3, flare=.22, bone='leg', cls='fur',
        keep=lambda P: ~((np.abs(P[:, 0] - .119) < .018) & (P[:, 1] > -.03)))
    fur('furankle.L', on_loft(BOOT, .098, .118, 2.2, .006), 110, .018, .0042, 4, flare=.25, bone='leg', cls='fur')


ARM = [(.105, -.055, 1.262, .040, .055), (.150, -.057, 1.232, .062, .064), (.180, -.057, 1.170, .062, .066), (.206, -.057, 1.115, .058, .064)]
FORE = [(.272, -.052, 1.030, .042, .042), (.285, -.046, 1.005, .0445, .045), (.310, -.032, .965, .0425, .042), (.335, -.018, .925, .037, .038), (.352, -.008, .895, .0335, .035)]


def arms():
    sweep('sleeve.L', ARM, 13, 26, bone='arm', disp=cloth(.003, 45, 8))
    # rolled cuffs
    d = np.array([.5, 0, -.87])
    c0 = np.array([.193, -.057, 1.140])
    cuff = [(*(c0 + d * t), a, a * 1.04) for t, a in [(-.028, .058), (-.030, .0655), (-.015, .0675), (.010, .0665), (.030, .0655), (.033, .060), (.020, .052)]]
    sweep('cuff.L', cuff, 13, 28, bone='arm', cap=False, disp=cloth(.002, 60, 9))
    c1 = np.array([.226, -.059, 1.078])
    cr = [(*(c1 - d * .062), .046, .048)] + [(*(c1 + d * t), a, a) for t, a in [(-.030, .050), (-.020, .0565), (-.005, .0575), (.002, .0545), (.012, .0560), (.028, .053), (.032, .046), (.018, .036)]]
    sweep('creamcuff.L', cr, 20, 26, bone='arm', cap=False, disp=cloth(.002, 70, 10))
    skin = [(.215, -.060, 1.10, .040, .040), (.248, -.062, 1.055, .037, .036), (.272, -.052, 1.02, .034, .034), (.35, -.008, .905, .026, .028), (.368, .004, .872, .021, .026)]
    sweep('armskin.L', skin, 9, 18, bone='arm', cls='skin')

    sweep('bracer.L', FORE, 12, 24, bone='arm', cap=False, disp=cloth(.0012, 50, 11))
    # leather plate on the back of the forearm
    plate = [(x + .002, f, z, a + .0045, b + .0045) for x, f, z, a, b in FORE]
    G = sweep('x', plate, 10, 40, cap=False, build=False)
    # slice of the tube facing outwards (her left, slightly back)
    ang = (np.arange(41) / 40) * 2 * pi
    sel = [i for i in range(41) if -1.0 < ((ang[i] + pi) % (2 * pi)) - pi < 1.0]
    sel = sorted(sel, key=lambda i: ((ang[i] + pi) % (2 * pi)) - pi)
    p = sheet('plate.L', G[:, sel], .004, bone='arm', cls='bracer')
    out = np.array([.8, 0, .45])
    if np.sum((p.V[:10 * len(sel)].mean(0) - np.array([.312, -.032, .963])) @ out) < 0:
        print('plate faces inward')
    axis = np.array([.55, .25, -.80])

    def furband(name, k0, k1, amt, n):
        k = np.linspace(k0, k1, n)
        Q = spline(FORE, 2, k)
        Q[:, 3:] += (amt * np.sin(np.linspace(.04, .96, n) * pi) ** .6)[:, None]
        sweep(name, Q, n, 26, bone='arm', cap=False, cls='furbase', disp=cloth(amt * .16, 130, 5))
    furband('furbase3.L', -.10, .17, .0125, 7)
    furband('furbase4.L', .86, 1.03, .0085, 5)
    fur('furelbow.L', on_tube(FORE, .02, .15, .010), 190, .024, .0048, 6, down=axis * .8, flare=.55, bone='arm', cls='fur')
    fur('furelbowup.L', on_tube(FORE, -.06, .04, .008), 100, .020, .0045, 16, down=-axis * .7, flare=.5, bone='arm', cls='fur')
    fur('furwrist.L', on_tube(FORE, .88, 1.0, .006), 110, .017, .0040, 7, down=axis * .8, flare=.5, bone='arm', cls='fur')
    wr = [(.350, -.008, .892, .034, .036), (.360, -.001, .878, .0365, .040), (.372, .006, .858, .0385, .043), (.373, .007, .856, .034, .038)]
    sweep('wrist.L', wr, 6, 22, bone='arm', cap=False, cls='bracer')

    # hand: palm faces her side, thumb forward
    parts = [sweep('h0', [(.362, 0.0, .880, .020, .024), (.374, .008, .858, .0165, .023), (.387, .018, .835, .0165, .029), (.396, .027, .812, .0155, .034), (.400, .031, .798, .013, .034)], 9, 16, p=2.4)]
    for i, (f, L, sp) in enumerate([(.056, .92, .010), (.038, 1.0, .004), (.0195, .95, -.003), (.0035, .78, -.010)]):
        r = [.0092, .0095, .0090, .0078][i]
        base = np.array([.399, f, .806 - (.004 if i in (1, 2) else 0)])
        pts = [(0, 0, .012, r * .9), (.003, .1 * sp, 0, r), (.0085, .5 * sp, -.024 * L, r * .95), (.0065, .9 * sp, -.044 * L, r * .88), (-.004, 1.1 * sp, -.060 * L, r * .82), (-.0135, 1.2 * sp, -.0715 * L, r * .66)]
        parts.append(sweep('h', [(*(base + np.array(q[:3])), q[3], q[3]) for q in pts], 11, 10))
    parts.append(sweep('h', [(.372, .022, .850, .012, .013), (.360, .038, .838, .0130, .0140), (.350, .049, .822, .0115, .0120), (.3445, .056, .806, .0100, .0105), (.343, .058, .792, .0080, .0085), (.3435, .058, .785, .0050, .0055)], 10, 11))
    join('hand.L', parts, bone='arm', cls='skin')


def scarf():
    rolls = [  # z front, z back, halfwidth, front, back, radius
        (1.330, 1.362, .070, .058, -.075, .0150), (1.306, 1.345, .083, .074, -.086, .0190),
        (1.276, 1.325, .094, .083, -.094, .0190), (1.252, 1.305, .092, .086, -.090, .0150)]
    parts = []
    for i, (zf, zb, w, fr, bk, r) in enumerate(rolls):
        t = np.linspace(0, 2 * pi, 41)
        s, c = np.sin(t), -np.cos(t)
        m = (fr + bk) / 2
        P = np.stack([w * sgnpow(s, .9), m + (fr - bk) / 2 * c, zf + (zb - zf) * (1 - c) / 2 + .006 * np.sin(2 * t + i * 1.7) * np.abs(s)], 1)
        n = 12
        a = np.linspace(0, 2 * pi, n + 1)
        O = np.stack([s, c, 0 * s], 1)
        rr = r * (1 + .16 * np.sin(5 * t + i * 2) + .10 * np.sin(9 * t + i))
        rr[-1] = rr[0]
        G = P[:, None] + O[:, None] * (rr[:, None] * np.cos(a))[..., None] + np.array([0, 0, 1.0]) * (rr[:, None] * 1.25 * np.sin(a))[..., None]
        k = fbm(G, 110, 20 + i) * .0022
        k[:, -1], k[-1] = k[:, 0], k[0]
        G = G + (G - P[:, None]) / rr[:, None, None] * k[..., None]
        parts.append(fix_winding(grid_part('r', G.transpose(1, 0, 2))))
    inner = table([(1.24, .078, .080, -.085), (1.28, .086, .080, -.09), (1.32, .074, .064, -.082), (1.35, .060, .045, -.072)])
    parts.append(loft('r', inner, np.linspace(1.235, 1.35, 8), n=36))
    # drape spreading over the shoulders
    dr = table([(1.255, .118, .060, -.108), (1.285, .122, .058, -.106), (1.315, .100, .056, -.100), (1.345, .066, .045, -.080)])
    parts.append(loft('r', dr, np.linspace(1.262, 1.345, 7), n=36, disp=cloth(.003, 60, 31)))
    join('scarf', parts, bone='scarf', cls='scarf')

    def tail(name, pts, w0, w1, seed):
        r = np.random.RandomState(seed)
        n, m = 22, 9
        Q = spline(pts, n)
        P = Q[:, :3]
        T, S, U = frames(P, (0, -1, 0))
        S = S * np.sign(S[:, :1] + 1e-9)
        k = np.linspace(-1, 1, m)
        v = np.linspace(0, 1, n)
        w = (w0 + (w1 - w0) * v)[:, None] / 2
        N = np.cross(T, S)
        N *= np.sign(-N[:, 1:2])
        G = P[:, None] + S[:, None] * (w * k)[..., None] + N[:, None] * (.007 * np.sin(k * 4 + v[:, None] * 5) * (1 - .3 * v[:, None]))[..., None]
        G[-1, :, 2] += np.array([.012, -.022, .006, -.03, 0, -.028, .010, -.016, .014]) * 1.1
        G[-2, :, 2] += np.array([.004, -.008, 0, -.010, 0, -.010, .004, -.006, .004])
        G = G[::-1]  # bottom first
        p = sheet(name, G if np.cross(G[0, 1] - G[0, 0], G[1, 0] - G[0, 0])[1] < 0 else G[:, ::-1], .004, bone='tail', cls='tail')
        return p
    tail('tailA', [(-.070, -.108, 1.315), (-.088, -.146, 1.25), (-.098, -.158, 1.15), (-.112, -.168, 1.03), (-.125, -.186, .885)], .060, .085, 1)
    tail('tailB', [(-.010, -.112, 1.300), (-.018, -.146, 1.24), (-.024, -.152, 1.15), (-.034, -.150, 1.06), (-.042, -.158, .985)], .055, .070, 2)


def gear():
    # strap A: right shoulder to left hip with the big buckle; strap B crosses under it
    F = lambda x, z: (float(th_of(x, z)), z)
    B = lambda x, z: (float(th_of(x, z, True)), z)
    a = [F(-.085, 1.285), F(-.060, 1.240), F(-.032, 1.200), F(.004, 1.153), F(.050, 1.112), F(.100, 1.082), (pi / 2, 1.066), B(.115, 1.075), B(.055, 1.115), B(.005, 1.155), (2 * pi + B(-.045, 1.200)[0], 1.200), (2 * pi + B(-.10, 1.285)[0], 1.285)]
    b = [F(.088, 1.285), F(.055, 1.240), F(.022, 1.195), F(-.012, 1.165), F(-.060, 1.132), F(-.105, 1.100), (-pi / 2, 1.080), B(-.115, 1.080), B(-.055, 1.118), B(-.005, 1.160), (-2 * pi + B(.045, 1.215)[0], 1.215), (-2 * pi + B(.090, 1.285)[0], 1.285)]
    strap('strapB', b, 56, .029, .005, .004, bone='torso', cls='strap')
    strap('strapA', a, 56, .033, .005, .0085, bone='torso', cls='strap')
    # loose strap end past the buckle
    strap('strapEnd', [F(-.050, 1.222), F(-.012, 1.172), F(.038, 1.118)], 12, .031, .0045, .0135, bone='torso', cls='strap')

    def buckle(name, c, n, up, w, h, r=.0032):
        c, n, up = (np.asarray(v, float) for v in (c, n, up))
        n /= np.linalg.norm(n)
        s = np.cross(up, n)
        s /= np.linalg.norm(s)
        up = np.cross(n, s)
        t = np.linspace(0, 2 * pi, 25)
        P = c + s * (w / 2 * sgnpow(np.cos(t), .5))[:, None] + up * (h / 2 * sgnpow(np.sin(t), .5))[:, None]
        k = np.linspace(0, 2 * pi, 7)
        O = s * np.cos(t)[:, None] + up * np.sin(t)[:, None]
        G = P[:, None] + O[:, None] * (r * np.cos(k))[None, :, None] + n * (r * np.sin(k))[None, :, None]
        q = [fix_winding(grid_part('b', G.transpose(1, 0, 2)))]
        q.append(sweep('b', [(*(c - s * w * .5 + n * r), r * .7, r * .7), (*(c + s * w * .5 + n * r * 1.4), r * .6, r * .6)], 3, 6, up=n))
        return join(name, q, bone='torso', cls='steel')
    th, z = F(-.040, 1.207)
    d = body_pt(*F(-.020, 1.180)) - body_pt(*F(-.060, 1.235))
    buckle('buckleA', body_pt(th, z, .0165), body_n(np.array(th), np.array(z)), np.cross(d, body_n(np.array(th), np.array(z))), .034, .043)

    # wide laced waist belt
    top = lambda t: 1.043 - .036 * np.exp(-(np.abs(t) / .28) ** 2.2)
    bot = lambda t: .940 - .008 * np.cos(t)
    T = np.linspace(-pi, pi, 65)
    G = np.array([body_pt(T, bot(T) + (top(T) - bot(T)) * v, .006 + .004 * np.sin(v * pi)) for v in np.linspace(0, 1, 7)])
    sheet('corset', G, .005, bone='torso', cls='corset')
    parts = []
    for fn, ph in ((top, 0), (bot, 1)):
        P = body_pt(T, fn(T), .0085)
        k = np.linspace(0, 2 * pi, 7)
        N = body_n(T, fn(T))
        rr = .0046 * (1 + .25 * np.sin(np.arange(65) * 2.6))
        G = P[:, None] + N[:, None] * (rr[:, None] * np.cos(k))[..., None] + np.array([0, 0, 1.]) * (rr[:, None] * np.sin(k))[..., None]
        parts.append(fix_winding(grid_part('t', G)))
    join('corsetrim', parts, bone='torso', cls='corset')
    full = np.linspace(-pi, pi, 65)
    zb = lambda t: .978 + .008 * np.sin(t)
    ribbon('belt', body_pt(full, zb(full), .0135), body_n(full, zb(full)), .037, .005, bone='torso', cls='strap')
    # low belt winding round the hips: front right up to left, and a thin one crossing it
    strap('belt2', [(-pi, .915), B(-.12, .925), (-pi / 2, .893), F(-.12, .885), F(-.04, .905), F(.05, .930), F(.12, .948), (pi / 2, .925), B(.12, .885), (pi, .915)], 60, .027, .005, .012, bone='skirttop', cls='strap')
    strap('belt3', [F(-.030, .957), F(.035, .940), F(.09, .922), (1.45, .912)], 18, .018, .0045, .017, bone='skirttop', cls='strap')
    # hanging belt end with steel tip
    P = np.array([body_pt(th_of(x, z), z, o) for x, z, o in [(-.082, 1.002, .021), (-.084, .975, .0225), (-.088, .93, .021), (-.093, .885, .017), (-.098, .84, .014), (-.101, .805, .013), (-.102, .776, .013)]])
    P = spline(P, 14)
    N = body_n(th_of(P[:, 0], P[:, 2]), P[:, 2])
    w = np.full(14, .029)
    w[-1], w[-2] = .010, .024
    ribbon('beltend', P, N, w, .0045, bone='skirt', cls='strap')
    th, z = F(-.046, .980)
    buckle('buckleB', body_pt(th, z, .0225), body_n(np.array(th), np.array(z)), (0, 0, 1), .040, .046, .0034)

    def blob(name, c, r, tilt, p=3.4, nu=24, nv=13, fn=None, **kw):
        u = np.linspace(0, 2 * pi, nu + 1)
        v = np.linspace(-pi / 2, pi / 2, nv)
        q = np.stack([sgnpow(np.cos(v), 2 / p)[:, None] * sgnpow(np.cos(u), 2 / p), sgnpow(np.cos(v), 2 / p)[:, None] * sgnpow(np.sin(u), 2 / p), np.repeat(sgnpow(np.sin(v), 2 / p)[:, None], nu + 1, 1)], 2)
        if fn is not None:
            q = fn(q)
        q = q * np.asarray(r)
        ca, sa = np.cos(tilt), np.sin(tilt)
        R = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])
        return fix_winding(grid_part(name, q @ R.T + np.asarray(c), **kw))
    # pouch on her right hip, small sack at the back
    pc = np.array([-.192, -.103, .884])
    blob('pouch', pc, (.027, .054, .062), .22, bone='hips', cls='pouch', fn=lambda q: q * np.stack([1 + .12 * -q[..., 2], 1 + .10 * -q[..., 2], 1 + 0 * q[..., 2]], 2))
    blob('flap', pc + np.array([.004, .0, .026]), (.0305, .0575, .042), .22, bone='hips', cls='pouch', p=3.0)
    ribbon('pouchloop', np.array([body_pt(-1.75, z, o) for z, o in [(.995, .02), (.97, .022), (.945, .024), (.92, .02)]]), body_n(np.full(4, -1.75), np.array([.995, .97, .945, .92])), .022, .005, bone='hips', cls='strap')
    ribbon('pouchloop2', np.array([body_pt(-2.35, z, o) for z, o in [(.995, .02), (.97, .022), (.945, .024), (.92, .02)]]), body_n(np.full(4, -2.35), np.array([.995, .97, .945, .92])), .018, .005, bone='hips', cls='strap')
    sk = lambda q: q * np.stack([np.where(q[..., 2] > 0, 1 - .72 * np.clip(q[..., 2], 0, 1) ** 1.3, 1)] * 2 + [np.ones(q.shape[:2])], 2)
    by = float(body_pt(np.array(th_of(.097, .845, True)), np.array(.845))[1])
    blob('sack', (.097, by - .026, .845), (.026, .023, .046), 0, p=2.1, nu=16, fn=sk, bone='hips', cls='pouch')
    pts = [(.097, by - .024, .885, .004, .004), (.092, by - .010, .93, .0035, .0035), (.085, by + .008, .975, .0035, .0035), (.080, by + .010, 1.0, .0035, .0035)]
    sweep('sackcord', pts, 8, 6, bone='hips', cls='cord')

    # sword on her left hip
    top_, d = np.array([.146, .162, 1.024]), np.array([.158, -.150, -.488])
    at = lambda t: top_ + d * t
    q = lambda t, a, b: (*at(t), a, b)
    up = (0, 1, .3)
    sweep('grip', [q(.02, .0085, .0095), q(.10, .0105, .012), q(.195, .0095, .011)], 14, 12, up=up, bone='sword', cls='grip',
          disp=lambda G, P: P[:, None] + (G - P[:, None]) * (1 + .10 * np.sin(np.arange(len(P)) * pi)[:, None, None]))
    sweep('pommel', [q(-.028, .002, .002), q(-.026, .012, .012), q(-.006, .0175, .0175), q(.016, .013, .013), q(.024, .009, .009)], 9, 16, up=up, bone='sword', cls='brass')
    T_ = d / np.linalg.norm(d)
    S_ = np.cross(T_, (0, 1, .3))
    S_ /= np.linalg.norm(S_)
    g = at(.215)
    fw = np.cross(S_, T_)
    gd = [sweep('g', [(*(g - S_ * .040 - T_ * -.012), .0045, .0065), (*(g - S_ * .026), .0055, .0075), (*g, .0085, .011), (*(g + S_ * .026), .0055, .0075), (*(g + S_ * .040 + T_ * -.012), .0045, .0065)], 13, 10, up=fw),
          sweep('g', [q(.195, .012, .013), q(.235, .0175, .013), q(.262, .0165, .0125)], 5, 14, up=up)]
    join('guard', gd, bone='sword', cls='brass')
    sweep('scabbard', [q(.235, .0185, .0115), q(.30, .0185, .0115), q(.60, .0165, .0105), q(.93, .0135, .009)], 12, 14, up=up, p=2.6, bone='sword', cls='scabbard')
    sweep('scabband', [q(.325, .0205, .0135), q(.40, .0200, .0130)], 4, 14, up=up, p=2.6, bone='sword', cls='strap')
    sweep('chape', [q(.905, .0150, .0105), q(.96, .0145, .010), q(.99, .0095, .008), q(1.005, .003, .003)], 8, 14, up=up, p=2.6, bone='sword', cls='brass')
    ribbon('frog', np.array([body_pt(1.05, .99, .02), body_pt(1.12, .95, .022), at(.30) - fw * .012, at(.36) - fw * .013]), np.array([body_n(np.array(1.05), np.array(.99)), body_n(np.array(1.12), np.array(.95)), [.7, .5, .3], [.7, .5, .3]]), .016, .004, bone='hips', cls='strap')

    # tunic buttons in two columns
    parts = []
    for z in (1.217, 1.186, 1.150, 1.113):
        for sx in (-1, 1):
            x = sx * np.interp(z, [1.11, 1.22], [.089, .092])
            t = th_of(x, z)
            c, n = body_pt(t, z, .003), body_n(np.array(t), np.array(z))
            s = np.cross((0, 0, 1.), n)
            s /= np.linalg.norm(s)
            V = [c + n * .0045] + [c + s * a + np.array([0, 0, 1.]) * b for a, b in [(-.0085, 0), (0, -.0065), (.0085, 0), (0, .0065)]]
            parts.append(Part('b', V, [(0, 1, 2, 2), (0, 2, 3, 3), (0, 3, 4, 4), (0, 4, 1, 1)], [(0, 0), (-.0085, 0), (0, -.0065), (.0085, 0), (0, .0065)]))
    join('buttons', parts, bone='torso', cls='brass')
    # sleeve tabs are painted by the views

    # leather shoulder guard on her right
    def plate(name, r, p0, p1, half, lip, th):
        C = np.array([-.118, -.050, 1.212])
        G = []
        for phi in np.linspace(p0, p1, 9):
            row = []
            for psi in np.linspace(-half, half, 21):
                e = phi + .10 * (psi / half) ** 2
                k = 1 + lip * np.exp(-((phi - p0) / .12) ** 2)
                row.append(C + np.array([-r[0] * np.cos(e) * np.cos(psi) * k, r[1] * np.sin(psi) * k, r[2] * np.sin(e) * (.35 + .65 * np.cos(psi))]))
            G.append(row)
        G = np.array(G)
        n = np.cross(G[4, 11] - G[4, 10], G[5, 10] - G[4, 10])
        return sheet(name, G if n[0] < 0 else G[:, ::-1], th, bone='pauldron', cls='pauldron')
    plate('pauldron1', (.107, .100, .088), .30, 1.35, 1.22, .10, .006)
    plate('pauldron2', (.098, .098, .110), .72, 1.75, 1.18, .07, .006)


def build():
    torso(); legs(); arms(); scarf(); gear()
    for p in list(PARTS):
        if p.name.endswith('.L') and p.kw['bone'] in ('leg', 'arm'):
            p.mirrored(p.name[:-2] + '.R')

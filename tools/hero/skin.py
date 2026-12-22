"""Game version of the sculpted head: reduced mesh, unwrapped, with normals, occlusion and painted skin
read back from the fine sculpt at every texel. Colours are chosen, not copied from the art, so no painted
shadow ends up in them."""
import bpy
import cv2
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter, distance_transform_edt
import sculpt_head as sh
from bake import fill_uv

T = 2048
PX = 10000  # paint canvas, front view, pixels per metre
X0, Z0, CW, CH = -.1, 1.62, 2000, 2900
EAR_U = dict(root=np.array([.0780, .0010, 1.4560]), tip=np.array([.1290, -.0540, 1.4965]))


class Sculpt:
    def __init__(s, h):
        f = sh.sculpt(h)
        s.f, s.h, s.D = f, h, gaussian_filter(f.D, .6)

    def d(s, P):
        Q = P.copy()
        Q[:, 0] = np.abs(Q[:, 0])
        return map_coordinates(s.D, ((Q - s.f.lo) / s.h).T, order=1, mode='nearest')

    def n(s, P, e):
        g = np.stack([s.d(P + np.eye(3)[i] * e) - s.d(P - np.eye(3)[i] * e) for i in range(3)], 1)
        return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)


def reduce(V, F, tris):
    """Collapse to the game mesh, keeping more triangles where the face has features."""
    # weld the two halves; drop the hidden cavity behind the eyeballs
    r = np.linalg.norm(np.abs(V) * [1, 1, 1] - sh.EYE, axis=1)
    gone = (r < sh.R + .0009) & (V[:, 1] < .0885)
    F = F[~gone[F].any(1)]
    k = np.round(V * [1, 1, 1] / 2e-5).astype(np.int64)
    k[np.abs(V[:, 0]) < 2e-5, 0] = 0
    _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    V, F = V[first], inv.reshape(-1)[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    me = bpy.data.meshes.new('h')
    me.from_pydata(V.tolist(), [], F.tolist())
    ob = bpy.data.objects.new('h', me)
    bpy.context.scene.collection.objects.link(ob)
    g = ob.vertex_groups.new(name='w')
    eye = np.exp(-(np.hypot(np.abs(V[:, 0]) - .042, (V[:, 2] - 1.467) * 1.3) / .030) ** 4)
    mouth = np.exp(-(np.hypot(V[:, 0] * .8, V[:, 2] - 1.394) / .022) ** 4) + np.exp(-(np.hypot(V[:, 0], V[:, 2] - 1.424) / .020) ** 4)
    ear = (np.abs(V[:, 0]) > .083) * .55
    w = np.clip(np.maximum(np.maximum(eye, mouth) * (V[:, 1] > .06), ear), 0, 1)
    w = np.where((V[:, 1] < .0) & (np.abs(V[:, 0]) < .08), 0, np.maximum(w, .12))
    for q in range(1, 11):
        i = np.flatnonzero(np.round(w * 10) == q)
        g.add(i.tolist(), q / 10, 'REPLACE')
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio, d.vertex_group, d.invert_vertex_group, d.vertex_group_factor = tris / len(F), 'w', True, 1.0
    d.use_collapse_triangulate = True
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    return np.array([v.co[:] for v in e.vertices]), np.array([p.vertices[:] for p in e.polygons])


def split(V, F, key):
    """Give every chart its own vertices."""
    VV, FF, K, o = [], [], [], 0
    for k in np.unique(key):
        u, inv = np.unique(F[key == k], return_inverse=True)
        VV.append(u); FF.append(inv.reshape(-1, 3) + o); K.append(np.full(len(u), k)); o += len(u)
    return np.concatenate(VV), np.concatenate(FF), np.concatenate(K)


def ear_axes():
    ex = EAR_U['tip'] - EAR_U['root']; ex /= np.linalg.norm(ex)
    n = np.array([.74, .50, -.12]); n -= ex * (n @ ex); n /= np.linalg.norm(n)
    ey = np.cross(n, ex)
    return ex, ey if ey[2] > 0 else -ey, n


def unwrap(V, F):
    ex, ey, en = ear_axes()
    c = V[F].mean(1)
    m = c * np.where(c[:, :1] > 0, [1, 1, 1], [-1, 1, 1])
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    fm = fn * np.where(c[:, :1] > 0, [1, 1, 1], [-1, 1, 1])
    ear = (m[:, 0] > .0815 + .10 * np.maximum(0, m[:, 1] + .002)) & (m[:, 2] > 1.425) & (m[:, 2] < 1.507) & (m[:, 1] < .012)
    key = np.where(ear, 1 + (fm @ en < 0) + 2 * (c[:, 0] < 0), 0)
    under = ~ear & (fn[:, 2] / (np.linalg.norm(fn, axis=1) + 1e-12) < -.60) & (c[:, 2] < 1.425) & (c[:, 1] > .0) & (c[:, 2] > 1.34)
    under &= ~((c[:, 2] > 1.375) & (c[:, 2] < 1.408) & (fn[:, 2] / (np.linalg.norm(fn, axis=1) + 1e-12) > -.88))
    under &= (c[:, 2] < 1.408) | (np.abs(c[:, 0]) < .024) & (c[:, 1] > .09)                  # the nose only, so its chart stays small
    key = np.where(under, 5 + (c[:, 2] > 1.375) + (c[:, 2] > 1.408), key)
    # inside of the nostrils: walls that look back at the head would land on top of the wings
    away = (fn[:, 0] * c[:, 0] + fn[:, 1] * (c[:, 1] - .010)) / (np.linalg.norm(fn, axis=1) * np.hypot(c[:, 0], c[:, 1] - .010) + 1e-12)
    key = np.where((key == 0) & (away < .10) & (np.abs(c[:, 0]) < .022) & (c[:, 1] > .095) & (c[:, 2] > 1.408) & (c[:, 2] < 1.430), 9, key)
    az = np.arctan2(V[F][..., 0], V[F][..., 1] - .010)
    key = np.where((key == 0) & (np.ptp(az, axis=1) > 2.5), 8, key)                         # strip across the back of the head
    u, F, K = split(V, F, key)
    V = V[u]
    uv = np.zeros((len(V), 2))
    b = K == 0
    # face: rolls round the head, more space for the front
    a = np.arctan2(V[b, 0], V[b, 1] - .010)
    t = np.linspace(-np.pi, np.pi, 721)
    dens = np.where(np.abs(t) < 1.05, 1, np.clip(1 - (np.abs(t) - 1.05) * 1.6, .22, 1))
    cu = np.cumsum(dens); cu = (cu - cu[0]) / (cu[-1] - cu[0])
    zt = np.array([1.285, 1.345, 1.362, 1.51, 1.56, 1.612]); zv = np.array([0, .06, .13, .86, .95, 1.])
    uv[b] = np.stack([8 + np.interp(a, t, cu) * (T - 16), 8 + (1 - np.interp(V[b, 2], zt, zv)) * 1500], 1)
    for i in range(1, 5):
        q = K == i
        P = V[q] * ([1, 1, 1] if i < 3 else [-1, 1, 1]) - EAR_U['root']
        uv[q] = np.stack([16 + (i - 1) * 400 + (P @ ex + .022) * 3550, 1518 + (.030 - P @ ey) * 3550], 1)
    for i, (x0, y0) in {5: (8, 1762), 6: (380, 1762), 7: (660, 1762)}.items():  # seen from below: chin, lower lip, nose
        q = K == i
        if q.any():
            P = V[q][:, :2]
            uv[q] = np.stack([x0 + (P[:, 0] - P[:, 0].min()) * [2000, 3500, 5000][i - 5], y0 + (P[:, 1].max() - P[:, 1]) * [2000, 3500, 5000][i - 5]], 1)
    q = K == 9
    uv[q] = np.stack([850 + (V[q][:, 0] + .018) * 3500, 1762 + (1.432 - V[q][:, 2]) * 3500], 1)
    q = K == 8
    uv[q] = np.stack([1000 + (V[q][:, 0] + .1) * 1500, 1762 + (1.62 - V[q][:, 2]) * 550], 1)
    return V, F, uv, K


def canvas():
    return np.zeros((CH, CW), np.float32)


def cx(x):
    return (np.asarray(x) - X0) * PX


def cz(z):
    return (Z0 - np.asarray(z)) * PX


def stroke(im, P, w0, w1, v):
    """Tapering brush stroke, P in metres (x, z)."""
    P = np.stack([cx(P[:, 0]), cz(P[:, 1])], 1)
    w = np.linspace(w0, w1, len(P)) * PX
    for i in range(len(P) - 1):
        cv2.line(im, tuple(int(q) for q in P[i] * 16), tuple(int(q) for q in P[i + 1] * 16), float(v), max(1, int(round(w[i]))), cv2.LINE_AA, 4)


def paint():
    """Masks drawn from the front: brows, freckles, lips, lid line."""
    R = np.random.RandomState(4)
    brow, freck, lip, line = canvas(), canvas(), canvas(), canvas()
    top = lambda x: np.interp(x, [.0140, .020, .034, .052, .062, .0715], [1.4915, 1.4938, 1.4958, 1.4975, 1.4950, 1.4865])
    bot = lambda x: np.interp(x, [.0140, .020, .034, .052, .062, .0715], [1.4842, 1.4840, 1.4866, 1.4903, 1.4903, 1.4862])
    for s in (1, -1):
        for i in range(620):
            x = .0142 + (R.uniform() ** .95) * .0555
            f = R.uniform()
            z = bot(x) + (top(x) - bot(x)) * f
            k = np.clip((x - .014) / .014, 0, 1)
            a = np.interp(x, [.014, .022, .040, .060, .072], [1.30, .85, .42, -.15, -.45]) - (f - .5) * .8 * k + R.normal() * .10
            L = R.uniform(.0040, .0072) * np.interp(x, [.014, .03, .072], [.8, 1, .75])
            t = np.linspace(0, 1, 5)[:, None]
            P = np.array([x, z]) + t * L * np.array([np.cos(a), np.sin(a)]) + t ** 2 * L * .22 * np.array([.3, -1 if f > .5 else .4])
            P[:, 1] = np.minimum(P[:, 1], top(np.clip(P[:, 0], .014, .0715)) + .0006)
            lay = canvas() if False else brow
            stroke(lay, P * [s, 1], .00042, .00012, R.uniform(.55, 1))
    # freckles: dense over nose and upper cheeks, rare elsewhere
    n = 0
    while n < 330:
        x, z = R.uniform(-.074, .074), R.uniform(1.402, 1.535)
        ax = abs(x)
        p = np.exp(-((z - (1.4445 - .10 * max(ax - .03, 0))) / .0125) ** 2) * np.interp(ax, [0, .008, .02, .055, .072], [.75, .6, .75, 1, .25])
        p = max(p, .05 * (z > 1.503), .03)
        if R.uniform() > p or (abs(z - 1.4672) < .0145 and .018 < ax < .068):
            continue
        r = R.gamma(4, .00009) + .00020
        cv2.ellipse(freck, (int(cx(x) * 16), int(cz(z) * 16)), (int(r * PX * 16), int(r * PX * 16 * R.uniform(.7, 1))), R.uniform(0, 180), 0, 360, float(R.uniform(.35, 1)), -1, cv2.LINE_AA, 4)
        n += 1
    # lips
    x = np.linspace(-.0250, .0250, 60); q = np.abs(x)
    par = 1.3956 - .0008 * np.exp(-(q / .004) ** 2) + 1.5 * np.maximum(q - .015, 0) ** 1.6
    up = par + (.0062 + .0008 * np.exp(-((q - .0058) / .004) ** 2) - .0010 * np.exp(-(q / .0028) ** 2)) * np.clip(1 - (q / .0250) ** 2.2, 0, 1) ** .8
    dn = par - .0117 * np.clip(1 - (q / .0248) ** 2.3, 0, 1) ** .72
    pts = np.concatenate([np.stack([cx(x), cz(up)], 1), np.stack([cx(x[::-1]), cz(dn[::-1])], 1)])
    cv2.fillPoly(lip, [(pts * 16).astype(np.int32)], 1.0, cv2.LINE_AA, 4)
    part = canvas()
    stroke(part, np.stack([x, par], 1), .0007, .0007, 1)
    # dark line along the upper lashes, faint one below
    for s in (1, -1):
        x = np.linspace(.0225, .0665, 40)
        w = np.interp(x, [.0225, .035, .056, .0665], [.0008, .0020, .0028, .0016])
        for i in range(39):
            P = np.stack([x[i:i + 2] * s, sh.UP(np.minimum(x[i:i + 2], .065)) + .0004 + np.maximum(x[i:i + 2] - .065, 0) * .3], 1)
            stroke(line, P, w[i], w[i], 1)
        x = np.linspace(.034, .064, 30)
        for i in range(29):
            stroke(line, np.stack([x[i:i + 2] * s, sh.LO(x[i:i + 2]) - .0002], 1), .0006, .0006, .55)
    B = lambda a, r: cv2.GaussianBlur(a, (0, 0), r)
    # one solid soft body under the brow hairs
    body = canvas()
    for s in (1, -1):
        x = np.linspace(.0150, .0690, 40)
        P = np.concatenate([np.stack([cx(s * x), cz(top(x) - .0007)], 1), np.stack([cx(s * x[::-1]), cz(bot(x[::-1]) + .0007)], 1)])
        cv2.fillPoly(body, [(P * 16).astype(np.int32)], 1.0, cv2.LINE_AA, 4)
    return dict(brow=np.clip(B(brow, 1.2) + .42 * B(body, 14), 0, 1) * np.clip((np.abs(np.arange(CW) / PX + X0) - .0130) / .016, .0, 1)[None] ** .6, freck=B(freck, 2.0), lip=B(lip, 11), part=B(part, 4), line=B(line, 2.2))


def srgb(c):
    return np.array(c, float) / 255


def colour(P, N, ao, M):
    """Skin colour at surface points."""
    x, y, z = P.T
    ax = np.abs(x)
    G = lambda a, b, s, t: np.exp(-((ax - a) / s) ** 2 - ((z - b) / t) ** 2)
    front = np.clip((y - .035) / .03, 0, 1)
    c = np.tile(srgb([232, 176, 152]), (len(P), 1))
    mix = lambda c, k, w: c + (srgb(k) - c) * np.clip(w, 0, 1)[:, None]
    c = mix(c, [236, 188, 164], .8 * np.clip((z - 1.497) / .02, 0, 1) * front)           # forehead, a little lighter
    c = mix(c, [226, 140, 116], (.78 * G(.045, 1.4370, .024, .0165) + .72 * G(0, 1.4310, .012, .0095) + .28 * G(.018, 1.440, .014, .011)) * front)
    c = mix(c, [226, 150, 126], .35 * G(0, 1.3700, .016, .010) * front)
    c = mix(c, [196, 128, 108], .42 * np.maximum(G(.044, 1.4815, .024, .0060), .8 * G(.043, 1.4535, .020, .0040)) * front)   # thin skin round the eyes
    c = mix(c, [218, 168, 140], .7 * np.clip((1.40 - z) / .03, 0, 1) * np.clip((ax - .03) / .03, 0, 1))
    ear = np.clip((ax - .083) / .012, 0, 1) * (y < .02)
    c = mix(c, [226, 142, 120], .85 * ear)
    c = mix(c, [214, 112, 92], .65 * np.clip((ax - .100) / .02, 0, 1))
    ij = np.stack([cz(z), cx(x)])
    see = np.clip((N[:, 1] - .05) / .2, 0, 1) * (y > .045)
    m = {k: map_coordinates(v, ij, order=1, mode='constant') * see for k, v in M.items()}
    lp = m['lip'][:, None]
    lipc = srgb([212, 112, 104]) + (srgb([222, 134, 126]) - srgb([212, 112, 104])) * np.clip((1.3945 - z) / .004, 0, 1)[:, None]
    c = c * (1 - .88 * lp) + lipc * .88 * lp
    c = c * (1 - .30 * m['part'][:, None] * [.75, 1, 1])
    c = c * (1 - .40 * (m['freck'] * (1 - m['lip']))[:, None] * [.42, .80, .95])
    c = c * (1 - .93 * m['brow'][:, None]) + srgb([80, 42, 29]) * .93 * m['brow'][:, None]
    c = c * (1 - .92 * m['line'][:, None]) + srgb([44, 22, 18]) * .92 * m['line'][:, None]
    nos = np.exp(-(((ax - .0070) / .0032) ** 2 + ((z - 1.4195) / .0034) ** 2 + ((y - .1130) / .007) ** 2) ** 2) * np.clip((.75 - ao) / .3, 0, 1)
    c = c * (1 - nos[:, None] * [.62, .72, .74])
    # the game's sun stands high: lift the parts that face down, so she does not look gaunt
    c = c * (1 + .30 * np.clip(-N[:, 2] + .15, 0, 1) * front * (1 - .6 * m['lip']))[:, None]
    # scalp and hair roots shade into the skin at the hairline
    from hairdo import hairline, C as HC
    q = P - HC
    az, el = np.degrees(np.arctan2(q[:, 0], q[:, 1])), np.degrees(np.arctan2(q[:, 2], np.hypot(q[:, 0], q[:, 1])))
    edge = np.where(np.abs(az) > 58, np.interp(np.abs(az), [58, 70, 82, 100, 112, 126], [6, 9, 9, 6, -10, -45]), hairline(az))
    w = np.clip((el - edge + 3.5 + 1.2 * np.sin(az * 1.7) * np.sin(az * .61)) / 5, 0, 1) * (ax < .083)
    c = mix(c, [112, 58, 42], .92 * w * w * (3 - 2 * w))
    # closeness darkens skin towards red, not grey
    k = np.clip(1 - ao, 0, 1)[:, None]
    c = c * (1 - k * [.32, .54, .60])
    rough = .50 - .10 * m['lip'] - .07 * np.exp(-(ax / .012) ** 2 - ((z - 1.440) / .03) ** 2) * front + .2 * m['brow']
    return np.clip(c, 0, 1), rough


def eye_texture(n=420):
    """Eye painted flat from the front: sclera, iris with fibres, pupil, catchlight. Half width .0190 m."""
    q = (np.arange(n) + .5) / n * 2 - 1
    X, Y = np.meshgrid(q * 19, -q * 19)  # millimetres, up positive
    r, a = np.hypot(X, Y), np.arctan2(Y, X)
    R = np.random.RandomState(3)
    c = np.tile(srgb([186, 167, 157]), (n, n, 1))
    c = c + (srgb([206, 150, 136]) - c) * np.clip((np.abs(X) - 12) / 9, 0, .6)[..., None]
    k = np.arange(1, 70)
    f = sum(R.normal() * np.sin(j * a + R.uniform(0, 6.3)) / j ** .45 for j in k)
    f = f / f.std()
    ri = 10.2
    t = np.clip(r / ri, 0, 1)
    iris = srgb([98, 90, 76])[None, None] * np.ones((n, n, 1))
    iris = iris + (srgb([128, 104, 78]) - iris) * np.clip(1 - np.abs(t - .52) / .22, 0, 1)[..., None] * .75
    iris = iris * (1 + .17 * f * np.clip((t - .35) * 4, 0, 1) * np.clip((1 - t) * 5, 0, 1))[..., None]
    iris = iris * (1 + .45 * np.clip(-Y / ri, 0, 1) - .38 * np.clip(Y / ri, 0, 1))[..., None]   # light gathers low in the iris
    iris = iris * (1 - .80 * np.clip((t - .80) / .20, 0, 1) ** 1.4)[..., None]
    S = lambda e0, e1: np.clip((r - e0) / (e1 - e0), 0, 1)[..., None]
    c = iris * (1 - S(ri - .5, ri + .5)) + c * S(ri - .5, ri + .5)
    c = c * S(4.0, 4.7) + srgb([16, 12, 12]) * (1 - S(4.0, 4.7))
    c = c * (1 - .80 * np.clip((Y - 2.0) / 7, 0, 1) ** .9)[..., None]                       # shade of the upper lid and lashes
    gl = np.exp(-(np.hypot(X + 2.6, Y - 3.8) / 1.45) ** 6)[..., None] + .22 * np.exp(-(np.hypot(X - 3.2, Y + 4.6) / 2.0) ** 4)[..., None]
    return np.clip(c + gl * (1 - c) * .95, 0, 1)


def build(h=.0007, tris=15000):
    s = Sculpt(h)
    V, F = sh.mesh(s.f)
    lv, lf = reduce(V[V[:, 0] >= 0] if False else V, F, tris)
    lv, lf, uv, K = unwrap(lv, lf)
    N = s.n(lv, .0009)
    fn = np.cross(lv[lf[:, 1]] - lv[lf[:, 0]], lv[lf[:, 2]] - lv[lf[:, 0]])
    bad = (fn * N[lf].sum(1)).sum(1) < 0
    if bad.mean() > .5:
        lf, bad = lf[:, ::-1], ~bad
    pos, nor, own = np.zeros((T, T, 3)), np.zeros((T, T, 3)), np.full((T, T), -1)
    fill_uv(uv, lf, lv, N, np.arange(len(lf)), pos, nor, own)
    used = own >= 0
    P, NL, tri = pos[used], nor[used], own[used]
    NL /= np.linalg.norm(NL, axis=1, keepdims=True)
    for _ in range(4):  # slide onto the fine surface
        P = P - NL * np.clip(s.d(P), -.001, .001)[:, None] * .9
    NH = s.n(P, h * .9)
    ao = np.zeros(len(P))
    for t, w in ((.0015, .30), (.004, .30), (.009, .25), (.020, .15)):
        ao += w * np.clip(s.d(P + NH * t) / t, 0, 1)
    ao = np.clip(ao * 1.06, 0, 1)
    ao = np.maximum(ao, .25)
    col, rough = colour(P, NH, ao, paint())
    # pores and tiny unevenness, only in the relief
    R = np.random.RandomState(1)
    nz = cv2.GaussianBlur(R.normal(size=(T, T)).astype(np.float32), (0, 0), 1.6)
    gy, gx = np.gradient(nz / nz.std())
    # tangent frame from the uv gradients, as three.js derives it
    e1, e2 = lv[lf[:, 1]] - lv[lf[:, 0]], lv[lf[:, 2]] - lv[lf[:, 0]]
    d1, d2 = uv[lf[:, 1]] - uv[lf[:, 0]], uv[lf[:, 2]] - uv[lf[:, 0]]
    n0 = np.cross(e1, e2)
    a2 = (n0 ** 2).sum(1, keepdims=True) + 1e-20
    b1, b2 = np.cross(e2, n0) / a2, np.cross(n0, e1) / a2          # gradients of the barycentrics
    gu, gv = b1 * d1[:, :1] + b2 * d2[:, :1], b1 * d1[:, 1:] + b2 * d2[:, 1:]
    m = np.maximum(np.linalg.norm(gu, axis=1), np.linalg.norm(gv, axis=1))[:, None] + 1e-12
    Tg, Bg = (gu / m)[tri], (-gv / m)[tri]                         # v points up in the normal map
    A = np.stack([Tg, Bg, NL], 2)
    det = np.linalg.det(A)
    ok = np.abs(det) > .05
    nt = np.tile([0., 0, 1], (len(P), 1))
    nt[ok] = np.linalg.solve(A[ok], NH[ok][..., None])[..., 0]
    nt[:, 0] -= gx[used] * .035
    nt[:, 1] += gy[used] * .035
    nt[:, :2] = np.clip(nt[:, :2], -1.2, 1.2)
    nt[:, 2] = np.maximum(nt[:, 2], .2)
    nt /= np.linalg.norm(nt, axis=1, keepdims=True)
    img, nm, rg = np.zeros((T, T, 3), np.float32), np.zeros((T, T, 3), np.float32), np.full((T, T), .6, np.float32)
    img[used], nm[used], rg[used] = col, nt, rough
    idx = distance_transform_edt(~used, return_distances=False, return_indices=True)
    img, nm, rg = img[tuple(idx)], nm[tuple(idx)], rg[tuple(idx)]
    # eyes share the texture
    ey = eye_texture()
    E0 = (1622, 1516)
    img[E0[1]:E0[1] + 420, E0[0]:E0[0] + 420] = ey
    nm[E0[1] - 6:, E0[0] - 6:E0[0] + 440] = [0, 0, 1]
    rg[E0[1] - 6:, E0[0] - 6:E0[0] + 440] = .10
    img[E0[1] + 422:, E0[0]:] = srgb([15, 8, 7])                  # plain dark strip for the lashes
    rg[E0[1] + 422:, E0[0]:] = .7
    parts = [dict(V=lv, F=lf, uv=uv / T, N=N)]
    parts += [eyeball(k, E0) for k in (1, -1)] + [lashes(k, E0) for k in (1, -1)]
    u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    orm = np.stack([np.ones_like(rg), rg, np.zeros_like(rg)], 2)
    print('head', len(lf), 'triangles')
    return parts, dict(base=u8(img), normal=u8(nm * .5 + .5), orm=u8(orm))


def eyeball(k, E0):
    a = np.linspace(0, 1.05, 11); b = np.linspace(0, 2 * np.pi, 33)
    A, B = np.meshgrid(a, b, indexing='ij')
    r = sh.R + .0011 * np.exp(-(A / .36) ** 4)                       # cornea stands out a little
    d = np.stack([np.sin(A) * np.cos(B), np.cos(A), np.sin(A) * np.sin(B)], 2)
    P = d * r[..., None]
    V = (P + sh.EYE * [k, 1, 1]).reshape(-1, 3)
    i = np.arange(10)[:, None] * 33 + np.arange(32)[None]
    q = np.stack([i, i + 1, i + 34, i + 33], 2).reshape(-1, 4)
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    c = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]) @ [0, 1, 0]
    F = F if c.sum() > 0 else F[:, ::-1]
    # the eyes look slightly inwards, as in the art
    u = (P[..., 0].ravel() + k * .0008) / .0190 * .5 + .5
    v = .5 - (P[..., 2].ravel() - .0003) / .0190 * .5
    uv = np.stack([E0[0] + np.clip(u, 0, 1) * 420, E0[1] + np.clip(v, 0, 1) * 420], 1) / T
    return dict(V=V, F=F, uv=uv, N=d.reshape(-1, 3))


def lashes(k, E0):
    """Single curved hairs along both lid edges."""
    R = np.random.RandomState(6)
    V, F, N, o = [], [], [], 0
    for up, cnt in ((1, 150),):
        for x in np.linspace(.0265 if up else .036, .0655 if up else .063, cnt):
            x = x + R.uniform(-.0004, .0004)
            z = float((sh.UP if up else sh.LO)(min(x, .065)))
            q = np.array([x, 0, z]) - [sh.EYE[0], 0, sh.EYE[2]]
            y = sh.EYE[1] + np.sqrt(max((sh.R + .0012) ** 2 - q[0] ** 2 - q[2] ** 2, 1e-8))
            f = (x - .042) / .024
            L = (np.interp(x, [.026, .036, .056, .066], [.0026, .0042, .0066, .0060]) if up else .0026) * R.uniform(.8, 1.1)
            d0 = np.array([.55 * f, .85, -.10 if up else -.35]); d1 = np.array([1.0 * f, .45, .95 if up else -.9])
            t = np.linspace(0, 1, 5)[:, None]
            C = np.array([x, y, z]) + L * (d0 * (t - .5 * t ** 2) + d1 * .62 * t ** 2)
            s = np.cross(d0 + d1, [0, 1, 0]); s = s / np.linalg.norm(s)
            w = np.array([.0009, .0007, .00045, .00022, .00003])[:, None] * (1 if up else .6)
            V += [C - s * w, C + s * w]
            for i in range(4):
                a, b, c, e = o + i, o + i + 1, o + 6 + i, o + 5 + i
                F += [(a, b, c), (a, c, e), (a, c, b), (a, e, c)]
            N.append(np.tile([0, .8, .6], (10, 1)))
            o += 10
    # the lash line itself: a thin dark band on the edge of the upper lid
    x = np.linspace(.0235, .0672, 26)
    z = sh.UP(np.minimum(x, .065)) - np.maximum(x - .065, 0) * .2
    q = np.stack([x - sh.EYE[0], z - sh.EYE[2]], 1)
    on = lambda e, dz: np.stack([x, sh.EYE[1] + np.sqrt(np.maximum((sh.R + e) ** 2 - q[:, 0] ** 2 - (q[:, 1] + dz) ** 2, 1e-8)), z + dz], 1)
    w = np.interp(x, [.0235, .034, .056, .0672], [.0008, .0020, .0030, .0010])
    A_, B_, C_ = on(.0008, -.0002), on(.0036, 0) + np.stack([w * 0, w * 0, w * .15], 1), on(.0032, 0) + np.stack([w * 0, w * 0, w], 1)
    V += [A_, B_, C_]
    for r in range(2):
        for i in range(25):
            a, b, c, e = o + 26 * r + i, o + 26 * r + i + 1, o + 26 * r + 27 + i, o + 26 * r + 26 + i
            F += [(a, b, c), (a, c, e), (a, c, b), (a, e, c)]
    N.append(np.tile([0, .8, .6], (78, 1)))
    V = np.concatenate(V) * [k, 1, 1]
    return dict(V=V, F=np.array(F), uv=np.tile([(E0[0] + 200) / T, (T - 12) / T], (len(V), 1)), N=np.concatenate(N))

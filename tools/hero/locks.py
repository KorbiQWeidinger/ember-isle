"""Hair as layered cards: every lock is a curved ribbon cut out by a painted bundle of strands.

`lock` is the only building block; hair.py lays the locks out."""
import cv2
import numpy as np
from geo import frames, spline

TW, TH, TILES = 2048, 1024, 8   # tiles 0-3 full locks, 4-5 loose locks, 6 thin wisps, 7 solid (cap, braids)
OUT = {}
LEAN = False     # game version: fewer rows and columns per lock


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def texture():
    """Strand tiles, root at the top. Returns colour (grey, tinted per vertex), alpha."""
    R = np.random.RandomState(8)
    w = TW // TILES
    S = 2
    col, alp = np.zeros((TH * S, TW * S), np.float32), np.zeros((TH * S, TW * S), np.float32)
    for t in range(TILES):
        n, wid = [(290, 8), (290, 8), (270, 8), (260, 9), (120, 8), (90, 8), (18, 11), (380, 8)][t]
        c, a = np.zeros((TH * S, w * S), np.float32), np.zeros((TH * S, w * S), np.float32)
        order = np.linspace(0, 1, n)
        # strands gather in a few sub-locks, which gives the broad light and dark streaks
        g = R.uniform(.12, .88, 6); gb = R.uniform(-.22, .22, 6)
        for i in range(n):
            j = R.randint(6)
            edge = .5 + (R.uniform(-1, 1) * (.98 if t == 7 else .90)) * .5
            v = np.linspace(0, 1, 40)
            end = 1 if t == 7 else np.clip(1.02 - .42 * abs(edge - .5) * 2 * R.uniform(.5, 1) - R.uniform(0, .16), .4, 1)
            pull = np.interp(v, [0, .5, 1], [0, .10, .45]) if t < 7 else v * 0
            x = edge * (1 - pull) + (g[j] * .5 + .25) * pull + .022 * np.sin(v * R.uniform(2, 6) + R.uniform(0, 6)) * (0 if t == 7 else 1)
            x = np.clip(x, .03, .97)
            b = np.clip(.64 + .10 * order[i] + gb[j] * .42 + R.normal() * .06, .2, 1)
            ww = wid * R.uniform(.6, 1.15)
            v0 = 0 if t == 7 else R.uniform(0, .07)      # roots start unevenly, so a lock grows out of the hair below it
            for q in range(39):
                if v[q] < v0:
                    continue
                if v[q] >= end:
                    break
                k = np.clip((end - v[q]) / .22, 0.45, 1)
                th = max(1, int(ww * k * S / 2))
                p0 = (int(x[q] * w * S), int(v[q] * TH * S)); p1 = (int(x[q + 1] * w * S), int(v[q + 1] * TH * S))
                cv2.line(c, p0, p1, float(b * .86), th, cv2.LINE_AA)
                cv2.line(c, p0, p1, float(b), max(1, int(th * .55)), cv2.LINE_AA)
                cv2.line(a, p0, p1, 1.0, th, cv2.LINE_AA)
        if t == 7:
            a[:] = 1
        col[:, t * w * S:(t + 1) * w * S], alp[:, t * w * S:(t + 1) * w * S] = c, a
    # fill the colour outside the strands so that edges do not turn dark
    for r in (3, 9, 27):
        m = cv2.GaussianBlur(alp, (0, 0), r); f = cv2.GaussianBlur(col * alp, (0, 0), r) / np.maximum(m, 1e-4)
        col = np.where(alp > .5, col, np.where(m > .02, f, col))
    col = cv2.resize(col, (TW, TH), interpolation=cv2.INTER_AREA)
    alp = cv2.resize(alp, (TW, TH), interpolation=cv2.INTER_AREA)
    h = cv2.GaussianBlur(col, (0, 0), 1.0)
    gx = np.gradient(h, axis=1)
    n = np.stack([-gx * 1.6, np.zeros_like(gx), np.ones_like(gx)], 2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return col, alp, n


def lock(pts, w, bone='head', tile=0, n=12, wave=0., cycles=1.2, phase=None, lift=.0, arch=.22, cols=4, cen=(0, -.002, 1.5), up=None,
         root=.6, tip=.45, light=(.55, 1.0), R=np.random, tone=0., soft=.6, k0=0.):
    """pts: centre line from root to tip. wave: size of the S-bends (m), growing towards the tip.
    light: brightness at root and tip. tone: -1 darker and redder .. 1 golden copper."""
    if LEAN:
        n, cols = max(5, int(round(n * .62))), max(2, cols - 1)
    k = np.linspace(0, 1, n)
    P = spline(np.asarray(pts, float), n)[:, :3]
    c = np.asarray(cen, float)
    U0 = unit(P - c) if up is None else np.broadcast_to(np.asarray(up, float), P.shape)
    T, S, U = frames(P, U0)
    ph = R.uniform(0, 6.28) if phase is None else phase
    g = np.clip((k - k0) / (1 - k0), 0, 1)
    amp = wave * np.clip(g * 1.6, 0, 1)
    P = P + S * (amp * (np.sin(ph + 6.283 * cycles * g) - np.sin(ph) * (1 - g)))[:, None] + U * (amp * .55 * np.cos(ph + 6.283 * cycles * g + .8) + lift)[:, None]
    T, S, U = frames(P, U0)
    prof = np.interp(k, [0, .22, .65, 1], [root, 1, .92, tip])
    t = np.linspace(-1, 1, cols + 1)
    G = P[:, None] + S[:, None] * (w / 2 * prof[:, None] * t)[..., None] + U[:, None] * (arch * w * prof[:, None] * (1 - t ** 2) - arch * w * .4)[..., None]
    nrm = unit(U[:, None] + S[:, None] * (t * soft)[None, :, None])
    m = 1.5 / 256
    u = (tile + m + (1 - 2 * m) * (t + 1) / 2) / TILES
    if R.uniform() < .5:
        u = u[::-1]
    uv = np.stack(np.broadcast_arrays(u[None], (.004 + .992 * k)[:, None]), 2)
    i = (np.arange(n - 1)[:, None] * (cols + 1) + np.arange(cols)[None]).ravel()
    C = cols + 1
    F = np.concatenate([np.stack([i, i + 1, i + C + 1], 1), np.stack([i, i + C + 1, i + C], 1)])
    V = G.reshape(-1, 3)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (fn * nrm.reshape(-1, 3)[F[:, 0]]).sum() < 0:
        F = F[:, ::-1]
    b = np.interp(k, [0, .30, 1], [light[0], (light[0] + light[1]) / 2 + .08, light[1]])
    q = tone + np.interp(k, [0, .5, 1], [-.80, -.10, .55])
    OUT.setdefault(bone, []).append(dict(V=V, F=F, N=nrm.reshape(-1, 3), uv=uv.reshape(-1, 2), T=np.repeat(T, C, 0), k=np.repeat(k, C), b=np.repeat(b, C), q=np.repeat(q, C)))


def solid(V, F, N, b, bone, q=-.6, uv=None, T=(0, 0, -1)):
    V = np.asarray(V, float)
    uv = np.tile([(7.5) / TILES, .5], (len(V), 1)) if uv is None else uv
    OUT.setdefault(bone, []).append(dict(V=V, F=np.asarray(F), N=N, uv=uv, T=np.broadcast_to(np.asarray(T, float), V.shape), k=np.zeros(len(V)), b=np.broadcast_to(b, len(V)).astype(float), q=np.full(len(V), float(q))))


def tint(b, q):
    """Vertex colour (linear) for the grey strands."""
    ramp = np.array([[84, 39, 31], [134, 70, 53], [176, 112, 83]]) / 255.
    x = np.clip((q + 1) / 2, 0, 1) * 2
    i = np.clip(x.astype(int), 0, 1)
    c = ramp[i] * (1 - (x - i))[:, None] + ramp[i + 1] * (x - i)[:, None]
    return np.clip(c ** 2.2 * (b[:, None] ** 1.4) * 2.3, 0, 1)


def collect():
    out = {}
    for bone, L in OUT.items():
        o = np.cumsum([0] + [len(p['V']) for p in L])
        r = {a: np.concatenate([p[a] for p in L]) for a in ('V', 'N', 'T', 'uv', 'k', 'b', 'q')}
        r['F'] = np.concatenate([p['F'] + i for p, i in zip(L, o)])
        out[bone] = r
    return out

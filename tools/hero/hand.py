"""Hand as one fused surface: bones wrapped in flesh (signed distances), then meshed and reduced.

Joint positions are read off the sheet: forward and height from the side view, sideways from the front.
"""
import bpy
import numpy as np
from skimage.measure import marching_cubes
from geo import Part

# finger: joints (x, forward, z) from knuckle to tip, with radii
KN = np.array([[.3995, .0600, .8010], [.4020, .0410, .8035], [.4005, .0220, .8045], [.3965, .0045, .8070]])
TIPF = [.0690, .0460, .0235, .0020]
LEN = [.92, 1.0, .94, .78]
RAD = [.0090, .0093, .0089, .0078]


def capsule(P, a, b, ra, rb):
    ab = b - a
    t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def field(P):
    A = lambda *v: np.array(v, float)
    W = A(.367, .006, .872)
    # back of the hand: four metacarpals side by side give the tendon ridges
    d = capsule(P, W + [-.004, -.004, .020], W, .0205, .0195)
    d = smin(d, capsule(P, W + [.001, .013, .010], W + [.001, -.010, .010], .0165, .0155), .010)
    base = np.array([[.3745, .0230, .858], [.3755, .0140, .859], [.3745, .0040, .860], [.3720, -.0050, .861]])
    palm = None
    for b, k, r in zip(base, KN, (.0118, .0122, .0118, .0108)):
        c = capsule(P, b + [-.0015, 0, 0], k + [-.0045, 0, .003], .0125, r)
        palm = c if palm is None else smin(palm, c, .010)
    d = smin(d, palm, .012)
    # fleshy pads on the palm side: thumb ball and little finger edge
    d = smin(d, capsule(P, A(.3670, .0300, .850), A(.3780, .0400, .823), .0130, .0120), .012)
    d = smin(d, capsule(P, A(.3690, -.0010, .848), A(.3830, .0030, .820), .0110, .0100), .012)
    for i in range(4):
        k, L, r, tf = KN[i], LEN[i], RAD[i], TIPF[i]
        df = tf - k[1]
        j = [k, k + [.0045, df * .42, -.0310 * L], k + [-.0005, df * .74, -.0545 * L], k + [-.0110, df, -.0730 * L]]
        f = capsule(P, j[0], j[1], r * 1.10, r * 1.0)
        f = np.minimum(f, capsule(P, j[1], j[2], r * 1.0, r * .92))
        f = np.minimum(f, capsule(P, j[2], j[3], r * .92, r * .80))
        d = smin(d, f, .0052)
    # thumb: opposes the fingers, in front of the palm
    t = [A(.3700, .0330, .8480), A(.3560, .0555, .8290), A(.3460, .0700, .8080), A(.3425, .0745, .7885)]
    h = capsule(P, t[0], t[1], .0128, .0112)
    h = np.minimum(h, capsule(P, t[1], t[2], .0112, .0100))
    h = np.minimum(h, capsule(P, t[2], t[3], .0100, .0082))
    return smin(d, h, .0085)


def build(tris=2600):
    lo, hi, s = np.array([.322, -.036, .712]), np.array([.426, .098, .905]), .00125
    n = np.ceil((hi - lo) / s).astype(int)
    G = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * s for i in range(3)], indexing='ij'), -1)
    D = field(G)
    V, F, _, _ = marching_cubes(D, 0, spacing=(s, s, s))
    V += lo
    me = bpy.data.meshes.new('hand')
    me.from_pydata(V.tolist(), [], F.tolist())
    ob = bpy.data.objects.new('hand', me)
    bpy.context.scene.collection.objects.link(ob)
    sm = ob.modifiers.new('s', 'SMOOTH')
    sm.iterations, sm.factor = 8, .5
    dc = ob.modifiers.new('d', 'DECIMATE')
    dc.ratio = tris / len(F)
    tr = ob.modifiers.new('t', 'TRIANGULATE')
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.array([v.co[:] for v in e.vertices])
    F = np.array([p.vertices[:] for p in e.polygons])
    # back and palm become two flat charts
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    c = V[F].mean(1)
    g = np.stack([(field(c + np.eye(3)[i] * 1e-4) - field(c - np.eye(3)[i] * 1e-4)) for i in range(3)], 1)
    if (fn * g).sum() < 0:
        F, fn = F[:, ::-1], -fn
    N = np.stack([(field(V + np.eye(3)[i] * 2e-4) - field(V - np.eye(3)[i] * 2e-4)) for i in range(3)], 1)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    VV, FF, UV, isl, NN, o = [], [], [], [], [], 0
    axis = np.array([.90, 0, .43])  # the back of the hand faces out and up
    up = np.array([-.43, 0, .90])
    for i, m in enumerate((fn @ axis >= 0, fn @ axis < 0)):
        u, inv = np.unique(F[m], return_inverse=True)
        VV.append(V[u]); NN.append(N[u])
        FF.append(inv.reshape(-1, 3) + o)
        UV.append(np.stack([V[u][:, 1], V[u] @ up], 1))
        isl.append(np.full(len(u), i))
        o += len(u)
    F3 = np.concatenate(FF)
    p = Part('hand.L', np.concatenate(VV), np.concatenate([F3, F3[:, 2:]], 1), np.concatenate(UV), bone='arm', cls='skin')
    p.isl, p.N = np.concatenate(isl), np.concatenate(NN)
    return p

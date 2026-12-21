"""Phase 1: the fox's body as a signed distance field, meshed at high resolution.

Coordinates are (x = lateral, f = forward, z = up) in metres, ground at z = 0. Only the
x >= 0 half is evaluated and then mirrored. Sizes were measured on the standing fox of the
concept sheet (ear tips at 0.87 m next to a 1.65 m hero); the far side, belly and the inside
of the legs are inferred from symmetry and red fox anatomy.

    python shape.py <work dir> [voxel size in metres]
"""
import sys
import numpy as np

# The head is modelled at natural size, then enlarged about the nape: the concept fox has a
# bigger head, eyes and ears than a real one.
HEAD_SCALE = 1.22
HEAD_PIVOT = np.array([0, .300, .600], np.float32)
HEAD_SHIFT = np.array([0, -.022, .022], np.float32)


def head_to_world(q):
    return (np.asarray(q) - HEAD_PIVOT) * HEAD_SCALE + HEAD_PIVOT + HEAD_SHIFT


EYE_H = np.array([0.0365, 0.3985, 0.6440])  # head space
EYE = head_to_world(EYE_H)
EYE_R = 0.0160 * HEAD_SCALE
NOSE = head_to_world([0.0, 0.5030, 0.5965])


def far(p, lo, hi, margin=.16):
    """The grid is evaluated in slabs of f, so a shape far from the slab can be skipped."""
    return p[0, 0, 0, 1] > hi + margin or p[0, -1, 0, 1] < lo - margin


def ell(p, c, r, pitch=0.0, yaw=0.0):
    """Ellipsoid; pitch lifts its front (radians), yaw turns its front outwards."""
    if far(p, c[1] - max(r), c[1] + max(r)):
        return np.ones(p.shape[:-1], np.float32)
    q = p - np.asarray(c, np.float32)
    if yaw:
        cy, sy = np.cos(yaw), np.sin(yaw)
        q = np.stack([q[..., 0] * cy - q[..., 1] * sy, q[..., 0] * sy + q[..., 1] * cy, q[..., 2]], -1)
    if pitch:
        cp, sp = np.cos(pitch), np.sin(pitch)
        q = np.stack([q[..., 0], q[..., 1] * cp + q[..., 2] * sp, -q[..., 1] * sp + q[..., 2] * cp], -1)
    r = np.asarray(r, np.float32)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cap(p, a, b, ra, rb, flat=1.0):
    """Capsule with a changing radius; flat < 1 narrows it sideways."""
    if far(p, min(a[1], b[1]) - max(ra, rb), max(a[1], b[1]) + max(ra, rb)):
        return np.ones(p.shape[:-1], np.float32)
    a = np.asarray(a, np.float32)
    b = np.asarray(b, np.float32)
    ab = b - a
    q = p - a
    t = np.clip((q @ ab) / (ab @ ab), 0, 1)
    d = q - t[..., None] * ab
    if flat != 1.0:
        d = d / np.array([flat, 1, 1], np.float32)
    return (np.linalg.norm(d, axis=-1) - (ra + (rb - ra) * t)) * min(flat, 1)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def chain(p, pts, flat=1.0, steps=14):
    """A limb: a smooth curve through (centre, radius) points, swept with a changing radius."""
    from scipy.interpolate import PchipInterpolator
    c = np.array([[*q, r] for q, r in pts])
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c[:, :3], axis=0), axis=1))])
    c = PchipInterpolator(t, c)(np.interp(np.arange((len(pts) - 1) * steps + 1) / steps, np.arange(len(pts)), t))
    d = None
    for a, b in zip(c, c[1:]):
        e = cap(p, a[:3], b[:3], a[3], b[3], flat)
        d = e if d is None else np.minimum(d, e)
    return d


TAIL = [((0, -.270, .515), .036), ((0, -.325, .455), .054), ((0, -.385, .370), .070),
        ((0, -.465, .295), .080), ((0, -.560, .255), .077), ((0, -.650, .255), .058),
        ((0, -.735, .280), .014)]


def paw(p, x, f, s=1.0):
    d = ell(p, (x, f - .006, .026), (.027 * s, .036 * s, .025))
    for dx, df in ((-.019, .018), (-.0068, .030), (.0068, .030), (.019, .018)):
        d = smin(d, cap(p, (x + dx * .8 * s, f + df - .022, .021), (x + dx * s, f + df + .002, .0135), .0115 * s, .0115 * s), .007)
    return d


def ear(p):
    base = np.array([.054, .322, .678], np.float32)
    tip = np.array([.088, .318, .806], np.float32)
    ax = (tip - base) / np.linalg.norm(tip - base)
    # The opening looks forwards and slightly outwards.
    n = np.array([.38, .92, 0], np.float32)
    n -= ax * (n @ ax)
    n /= np.linalg.norm(n)
    s = np.cross(ax, n)
    L = np.linalg.norm(tip - base)
    q = p - base
    u, v, w = q @ ax / L, q @ n, q @ s
    t = np.clip(u, 0, 1)
    half = .049 * np.sqrt(np.maximum(1 - t ** 1.9, 0)) * (1 - .30 * t) + .002
    deep = .50 * half
    k = np.sqrt((w / half) ** 2 + (v / deep) ** 2 + 1e-9)
    outer = (k - 1) * deep * .8
    outer = np.maximum(outer, np.maximum(-u - .25, u - 1) * L)
    hh, hd = np.maximum(half - .006, .001), np.maximum(deep - .003, .001)
    inner = (np.sqrt((w / hh) ** 2 + ((v - .016) / hd) ** 2 + 1e-9) - 1) * hd * .8
    inner = smax(inner, (.04 + .8 * np.maximum(-v, 0) / .03 * .2 - u) * L, .02)
    return smax(outer, -inner, .003)


def field(p):
    # Trunk
    d = ell(p, (0, .080, .425), (.094, .180, .128))
    d = smin(d, cap(p, (0, .05, .462), (0, -.20, .470), .118, .102, .86), .05)
    d = smin(d, ell(p, (0, -.210, .468), (.090, .105, .104)), .05)
    d = smin(d, ell(p, (0, .210, .420), (.078, .082, .135), .2), .06)       # chest ruff
    d = smin(d, cap(p, (0, .140, .475), (0, .290, .620), .112, .092, .92), .06)  # neck
    # Hind legs
    hind = chain(p, [((.052, -.215, .455), .084), ((.066, -.175, .345), .058), ((.068, -.170, .290), .043),
                     ((.066, -.245, .215), .030), ((.063, -.308, .160), .0235), ((.062, -.293, .100), .0235),
                     ((.062, -.283, .045), .0245)], .9)
    d = smin(d, hind, .035)
    d = smin(d, paw(p, .062, -.268, 1.05), .012)
    # Fore legs
    fore = chain(p, [((.058, 0.147, .420), .068), ((.066, 0.147, .320), .049), ((.064, 0.150, .270), .0395),
                     ((.060, 0.170, .170), .0300), ((.058, 0.180, .110), .0275), ((.058, 0.186, .045), .0260)], .9)
    d = smin(d, fore, .035)
    d = smin(d, paw(p, .058, .205, 1.12), .012)
    d = smin(d, chain(p, TAIL), .03)
    # Head, in its own space
    p = (p - HEAD_SHIFT - HEAD_PIVOT) / HEAD_SCALE + HEAD_PIVOT
    h = ell(p, (0, .340, .652), (.069, .082, .060), -.15)
    h = smin(h, ell(p, (.043, .335, .618), (.043, .060, .044), 0, .12), .035)   # cheek
    h = smin(h, cap(p, (0, .385, .626), (0, .478, .598), .043, .0215, .95), .035)  # muzzle
    h = smin(h, cap(p, (.011, .440, .598), (.007, .484, .590), .0185, .0135), .012)  # lip pads
    jaw = cap(p, (0, .365, .592), (0, .468, .5715), .031, .0125, .95)
    h = smin(h, jaw, .009)
    h = smin(h, ell(p, (.036, .392, .663), (.019, .026, .0100), -.50, .5), .018)  # brow
    d = smin(d, h * HEAD_SCALE, .045)
    if not far(p, .25, .40):
        d = smin(d, ear(p) * HEAD_SCALE, .016)
    # Eye opening: an almond, tilted down towards the nose.
    e = ell(p, EYE_H + np.array([.009, .009, 0]), (.0150, .0190, .0088), -.40, .70)
    d = smax(d, -e * HEAD_SCALE, .004)
    return d


def slab(args):
    ax, i = args
    g = np.stack(np.meshgrid(ax[0], ax[1][i:i + 32], ax[2], indexing="ij"), -1).astype(np.float32)
    g[..., 0] = np.abs(g[..., 0])
    return field(g)


def build(vox):
    from multiprocessing import Pool
    from skimage.measure import marching_cubes
    lo = np.array([-3 * vox, -.80, -.01], np.float32)
    hi = np.array([.19, .58, .92], np.float32)
    n = np.ceil((hi - lo) / vox).astype(int)
    ax = [lo[i] + vox * np.arange(n[i], dtype=np.float32) for i in range(3)]
    with Pool(4) as pool:
        vol = np.concatenate(pool.map(slab, [(ax, i) for i in range(0, n[1], 32)], 1), 1)
    full = np.concatenate([vol[:3:-1], vol[3:]], 0)  # mirror about the x = 0 sample
    v, f, _, _ = marching_cubes(full, 0.0, spacing=(vox,) * 3)
    v += np.array([-(vol.shape[0] - 4) * vox, lo[1], lo[2]])
    return v, f


if __name__ == "__main__":
    out = sys.argv[1]
    v, f = build(float(sys.argv[2]) if len(sys.argv) > 2 else .002)
    # Blender: z up, the fox faces -y.
    v = np.stack([v[:, 0], -v[:, 1], v[:, 2]], 1)
    np.savez(out + "/shape.npz", v=v.astype(np.float32), f=f.astype(np.int32))
    print("verts", len(v), "tris", len(f), "bounds", v.min(0).round(3), v.max(0).round(3))

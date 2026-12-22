"""Step 1: the wolf's bare body as a distance field, meshed at high resolution.

Coordinates are (x = lateral, f = forward, z = up) in metres, ground at z = 0. Only the
x >= 0 half is evaluated and then mirrored. Sizes were read off the side view of the concept
sheet at 1.5 mm per pixel of the 3x crop (nose tip f .957, ear tips z 1.18) and widths off
the front and back views; nothing on the sheet says how big the wolf is, so 1.27 m to the
tip of the crest (next to a 1.65 m hero) is a choice.

    python shape.py <work dir> [voxel size in metres]
"""
import sys
import numpy as np

EYE = np.array([.070, .812, .945], np.float32)
EYE_R = .024
NOSE = np.array([0, .946, .862], np.float32)
JAW = np.array([0, .735, .835], np.float32)  # hinge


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


def chain(p, pts, flat=1.0, steps=10):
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


TAIL = [((0, -.430, .835), .050), ((0, -.505, .770), .058), ((0, -.575, .665), .066), ((0, -.640, .530), .068),
        ((0, -.700, .400), .056), ((0, -.765, .315), .034), ((0, -.820, .265), .010)]
FORE = [((.160, .330, .720), .122), ((.182, .300, .565), .088), ((.194, .290, .480), .070), ((.202, .318, .330), .054),
        ((.205, .340, .190), .043), ((.206, .345, .145), .046), ((.210, .365, .065), .047)]
HIND = [((.118, -.330, .725), .138), ((.158, -.290, .555), .104), ((.170, -.290, .465), .078), ((.168, -.375, .345), .052),
        ((.164, -.462, .255), .041), ((.168, -.452, .130), .037), ((.172, -.438, .060), .043)]
FORE_PAW, HIND_PAW = (.210, .400), (.172, -.398)
# Toes: sideways, forward, relative to the middle of the paw
TOES = [(-.062, .012), (-.023, .042), (.023, .042), (.062, .012)]


def paw(p, at, s=1.0):
    x, f = at
    d = ell(p, (x, f - .022, .050), (.058 * s, .066 * s, .046 * s), -.25)
    for dx, df in TOES:
        a = (x + dx * .62 * s, f + df - .050, .062 * s)
        k = (x + dx * .92 * s, f + df + .006, .054 * s)      # knuckle, the high point of the toe
        b = (x + dx * s, f + df + .044, .025 * s)
        toe = smin(cap(p, a, k, .019 * s, .0235 * s), cap(p, k, b, .0235 * s, .0200 * s), .006)
        d = smin(d, toe, .009)
    return smax(d, .002 - p[..., 2], .006)


EAR = np.array([[.120, .673, 1.025], [.166, .672, 1.185]], np.float32)
EAR_FACE = np.array([.68, .73, 0], np.float32)            # the opening looks out and forwards
LIP = ([.755, .781, .810, .853, .882, .925, .975], [.845, .862, .873, .858, .836, .818, .816])  # f, z of the raised lip


def ear(p):
    """A broad cup: 16 cm across at the base, traced from its outlines in the side and front views."""
    base, tip = EAR
    L = np.linalg.norm(tip - base)
    ax = (tip - base) / L
    n = EAR_FACE - ax * (EAR_FACE @ ax)
    n /= np.linalg.norm(n)
    s = np.cross(ax, n)
    q = p - base
    u, v, w = q @ ax / L, q @ n, q @ s
    t = np.clip(u, 0, 1)
    half = .078 * (1 - t) ** .85 * (1 + .20 * t) + .0025
    deep = .42 * half
    outer = (np.sqrt((w / half) ** 2 + (v / deep) ** 2 + 1e-9) - 1) * deep * .8
    outer = np.maximum(outer, np.maximum(-u - .3, u - 1) * L)
    hh, hd = np.maximum(half - .012, .001), np.maximum(deep * 1.05, .001)
    inner = (np.sqrt((w / hh) ** 2 + ((v - .55 * deep) / hd) ** 2 + 1e-9) - 1) * hd * .8
    inner = smax(inner, (.02 - u) * L, .02)
    return smax(outer, -inner, .003)


def head(p):
    """Traced from the side view (forehead, muzzle, lip and jaw lines) and the front view (widths)."""
    h = ell(p, (0, .690, .955), (.118, .125, .112), -.2)
    h = smin(h, cap(p, (0, .725, 1.005), (0, .842, .922), .075, .034, 1.15), .03)      # forehead down to the stop
    h = smin(h, ell(p, (.078, .700, .890), (.058, .080, .068), 0, .15), .04)           # cheek
    h = smin(h, ell(p, (.056, .775, .892), (.032, .050, .030), 0, .3), .03)            # above the corner of the mouth
    h = smin(h, cap(p, (0, .800, .890), (0, .915, .861), .050, .030, 1.1), .025)       # muzzle
    h = smin(h, cap(p, (0, .835, .925), (0, .925, .884), .026, .018), .016)            # bridge of the nose
    h = smin(h, cap(p, (.056, .805, .898), (.036, .918, .845), .030, .022), .020)      # lifted lip
    h = smin(h, cap(p, (.030, .853, .938), (.095, .795, .972), .012, .008), .025)      # frown
    # snarl wrinkles: folds that circle the nose, deepest beside the bridge
    away = np.linalg.norm(p - np.array([0, .945, .848], np.float32), axis=-1)
    ramp = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1)
    where = ramp(.058, .070, away) * ramp(.132, .112, away) * ramp(.004, .014, p[..., 0]) * ramp(.078, .058, p[..., 0]) * ramp(.862, .882, p[..., 2])
    h = h + where * .0042 * (1 - 2 * np.abs(np.sin(np.pi * (away - .058) / .0165)) ** .6)
    h = smin(h, ell(p, NOSE, (.031, .026, .0235)), .006)
    h = smax(h, -ell(p, NOSE + np.array([.0165, .019, -.005]), (.0050, .013, .0055), .2, .8), .003)
    h = smax(h, -cap(p, NOSE + np.array([0, .026, -.006]), NOSE + np.array([0, .016, -.030]), .0022, .0022), .003)
    lip = np.interp(p[..., 1], *LIP).astype(np.float32)
    h = smax(h, smin(lip - p[..., 2], p[..., 1] - .755, .015), .006)
    h = smax(h, -cap(p, (0, .770, .858), (0, .905, .822), .046, .024, 1.0), .006)      # hollow behind the lips
    j = cap(p, (.060, .735, .805), (.032, .846, .727), .038, .0185)                    # lower jaw
    j = smin(j, cap(p, (0, .735, .786), (0, .850, .724), .040, .0185), .018)
    j = smax(j, -cap(p, (0, .770, .818), (0, .840, .762), .040, .024), .006)
    j = smin(j, cap(p, (0, .755, .795), (0, .830, .752), .021, .014, 1.4), .005)       # tongue
    j = smin(j, ell(p, (.078, .725, .835), (.030, .045, .062)), .03)                  # flesh behind it
    j = smin(j, cap(p, (.074, .750, .862), (.064, .752, .800), .019, .020), .025)       # corner of the mouth
    h = smin(h, j, .012)
    q = p.copy()                                                                       # eye socket, low at the nose
    q[..., 2] -= .40 * (p[..., 0] - EYE[0])
    e = ell(q, EYE + np.array([.004, .012, -.001]), (.035, .034, .0150), 0, .6)
    return smax(h, -e, .004)


def field(p):
    d = ell(p, (0, .215, .755), (.192, .270, .250), .12)                       # rib cage
    d = smin(d, cap(p, (0, .10, .790), (0, -.26, .745), .185, .140, .90), .08)  # loin
    d = smin(d, ell(p, (0, -.330, .745), (.150, .150, .145)), .06)
    d = smin(d, ell(p, (0, .405, .690), (.140, .120, .170), .25), .10)          # breast
    d = smin(d, cap(p, (0, .250, .830), (0, .620, .925), .205, .135, .88), .08)  # neck
    # Ribs under the plates
    for i in range(4):
        f = .10 - .062 * i
        d = smin(d, cap(p, (.155 - .008 * i, f + .03, .78), (.120 - .012 * i, f - .02, .60 + .012 * i), .024, .016), .018)
    d = smin(d, chain(p, HIND, .9), .06)
    d = smin(d, paw(p, HIND_PAW, 1.0), .015)
    d = smin(d, chain(p, FORE, .95), .07)
    d = smin(d, paw(p, FORE_PAW, 1.14), .015)
    d = smin(d, chain(p, TAIL), .04)
    if not far(p, .55, 1.0):
        d = smin(d, head(p), .04)
        d = smin(d, ear(p), .012)
    return d


def slab(args):
    ax, i = args
    g = np.stack(np.meshgrid(ax[0], ax[1][i:i + 24], ax[2], indexing="ij"), -1).astype(np.float32)
    g[..., 0] = np.abs(g[..., 0])
    return field(g)


def build(vox):
    from multiprocessing import Pool
    from skimage.measure import marching_cubes
    lo = np.array([-3 * vox, -.86, -.01], np.float32)
    hi = np.array([.33, .99, 1.21], np.float32)
    n = np.ceil((hi - lo) / vox).astype(int)
    ax = [lo[i] + vox * np.arange(n[i], dtype=np.float32) for i in range(3)]
    with Pool(4) as pool:
        vol = np.concatenate(pool.map(slab, [(ax, i) for i in range(0, n[1], 24)], 1), 1)
    full = np.concatenate([vol[:3:-1], vol[3:]], 0)  # mirror about the x = 0 sample
    v, f, _, _ = marching_cubes(full, 0.0, spacing=(vox,) * 3)
    v += np.array([-(vol.shape[0] - 4) * vox, lo[1], lo[2]])
    return v, f


if __name__ == "__main__":
    out = sys.argv[1]
    v, f = build(float(sys.argv[2]) if len(sys.argv) > 2 else .003)
    np.savez(out + "/shape.npz", v=v.astype(np.float32), f=f.astype(np.int32))
    print("verts", len(v), "tris", len(f), "bounds", v.min(0).round(3), v.max(0).round(3))

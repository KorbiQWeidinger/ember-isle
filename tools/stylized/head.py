# The scout's head, sculpted from signed-distance shapes.
# Local frame: origin at head centre, y up, z forward (she faces +z), x = her left.
import sys, numpy as np, trimesh, fast_simplification
from PIL import Image, ImageDraw, ImageFilter
from sdf import *

OUT = sys.argv[1] if len(sys.argv) > 1 else "/home/user/work/view/head.glb"
STEP = 0.0018

def srgb(*c):
    return (np.array(c, np.float32) / 255.0) ** 2.2

SKIN = srgb(240, 182, 150)
SKIN_SHADE = srgb(205, 136, 112)
LIPS = srgb(204, 118, 106)
BLUSH = srgb(226, 140, 120)
HAIR = srgb(150, 64, 38)
HAIR_DARK = srgb(92, 30, 16)
HAIR_LIGHT = srgb(214, 122, 74)

# ---------------- skin: skull, face, nose, lips, ears, neck ----------------
EYE_C = {s: V(s * 0.031, 0.006, 0.066) for s in (-1, 1)}
EYE_R = 0.0165
HC = V(0, 0.022, -0.012)          # skull centre
HR = V(0.083, 0.098, 0.098)       # skull radii

def ear(p, side):
    base = V(side * 0.078, 0.004, -0.012)
    a = norm([side * 1.0, 0.62, -0.5])
    w = norm(np.cross(a, [0, 1, 0]) * side)
    v = np.cross(w, a)
    q = p - base
    u, s, t = q @ a, q @ v, q @ w
    L = 0.074
    h = np.clip(u / L, 0, 1)
    r = 0.022 * (1 - h) ** 0.75 + 0.0015
    d = np.sqrt((u - h * L) ** 2 + s**2 + (t * 3.2) ** 2) - r
    inner = np.sqrt((u - h * L) ** 2 + (s * 1.25) ** 2 + ((t - 0.004) * 3.2) ** 2) - r * 0.72
    return smax(d * 0.45, -inner * 0.45 - 0.0004, 0.002)

def lips_sdf(p):
    up = capsule(p, V(-0.014, -0.0495, 0.0835), V(0.014, -0.0495, 0.0835), 0.0042)
    up = smin(up, sphere(p, V(0, -0.0485, 0.0865), 0.0045), 0.004)
    lo = capsule(p, V(-0.011, -0.0585, 0.0815), V(0.011, -0.0585, 0.0815), 0.0055)
    return smin(up, lo, 0.003)

def face_base(p):
    d = ellipsoid(p, HC, HR)
    d = smin(d, ellipsoid(p, V(0, -0.027, 0.024), V(0.071, 0.068, 0.07)), 0.03)
    d = smin(d, ellipsoid(p, V(0, -0.06, 0.03), V(0.055, 0.042, 0.05)), 0.035)
    d = smin(d, ellipsoid(p, V(0, -0.08, 0.05), V(0.03, 0.018, 0.02)), 0.025)
    for s in (-1, 1):
        d = smin(d, ellipsoid(p, V(s * 0.04, -0.022, 0.05), V(0.029, 0.024, 0.03)), 0.035)
    d = smin(d, capsule(p, V(-0.04, 0.033, 0.066), V(0.04, 0.033, 0.066), 0.012), 0.03)
    return d

def surface_z(x, y, f=face_base):
    """Front of the face at (x, y), found by bisection along +z."""
    lo, hi = 0.0, 0.2
    for _ in range(40):
        mid = (lo + hi) / 2
        if f(V(x, y, mid)[None])[0] < 0:
            lo = mid
        else:
            hi = mid
    return lo

NZ = surface_z(0, -0.02)
LZ_UP, LZ_LO = surface_z(0, -0.049), surface_z(0, -0.059)
print("face depth at nose", round(NZ, 4), "lips", round(LZ_UP, 4), round(LZ_LO, 4))

def lips_sdf(p):
    up = capsule(p, V(-0.012, -0.0492, LZ_UP - 0.0038), V(0.012, -0.0492, LZ_UP - 0.0038), 0.0034)
    up = smin(up, sphere(p, V(0, -0.0484, LZ_UP - 0.0015), 0.0036), 0.004)
    lo = capsule(p, V(-0.0095, -0.0585, LZ_LO - 0.0036), V(0.0095, -0.0585, LZ_LO - 0.0036), 0.0042)
    return smin(up, lo, 0.003)

def skin_parts(p):
    d = face_base(p)
    for s in (-1, 1):
        d = smax(d, -sphere(p, EYE_C[s] + V(0, 0, 0.003), EYE_R + 0.003), 0.008)
    bz = surface_z(0, 0.012)
    nose = capsule(p, V(0, 0.006, bz - 0.005), V(0, -0.015, NZ + 0.0055), 0.0045, 0.0066)
    nose = smin(nose, sphere(p, V(0, -0.0185, NZ + 0.005), 0.0088), 0.008)
    for s in (-1, 1):
        nose = smin(nose, sphere(p, V(s * 0.0095, -0.025, NZ - 0.0015), 0.0058), 0.006)
    d = smin(d, nose, 0.008)
    lips = lips_sdf(p)
    d = smin(d, lips, 0.005)
    for s in (-1, 1):
        d = smin(d, ear(p, s), 0.008)
    d = smin(d, capsule(p, V(0, -0.05, -0.012), V(0, -0.2, -0.018), 0.043), 0.03)
    return d, lips

def skin_sdf(p):
    return skin_parts(p)[0]

# ---------------- hair: tight cap + flat locks, braids, ponytail ----------------
rng = np.random.default_rng(4)
locks = []  # (points, r0, r1, flat, axis)

def surf(d, off):
    d = norm(d)
    return HC + d * (1 / np.sqrt(np.sum((d / HR) ** 2))) + d * off

def arc(d0, d1, off0, off1, n=8, wob=0.0, seed=0, bump=0.0):
    d0, d1 = norm(d0), norm(d1)
    pts = []
    for t in np.linspace(0, 1, n):
        d = norm(d0 * (1 - t) + d1 * t)
        pts.append(surf(d, off0 + (off1 - off0) * t + wob * np.sin(t * 6 + seed) * t + bump * np.sin(np.pi * t)))
    return pts

TAIL = V(0, 0.118, -0.064)  # ponytail base
tail_dir = norm(TAIL - HC)
R = np.random.default_rng(11)
# swept back from the hairline into the ponytail: many locks, varied
for i in range(26):
    x = (i - 12.5) / 12.5 + R.uniform(-0.03, 0.03)
    start = [x * 0.74, 0.66 - 0.32 * abs(x) + R.uniform(-0.03, 0.03), 1.0]
    lift = R.uniform(0.006, 0.013)
    locks.append((arc(start, tail_dir + R.uniform(-0.08, 0.08, 3), lift, 0.008, 12, R.uniform(0.002, 0.005), i, R.uniform(0.008, 0.016) * (1 - 0.5 * abs(x))), R.uniform(0.012, 0.017), 0.008, 3.4, False))
# temples and sides, swept back over the ears' roots
for s_ in (-1, 1):
    for j in range(9):
        start = [s_ * 1.0, 0.46 - j * 0.045 + R.uniform(-0.015, 0.015), 0.42 - j * 0.1]
        locks.append((arc(start, tail_dir + R.uniform(-0.1, 0.1, 3), R.uniform(0.006, 0.011), 0.008, 12, 0.003, j), R.uniform(0.011, 0.015), 0.007, 3.4, False))
# nape pulled up
for i in range(12):
    x = (i - 5.5) / 5.5
    locks.append((arc([x * 0.85, -0.4, -1.0], tail_dir, R.uniform(0.007, 0.011), 0.009, 12, 0.003, i), R.uniform(0.012, 0.016), 0.007, 3.4, False))
# long wavy hair down the back, overlapping into one mass
for i in range(22):
    a_ = np.pi * (0.08 + 0.84 * i / 21) + R.uniform(-0.03, 0.03)
    top = surf([np.cos(a_) * 0.95, 0.1 + R.uniform(-0.05, 0.08), -np.sin(a_)], 0.01)
    ph, amp = R.uniform(0, 6), R.uniform(0.008, 0.016)
    length = R.uniform(0.3, 0.4)
    pts = []
    for k in range(10):
        t = k / 9
        out = 1 + 0.3 * t
        pts.append([top[0] * out + amp * np.sin(t * 8 + ph),
                    top[1] - t * length,
                    (top[2] + 0.012) * out - 0.012 - 0.025 * t + amp * 0.7 * np.cos(t * 7 + ph)])
    locks.append((catmull(pts, 34), R.uniform(0.02, 0.026), 0.006, 2.0, True))
# face-framing wisps in front of the ears
for s_ in (-1, 1):
    for j in range(2):
        pts = [surf([s_ * 0.7, 0.38 - j * 0.08, 0.75], 0.007), [s_ * (0.079 + j * 0.006), 0.02, 0.066 - j * 0.008],
               [s_ * (0.085 + 0.004 * j), -0.05, 0.05], [s_ * 0.081, -0.12, 0.048], [s_ * 0.076, -0.18, 0.052]]
        locks.append((catmull(pts, 24), 0.0085 - j * 0.002, 0.003, 1.8, True))
# ponytail: a full, messy bunch that rises a little, curls back and falls
for i in range(11):
    ang = 2 * np.pi * i / 11
    o = V(np.cos(ang) * 0.009, 0, np.sin(ang) * 0.006)
    ph = R.uniform(0, 6)
    sp = R.uniform(0.7, 1.3)
    pts = [TAIL + o, TAIL + o * 1.6 + V(0, 0.022, -0.012), TAIL + o * 2.2 + V(0.006 * np.sin(ph), 0.03 * sp, -0.05),
           TAIL + o * 2.6 + V(0.012 * np.sin(ph), 0.0, -0.085 * sp), TAIL + o * 2.4 + V(0.01 * np.cos(ph), -0.06 * sp, -0.09),
           TAIL + o * 2 + V(0.012 * np.sin(ph * 2), -0.12 * sp, -0.08)]
    locks.append((catmull(pts, 26), R.uniform(0.015, 0.019), 0.004, 1.4, False))

braid_pts = {}
for s in (-1, 1):
    braid_pts[s] = [V(s * (0.071 + t * 0.014), 0.05 - t * 0.25, 0.058 - t * 0.012) for t in np.linspace(0, 1, 22)]

def braids(p):
    d = np.full(p.shape[:-1], 1.0, np.float32)
    for s in (-1, 1):
        pts = braid_pts[s]
        lo, hi = np.min(pts, 0) - 0.015, np.max(pts, 0) + 0.015
        m = np.all((p > lo) & (p < hi), -1)
        if not m.any():
            continue
        q = p[m]
        best = np.full(len(q), 1.0, np.float32)
        for k, c in enumerate(pts[:-1]):
            fwd = norm(pts[k + 1] - c)
            side = norm(np.cross(fwd, [0, 0, 1]))
            tilt = 0.6 * (1 if k % 2 else -1)
            ax0 = norm(fwd * np.cos(tilt) + side * np.sin(tilt))
            ax1 = norm(np.cross(ax0, [0, 0, 1]))
            ax2 = np.cross(ax0, ax1)
            sc = 1 - k / 40
            best = np.minimum(best, oriented_ellipsoid(q, c + side * 0.0028 * np.sign(tilt), [ax0, ax1, ax2], V(0.0092, 0.0058, 0.0055) * sc))
        d[m] = np.minimum(d[m], best)
    return d

def hair_parts(p):
    cap = ellipsoid(p, HC, HR + 0.004)
    cap = smax(cap, -ellipsoid(p, V(0, -0.025, 0.11), V(0.076, 0.1, 0.1)), 0.012)
    for s_ in (-1, 1):
        cap = smax(cap, -sphere(p, V(s_ * 0.084, 0.0, 0.0), 0.024), 0.008)
    cap = smax(cap, -p[..., 1] - 0.045, 0.01)
    d = cap
    ids = np.zeros(p.shape[:-1], np.int16)
    best = cap.copy()
    for i, (pts, r0, r1, flat, axis) in enumerate(locks):
        center = V(0, 0, -0.012) if axis else HC
        di = lock(p, pts, r0, r1, center, flat, axis)
        better = di < best
        ids[better] = i + 1
        best = np.minimum(best, di)
        d = smin(d, di, 0.0012)
    b = braids(p)
    ids[b < best] = 999
    d = smin(d, b, 0.0015)
    return d, ids

def hair_sdf(p):
    return hair_parts(p)[0]

def metal_sdf(p):
    d = torus(p, TAIL + V(0, 0.004, -0.002), tail_dir, 0.011, 0.0042)
    for s in (-1, 1):
        end = braid_pts[s][-1]
        d = np.minimum(d, capsule(p, end + V(0, 0.004, 0), end + V(0, -0.008, 0), 0.0062))
    return d

def brow_sdf(p):
    d = None
    for s in (-1, 1):
        pts = [[s * 0.014, 0.0315, 0.088], [s * 0.03, 0.0355, 0.0895], [s * 0.046, 0.0335, 0.083]]
        di = chain(p, catmull(pts, 12), 0.0048, 0.0028)
        d = di if d is None else np.minimum(d, di)
    return d

def lid_sdf(p):
    d = None
    for s in (-1, 1):
        c = EYE_C[s]
        q = p - c
        shell = np.abs(sphere(p, c, EYE_R + 0.0012)) - 0.001
        top = smax(shell, -(q[..., 1] - 0.0082 - 0.003 * (q[..., 2] / EYE_R)), 0.0012)
        bot = smax(shell, (q[..., 1] + 0.0118), 0.0012)
        lid = smax(np.minimum(top, bot), -q[..., 2] - 0.003, 0.002)
        d = lid if d is None else np.minimum(d, lid)
    return d

# ---------------- build meshes ----------------
def build(f, lo, hi, step, faces, smooth=3):
    m = mesh_from_sdf(f, lo, hi, step, smooth)
    if faces and len(m.faces) > faces:
        v, fa = fast_simplification.simplify(m.vertices.astype(np.float32), m.faces.astype(np.int32), 1 - faces / len(m.faces))
        m = trimesh.Trimesh(v, fa, process=True)
        if smooth:
            trimesh.smoothing.filter_taubin(m, iterations=max(2, smooth // 2))
    return m

def colorize(m, col):
    c = np.clip(col, 0, 1)
    rgba = np.concatenate([c, np.ones((len(c), 1))], 1)
    m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=(rgba * 255).astype(np.uint8))
    return m

print("skin...")
skin = build(skin_sdf, [-0.13, -0.2, -0.13], [0.13, 0.13, 0.13], 0.0014, 40000, 10)
def skin_color(v, n):
    _, lipd = skin_parts(v)
    col = np.tile(SKIN, (len(v), 1))
    lipw = np.clip(1 - lipd / 0.0022, 0, 1)[:, None] ** 0.7
    col = col * (1 - lipw) + LIPS * lipw
    mouth_y = -0.0538 + 0.004 * (v[:, 0] / 0.02) ** 2
    mw = np.clip(1 - np.abs(v[:, 1] - mouth_y) / 0.0012, 0, 1) * np.clip((0.0165 - np.abs(v[:, 0])) / 0.004, 0, 1) * (v[:, 2] > LZ_UP - 0.012)
    col = col * (1 - 0.7 * mw[:, None]) + srgb(120, 56, 50) * 0.7 * mw[:, None]
    # warmth on nose tip, cheeks, ears
    for c, r, w in [(V(0, -0.02, NZ), 0.014, 0.35), (V(-0.046, -0.028, 0.072), 0.026, 0.45), (V(0.046, -0.028, 0.072), 0.026, 0.45)]:
        bw = np.clip(1 - np.linalg.norm(v - c, axis=1) / r, 0, 1)[:, None] ** 1.5 * w
        col = col * (1 - bw) + BLUSH * bw
    # nostrils painted, not carved
    for s_ in (-1, 1):
        nw = np.clip(1 - np.linalg.norm((v - V(s_ * 0.0066, -0.0285, NZ - 0.002)) * V(1, 1.6, 1), axis=1) / 0.0032, 0, 1)[:, None]
        col = col * (1 - 0.6 * nw) + srgb(150, 80, 66) * 0.6 * nw
    # freckles across nose and cheeks
    rng_f = np.random.default_rng(7)
    fc = []
    while len(fc) < 140:
        x, y = rng_f.uniform(-0.06, 0.06), rng_f.uniform(-0.045, 0.0)
        if (abs(x) / 0.06) ** 2 + ((y + 0.02) / 0.026) ** 2 < 1 and abs(x) > 0.004:
            fc.append((x, y, rng_f.uniform(0.0007, 0.0013), rng_f.uniform(0.25, 0.55)))
    fc = np.array(fc, np.float32)
    front = v[:, 2] > 0.04
    for x, y, r, a_ in fc:
        dd = np.hypot(v[:, 0] - x, v[:, 1] - y)
        fw = (np.clip(1 - dd / r, 0, 1) ** 0.7 * a_ * front)[:, None]
        col = col * (1 - fw) + srgb(176, 96, 64) * fw
    occ = ao(skin_sdf, v, n)[:, None]
    return col * occ + SKIN_SHADE * (1 - occ) * 0.25

def bake_texture(m, color_fn, T=1024):
    import xatlas
    V_, F_, N_ = m.vertices, m.faces, m.vertex_normals
    vmap, idx, uv = xatlas.parametrize(V_, F_)
    V2, N2 = V_[vmap], N_[vmap]
    pos = np.zeros((T, T, 3), np.float32); nor = np.zeros((T, T, 3), np.float32); used = np.zeros((T, T), bool)
    P = np.stack([uv[:, 0] * T, (1 - uv[:, 1]) * T], 1)
    for tri in idx:
        a_, b_, c_ = P[tri]
        x0, y0 = np.floor(np.minimum(np.minimum(a_, b_), c_)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a_, b_), c_)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, T - 1), min(y1, T - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        dn = (b_[1] - c_[1]) * (a_[0] - c_[0]) + (c_[0] - b_[0]) * (a_[1] - c_[1])
        if abs(dn) < 1e-12:
            continue
        l0 = ((b_[1] - c_[1]) * (xs - c_[0]) + (c_[0] - b_[0]) * (ys - c_[1])) / dn
        l1 = ((c_[1] - a_[1]) * (xs - c_[0]) + (a_[0] - c_[0]) * (ys - c_[1])) / dn
        l2 = 1 - l0 - l1
        ins = (l0 >= -0.03) & (l1 >= -0.03) & (l2 >= -0.03)
        if not ins.any():
            continue
        L = np.stack([l0[ins], l1[ins], l2[ins]], 1)
        yy, xx = (ys[ins] - 0.5).astype(int), (xs[ins] - 0.5).astype(int)
        pos[yy, xx] = L @ V2[tri]
        nn = L @ N2[tri]
        nor[yy, xx] = nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9)
        used[yy, xx] = True
    tex = np.zeros((T, T, 3), np.float32)
    tex[used] = color_fn(pos[used], nor[used])
    filled = used.copy()
    for _ in range(6):
        grow = np.zeros_like(tex); cnt = np.zeros((T, T))
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(np.roll(filled, dy, 0), dx, 1)
            grow += np.roll(np.roll(tex, dy, 0), dx, 1) * sh[..., None]; cnt += sh
        new_ = (~filled) & (cnt > 0)
        tex[new_] = grow[new_] / cnt[new_, None]; filled |= new_
    srgb_tex = np.clip(tex, 0, 1) ** (1 / 2.2)  # textures are stored in sRGB
    img = Image.fromarray((srgb_tex * 255).astype(np.uint8))
    mat = trimesh.visual.material.PBRMaterial(baseColorTexture=img, roughnessFactor=0.62, metallicFactor=0)
    out = trimesh.Trimesh(V2, idx, vertex_normals=N2, visual=trimesh.visual.TextureVisuals(uv=uv, material=mat), process=False)
    return out

skin = bake_texture(skin, skin_color, 1024)

print("hair...")
hair = build(hair_sdf, [-0.16, -0.34, -0.26], [0.16, 0.2, 0.15], STEP, 36000, 2)
v, n = hair.vertices, hair.vertex_normals
_, ids = hair_parts(v)
tone = np.random.default_rng(1).uniform(-0.18, 0.18, 1001)[np.clip(ids, 0, 1000)][:, None]
col = HAIR * (1 + tone)
streak = (np.sin(v[:, 0] * 700 + np.sin(v[:, 1] * 40) * 2) * np.sin(v[:, 2] * 650 + v[:, 1] * 90))[:, None]
col = col * (1 + 0.14 * streak)
hl = np.clip(n[:, 1], 0, 1)[:, None] ** 2
col = col * (1 - 0.2 * hl) + HAIR_LIGHT * 0.2 * hl
band = np.exp(-((n[:, 1] - 0.55) / 0.14) ** 2)[:, None] * (v[:, 1] > 0.0)[:, None]
col = col * (1 - 0.35 * band) + srgb(236, 160, 110) * 0.35 * band
tipw = np.clip((-v[:, 1] - 0.05) / 0.25, 0, 1)[:, None]
col = col * (1 - 0.4 * tipw) + HAIR_LIGHT * 0.4 * tipw
occ = ao(hair_sdf, v, n, dist=0.008)[:, None] ** 1.6
col = col * occ + HAIR_DARK * (1 - occ) * 0.5
colorize(hair, col)

print("details...")
metal = colorize(build(metal_sdf, [-0.12, -0.2, -0.2], [0.12, 0.17, 0.0], 0.0012, 3000, 1), np.tile(srgb(196, 152, 80), (1, 1)))
metal = colorize(metal, np.tile(srgb(196, 152, 80), (len(metal.vertices), 1)))
brows = build(brow_sdf, [-0.07, 0.02, 0.06], [0.07, 0.05, 0.1], 0.0008, 2500, 1)
colorize(brows, np.tile(srgb(168, 92, 60), (len(brows.vertices), 1)))
lids = build(lid_sdf, [-0.06, -0.015, 0.04], [0.06, 0.03, 0.09], 0.0006, 5000, 1)
lv = lids.vertices
lash = np.zeros(len(lv))
for s in (-1, 1):
    q = lv - EYE_C[s]
    edge = 0.0082 + 0.003 * (q[:, 2] / EYE_R)
    lash = np.maximum(lash, np.clip(1 - np.abs(q[:, 1] - edge) / 0.0024, 0, 1) * (np.sign(lv[:, 0]) == s) * (q[:, 1] > 0.0))
lc = np.tile(SKIN * 0.93, (len(lv), 1)) * (1 - lash[:, None]) + srgb(40, 18, 12) * lash[:, None]
colorize(lids, lc)

# Eyes: UV-mapped spheres with a painted iris, looking slightly inward.
def iris_texture():
    S = 512
    im = Image.new("RGB", (S, S), (244, 240, 234))
    g = ImageDraw.Draw(im)
    c = S / 2
    R = S * 0.38
    for i in range(60, 0, -1):
        t = i / 60
        col = (int(70 + 70 * t), int(38 + 34 * t), int(18 + 14 * t))
        g.ellipse([c - R * t, c - R * t, c + R * t, c + R * t], fill=col)
    for a in np.linspace(0, 2 * np.pi, 90, endpoint=False):
        r0, r1 = R * 0.35, R * 0.95
        g.line([c + np.cos(a) * r0, c + np.sin(a) * r0, c + np.cos(a) * r1, c + np.sin(a) * r1], fill=(150, 98, 52), width=2)
    g.ellipse([c - R, c - R, c + R, c + R], outline=(40, 20, 10), width=10)
    g.ellipse([c - R * 0.36, c - R * 0.36, c + R * 0.36, c + R * 0.36], fill=(12, 8, 6))
    g.ellipse([c + R * 0.12, c - R * 0.5, c + R * 0.42, c - R * 0.2], fill=(255, 255, 255))
    return im.filter(ImageFilter.GaussianBlur(1.2))

def eye(side):
    m = trimesh.creation.uv_sphere(radius=EYE_R, count=[24, 32])
    look = norm([-side * 0.12, 0.02, 1])
    v = m.vertices / EYE_R
    # planar UVs from the front: the iris sits where the eye looks
    x_ax = norm(np.cross([0, 1, 0], look)); y_ax = np.cross(look, x_ax)
    u = 0.5 + 0.5 * (v @ x_ax) * 0.92
    w = 0.5 + 0.5 * (v @ y_ax) * 0.92
    back = (v @ look) < 0
    u[back], w[back] = 0.02, 0.02
    m.vertices = m.vertices + EYE_C[side]
    mat = trimesh.visual.material.PBRMaterial(baseColorTexture=iris_texture(), roughnessFactor=0.25, metallicFactor=0)
    m.visual = trimesh.visual.TextureVisuals(uv=np.stack([u, w], 1), material=mat)
    return m

scene = trimesh.Scene()
for name, m in [("skin", skin), ("hair", hair), ("metal", metal), ("brows", brows), ("lids", lids), ("eyeL", eye(1)), ("eyeR", eye(-1))]:
    _ = m.vertex_normals  # make sure normals are exported
    scene.add_geometry(m, node_name=name, geom_name=name)
    print(name, len(m.vertices), "verts", len(m.faces), "faces")
scene.export(OUT)
print("saved", OUT)

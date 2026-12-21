# The cottage's parts, run by build.py inside its namespace.

# Walls: plaster panels just behind the timber faces.
def dirty(p):
    """Plaster darkens towards the plinth and under the eaves."""
    k = 1 + 0.07 * nz(p, 1.1, 3)
    low = max(0, 1 - (p.z - 1.2) / 0.7) * 0.22 * (1 + nz(p, 2.5, 6))
    return (k * (1 - low), k * (1 - low * 0.9), k * (1 - low * 1.25))


IN = 0.05
yF, yB, xL, xR = -HW + IN, HW - IN, -HL + IN, HL - IN
Q = 0.28
in_bay = lambda p: not (BX0 + 0.1 < p.x < BX1 - 0.1)
grid_face("plaster", (xL, yF, ZP), (2 * xR, 0, 0), (0, 0, 2.45), 28, 9, 2.1, 0, 0.02, in_bay, dirty)
grid_face("plaster", (xR, yB, ZP), (-2 * xR, 0, 0), (0, 0, 2.45), 28, 9, 2.1, 0, 0.02, None, dirty)


def gable_ok(p):
    return p.z < roof_height(False, max(min(p.x, HL), -HL), p.y) - 0.1


grid_face("plaster", (xL, yB, ZP), (0, -2 * yB, 0), (0, 0, 4.9), 16, 18, 2.1, 0, 0.02, gable_ok, dirty)
grid_face("plaster", (xR, -yB, ZP), (0, 2 * yB, 0), (0, 0, 4.9), 16, 18, 2.1, 0, 0.02, gable_ok, dirty)
bay_ok = lambda p: p.z < roof_height(True, p.x, BRY + 0.1) - 0.08
grid_face("plaster", (BX0 + IN, BY + IN, ZP), (BX1 - BX0 - 2 * IN, 0, 0), (0, 0, 4.2), 13, 16, 2.1, 0, 0.02, bay_ok, dirty)
grid_face("plaster", (BX0 + IN, -HW, ZP), (0, BY + HW + IN, 0), (0, 0, 2.5), 5, 9, 2.1, 0, 0.02, None, dirty)
grid_face("plaster", (BX1 - IN, BY + IN, ZP), (0, -HW - BY - IN, 0), (0, 0, 2.5), 5, 9, 2.1, 0, 0.02, None, dirty)

# Timber frame
P = 0.27
GZ = 1.42      # girt under the windows, measured
for x in (-HL, HL):
    for y in (-HW, HW):
        sx, sy = math.copysign(P / 2 - 0.03, x), math.copysign(P / 2 - 0.03, y)
        beam((x - sx, y - sy, ZP - 0.02), (x - sx, y - sy, ZT + 0.15), P, P, up=(0, 1, 0), n=4, wobble=0.014, bevel=0.03)
for x in (BX0, BX1):
    beam((x - math.copysign(0.09, x), BY + 0.10, ZP - 0.02), (x - math.copysign(0.09, x), BY + 0.10, ZT + 0.35), 0.25, 0.25, up=(0, 1, 0), n=4, wobble=0.012, bevel=0.03)

T = 0.12       # depth of the lighter timbers


def frame_wall(a, b, out, posts, z_top, girt_gaps=()):
    """Girt, plate and studs along a wall from a to b (xy), out = outward direction."""
    a, b, o = V((*a, 0)), V((*b, 0)), V((*out, 0))
    ln = (b - a).length
    d = (b - a) / ln
    at = lambda s, z, k=0.0: a + d * s + V((0, 0, z)) + o * (k - T / 2 + 0.035)
    beam(at(0.1, GZ), at(ln - 0.1, GZ), T, 0.17)
    beam(at(0.1, z_top), at(ln - 0.1, z_top), T + 0.04, 0.2)
    for s in posts:
        beam(at(s, ZP), at(s, z_top, 0.004), 0.15, T, up=o)
    return at


def window(at, s, z0, z1, w, out, side, panes=2):
    """Frame, sill, header and glowing casements, centred at s."""
    o = V((*out, 0))
    fw = 0.085
    beam(at(s - w / 2 - fw / 2, z0, 0.03), at(s - w / 2 - fw / 2, z1, 0.03), fw, 0.13, up=o, tint=OAK_D)
    beam(at(s + w / 2 + fw / 2, z0, 0.03), at(s + w / 2 + fw / 2, z1, 0.03), fw, 0.13, up=o, tint=OAK_D)
    beam(at(s - w / 2 - 0.17, z1 + 0.05, 0.05), at(s + w / 2 + 0.17, z1 + 0.05, 0.05), 0.18, 0.12, tint=OAK)
    beam(at(s - w / 2 - 0.17, z0 - 0.04, 0.07), at(s + w / 2 + 0.17, z0 - 0.04, 0.07), 0.24, 0.085, tint=OAK)
    pw = w / panes
    for i in range(panes):
        c0, c1 = s - w / 2 + pw * i, s - w / 2 + pw * (i + 1)
        r = 0.035
        for q in (c0 + r / 2, c1 - r / 2):
            beam(at(q, z0, 0.02), at(q, z1, 0.02), r, 0.05, up=o, n=1, tint=OAK_D, bevel=0.006, wobble=0)
        for q in (z0 + r / 2, z1 - r / 2):
            beam(at(c0, q, 0.02), at(c1, q, 0.02), 0.05, r, n=1, tint=OAK_D, bevel=0.006, wobble=0)
        vs = [at(c0 + r, z0 + r, 0.022), at(c1 - r, z0 + r, 0.022), at(c1 - r, z1 - r, 0.022), at(c0 + r, z1 - r, 0.022)]
        if (vs[1] - vs[0]).cross(vs[3] - vs[0]).dot(o) < 0:
            vs = [vs[1], vs[0], vs[3], vs[2]]
        G["window"].add(vs, [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]], [(1, 1, 1)] * 4)


# Front wall, left and right of the bay (s runs along +x from the left corner)
at = frame_wall((-HL, -HW), (HL, -HW), (0, -1), [BX0 + HL - 0.16, BX1 + HL + 0.16], ZT + 0.02)
sF = lambda x: x + HL
window(at, sF(-2.59), 1.63, 2.5, 0.78, (0, -1), 1)
window(at, sF(2.62), 1.60, 2.5, 0.74, (0, -1), 1)
o_ = (0, -1, 0)
brace(at(0.28, 2.15), at(1.0, 2.96), (-0.1, 0, 0.1), 0.12, 0.13, o_)
brace(at(L - 0.28, 2.1), at(L - 0.85, 2.96), (0.09, 0, 0.09), 0.12, 0.13, o_)

# Ends: left as measured, right mirrored (inferred)
for sx in (-1, 1):
    a, b = ((-HL, HW), (-HL, -HW)) if sx < 0 else ((HL, -HW), (HL, HW))
    at = frame_wall(a, b, (sx, 0), [HW - 0.6, HW + 0.6], ZT + 0.02)
    out = (sx, 0)
    window(at, HW, 1.66, 2.5, 0.86, out, 1)
    brace(at(0.3, 2.62), at(HW - 0.68, 1.5), (0, -sx * 0.0, 0.16), 0.12, 0.13, (sx, 0, 0))
    brace(at(W - 0.3, 2.62), at(W - HW + 0.68, 1.5), (0, 0, 0.16), 0.12, 0.13, (sx, 0, 0))
    # Tie beam with ends that carry the eaves, gable window and curved struts
    beam((sx * (HL + 0.0), -HW - 0.32, 3.17), (sx * (HL + 0.0), HW + 0.32, 3.17), 0.2, 0.24, wobble=0.012, bevel=0.025)
    window(at, HW, 3.78, 4.6, 0.46, out, 1, panes=1)
    for q in (-1, 1):
        beam(at(HW + q * 0.40, 3.25), at(HW + q * 0.40, 4.95), 0.11, T, up=(sx, 0, 0))
        brace(at(HW + q * 1.02, 3.28), at(HW + q * 0.46, 4.2), (0, 0, 0.1), 0.12, 0.12, (sx, 0, 0))
    beam(at(HW - 0.5, 4.72), at(HW + 0.5, 4.72), T, 0.12)

# Back wall (inferred)
at = frame_wall((HL, HW), (-HL, HW), (0, 1), [1.9, 3.05, 4.5, 5.65], ZT + 0.02)
window(at, 2.47, 1.63, 2.5, 0.78, (0, 1), 1)
window(at, 5.07, 1.63, 2.5, 0.78, (0, 1), 1)
for s0, s1 in ((0.28, 1.0), (L - 0.28, L - 1.0)):
    brace(at(s0, 2.1), at(s1, 2.96), (0, 0, 0.1), 0.12, 0.13, (0, 1, 0))

# Bay front: door between posts, tie beam, king post and struts
yb = BY - 0.01
beam((BX0 - 0.12, yb, 3.34), (BX1 + 0.30, yb, 3.34), 0.22, 0.23, wobble=0.01, bevel=0.025)
beam((BXM, yb + 0.02, 3.45), (BXM, yb + 0.02, 4.85), 0.17, 0.13, up=o_)
for q in (-1, 1):
    brace((BXM + q * 0.10, yb + 0.02, 3.52), (BXM + q * 0.92, yb + 0.02, 4.12), (q * -0.08, 0, 0.14), 0.12, 0.13, o_)
DX = -0.05
for q in (-1, 1):
    beam((DX + q * 0.62, yb, DECK), (DX + q * 0.62, yb, 3.25), 0.17, 0.17, up=o_)
beam((DX - 0.6, yb, 2.78), (DX + 0.6, yb, 2.78), 0.16, 0.14)
for x0, x1 in ((BX0 + 0.1, DX - 0.7), (DX + 0.7, BX1 - 0.1)):
    beam((x0, yb + 0.02, GZ), (x1, yb + 0.02, GZ), T, 0.17)
for x, sx in ((BX0, -1), (BX1, 1)):
    beam((x + sx * -0.03, BY + 0.2, GZ), (x + sx * -0.03, -HW, GZ), T, 0.17)
    beam((x + sx * -0.03, BY + 0.2, ZT + 0.12), (x + sx * -0.03, -HW, ZT + 0.12), T, 0.2)

for x, sx in ((BX0, -1), (BX1, 1)):   # posts that close the inner corners
    beam((x + sx * 0.03, -HW - 0.03, ZP), (x + sx * 0.03, -HW - 0.03, ZT + 0.2), 0.16, 0.16, up=o_)

# Door: five boards, iron straps, ring
for i in range(5):
    w = 1.07 / 5
    x = DX - 1.07 / 2 + w * (i + 0.5)
    beam((x, BY - 0.02, DECK + 0.02), (x, BY - 0.02, 2.72), w - 0.008, 0.07, up=o_, n=3, tint=(0.95, 0.86, 0.78), bevel=0.014, wobble=0.003)
IRON = (0.075, 0.075, 0.082)
for z in (1.02, 2.40):
    beam((DX - 0.52, BY - 0.066, z), (DX + 0.26, BY - 0.066, z), 0.022, 0.075, mat="iron", tint=IRON, bevel=0.006, wobble=0.002, n=3)
    tip = [(DX + 0.24, z - 0.07), (DX + 0.40, z), (DX + 0.24, z + 0.07)]
    vs = [V((x, BY - 0.08, zz)) for x, zz in tip]
    G["iron"].add(vs, [(0, 1, 2)], [[(0, 0)] * 3], [IRON] * 3, smooth=False)
    for x in (-0.46, -0.2, 0.06):
        cylinder((DX + x, BY - 0.07, z), 0.016, 0.022, axis=(0, -1, 0), seg=6, tint=IRON)
cylinder((DX + 0.40, BY - 0.05, 1.72), 0.065, 0.03, axis=(0, -1, 0), seg=12, tint=IRON)
ring((DX + 0.40, BY - 0.10, 1.62), 0.10, 0.016, (0, 1, 0.12), tint=(0.12, 0.12, 0.13))

# Awning over the door: overlapping boards on two brackets
ax0, ax1, n_ = -1.02, 1.05, 9
for i in range(n_):
    w = (ax1 - ax0) / n_
    x = ax0 + w * (i + 0.5)
    y1 = -4.56 + rng.uniform(-0.05, 0.05)
    pts = [V((x, BY - 0.02, 3.27)), V((x, -3.82, 3.09)), V((x, -4.2, 2.95)), V((x + rng.uniform(-.02, .02), y1, 2.86))]
    pts = [p + V((0, 0, 0.012 * (i % 2))) for p in pts]
    sweep(pts, (w + 0.012, 0.045), tint=tinted((1.0, 0.94, 0.88), rng.uniform(0.85, 1.12)), bevel=0.012)
for x in (-0.86, 0.90):
    beam((x, BY, 2.80), (x, -4.42, 2.80), 0.12, 0.13)
    brace((x, BY - 0.02, 2.12), (x, -4.12, 2.74), (0, 0.10, 0.10), 0.10, 0.12, (1, 0, 0), tint=OAK_L)
beam((ax0 + 0.04, -4.34, 2.87), (ax1 - 0.04, -4.34, 2.87), 0.12, 0.10)

# Lantern on an iron bracket beside the door (measured at x -1.36, z 2.34)
lx, ly, lz = -1.36, -3.80, 2.17
beam((lx, BY - 0.05, 2.45), (lx, BY - 0.05, 2.95), 0.07, 0.025, up=o_, mat="iron", tint=IRON, n=1, bevel=0.005, wobble=0)
beam((lx, BY - 0.05, 2.88), (lx, ly - 0.05, 2.88), 0.03, 0.035, mat="iron", tint=IRON, n=1, bevel=0.005, wobble=0)
brace((lx, BY - 0.06, 2.58), (lx, ly + 0.06, 2.86), (0, 0.04, 0.03), 0.022, 0.03, (1, 0, 0), mat="iron", tint=IRON, n=4, bevel=0.005, wobble=0)
ring((lx, ly, 2.83), 0.04, 0.009, (0, 1, 0), seg=8, sub=4, tint=IRON)
ring((lx, ly, 2.76), 0.04, 0.009, (1, 0, 0), seg=8, sub=4, tint=IRON)
lathe((lx, ly, lz + 0.35), [(0, 0.17), (0.02, 0.16), (0.13, 0.05), (0.18, 0.035), (0.20, 0.02)], "iron", IRON, seg=4)
lathe((lx, ly, lz), [(0, 0.10), (0.03, 0.125), (0.05, 0.115)], "iron", IRON, seg=4)
s_ = V((0, 0, 1)).orthogonal().normalized()
cor = []
for i in range(4):
    a = i * math.pi / 2
    d = s_ * math.cos(a) + V((0, 0, 1)).cross(s_) * math.sin(a)
    cor.append((V((lx, ly, lz + 0.04)) + d * 0.095, V((lx, ly, lz + 0.36)) + d * 0.13))
    beam(*cor[-1], 0.018, 0.018, mat="iron", tint=IRON, n=1, bevel=0.004, wobble=0, up=(0.3, 1, 0))
for i in range(4):
    (a, b), (c, d) = cor[i], cor[(i + 1) % 4]
    G["window"].add([a, c, d, b], [(0, 1, 2, 3)], [[(0.1, 0.3), (0.9, 0.3), (0.9, 0.72), (0.1, 0.72)]], [(1, 1, 1)] * 4, smooth=False)

# Roofs
for side in (-1, 1):
    thatch(Slope(False, side), 6)
    thatch(Slope(True, side), 5)


def soffit(sl, inner):
    """Boards under the thatch, the outer rafter pair at the gable edge, and the rungs between."""
    al = V((0, 1, 0)) if sl.bay else V((1, 0, 0))
    ends = [(sl.s0, 1, inner)] if sl.bay else [(sl.s0, 1, -HL), (sl.s1, -1, HL)]
    n = 10
    for s, sign, wall in ends:
        line = lambda s_, off, t0=0.0, t1=1.0: [sl.base(s_, t0 + (t1 - t0) * i / n) + sl.frame(s_, .5)[2] * off for i in range(n + 1)]
        up = sl.frame(s, 0.5)[2]
        sweep(line(s + sign * 0.10, -THICK - 0.10, 0.0, 1.03), (0.12, 0.24), up=up, tint=OAK, bevel=0.02)
        sweep(line(wall - sign * 0.12, -THICK - 0.08, 0.03, 0.97), (0.09, 0.18), up=up, tint=OAK_D)
        gap = abs(wall - s)
        k = 7 if not sl.bay else 5
        for i in range(k):
            t = 0.10 + 0.8 * i / (k - 1)
            p = sl.base(s, t) + up * (-THICK - 0.05)
            beam(p + al * sign * 0.12, p + al * sign * (gap - 0.08), 0.10, 0.075, up=up, n=1, tint=OAK_L)
    # Closed board layer, seen from below
    ns = 16
    verts, cols = [], []
    for i in range(ns + 1):
        s = sl.s0 + 0.04 + (sl.s1 - sl.s0 - 0.08) * i / ns
        for j in range(5):
            verts.append(sl.base(s, 0.02 + 0.94 * j / 4) - sl.frame(s, .5)[2] * (THICK + 0.01))
            cols.append(tinted(OAK_D, 0.85))
    a_, d_, n_ = sl.frame((sl.s0 + sl.s1) / 2, 0.5)
    flip = d_.cross(a_).dot(n_) > 0
    fs, uv = [], []
    for i in range(ns):
        for j in range(4):
            f = (i * 5 + j, i * 5 + j + 1, i * 5 + 6 + j, i * 5 + 5 + j)
            c = sum((verts[q] for q in f), V()) / 4
            outside = c.y < BY if sl.bay else (abs(c.x) > HL - 0.4 or j > 2)
            if outside and not hidden(sl.bay, c):
                fs.append(f[::-1] if flip else f)
                uv.append([((q // 5) * 0.55 / 1.5, (q % 5) * 0.9 / 0.75) for q in fs[-1]])
    G["wood"].add(verts, fs, uv, cols)


for side in (-1, 1):
    soffit(Slope(False, side), None)
    soffit(Slope(True, side), BY)
for sx in (-1, 1):   # purlin block under the fox
    beam((sx * (HL - 0.1), 0, 5.32), (sx * (HL + OV + 0.03), 0, 5.36), 0.22, 0.24, bevel=0.03)
beam((BXM, BY + 0.1, 4.66), (BXM, BRY - 0.06, 4.70), 0.2, 0.22, bevel=0.03)

# Ridge beams: the main one sags, the bay's one kicks up to a carved end
rz = lambda x: ZRIDGE - sag(x) + 0.23
n = 16
sweep([(-HL - 0.28 + (2 * HL + 0.56) * i / n, 0, rz(-HL - 0.28 + (2 * HL + 0.56) * i / n)) for i in range(n + 1)], (0.2, 0.24), tint=OAK_L, bevel=0.03, wobble=0.015)
by = [(-0.75, 5.18), (-1.6, 5.22), (-2.4, 5.30), (-3.1, 5.41), (-3.7, 5.55), (-4.15, 5.66), (-4.55, 5.76)]
# The end deepens into a keel that is cut back in a curve, with a carved spiral on both cheeks.
keel = [0.20, 0.21, 0.22, 0.24, 0.36, 0.44, 0.36]
by = [(y, z + 0.11 - k / 2) for (y, z), k in zip(by, keel)]
sweep([(BXM, y, z) for y, z in by], (0.24, 1), tint=OAK_L, bevel=0.03, wobble=0.004,
      taper=lambda k: (0.85 + 0.15 * k, float(np.interp(k * 6, range(7), keel))))
for q in (-1, 1):
    pts = []
    for i in range(19):
        a = i / 18 * 9.0
        r = 0.115 * (1 - i / 21)
        pts.append(V((BXM + q * 0.121, -4.30 + math.cos(a) * r, 5.60 + math.sin(a) * r)))
    pts = [V((BXM + q * 0.117, -3.80, 5.44)), V((BXM + q * 0.119, -4.02, 5.52))] + pts
    sweep(pts, (0.022, 0.022), up=(1, 0, 0), tint=(0.34, 0.28, 0.25), bevel=0.006, wobble=0, caps=False)

# Crossed poles that hold the ridge down, each with a rail (positions measured)
def pole_pair(bay, s, both=True):
    for side in (-1, 1):
        a, al, dn, n_ = surface(bay, side, s, 0.02, 0.2)
        b = surface(bay, side, s + 0.10, 0.27, 0.2)[0]
        d = (a - b).normalized()
        beam(b, a + d * 0.52 + V((0, 0, 0.12)), 0.062, 0.062, up=al, n=3, tint=OAK, bevel=0.02, wobble=0.02)
        r = surface(bay, side, s, 0.19, 0.22)[0]
        beam(r - al * 0.52 + V((0, 0, rng.uniform(-.03, .03))), r + al * 0.52, 0.055, 0.055, n=3, tint=OAK, bevel=0.018, wobble=0.02)


for x in (-3.55, -1.35, 1.35, 3.15):
    pole_pair(False, x)
pole_pair(True, -3.2)


# Fox heads: a carved profile, both cheeks swelling out from a thin edge
def poly_dist(px, pz, poly):
    a = np.array(poly)
    b = np.roll(a, -1, 0)
    d = np.full(px.shape, 1e9)
    inside = np.zeros(px.shape, bool)
    for (x0, y0), (x1, y1) in zip(a, b):
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((px - x0) * ex + (pz - y0) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, np.hypot(px - x0 - t * ex, pz - y0 - t * ey))
        c = (y0 > pz) != (y1 > pz)
        with np.errstate(divide="ignore", invalid="ignore"):
            inside ^= c & (px < (x1 - x0) * (pz - y0) / (y1 - y0) + x0)
    return d, inside


def line_dist(px, pz, line):
    d = np.full(px.shape, 1e9)
    for (x0, y0), (x1, y1) in zip(line, line[1:]):
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((px - x0) * ex + (pz - y0) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, np.hypot(px - x0 - t * ex, pz - y0 - t * ey))
    return d


def smooth_poly(p, it=2):
    p = [np.array(q, float) for q in p]
    for _ in range(it):
        p = [x for a, b in zip(p, p[1:] + p[:1]) for x in (a * 0.75 + b * 0.25, a * 0.25 + b * 0.75)]
    return [tuple(q) for q in p]


# (outward, up) in metres from the gable's ridge point; traced from the left head
FOX = smooth_poly([(0.80, 0.80), (0.79, 0.72), (0.70, 0.67), (0.56, 0.68), (0.44, 0.68), (0.35, 0.59), (0.315, 0.47), (0.38, 0.31), (0.36, 0.14),
                   (0.26, 0.00), (0.12, -0.07), (-0.05, -0.05), (-0.10, 0.16), (-0.14, 0.34), (-0.34, 0.36), (-0.34, 0.60), (-0.16, 0.66),
                   (0.00, 0.80), (0.07, 0.97), (0.16, 1.07), (0.34, 1.11), (0.50, 1.06), (0.60, 0.94), (0.73, 0.865)])
CUTS = [  # carved lines: cheek ruff, mouth, neck fur
    [(0.13, 1.00), (0.05, 0.81), (0.17, 0.85), (0.12, 0.70), (0.23, 0.76), (0.21, 0.63), (0.31, 0.69), (0.36, 0.63)],
    [(0.78, 0.745), (0.62, 0.745), (0.50, 0.75), (0.44, 0.79)],
    [(0.21, 0.56), (0.25, 0.42), (0.23, 0.22), (0.12, 0.06)],
    [(0.10, 0.62), (0.14, 0.46), (0.13, 0.28), (0.04, 0.12)],
    [(-0.02, 0.66), (0.03, 0.50), (0.02, 0.36), (-0.04, 0.26)],
    [(0.31, 0.44), (0.32, 0.30), (0.29, 0.16)],
]
EYE = [(0.49, 0.925), (0.43, 0.945), (0.375, 0.98)]


def fox(sx):
    from scipy.spatial import Delaunay
    h = 0.0175
    X, Z = np.meshgrid(np.arange(-0.5, 0.82, h), np.arange(-0.1, 1.16, h))
    X = X + (np.arange(X.shape[0]) % 2)[:, None] * h / 2
    d, ins = poly_dist(X.ravel(), Z.ravel(), FOX)
    keep = ins & (d > h * 0.6)
    a = np.array(FOX)
    ring_ = []
    for p, q in zip(a, np.roll(a, -1, 0)):
        k = max(1, int(np.hypot(*(q - p)) / h))
        ring_ += [p + (q - p) * i / k for i in range(k)]
    pts = np.concatenate([np.stack([X.ravel()[keep], Z.ravel()[keep]], -1), ring_])
    nb = len(ring_)
    tri = Delaunay(pts).simplices
    c = pts[tri].mean(1)
    tri = tri[poly_dist(c[:, 0], c[:, 1], FOX)[1]]
    x, z = pts.T
    d = poly_dist(x, z, FOX)[0]
    d[-nb:] = 0
    # Half thickness: full at neck and skull, slim along the muzzle.
    full = np.interp(x, [-0.34, -0.1, 0.15, 0.36, 0.50, 0.80], [0.10, 0.13, 0.17, 0.165, 0.105, 0.05])
    th = 0.03 + (full - 0.03) * np.sqrt(np.clip(1 - (1 - np.clip(d / 0.11, 0, 1)) ** 2, 0, 1))
    shade = np.ones(len(x))
    for ln_ in CUTS:
        g_ = np.exp(-(line_dist(x, z, ln_) / 0.019) ** 2)
        th -= 0.034 * g_
        shade -= 0.62 * g_
    # The ruff stands proud of the neck.
    e = np.exp(-(line_dist(x, z, EYE) / 0.026) ** 2)
    th -= 0.02 * e
    shade -= 0.9 * e
    nose = np.exp(-(((x - 0.80) ** 2 + (z - 0.80) ** 2) / 0.045 ** 2))
    shade -= 0.45 * nose
    base = V((sx * (HL + OV - 0.06), 0, ZRIDGE + 0.02))
    shade = np.clip(shade, 0.16, 1)
    for q in (-1, 1):
        vs = [base + V((sx * x[i], q * th[i], z[i])) for i in range(len(x))]
        fs = []
        for t in tri:
            a_, b_, c_ = (vs[i] for i in t)
            n = (b_ - a_).cross(c_ - a_)
            fs.append(tuple(t) if n.y * q > 0 else tuple(t[::-1]))
        G["wood"].add(vs, fs, [[(x[i] / 2.6 + 0.3 * sx, z[i] / 1.9 + 0.2 * q) for i in f] for f in fs],
                      [tinted(CARVED, s) for s in shade])
    rim = list(range(len(x) - nb, len(x)))   # thin edge between the cheeks
    vs = [base + V((sx * x[i], q * th[i], z[i])) for q in (-1, 1) for i in rim]
    fs = [(i, (i + 1) % nb, nb + (i + 1) % nb, nb + i) for i in range(nb)]
    c = sum(vs, V()) / len(vs)
    f0 = fs[0]
    n = (vs[f0[1]] - vs[f0[0]]).cross(vs[f0[3]] - vs[f0[0]])
    if n.dot(vs[f0[0]] - c) < 0:
        fs = [f[::-1] for f in fs]
    G["wood"].add(vs, fs, [[(i % nb * h / 1.1, i // nb * 0.08) for i in f] for f in fs], [CARVED] * len(vs))
    # Ears: hollowed blades, one on each side of the skull
    for q in (-1, 1):
        o = base + V((sx * 0.27, q * 0.085, 1.05))
        tip = base + V((sx * 0.32, q * 0.14, 1.38))
        fwd, bck = o + V((sx * 0.14, q * 0.01, 0.0)), o + V((sx * -0.15, q * 0.0, -0.07))
        out, inn = o + V((sx * 0.0, q * 0.075, 0.02)), o + V((0, q * -0.05, 0.0))
        hollow = o + V((sx * 0.05, q * 0.012, 0.13))
        vs = [tip, fwd, out, bck, inn, hollow]
        fs = [(0, 2, 5), (2, 1, 5), (1, 0, 5), (0, 3, 2), (0, 4, 3), (0, 1, 4)]
        ctr = (tip + fwd + bck + out + inn) / 5
        good = []
        for f in fs:
            n = (vs[f[1]] - vs[f[0]]).cross(vs[f[2]] - vs[f[0]])
            m = sum((vs[i] for i in f), V()) / 3 - (ctr if 5 not in f else ctr - V((sx * 0.1, q * 0.2, 0)))
            good.append(f if n.dot(m) > 0 else f[::-1])
        G["wood"].add(vs, good, [[(vs[i].x, vs[i].z) for i in f] for f in good], [CARVED] * 5 + [tinted(CARVED, 0.4)], smooth=False)


fox(-1)
fox(1)


# Stonework
def course(a, b, z, h, depth, out, wmin, wmax, n=2, moss=0.3, tint=(1, 1, 1), skip=None, bulge=0.0):
    """A row of irregular blocks from a to b (xy)."""
    a, b, o = V((*a, 0)), V((*b, 0)), V((*out, 0))
    ln = (b - a).length
    d = (b - a) / ln
    ws = []
    while sum(ws) < ln - wmin * 0.5:
        ws.append(rng.uniform(wmin, wmax))
    k = ln / sum(ws)
    s = 0
    for w in ws:
        w *= k
        # Now and then two flat stones take the place of one, and joints never line up.
        cut = rng.uniform(0.4, 0.6) if rng.random() < 0.3 else 1
        z0 = z + rng.normal(0, 0.02)
        for zz, hh in ((z0, h * cut * rng.uniform(0.95, 1.1)),) + (((z0 + h * cut, h * (1 - cut) * 1.06),) if cut < 1 else ()):
            c = a + d * (s + w / 2) + o * (bulge * rng.uniform(-0.6, 1.2)) + V((0, 0, zz + hh / 2 - 0.01))
            size = (w * 1.03, depth, hh) if abs(d.x) > 0.5 else (depth, w * 1.03, hh)
            stone(c, size, rng.normal(0, 0.05), n=n, moss=moss, skip=skip, tint=tint, rough=0.10, power=4.2)
        s += w


PO = 0.20     # the plinth stands out this far, measured
back = {(0, -1): "+y", (0, 1): "-y", (-1, 0): "+x", (1, 0): "-x"}


def plinth(a, b, out):
    o = V((*out, 0))
    for k, (z, h) in enumerate(((-0.03, 0.42), (0.38, 0.40))):
        i = 0.36
        d = (V(b) - V(a)).normalized() * i
        course(V(a) + d, V(b) - d, z, h, 0.36, out, 0.22, 0.62, moss=0.42 if k == 0 else 0.3, skip=back[out], bulge=0.03)


def infill(a, b, out, gaps=()):
    """Smaller stones between the plinth and the girt."""
    for z, h in ((ZP - 0.02, 0.29), (ZP + 0.26, 0.29)):
        course(a, b, z, h, 0.14, out, 0.2, 0.6, moss=0.3, skip=back[out], bulge=0.012)


e = PO - 0.18
cx, cy = HL + e, HW + e
for a, b, o in (((-cx, -cy), (BX0 - 0.1, -cy), (0, -1)), ((BX1 + 0.1, -cy), (cx, -cy), (0, -1)), ((cx, cy), (-cx, cy), (0, 1)),
                ((-cx, cy), (-cx, -cy), (-1, 0)), ((cx, -cy), (cx, cy), (1, 0)), ((BX0 - e, BY - e), (BX1 + e, BY - e), (0, -1)),
                ((BX0 - e, -cy), (BX0 - e, BY - e), (-1, 0)), ((BX1 + e, BY - e), (BX1 + e, -cy), (1, 0))):
    plinth(a, b, o)
for x, y in ((-cx, -cy), (cx, -cy), (-cx, cy), (cx, cy), (BX0 - e, BY - e), (BX1 + e, BY - e)):
    for k, (z, h) in enumerate(((-0.03, 0.42), (0.38, 0.42))):
        sx, sy = math.copysign(1, x), math.copysign(1, y)
        w, d = (0.62, 0.52) if k else (0.54, 0.62)
        stone((x - sx * (w / 2 - 0.2), y - sy * (d / 2 - 0.2), z + h / 2), (w, d, h), rng.normal(0, 0.03), n=4, moss=0.45, power=6)
f = HW - 0.02
for a, b, o in (((-HL + 0.2, -f), (BX0, -f), (0, -1)), ((BX1, -f), (HL - 0.2, -f), (0, -1)), ((HL - 0.2, f), (-HL + 0.2, f), (0, 1)),
                ((-HL + 0.02, f - 0.2), (-HL + 0.02, -f + 0.2), (-1, 0)), ((HL - 0.02, -f + 0.2), (HL - 0.02, f - 0.2), (1, 0)),
                ((BX0 + 0.2, BY + 0.03), (DX - 0.7, BY + 0.03), (0, -1)), ((DX + 0.7, BY + 0.03), (BX1 - 0.2, BY + 0.03), (0, -1)),
                ((BX0 + 0.03, -HW), (BX0 + 0.03, BY + 0.2), (-1, 0)), ((BX1 - 0.03, BY + 0.2), (BX1 - 0.03, -HW), (1, 0))):
    infill(a, b, o)
# Mossy earth behind the joints
for a, b, k in (((-HL, -HW), (HL, -HW), 0), ((HL, -HW), (HL, HW), 0), ((HL, HW), (-HL, HW), 0), ((-HL, HW), (-HL, -HW), 0),
                ((BX0, -HW), (BX0, BY), 0), ((BX0, BY), (BX1, BY), 0), ((BX1, BY), (BX1, -HW), 0)):
    a, b = V((*a, 0)), V((*b, 0))
    d = (b - a).normalized()
    o = V((d.y, -d.x, 0))
    n_ = max(2, round((b - a).length / 0.5))
    grid_face("stone", a - d * 0.05 + o * 0.07, (b - a) + d * 0.1, (0, 0, 0.76), n_, 2, 1.1, (0.32, 0.34, 0.2))
    grid_face("stone", a - d * 0.05 + o * 0.07 + V((0, 0, 0.76)), (b - a) + d * 0.1, -o * 0.25, n_, 1, 1.1, (0.4, 0.46, 0.2))
    grid_face("stone", a + o * -0.03 + V((0, 0, 0.76)), (b - a), (0, 0, 0.62), n_, 2, 1.1, (0.38, 0.38, 0.28))

# Chimney: plaster core with stones at the corners, rows thinning out around the bare patch
CXC, CYC, CW, CD = -2.73, -0.30, 0.86, 0.80
for (x, y), du, nrm in (((-1, -1), (1, 0), (0, -1)), ((1, -1), (0, 1), (1, 0)), ((1, 1), (-1, 0), (0, 1)), ((-1, 1), (0, -1), (-1, 0))):
    o = V((CXC + x * CW / 2, CYC + y * CD / 2, 4.6))
    ln = CW if du[0] else CD
    grid_face("plaster", o, V((*du, 0)) * ln, (0, 0, 2.3), 4, 10, 1.6, (0.8, 0.79, 0.76), 0.03)
z = 4.75
row = 0
while z < 6.82:
    h = rng.uniform(0.17, 0.25)
    for sx in (-1, 1):
        for sy in (-1, 1):
            w, d = (0.36, 0.26) if (row + (sx > 0)) % 2 else (0.25, 0.38)
            w *= rng.uniform(0.85, 1.15)
            stone((CXC + sx * (CW / 2 + 0.03 - w / 2 + 0.02), CYC + sy * (CD / 2 + 0.05 - d / 2), z + h / 2), (w, d, h * 1.02), rng.normal(0, 0.05), n=3, moss=0.75 - (z - 4.7) * 0.15)
    for sy, sx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        bare = 5.55 < z < 6.35 and rng.random() < 0.75
        if not bare:
            c = (CXC + sx * (CW / 2 - 0.02) + rng.normal(0, 0.02), CYC + sy * (CD / 2 - 0.02), z + h / 2)
            stone(c, (0.34, 0.16, h) if sy else (0.16, 0.3, h), 0, n=2, moss=0.75 - (z - 4.7) * 0.15)
    z += h
for sx in (-1, 0, 1):
    for sy in (-1, 1):
        stone((CXC + sx * 0.35, CYC + sy * 0.26, 6.97), (0.37, 0.54, 0.25), rng.normal(0, 0.04), n=3, moss=0.35, power=6)
G["iron"].add([V((CXC + a * 0.2, CYC + b * 0.17, 7.105)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], [[(0, 0)] * 4], [(0.02, 0.018, 0.016)] * 4, smooth=False)
for i in range(6):   # loose stones where it meets the straw
    p, *_ = surface(False, -1, CXC - 0.45 + i * 0.18, 0.275 + rng.uniform(-0.012, 0.02), 0.08)
    stone(p, (0.26, 0.2, 0.15), rng.uniform(0, 3), n=2, moss=0.8)

# Porch deck, railings, steps
DY0, DY1 = BY - 0.02, -4.72
n_ = 11
for i in range(n_):
    w = 3.2 / n_
    x = -1.64 + w * (i + 0.5)
    beam((x, DY0, DECK - 0.03), (x + rng.normal(0, .01), DY1 + rng.uniform(-0.05, 0.05), DECK - 0.03 + rng.uniform(-.008, .008)), w - 0.012, 0.06, n=2, tint=tinted((1.12, 1.04, 0.96), rng.uniform(0.85, 1.1)), bevel=0.014)
beam((-1.62, DY1 + 0.08, DECK - 0.16), (1.54, DY1 + 0.08, DECK - 0.16), 0.12, 0.19)
for x in (-1.56, 1.48):
    beam((x, DY0, DECK - 0.16), (x, DY1 + 0.1, DECK - 0.16), 0.12, 0.19)
    beam((x + (0.08 if x < 0 else -0.08), DY1 + 0.10, 0.16), (x + (0.08 if x < 0 else -0.08), DY1 + 0.10, 1.68), 0.2, 0.2, up=(0, 1, 0), n=3, bevel=0.03, tint=OAK_L)
    stone((x + (0.08 if x < 0 else -0.08), DY1 + 0.10, 0.09), (0.40, 0.38, 0.24), 0.1, n=3, moss=0.4)
    beam((x + (0.08 if x < 0 else -0.08), DY1 + 0.2, 1.52), (x + (0.08 if x < 0 else -0.08), BY - 0.1, 1.56), 0.12, 0.13, tint=OAK_L)
    for k in (0.36, 0.7):
        y = DY1 + 0.1 + (BY - DY1 - 0.1) * k
        beam((x + (0.08 if x < 0 else -0.08), y, DECK), (x + (0.08 if x < 0 else -0.08), y, 1.5), 0.085, 0.085, up=(0, 1, 0), n=1, tint=OAK_L)
for z, h, y, d, xs in ((-0.03, 0.30, -5.18, 0.62, (-0.62, 0.12, 0.86)), (0.22, 0.30, -4.93, 0.52, (-0.70, 0.08, 0.80))):
    for i, x in enumerate(xs):
        stone((x, y + rng.uniform(-0.05, 0.03), z + h / 2), (0.78 if i != 1 else 0.8, d, h), rng.normal(0, 0.05), n=4, moss=0.38, power=7, rough=0.06, tint=(1.12, 1.12, 1.1))
for x, y, s in ((-0.75, -5.78, 0.42), (-0.05, -5.98, 0.55), (0.62, -5.80, 0.5), (0.22, -6.45, 0.45), (0.95, -6.30, 0.4), (-0.45, -6.50, 0.36)):
    stone((x, y, 0.005), (s * 1.25, s * 0.85, 0.07), rng.uniform(-0.4, 0.4), n=3, moss=0.1, power=3.2, tint=(1.1, 1.1, 1.08))

# Pot with flowers
lathe((0.98, -3.95, DECK), [(0, 0.11), (0.03, 0.14), (0.14, 0.195), (0.24, 0.185), (0.27, 0.165), (0.29, 0.195), (0.33, 0.195), (0.33, 0.165), (0.28, 0.15)], "stone", (0.86, 0.46, 0.32), seg=16)
for i in range(4):
    a = i * math.pi / 4 + 0.2
    card((0.98, -3.95, DECK + 0.50), (math.cos(a) * 0.56, math.sin(a) * 0.56, 0), (0, 0, 0.5), cell_uv("flowers"))

# Barrels
for x, y in ((2.55, -3.72), (4.45, -2.25)):
    prof = [(0, 0.27), (0.10, 0.31), (0.28, 0.345), (0.46, 0.355), (0.64, 0.345), (0.82, 0.31), (0.92, 0.27), (0.92, 0.235), (0.88, 0.23)]
    seg = 18
    base_n = len(G["wood"].c)
    lathe((x, y, 0), prof, "wood", (1.0, 0.86, 0.74), seg=seg)
    for i in range(len(prof) * seg):   # staves alternate
        c = G["wood"].c[base_n + i]
        G["wood"].c[base_n + i] = tinted(c, 0.78 if i % seg % 2 else 1.06)
    for z0, r0, r1 in ((0.10, 0.316, 0.33), (0.30, 0.353, 0.358), (0.57, 0.358, 0.353), (0.76, 0.33, 0.316)):
        lathe((x, y, z0), [(0, r0 - 0.02), (0.002, r0 + 0.004), (0.058, r1 + 0.004), (0.06, r1 - 0.02)], "iron", (0.13, 0.125, 0.125), seg=seg, caps=False)

# Firewood along the front wall: split logs with their cut ends facing out
def log(c, r, ln, kind):
    """kind: 0 round, 1 half, 2 quarter. Lies along y, cut end at -y."""
    n0 = {0: 9, 1: 6, 2: 4}[kind]
    span = {0: 6.28318, 1: math.pi, 2: math.pi / 2}[kind]
    turn = rng.uniform(0, 6.28)
    pr = [(math.cos(turn + span * i / (n0 - (kind > 0))) * r * rng.uniform(0.9, 1.06), math.sin(turn + span * i / (n0 - (kind > 0))) * r * rng.uniform(0.9, 1.06)) for i in range(n0)]
    if kind:
        pr.append((0, 0))
    mx, mz = sum(p[0] for p in pr) / len(pr), sum(p[1] for p in pr) / len(pr)
    pr = [(a - mx, b - mz) for a, b in pr]
    m = len(pr)
    y0, y1 = c[1] - ln / 2 + rng.uniform(-0.06, 0.03), c[1] + ln / 2
    vs = [V((c[0] + a, y, c[2] + b)) for y in (y0, y1) for a, b in pr]
    ou, ov = rng.random(2)
    tint = [tinted((0.78, 0.66, 0.56), rng.uniform(0.8, 1.1)) if not kind or i < n0 - 1 else (1.45, 1.2, 0.96) for i in range(m)]
    for i in range(m):
        k = (i + 1) % m
        q = [vs[i], vs[k], vs[m + k], vs[m + i]]
        G["wood"].add(q, [(3, 2, 1, 0)], [[(ou + ln / 1.5, ov + i * .1), (ou + ln / 1.5, ov + i * .1 + .1), (ou, ov + i * .1 + .1), (ou, ov + i * .1)]], [tint[i]] * 4, smooth=False)
    x0, y_ = CELL["log"]
    cu, cv = {0: (0, 0)}.get(kind, (mx / r, mz / r))
    uv = [((x0 + 128 + 118 * (a / r + cu)) / 1024, 1 - (y_ + 128 - 118 * (b / r + cv)) / 1024) for a, b in pr]
    uv = [(min(max(u, (x0 + 4) / 1024), (x0 + 252) / 1024), min(max(v_, 1 - (y_ + 252) / 1024), 1 - (y_ + 4) / 1024)) for u, v_ in uv]
    k = rng.uniform(0.85, 1.12)
    G["cards"].add(vs[:m], [tuple(range(m))], [uv], [(k, k * .97, k * .93)] * m, smooth=False)


z, r = 0.115, 0.115
for rowi, cnt in enumerate((8, 7, 6, 4)):
    x0 = -3.28 + rowi * 0.12
    for i in range(cnt):
        log((x0 + i * 0.215 + rng.normal(0, 0.012), -2.98 + rng.normal(0, 0.02), z), r * rng.uniform(0.95, 1.12), 0.62, rng.choice([0, 1, 1, 2]))
    z += 0.178
beam((-3.45, -3.2, 0), (-3.45, -3.2, 0.44), 0.075, 0.075, up=(0, 1, 0), n=2, tint=OAK_L)
beam((-1.62, -3.2, 0), (-1.62, -3.2, 0.40), 0.075, 0.075, up=(0, 1, 0), n=2, tint=OAK_L)

# Moss on the roofs: overlapping cut-outs, thick along the ridge and below the chimney
def moss_patch(bay, side, s, t, r, count, off=0.15):
    ln = Slope(bay, side).length()
    for i in range(int(count * 1.7)):
        a, q = rng.uniform(0, 6.28), rng.uniform(0, 1) ** 0.7 * r
        tt = min(max(t + math.sin(a) * q / ln, 0.0), 0.97)
        p, al, dn, n = surface(bay, side, s + math.cos(a) * q, tt, off - 0.01 + rng.uniform(0, 0.05))
        if hidden(bay, p, 0.0):
            continue
        w = rng.uniform(0.15, 0.32)
        b = rng.uniform(0, 6.28)
        r_, u_ = al * math.cos(b) + dn * math.sin(b), dn * math.cos(b) - al * math.sin(b)
        k = rng.uniform(0.75, 1.12)
        card(p, (r_ + n * rng.normal(0, .12)) * w, (u_ + n * rng.normal(0, .12)) * w, cell_uv(rng.choice(["moss1", "moss2"])), (k, k, k * 0.95))


for x, r, c in ((-3.5, .3, 9), (-1.0, .35, 12), (0.1, .5, 18), (0.9, .35, 10), (1.9, .55, 22), (2.7, .4, 14), (3.4, .25, 6)):
    for side in (-1, 1):
        moss_patch(False, side, x, 0.05, r, c)
moss_patch(False, -1, CXC + 0.1, 0.36, 0.45, 26)
moss_patch(False, -1, CXC + 0.65, 0.46, 0.4, 22)
moss_patch(False, -1, CXC + 0.95, 0.60, 0.25, 9)
moss_patch(False, -1, CXC - 0.5, 0.25, 0.25, 8)
moss_patch(False, 1, 1.0, 0.5, 0.5, 16)
moss_patch(True, -1, -2.9, 0.06, 0.4, 14)
moss_patch(True, 1, -2.6, 0.06, 0.4, 12)
for x in np.arange(-3.6, 3.7, 0.33):      # tufts on the ridge beam
    if nz((x, 0, 0), 1.1, 12) > -0.05:
        for k in range(2):
            c, s = math.cos(k * 1.5 + x), math.sin(k * 1.5 + x)
            card((x, rng.normal(0, 0.05), rz(x) + 0.13), (0.3 * c, 0.3 * s, 0.03), (-0.22 * s, 0.22 * c, 0.02), cell_uv("moss1"), (0.95, 0.95, 0.9))

# Autumn leaves, drifted into the valley left of the bay
LEAF = [(0.86, 0.30, 0.10), (0.80, 0.18, 0.08), (0.95, 0.52, 0.12), (0.98, 0.70, 0.18), (0.62, 0.12, 0.07), (0.90, 0.40, 0.10)]


def leaf(p, al, dn, n, size):
    b = rng.uniform(0, 6.28)
    r_, u_ = al * math.cos(b) + dn * math.sin(b), dn * math.cos(b) - al * math.sin(b)
    c = LEAF[rng.integers(len(LEAF))]
    card(p, (r_ + n * rng.normal(0, .22)) * size, (u_ + n * rng.normal(0, .22)) * size, cell_uv(rng.choice(["leaf1", "leaf2"])), tinted(c, rng.uniform(0.85, 1.1)), bend=n * 0.045)


def roof_leaf(bay, side, s, t, off=0.19):
    p, al, dn, n = surface(bay, side, s, min(max(t, .03), .98), off + rng.uniform(0, 0.03))
    if not hidden(bay, p, 0.0):
        leaf(p, al, dn, n, rng.uniform(0.17, 0.27))


for c_s, c_t, sp, cnt in ((-3.0, .62, .28, 9), (-2.3, .52, .35, 10), (-3.3, .84, .3, 9), (-2.4, .82, .3, 7), (-1.5, .45, .3, 7), (2.4, .45, .3, 6), (3.0, .75, .35, 12), (2.7, .3, .3, 4)):
    for _ in range(cnt):
        roof_leaf(False, -1, c_s + rng.normal(0, sp), c_t + rng.normal(0, 0.07))
for _ in range(95):                      # valley
    t = rng.uniform(0.32, 0.95)
    zt_ = Slope(False, -1).base(-1.0, t)
    xv = BXM - BHALF * min(max((ZBR - zt_.z) / (ZBR - ZBE), 0), 1)
    roof_leaf(False, -1, xv - abs(rng.normal(0, 0.24)) + 0.05, t, 0.21)
    if rng.random() < 0.6:
        roof_leaf(True, -1, zt_.y - abs(rng.normal(0, 0.22)), (BXM - xv) / BHALF - rng.uniform(-0.02, 0.16), 0.2)
for _ in range(12):
    roof_leaf(True, -1, rng.uniform(-3.9, -2.4), rng.uniform(0.25, 0.9))
for _ in range(10):
    roof_leaf(True, 1, rng.uniform(-3.9, -1.8), rng.uniform(0.25, 0.9))
for _ in range(26):
    roof_leaf(False, 1, rng.uniform(-3.9, 3.9), rng.uniform(0.2, 0.95))
X_, Y_, Z_ = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
for x, y, sp, cnt in ((2.75, -4.35, .22, 6), (-1.9, -3.5, .3, 5), (0.7, -5.9, .5, 5), (-4.3, -1.2, .4, 5), (1.7, -5.1, .3, 3)):
    for _ in range(cnt):
        leaf(V((x + rng.normal(0, sp), y + rng.normal(0, sp), 0.035 + rng.uniform(0, .02))), X_, Y_, Z_, rng.uniform(0.15, 0.22))

# Grass where the stone meets the ground
def tuft(x, y, s):
    a = rng.uniform(0, 3.14)
    for k in range(2):
        b = a + k * 1.57
        q = rng.uniform(0.8, 1.05)
        card((x, y, s * 0.42), (math.cos(b) * s, math.sin(b) * s, 0), (0, 0, s), cell_uv("grass"), (q, q, q))


for x, y in ((-1.95, -2.62), (-1.72, -3.75), (-1.35, -4.95), (-1.1, -5.35), (-4.12, -2.6), (-4.15, 0.4), (-4.1, 1.7), (-3.2, 2.6), (-0.6, 2.6), (1.8, 2.6), (3.9, 2.5), (4.1, 0.6), (4.05, -1.4), (3.2, -2.6), (1.72, -3.3), (1.75, -4.9), (1.35, -5.4), (-4.1, -1.2)):
    for _ in range(2):
        tuft(x + rng.normal(0, 0.09), y + rng.normal(0, 0.06), rng.uniform(0.2, 0.38))

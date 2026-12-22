"""Step 3: UVs, painted stone and ice, normal map and glow.

    python surface.py <work dir> [texture size]

Reads wolf.npz, writes surface.npz and the maps base.jpg, normal.jpg, glow.jpg and
rough.jpg. Every texel is painted from its position, the stone it belongs to and its
place on its scale or crystal. The colours were sampled from the concept sheet.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape, dress
from dress import BODY, SCALE, ICE, TOOTH, EYE, ss, unit, masks
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from scipy.spatial import cKDTree
from PIL import Image

work = sys.argv[1]
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
d = np.load(work + "/wolf.npz")
v, f, uvw, kind, tone, icy, part = (d[k] for k in ("v", "f", "uvw", "kind", "tone", "icy", "part"))

rng = np.random.default_rng(5)
NOISE = gaussian_filter(rng.standard_normal((96, 96, 96)), 1.0, mode="wrap")
NOISE /= NOISE.std()


def noise(p, freq):
    return map_coordinates(NOISE, (p * freq).T, order=1, mode="grid-wrap")


def fbm(p, freq):
    return .55 * noise(p, freq) + .30 * noise(p + 3.1, freq * 2.1) + .15 * noise(p + 7.7, freq * 4.3)


C = {k: np.array(c) / 255.0 for k, c in dict(
    stone=(70, 67, 71), dark=(30, 28, 32), warm=(82, 64, 58), pale=(120, 117, 121), frost=(98, 134, 152),
    rime=(150, 186, 202), deep=(30, 104, 130), ice=(84, 170, 192), light=(166, 224, 234), white=(228, 248, 252),
    nose=(24, 22, 26), gum=(46, 120, 150), tooth=(196, 226, 232)).items()}

# ---- unwrap ---------------------------------------------------------------------------
import xatlas
flat = np.isin(kind[f[:, 0]], (SCALE, ICE))
atlas = xatlas.Atlas()
atlas.add_mesh(v, f.astype(np.uint32))
co = xatlas.ChartOptions()
co.max_cost, co.normal_seam_weight = 4.0, 1.0
po = xatlas.PackOptions()
po.resolution, po.padding, po.bilinear = 1024, 2, True
atlas.generate(co, po)
vmap, tri, uv = atlas[0]
print("charts", atlas.chart_count, "fill", round(atlas.utilization, 3), "size", atlas.width, atlas.height)
uv = uv.astype(np.float64)
assert (vmap[tri] == f).all()

P = v[vmap].astype(np.float64)
fn = unit(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]).astype(np.float64))
sm = dress.normals(v.astype(np.float64), f)[vmap]
# corners: smooth on the body, one normal per face on scales and crystals
corner_n = np.where(flat[:, None, None], fn[:, None], sm[tri])

# ---- rasterise --------------------------------------------------------------------------
S = SIZE
face_id = np.full((S, S), -1, np.int32)
bary = np.zeros((S, S, 3), np.float32)
T = uv[tri] * [S, S]
for k, t in enumerate(T):
    lo = np.maximum(np.floor(t.min(0)).astype(int) - 1, 0)
    hi = np.minimum(np.ceil(t.max(0)).astype(int) + 1, S - 1)
    a, b, c = t
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9:
        continue
    X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    dx, dy = X + .5 - a[0], Y + .5 - a[1]
    w1 = (dx * (c[1] - a[1]) - (c[0] - a[0]) * dy) / det
    w2 = ((b[0] - a[0]) * dy - dx * (b[1] - a[1])) / det
    w = np.stack([1 - w1 - w2, w1, w2], -1)
    m = w.min(-1)
    ins = (m > -1e-4) | ((m > -.06) & (face_id[Y, X] < 0))
    face_id[Y[ins], X[ins]], bary[Y[ins], X[ins]] = k, w[ins]
hit = face_id >= 0
F, B = face_id[hit], bary[hit].astype(np.float64)
mix = lambda q: np.einsum("ij,ij...->i...", B, q[F])
p = mix(P[tri])
n = unit(mix(corner_n))
u = mix(uvw[f].astype(np.float64))
K, TN, IC, PT = kind[f[F, 0]], tone[f[F, 0]].astype(float), icy[f[F, 0]].astype(float), part[f[F, 0]]

# distance of each texel to the edges of its own flat face, in metres, for worn edges
tp = v[f].astype(np.float64)
area2 = np.linalg.norm(np.cross(tp[:, 1] - tp[:, 0], tp[:, 2] - tp[:, 0]), axis=1)
elen = np.stack([np.linalg.norm(tp[:, (i + 1) % 3] - tp[:, (i + 2) % 3], axis=1) for i in range(3)], 1)
height = area2[:, None] / np.maximum(elen, 1e-9)
# only real creases count, not the diagonals of flat faces
pairs = {}
for k, t in enumerate(f):
    for i in range(3):
        pairs.setdefault(tuple(sorted((t[(i + 1) % 3], t[(i + 2) % 3]))), []).append((k, i))
crease = np.ones((len(f), 3), bool)
for g in pairs.values():
    if len(g) == 2 and fn[g[0][0]] @ fn[g[1][0]] > np.cos(np.radians(24)):
        for k, i in g:
            crease[k, i] = False
edge = np.where(crease[F], np.maximum(B, 0) * height[F], 1).min(1)

# ---- paint ------------------------------------------------------------------------------
M = np.array([-1, 1, 1.0])
left = p[:, 0] < 0
q = p * np.where(left[:, None], M, 1)                      # the art's two sides match
qn = n * np.where(left[:, None], M, 1)
x, fw, z = q.T
big, mid, fine = fbm(p, 9), fbm(p, 34), fbm(p, 130)
col = np.zeros((len(p), 3))
glow = np.zeros(len(p))
rough = np.full(len(p), .82)


def lay(c, m):
    global col
    c = C[c] if isinstance(c, str) else c
    col = col + (c - col) * np.clip(m, 0, 1)[:, None]


# how far the frost has crept: paws, breast, cheeks, tail tip
tp_, _, _ = dress.along_tail(q)
tail = (fw < -.44) & (x < .16) & ((z > .60) | (fw < -.52)) & (z > .16)
frost = .95 * ss(.36, .05, z + .05 * big) * ~tail
frost = np.maximum(frost, .75 * ss(.66, .50, z + .03 * big) * ss(.30, .40, fw) * (x < .16))
frost = np.maximum(frost, .85 * ss(.62, .88, tp_ + .05 * big) * tail)
frost = np.maximum(frost, .80 * ss(.915, .850, z + .012 * mid + .25 * np.maximum(.82 - fw, 0)) * ss(.70, .76, fw))

# body and scales: grey-brown stone
st = K <= SCALE
stone = cKDTree(d["sc"] * dress.TALL)
_, near = stone.query(q * dress.TALL)
tn = np.where(K == BODY, d["stone"][near], TN)
lay("stone", st)
lay("warm", st * .50 * ss(.45, 1.0, tn + .20 * big))
lay("pale", st * .30 * ss(.40, .0, tn + .15 * big))
lay("dark", st * .45 * ss(.2, 1.4, mid + .4 * big))
lay("pale", st * .35 * ss(.4, 1.6, -mid + .5 * fine))
frost = np.where(K == SCALE, np.clip(np.maximum(IC, frost * .8), 0, 1), frost)
lay("frost", st * frost * (.72 + .22 * mid))
lay("rime", st * frost * .55 * ss(.2, 1.3, fine + .5 * mid))

# joints between the stones, with the art's rust and here and there cold light
s_ = K == BODY
sc, sn1 = d["sc"], d["ssize"]
warp = .006 * np.sin(q[:, [1, 2, 0]] * 55 + 1.7 * q[:, [2, 0, 1]] * 37)
dd, ii = stone.query((q + warp * .5) * dress.TALL, k=2)
gap = np.linalg.norm((sc[ii[:, 1]] - sc[ii[:, 0]]) * dress.TALL, axis=1)
joint = (dd[:, 1] ** 2 - dd[:, 0] ** 2) / (2 * np.maximum(gap, 1e-6))
k = np.minimum(dress.facet_strength(q) * 1.5, 1) * s_ * ss(.12, .34, z) * (1 - .75 * ss(.70, .80, fw))
lay("warm", k * .55 * ss(.014, .003, joint + .004 * mid) * (1 - frost))
lay("dark", k * .92 * ss(.0065, .0015, joint + .001 * fine))
lay("pale", k * .55 * ss(.0035, .0010, abs(joint - .0095)) * ss(-.6, .8, mid))
# each stone has two faces that meet in a worn, pale ridge
pa, pb = [((sc[ii[:, 0]] - q) * d[k_][ii[:, 0]]).sum(1) for k_ in ("sn1", "sn2")]
lay("pale", k * .50 * ss(.0030, .0005, abs(pa - pb) + .0008 * mid) * ss(.004, .012, joint))
lay("pale", k * .26 * (pa < pb))
lay("dark", k * .22 * (pa >= pb))
flank = ss(.10, .03, abs(z - (.735 - .20 * (fw + .05)) + .03 * mid)) * ss(-.24, -.14, fw) * ss(.26, .16, fw) * ss(.08, .12, x) * s_
lay("ice", flank * .85 * ss(.012, .002, joint))
lay("frost", flank * .55 * ss(.0, 1.2, mid + .4 * fine))
glow += .35 * flank * ss(.006, .001, joint)

# scales: dark at the root, chipped pale rim, frosted tip where icy
s_ = K == SCALE
lay("dark", s_ * .85 * ss(.42, .12, u[:, 0]) * (1 - .4 * IC))
rim = ss(.80, .97, abs(u[:, 1]) + .10 * mid) * ss(.05, .3, u[:, 0]) + ss(.84, .97, u[:, 0] + .05 * mid)
lay("pale", s_ * .85 * np.clip(rim, 0, 1) * (1 - IC))
lay("light", s_ * .75 * np.clip(rim, 0, 1) * IC)
lay("rime", s_ * IC * .7 * ss(.45, .95, u[:, 0] + .1 * mid))
lay("pale", s_ * .35 * ss(.0030, .0008, edge + .0008 * fine) * (1 - .6 * IC))
lay("light", s_ * .45 * ss(.0035, .0008, edge) * IC)

shade = rng.random(len(f))[F]                              # chipped faces: some catch the light, some do not
lay("pale", s_ * .46 * ss(.4, 1, shade) * (1 - .5 * IC))
lay("rime", s_ * .40 * ss(.5, 1, shade) * IC)
lay("dark", s_ * .34 * ss(.5, 0, shade) * (1 - .3 * IC))

# head
face = ss(-.02, .04, masks(q, qn)["face"]) * (K == BODY)
muzzle = face * ss(.80, .86, fw)
lay("pale", muzzle * .30)
lay(np.array([.33, .345, .38]), face * .80 * ss(.75, .81, fw) * ss(.935, .900, z))
lay("frost", face * .40 * ss(.75, .81, fw) * ss(.900, .850, z + .010 * mid))
lay("rime", face * .16 * ss(.78, .84, fw) * ss(.875, .840, z) * ss(-.3, 1, mid))
lay("dark", face * .75 * ss(.050, .020, np.linalg.norm((q - shape.EYE - [.004, .010, 0]) * [1, 1, 1.5], axis=1)))
ears = masks(q, qn)["ear"] & (K == BODY)
inner = ears * ss(.35, .75, qn @ np.array([.45, .89, 0]))
lay("dark", inner * .85)
lay("pale", ears * .4 * (1 - inner) * ss(-.3, .9, mid))
lay("nose", (K == BODY) * ss(.034, .027, np.linalg.norm((q - shape.NOSE - [0, .004, .002]) * [.88, 1, 1.05], axis=1)))
rough = np.where((K == BODY) & (np.linalg.norm(q - shape.NOSE, axis=1) < .036), .38, rough)
# the mouth is lit from inside
hinge = shape.JAW
ang = np.degrees(np.arctan2(z - hinge[2], fw - hinge[1]))
lipz = np.interp(fw, *shape.LIP)
wide = np.interp(fw, [.74, .80, .85, .92], [.074, .064, .052, .034])
roof = (fw > .755) * (fw < .915) * (z > .80) * (x < wide) * np.maximum(ss(-.45, -.8, qn[:, 2]) * ss(.006, .0, z - lipz), (x < wide * .80) * (qn[:, 2] < -.1) * (z < lipz + .045))
floor = (fw > .745) * (fw < .87) * (qn[:, 2] * .8 + qn[:, 1] * .55 > .55) * (x < wide * .72) * (z < .83) * (z > .70)
throat = (fw > .74) * (fw < .80) * (x < .045) * (z < .85) * (z > .775)
mouth = np.clip(roof + floor + throat, 0, 1) * (K == BODY)
lay("deep", mouth * .9)
lay("ice", mouth * .55 * ss(.0, 1.3, mid + .5 * fine))
glow += mouth * (.07 + .32 * ss(.84, .76, fw))
lay("dark", (K == BODY) * .6 * (fw > .77) * ss(.007, .002, abs(z - lipz)) * (qn[:, 0] > .1))

b_ = K == BODY
dist, idx = cKDTree(d["hv"]).query(p[b_], k=4, workers=-1)
w = 1 / np.maximum(dist, 1e-4)
hollow = np.zeros(len(p))
hollow[b_] = (d["hollow"][idx] * w).sum(1) / w.sum(1)
skin_ = b_ & (mouth < .3) & (np.linalg.norm(q - shape.NOSE, axis=1) > .036)
lay("dark", skin_ * .80 * ss(.0003, .0018, hollow))
lay("pale", skin_ * .40 * ss(.0003, .0016, -hollow) * (1 - frost) * (z > .2))
lay("rime", skin_ * .32 * ss(.0003, .0016, -hollow) * np.maximum(frost, .5 * face) * ~ears)

# ice
s_ = K == ICE
facet = rng.random(len(f))[F]                              # each face catches the light differently
t = np.clip(u[:, 0] + .10 * mid + .05 * big, 0, 1)
lay("deep", s_)
lay("ice", s_ * (.45 + .45 * facet) * ss(.05, .55, t))
lay("light", s_ * (.35 + .55 * facet) * ss(.45, 1.0, t))
streak = noise(np.stack([u[:, 1] * 3 + 9 * TN, u[:, 0] * 1.1, PT * .37], 1), 5)
lay("light", s_ * .40 * ss(.5, 1.7, streak + .3 * fine))
lay("deep", s_ * .35 * ss(.5, 1.7, -streak + .3 * mid))
lay("white", s_ * .85 * ss(.0040, .0010, edge + .0010 * mid))
lay("white", s_ * .55 * ss(.88, 1.0, u[:, 0]))
glow = np.where(s_, .16 + .30 * ss(.75, .30, u[:, 0]) * (1 - ss(0, .012, .004 - edge)) * (.4 + .6 * facet), glow)
rough = np.where(s_, .26 + .12 * ss(-.5, 1, mid), rough)

s_ = K == TOOTH
claw = s_ & (z < .12)
lay("tooth", s_)
lay("ice", (s_ & ~claw) * .55 * ss(.5, 0, u[:, 0]))
lay("frost", claw * ss(.55, 0, u[:, 0]))
lay("light", claw * .5 * ss(.4, .9, u[:, 0]))
glow = np.where(s_ & ~claw, .12, glow)
rough = np.where(s_, .35, rough)

s_ = K == EYE
r = np.hypot(u[:, 0], u[:, 1])
lay("ice", s_)
lay("deep", s_ * ss(.60, 1.0, r))
lay("white", s_ * ss(.40, .10, r))
glow = np.where(s_, .80 - .68 * ss(.15, .85, r), glow)
rough = np.where(s_ | (mouth > .5), .3, rough)

# ---- normals ------------------------------------------------------------------------------
hv, hn = d["hv"], d["hn"].astype(np.float64)
want = n.copy()
hi_n = unit((hn[idx] * w[..., None]).sum(1))
ok = (hi_n * n[b_]).sum(1, keepdims=True) > .1
want[b_] = np.where(ok, hi_n, n[b_])


def grain(p):
    leg = ss(.42, .25, p[:, 2])                            # sinews on the lower legs
    return leg * noise(p * [1, 1, .10], 48) * .0016 + fbm(p, 60) * .0011 + fbm(p, 210) * .00035


amount = np.select([K == EYE, K == ICE, K == TOOTH], [0, .35, .15], 1.0) * np.where(mouth > .5, .3, 1)
e = 1e-3
g0 = grain(p)
grad = np.stack([(grain(p + e * a) - g0) / e for a in np.eye(3)], 1) * amount[:, None]
want = unit(want - (grad - want * (grad * want).sum(1, keepdims=True)))
e1, e2 = P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]
d1, d2 = uv[tri[:, 1]] - uv[tri[:, 0]], uv[tri[:, 2]] - uv[tri[:, 0]]
det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
det = np.where(abs(det) < 1e-12, 1e-12, det)[:, None]
tan = (e1 * d2[:, [1]] - e2 * d1[:, [1]]) / det
bit = (e2 * d1[:, [0]] - e1 * d2[:, [0]]) / det
Tn = unit(tan[F] - n * (tan[F] * n).sum(1, keepdims=True))
Bn = np.cross(n, Tn) * np.sign((np.cross(n, Tn) * bit[F]).sum(1, keepdims=True))
nm = np.stack([(want * Tn).sum(1), (want * Bn).sum(1), np.maximum((want * n).sum(1), .05)], 1)
nm = unit(nm) * [1, -1, 1]                                 # v runs down the image, glTF wants green up

# ---- shade in the cracks: rays from every corner, then spread over the texture ---------------
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bvh = BVHTree.FromPolygons(v.tolist(), f.tolist())
dirs = unit(rng.standard_normal((40, 3)))


def open_sky(pt, nn, reach=.16):
    w = dirs * np.where(dirs @ nn < 0, -1, 1)[:, None] + nn * .25
    o = Vector(pt + nn * .003)
    return np.mean([1.0 if (h := bvh.ray_cast(o, Vector(q_), reach)[3]) is None else (h / reach) * .6 for q_ in w])


keyed, back = np.unique(np.round(np.concatenate([P[tri].reshape(-1, 3), corner_n.reshape(-1, 3)], 1), 4), axis=0, return_inverse=True)
ao = np.array([open_sky(a[:3], unit(a[3:])) for a in keyed])[back.ravel()].reshape(-1, 3)
centre = np.array([open_sky(a, b) for a, b in zip(P[tri].mean(1), unit(corner_n.mean(1)))])
bump = 27 * np.prod(np.clip(B, 0, 1), 1)
occ = np.einsum("ij,ij->i", B, ao[F]) * (1 - bump) + centre[F] * bump
occ = np.clip(.42 + .72 * occ, 0, 1)
occ = np.where((K == EYE) | (mouth > .5), 1, occ)
occ = np.where(K == ICE, .5 + .5 * occ, occ)
# the game's shadows are deep and its light is warm: lift the stone and take out some brown
rock = (K <= SCALE) & (mouth < .3)
grey = col.mean(1, keepdims=True) * np.array([.985, .995, 1.02])
lift = (col + (grey - col) * .20 * (1 - np.clip(frost, 0, 1))[:, None])
lift = np.where(lift > .10, 1.12 * np.maximum(lift, 1e-4) ** .84, lift * (1.12 * .10 ** .84 / .10))
cold = np.maximum(frost, np.maximum(.75 * face * ss(.75, .81, fw), IC * (K == SCALE)))[:, None]
lift = lift * (1 - cold * [.11, .03, -.01])
col = np.where(rock[:, None], lift, col)
col = np.clip(col * (1 + .10 * fine[:, None]), 0, 1) * occ[:, None]

fill = distance_transform_edt(~hit, return_distances=False, return_indices=True)


def save(name, values, size=None, q=88):
    a = np.zeros((S, S, values.shape[1]), np.float32)
    a[hit] = values
    a = a[fill[0], fill[1]]
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))       # row 0 is v = 0
    if size:
        im = im.resize((size, size), Image.BOX)
    im.save(f"{work}/{name}.jpg", quality=q, subsampling=0)


save("base", col)
save("normal", nm * .5 + .5, q=90)
gc = np.where((K == EYE)[:, None], np.array([.42, .88, 1.0]), np.array([.12, .64, .80]))
save("glow", gc * np.clip(glow, 0, 1)[:, None], S // 2)
save("rough", np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], 1), S // 2)
np.savez(work + "/surface.npz", v=P.astype(np.float32), f=tri.astype(np.int32), uv=uv.astype(np.float32),
         n=corner_n.astype(np.float32), src=vmap.astype(np.int32), kind=kind[vmap], part=part[vmap], base=d["base"][vmap])
print("texture coverage", hit.mean().round(3))

# Clean the TripoSR mesh, unwrap it, and bake a texture by projecting the
# front, side and back reference views onto it (with visibility checks).
import sys, numpy as np, trimesh, xatlas
from PIL import Image
from scipy.spatial import cKDTree

SRC, OUT, FACES, T = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
H = 1.45

m = trimesh.load(SRC, force="mesh")
parts = m.split(only_watertight=False)
m = max(parts, key=lambda p: len(p.faces))
if m.volume < 0:
    m.invert()
trimesh.smoothing.filter_taubin(m, iterations=8)
m = m.simplify_quadric_decimation(face_count=FACES)
m.remove_unreferenced_vertices()
V, F, N = m.vertices, m.faces, m.vertex_normals
print("mesh", len(V), "verts", len(F), "faces")

vmap, idx, uv = xatlas.parametrize(V, F)
V2, N2 = V[vmap], N[vmap]

# Rasterise triangles in UV space -> per-texel position and normal.
pos = np.zeros((T, T, 3), np.float32)
nor = np.zeros((T, T, 3), np.float32)
used = np.zeros((T, T), bool)
P = np.stack([uv[:, 0] * T, (1 - uv[:, 1]) * T], 1)
for tri in idx:
    a, b, c = P[tri]
    x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
    x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, T - 1), min(y1, T - 1)
    if x1 < x0 or y1 < y0:
        continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(d) < 1e-12:
        continue
    l0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
    l1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
    l2 = 1 - l0 - l1
    ins = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
    if not ins.any():
        continue
    L = np.stack([l0[ins], l1[ins], l2[ins]], 1)
    yy, xx = (ys[ins] - 0.5).astype(int), (xs[ins] - 0.5).astype(int)
    pos[yy, xx] = L @ V2[tri]
    nn = L @ N2[tri]
    nor[yy, xx] = nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9)
    used[yy, xx] = True

tp, tn = pos[used], nor[used]
print("texels", len(tp))

def load(name):
    a = np.asarray(Image.open(f"/home/user/work/out/{name}-rgba.png").convert("RGBA")).astype(np.float32) / 255
    return a

def align(img, coord_vert, coord_axis, ycoord):
    alpha = img[:, :, 3] > 0.5
    rows = np.where(alpha.any(1))[0]
    top, bot = rows[0], rows[-1]
    s = (bot - top) / H
    band = (ycoord > 0.55) & (ycoord < 1.05)
    r0, r1 = int(bot - 1.05 * s), int(bot - 0.55 * s)
    cols = np.where(alpha[r0:r1])[1]
    return s, bot, cols.mean(), coord_axis[band].mean()

views = []
front, side, back = load("front"), load("side"), load("back")
# (image, horizontal coord function, depth function, view dir)
specs = [
    (front, lambda p: p[:, 0], lambda p: p[:, 2], np.array([0, 0, 1.0])),
    # The sheet's back view is drawn mirrored relative to its front view.
    (back, lambda p: p[:, 0], lambda p: -p[:, 2], np.array([0, 0, -1.0])),
    (side, lambda p: p[:, 2], lambda p: -p[:, 0], np.array([-1.0, 0, 0])),
    (side, lambda p: p[:, 2], lambda p: p[:, 0], np.array([1.0, 0, 0])),
]
acc = np.zeros((len(tp), 3))
wsum = np.zeros(len(tp))
for img, hfun, dfun, vd in specs:
    h, w = img.shape[:2]
    s, bot, cimg, cmod = align(img, None, hfun(V), V[:, 1])
    px = cimg + (hfun(tp) - cmod) * s
    py = bot - tp[:, 1] * s
    ix, iy = np.clip(px.astype(int), 0, w - 1), np.clip(py.astype(int), 0, h - 1)
    depth = dfun(tp)
    zbuf = np.full((h, w), -1e9)
    np.maximum.at(zbuf, (iy, ix), depth)
    # Fill pin-holes in the depth buffer.
    for _ in range(2):
        z2 = zbuf.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                z2 = np.maximum(z2, np.roll(np.roll(zbuf, dy, 0), dx, 1))
        zbuf = z2
    vis = depth >= zbuf[iy, ix] - 0.025
    a = img[iy, ix, 3]
    facing = np.clip(tn @ vd, 0, 1)
    wgt = facing ** 3 * vis * (a > 0.6)
    acc += img[iy, ix, :3] * wgt[:, None]
    wsum += wgt
    print("view", vd, "scale", round(s, 1), "visible", int(vis.sum()))

col = np.zeros((len(tp), 3))
ok = wsum > 1e-3
col[ok] = acc[ok] / wsum[ok, None]
if (~ok).any():
    tree = cKDTree(tp[ok])
    _, nearest = tree.query(tp[~ok])
    col[~ok] = col[ok][nearest]
print("unseen texels filled", int((~ok).sum()))

tex = np.zeros((T, T, 3), np.float32)
tex[used] = col
# Pad UV islands so mip-mapping does not bleed background in.
filled = used.copy()
for _ in range(8):
    grow = np.zeros_like(tex); cnt = np.zeros((T, T))
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        sh = np.roll(np.roll(filled, dy, 0), dx, 1)
        grow += np.roll(np.roll(tex, dy, 0), dx, 1) * sh[..., None]
        cnt += sh
    new = (~filled) & (cnt > 0)
    tex[new] = grow[new] / cnt[new, None]
    filled |= new

image = Image.fromarray((np.clip(tex, 0, 1) * 255).astype(np.uint8))
image.save(OUT.replace(".glb", "-tex.png"))
mat = trimesh.visual.material.PBRMaterial(baseColorTexture=image, metallicFactor=0.0, roughnessFactor=0.9)
out = trimesh.Trimesh(V2, idx, vertex_normals=N2, visual=trimesh.visual.TextureVisuals(uv=uv, material=mat), process=False)
out.export(OUT)
print("saved", OUT)

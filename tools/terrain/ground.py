"""Tiling ground textures (2 m square): autumn moss built from real blades and seen from above, and pebbled dirt.
usage: ground.py workdir [resolution]  ->  grass_color, dirt_color, ground_normal (R G = grass x y, B A = dirt x y)"""
import sys
import bpy
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

W, RES = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1024
SIZE = 2.0
rng = np.random.default_rng(3)
srgb = lambda h: (np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255) ** 2.2


def tiled(sigma, seed, n=RES):
    """Smooth random picture that repeats, blurred by `sigma` metres, scaled to unit deviation."""
    a = np.random.default_rng(seed).normal(0, 1, (n, n)).astype(np.float32)
    a = gaussian_filter(a, sigma / SIZE * n, mode="wrap")
    return (a - a.mean()) / a.std()


def normal_xy(h, strength=1.0):
    px = SIZE / RES
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px) * strength
    l = np.sqrt(gx * gx + gy * gy + 1)
    return -gx / l, -gy / l


def save(name, a):
    # Row 0 of the arrays is v = 0, the bottom of the picture.
    Image.fromarray(np.clip(a[::-1] * 255 + 0.5, 0, 255).astype(np.uint8)).save(f"{W}/{name}.png", compress_level=1)


# --- moss: 60,000 short curved blades, coloured in drifts of orange, ochre and green ---
N = 60000
hue = tiled(0.16, 1, 256) + 0.45 * tiled(0.04, 2, 256)
lump = tiled(0.09, 5, 256)
pos = rng.uniform(0, SIZE, (N, 2))
at = tuple((pos[:, ::-1] / SIZE * 256).astype(int).T)
h = 0.30 * hue[at] + rng.normal(0, 0.62, N)   # large drifts of colour are added in the game
height = 0.035 + 0.012 * lump[at] + rng.uniform(0, 0.03, N)
stops = np.array([-2.2, -0.9, 0.0, 0.8, 1.9])
cols = np.array([srgb(c) for c in ("6e7328", "96802a", "b5842a", "b8641f", "93401b")])
col = np.stack([np.interp(h, stops, cols[:, k]) for k in range(3)], 1) * rng.uniform(0.75, 1.3, (N, 1))
ang = rng.uniform(0, 2 * np.pi, N)
lean = rng.uniform(0.4, 1.25, N) * 0.05
wid = rng.uniform(0.0016, 0.0032, N)
d, s = np.stack([np.cos(ang), np.sin(ang)], 1), np.stack([-np.sin(ang), np.cos(ang)], 1)
verts, shade = [], []
for t, w, b in ((0, 1, 0.30), (0.55, 0.85, 0.8), (1, 0.1, 1.2)):
    c = pos + d * (lean * t ** 1.5)[:, None]
    z = height * (t - 0.18 * t * t)
    for g in (-1, 1):
        verts.append(np.column_stack([c + s * (wid * w * g)[:, None], z]))
        shade.append(col * b)
verts, shade = np.concatenate(verts), np.concatenate(shade)
quad = np.concatenate([np.stack([i, i + N, i + 3 * N, i + 2 * N], 1) for i in (np.arange(N), np.arange(N) + 2 * N)])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
me = bpy.data.meshes.new("blades")
me.from_pydata(verts.tolist(), [], quad.tolist())
me.color_attributes.new("c", "FLOAT_COLOR", "POINT").data.foreach_set(
    "color", np.column_stack([shade, np.ones(len(shade))]).astype(np.float32).ravel())
mt = bpy.data.materials.new("m")
nt = mt.node_tree
a = nt.nodes.new("ShaderNodeVertexColor")
a.layer_name = "c"
nt.links.new(a.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
me.materials.append(mt)
for x in (-1, 0, 1):      # neighbours, so blades cross the border
    for y in (-1, 0, 1):
        o = bpy.data.objects.new("b", me)
        o.location = (x * SIZE, y * SIZE, 0)
        sc.collection.objects.link(o)
bpy.ops.mesh.primitive_plane_add(size=9, location=(1, 1, 0))
g = bpy.data.materials.new("g")
g.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb("4a3015"), 1)
bpy.context.object.data.materials.append(g)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
cam.data.type, cam.data.ortho_scale = "ORTHO", SIZE
cam.location = (1, 1, 1)
sc.collection.objects.link(cam)
sc.camera = cam
sc.world = bpy.data.worlds.new("w")
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.max_bounces = 24, 1
sc.render.resolution_x = sc.render.resolution_y = RES
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
sc.view_settings.view_transform = "Raw"
sc.render.image_settings.color_depth = "16"


def shoot(name):
    sc.render.filepath = f"{W}/{name}.png"
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath)
    im.colorspace_settings.name = "Non-Color"
    px = np.empty(RES * RES * 4, np.float32)
    im.pixels.foreach_get(px)
    return px.reshape(RES, RES, 4)[..., :3]


color = shoot("moss_lit")          # colour with the shade between the blades
for q in (mt, g):                  # then the direction each blade faces
    t = q.node_tree
    geo, em = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeEmission")
    half = t.nodes.new("ShaderNodeVectorMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = half.inputs[2].default_value = (0.5, 0.5, 0.5)
    t.links.new(geo.outputs["Normal"], half.inputs[0])
    t.links.new(half.outputs[0], em.inputs[0])
    t.links.new(em.outputs[0], t.nodes["Material Output"].inputs[0])
sc.cycles.samples = 12
nrm = shoot("moss_normal") * 2 - 1
moss = color * 1.25
save("grass_color", np.clip(moss, 0, 1) ** (1 / 2.2))
mx, my = nrm[..., 0] * 0.55, nrm[..., 1] * 0.55

# --- dirt: trodden earth with pebbles pressed into it ---
earth = 0.010 * tiled(0.12, 11) + 0.0045 * tiled(0.03, 12) + 0.0022 * tiled(0.010, 13) + 0.0008 * tiled(0.003, 14)
tone = tiled(0.18, 15) * 0.15 + tiled(0.035, 16) * 0.35 + tiled(0.006, 17) * 0.45
c = srgb("54402f") * np.exp(0.26 * tone)[..., None]
c += (srgb("7d6247") - srgb("54402f")) * np.clip(tiled(0.07, 18) * 0.3, 0, 1)[..., None]
grid = (np.arange(RES) + 0.5) / RES * SIZE
ground = earth.copy()
dark = np.zeros_like(earth)
for _ in range(900):
    r = 0.004 + 0.030 * rng.random() ** 7
    x, y, a, q = *rng.uniform(0, SIZE, 2), rng.uniform(0, np.pi), rng.uniform(0.6, 0.95)
    ix = np.arange(int((x - 2 * r) / SIZE * RES), int((x + 2 * r) / SIZE * RES) + 1)
    iy = np.arange(int((y - 2 * r) / SIZE * RES), int((y + 2 * r) / SIZE * RES) + 1)
    X, Y = np.meshgrid((ix + 0.5) / RES * SIZE - x, (iy + 0.5) / RES * SIZE - y)
    u, v = (X * np.cos(a) + Y * np.sin(a)) / r, (Y * np.cos(a) - X * np.sin(a)) / (r * q)
    facets = np.max([u * np.cos(t) + v * np.sin(t) for t in rng.uniform(0, 0.9) + np.arange(5) * 0.8976], 0)
    w = np.ix_(iy % RES, ix % RES)
    dome = np.minimum(1.6 * (1 - facets), 0.55 + 0.15 * u) * r * 0.75
    sel = facets < 1
    dark[w] = np.maximum(dark[w], np.clip(1.5 - facets, 0, 0.5) * 1.1)
    ground[w] = np.where(sel, np.maximum(ground[w], earth[w].mean() + dome), ground[w])
    stone = srgb(rng.choice(["6b645d", "5c554f", "73685d", "665140"])) * rng.uniform(0.75, 1.15)
    c[w] = np.where(sel[..., None], stone * np.exp(0.10 * tone[w])[..., None], c[w])
    dark[w] = np.where(sel, 0, dark[w])
c *= (1 - 0.55 * dark)[..., None]
hollow = ground - gaussian_filter(ground, 0.02 / SIZE * RES, mode="wrap")
c *= np.clip(1 + hollow * 32, 0.5, 1.25)[..., None]
save("dirt_color", np.clip(c, 0, 1) ** (1 / 2.2))
dx, dy = normal_xy(ground, 1.0)
save("ground_normal", np.clip(np.stack([mx, my, dx, dy], -1) * 0.5 + 0.5, 0, 1))

"""Makes the pine's textures.

  python3 textures.py out

needles.png / needles_n.png   1024 x 1024 cut-out sheet: two boughs, two hanging sprays, a cone.
                              Modelled needle by needle in Blender and photographed from above.
bark.png / bark_n.png         512 x 1024 bark, tiles both ways. The alpha channel of bark.png is
                              its height, which the game uses to let moss grow in the cracks.
"""
import math, os, sys
import bpy
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

out = os.path.abspath(sys.argv[1])
os.makedirs(out, exist_ok=True)
SIZE, SS = 1024, 2
# name: x0, y0, x1, y1 in pixels from the top left. Things grow from the bottom edge upwards.
from sheet import CELLS

rng = np.random.default_rng(7)
rnd = lambda a, b: rng.uniform(a, b)

DEEP = np.array([0.016, 0.046, 0.036])  # linear colours, picked from the concept picture
MID = np.array([0.064, 0.122, 0.068])
TIP = np.array([0.185, 0.250, 0.095])
GOLD = np.array([0.36, 0.25, 0.05])
WOOD = np.array([0.080, 0.045, 0.028])


class Soup:
    """Triangles with a colour per corner; positions in pixels, z towards the camera."""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def blade(self, p, d, length, width, tilt, c0, c1):
        """A folded needle clump: two long triangles pairs meeting in a raised midrib."""
        d = d / np.linalg.norm(d)
        s = np.array([d[1], -d[0], 0.0])
        s /= np.linalg.norm(s) + 1e-9
        up = np.cross(s, d)
        if up[2] < 0:
            up = -up
        s = s * math.cos(tilt) + up * math.sin(tilt)
        n = len(self.v)
        m = p + d * length * 0.45 + up * width * 0.32
        self.v += [p, m - s * width / 2 - up * width * 0.32, m, m + s * width / 2 - up * width * 0.32, p + d * length]
        cm = c0 * 0.45 + c1 * 0.55
        self.c += [c0 * 0.7, cm * 0.92, cm * 1.12, cm * 0.92, c1]
        self.f += [(n, n + 1, n + 2), (n, n + 2, n + 3), (n + 1, n + 4, n + 2), (n + 2, n + 4, n + 3)]

    def stem(self, pts, r0, r1, col):
        pts = np.asarray(pts, float)
        n0 = len(self.v)
        k = 7
        for i, p in enumerate(pts):
            t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            t /= np.linalg.norm(t)
            s = np.array([t[1], -t[0], 0])
            s /= np.linalg.norm(s) + 1e-9
            u = np.cross(s, t)
            r = r0 + (r1 - r0) * i / (len(pts) - 1)
            for j in range(k):
                a = 2 * math.pi * j / k
                self.v.append(p + (s * math.cos(a) + u * math.sin(a)) * r)
                self.c.append(col * rnd(0.75, 1.25))
        for i in range(len(pts) - 1):
            for j in range(k):
                a, b = n0 + i * k + j, n0 + i * k + (j + 1) % k
                self.f += [(a, b, b + k), (a, b + k, a + k)]


def twig(so, p, ang, length, z_slope, size, gold=0.0, bend=0.0, dense=1.0):
    """One feathered twig; needles lie forward along it, longest in the middle."""
    n = max(5, int(length / (size * 0.135) * dense))
    step = length / n
    pts = [np.array(p, float)]
    a = ang
    hue = rnd(-0.25, 0.25)
    for i in range(n):
        t = i / (n - 1)
        a += bend / n
        d = np.array([math.sin(a), math.cos(a), z_slope])
        q = pts[-1]
        for side in (-1, 1):
            for layer in (0, 1):
                spread = math.radians(rnd(24, 44) if layer == 0 else rnd(8, 26)) * side
                b = a + spread
                ln = size * rnd(0.8, 1.15) * (0.62 + 0.5 * math.sin(math.pi * min(1, t * 0.8 + 0.2)))
                k = np.clip(0.12 + 0.6 * t + hue + rnd(-0.2, 0.2) + 0.12 * layer, 0, 1)
                c0 = DEEP + (MID - DEEP) * k
                c1 = MID + (TIP - MID) * k
                if gold and t > 0.55:
                    c1 = c1 + (GOLD - c1) * gold * min(1, (t - 0.55) * 2.2) * rnd(0.4, 1)
                so.blade(q + np.array([0, 0, layer * size * 0.08]), np.array([math.sin(b), math.cos(b), z_slope + rnd(-0.12, 0.2)]),
                         ln, size * rnd(0.15, 0.22), side * rnd(-0.2, 0.7), c0, c1)
        pts.append(q + d / math.hypot(1, z_slope) * step)
    for b in (-0.28, 0, 0.28):  # closing tuft
        c1 = TIP + (GOLD - TIP) * gold * 0.8
        so.blade(pts[-1], np.array([math.sin(a + b), math.cos(a + b), z_slope]), size * 0.85, size * 0.19, 0, MID, c1)
    so.stem([q + np.array([0, 0, size * 0.05]) for q in pts], size * 0.04, size * 0.015, WOOD)
    return a


def bough(so, w, h, seed_side):
    """A whole bough: bare at the foot, widest at a third, a point at the end."""
    size = 54
    cx = 0
    n = 8
    stem = [np.array([cx + 10 * math.sin(i / 14 * 4 + seed_side), h * i / 14 * 0.9, 14.0]) for i in range(15)]
    at = lambda t: np.array([np.interp(t * 14, range(15), [p[k] for p in stem]) for k in range(3)])
    for i in range(n):
        t = 0.13 + 0.8 * (i / (n - 1)) ** 0.95
        env = min(1, (t - 0.02) / 0.24) ** 0.8 * (1 - t) ** 0.62 * 1.22 + 0.1
        for side in (-1, 1):
            tt = t + side * seed_side * 0.018 + rnd(-0.01, 0.01)
            length = env * w * 0.55 * rnd(0.78, 1.18)
            ang = side * math.radians(rnd(44, 60) - 18 * t)
            p = at(min(tt, 0.95)) - np.array([0, 0, rnd(5, 16)])
            gold = 0.75 if t > 0.7 else (0.6 if rng.random() < 0.3 else 0.12)
            twig(so, p, ang, length, -0.12, size, gold, bend=-side * rnd(0.1, 0.35))
            # smaller twigs branch off it and fill the gaps
            if length > 95:
                for f in (0.3, 0.55):
                    q = p + np.array([math.sin(ang), math.cos(ang), -0.12]) * length * f - np.array([0, 0, 6])
                    for s2 in (-1, 1):
                        twig(so, q, ang + s2 * math.radians(rnd(34, 48)), length * (0.42 - 0.36 * f), -0.2, size * 0.8, gold * 0.5)
    twig(so, at(0.9), 0.0, h * 0.06, 0, size * 0.95, 0.75)
    so.stem(stem, 9, 3, WOOD * 1.15)


def spray(so, w, h):
    """A hanging twig with three pairs of side twigs."""
    size = 46
    twig(so, np.array([0, 0, 6.0]), 0.0, h * 0.86, 0, size, 0.4)
    for i, t in enumerate((0.1, 0.27, 0.45, 0.63)):
        for side in (-1, 1):
            ln = w * 0.66 * (1 - t) ** 1.15 * rnd(0.8, 1.2)
            twig(so, np.array([0, h * (t + side * 0.012), -4.0 - i]), side * math.radians(rnd(34, 46)), ln, -0.1, size, 0.1, bend=-side * 0.25)


def cone(so, w, h):
    """Scales in a spiral, stalk at the bottom of the cell (the game hangs it upside down)."""
    dark, lit = np.array([0.075, 0.030, 0.018]), np.array([0.30, 0.145, 0.075])
    n = 170
    for i in range(n):
        t = i / (n - 1)
        a = i * 2.39996
        y = h * (0.12 + 0.82 * t)
        r = w * 0.36 * math.sin(math.pi * (0.16 + 0.78 * t)) ** 0.75
        o = np.array([math.cos(a), 0, math.sin(a)])
        if o[2] < -0.3:
            continue
        p = np.array([0, y, 0]) + o * r * 0.5
        d = o * 0.85 + np.array([0, 0.55, 0])
        d /= np.linalg.norm(d)
        s = np.cross(d, [0, 1, 0])
        s /= np.linalg.norm(s)
        L, W = r * 0.72 + 5, w * 0.17 * (0.6 + 0.4 * math.sin(math.pi * t))
        k = len(so.v)
        up = np.array([0, 1.0, 0]) * W * 0.25
        q = p + d * L
        so.v += [p - s * W * 0.3, p + s * W * 0.3, q + s * W * 0.5 - up, q + d * W * 0.25, q - s * W * 0.5 - up, q + up * 0.7]
        j = rnd(0.85, 1.15)
        so.c += [dark * 0.5, dark * 0.5, lit * 0.7 * j, lit * 1.25 * j, lit * 0.7 * j, lit * j]
        so.f += [(k, k + 1, k + 2), (k, k + 2, k + 5), (k, k + 5, k + 4), (k + 5, k + 2, k + 3), (k + 5, k + 3, k + 4)]
    so.stem([[0, 0, 0], [0, h * 0.18, 0]], 7, 6, WOOD)


def photograph():
    so = Soup()
    for name, (x0, y0, x1, y1) in CELLS.items():
        w, h = x1 - x0, y1 - y0
        part = Soup()
        {"bough_a": lambda: bough(part, w, h, 1), "bough_b": lambda: bough(part, w, h, -1),
         "spray_a": lambda: spray(part, w, h), "spray_b": lambda: spray(part, w, h), "cone": lambda: cone(part, w, h)}[name]()
        v = np.array(part.v)
        # fit inside the cell with a margin, so neighbours never bleed into each other
        m = 6
        half = np.abs(v[:, 0]).max()
        v[:, 0] *= min(1.15, (w / 2 - m) / half)
        v[:, 1] = v[:, 1] * (h - m) / v[:, 1].max()
        v[:, 1] = np.maximum(v[:, 1], 0.5)
        v += [(x0 + x1) / 2, SIZE - y1, 0]
        n = len(so.v)
        so.v += list(v)
        so.c += part.c
        so.f += [tuple(i + n for i in f) for f in part.f]
    print("needle triangles", len(so.f))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    me = bpy.data.meshes.new("needles")
    me.from_pydata([tuple(p) for p in so.v], [], so.f)
    a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.c_[np.array(so.c), np.ones(len(so.c))].astype(np.float32).ravel())
    ob = bpy.data.objects.new("needles", me)
    sc.collection.objects.link(ob)
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True  # default from Blender 5
    nt = mat.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    em, mo = N("ShaderNodeEmission"), N("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], mo.inputs[0])
    vc, ao, mul = N("ShaderNodeVertexColor"), N("ShaderNodeAmbientOcclusion"), N("ShaderNodeVectorMath")
    vc.layer_name = "Col"
    ao.inputs["Distance"].default_value = 34
    ao.samples = 8
    ramp = N("ShaderNodeMapRange")
    ramp.inputs["To Min"].default_value = 0.22
    ramp.inputs["To Max"].default_value = 1.25
    mul.operation = "SCALE"
    nt.links.new(ao.outputs["AO"], ramp.inputs["Value"])
    nt.links.new(vc.outputs[0], mul.inputs[0])
    nt.links.new(ramp.outputs[0], mul.inputs["Scale"])
    geo, half = N("ShaderNodeNewGeometry"), N("ShaderNodeVectorMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = half.inputs[2].default_value = (0.5, 0.5, 0.5)
    nt.links.new(geo.outputs["Normal"], half.inputs[0])
    me.materials.append(mat)

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", SIZE
    cam.data.clip_end = 5000
    cam.location = (SIZE / 2, SIZE / 2, 1000)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = SIZE * SS
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "16"
    sc.world = bpy.data.worlds.new("w")
    res = {}
    for kind, sock, view, spp in (("c", mul.outputs[0], "Standard", 12), ("n", half.outputs[0], "Raw", 4)):
        nt.links.new(sock, em.inputs[0])
        sc.view_settings.view_transform = view
        sc.cycles.samples = spp
        sc.render.filepath = os.path.join(out, f"_raw_{kind}.png")
        bpy.ops.render.render(write_still=True)
        res[kind] = np.asarray(Image.open(sc.render.filepath).convert("RGBA")).astype(np.float32) / 255
    alpha = res["c"][..., 3]
    for kind, name in (("c", "needles"), ("n", "needles_n")):
        rgb = res[kind][..., :3]
        box = lambda a: a.reshape(SIZE, SS, SIZE, SS, *a.shape[2:]).mean((1, 3))
        al = box(alpha)
        col = box(rgb * alpha[..., None]) / np.maximum(al, 1e-3)[..., None]
        solid = al > 0.35  # bleed colours outwards so edges stay green in small mip levels
        idx = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        col = col[idx[0], idx[1]]
        if kind == "n":
            nn = col * 2 - 1
            nn[..., 2] = np.abs(nn[..., 2]) + 0.25  # calmer than the real needles, which sparkle
            nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
            Image.fromarray(((nn * 0.5 + 0.5) * 255).round().astype(np.uint8)).save(f"{out}/{name}.png")
        else:
            Image.fromarray((np.dstack([col, al]).clip(0, 1) * 255).round().astype(np.uint8)).save(f"{out}/{name}.png")
        os.remove(os.path.join(out, f"_raw_{kind}.png"))


def tile_noise(w, h, fx, fy, seed):
    """Smooth noise that repeats at the edges, about fx x fy blobs."""
    r = np.random.default_rng(seed)
    g = r.standard_normal((fy, fx))
    y = (np.arange(h) + 0.5) / h * fy
    x = (np.arange(w) + 0.5) / w * fx
    c = np.stack(np.meshgrid(y, x, indexing="ij"))
    n = ndi.map_coordinates(g, c, order=3, mode="grid-wrap")
    return n / n.std()


def bark():
    w, h = 512, 1024
    # Long plates: cell pattern stretched along the trunk, its borders bent by noise.
    r = np.random.default_rng(3)
    nx, ny = 10, 4
    pts = np.array([((i + 0.5 * (j % 2) + r.uniform(-0.3, 0.3)) / nx, (j + r.uniform(-0.4, 0.4)) / ny) for j in range(ny) for i in range(nx)])
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / w + 0.02 * tile_noise(w, h, 5, 7, 1) + 0.009 * tile_noise(w, h, 14, 22, 2) + 0.003 * tile_noise(w, h, 40, 50, 9)
    v = yy / h + 0.02 * tile_noise(w, h, 6, 5, 4)
    d1 = np.full((h, w), 9.0, np.float32)
    d2 = d1.copy()
    ident = np.zeros((h, w), int)
    for i, (px, py) in enumerate(pts):
        dx = (u - px + 0.5) % 1 - 0.5
        dy = (v - py + 0.5) % 1 - 0.5
        d = np.hypot(dx * nx, dy * ny * 0.5)
        near = d < d1
        d2 = np.where(near, d1, np.minimum(d2, d))
        ident = np.where(near, i, ident)
        d1 = np.where(near, d, d1)
    edge = np.clip((d2 - d1) / 0.6, 0, 1)
    plate = edge ** 0.55
    fibre = tile_noise(w, h, 40, 7, 5) * 0.6 + tile_noise(w, h, 90, 16, 6) * 0.4
    fine = tile_noise(w, h, 130, 90, 7)
    flakes = np.abs(tile_noise(w, h, 18, 22, 8))
    height = plate * 0.8 + 0.12 * fibre + 0.03 * fine - 0.07 * np.exp(-flakes * 9) + 0.06 * r.standard_normal(len(pts))[ident] * plate
    height = (height - height.min()) / (height.max() - height.min())
    gy = ndi.sobel(height, 0, mode="wrap") / 8
    gx = ndi.sobel(height, 1, mode="wrap") / 8
    n = np.dstack([-gx * 15, gy * 15, np.ones_like(gx)])
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255).round().astype(np.uint8)).save(f"{out}/bark_n.png")
    crack, body, ridge = (np.array(c) / 255 for c in ((58, 43, 35), (122, 98, 81), (164, 139, 118)))  # sRGB from the picture
    cavity = np.clip(0.5 + (height - ndi.gaussian_filter(height, 14, mode="wrap")) * 2.2, 0, 1)
    k = np.clip(height * 0.75 + cavity * 0.4 - 0.12, 0, 1)[..., None]
    col = np.where(k < 0.5, crack + (body - crack) * k * 2, body + (ridge - body) * (k * 2 - 1))
    warm = r.uniform(-1, 1, len(pts))[ident][..., None] * plate[..., None]
    col = col * (1 + 0.09 * warm) * (1 + 0.035 * fine[..., None]) + np.array([0.02, 0.004, -0.012]) * warm
    Image.fromarray((np.dstack([col, height]).clip(0, 1) * 255).round().astype(np.uint8)).save(f"{out}/bark.png")


bark()
photograph()

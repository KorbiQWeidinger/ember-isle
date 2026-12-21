"""Builds the pine from the concept picture (the tree in the middle of the terrain sheet).

  python3 build.py out      needs out/*.png from textures.py; writes pine.blend and pine_raw.glb

Two versions share the same boughs, so swapping them in the game is hard to see:
  near_bark, near_needles   full detail
  mid_bark, mid_needles     a tenth of the triangles or so
The third version, a flat picture for far away, is made by impostor.py.
Units are metres. H and the tiers were measured in the picture, where the tree is 1560 px tall
(in the 4 x enlargement); its real height is a guess that fits the 7.1 m cottage.
"""
import math, os, sys
import bpy
import numpy as np
from sheet import CELLS, SIZE

out = os.path.abspath(sys.argv[1])
H = 8.6
rng = np.random.default_rng(11)
rnd = lambda a, b: rng.uniform(a, b)
unit = lambda v: np.asarray(v, float) / (np.linalg.norm(v) + 1e-9)
UP = np.array([0.0, 0, 1])

# height where the boughs leave the trunk / reach of their tips / drop of the tips / boughs, all but the last x H
TIERS = [
    (0.392, 0.262, 0.070, 7),
    (0.455, 0.262, 0.064, 7),
    (0.520, 0.240, 0.066, 6),
    (0.582, 0.212, 0.060, 6),
    (0.642, 0.184, 0.054, 6),
    (0.700, 0.158, 0.048, 6),
    (0.755, 0.132, 0.042, 6),
    (0.806, 0.107, 0.036, 5),
    (0.852, 0.083, 0.028, 5),
    (0.884, 0.068, 0.014, 5),
    (0.908, 0.056, -0.004, 5),
    (0.928, 0.044, -0.024, 5),
    (0.944, 0.030, -0.036, 4),
]


class Part:
    def __init__(self):
        self.v, self.n, self.uv, self.c, self.f = [], [], [], [], []

    def add(self, p, n, uv, shade):
        self.v.append(np.asarray(p, float)); self.n.append(unit(n)); self.uv.append(uv); self.c.append(shade)
        return len(self.v) - 1

    def grid(self, rows):
        """rows: list of equally long lists of vertex numbers; faces look towards their normals."""
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a) - 1):
                for t in ((a[i], a[i + 1], b[i + 1]), (a[i], b[i + 1], b[i])):
                    p = [self.v[k] for k in t]
                    g = np.cross(p[1] - p[0], p[2] - p[0])
                    if np.linalg.norm(g) < 1e-9:
                        continue
                    self.f.append(t if g @ sum(self.n[k] for k in t) >= 0 else t[::-1])


def cell_uv(name, s, t):
    x0, y0, x1, y1 = CELLS[name]
    return ((x0 + (x1 - x0) * s) / SIZE, 1 - (y1 - (y1 - y0) * t) / SIZE)


def tube(part, pts, radii, sides, shade, vscale=1.1, repeat=1, v0=0.0):
    """A bark tube. `shade(p)` gives the baked contact shade."""
    pts = [np.asarray(p, float) for p in pts]
    s = None
    rows = []
    v = v0
    for i, p in enumerate(pts):
        t = unit(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
        s = unit(np.cross(t, [0.3, 1, 0.1])) if s is None else unit(s - t * (s @ t))
        b = np.cross(t, s)
        if i:
            v += np.linalg.norm(p - pts[i - 1]) * vscale
        row = []
        for j in range(sides + 1):
            a = 2 * math.pi * j / sides
            d = s * math.cos(a) + b * math.sin(a)
            q = p + d * radii[i]
            row.append(part.add(q, d, (repeat * j / sides, v), shade(q)))
        rows.append(row)
    part.grid(rows)


# --- trunk and roots -------------------------------------------------------
ROOTS = [(math.radians(a), ln) for a, ln in ((-100, 1.0), (-62, 1.15), (-8, 1.1), (48, 0.95), (104, 1.1), (158, 1.0), (207, 1.2))]


def trunk_radius(z):
    t = z / H
    return 0.265 * (1 - t) ** 0.9 * (1 + 0.12 * math.exp(-max(z, 0) / 0.8)) + 0.008


def trunk_centre(z):
    return np.array([0.05 * math.sin(z * 0.75), 0.04 * math.sin(z * 0.6 + 1), z])


def trunk(part, zs, sides, near):
    rows = []
    r0 = 0.265
    for z in zs:
        c = trunk_centre(z)
        row = []
        prof = []
        for j in range(sides + 1):
            a = 2 * math.pi * (j % sides) / sides
            # buttresses run into the roots
            lobe = max(math.exp(-(math.atan2(math.sin(a - ra), math.cos(a - ra)) / 0.27) ** 2) for ra, _ in ROOTS)
            r = trunk_radius(z) + (0.34 * lobe * math.exp(-max(z, 0) / 0.2) + 0.09 * lobe * math.exp(-max(z, 0) / 0.6))
            if near:
                r *= 1 + 0.035 * math.sin(3 * a + z * 1.3) + 0.02 * math.sin(7 * a - z * 2.1)
            prof.append(r)
        for j in range(sides + 1):
            a = 2 * math.pi * j / sides
            r, dr = prof[j], (prof[(j + 1) % sides] - prof[(j - 1) % sides]) / (4 * math.pi / sides)
            er, et = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
            slope = 0.9 * math.exp(-max(z, 0) / 0.2) + 0.03
            shade = 0.5 + 0.5 * min(1, (z + 0.25) / 0.7) if z < 0.5 else 1.0
            if z > 0.36 * H:
                shade = 0.62  # inside the crown
            row.append(part.add(c + er * r, er * r - et * dr + UP * slope * r, (2 * j / sides, z * 0.62), shade))
        rows.append(row)
    part.grid(rows)


def roots(part, near):
    for k, (a, ln) in enumerate(ROOTS):
        r = np.random.default_rng(100 + k)
        n = 8 if near else 3
        bend = r.uniform(-0.5, 0.5)
        wob = r.uniform(0, 6)

        def at(t, side=0.0):
            b = a + bend * t * t + side + (0.2 * math.sin(t * 8 + wob) * t * (1 - 0.4 * t))
            d = 0.26 + ln * t
            z = 0.17 * (1 - t) ** 2.2 + 0.05 * (1 - t) - 0.075 * t ** 3 + 0.018 * math.sin(t * 9 + wob)
            return np.array([math.cos(b) * d, math.sin(b) * d, z])

        shade = lambda q: 0.55 + 0.45 * np.clip((q[2] + 0.02) / 0.2, 0, 1)
        ts = np.linspace(0, 1, n)
        tube(part, [at(t) for t in ts], [0.092 * (1 - t) ** 0.7 + 0.016 for t in ts], 6 if near else 4, shade, 0.9)
        if near and k % 4 != 3:  # forks, as in the picture
            side = 0.42 * (1 if bend < 0 else -1)
            ts = np.linspace(0.42, 0.95, 5)
            tube(part, [at(t, side * ((t - 0.42) / 0.5) ** 0.8) for t in ts], [0.055 * (1 - (t - 0.42) / 0.56) + 0.01 for t in ts], 5, shade, 0.9)


def dead_twigs(part, near):
    for a, z in ((math.radians(15), 0.262 * H), (math.radians(190), 0.25 * H)):
        d = np.array([math.cos(a), math.sin(a), 0])
        s = np.array([-d[1], d[0], 0])
        p = trunk_centre(z) + d * 0.12
        if near:
            main = [p, p + d * 0.28 - UP * 0.07, p + d * 0.46 - UP * 0.05 + s * 0.05, p + d * 0.66 - UP * 0.16 + s * 0.04]
            tube(part, main, [0.04, 0.03, 0.022, 0.006], 5, lambda q: 0.8)
            tube(part, [main[2], main[2] + d * 0.1 - UP * 0.17, main[2] + d * 0.2 - UP * 0.29 - s * 0.05], [0.02, 0.014, 0.005], 4, lambda q: 0.8)
        else:
            tube(part, [p, p + d * 0.64 - UP * 0.14], [0.035, 0.006], 3, lambda q: 0.8)


# --- boughs ----------------------------------------------------------------
def crown_normal(p, n):
    """Leans the shading normal away from the trunk, which makes the crown read as one soft mass."""
    o = np.array([p[0], p[1], 0])
    o = unit(o) if np.linalg.norm(o) > 1e-3 else UP
    return unit(unit(n) * 0.62 + o * 0.38 + UP * 0.18)


def bough(needles, bark, needles_mid, bark_mid, a, z, reach, drop, cell, tint):
    d = np.array([math.cos(a), math.sin(a), 0])
    s = np.array([-d[1], d[0], 0])
    base = trunk_centre(z)
    side = rnd(-0.12, 0.12) * reach
    start = 0.4 * trunk_radius(z)
    # leaves the trunk level, sags, and lifts again at the tip
    centre = lambda t: base + d * (start + (reach - start) * t) + s * side * t * t + UP * (-drop * (1.25 * t ** 1.15 - 0.25 * t ** 5) + 0.02 * reach * math.sin(t * 5))
    half = 0.3 * reach + 0.07
    sag = 0.62 * half

    def card(part, ts, scale=1.0):
        rows = []
        for t in ts:
            tan = unit(centre(min(1, t + 0.02)) - centre(max(0, t - 0.02)))
            up = unit(np.cross(tan, np.cross(UP, tan)))
            row = []
            for k in (-1, 0, 1):
                p = centre(t) + s * k * half * scale - UP * sag * abs(k) * (0.55 + 0.45 * t) + up * 0.012
                n = up + s * k * 0.55
                shade = (0.2 + 0.8 * min(1, (np.hypot(*p[:2]) / (0.95 * reach))) ** 1.7) * tint
                row.append(part.add(p, crown_normal(p, n), cell_uv(cell, 0.5 + 0.5 * k * (1 if tint > 0.95 else -1), t), shade))
            rows.append(row)
        part.grid(rows)

    card(needles, (0.06, 0.3, 0.52, 0.76, 1))
    card(needles_mid, (0.1, 0.52, 1), 1.12)

    def hang(part, t, k, length, lean, segs):
        root = centre(t) - UP * 0.01
        tan = unit(centre(t + 0.05) - centre(t))
        out_ = unit(tan * 0.75 + s * k * 0.8)
        across = unit(np.cross(out_, UP))
        rows = []
        for i in range(segs + 1):
            f = i / segs
            p = root + out_ * length * lean * f * (1.15 - 0.15 * f) - UP * length * (0.42 * f + 0.38 * f * f)
            w = length * 0.31
            face = unit(np.cross(across, out_ * lean - UP * 0.8))
            face = face if face @ d > 0 else -face
            row = []
            for q in (-1, 1):
                pp = p + across * q * w
                shade = (0.2 + 0.68 * min(1, np.hypot(*pp[:2]) / reach) ** 1.7) * tint * (0.86 + 0.14 * f)
                row.append(part.add(pp, crown_normal(pp, face), cell_uv("spray_a" if k > 0 else "spray_b", 0.5 + 0.5 * q, f), shade))
            rows.append(row)
        part.grid(rows)

    if reach > 0.55:
        for t in ((0.28, 0.5, 0.72) if reach > 1.2 else (0.4, 0.66)):
            for k in (-1, 1):
                hang(needles, t + rnd(-0.05, 0.05), k, half * rnd(1.15, 1.4) * (1.1 - 0.35 * t), 0.72, 2)
        for k in (-1, 1):
            hang(needles_mid, 0.5, k, half * 1.5, 0.72, 1)
    if reach > 0.8:
        ts = (0, 0.3, 0.62, 0.92)
        tube(bark, [centre(t) + UP * 0.004 for t in ts], [0.013 + 0.017 * reach * (1 - t) for t in ts], 3, lambda q: 0.55 + 0.3 * min(1, np.hypot(*q[:2]) / reach))
    return centre


def cone(part, top, length, sides, shade=0.95):
    """Hangs from `top`. near: a small turned body, mid: two crossed cards."""
    x = np.array([1.0, 0, 0]); y = np.array([0, 1.0, 0])
    if sides == 0:
        for e in (x, y):
            part.grid([[part.add(top - UP * length * t + e * k * length * 0.33, crown_normal(top, unit([top[0], top[1], 0]) + UP * 0.3), cell_uv("cone", 0.5 + 0.5 * k, t), shade) for k in (-1, 1)] for t in (0, 1)])
        return
    prof = [(0.12, 0.10), (0.24, 0.27), (0.5, 0.31), (0.78, 0.21), (0.97, 0.03)]
    rows = []
    for t, r in prof:
        row = []
        for j in range(sides + 1):
            a = 2 * math.pi * j / sides
            e = x * math.cos(a) + y * math.sin(a)
            tri = abs((2 * j / sides * 2) % 2 - 1) * 2 - 1  # the picture runs to and fro around it
            row.append(part.add(top - UP * length * t + e * r * length, e - UP * (t - 0.45), cell_uv("cone", 0.5 + tri * 0.27 * min(1, r / 0.25), t), shade))
        rows.append(row)
    part.grid(rows)


near_bark, near_needles, mid_bark, mid_needles = Part(), Part(), Part(), Part()
trunk(near_bark, [-0.2, 0, 0.1, 0.2, 0.34, 0.55, 0.9, 1.4, 1.9, 2.6, 3.4, 4.6, 6.2, 8.1], 21, True)
roots(near_bark, True)
dead_twigs(near_bark, True)
trunk(mid_bark, [-0.2, 0.05, 0.4, 2.6, 8.1], 7, False)
roots(mid_bark, False)
dead_twigs(mid_bark, False)

turn = -math.pi / 2  # first bough of the second tier points at the viewer
centres = []
for i, (z, reach, drop, n) in enumerate(TIERS):
    for j in range(n):
        a = turn + 2 * math.pi * j / n + rnd(-0.14, 0.14)
        c = bough(near_needles, near_bark, mid_needles, mid_bark, a, (z + rnd(-0.014, 0.014)) * H,
                  reach * H * rnd(0.88, 1.06), drop * H * rnd(0.8, 1.25), "bough_a" if (i + j) % 2 else "bough_b", rnd(0.88, 1.06))
        centres.append((i, a, c))
    turn += math.pi / n + 0.35
# the leader: a narrow upright shoot
for part in (near_needles, mid_needles):
    for j in range(2):
        a = math.pi * j / 2 + 0.4
        d = np.array([math.cos(a), math.sin(a), 0]); s = np.array([-d[1], d[0], 0])
        rows = []
        for f in (0, 1):
            q = trunk_centre(0.915 * H) + UP * 0.085 * H * f
            rows.append([part.add(q + s * k * 0.16, d * 0.2 + s * k * 0.5 + UP, cell_uv("spray_a", 0.5 + 0.5 * k, f), 0.9 + 0.15 * f) for k in (-1, 1)])
        part.grid(rows)
# cones where the picture has them, and a few more round the back
for i, deg, t in ((1, -140, 0.78), (2, -55, 0.86), (4, -35, 0.9), (4, -150, 0.9), (6, -160, 0.95), (2, 60, 0.8), (3, 120, 0.85), (1, 20, 0.8)):
    a = math.radians(deg)
    _, _, c = min((b for b in centres if b[0] == i), key=lambda b: abs(math.atan2(math.sin(b[1] - a), math.cos(b[1] - a))))
    top = c(t) - UP * 0.02
    size = rnd(0.28, 0.35)
    cone(near_needles, top, size, 8)
    cone(mid_needles, top, size, 0)

# --- Blender ---------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def material(name, col, nor, cut):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = 0.78 if cut else 0.92
    b.inputs["Specular IOR Level"].default_value = 0.3
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"{out}/{col}.png")
    vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1
    nt.links.new(t.outputs[0], mix.inputs[6]); nt.links.new(vc.outputs[0], mix.inputs[7])
    nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    if cut:
        r = nt.nodes.new("ShaderNodeMath"); r.operation = "GREATER_THAN"; r.inputs[1].default_value = 0.4
        nt.links.new(t.outputs[1], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Alpha"])
    m.use_backface_culling = not cut
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = bpy.data.images.load(f"{out}/{nor}.png"); tn.image.colorspace_settings.name = "Non-Color"
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tn.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    return m


mats = {"bark": material("bark", "bark", "bark_n", False), "needles": material("needles", "needles", "needles_n", True)}
for name, part in (("near_bark", near_bark), ("near_needles", near_needles), ("mid_bark", mid_bark), ("mid_needles", mid_needles)):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in part.v], [], part.f)
    li = np.array(part.f).ravel()
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(part.uv, np.float32)[li].ravel())
    c = np.clip(np.array(part.c), 0, 1.1)
    me.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.c_[c, c, c, np.ones_like(c)].astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices([tuple(n) for n in part.n])
    me.materials.append(mats[name.split("_")[1]])
    ob = bpy.data.objects.new(name, me)
    ob.hide_render = name.startswith("mid")
    sc.collection.objects.link(ob)
    if name.startswith("mid"):
        ob.location.x = 6  # side by side in the .blend; put back for the export
    print(f"PART {name}: {len(part.f)} triangles, {len(part.v)} vertices")
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=f"{out}/pine.blend")
for ob in sc.objects:
    ob.location.x = 0
bpy.ops.export_scene.gltf(filepath=f"{out}/pine_raw.glb", export_format="GLB", export_vertex_color="ACTIVE", export_materials="PLACEHOLDER", export_yup=True)

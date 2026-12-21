"""Phases 4 and 5: game mesh, UVs, painted colour and fur directions.

    python surface.py <work dir> [texture size]

Reads shape.npz, writes surface.blend and coat.jpg. The fur itself is drawn by the game
(src/fox.js) as shells; each vertex carries _FUR, a vector along the lie of the fur whose
length is the fur length in metres.
"""
import sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from PIL import Image
import shape

work = sys.argv[1]
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
TRIS = 9000


def lin(a, b, t):
    return a + (b - a) * t


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


rng = np.random.default_rng(7)
NOISE = gaussian_filter(rng.standard_normal((96, 96, 96)), 1.0, mode="wrap")
NOISE /= NOISE.std()


def noise(p, freq):
    return map_coordinates(NOISE, (p * freq).reshape(-1, 3).T, order=1, mode="grid-wrap").reshape(p.shape[:-1])


def head_space(p):
    return (p - shape.HEAD_SHIFT - shape.HEAD_PIVOT) / shape.HEAD_SCALE + shape.HEAD_PIVOT


TAIL_PTS = np.array([q for q, _ in shape.TAIL])


def along_tail(p):
    """Position along the tail (0 root, 1 tip), distance from its axis, and its direction."""
    best = np.full(p.shape[:-1], 9.0)
    pos = np.zeros_like(best)
    way = np.zeros_like(p)
    for i, (a, b) in enumerate(zip(TAIL_PTS, TAIL_PTS[1:])):
        ab = b - a
        t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
        d = np.linalg.norm(p - a - t[..., None] * ab, axis=-1)
        m = d < best
        best[m], pos[m], way[m] = d[m], (i + t[m]) / (len(TAIL_PTS) - 1), ab / np.linalg.norm(ab)
    return pos, best, way


def regions(p, n):
    """Soft masks used by both the colour and the fur. p, n in (x, f, z), any side."""
    x, f, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    h = head_space(p)
    hx, hf, hz = np.abs(h[..., 0]), h[..., 1], h[..., 2]
    r = {}
    tp, td, tw = along_tail(p)
    r["tail"] = ss(-.27, -.32, f) * ss(.16, .12, td) * np.where(z > .17, 1, 0) * np.where((x > .035) & (z < .36) & (f > -.37), 0, 1)
    r["tailpos"], r["taildir"] = tp, tw
    r["head"] = ss(.262, .300, hf + (hz - .60) * .35)
    base = np.array([.054, .322, .678])
    tip = np.array([.088, .318, .806])
    ax = (tip - base) / np.linalg.norm(tip - base)
    ha = np.stack([hx, hf, hz], -1)
    u = (ha - base) @ ax / np.linalg.norm(tip - base)
    r["ear"] = ss(.12, .24, u) * ss(.27, .29, hf) * np.where(hx > .02, 1, 0)
    r["earpos"] = u
    na = np.stack([np.where(p[..., 0] < 0, -n[..., 0], n[..., 0]), n[..., 1], n[..., 2]], -1)
    r["inear"] = r["ear"] * ss(.05, .35, na @ np.array([.38, .92, 0.0]))
    r["fore"] = ss(.0, .06, f) * ss(.31, .24, z)
    r["hind"] = ss(-.04, -.10, f) * ss(.36, .28, z) * (1 - r["tail"])
    r["muzzle"] = ss(.385, .425, hf) * r["head"]
    r["eye"] = np.linalg.norm(ha - (shape.EYE_H + np.array([.004, .006, 0])), axis=-1)
    return r, h, na


def fur(p, n):
    r, h, na = regions(p, n)
    x, f, z = p[..., 0], p[..., 1], p[..., 2]
    hf, hz = h[..., 1], h[..., 2]
    side = np.sign(x)
    e = np.zeros_like(p)
    # Which way it lies
    e[..., 1], e[..., 2] = -1.0, -.25
    front = ss(.10, .22, f)[..., None]
    e = lin(e, np.stack([side * .10, np.full_like(f, -.45), np.full_like(f, -1.0)], -1), front)
    legs = np.maximum(r["fore"], r["hind"])[..., None]
    e = lin(e, np.broadcast_to([0, -.25, -1.0], p.shape), legs)
    cheek = np.stack([side * .35, np.full_like(f, -1.0), np.where(hz < .63, -.45, .25)], -1)
    e = lin(e, cheek, r["head"][..., None])
    e = lin(e, np.stack([side * .25, np.zeros_like(f), np.ones_like(f)], -1), r["ear"][..., None])
    e = lin(e, r["taildir"], r["tail"][..., None])
    e = unit(e - n * np.sum(e * n, -1, keepdims=True))
    # How long it is
    L = np.full(f.shape, .020)
    L = lin(L, .034, ss(.12, .20, f) * ss(.27, .33, z))                 # ruff and chest
    L = lin(L, .024, ss(-.12, -.22, f) * ss(.30, .36, z))
    L = lin(L, .006, r["fore"])
    L = lin(L, .006, r["hind"])
    L = np.where(z < .10, .0035, L)
    face = .0055 + .026 * ss(.375, .315, hf) * ss(.655, .610, hz) + .010 * ss(.36, .30, hf)
    L = lin(L, face, r["head"])
    L = lin(L, .0025, r["muzzle"])
    L = lin(L, .0035, r["ear"])
    L = lin(L, .013 * ss(.95, .55, r["earpos"]), r["inear"])
    L = lin(L, .052 * (.5 + .5 * ss(0, .3, r["tailpos"])), r["tail"])
    L *= ss(.0165, .025, r["eye"])
    L *= ss(.016, .026, np.linalg.norm(p - shape.NOSE, axis=-1))
    L *= ss(.012, .04, z)
    return e, L


C = {k: (np.array(v) / 255.0) for k, v in dict(
    orange=(214, 108, 38), deep=(176, 66, 20), gold=(232, 160, 88), back=(170, 84, 40),
    white=(240, 234, 224), grey=(186, 178, 168), black=(38, 28, 25), brown=(112, 62, 34),
    skin=(26, 18, 17), cream=(222, 196, 160)).items()}


def colour(p, n):
    r, h, na = regions(p, n)
    x, f, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    hx, hf, hz = np.abs(h[..., 0]), h[..., 1], h[..., 2]
    e, L = fur(p, n)
    # Strands: noise averaged along the lie of the fur.
    def strands(freq, reach, k=9):
        s = 0
        for i in range(k):
            s = s + noise(p + e * (i / (k - 1) - .5) * reach[..., None], freq)
        return s / k * math.sqrt(k) * .62
    fine = strands(620, np.clip(L * 1.2, .006, .03))
    clump = strands(170, np.clip(L * 2.2, .012, .07))
    big = noise(p, 14)
    rag = .25 + .75 * ss(.004, .02, L)
    edge = clump * .006 * rag + fine * .002 + big * .003 * rag      # ragged borders
    c = np.broadcast_to(C["orange"], p.shape).copy()

    def mix(col, m):
        nonlocal c
        c = lin(c, C[col] if isinstance(col, str) else col, np.clip(m, 0, 1)[..., None])

    mix("gold", .55 * ss(-.2, 1.1, big + clump * .4) * ss(.30, .36, z))
    mix("deep", .55 * ss(.1, 1.0, -big + clump * .4))
    mix("back", .55 * ss(.45, .9, n[..., 2]) * (1 - r["head"]) * ss(.22, .1, f) * (1 - r["tail"]))
    mix("deep", .55 * ss(.19, .13, np.abs(f - .13) + np.abs(z - .55) * .8) * ss(.0, .5, n[..., 2] + .3))
    # Underside
    mix("white", .9 * ss(-.55, -.85, n[..., 2] + edge * 12) * ss(.24, .28, z) * ss(-.33, -.28, f))
    mix("grey", .85 * ss(-.25, -.7, na[..., 0] + edge * 10) * r["hind"] * ss(.14, .2, z))
    # Chest and throat
    wide = np.interp(z, [.25, .33, .42, .52, .60], [.045, .064, .070, .066, .085])
    chest = ss(.010, -.010, x - wide + edge * 1.6) * ss(-.05, .25, n[..., 1] - .3 * n[..., 2]) * ss(.12, .17, f) * ss(.245, .275, z)
    mix("white", chest)
    mix("grey", chest * .45 * ss(.42, .30, z))
    # Black stockings
    mix("black", r["fore"] * ss(.012, -.012, z - .215 - .05 * na[..., 1] + edge * 2.5))
    hindline = .115 + .10 * ss(-.2, .7, na[..., 1])
    mix("black", r["hind"] * ss(.014, -.014, z - hindline + edge * 2.5))
    # Head
    H = r["head"]
    fox = lin(C["orange"], C["gold"], (.45 * ss(-.5, 1, big + clump * .5))[..., None])
    mix(fox, H * .9)
    mix("deep", H * .6 * ss(.030, .012, np.abs(hf - .425) + np.abs(hx - .02) * .6) * ss(.60, .62, hz))
    mix("deep", H * .55 * ss(.045, .018, r["eye"]))
    line = np.interp(hf, [.27, .30, .335, .37, .40, .43, .47, .50], [.585, .610, .622, .612, .603, .602, .601, .596])
    mix("white", H * ss(.004, -.004, hz - line + edge * .9) * ss(.255, .275, hf))
    mix("grey", H * .35 * ss(.59, .57, hz))
    tear = np.abs(hz - np.interp(hf, [.40, .47], [.636, .603])) + ss(.0, .02, .405 - hf) * .1 + ss(0, .02, hf - .452) * .1
    mix("brown", H * .7 * ss(.007, .002, tear) * ss(.012, .02, hx))
    mouth = np.abs(hz - np.interp(hf, [.383, .40, .43, .46, .489], [.5905, .5835, .5800, .5815, .5850]))
    mix("skin", H * .9 * ss(.0024, .0006, mouth) * ss(.396, .425, hf))
    # Ears: black backs, pale insides with a darker middle
    mix("black", r["ear"] * (1 - r["inear"]) * ss(.18, .5, r["earpos"] + edge * 6))
    inner = lin(C["cream"], C["white"], ss(-1.5, 1.5, clump)[..., None])
    mix(inner, r["inear"])
    mix("black", r["inear"] * .8 * ss(.030, .0, np.abs(hx - .070) + edge) * ss(.9, .6, r["earpos"]))
    mix("black", r["inear"] * ss(.86, .95, r["earpos"]))
    # Tail: brown smudges, white tip
    t = r["tail"]
    mix("brown", t * .75 * ss(-.2, 1.0, clump * .8 + n[..., 2] * .7 + big * .3) * ss(.02, .15, r["tailpos"]))
    mix("black", t * .5 * ss(.06, .0, np.abs(r["tailpos"] - .70 + edge * 3)))
    mix("white", t * ss(-.02, .02, r["tailpos"] - .74 + edge * 5))
    # Strand contrast, stronger where the fur is long
    k = .07 + .07 * ss(.004, .03, L)
    c = c * np.clip(1 + k * fine + k * .7 * clump, .6, 1.35)[..., None]
    mix("skin", ss(1.24, 1.02, np.linalg.norm(p * [1, 1, 1] * np.where(p[..., :1] < 0, [-1, 1, 1], [1, 1, 1]) - shape.EYE, axis=-1) / shape.EYE_R / 1.02))
    mix("skin", ss(.022, .018, np.linalg.norm((p - shape.NOSE) * [1, 1, 1.1], axis=-1)))
    return np.clip(c, 0, 1)


def to_fox(a):
    return np.stack([a[..., 0], -a[..., 1], a[..., 2]], -1)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mesh_object(name, v, f):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], f.tolist())
    me.update()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


d = np.load(work + "/shape.npz")
hv, hf_ = d["v"], d["f"]
body = mesh_object("Fox", hv, hf_)
bpy.context.view_layer.objects.active = body
body.select_set(True)
if sum(p.normal.y * p.center.y for p in list(body.data.polygons)[::50]) < 0:
    body.data.flip_normals()
high_n = np.empty(len(hv) * 3, np.float32)
body.data.vertices.foreach_get("normal", high_n)
high_n = high_n.reshape(-1, 3)

# Fewer triangles on the trunk and tail, more on the face and paws.
P = to_fox(hv)
keep = np.clip(ss(.27, .33, P[:, 1]) * .9 + ss(.06, .04, P[:, 2]) * .8, 0, 1)
g = body.vertex_groups.new(name="keep")
for level in range(1, 11):
    ids = np.nonzero(np.round(keep * 10) == level)[0]
    if len(ids):
        g.add(ids.tolist(), level / 10, "REPLACE")
m = body.modifiers.new("d", "DECIMATE")
m.ratio = TRIS / len(hf_)
m.vertex_group = "keep"
m.invert_vertex_group = True
m.vertex_group_factor = .6
m.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier="d")
body.vertex_groups.clear()
me = body.data
me.shade_smooth()
nv = len(me.vertices)
v = np.empty(nv * 3, np.float32)
me.vertices.foreach_get("co", v)
v = v.reshape(-1, 3)
from scipy.spatial import cKDTree
n = high_n[cKDTree(hv).query(v)[1]]
print("low verts", nv, "tris", len(me.polygons))

e, L = fur(to_fox(v), to_fox(n))
at = me.attributes.new("_FUR", "FLOAT_VECTOR", "POINT")
fv = e * L[:, None]
at.data.foreach_set("vector", np.stack([fv[:, 0], -fv[:, 1], fv[:, 2]], 1).astype(np.float32).ravel())

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.004)
bpy.ops.object.mode_set(mode="OBJECT")

# Ambient occlusion per vertex
bvh = BVHTree.FromPolygons([tuple(q) for q in v], [tuple(p.vertices) for p in me.polygons])
dirs = unit(rng.standard_normal((48, 3)))
ao = np.zeros(nv)
for i in range(nv):
    w = dirs * np.sign(dirs @ n[i])[:, None] + n[i] * .3
    o = Vector(v[i] + n[i] * .004)
    ao[i] = np.mean([bvh.ray_cast(o, Vector(q), .16)[0] is None for q in w])
ao = .55 + .45 * ao

# Paint: rasterise every triangle into the texture and evaluate the colour there.
uv = np.empty(len(me.loops) * 2, np.float32)
me.uv_layers.active.data.foreach_get("uv", uv)
uv = uv.reshape(-1, 3, 2) * SIZE
tri = np.empty(len(me.loops), np.int32)
me.loops.foreach_get("vertex_index", tri)
tri = tri.reshape(-1, 3)
pos = np.zeros((SIZE, SIZE, 3), np.float32)
nor = np.zeros((SIZE, SIZE, 3), np.float32)
occ = np.zeros((SIZE, SIZE), np.float32)
hit = np.zeros((SIZE, SIZE), bool)
for t, ids in zip(uv, tri):
    lo = np.maximum(np.floor(t.min(0)).astype(int) - 1, 0)
    hi = np.minimum(np.ceil(t.max(0)).astype(int) + 1, SIZE - 1)
    X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5)
    a, b, c = t
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9:
        continue
    w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det
    w2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det
    w = np.stack([1 - w1 - w2, w1, w2], -1)
    ins = w.min(-1) > -.02
    yy, xx = (Y[ins] - .5).astype(int), (X[ins] - .5).astype(int)
    w = w[ins]
    pos[yy, xx], nor[yy, xx], occ[yy, xx], hit[yy, xx] = w @ v[ids], w @ n[ids], w @ ao[ids], True
col = colour(to_fox(pos[hit]).astype(np.float64), unit(to_fox(nor[hit]))) * occ[hit][:, None]
img = np.zeros((SIZE, SIZE, 3), np.float32)
img[hit] = col
near = distance_transform_edt(~hit, return_distances=False, return_indices=True)
img = img[near[0], near[1]]
Image.fromarray((img[::-1] * 255).astype(np.uint8)).save(work + "/coat.jpg", quality=88)
print("texture coverage", hit.mean().round(3))

# Eyes and nose: glossy parts with their own small texture (left half iris, right half nose).
S = 256
yy, xx = np.mgrid[0:S, 0:S]
rr = np.hypot(xx - S / 2 + .5, yy - S / 2 + .5) / (S / 2)
an = np.arctan2(yy - S / 2, xx - S / 2)
ray = sum(np.sin(an * k + ph) for k, ph in ((23, 1), (37, 2), (61, 4))) / 3
iris = lin(np.array([222, 138, 40.]), np.array([128, 62, 14.]), ss(.30, .66, rr + ray * .05)[..., None])
iris = lin(iris, np.array([18, 10, 8.]), np.maximum(ss(.29, .25, np.hypot((xx - S / 2) * 1.25, yy - S / 2) / (S / 2)), ss(.60, .72, rr))[..., None])
hl = ss(.12, .07, np.hypot(xx - S * .42, yy - S * .36) / (S / 2))
iris = lin(iris, np.array([255, 246, 230.]), hl[..., None])
eye_img = np.concatenate([iris, np.full((S, S, 3), (24, 19, 19.))], 1)
Image.fromarray(eye_img.astype(np.uint8)).save(work + "/eyes.png")


def ball(name, centre, radii, axis, region, seg=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2 + 2, radius=1)
    ob = bpy.context.object
    ob.name = name
    rot = Vector(axis).to_track_quat("Z", "Y")
    lay = ob.data.uv_layers.active
    for lp in ob.data.loops:
        q = ob.data.vertices[lp.vertex_index].co
        s = math.acos(max(-1, min(1, q.z))) / (math.pi / 2) / max(math.hypot(q.x, q.y), 1e-6)
        U, V = .5 + .5 * min(1, 1) * max(-1, min(1, q.x * s)), .5 + .5 * max(-1, min(1, q.y * s))
        lay.data[lp.index].uv = (region * .5 + U * .5, V)
    for q in ob.data.vertices:
        co = rot @ q.co if name != "Nose" else q.co
        q.co = Vector(centre) + Vector([co[i] * radii[i] for i in range(3)])
    ob.data.shade_smooth()
    return ob


E = shape.EYE
balls = [ball("Eye.L", (E[0], -E[1], E[2]), (shape.EYE_R,) * 3, (.54, -.84, -.02), 0),
         ball("Eye.R", (-E[0], -E[1], E[2]), (shape.EYE_R,) * 3, (-.54, -.84, -.02), 0),
         ball("Nose", (0, -shape.NOSE[1] + .001, shape.NOSE[2] + .003), (.0145, .0110, .0108), (0, -1, 0), 1, 16)]


def material(name, path, rough):
    mt = bpy.data.materials.new(name)
    nt = mt.node_tree
    b = next(q for q in nt.nodes if q.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = rough
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.abspath(path))
    t.image.pack()
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return mt


body.data.materials.clear()
body.data.materials.append(material("FoxCoat", work + "/coat.jpg", .85))
gl = material("FoxEyes", work + "/eyes.png", .18)
for o in bpy.context.selected_objects:
    o.select_set(False)
for o in balls:
    o.data.materials.clear()
    o.data.materials.append(gl)
    o.select_set(True)
bpy.context.view_layer.objects.active = balls[0]
bpy.ops.object.join()
balls[0].name = balls[0].data.name = "FoxEyes"
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(work + "/surface.blend"))

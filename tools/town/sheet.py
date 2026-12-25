"""One of Meshy's sheets -> all its pieces, light and in their real size, in one GLB with one shared set of pictures.
usage: python3 sheet.py <sheet>     in a folder with <sheet>_<n>_hi.npz and <sheet>_{base,meta,norm}.png from split.py
Nothing is drawn here: the shape is Meshy's with fewer triangles, the pictures are Meshy's, moved to the smaller shape."""
import os, sys, time
import bpy, numpy as np, xatlas, fast_simplification
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ember

T0 = time.time()
sheet = sys.argv[1]
# n: (name, size in m x/y/z with None for "as Meshy made it", triangles, triangles from further away..., options)
# y is always given or follows from x. origin: foot (middle of the foot), hinge (left edge), ridge (roof), back (hangs on a wall)
SHEETS = {
    "house-1": (2048, {
        0: ("wall", (2.5, 2.7, 0.3), 1500, [350]), 1: ("wall-window", (2.5, 2.7, 0.36), 3200, [600]), 2: ("wall-door", (2.5, 2.7, 0.32), 2000, [450]),
        3: ("door", (1.14, 1.95, 0.14), 700, [], "hinge"), 4: ("wall-open", (2.5, 2.7, 0.42), 2000, [450])}),
    "house-2": (2048, {
        0: ("roof", (2.54, 4.3, 0.36), 2600, [500], "ridge"), 1: ("gable", (5.3, 3.05, 0.4), 2200, [400]), 2: ("chimney", (0.9, 2.7, 0.8), 700, [150]),
        3: ("palisade", (2.05, 3.5, 0.45), 1200, [260]), 4: ("gate-post", (None, 5.0, None), 1800, [])}),
    "ground": (2048, {
        0: ("slab-square", (1.3, None, 1.3), 260, [70], "flat"), 3: ("slab-long", (1.9, None, 1.25), 300, [80], "flat"), 5: ("slab-odd", (1.4, None, 1.4), 260, [70], "flat"),
        1: ("kerb", (1.25, None, 0.36), 200, [60], "flat"), 2: ("step-large", (1.1, None, 1.1), 240, [70], "flat"), 4: ("step-small", (0.75, None, 0.75), 180, [60], "flat"),
        6: ("pebbles", (0.8, None, 0.75), 240, [60], "flat")}),
    "plants": (2048, {
        0: ("grass", (None, 0.36, None), 700, [260, 150]), 1: ("flowers", (None, 0.46, None), 1100, [350]), 2: ("grass-tall", (None, 0.8, None), 1000, [320]),
        3: ("leaves", (1.0, None, None), 500, [160]), 4: ("fern", (None, 0.55, None), 1000, [320]), 5: ("ivy", (None, 1.7, None), 1600, [450], "back")}),
    "woods": (2048, {
        0: ("conifer", (None, 9.0, None), 5000, [1500, 420]), 2: ("tree", (None, 8.0, 5.6), 9000, [2600, 1300]), 4: ("bush", (None, 1.35, None), 2600, [1200]),
        1: ("rock", (None, 1.1, None), 1200, [350, 100]), 3: ("log", (None, 0.95, None), 2200, [600, 160])}),
    "indoors": (2048, {
        0: ("table", (1.8, 0.8, 1.05), 1800, []), 2: ("bench", (1.7, 0.46, 0.5), 1000, []), 4: ("bed", (1.35, 1.35, 2.1), 2600, []),
        1: ("hearth", (2.0, 2.0, 1.0), 4000, []), 3: ("shelf", (1.7, 1.3, 0.55), 3600, []), 5: ("barrel", (None, 0.95, None), 1200, [300])}),
    "outdoors": (2048, {
        0: ("well", (None, 2.6, None), 4200, [900]), 1: ("crystal-foot", (2.0, 0.8, 2.0), 1200, []), 3: ("crystal", (None, 1.5, None), 700, []),
        5: ("base", (3.2, 0.55, 3.2), 1200, []), 4: ("cart", (None, 1.15, None), 3600, [800]), 6: ("anvil", (None, 0.95, None), 1200, []), 7: ("lantern", (None, 3.0, None), 2600, [600])}),
    # The gorge. ("face", a): turned by a (radians) until its front looks to +z. ("top", a): the same, origin on what one walks on
    "gorge-inn": (2048, {
        0: ("inn", (None, 8.6, None), 26000, []), 1: ("tower", (None, 8.8, None), 20000, [])}),
    "gorge-hall": (2048, {
        0: ("hall", (None, 5.2, 9.8), 22000, [], ("face", 0)), 1: ("forge", (None, 5.6, None), 18000, [], ("snap", -0.55))}),
    "gorge-mill": (2048, {
        0: ("mill", (None, 5.8, None), 22000, [], ("face", -0.6)), 1: ("cottage", (None, 3.9, None), 17000, [], ("face", -0.5))}),
    "gorge-rocks": (2048, {
        0: ("cliff-long", (4.2, None, None), 1500, [], "cliff"), 2: ("cliff-low", (2.7, None, None), 1100, [], "cliff"), 4: ("cliff-tall", (2.6, None, None), 1300, [], "cliff"),
        1: ("stairs", (2.8, None, None), 1300, []), 3: ("stone-wall", (2.6, None, None), 700, []), 5: ("boulders", (2.2, None, None), 700, [])}),
    "gorge-bridge": (2048, {
        0: ("bridge", (8.0, None, None), 5000, [], ("snap", 0.7)), 1: ("stream", (5.6, None, None), 1100, [], ("top", 0)), 2: ("railing", (2.2, None, None), 420, []),
        3: ("boardwalk", (4.0, None, None), 1800, [], ("snap", 0.6)), 4: ("banner", (0.9, None, None), 500, [])}),
    "gorge-floor": (2048, {
        0: ("plaza", (13.6, None, None), 9000, [], ("top", 0)), 2: ("cobbles", (3.0, None, None), 1500, [], ("top", 1.5708)), 4: ("earth-path", (2.8, None, None), 800, [], ("top", 1.5708)),
        1: ("turf", (2.7, None, None), 1300, [], ("top", 0)), 3: ("roots", (1.9, None, None), 1400, [], ("top", 0))}),
    "gorge-things": (2048, {
        0: ("stall", (2.7, None, None), 4500, [], ("snap", 0.6)), 1: ("firewood", (2.3, None, None), 2600, [], ("snap", 0.6)), 2: ("hang-lantern", (None, 1.0, None), 1200, [], ("snap", 0.6)),
        3: ("crates", (1.7, None, None), 1800, [], ("snap", 0.6)), 4: ("flower-box", (1.4, None, None), 3000, [], ("snap", 0.6)), 5: ("sacks", (1.3, None, None), 1400, [], ("snap", 0.6)),
        6: ("flower-barrel", (None, 1.45, None), 2600, []), 7: ("draw-well", (None, 2.7, None), 3600, [], ("snap", 0.6)), 8: ("laundry", (3.0, None, None), 1800, [], ("snap", 0.8))}),
    # Takes the place of "woods", whose leaves were too coarse from near
    "trees": (2048, {
        0: ("maple", (None, 8.4, None), 14000, [3400, 900]), 2: ("golden", (None, 7.2, None), 13000, [3200, 850]), 4: ("conifer", (None, 9.4, None), 7000, [1700, 420]),
        1: ("bush", (None, 1.35, None), 3600, [1000]), 3: ("bush-green", (None, 1.25, None), 4000, [1100])}),
    # Furniture that belongs to one room each
    "rooms": (2048, {
        0: ("workbench", (2.3, None, None), 6500, [], ("snap", 0.45)), 1: ("chair", (None, 1.6, None), 2600, [], ("snap", 0.45)), 2: ("counter", (2.5, None, None), 4500, [], ("snap", -0.45)),
        3: ("lantern-rack", (None, 2.05, None), 7000, [], ("snap", -0.3)), 4: ("millstones", (2.1, None, None), 3200, [], ("snap", -0.45)), 5: ("chest", (1.05, None, None), 2000, [], ("snap", 0.45))}),
    # People and the wolf get their skeletons afterwards (people.py)
    "people-1": (2048, {0: ("kol", (None, 1.94, None), 13000, []), 1: ("maja", (None, 1.66, None), 13000, []), 2: ("jory", (None, 1.74, None), 12000, [])}),
    "people-2": (2048, {0: ("halvard", (None, 1.86, None), 14000, []), 1: ("berta", (None, 1.32, None), 12000, []), 2: ("baker", (None, 1.72, None), 12000, [])}),
    "people-3": (2048, {0: ("farmer", (None, 1.82, None), 12000, []), 1: ("girl", (None, 1.2, None), 11000, []), 2: ("boy", (None, 1.12, None), 11000, [])}),
    "korbi": (2048, {0: ("korbi", (None, 1.92, None), 15000, [])}),
    "ferenc": (2048, {0: ("ferenc", (None, 1.84, None), 14000, []), 1: ("ribbon", (0.5, None, None), 1500, []), 2: ("pole", (None, 1.9, None), 1600, [])}),
    "wolf": (2048, {0: ("wolf", (None, 1.2, None), 14000, [])}),
}
HEAD = {"kol": 0.2, "maja": 0.24, "jory": 0.22, "halvard": 0.24, "berta": 0.31, "baker": 0.24, "farmer": 0.22, "girl": 0.32, "boy": 0.33, "korbi": 0.2, "ferenc": 0.24}  # its part of the height
# Cut out of a finished piece, in its metres: the lamp comes off its post, and hangs from its own origin
CUT = {"lantern": ("lamp", lambda c: (c[:, 0] > 0.15) & (c[:, 1] < 2.3), (0.47, 2.3, 0.34))}
GLOW = {"inn", "tower", "hall", "forge", "mill", "cottage", "hang-lantern", "wall-window", "crystal", "hearth", "lantern"}
SIZE, PIECES = SHEETS[sheet]


def turn(P):
    """Turns a flat piece so that its longest edges lie along x and z."""
    from scipy.spatial import ConvexHull
    q = P[:, [0, 2]]
    h = q[ConvexHull(q).vertices]
    best = min(np.linspace(0, np.pi / 2, 181), key=lambda a: np.prod(np.ptp(h @ np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]), axis=0)))
    R = np.array([[np.cos(best), -np.sin(best)], [np.sin(best), np.cos(best)]])
    if np.ptp(h @ R, axis=0)[0] < np.ptp(h @ R, axis=0)[1]:
        R = R @ np.array([[0, -1], [1, 0]])
    out = P.copy()
    out[:, [0, 2]] = q @ R
    return out


def face(P, a, snap=False):
    """Turns a piece that stands at an angle on the sheet. snap: exactly along its longest edges, whichever way is nearest to a."""
    if snap:
        from scipy.spatial import ConvexHull
        q = P[:, [0, 2]][ConvexHull(P[:, [0, 2]]).vertices]
        area = lambda t: np.prod(np.ptp(np.stack([q[:, 0] * np.cos(t) - q[:, 1] * np.sin(t), q[:, 0] * np.sin(t) + q[:, 1] * np.cos(t)], 1), axis=0))
        a = min(np.linspace(a - 0.4, a + 0.4, 161), key=area)
    out = P.copy()
    out[:, 0] = P[:, 0] * np.cos(a) - P[:, 2] * np.sin(a)
    out[:, 2] = P[:, 0] * np.sin(a) + P[:, 2] * np.cos(a)
    return out


def tread(P, F):
    """How high the ground on top of a piece lies, tufts and kerbs left out: where most of what looks up is."""
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    y = P[F].mean(1)[:, 1]
    up = (n[:, 1] > 0.85 * np.linalg.norm(n, axis=1)) & (y > P[:, 1].min() + 0.35 * np.ptp(P[:, 1]))
    o = np.argsort(y[up])
    w = np.cumsum(n[up][o, 1])
    return y[up][o][np.searchsorted(w, w[-1] / 2)]


def fit(P, size, how="foot", F=None):
    """Meshy's units -> metres, origin where the game wants it. Front to +z, up +y."""
    if isinstance(how, tuple):
        how, a = how
        P = face(P, a, how == "snap")
    if how == "cliff":
        P = face(P, 0, True)
    if how == "flat":
        P = turn(P)
    lo, hi = P.min(0), P.max(0)
    ext = hi - lo
    known = [s / e for s, e in zip(size, ext) if s]
    even = size[1] / ext[1] if size[1] else known[0]
    k = np.array([s / e if s else even for s, e in zip(size, ext)])
    if how == "flat":
        k[1] = 2.5
    middle = (lo + hi) / 2
    P = (P - [middle[0], lo[1], middle[2]]) * k
    if how in ("top", "cliff"):
        P[:, 1] -= tread(P, F)
    if how == "cliff":  # its upper edge is where it begins
        P[:, 2] -= np.percentile(P[P[:, 1] > -0.25 * np.ptp(P[:, 1]), 2], 98)
    if how == "hinge":
        P[:, 0] -= P[:, 0].min()
    if how == "back":
        P[:, 2] -= P[:, 2].min()
    if how == "ridge":  # lies flat, from the ridge at z = 0 down towards +z, its thatch up
        P = np.stack([P[:, 0], P[:, 2], P[:, 1].max() - P[:, 1]], 1)
    return P


def few(P, F, n):
    p, f = P.astype("f4"), F.astype("i4")
    while len(f) > n * 1.02:
        before = len(f)
        p, f = fast_simplification.simplify(p, f, target_reduction=min(0.985, 1 - n / len(f)), agg=4)
        if len(f) > before * 0.97:
            break
    return p.astype(float), f


def mesh(name, P, F, uv=None):
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(P)); m.vertices.foreach_set("co", np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).astype("f4").ravel())
    m.loops.add(len(F) * 3); m.loops.foreach_set("vertex_index", F.astype("i4").ravel())
    m.polygons.add(len(F)); m.polygons.foreach_set("loop_start", np.arange(0, len(F) * 3, 3, dtype="i4"))
    if uv is not None:
        m.uv_layers.new(name="uv").data.foreach_set("uv", uv.astype("f4").ravel())
    m.validate(); m.update(); m.shade_smooth()
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    return o


bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
high, low, spans, at = [], [], {}, 0
real = {}
for n, spec in PIECES.items():
    name, size, tris, further, *how = spec
    z = np.load(f"{sheet}_{n}_hi.npz")
    P, F = z["P"].astype(float), z["F"]
    high.append((P, F, z["UV"]))
    p, f = few(P, F, tris)
    # The metres follow from the reduced shape; the pictures are moved while everything still lies on Meshy's sheet
    real[name] = (fit(p, size, *(how or ["foot"]), F=f), further)
    low.append((p, f)); spans[name] = (at, len(f)); at += len(f)
    print(name, len(F), "->", len(f), "size", np.ptp(real[name][0], axis=0).round(2), flush=True)
add = lambda parts: (np.concatenate([p[0] for p in parts]), np.concatenate([p[1] + o for p, o in zip(parts, np.cumsum([0] + [len(p[0]) for p in parts]))]))
HP, HF = add(high)
LP, LF = add(low)
atlas = xatlas.Atlas()
# Charts by real size, so that every piece is equally sharp
RP = np.concatenate([real[s[0]][0] for s in PIECES.values()])
weight = np.concatenate([np.full(len(real[s[0]][0]), 1 / max(1.0, (np.ptp(real[s[0]][0], axis=0).max() / 2.4)) ** 0.75) for s in PIECES.values()])
k = 0
for spec in PIECES.values():  # faces are what one looks at
    P = real[spec[0]][0]
    if spec[0] in HEAD:
        high_up = P[:, 1] / P[:, 1].max()
        weight[k:k + len(P)] *= 1 + 0.9 * np.clip((high_up - 1 + HEAD[spec[0]]) / 0.03, 0, 1)
    if spec[0] == "korbi":  # the drawing on his left arm
        on = np.clip((P[:, 0] - 0.22) / 0.03, 0, 1) * np.clip((P[:, 1] - 0.86) / 0.03, 0, 1) * np.clip((1.36 - P[:, 1]) / 0.03, 0, 1)
        weight[k:k + len(P)] *= 1 + 0.9 * on
    k += len(P)
atlas.add_mesh((RP * weight[:, None]).astype("f4"), LF.astype("u4"))
co = xatlas.ChartOptions(); co.max_iterations = 2
po = xatlas.PackOptions(); po.padding = 5; po.resolution = SIZE; po.bruteForce = False
atlas.generate(co, po)
_, ix, uv = atlas[0]
print("atlas", atlas.width, atlas.height, "use", round(float(atlas.utilization), 2) if np.isscalar(atlas.utilization) else atlas.utilization, round(time.time() - T0), "s", flush=True)
hi = mesh("hi", HP, HF, np.concatenate([h[2] for h in high]))
lo = mesh("lo", LP, LF, uv[ix])
lo.data.set_sharp_from_angle(angle=np.radians(55))


def node_material(kind, file):
    a = bpy.data.materials.new(kind); a.use_nodes = True; nt = a.node_tree
    x = nt.nodes.new("ShaderNodeTexImage"); x.image = bpy.data.images.load(os.path.abspath(file)); x.image.colorspace_settings.name = "sRGB" if kind == "color" else "Non-Color"
    if kind == "normal":
        q = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(x.outputs[0], q.inputs["Color"]); nt.links.new(q.outputs[0], nt.nodes["Principled BSDF"].inputs["Normal"])
    else:
        e = nt.nodes.new("ShaderNodeEmission"); nt.links.new(x.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], nt.nodes["Material Output"].inputs[0])
    return a


S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.use_denoising = False; S.render.threads_mode = "FIXED"; S.render.threads = 2
bk = S.render.bake; bk.use_selected_to_active = True; bk.margin = 8
gorge = sheet.startswith("gorge-") or sheet in ("rooms", "trees")  # a phone has to hold all of them at once
leafy = sheet in ("plants", "woods", "trees", "ferenc")  # thin and far from the smaller shape: leaves, curls
bk.cage_extrusion = 0.02 if leafy else 0.008; bk.max_ray_distance = 0.05 if leafy else 0.02
lm = bpy.data.materials.new("lo"); lm.use_nodes = True; lo.data.materials.append(lm)
target = lm.node_tree.nodes.new("ShaderNodeTexImage"); lm.node_tree.nodes.active = target
hi.data.materials.append(None)
hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
os.makedirs("out", exist_ok=True)
files = {}
for kind, source in (("color", "base"), ("orm", "meta"), ("normal", "norm")):
    size = SIZE if kind == "color" or (kind == "normal" and not gorge) else SIZE // 2
    hi.data.materials[0] = node_material(kind, f"{sheet}_{source}.png")
    i = bpy.data.images.new(kind, size, size); i.colorspace_settings.name = "sRGB" if kind == "color" else "Non-Color"
    target.image = i; S.cycles.samples = 4
    bpy.ops.object.bake(type="NORMAL" if kind == "normal" else "EMIT")
    files[kind] = os.path.abspath(f"out/{sheet}_{kind}.png"); i.filepath_raw = files[kind]; i.file_format = "PNG"; i.save()
print("baked", round(time.time() - T0), "s", flush=True)
bpy.data.objects.remove(hi); bpy.data.objects.remove(lo)
if "ferenc" in spans:  # Meshy left the gaps between his curls black or grey: they get the shade of the hair around them
    from PIL import ImageDraw
    first, n = spans["ferenc"]
    c = np.asarray(Image.open(files["color"]).convert("RGB")).astype("f4")
    only = Image.new("L", (SIZE, SIZE)); d = ImageDraw.Draw(only)
    crown = real["ferenc"][0][LF[first:first + n] - LF[first:first + n].min()][:, :, 1].min(1) > 1.64
    for t in uv[ix].reshape(-1, 3, 2)[first:first + n][crown]:
        d.polygon([(x * SIZE, (1 - y) * SIZE) for x, y in t], fill=255, outline=255)
    on = np.asarray(only) > 0
    bad = on & ((c[..., 0] < 52) | (c[..., 2] > c[..., 0] * 0.85))
    print("gaps", round(bad.sum() / on.sum(), 3))
    c[bad] = np.median(c[on & ~bad], 0) * 0.5
    Image.fromarray(c.astype("u1")).save(files["color"])
if set(spans) & set(ember.CLOTH):
    corners = uv[ix].reshape(-1, 3, 2)
    heights = lambda name: (lambda y: (y - y.min()) / np.ptp(y))(real[name][0][:, 1])
    ember.dress(files["color"], {n: (heights(n)[LF[a:a + m] - LF[a:a + m].min()], corners[a:a + m]) for n, (a, m) in spans.items() if n in ember.CLOTH})
# Where the finer shape was not met the pictures stay empty: flat and dull instead of black
for kind, plain in (("normal", (128, 128, 255)), ("orm", (255, 205, 0))):
    c = np.array(Image.open(files[kind]).convert("RGB"))
    c[c.max(2) < 8] = plain
    Image.fromarray(c).save(files[kind])

final = bpy.data.materials.new(f"town-{sheet}"); final.use_nodes = True; nt = final.node_tree; B = nt.nodes["Principled BSDF"]
def picture(file, space):
    x = nt.nodes.new("ShaderNodeTexImage"); x.image = bpy.data.images.load(file); x.image.colorspace_settings.name = space
    return x
nt.links.new(picture(files["color"], "sRGB").outputs[0], B.inputs["Base Color"])
q = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(picture(files["orm"], "Non-Color").outputs[0], q.inputs[0])
nt.links.new(q.outputs[1], B.inputs["Roughness"]); nt.links.new(q.outputs[2], B.inputs["Metallic"])
k = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(picture(files["normal"], "Non-Color").outputs[0], k.inputs["Color"]); nt.links.new(k.outputs[0], B.inputs["Normal"])
luv = uv[ix].reshape(-1, 3, 2)
if GLOW & set(spans):  # window panes, lanterns, crystal, fire: the bright warm part of Meshy's own picture shines
    from PIL import ImageDraw
    c = np.asarray(Image.open(files["color"]).convert("RGB")).astype("f4") / 255
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    shine = np.clip((r - 0.72) / 0.12, 0, 1) * np.clip((r - b - 0.35) / 0.15, 0, 1) * np.clip((g - 0.33) / 0.12, 0, 1)
    only = Image.new("L", (SIZE, SIZE)); d = ImageDraw.Draw(only)
    for name in GLOW & set(spans):
        a, n = spans[name]
        for t in luv[a:a + n]:
            d.polygon([(x * SIZE, (1 - y) * SIZE) for x, y in t], fill=255)
    e = c * (shine * (np.asarray(only) / 255))[..., None]
    files["glow"] = os.path.abspath(f"out/{sheet}_glow.png")
    Image.fromarray((e * 255).astype("u1")).resize((SIZE // 2,) * 2, Image.LANCZOS).save(files["glow"])
    nt.links.new(picture(files["glow"], "sRGB").outputs[0], B.inputs["Emission Color"]); B.inputs["Emission Strength"].default_value = 1
start = 0
for spec, (p, f) in zip(PIECES.values(), low):
    name = spec[0]; P, further = real[name]; a, n = spans[name]
    levels = [None, *further]
    parts = [(name, np.ones(len(f), bool), (0, 0, 0))]
    if name in CUT:
        other, inside, origin = CUT[name]
        k = inside(P[f].mean(1))
        parts = [(name, ~k, (0, 0, 0)), (other, k, origin)]
    for (name, k, origin), (level, tris) in [(part, x) for part in parts for x in enumerate(levels)]:
        o = mesh(f"{name}_{level}", P - origin, f[k], luv[a:a + n][k].reshape(-1, 2))
        o.data.materials.append(final)
        bpy.context.view_layer.objects.active = o
        if tris:
            d = o.modifiers.new("d", "DECIMATE"); d.ratio = tris / n; d.use_collapse_triangulate = True
            for x in S.objects: x.select_set(x is o)
            bpy.ops.object.modifier_apply(modifier="d")
        o.data.set_sharp_from_angle(angle=np.radians(180 if leafy else 55))
for x in S.objects: x.select_set(True)
bpy.ops.export_scene.gltf(filepath=f"out/{sheet}.glb", use_selection=True, export_format="GLB", export_image_format="WEBP", export_image_quality=80, export_yup=True, export_animations=False)
print(sheet, "MB", round(os.path.getsize(f"out/{sheet}.glb") / 1e6, 2), round(time.time() - T0), "s")

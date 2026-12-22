"""Step 4: skeleton, weights, clips and the GLB.

    python rig.py <work dir> <out.glb>

Every clip is in place (the game moves the wolf). Legs are solved with two-bone IK in the
wolf's side plane from foot paths, so planted paws do not slide at the clip's own speed.
Scales, crystals and claws are stone: each one follows the skin at its root and never bends.
Vectors are (x, forward, up); Blender's are (x, -forward, up).
"""
import sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Matrix, Vector
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
import shape
from dress import BODY, TOOTH, EYE, ss

work, out = sys.argv[1:3]
FPS = 30
T = [np.array(q, float) for q, _ in shape.TAIL]

BONES = {  # name: (head, tail, parent)
    "root": ((0, 0, 0), (0, .20, 0), None),
    "hips": ((0, -.370, .800), (0, -.160, .815), "root"),
    "spine": ((0, -.160, .815), (0, .080, .825), "hips"),
    "chest": ((0, .080, .825), (0, .300, .840), "spine"),
    "neck1": ((0, .300, .840), (0, .470, .900), "chest"),
    "neck2": ((0, .470, .900), (0, .630, .940), "neck1"),
    "head": ((0, .630, .940), (0, .930, .880), "neck2"),
    "jaw": (tuple(shape.JAW), (0, .850, .722), "head"),
}
for i, (a, b) in enumerate([(0, 1), (1, 2), (2, 3), (3, 4), (4, 6)]):
    BONES[f"tail{i + 1}"] = (T[a], T[b], f"tail{i}" if i else "hips")
# shoulder, elbow, wrist, ball, toes / hip, stifle, hock, ball, toes
FORE = [(.160, .385, .740), (.192, .262, .500), (.206, .345, .150), (.210, .385, .045), (.210, .470, .015)]
HIND = [(.118, -.330, .740), (.168, -.265, .475), (.164, -.462, .255), (.172, -.435, .050), (.172, -.330, .015)]
for s, sx in (("L", 1), ("R", -1)):
    f = lambda q: (q[0] * sx, q[1], q[2])
    BONES["ear." + s] = (f(shape.EAR[0]), f(shape.EAR[1]), "head")
    for names, pts, par in ((("upperarm", "forearm", "wrist", "paw"), FORE, "chest"),
                            (("thigh", "shin", "hock", "foot"), HIND, "hips")):
        for i, nm in enumerate(names):
            BONES[f"{nm}.{s}"] = (f(pts[i]), f(pts[i + 1]), f"{names[i - 1]}.{s}" if i else par)
BONES = {k: (np.array(a, float), np.array(b, float), p) for k, (a, b, p) in BONES.items()}

import dress
raw = np.load(work + "/shape.npz")
sv, sf = dress.decimate(raw["v"].astype(float), raw["f"], 9000, np.zeros(len(raw["v"])))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
S = np.diag([1.0, -1.0, 1.0])


def mesh(name, v, f):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", (v @ S).astype(np.float32).ravel())
    me.loops.add(len(f) * 3)
    me.loops.foreach_set("vertex_index", f[:, ::-1].astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, len(f) * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


arm = bpy.data.objects.new("WolfRig", bpy.data.armatures.new("WolfRig"))
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for k, (a, b, p) in BONES.items():
    e = arm.data.edit_bones.new(k)
    e.head, e.tail = Vector(S @ a), Vector(S @ b)
    e.align_roll(Vector((0, -1, 0)) if k.startswith("ear") else Vector((0, 0, 1)))
    if p:
        e.parent = arm.data.edit_bones[p]
    e.use_deform = k not in ("root", "jaw")
bpy.ops.object.mode_set(mode="OBJECT")

# Weights are solved on the smooth body and then looked up from the nearest skin.
skin = mesh("skin", sv, sf)
# an even, closed skin: slivers and crumbs left by the decimation stop the solver
even = skin.modifiers.new("Remesh", "REMESH")
even.mode, even.voxel_size = "VOXEL", .012
even = bpy.data.meshes.new_from_object(skin.evaluated_get(bpy.context.evaluated_depsgraph_get()))
skin.modifiers.clear()
skin.data = even
sv = np.array([v.co[:] for v in even.vertices]) @ S
skin.select_set(True)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
names = [g.name for g in skin.vertex_groups]
W = np.zeros((len(sv), len(names)))
for v in skin.data.vertices:
    for g in v.groups:
        W[v.index, g.group] = g.weight
bare = W.sum(1) < .01
print("skin without weight:", bare.sum())
if bare.sum() > len(W) * .02:
    raise SystemExit("automatic weights failed")
if bare.any():
    W[bare] = W[~bare][cKDTree(sv[~bare]).query(sv[bare])[1]]
W /= W.sum(1, keepdims=True)
bpy.data.objects.remove(skin)

d = np.load(work + "/surface.npz")
V, F, kind, base = d["v"].astype(float), d["f"], d["kind"], d["base"].astype(float)
root = np.where((kind == BODY)[:, None], V, base)
dist, idx = cKDTree(sv).query(root, k=4)
w = 1 / np.maximum(dist, 1e-3)
G = (W[idx] * w[..., None]).sum(1) / w.sum(1, keepdims=True)
H = names.index("head")
# the face is one stone; only the jaw opens
face = ss(.66, .74, root[:, 1]) * (root[:, 2] < 1.02)
ears = [names.index("ear.L"), names.index("ear.R")]
only = np.zeros_like(G)
only[:, H] = 1
G = G + (only - G) * face[:, None]
under = np.degrees(np.arctan2(root[:, 2] - shape.JAW[2], np.maximum(root[:, 1] - shape.JAW[1], .004)))
jaw = ss(-8, -26, under) * ss(.690, .760, root[:, 1])
teeth = (kind == TOOTH) & (V[:, 1] > .7)
jaw = np.where(teeth, (base[:, 2] < .815) * 1.0, np.where(kind == EYE, 0, jaw))
G = np.concatenate([G * (1 - jaw[:, None]), jaw[:, None]], 1)
names.append("jaw")
claws = (kind == TOOTH) & (V[:, 1] < .7)
top = np.sort(G, 1)[:, -4][:, None]
G = np.where(G >= np.maximum(top, .01), G, 0)
G /= G.sum(1, keepdims=True)

body = mesh("IceWolf", V, F)
me = body.data
uv = me.uv_layers.new(name="UVMap")
uu = d["uv"][F[:, ::-1]].copy()
uu[..., 1] = 1 - uu[..., 1]
uv.data.foreach_set("uv", uu.astype(np.float32).ravel())
me.normals_split_custom_set((d["n"][:, ::-1].reshape(-1, 3) @ S).tolist())
for j, nm in enumerate(names):
    g = body.vertex_groups.new(name=nm)
    for i in np.nonzero(G[:, j])[0]:
        g.add([int(i)], float(G[i, j]), "REPLACE")
body.parent = arm
body.modifiers.new("Armature", "ARMATURE").object = arm
arm.data.bones["jaw"].use_deform = True

mt = bpy.data.materials.new("IceWolf")
nt = mt.node_tree
bsdf = nt.nodes["Principled BSDF"]


def image(name, space):
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.abspath(f"{work}/{name}.jpg"))
    t.image.colorspace_settings.name = space
    t.image.pack()
    return t.outputs["Color"]


nt.links.new(image("base", "sRGB"), bsdf.inputs["Base Color"])
nt.links.new(image("glow", "sRGB"), bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.6
sep = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(image("rough", "Non-Color"), sep.inputs[0])
nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
nm = nt.nodes.new("ShaderNodeNormalMap")
nt.links.new(image("normal", "Non-Color"), nm.inputs["Color"])
nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
me.materials.append(mt)

# ---- posing -------------------------------------------------------------------------

def Rx(a):  # pitch: positive lifts what is in front
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def Rz(a):  # yaw: positive turns the front to +x (the wolf's left)
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])


def Ry(a):  # roll
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def ang(v):
    return math.atan2(v[2], v[1])


SPINE = ["hips", "spine", "chest", "neck1", "neck2", "head"]


def pose(move=(0, 0), pitch=0, flex=0, roll=0, neck=0, head=0, yaw=0, tail=0, curl=0, sway=(0, 0), ears=0, jaw=.36, feet=None):
    """move: hips forward/up; flex > 0 arches the back; feet: {fore.L: (df, dz, bend)} from rest;
    jaw: how far it is closed (radians, 0 = the gape of the concept art)."""
    R, P = {"root": np.eye(3)}, {"root": np.zeros(3)}

    def put(k, r, at=None):
        a, _, p = BONES[k]
        P[k] = P[p] + R[p] @ (a - BONES[p][0]) if at is None else at
        R[k] = r
    put("hips", Rx(pitch + flex) @ Ry(roll), BONES["hips"][0] + [0, move[0], move[1]])
    put("spine", R["hips"] @ Rx(-flex * .7))
    put("chest", R["spine"] @ Rx(-flex * 1.1) @ Ry(-roll))
    put("neck1", R["chest"] @ Rx(neck * .5) @ Rz(yaw * .25))
    put("neck2", R["neck1"] @ Rx(neck * .5) @ Rz(yaw * .3))
    put("head", R["neck2"] @ Rx(head) @ Rz(yaw * .45))
    put("jaw", R["head"] @ Rx(jaw))
    for i in range(5):
        k = f"tail{i + 1}"
        w = sway[0] * math.sin(sway[1] - i * .75) * (.5 + .2 * i)
        put(k, (R["hips"] if i == 0 else R[f"tail{i}"]) @ Rx(-(tail * (.6 if i == 0 else .1) + curl * i * .25)) @ Rz(w))
    for s in "LR":
        e = ears if np.isscalar(ears) else ears["LR".index(s)]
        put("ear." + s, R["head"] @ Rx(e))
        for kind, names, par, pts, side in (("fore", ("upperarm", "forearm", "wrist", "paw"), "chest", FORE, -1),
                                            ("hind", ("thigh", "shin", "hock", "foot"), "hips", HIND, 1)):
            df, dz, bend = (feet or {}).get(f"{kind}.{s}", (0, 0, 0))
            k = [f"{n}.{s}" for n in names]
            J = [BONES[q][0] for q in k]
            put(k[0], np.eye(3))
            root = P[k[0]]
            ball = J[3] + [0, df, dz]
            ankle = ball + Rx(-bend) @ (J[2] - J[3])
            l1, l2 = (np.hypot(*(b - a)[1:]) for a, b in ((J[0], J[1]), (J[1], J[2])))
            d = (ankle - root)[1:]
            L = min(np.hypot(*d), (l1 + l2) * .995)
            L = max(L, abs(l1 - l2) * 1.05)
            base = math.atan2(d[1], d[0])
            off = math.acos(np.clip((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1))
            a1 = base + side * off                       # fore: elbow back, hind: knee forward
            knee = np.array([math.cos(a1), math.sin(a1)]) * l1
            a2 = math.atan2(*(np.array([math.cos(base), math.sin(base)]) * L - knee)[::-1])
            for q, a, rest in ((k[0], a1, J[1] - J[0]), (k[1], a2, J[2] - J[1])):
                put(q, Rx(a - ang(rest)))
            put(k[2], Rx(-bend))
            put(k[3], Rx(-max(bend, 0) * 1.15 * min(max(dz, 0) / .11, 1)))  # toes stay flat until the paw is up
    return R, P


for b in arm.pose.bones:
    b.rotation_mode = "QUATERNION"
REST = {b.name: b.matrix_local.copy() for b in arm.data.bones}
last = {}


def key(frame, posed):
    R, P = posed
    M = {}
    for k in BONES:
        r = Matrix((S @ R[k] @ S).tolist())
        a = Vector(S @ BONES[k][0])
        M[k] = Matrix.Translation(Vector(S @ P[k])) @ r.to_4x4() @ Matrix.Translation(-a) @ REST[k]
    for k, (_, _, p) in BONES.items():
        if k == "root":
            continue
        pb = arm.pose.bones[k]
        basis = (REST[p].inverted() @ REST[k]).inverted() @ (M[p].inverted() @ M[k])
        q = basis.to_quaternion()
        if k in last and q.dot(last[k]) < 0:
            q.negate()
        last[k] = q
        pb.rotation_quaternion = q
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if k == "hips":
            pb.location = basis.to_translation()
            pb.keyframe_insert("location", frame=frame)


arm.animation_data_create()


def clip(name, seconds, fn, loop=True, **props):
    last.clear()
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    n = round(seconds * FPS)
    for i in range(n + 1):
        key(i, fn((i % n if loop else i) / n))
    act["loop"] = loop
    for a, b in props.items():
        act[a] = b


TAU = math.tau


def step(t, duty, reach, lift, centre=0, bend=1.0):
    """One foot: planted for `duty` of the cycle moving back at ground speed, then swung forward."""
    t %= 1
    if t < duty:
        u = t / duty
        return centre + reach * (.5 - u), 0.0, bend * (.55 * max(0, (u - .6) / .4) ** 2)
    u = (t - duty) / (1 - duty)
    s = u * u * (3 - 2 * u)
    over = .10 * math.sin(math.pi * u) * u                # reach a little past, then settle back
    f = centre + reach * (-.5 + s + over)
    return f, lift * math.sin(math.pi * u ** .8) ** 1.1, bend * float(PchipInterpolator([0, .3, .7, 1], [.55, 1.15, .35, 0])(u))


def gait(phases, duty, reach, lift, centre, bend):
    return lambda t: {k: step(t - p, duty, reach, lift[k[:4] == "hind"], centre[k[:4] == "hind"], bend[k[:4] == "hind"]) for k, p in phases.items()}


def walk(t, g=gait({"hind.L": 0, "fore.L": .25, "hind.R": .5, "fore.R": .75}, .63, .9 * .95 * .63, (.075, .07), (.0, .02), (.9, .7))):
    # a prowl: head low, shoulders rolling
    return pose(move=(0, -.030 + .010 * math.cos(2 * TAU * t)), roll=.045 * math.sin(TAU * t), neck=-.26 + .04 * math.sin(2 * TAU * t),
                head=.16 - .02 * math.sin(2 * TAU * t), tail=.06, curl=.04, sway=(.11, TAU * t), jaw=.40 + .03 * math.sin(TAU * t), feet=g(t))


def trot(t, g=gait({"hind.L": 0, "fore.R": .0, "hind.R": .5, "fore.L": .5}, .45, 2.3 * .5333 * .45, (.13, .11), (.0, .02), (1.1, .9))):
    return pose(move=(0, -.030 - .020 * math.cos(2 * TAU * (t - .04))), roll=.03 * math.sin(TAU * t), neck=-.16, head=.12,
                tail=.35, curl=-.05, sway=(.07, TAU * t), ears=.05, jaw=.30 + .04 * math.sin(2 * TAU * t), feet=g(t))


def run(t, g=gait({"hind.L": 0, "hind.R": .09, "fore.L": .40, "fore.R": .50}, .20, 6 * .4667 * .20, (.18, .17), (.03, .06), (1.35, 1.1))):
    w = TAU * t
    flex = .26 * math.cos(w - TAU * .87) + .04
    return pose(move=(-.045 * math.cos(w - TAU * .87), -.050 + .040 * math.cos(2 * (w - TAU * .33))), pitch=.11 * math.sin(w + .1), flex=flex,
                neck=-.26 - .10 * math.sin(w + .1), head=.22 - .02 * math.sin(w), tail=.72 + .16 * math.sin(w - 1.2), curl=-.12 + .10 * math.sin(w - 2.2),
                sway=(.04, w), ears=.45, jaw=.16 + .05 * math.sin(w), feet=g(t))


def idle(t):
    w = TAU * t
    look = float(PchipInterpolator([0, .16, .24, .42, .52, .70, .80, 1], [0, 0, .40, .40, -.34, -.34, 0, 0])(t))
    flick = max(0, 1 - abs(t - .46) / .015) + max(0, 1 - abs(t - .50) / .015)
    return pose(move=(.006 * math.sin(w), -.010 + .006 * math.sin(3 * w)), flex=.010 * math.sin(3 * w), yaw=look, neck=-.06 + .025 * math.sin(2 * w),
                head=.02 - .03 * abs(look), tail=.03 * math.sin(w), sway=(.12, w), ears=(-.35 * flick, .08 * look), jaw=.42 + .035 * math.sin(3 * w))


STANCE = {"fore.L": (.06, 0, 0), "fore.R": (-.03, 0, 0), "hind.L": (-.05, 0, 0), "hind.R": (.03, 0, 0)}


def alert(t):
    """The crouching snarl of the concept sheet: chest low, head down, jaws open."""
    w = TAU * t
    b = math.sin(2 * w)
    return pose(move=(-.02, -.075 + .006 * b), pitch=-.05, flex=.05 + .010 * b, neck=-.34 + .02 * b, head=.32 + .015 * math.sin(4 * w), yaw=.04 * math.sin(w),
                tail=.42 + .04 * math.sin(w), curl=-.10, sway=(.10, w), ears=.30, jaw=.10 + .05 * math.sin(4 * w), feet=STANCE)


def keyed(rows):
    t = [r[0] for r in rows]
    return PchipInterpolator(t, np.array([r[1:] for r in rows], float))


HOWL = keyed([  # t, hips z, pitch, neck, head, tail, ears, jaw
    (0.00, -.010, 0, -.06, .02, 0, 0, .42), (0.12, -.040, -.03, -.30, .05, .05, .2, .46), (0.32, -.020, .08, .62, .42, -.05, .5, .12),
    (0.70, -.022, .09, .66, .46, -.05, .55, .05), (0.86, -.02, .02, .15, .10, 0, .2, .38), (1.00, -.010, 0, -.06, .02, 0, 0, .42)])


def howl(t):
    a = HOWL(t)
    shake = .015 * math.sin(60 * t) * ss(.3, .4, t) * ss(.75, .65, t)
    return pose(move=(-.01, a[0]), pitch=a[1], neck=a[2], head=a[3] + shake, tail=a[4], sway=(.05, TAU * t), ears=a[5], jaw=a[6])


# t, hips f, hips z, pitch, flex, neck, head, tail, curl, ears, jaw | fore f, z, bend | hind f, z, bend
LEAP = keyed([
    (0.00, 0, -.02, 0, 0, -.16, .12, .10, 0, 0, .30, 0, 0, 0, 0, 0, 0),
    (0.17, -.07, -.15, -.03, .16, -.30, .28, .30, .05, .3, .30, .03, 0, 0, .07, 0, .1),
    (0.29, .04, -.02, .32, -.02, -.24, .02, .68, -.1, .4, .10, .17, .30, 1.2, -.14, .0, .6),
    (0.44, .03, .03, .10, -.20, -.28, .18, .70, -.22, .35, .0, .30, .26, .25, -.38, .17, .75),
    (0.58, 0, .03, -.14, -.10, -.22, .26, .80, -.2, .25, .0, .30, .14, .0, -.30, .22, .9),
    (0.71, 0, -.03, -.22, .10, -.10, .26, .65, -.1, .15, .20, .19, .0, .0, .02, .23, .9),
    (0.83, -.01, -.09, -.06, .18, -.20, .22, .40, 0, .1, .32, -.03, 0, .15, .15, .0, .1),
    (1.00, 0, -.02, 0, 0, -.16, .12, .10, 0, 0, .30, 0, 0, 0, 0, 0, 0)])


def leap(t):
    a = LEAP(t)
    feet = {}
    for i, s in enumerate("LR"):                          # the right side trails a little
        b = LEAP(np.clip(t - .025 * i * math.sin(math.pi * t), 0, 1))
        feet["fore." + s], feet["hind." + s] = b[10:13], b[13:16]
    return pose(move=a[0:2], pitch=a[2], flex=a[3], neck=a[4], head=a[5], tail=a[6], curl=a[7], ears=a[8], jaw=a[9], feet=feet)


clip("idle", 6.0, idle)
clip("alert", 3.0, alert)
clip("walk", .95, walk, speed_mps=.9)
clip("trot", .5333, trot, speed_mps=2.3)
clip("run", .4667, run, speed_mps=6.0)
clip("howl", 4.0, howl, loop=False)
clip("leap", 1.1, leap, loop=False)
arm.animation_data.action = None
for b in arm.pose.bones:
    b.matrix_basis = Matrix.Identity(4)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(work + "/ice-wolf.blend"), compress=True)
for o in scene.objects:
    o.select_set(o in (body, arm))
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath(out), export_format="GLB", use_selection=True, export_yup=True,
    export_animation_mode="ACTIONS", export_force_sampling=True, export_optimize_animation_size=True,
    export_image_format="WEBP", export_image_quality=84, export_tangents=False, export_def_bones=False)
print("wrote", out, os.path.getsize(out) // 1024, "KB,", len(F), "triangles,", len(V), "vertices,", len(BONES), "bones")

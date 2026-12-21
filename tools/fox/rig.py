"""Phases 6, 8 and 9: skeleton, weights, clips and the GLB.

    python rig.py <work dir> <out.glb>

Every clip is in place (the game moves the fox). Legs are solved with two-bone IK in the
fox's side plane from foot paths, so planted paws do not slide at the clip's own speed:
walk 0.7 m/s, trot 1.6 m/s, run 5 m/s. "leap" is a one-shot: crouch, stretch, land.
Vectors are (x, forward, up); Blender's are (x, -forward, up).
"""
import sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Matrix, Vector
from scipy.interpolate import PchipInterpolator
import shape

work, out = sys.argv[1:3]
FPS = 30
H = shape.head_to_world
T = [np.array(q, float) for q, _ in shape.TAIL]
ear0, ear1 = H([.056, .322, .685]), H([.088, .318, .800])

BONES = {  # name: (head, tail, parent)
    "root": ((0, 0, 0), (0, .10, 0), None),
    "hips": ((0, -.220, .475), (0, -.110, .480), "root"),
    "spine": ((0, -.110, .480), (0, .020, .480), "hips"),
    "chest": ((0, .020, .480), (0, .150, .475), "spine"),
    "neck1": ((0, .150, .475), (0, .225, .540), "chest"),
    "neck2": ((0, .225, .540), (0, .285, .620), "neck1"),
    "head": ((0, .285, .620), (0, .480, .620), "neck2"),
}
for i, (a, b) in enumerate([(0, 1), (1, 2), (2, 3), (3, 4), (4, 6)]):
    BONES[f"tail{i + 1}"] = (T[a], T[b], f"tail{i}" if i else "hips")
FORE = [(.058, .185, .400), (.064, .135, .280), (.058, .178, .110), (.058, .186, .040), (.058, .228, .012)]
HIND = [(.052, -.205, .440), (.068, -.165, .295), (.063, -.308, .160), (.062, -.283, .040), (.062, -.240, .012)]
for s, sx in (("L", 1), ("R", -1)):
    f = lambda q: (q[0] * sx, q[1], q[2])
    BONES["ear." + s] = (f(ear0), f(ear1), "head")
    for names, pts, par in ((("upperarm", "forearm", "wrist", "paw"), FORE, "chest"),
                            (("thigh", "shin", "hock", "foot"), HIND, "hips")):
        for i, nm in enumerate(names):
            BONES[f"{nm}.{s}"] = (f(pts[i]), f(pts[i + 1]), f"{names[i - 1]}.{s}" if i else par)
BONES = {k: (np.array(a, float), np.array(b, float), p) for k, (a, b, p) in BONES.items()}

bpy.ops.wm.open_mainfile(filepath=os.path.abspath(work + "/surface.blend"))
scene = bpy.context.scene
scene.render.fps = FPS
body, eyes = bpy.data.objects["Fox"], bpy.data.objects["FoxEyes"]
arm = bpy.data.objects.new("FoxRig", bpy.data.armatures.new("FoxRig"))
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
S = np.diag([1.0, -1.0, 1.0])
for k, (a, b, p) in BONES.items():
    e = arm.data.edit_bones.new(k)
    e.head, e.tail = Vector(S @ a), Vector(S @ b)
    e.align_roll(Vector((0, -1, 0)) if k.startswith("ear") else Vector((0, 0, 1)))
    if p:
        e.parent = arm.data.edit_bones[p]
    e.use_deform = k != "root"
bpy.ops.object.mode_set(mode="OBJECT")

for o in bpy.context.selected_objects:
    o.select_set(False)
body.select_set(True)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
loose = [v.index for v in body.data.vertices if sum(g.weight for g in v.groups) < .01]
print("vertices without weight:", len(loose))
if loose:
    raise SystemExit("automatic weights failed")
# At most four influences, normalised.
for v in body.data.vertices:
    gs = sorted(((g.weight, g.group) for g in v.groups), reverse=True)
    tot = sum(w for w, _ in gs[:4])
    for i, (w, g) in enumerate(gs):
        if i < 4:
            body.vertex_groups[g].add([v.index], w / tot, "REPLACE")
        else:
            body.vertex_groups[g].remove([v.index])
eyes.parent = arm
eyes.vertex_groups.new(name="head").add(range(len(eyes.data.vertices)), 1.0, "REPLACE")
eyes.modifiers.new("Armature", "ARMATURE").object = arm


# ---- posing -------------------------------------------------------------------------

def Rx(a):  # pitch: positive lifts what is in front
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def Rz(a):  # yaw: positive turns the front to +x (the fox's left)
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])


def Ry(a):  # roll
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def ang(v):
    return math.atan2(v[2], v[1])


SPINE = ["hips", "spine", "chest", "neck1", "neck2", "head"]


def pose(move=(0, 0), pitch=0, flex=0, roll=0, neck=0, head=0, yaw=0, tail=0, curl=0, sway=(0, 0), ears=0, feet=None):
    """move: hips forward/up; flex > 0 arches the back; feet: {fore.L: (df, dz, bend)} from rest."""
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
            put(k[3], Rx(-max(bend, 0) * 1.15))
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


def walk(t, g=gait({"hind.L": 0, "fore.L": .25, "hind.R": .5, "fore.R": .75}, .63, .7 * .84 * .63, (.055, .05), (-.01, .02), (.9, .7))):
    return pose(move=(0, -.012 + .006 * math.cos(2 * TAU * t)), roll=.035 * math.sin(TAU * t), neck=-.22 + .03 * math.sin(2 * TAU * t),
                head=.18, tail=.12, curl=-.05, sway=(.10, TAU * t), feet=g(t))


def trot(t, g=gait({"hind.L": 0, "fore.R": .0, "hind.R": .5, "fore.L": .5}, .46, 1.6 * .5 * .46, (.095, .08), (.0, .02), (1.1, .9))):
    return pose(move=(0, -.012 - .014 * math.cos(2 * TAU * (t - .04))), roll=.03 * math.sin(TAU * t), neck=-.28, head=.24,
                tail=.42, curl=-.10, sway=(.07, TAU * t), ears=.05, feet=g(t))


def run(t, g=gait({"hind.L": 0, "hind.R": .09, "fore.L": .40, "fore.R": .50}, .20, 5 * .4333 * .20, (.13, .12), (.03, .06), (1.35, 1.1))):
    w = TAU * t
    flex = .30 * math.cos(w - TAU * .87) + .04
    return pose(move=(-.035 * math.cos(w - TAU * .87), -.03 + .030 * math.cos(2 * (w - TAU * .33))), pitch=.13 * math.sin(w + .1), flex=flex,
                neck=-.52 - .14 * math.sin(w + .1), head=.46 - .02 * math.sin(w), tail=.78 + .16 * math.sin(w - 1.2), curl=-.12 + .10 * math.sin(w - 2.2),
                sway=(.04, w), ears=.45, feet=g(t))


def idle(t):
    w = TAU * t
    look = float(PchipInterpolator([0, .16, .24, .42, .52, .70, .80, 1], [0, 0, .42, .42, -.30, -.30, 0, 0])(t))
    flick = max(0, 1 - abs(t - .46) / .015) + max(0, 1 - abs(t - .50) / .015)
    return pose(move=(.004 * math.sin(w), -.004 + .003 * math.sin(3 * w)), flex=.008 * math.sin(3 * w), yaw=look,
                neck=.025 * math.sin(2 * w), head=-.03 * abs(look), tail=.04 * math.sin(w), sway=(.13, w), ears=(-.35 * flick, .08 * look))


def keyed(rows):
    t = [r[0] for r in rows]
    return PchipInterpolator(t, np.array([r[1:] for r in rows], float))


# t, hips f, hips z, pitch, flex, neck, head, tail, curl, ears | fore f, z, bend | hind f, z, bend
LEAP = keyed([
    (0.00, 0, -.01, 0, 0, -.20, .15, .10, 0, 0, 0, 0, 0, 0, 0, 0),
    (0.15, -.05, -.10, -.02, .16, -.35, .30, .00, .05, .3, .02, 0, 0, .05, 0, .1),
    (0.27, .03, -.01, .36, -.02, -.30, .02, .35, -.1, .4, .12, .22, 1.2, -.10, .0, .6),
    (0.42, .02, .02, .10, -.24, -.38, .22, .72, -.22, .35, .24, .20, .25, -.30, .13, .75),
    (0.56, 0, .02, -.16, -.10, -.30, .30, .85, -.2, .25, .24, .10, .0, -.22, .16, .9),
    (0.70, 0, -.02, -.24, .12, -.15, .30, .70, -.1, .15, .15, .0, .0, .02, .17, .9),
    (0.82, -.01, -.06, -.06, .20, -.25, .25, .40, 0, .1, -.02, 0, .15, .12, .0, .1),
    (1.00, 0, -.01, 0, 0, -.20, .15, .10, 0, 0, 0, 0, 0, 0, 0, 0)])


def leap(t):
    a = LEAP(t)
    feet = {}
    for i, s in enumerate("LR"):                          # the right side trails a little
        b = LEAP(np.clip(t - .025 * i * math.sin(math.pi * t), 0, 1))
        feet["fore." + s], feet["hind." + s] = b[9:12], b[12:15]
    return pose(move=a[0:2], pitch=a[2], flex=a[3], neck=a[4], head=a[5], tail=a[6], curl=a[7], ears=a[8], feet=feet)


clip("idle", 6.0, idle)
clip("walk", .8333, walk, speed_mps=.7)
clip("trot", .5, trot, speed_mps=1.6)
clip("run", .4333, run, speed_mps=5.0)
clip("leap", 1.0, leap, loop=False)
arm.animation_data.action = None
for b in arm.pose.bones:
    b.matrix_basis = Matrix.Identity(4)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(work + "/fox.blend"))
for o in scene.objects:
    o.select_set(o in (body, eyes, arm))
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath(out), export_format="GLB", use_selection=True, export_yup=True, export_attributes=True,
    export_animation_mode="ACTIONS", export_force_sampling=True, export_optimize_animation_size=True,
    export_image_format="JPEG", export_image_quality=86, export_tangents=False, export_def_bones=False)
print("wrote", out, os.path.getsize(out) // 1024, "KB")

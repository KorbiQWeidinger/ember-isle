"""The people of a sheet: Meshy's skeletons, and movements carried over from characters Meshy has already animated.
usage: python3 people.py <sheet>   in a folder with out/<sheet>.glb (sheet.py), rig/<name>-rigged.glb (Meshy) and src/*.glb (plain.mjs)
Writes out/<sheet>-moving.glb: everybody with an own skeleton, one shared set of pictures, movements named <who>|<movement>."""
import sys, os
import bpy
from mathutils import Matrix, Quaternion, Vector

sheet = sys.argv[1]
RATE = 15  # pictures of a movement per second
TALK = {"talkhands": ("innkeeper", "talkhands"), "talkright": ("innkeeper", "talkright")}
MAN = {"stand": ("calm", None), "walk": ("innkeeper", "walk"), "run": ("innkeeper", "run"), **TALK}
OLD = {"stand": ("calm", None), "walk": ("elder", "walk"), "run": ("innkeeper", "run"), "talkhands": ("elder", "talkhands"), "talkright": ("elder", "talkright")}
WOMAN = {"stand": ("rival", "stand"), "walk": ("rival", "walk"), "run": ("rival", "run"), **TALK}
FALL = {"fall": ("innkeeper", "fall")}
# arms: degrees further away from the body than in the source, for wide clothes
WHO = {
    "korbi": {"korbi": ({**MAN, **FALL}, 9)},
    "ferenc": {"ferenc": (MAN, 6)},
    "people-1": {"kol": ({**MAN, **FALL, "hammer": ("innkeeper", "smash")}, 9), "maja": (WOMAN, 5), "jory": ({**MAN, **FALL, "wave": ("innkeeper", "wave")}, 3)},
    "people-2": {"halvard": (OLD, 5), "berta": (OLD, 8), "baker": (WOMAN, 5)},
    "people-3": {"farmer": (MAN, 5), "girl": ({**MAN, "stand": ("lean", None), "cheer": ("innkeeper", "cheer")}, 4), "boy": ({**MAN, "stand": ("lean", None)}, 4)},
}[sheet]
P = "mixamorig:"
SIDES = [s + b for s in ("Left", "Right") for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")]
BODY = [P + b for b in ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", *SIDES]]
NEXT = {f"{P}{s}{a}": f"{P}{s}{b}" for s in ("Left", "Right") for a, b in (("Arm", "ForeArm"), ("ForeArm", "Hand"), ("UpLeg", "Leg"), ("Leg", "Foot"))}


def load(file):
    before = set(bpy.data.objects)
    actions = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(file))
    new = [o for o in bpy.data.objects if o not in before]
    for o in [o for o in new if o.name.startswith("Icosphere")]:
        bpy.data.objects.remove(o)
    new = [o for o in bpy.data.objects if o not in before]
    rig = next((o for o in new if o.type == "ARMATURE"), None)
    return rig, [o for o in new if o.type == "MESH"], {a.name.split(".")[0]: a for a in bpy.data.actions if a not in actions}


def rest(rig):
    return {b.name: b.matrix_local.copy() for b in rig.data.bones}


def record(rig, action):
    """Every bone's turn and the hips' place, RATE times a second, in the space of the skeleton."""
    rig.animation_data_create()
    for t in list(rig.animation_data.nla_tracks):
        rig.animation_data.nla_tracks.remove(t)
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]
    S = bpy.context.scene
    fps = S.render.fps
    end = action.frame_range[1]
    n = max(2, round(end / fps * RATE))
    out = []
    for i in range(n + 1):
        f = end * i / n
        S.frame_set(int(f), subframe=f - int(f))
        out.append({b.name: b.matrix.copy() for b in rig.pose.bones if b.name in BODY})
    return out, end / fps


bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.fps = 30
sources = {}
for name in sorted({s for moves, _ in WHO.values() for s, _ in moves.values()}):
    rig, meshes, actions = load(f"src/{name}.glb")
    actions[None] = next(iter(actions.values()))  # files with only one
    clips = {c: record(rig, actions[c]) for c in {c for moves, _ in WHO.values() for s, c in moves.values() if s == name}}
    base = rest(rig)
    low = min(base[P + s + "ToeBase"].translation.z for s in ("Left", "Right"))
    stall = base[P + "Hips"].translation.z - low
    if "stand" in actions:  # her movements do not start where her skeleton rests
        base[P + "Hips"].translation = record(rig, actions["stand"])[0][0][P + "Hips"].translation
    sources[name] = (base, clips, stall)
    for o in meshes + [rig]:
        bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)

_, plain, _ = load(f"out/{sheet}.glb")
shared = plain[0].data.materials[0]
def spots(o):
    """Where the corners of a shape lie on its picture."""
    return {(round(d.uv.x, 3), round(d.uv.y, 3)) for d in o.data.uv_layers[0].data}


laid = {}
for o in plain:  # things that belong to the people stay as they are
    if o.name.split("_")[0] in WHO:
        laid[o.name.split("_")[0]] = spots(o)
        bpy.data.objects.remove(o)
    elif o.name.startswith("ribbon"):  # not used, but it has its place on the shared pictures
        bpy.data.objects.remove(o)
for who, (moves, wide) in WHO.items():
    rig, meshes, _ = load(f"rig/{who}-rigged.glb")
    rig.name = who
    body = meshes[0]
    body.name = body.data.name = f"{who}-body"
    mine = spots(body)
    if len(mine & laid[who]) < 0.8 * len(mine):  # sheet.py laid the pictures out anew after the skeleton was made
        sys.exit(f"{who}: rig/{who}-rigged.glb does not fit the pictures of out/{sheet}.glb. Its colours would be scrambled.")
    body.data.materials.clear(); body.data.materials.append(shared)
    base = rest(rig)
    parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}
    low = min(base[P + s + "ToeBase"].translation.z for s in ("Left", "Right"))
    tall = base[P + "Hips"].translation.z - low
    rig.animation_data_create()
    for move, (source, clip) in moves.items():
        sbase, clips, stall = sources[source]
        frames, seconds = clips[clip]
        fix = {}
        for b in BODY:
            turn = Quaternion()
            if b in NEXT:  # the two stand a little differently at rest: arms and legs are laid on each other first
                mine = base[NEXT[b]].translation - base[b].translation
                theirs = sbase[NEXT[b]].translation - sbase[b].translation
                turn = mine.rotation_difference(theirs)
            fix[b] = sbase[b].to_quaternion().inverted() @ turn @ base[b].to_quaternion()
        action = bpy.data.actions.new(f"{who}|{move}")
        rig.animation_data.action = action
        last = {}
        for i, frame in enumerate(frames):
            pose = {}
            for b in rig.data.bones:  # parents come first
                n, up = b.name, parent[b.name]
                at = pose[up] @ base[up].inverted() @ base[n] if up else base[n].copy()
                if n in BODY:
                    q = frame[n].to_quaternion() @ fix[n]
                    side = 1 if "Left" in n else -1
                    if move not in ("fall",) and any(k in n for k in ("Arm", "Hand")) and wide:
                        q = Quaternion((0, 1, 0), -side * wide * 0.01745) @ q
                    where = at.translation
                    if n == P + "Hips":
                        way = (frame[n].translation - sbase[n].translation) * (tall / stall)
                        if move == "fall":  # sinks down where he stands instead of being thrown
                            way = Vector((way.x * 0.15, way.y * 0.15, min(way.z, 0.02)))
                        where = base[n].translation + way
                    pose[n] = Matrix.LocRotScale(where, q, None)
                    pb = rig.pose.bones[n]
                    pb.rotation_mode = "QUATERNION"
                    local = at.inverted() @ pose[n]
                    r = local.to_quaternion()
                    if n in last and last[n].dot(r) < 0:
                        r.negate()
                    last[n] = r
                    pb.rotation_quaternion = r
                    t = 1 + i * seconds / (len(frames) - 1) * S.render.fps
                    pb.keyframe_insert("rotation_quaternion", frame=t, group=n)
                    if n == P + "Hips":
                        pb.location = local.translation
                        pb.keyframe_insert("location", frame=t, group=n)
                else:
                    pose[n] = at
        track = rig.animation_data.nla_tracks.new()
        track.name = f"{who}|{move}"
        track.strips.new(track.name, 1, action)
        rig.animation_data.action = None
    print(who, len(body.data.polygons), "hips", round(tall, 2), list(moves), flush=True)
for a in S.objects:
    a.select_set(True)
bpy.ops.export_scene.gltf(filepath=f"out/{sheet}-moving.glb", use_selection=True, export_format="GLB", export_image_format="WEBP", export_image_quality=80,
    export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=2, export_optimize_animation_size=True, export_def_bones=False)
print(sheet, "MB", round(os.path.getsize(f"out/{sheet}-moving.glb") / 1e6, 2))

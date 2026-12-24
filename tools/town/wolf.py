"""The ice wolf: Meshy's body, a skeleton placed by eye on its joints, and the movements of our earlier wolf.
usage: python3 wolf.py    in a folder with out/wolf.glb (sheet.py) and src/oldwolf.glb (plain.mjs)"""
import os
import bpy
from mathutils import Matrix, Quaternion, Vector

RATE = 15
MOVES = ["idle", "walk", "run", "leap", "alert", "howl"]
# joint: (parent, start, end); x to its left, y backwards, z up, in metres
MID = {
    "root": (None, (0, 0.05, 0), (0, -0.3, 0)),
    "hips": ("root", (0, 0.14, 0.66), (0, 0.02, 0.67)), "spine": ("hips", (0, -0.06, 0.67), (0, -0.28, 0.69)), "chest": ("spine", (0, -0.3, 0.69), (0, -0.5, 0.74)),
    "neck1": ("chest", (0, -0.52, 0.76), (0, -0.64, 0.86)), "neck2": ("neck1", (0, -0.64, 0.86), (0, -0.75, 0.94)), "head": ("neck2", (0, -0.76, 0.95), (0, -1.02, 0.88)),
    "tail1": ("hips", (0, 0.2, 0.68), (0, 0.36, 0.63)), "tail2": ("tail1", (0, 0.36, 0.63), (0, 0.52, 0.59)), "tail3": ("tail2", (0, 0.52, 0.59), (0, 0.68, 0.57)),
    "tail4": ("tail3", (0, 0.68, 0.57), (0, 0.84, 0.58)), "tail5": ("tail4", (0, 0.84, 0.58), (0, 1.03, 0.65)),
}
LEGS = {
    "L": {"ear": [(0.09, -0.79, 1.04), (0.11, -0.82, 1.19)], "front": [(0.15, -0.56, 0.66), (0.17, -0.47, 0.46), (0.16, -0.5, 0.17), (0.17, -0.53, 0.07), (0.18, -0.65, 0.02)],
          "back": [(0.11, 0.1, 0.62), (0.15, 0.07, 0.43), (0.17, 0.26, 0.3), (0.17, 0.28, 0.07), (0.18, 0.19, 0.02)]},
    "R": {"ear": [(-0.09, -0.79, 1.04), (-0.11, -0.82, 1.19)], "front": [(-0.15, -0.6, 0.66), (-0.17, -0.54, 0.46), (-0.16, -0.59, 0.17), (-0.17, -0.63, 0.07), (-0.18, -0.74, 0.02)],
          "back": [(-0.11, 0.06, 0.62), (-0.15, -0.04, 0.42), (-0.17, 0.09, 0.29), (-0.18, 0.06, 0.07), (-0.18, -0.05, 0.02)]},
}
BONES = dict(MID)
for s, legs in LEGS.items():
    BONES[f"ear.{s}"] = ("head", *legs["ear"])
    for row, names, top in (("front", ["upperarm", "forearm", "wrist", "paw"], "chest"), ("back", ["thigh", "shin", "hock", "foot"], "hips")):
        for i, n in enumerate(names):
            BONES[f"{n}.{s}"] = (f"{names[i - 1]}.{s}" if i else top, legs[row][i], legs[row][i + 1])
LAID = [n for n in BONES if n.split(".")[0] in ("upperarm", "forearm", "wrist", "paw", "thigh", "shin", "hock", "foot")]  # laid on the old wolf's legs

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.fps = 30
bpy.ops.import_scene.gltf(filepath=os.path.abspath("src/oldwolf.glb"))
old = next(o for o in S.objects if o.type == "ARMATURE")
base = {b.name: b.matrix_local.copy() for b in old.data.bones}
way = {b.name: (b.tail_local - b.head_local) for b in old.data.bones}
clips = {}
for name in MOVES:
    action = bpy.data.actions[name]
    for t in list(old.animation_data.nla_tracks):
        old.animation_data.nla_tracks.remove(t)
    old.animation_data.action = action
    old.animation_data.action_slot = action.slots[0]
    end = action.frame_range[1]
    n = max(2, round(end / S.render.fps * RATE * (1.6 if name in ("run", "leap") else 1)))
    frames = []
    for i in range(n + 1):
        f = end * i / n
        S.frame_set(int(f), subframe=f - int(f))
        frames.append({b.name: b.matrix.copy() for b in old.pose.bones})
    clips[name] = (frames, end)
for o in list(S.objects):
    bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)

bpy.ops.import_scene.gltf(filepath=os.path.abspath("out/wolf.glb"))
body = next(o for o in S.objects if o.type == "MESH")
body.name = body.data.name = "wolf-body"
rig = bpy.data.objects.new("wolf", bpy.data.armatures.new("wolf"))
S.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for n, (up, a, b) in BONES.items():
    e = rig.data.edit_bones.new(n)
    e.head, e.tail = a, b
    e.align_roll(base[n].to_3x3() @ Vector((0, 0, 1)))
    if up:
        e.parent = rig.data.edit_bones[up]
bpy.ops.object.mode_set(mode="OBJECT")
rig.data.bones["root"].use_deform = False
# The weights are found on a copy without seams, and go back to the vertices at the same places
import bmesh
whole = bpy.data.objects.new("whole", body.data.copy())
S.collection.objects.link(whole)
b = bmesh.new(); b.from_mesh(whole.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=2e-4); b.to_mesh(whole.data); b.free()
bpy.ops.object.select_all(action="DESELECT")
whole.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
from mathutils.kdtree import KDTree
tree = KDTree(len(whole.data.vertices))
found = 0
for v in whole.data.vertices:
    if v.groups:
        tree.insert(v.co, v.index); found += 1
tree.balance()
print("vertices with a joint:", found, "of", len(whole.data.vertices))
for g in whole.vertex_groups:
    body.vertex_groups.new(name=g.name)
for v in body.data.vertices:  # the nearest one, for those that found no joint too
    near = sorted(whole.data.vertices[tree.find(v.co)[1]].groups, key=lambda g: -g.weight)[:4]
    total = sum(g.weight for g in near)
    for g in near:
        body.vertex_groups[g.group].add([v.index], g.weight / total, "REPLACE")
bpy.data.objects.remove(whole)
body.parent = rig
body.modifiers.new("rig", "ARMATURE").object = rig

mine = {b.name: b.matrix_local.copy() for b in rig.data.bones}
low = mine["hips"].translation.z / base["hips"].translation.z
rig.animation_data_create()
for name, (frames, end) in clips.items():
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    last = {}
    for i, frame in enumerate(frames):
        pose = {}
        for b in rig.data.bones:
            n = b.name
            up = b.parent.name if b.parent else None
            at = pose[up] @ mine[up].inverted() @ mine[n] if up else mine[n].copy()
            turn = (b.tail_local - b.head_local).rotation_difference(way[n]) if n in LAID else Quaternion()
            q = frame[n].to_quaternion() @ base[n].to_quaternion().inverted() @ turn @ mine[n].to_quaternion()
            where = at.translation
            if n in ("root", "hips"):
                where = mine[n].translation + (frame[n].translation - base[n].translation) * low
            pose[n] = Matrix.LocRotScale(where, q, None)
            pb = rig.pose.bones[n]
            pb.rotation_mode = "QUATERNION"
            local = at.inverted() @ pose[n]
            r = local.to_quaternion()
            if n in last and last[n].dot(r) < 0:
                r.negate()
            last[n] = r
            pb.rotation_quaternion = r
            t = 1 + end * i / (len(frames) - 1)
            pb.keyframe_insert("rotation_quaternion", frame=t, group=n)
            if n in ("root", "hips"):
                pb.location = local.translation
                pb.keyframe_insert("location", frame=t, group=n)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)
    rig.animation_data.action = None
for o in S.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath="out/wolf-moving.glb", use_selection=True, export_format="GLB", export_image_format="WEBP", export_image_quality=80,
    export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_optimize_animation_size=True)
print("wolf MB", round(os.path.getsize("out/wolf-moving.glb") / 1e6, 2))

# Rig the textured scout in Blender: humanoid armature + automatic weights.
import sys, bpy
from mathutils import Vector

SRC, OUT = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
body = next(o for o in bpy.context.scene.objects if o.type == "MESH")
body.name = "Scout"

# Weld UV-seam duplicates so the surface is connected (UVs live per face corner).
bpy.context.view_layer.objects.active = body
body.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0005)
bpy.ops.mesh.normals_make_consistent(inside=False)
# Trim the scarf tail that the sheet shows blowing sideways: frozen in
# 3D it becomes a stiff fin off her right shoulder.
import bmesh
bm = bmesh.from_edit_mesh(body.data)
fin = [v for v in bm.verts if v.co.x < -0.24 and v.co.z > 0.93]
bmesh.ops.delete(bm, geom=fin, context="VERTS")
bmesh.update_edit_mesh(body.data)
print("trimmed scarf fin vertices:", len(fin))
bpy.ops.object.mode_set(mode="OBJECT")
print("welded to", len(body.data.vertices), "vertices")

def B(x, y, z):
    # glTF (x, y up, z forward) -> Blender (x, -z, y)
    return Vector((x, -z, y))

# name: (head, tail, parent)   positions in glTF metres, measured from the mesh
bones = {
    "hips": ((0.01, 0.62, -0.01), (0.01, 0.78, -0.01), None),
    "spine": ((0.01, 0.78, -0.01), (0.01, 0.95, -0.01), "hips"),
    "chest": ((0.01, 0.95, -0.01), (0.01, 1.13, -0.01), "spine"),
    "neck": ((0.01, 1.13, -0.01), (0.01, 1.2, 0.0), "chest"),
    "head": ((0.01, 1.2, 0.0), (0.01, 1.45, 0.0), "neck"),
}
for side, sx in (("L", 1), ("R", -1)):
    o = 0.01  # the model is centred slightly to her left
    bones.update({
        f"shoulder.{side}": ((o + sx * 0.03, 1.09, -0.01), (o + sx * 0.14, 1.07, -0.01), "chest"),
        f"upperarm.{side}": ((o + sx * 0.14, 1.07, -0.01), (o + sx * 0.245, 0.9, 0.0), f"shoulder.{side}"),
        f"forearm.{side}": ((o + sx * 0.245, 0.9, 0.0), (o + sx * 0.31, 0.775, 0.01), f"upperarm.{side}"),
        f"hand.{side}": ((o + sx * 0.31, 0.775, 0.01), (o + sx * 0.335, 0.665, 0.02), f"forearm.{side}"),
        f"thigh.{side}": ((o + sx * 0.09, 0.6, 0.0), (o + sx * 0.095, 0.33, 0.0), "hips"),
        f"shin.{side}": ((o + sx * 0.095, 0.33, 0.0), (o + sx * 0.1, 0.09, -0.02), f"thigh.{side}"),
        f"foot.{side}": ((o + sx * 0.1, 0.09, -0.02), (o + sx * 0.105, 0.02, 0.09), f"shin.{side}"),
    })

arm_data = bpy.data.armatures.new("Rig")
rig = bpy.data.objects.new("Rig", arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones
for name, (h, t, parent) in bones.items():
    b = eb.new(name)
    b.head, b.tail = B(*h), B(*t)
for name, (h, t, parent) in bones.items():
    if parent:
        eb[name].parent = eb[parent]
        eb[name].use_connect = (eb[parent].tail - eb[name].head).length < 1e-4 and not name.startswith("thigh") and not name.startswith("shoulder")
    if name in ("hips",) or name.startswith("thigh") or name.startswith("shin") or name.startswith("foot"):
        pass
# Keep each bone's roll consistent: Z axis forward-ish for limbs.
bpy.ops.armature.select_all(action="SELECT")
bpy.ops.armature.calculate_roll(type="GLOBAL_NEG_Y")
bpy.ops.object.mode_set(mode="OBJECT")

# Bind with automatic (heat) weights.
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")

# Report and patch: the sword and belt gear should follow the hips, not an arm.
groups = {g.index: g.name for g in body.vertex_groups}
empty = 0
hips = body.vertex_groups["hips"]
for v in body.data.vertices:
    co = v.co  # Blender coords: x, -z, y
    x, y = co.x, co.z
    if not v.groups:
        empty += 1
    sword = x > 0.205 and 0.4 < y < 0.64
    if sword:
        for g in list(v.groups):
            body.vertex_groups[g.group].remove([v.index])
        hips.add([v.index], 1.0, "REPLACE")
print("vertices with no weights:", empty, "of", len(body.data.vertices))
print("groups:", sorted(set(groups.values())))

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_animations=False,
    export_image_format="JPEG",
    export_jpeg_quality=88,
    export_yup=True,
)
print("exported", OUT)

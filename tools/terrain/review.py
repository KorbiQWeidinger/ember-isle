"""Render baked meshes. usage: review.py workdir out.png name[:rotation[:scale]]... (picture's angle)"""
import sys
import bpy
import numpy as np
from math import radians
from mathutils import Vector

W, OUT, names = sys.argv[1], sys.argv[2], sys.argv[3:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for i, spec in enumerate(names):
    n, rot, *_ = spec.split(":") + ["0"]
    z = np.load(f"{W}/{n}_mesh.npz")
    me = bpy.data.meshes.new(n)
    me.from_pydata(z["v"].tolist(), [], z["f"].tolist())
    me.uv_layers.new().data.foreach_set("uv", z["uv"][z["f"].ravel()].astype(np.float32).ravel())
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(z["n"].tolist())
    o = bpy.data.objects.new(n, me)
    o.location.x = (i - (len(names) - 1) / 2) * 4
    o.rotation_euler.z = radians(float(rot))
    sc.collection.objects.link(o)
    mt = bpy.data.materials.new(n)
    nt = mt.node_tree
    b = nt.nodes["Principled BSDF"]

    def tex(kind, data):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(f"{W}/{n}_{kind}.png")
        t.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        return t.outputs[0]
    nt.links.new(tex("color", False), b.inputs["Base Color"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tex("normal", True), nm.inputs["Color"])
    nt.links.new(nm.outputs[0], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = 0.85
    me.materials.append(mt)
bpy.ops.mesh.primitive_plane_add(size=80)
g = bpy.data.materials.new("g")
g.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.38, 0.34, 1)
bpy.context.object.data.materials.append(g)
sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN"))
sun.data.energy, sun.data.angle, sun.data.color = 3, 0.3, (1, 0.93, 0.84)
sun.rotation_euler = (radians(42), 0, radians(28))
sc.collection.objects.link(sun)
sc.world = bpy.data.worlds.new("w")
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.72, 0.68, 1)
sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = 70
at = Vector((0, 0, 1.45))
cam.location = at + Vector((1.6, -10.5, 3.6)) * (1 + 0.62 * (len(names) - 1))
cam.rotation_euler = (at - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.use_denoising = 24, True
sc.render.resolution_x, sc.render.resolution_y = (960, 900) if len(names) == 1 else (1700, 700)
sc.view_settings.view_transform = "Standard"
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)

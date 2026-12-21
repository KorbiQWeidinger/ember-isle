"""Renders out/pine.blend for comparison with the concept picture.

  python3 review.py out ref|back|low|roots|crown|top [near|mid] [samples]
"""
import math, os, sys
import bpy
from mathutils import Vector as V

out, view = os.path.abspath(sys.argv[1]), sys.argv[2]
which = sys.argv[3] if len(sys.argv) > 3 else "near"
bpy.ops.wm.open_mainfile(filepath=f"{out}/pine.blend")
sc = bpy.context.scene
for o in sc.objects:
    o.hide_render = not o.name.startswith(which)
    o.location.x = 0
# azimuth (0 = front), elevation, distance, target, lens
az, el, d, t, lens = {
    "ref": (0, 7, 40, (0, 0, 4.2), 150), "back": (150, 7, 40, (0, 0, 4.2), 150), "low": (20, -4, 7, (0, 0, 3.2), 32),
    "roots": (10, 16, 5, (0, 0, 0.7), 50), "crown": (0, 5, 9, (0, 0, 4.6), 50), "top": (20, 50, 30, (0, 0, 4), 100),
}[view]
az, el = math.radians(az), math.radians(el)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens, cam.data.sensor_fit = lens, "VERTICAL"
cam.data.sensor_height = 36
sc.collection.objects.link(cam)
cam.location = V(t) + V((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d
cam.rotation_euler = (V(t) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = cam
me = bpy.data.meshes.new("floor")
me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
m = bpy.data.materials.new("floor")
m.use_nodes = True
next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.42, 0.38, 0.33, 1)
me.materials.append(m)
sc.collection.objects.link(bpy.data.objects.new("floor", me))
sc.world = w = bpy.data.worlds.new("w")
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value, bg.inputs[1].default_value = (0.62, 0.58, 0.53, 1), 0.7
l = bpy.data.lights.new("s", "SUN")
l.energy, l.color, l.angle = 3, (1, 0.94, 0.84), 0.25
o = bpy.data.objects.new("s", l)
o.rotation_euler = (math.radians(48), 0, math.radians(35))
sc.collection.objects.link(o)
sc.render.engine = "CYCLES"
sc.cycles.samples = int(sys.argv[4]) if len(sys.argv) > 4 else 24
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.cycles.transparent_max_bounces = 16
sc.render.resolution_x, sc.render.resolution_y = 560, 960
sc.view_settings.view_transform = "Standard"
sc.render.filepath = f"{out}/review_{view}_{which}.png"
bpy.ops.render.render(write_still=True)

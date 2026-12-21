"""Renders out/cottage.blend to compare with the concept picture.

  python3 review.py out ref|back|end|top|door|roof [samples] [scale]

"ref" uses the camera solved from the picture (1182 x 665).
"""
import math, os, sys
import bpy
from mathutils import Vector as V

out, view = os.path.abspath(sys.argv[1]), sys.argv[2]
samples = int(sys.argv[3]) if len(sys.argv) > 3 else 32
scale = float(sys.argv[4]) if len(sys.argv) > 4 else 1
bpy.ops.wm.open_mainfile(filepath=os.path.join(out, "cottage.blend"))
sc = bpy.context.scene
#          azimuth, elevation, distance, target, lens
VIEWS = {
    "ref": (33.416, 3.81, 33.649, (-0.018, 0, 3.497), 64.3),
    "back": (205, 14, 30, (0, 0, 3.2), 64),
    "right": (-50, 10, 30, (0, 0, 3.2), 64),
    "top": (20, 45, 30, (0, 0, 2.8), 64),
    "door": (12, 4, 11, (-0.3, -3.5, 1.9), 60),
    "bay": (-40, 30, 16, (0.6, -2, 3.6), 60),
    "roof": (35, 18, 12, (-2.6, 0, 5.6), 60),
    "corner": (40, 5, 11, (-3.2, -2.2, 1.5), 60),
}
az, el, d, t, lens = VIEWS[view]
az, el = math.radians(az), math.radians(el)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
cam.data.lens = lens
cam.location = V(t) + V((-math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d
cam.rotation_euler = (V(t) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = cam
me = bpy.data.meshes.new("floor")
me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
m = bpy.data.materials.new("floor")
m.use_nodes = True
b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Base Color"].default_value = (0.42, 0.38, 0.33, 1)
b.inputs["Roughness"].default_value = 1
me.materials.append(m)
sc.collection.objects.link(bpy.data.objects.new("floor", me))
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.62, 0.58, 0.53, 1)
bg.inputs[1].default_value = 0.55


def sun(rot, e, col, ang):
    l = bpy.data.lights.new("s", "SUN")
    l.energy, l.color, l.angle = e, col, ang
    o = bpy.data.objects.new("s", l)
    o.rotation_euler = [math.radians(a) for a in rot]
    sc.collection.objects.link(o)


side = 180 if view == "back" else 0
sun((48, 0, 28 + side), 2.6, (1, 0.93, 0.82), 0.25)
sun((60, 0, -70 + side), 0.7, (0.85, 0.9, 1), 0.6)
sc.render.engine = "CYCLES"
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.resolution_x, sc.render.resolution_y = int(1182 * scale), int(665 * scale)
sc.view_settings.view_transform = "Standard"
sc.render.filepath = os.path.join(out, f"review_{view}.png")
bpy.ops.render.render(write_still=True)

"""Render the sculpt (a folder of .npz) or the finished GLB from the concept picture's own camera.
usage: review.py folder|campfire.glb out.png [scale] [turn_degrees]"""
import os, sys
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
from look import *
import math
src, out = sys.argv[1], os.path.abspath(sys.argv[2]); scale = float(sys.argv[3]) if len(sys.argv) > 3 else 4; turn = float(sys.argv[4]) if len(sys.argv) > 4 else 0
if src.endswith(".glb"): bpy.ops.import_scene.gltf(filepath=src)
else: parts(src)
objs = [o for o in bpy.data.objects if o.parent is None]
if turn:
    e = bpy.data.objects.new("turn", None); bpy.context.scene.collection.objects.link(e)
    for o in objs: o.parent = e
    e.rotation_euler.z = math.radians(turn)
if os.environ.get("CLAY"):
    grey = bpy.data.materials.new("clay")
    for o in bpy.data.objects:
        if o.type == "MESH": o.data.materials.clear(); o.data.materials.append(grey)
ref_camera(scale); studio(); bpy.context.scene.render.filepath = out; bpy.ops.render.render(write_still=True)

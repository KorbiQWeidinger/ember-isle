"""Render a GLB from the concept image's camera. usage: review.py lantern.glb out.png"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
from scene import *
bpy.ops.import_scene.gltf(filepath=sys.argv[1])
for o in bpy.data.objects:
    if o.type=='MESH': print('IN',o.name,len(o.data.polygons),len(o.data.vertices),[round(v,3) for v in o.dimensions],o.location)
ref_camera(2.5); studio(samples=32); bpy.context.scene.render.filepath=os.path.abspath(sys.argv[2]); bpy.ops.render.render(write_still=True)

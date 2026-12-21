"""Render from the concept image's camera, next to the image.
usage: review.py sculpt.npz|crystal.glb out.png"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
from scene import *
src, out = sys.argv[1], os.path.abspath(sys.argv[2])
if src.endswith(".npz"):
    s = stone_mesh(src); s.data.materials.append(stone_material()); gem(-np.load(os.path.join(HERE, 'cam.npy'))[0]); rings()
else: bpy.ops.import_scene.gltf(filepath=os.path.abspath(src))
ref_camera(); studio(); bpy.context.scene.render.filepath = out; bpy.ops.render.render(write_still=True)
from PIL import Image
a = Image.open(out).convert("RGB"); b = Image.open(os.path.join(HERE, "ref.png")).convert("RGB").resize(a.size, 3)
w = Image.new("RGB", (a.width * 2, a.height)); w.paste(b, (0, 0)); w.paste(a, (a.width, 0)); w.save(out)

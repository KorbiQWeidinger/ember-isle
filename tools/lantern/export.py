"""Pack the baked maps into the game material and write lantern.glb (and a .blend with everything inside).
usage: export.py bakedir out.glb out.blend"""
import sys, os
import bpy, numpy as np
B, GLB, BLEND = [os.path.abspath(p) for p in sys.argv[1:4]]
bpy.ops.wm.open_mainfile(filepath=B + "/low.blend")
load = lambda n: bpy.data.images.load(f"{B}/{n}.png")
px = lambda im: np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)
ao, ro, me = (px(load(n))[..., 0] for n in ("ao", "roughness", "metallic"))
half = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3))
ao, ro, me = half(ao), half(ro), half(me); h, w = ao.shape
orm = bpy.data.images.new("lantern_orm", w, h, alpha=False); orm.colorspace_settings.name = "Non-Color"
orm.pixels.foreach_set(np.dstack([ao, ro, me, np.ones_like(ao)]).astype(np.float32).ravel())
orm.filepath_raw = B + "/orm.png"; orm.file_format = "PNG"; orm.save()
for m in list(bpy.data.materials):
    if m.name != "MAT_Lantern": bpy.data.materials.remove(m)
m = bpy.data.materials["MAT_Lantern"]; t = m.node_tree
for n in [n for n in t.nodes if n.type == "TEX_IMAGE"]: t.nodes.remove(n)
b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
def tex(im, nc):
    n = t.nodes.new("ShaderNodeTexImage"); n.image = im; im.colorspace_settings.name = "Non-Color" if nc else "sRGB"; return n.outputs[0]
t.links.new(tex(load("basecolor"), False), b.inputs["Base Color"])
nm = t.nodes.new("ShaderNodeNormalMap"); t.links.new(tex(load("normal"), True), nm.inputs["Color"]); t.links.new(nm.outputs[0], b.inputs["Normal"])
sep = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(tex(orm, True), sep.inputs[0])
t.links.new(sep.outputs[1], b.inputs["Roughness"]); t.links.new(sep.outputs[2], b.inputs["Metallic"])
g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
gn = t.nodes.new("ShaderNodeGroup"); gn.node_tree = g; t.links.new(sep.outputs[0], gn.inputs[0])
m.use_backface_culling = True
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", export_image_format="WEBP", export_image_quality=82, export_yup=True, export_apply=True, export_tangents=False)
for im in bpy.data.images:
    if im.users and im.has_data: im.pack()
bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
print("GLB", os.path.getsize(GLB))

"""Pack the baked maps into the game material and write the GLB (and a .blend with everything inside).
usage: export.py bakedir out.glb out.blend"""
import os, sys
import bpy, numpy as np
B, GLB, BLEND = [os.path.abspath(p) for p in sys.argv[1:4]]
bpy.ops.wm.open_mainfile(filepath=B + "/low.blend")
load = lambda n: bpy.data.images.load(f"{B}/{n}.png")
def half(n):
    im = load(n); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[..., :3]; return a.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))
def save(name, a, nc):
    im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False); im.colorspace_settings.name = "Non-Color" if nc else "sRGB"
    im.pixels.foreach_set(np.dstack([a, np.ones(a.shape[:2])]).astype(np.float32).ravel()); im.filepath_raw = f"{B}/{name}.png"; im.file_format = "PNG"; im.save(); return im
ao, ro = .35 + .65 * half("ao")[..., 0], half("roughness")[..., 0]
def paint_shadows():
    """Part of the contact shadow goes into the colour: the game's flat light would lose it otherwise."""
    im = load("basecolor"); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    k = load("ao"); q = np.empty(w * h * 4, np.float32); k.pixels.foreach_get(q); q = q.reshape(h, w, 4)[..., :1]
    return save("campfire_color", a[..., :3] * (1 - .3 * (1 - q)), False)
orm = save("campfire_orm", np.dstack([ao, ro, ao * 0]), True); glow = save("campfire_glow", half("emissive"), False); color = paint_shadows()
for m in list(bpy.data.materials):
    if m.name != "MAT_Campfire": bpy.data.materials.remove(m)
m = bpy.data.materials["MAT_Campfire"]; t = m.node_tree
for n in [n for n in t.nodes if n.type == "TEX_IMAGE"]: t.nodes.remove(n)
b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
def tex(im, nc):
    n = t.nodes.new("ShaderNodeTexImage"); n.image = im; im.colorspace_settings.name = "Non-Color" if nc else "sRGB"; return n.outputs[0]
t.links.new(tex(color, False), b.inputs["Base Color"]); b.inputs["Metallic"].default_value = 0
nm = t.nodes.new("ShaderNodeNormalMap"); t.links.new(tex(load("normal"), True), nm.inputs["Color"]); t.links.new(nm.outputs[0], b.inputs["Normal"])
sep = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(tex(orm, True), sep.inputs[0]); t.links.new(sep.outputs[1], b.inputs["Roughness"])
t.links.new(tex(glow, False), b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1
g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
gn = t.nodes.new("ShaderNodeGroup"); gn.node_tree = g; t.links.new(sep.outputs[0], gn.inputs[0])
m.use_backface_culling = True
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", export_image_format="WEBP", export_image_quality=82, export_yup=True, export_apply=True, export_tangents=False)
for im in list(bpy.data.images):
    if im.users and im.has_data: im.pack()
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
print("GLB", os.path.getsize(GLB))

"""Pack the baked meshes into one GLB (and a .blend to open by hand).
usage: export.py workdir out.glb out.blend name..."""
import sys
import bpy
import numpy as np

W, GLB, BLEND, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
bpy.ops.wm.read_factory_settings(use_empty=True)
for i, n in enumerate(names):
    z = np.load(f"{W}/{n}_mesh.npz")
    me = bpy.data.meshes.new(n)
    me.from_pydata(z["v"].tolist(), [], z["f"].tolist())
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", z["uv"][z["f"].ravel()].astype(np.float32).ravel())
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(z["n"].tolist())
    o = bpy.data.objects.new(n, me)
    bpy.context.scene.collection.objects.link(o)
    mt = bpy.data.materials.new(n)
    nt = mt.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.88
    b.inputs["Metallic"].default_value = 0
    if "c" in z:                             # blades and leaves: colour per vertex, no textures
        a = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", np.column_stack([z["c"], np.ones(len(z["c"]))]).astype(np.float32).ravel())
        col = nt.nodes.new("ShaderNodeVertexColor")
        col.layer_name = "Color"
        nt.links.new(col.outputs[0], b.inputs["Base Color"])
        me.materials.append(mt)
        continue
    for kind in ("color", "normal"):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(f"{W}/{n}_{kind}.png")
        t.image.pack()
        if kind == "color":
            nt.links.new(t.outputs[0], b.inputs["Base Color"])
        else:
            t.image.colorspace_settings.name = "Non-Color"
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nt.links.new(t.outputs[0], nm.inputs["Color"])
            nt.links.new(nm.outputs[0], b.inputs["Normal"])
    me.materials.append(mt)
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", export_image_format="WEBP", export_image_quality=82,
                          export_tangents=False, export_animations=False)
for i, o in enumerate(bpy.context.scene.objects):
    o.location.x = 0 if o.name == "cliff_moss" else i * 4   # the moss stays on its block
bpy.ops.wm.save_as_mainfile(filepath=BLEND)

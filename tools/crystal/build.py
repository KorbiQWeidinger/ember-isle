"""Simplify the pedestal, unwrap and bake it, add crystal, runes and rings, write crystal.glb and a .blend.
usage: build.py sculpt.npz triangles resolution out.glb out.blend"""
import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, numpy as np, xatlas
bpy.ops.wm.read_factory_settings(use_empty=True)
from scene import *
SRC, TRIS, RES, GLB, BLEND = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), *map(os.path.abspath, sys.argv[4:6])
sc = bpy.context.scene; T = time.time()
hi = stone_mesh(SRC); hi.data.materials.append(stone_material())
m = hi.modifiers.new("d", "DECIMATE"); m.ratio = TRIS / len(hi.data.polygons)
me = bpy.data.meshes.new_from_object(hi.evaluated_get(bpy.context.evaluated_depsgraph_get())); hi.modifiers.clear()
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < .003 and f.normal.z < -.8], context="FACES")
bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
V = np.array([v.co for v in me.vertices], np.float32); F = np.array([p.vertices for p in me.polygons], np.uint32)
at = xatlas.Atlas(); at.add_mesh(V, F); co = xatlas.ChartOptions(); co.max_cost = 6; co.normal_deviation_weight = 1.2; co.max_iterations = 3
po = xatlas.PackOptions(); po.resolution = RES; po.padding = 4; po.bilinear = True; at.generate(co, po)
vm, F, uv = at[0]; print("charts", at.chart_count, "used", at.utilization, "atlas", at.width, at.height)
low = bpy.data.materials.new("MAT_Pedestal"); lo = link("Pedestal", V[vm], F.tolist(), low, True)
lo.data.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[F.ravel()].astype(np.float32).ravel())
bm = bmesh.new(); bm.from_mesh(lo.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.to_mesh(lo.data); bm.free()

sc.render.engine = "CYCLES"; sc.cycles.use_denoising = False; sc.render.bake.margin = 8; sc.render.bake.use_selected_to_active = True
sc.world = bpy.data.worlds.new("W"); nt = low.node_tree
lo.select_set(True); hi.select_set(True); bpy.context.view_layer.objects.active = lo
def bake(kind, samples):
    im = bpy.data.images.new("b", RES, RES, alpha=False, float_buffer=True); im.colorspace_settings.name = "Non-Color"
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; nt.nodes.active = n; sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, cage_extrusion=.010, max_ray_distance=.025); nt.nodes.remove(n)
    a = np.array(im.pixels[:], np.float32).reshape(RES, RES, 4)[..., :3]; bpy.data.images.remove(im); print(kind, "t%.0f" % (time.time() - T)); return a
nor, ao = bake("NORMAL", 4), bake("AO", 32)
t = hi.data.materials[0].node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); o = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL"); e = t.nodes.new("ShaderNodeEmission")
def emit(name): t.links.new(b.inputs[name].links[0].from_socket, e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return bake("EMIT", 6)
col, rough = emit("Base Color"), emit("Roughness")
col = np.where(col < .0031308, col * 12.92, 1.055 * np.maximum(col, 1e-6) ** (1 / 2.4) - .055)
orm = np.dstack([ao[..., 0], rough[..., 0], ao[..., 0] * 0]).reshape(RES // 2, 2, RES // 2, 2, 3).mean((1, 3))
wire(low, image("pedestal_basecolor", np.clip(col, 0, 1), True), image("pedestal_normal", nor, False), image("pedestal_orm", orm, False))
bpy.data.objects.remove(hi)
gem(); rings()
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", export_image_format="WEBP", export_image_quality=84, export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=True)
for ob in sc.objects:
    if ob.type == "MESH": print(ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons), "tris")
ref_camera(); studio(); bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
print("GLB", os.path.getsize(GLB), "t%.0f" % (time.time() - T))

"""Decimate the sculpt to the game mesh, unwrap stone + railing into one atlas, bake, save textures and GLB.
usage: bake.py high.npz tris res outdir"""
import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np, xatlas
bpy.ops.wm.read_factory_settings(use_empty=True)
from scene import *
src, TR, RES, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), os.path.abspath(sys.argv[4])
os.makedirs(OUT, exist_ok=True); sc = bpy.context.scene; T = time.time()
hi = stone_mesh(src); hi.data.materials.append(stone_material())
rail_hi = railing(); rail_hi.data.materials.append(metal_material())
lo = hi.copy(); lo.data = hi.data.copy(); sc.collection.objects.link(lo)
# simplify: moss fuzz first, then collapse
m = lo.modifiers.new("d", "DECIMATE"); m.ratio = TR / len(lo.data.polygons)
dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(lo.evaluated_get(dg)); lo.modifiers.clear(); lo.data = me
import bmesh
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.triangulate(bm, faces=bm.faces)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < .003 and f.normal.z < -.8], context="FACES")
bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
arr = lambda me: (np.array([v.co for v in me.vertices], np.float32), np.array([p.vertices for p in me.polygons], np.uint32))
bm = bmesh.new(); bm.from_mesh(rail_hi.data); bmesh.ops.triangulate(bm, faces=bm.faces); rm = bpy.data.meshes.new("rl"); bm.to_mesh(rm); bm.free()
Vs, Fs = arr(me); Vr, Fr = arr(rm)
at = xatlas.Atlas(); at.add_mesh(Vs, Fs); at.add_mesh(Vr * .55, Fr)          # railing gets less texture space
co = xatlas.ChartOptions(); co.max_cost = 6.0; co.normal_deviation_weight = 1.2; co.max_iterations = 3
po = xatlas.PackOptions(); po.resolution = RES; po.padding = 6; po.bilinear = True; po.bruteForce = False
at.generate(co, po); print("charts", at.chart_count, "util", at.utilization, "atlas", at.width, at.height, "t%.0f" % (time.time() - T))
out = []
for i, (V, name, h) in enumerate(((Vs, "Lantern_Stone", hi), (Vr, "Lantern_Railing", rail_hi))):
    vm, F, uv = at[i]; me = bpy.data.meshes.new(name); me.from_pydata(V[vm].tolist(), [], F.tolist())
    l = me.uv_layers.new(name="UVMap"); l.data.foreach_set("uv", uv[F.ravel()].astype(np.float32).ravel())
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for f in bm.faces: f.smooth = True
    if i == 1:
        for e in bm.edges: e.smooth = e.calc_face_angle(0) < .9
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); out.append((o, h)); print(name, len(me.polygons), "tris")
bpy.data.objects.remove(lo)
# bake
sc.render.engine = "CYCLES"; sc.cycles.use_denoising = False; sc.render.bake.margin = 8; sc.render.bake.use_selected_to_active = True
w = bpy.data.worlds.new("W"); sc.world = w
mat = bpy.data.materials.new("MAT_Lantern"); nt = mat.node_tree
for o, _ in out: o.data.materials.append(mat)
imgs = {}
def bake(kind, name, samples, noncolor, cage=.012, **k):
    im = bpy.data.images.new(name, RES, RES, alpha=False); im.colorspace_settings.name = "Non-Color" if noncolor else "sRGB"; imgs[name] = im
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; nt.nodes.active = n; sc.cycles.samples = samples
    for i, (o, h) in enumerate(out):
        for q in bpy.data.objects: q.select_set(False); q.hide_render = q not in (o, h)
        h.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type=kind, use_clear=i == 0, cage_extrusion=cage if i == 0 else .001, max_ray_distance=cage * 2.5 if i == 0 else .003, **k)
    im.filepath_raw = f"{OUT}/{name}.png"; im.file_format = "PNG"; im.save(); print(name, "t%.0f" % (time.time() - T))
# base colour through emission, so metal keeps its colour
def emit(sockname):
    for mt in (hi.data.materials[0], rail_hi.data.materials[0]):
        t = mt.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); o = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
        e = t.nodes.new("ShaderNodeEmission"); i = b.inputs[sockname]
        t.links.new(i.links[0].from_socket, e.inputs[0]) if i.links else e.inputs[0].__setattr__("default_value", (i.default_value,) * 3 + (1,))
        t.links.new(e.outputs[0], o.inputs[0])
    return lambda: [mt.node_tree.links.new(next(n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED").outputs[0], next(n for n in mt.node_tree.nodes if n.type == "OUTPUT_MATERIAL").inputs[0]) for mt in (hi.data.materials[0], rail_hi.data.materials[0])]
bake("NORMAL", "normal", 4, True)
bake("AO", "ao", 24, True)
for s_, n_ in (("Base Color", "basecolor"), ("Roughness", "roughness"), ("Metallic", "metallic")):
    un = emit(s_); bake("EMIT", n_, 4, n_ != "basecolor"); un()
bpy.data.objects.remove(hi); bpy.data.objects.remove(rail_hi)
bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/low.blend"); print("done t%.0f" % (time.time() - T))

"""Simplify every part to the game mesh, unwrap all of it into one atlas and bake the detail into textures.
usage: bake.py sculpt_folder resolution outdir"""
import os, sys, time
import bpy, bmesh, numpy as np, xatlas
bpy.ops.wm.read_factory_settings(use_empty=True)
from look import *
src, RES, OUT = sys.argv[1], int(sys.argv[2]), os.path.abspath(sys.argv[3]); os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene; T = time.time()
TRIS = dict(stone=560, log=560, branch=1000, stick=200, bed=3300, pebble=44)          # per part
SPACE = dict(stone=1.0, log=1.35, branch=1.15, stick=1.0, bed=.80, pebble=.7)         # share of the texture
kind = lambda n: n.rstrip("0123456789")
hi = parts(src); lo = []; at = xatlas.Atlas()
for h in hi:
    clean = f"{src}/{h.name}_clean.npz"              # simplified from the shape without cracks and chips, which belong in the texture
    if os.path.exists(clean):
        d = np.load(clean); o = bpy.data.objects.new("c", bpy.data.meshes.new("c")); o.data.from_pydata(d["V"], [], d["F"])
    else: o = h.copy(); o.data = h.data.copy()
    sc.collection.objects.link(o)
    m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, TRIS[kind(h.name)] / len(o.data.polygons))
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < .003 and f.normal.z < -.8], context="FACES")   # never seen
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    V = np.array([v.co for v in me.vertices], np.float32); Fc = np.array([p.vertices for p in me.polygons], np.uint32)
    lo.append((h.name, V, Fc)); at.add_mesh(V * SPACE[kind(h.name)], Fc)
co = xatlas.ChartOptions(); co.max_cost = 12.0; co.normal_deviation_weight = .8; co.max_iterations = 3
po = xatlas.PackOptions(); po.resolution = RES; po.padding = 5; po.bilinear = True; po.bruteForce = False
at.generate(co, po); print("charts", at.chart_count, "util", at.utilization, at.width, at.height, "t%.0f" % (time.time() - T), flush=True)


def joined(name, objs):
    for q in bpy.data.objects: q.select_set(False)
    for q in objs: q.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); objs[0].name = objs[0].data.name = name; return objs[0]


mat = bpy.data.materials.new("MAT_Campfire"); nt = mat.node_tree; low = []
step = np.array([1.3, 0, 0])                         # for baking the parts stand apart, so neighbours cannot print onto each other
for i, (n, V, _) in enumerate(lo):
    vm, Fc, uv = at[i]; me = bpy.data.meshes.new(n + "_low"); me.from_pydata((V[vm] + step * i).tolist(), [], Fc.tolist())
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", (uv[Fc.ravel()] * [at.width / max(at.width, at.height), at.height / max(at.width, at.height)]).astype(np.float32).ravel())
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free(); me.materials.append(mat)
    me.attributes.new("part", "INT", "POINT").data.foreach_set("value", np.full(len(me.vertices), i, np.int32))
    o = bpy.data.objects.new(n + "_low", me); sc.collection.objects.link(o); low.append(o)
    h = hi[i]; h.data.attributes.new("part", "INT", "POINT").data.foreach_set("value", np.full(len(h.data.vertices), i, np.int32)); h.location = step * i
bpy.context.view_layer.update()
mats = {h.data.materials[0] for h in hi}
L, Hi = joined("Campfire", low), joined("HIGH", hi); print("tris", len(L.data.polygons), "sculpt", len(Hi.data.polygons), flush=True)


def gather(o, sign):                                 # back to the assembled fire, or apart again
    a = np.zeros(len(o.data.vertices), np.int32); o.data.attributes["part"].data.foreach_get("value", a)
    c = np.zeros(len(a) * 3, np.float32); o.data.vertices.foreach_get("co", c); c = c.reshape(-1, 3) + (sign * step * a[:, None]).astype(np.float32)
    o.data.vertices.foreach_set("co", c.ravel()); o.data.update()


sc.render.engine = "CYCLES"; sc.cycles.use_denoising = False; sc.render.bake.margin = 8; sc.render.bake.use_selected_to_active = True; sc.world = bpy.data.worlds.new("W")


def bake(typ, name, samples, noncolor, cage=.012, **k):
    im = bpy.data.images.new(name, RES, RES, alpha=False); im.colorspace_settings.name = "Non-Color" if noncolor else "sRGB"
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; nt.nodes.active = n; sc.cycles.samples = samples
    for q in bpy.data.objects: q.select_set(False)
    Hi.select_set(True); L.select_set(True); bpy.context.view_layer.objects.active = L
    bpy.ops.object.bake(type=typ, use_clear=True, cage_extrusion=cage, max_ray_distance=cage * 2.5, **k)
    im.filepath_raw = f"{OUT}/{name}.png"; im.file_format = "PNG"; im.save(); print(name, "t%.0f" % (time.time() - T), flush=True)


bake("NORMAL", "normal", 4, True)
for sock, name in (("Base Color", "basecolor"), ("Roughness", "roughness"), ("Emission Color", "emissive")):
    for m in mats:                                    # show one input of the material as plain light
        t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); o = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
        e = t.nodes.new("ShaderNodeEmission"); i = b.inputs[sock]
        if i.links: t.links.new(i.links[0].from_socket, e.inputs[0])
        else: v = i.default_value; e.inputs[0].default_value = (v, v, v, 1) if isinstance(v, float) else v
        t.links.new(e.outputs[0], o.inputs[0])
    bake("EMIT", name, 4, name == "roughness")
gather(L, -1); gather(Hi, -1)
bake("AO", "ao", 20, True, .006)
bpy.data.objects.remove(Hi); L.data.attributes.remove(L.data.attributes["part"])
bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/low.blend"); print("done t%.0f" % (time.time() - T), flush=True)

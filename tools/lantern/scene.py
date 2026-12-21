"""Shared Blender helpers: load the sculpt, materials, railing, matched camera, review light."""
import bpy, math, os, numpy as np
from mathutils import Vector, Matrix


def stone_mesh(path, name="Stone_HIGH"):
    d = np.load(path); V, F = d["V"], d["F"]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V)); me.vertices.foreach_set("co", V.astype(np.float32).ravel())
    me.loops.add(F.size); me.loops.foreach_set("vertex_index", F.ravel().astype(np.int32))
    me.polygons.add(len(F)); me.polygons.foreach_set("loop_start", np.arange(0, F.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    for k in ("moss", "open1", "open2", "convex", "inside", "var"):
        a = me.attributes.new(k, "FLOAT", "POINT"); a.data.foreach_set("value", d[k].astype(np.float32))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


class G:
    """Tiny node-graph helper."""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.t = s.m.node_tree
        s.b = next(n for n in s.t.nodes if n.type == "BSDF_PRINCIPLED")
        s.co = s.t.nodes.new("ShaderNodeTexCoord").outputs["Object"]
    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sock)
        else: sock.default_value = v
    def attr(s, k):
        n = s.t.nodes.new("ShaderNodeAttribute"); n.attribute_name = k; return n.outputs["Fac"]
    def math(s, op, a, b=0.0, clamp=False):
        n = s.t.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
        s.put(n.inputs[0], a); s.put(n.inputs[1], b); return n.outputs[0]
    def noise(s, scale, detail=4, rough=.6):
        n = s.t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail; n.inputs["Roughness"].default_value = rough
        s.put(n.inputs["Vector"], s.co); return n.outputs[0]
    def rng(s, v, a, b, c=0.0, d=1.0):
        n = s.t.nodes.new("ShaderNodeMapRange"); s.put(n.inputs[0], v)
        for i, q in enumerate((a, b, c, d)): n.inputs[1 + i].default_value = q
        return n.outputs[0]
    def mix(s, f, a, b):
        n = s.t.nodes.new("ShaderNodeMix"); n.data_type = "RGBA"
        c = [i for i in n.inputs if i.type == "RGBA"]; s.put(n.inputs[0], f); s.put(c[0], a); s.put(c[1], b)
        return next(o for o in n.outputs if o.type == "RGBA")


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c], 1)


def stone_material():
    g = G("MAT_LanternStone")
    moss = g.attr("moss")
    grain = g.noise(260, 3, .7); blot = g.noise(22, 5, .62); big = g.noise(5, 3, .5); fine = g.noise(700, 2, .7)
    c = g.mix(g.rng(blot, .36, .64), srgb("6a675f"), srgb("9d9a90"))
    c = g.mix(g.rng(big, .44, .62, 0, .5), c, srgb("735c4f"))             # warm brown staining
    c = g.mix(g.rng(grain, .46, .32, 0, .75), c, srgb("3d3a35"))           # dark mineral specks
    c = g.mix(g.rng(grain, .60, .72, 0, .5), c, srgb("b9b4a9"))            # light specks
    c = g.mix(g.rng(g.math("MULTIPLY", g.attr("convex"), g.rng(g.attr("open2"), .8, 1)), .12, .6, 0, .6), c, srgb("bbb6ab"))  # worn edges
    c = g.mix(g.rng(g.attr("open1"), .82, .42, 0, .95), c, srgb("1f1b17"))  # dirt in cracks and carvings
    c = g.mix(g.rng(g.attr("open2"), .85, .3, 0, .55), c, srgb("4a4236"))
    c = g.mix(g.math("MULTIPLY", g.attr("inside"), .45), c, srgb("6a4a34"))  # sooty firebox
    thin = g.rng(g.math("ADD", moss, g.rng(blot, .4, .7, -.05, .22)), .0, .45, 0, .7)
    c = g.mix(g.math("MULTIPLY", thin, g.rng(g.attr("inside"), 0, .5, 1, 0)), c, srgb("6d6f3c"))
    mf = g.noise(330, 3, .75); mb = g.noise(34, 3, .6)
    mc = g.mix(g.rng(mb, .35, .65), srgb("545e1d"), srgb("858a2c"))
    mc = g.mix(g.rng(mf, .40, .62), g.mix(.55, mc, srgb("2c330f")), mc)
    mc = g.mix(g.rng(mf, .60, .74, 0, .6), mc, srgb("a9a745"))
    mm = g.rng(g.math("ADD", moss, g.rng(mf, .3, .7, -.42, .42)), .28, .80)
    g.put(g.b.inputs["Base Color"], g.mix(mm, c, mc))
    g.put(g.b.inputs["Roughness"], g.rng(g.math("ADD", g.math("MULTIPLY", mm, .5), g.math("MULTIPLY", blot, .5)), .1, .9, .78, .98))
    h = g.math("ADD", g.math("MULTIPLY", grain, 1.1), g.math("MULTIPLY", g.noise(90, 5, .65), 1.1))
    h = g.math("ADD", h, g.math("MULTIPLY", g.math("MULTIPLY", mf, mm), 2.6))
    b = g.t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .8; b.inputs["Distance"].default_value = .0022
    g.put(b.inputs["Height"], h); g.put(g.b.inputs["Normal"], b.outputs[0])
    return g.m


def metal_material():
    g = G("MAT_LanternMetal")
    n = g.noise(60, 4, .65)
    g.put(g.b.inputs["Base Color"], g.mix(g.rng(n, .35, .68), srgb("4a3627"), srgb("8a6a4c")))
    g.put(g.b.inputs["Roughness"], g.rng(n, .3, .7, .45, .75)); g.b.inputs["Metallic"].default_value = .15   # the game has no reflections yet, full metal would turn black
    return g.m


def railing():
    """Four forged panels: two bars, a scroll at each end and a crossed lattice between them."""
    import bmesh
    w, z0, z1 = .126, .868, .950; r = .0042; zc = (z0 + z1) / 2; h = (z1 - z0) / 2
    paths = [[(-w, z0 + .003), (w, z0 + .003)], [(-w, z1), (w, z1)], [(-w + .004, z0), (-w + .004, z1)], [(w - .004, z0), (w - .004, z1)]]
    for s in (-1, 1):
        cx = s * .083; sp = []
        for i in range(23):
            t = i / 22; a = math.pi * .5 + t * math.pi * 3.0; q = .0335 * (1 - t) + .007
            sp.append((cx + s * -math.cos(a) * q, zc + math.sin(a) * q * 1.02))
        paths.append(sp)
        paths.append([(s * .052, z1 - .003), (s * .030, zc + .008), (s * -.004, z0 + .006)])
        paths.append([(s * .056, z0 + .006), (s * .030, zc - .004), (s * .004, z1 - .006)])
    bm = bmesh.new()
    for q in range(4):
        R = Matrix.Rotation(-math.pi / 2 * q, 3, "Z")
        for k, p in enumerate(paths):
            rr = r * (1.25 if k < 2 else .85); rings = []
            for i, (u, z) in enumerate(p):
                a, b = p[max(i - 1, 0)], p[min(i + 1, len(p) - 1)]
                t = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = (-t.y, t.x)
                if k == 0: pass
                ring = [bm.verts.new(R @ Vector((u + n[0] * rr * c, -.158 + s_ * rr * 1.1, z + n[1] * rr * c)))
                        for c, s_ in ((1, -.75), (1, .75), (-1, .75), (-1, -.75))]
                rings.append(ring)
            for A, B in zip(rings, rings[1:]):
                for i in range(4): bm.faces.new((A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Railing"); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("Railing", me); bpy.context.scene.collection.objects.link(ob)
    return ob


def ref_camera(scale=2.5):
    """Camera recovered from the concept image, cropped to the lantern (240x420 px of the picture)."""
    az, Hc, Dc, f, pit, x0 = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cam.npy"))
    sc = bpy.context.scene; cd = bpy.data.cameras.new("REF_cam"); cam = bpy.data.objects.new("REF_cam", cd)
    sc.collection.objects.link(cam); sc.camera = cam
    cd.sensor_width = 36; cd.lens = f / 1182 * 36; cd.shift_x = -x0 / 1182
    cam.location = (-math.sin(az) * Dc, -math.cos(az) * Dc, Hc)
    cam.rotation_euler = (math.pi / 2 - pit, 0, -az)
    r = sc.render; r.resolution_x, r.resolution_y = 1182, 665; r.resolution_percentage = int(scale * 100)
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = 480 / 1182, 720 / 1182
    r.border_min_y, r.border_max_y = 1 - 560 / 665, 1 - 140 / 665
    return cam


def light(name, loc, energy, size, color, at=(0, 0, .9)):
    d = bpy.data.lights.new(name, "AREA"); d.energy = energy; d.size = size; d.color = color
    o = bpy.data.objects.new(name, d); o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); bpy.context.scene.collection.objects.link(o)


def studio(floor=True, fire=True, samples=48):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "Standard"; sc.render.threads_mode = "AUTO"
    w = bpy.data.worlds.new("W"); sc.world = w
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = srgb("b3aba0"); bg.inputs[1].default_value = .7
    light("key", (3.2, -3.4, 4.2), 420, 1.3, (1, .97, .92)); light("fill", (-4, -2, 2), 14, 3, (1, .86, .76))
    if fire:
        d = bpy.data.lights.new("fire", "POINT"); d.energy = 7; d.color = (1, .42, .10); d.shadow_soft_size = .04
        o = bpy.data.objects.new("fire", d); o.location = (0, 0, .99); sc.collection.objects.link(o)
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=40); p = bpy.context.object
        m = bpy.data.materials.new("floor"); next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = srgb("aea69b"); p.data.materials.append(m)

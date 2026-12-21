"""Blender helpers for the campfire: load the sculpted parts, materials, the picture's camera and light."""
import glob, os, sys
import bpy, numpy as np
from mathutils import Vector
sys.path.insert(1, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lantern"))
from scene import G as _G, srgb, light
from layout import CAM, CENTRE, F

MASKS = ("open1", "open2", "convex", "soot", "char", "ember", "ash", "bark", "end", "glow", "up", "facet")


class G(_G):
    """Node helper whose noise follows the part's own coordinates, so wood grain runs along the wood."""
    def __init__(s, name):
        super().__init__(name); s.b.inputs["Emission Color"].default_value = (0, 0, 0, 1); a = s.t.nodes.new("ShaderNodeAttribute"); a.attribute_name = "lc"; s.co = a.outputs["Vector"]
    def noise(s, scale, detail=4, rough=.6, stretch=None):
        co = s.co
        if stretch:
            m = s.t.nodes.new("ShaderNodeVectorMath"); m.operation = "MULTIPLY"; s.put(m.inputs[0], co); m.inputs[1].default_value = stretch; co = m.outputs[0]
        old, s.co = s.co, co; o = super().noise(scale, detail, rough); s.co = old; return o
    def mul(s, a, b): return s.math("MULTIPLY", a, b)
    def add(s, a, b): return s.math("ADD", a, b)
    def tone(s, c, low, high):
        """Painted light: faces that look down get darker, faces that look up lighter, so the facets read in flat light."""
        return s.shade(c, s.rng(s.attr("up"), -.7, .95, low, high))
    def shade(s, c, k):
        n = s.t.nodes.new("ShaderNodeVectorMath"); n.operation = "SCALE"
        s.put(n.inputs[0], c); s.put(n.inputs["Scale"], k); return n.outputs[0]
    def bump(s, h, dist, strength=.8):
        b = s.t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = strength; b.inputs["Distance"].default_value = dist
        s.put(b.inputs["Height"], h); s.put(s.b.inputs["Normal"], b.outputs[0])
    def glow(s, amount):
        """Ember light: dark red to orange-yellow with the amount."""
        c = s.mix(s.rng(amount, .15, .60), srgb("a01503"), srgb("ff4a08")); c = s.mix(s.rng(amount, .60, 1.0), c, srgb("ffb03a"))
        s.put(s.b.inputs["Emission Color"], s.mix(s.rng(amount, .04, .45), (0, 0, 0, 1), c)); s.b.inputs["Emission Strength"].default_value = 1.0


def stone_material():
    g = G("MAT_FireStone")
    blot = g.noise(17, 4, .55); big = g.noise(8, 2, .5); grain = g.noise(150, 3, .6); streak = g.noise(26, 3, .55, (1, 2.6, 1))
    c = g.mix(g.rng(blot, .38, .62), srgb("4e4d4a"), srgb("797670"))                    # cool grey
    c = g.mix(g.rng(big, .50, .64, 0, .70), c, srgb("64574e"))                           # brown patches, few and large
    c = g.mix(g.rng(streak, .56, .70, 0, .45), c, srgb("57534d"))
    c = g.mix(g.rng(grain, .42, .30, 0, .6), c, srgb("332f2a"))
    c = g.mix(g.rng(g.noise(210, 2, .6), .58, .72, 0, .18), c, srgb("a39c8f"))
    c = g.mix(g.rng(g.mul(g.attr("convex"), g.rng(g.attr("open2"), .8, 1)), .30, .55, 0, .75), c, srgb("aaa394"))   # worn, light facet edges
    c = g.mix(g.rng(g.attr("open1"), .85, .45, 0, .8), c, srgb("2a2520"))
    c = g.mix(g.rng(g.attr("soot"), .35, 1.05, 0, .6), c, srgb("2a2320"))
    g.put(g.b.inputs["Base Color"], g.tone(g.shade(c, g.rng(g.attr("facet"), .1, .95, .72, 1.12)), .85, 1.03)); g.b.inputs["Roughness"].default_value = .88
    g.bump(g.add(g.mul(grain, .5), g.mul(g.noise(48, 4, .6), 1.6)), .0024)
    return g.m


def wood_material(name, dark, mid, pale, barky=True):
    g = G(name)
    char = g.attr("char"); fib = g.noise(95, 3, .55, (.045, 1, 1)); wide = g.noise(32, 2, .5, (.08, 1, 1)); fine = g.noise(260, 2, .55, (.06, 1, 1))
    c = g.mix(g.rng(wide, .36, .64), srgb(mid), srgb(pale))
    c = g.mix(g.rng(fib, .46, .34, 0, .62), c, srgb(dark))                               # clear dark grain lines
    c = g.mix(g.rng(fine, .56, .68, 0, .30), c, srgb(pale))
    if barky:
        c = g.mix(g.attr("bark"), c, g.mix(g.rng(g.noise(50, 3, .6, (.35, 1, 1)), .4, .6), srgb("2e231a"), srgb("54412f")))
        c = g.mix(g.mul(g.attr("end"), .9), c, g.mix(g.rng(g.noise(90, 2, .5, (.1, 1, 1)), .4, .6), srgb("5e4331"), srgb("8d6b4d")))
    c = g.mix(g.rng(g.attr("open1"), .90, .45, 0, .92), c, srgb("1a110b"))
    c = g.mix(g.rng(g.mul(g.attr("convex"), g.rng(g.attr("open2"), .85, 1)), .30, .75, 0, .5), c, srgb(pale))
    c = g.tone(c, .55, 1.12)
    c = g.mix(g.rng(char, .02, .40, 0, .85), c, srgb("24160d"))                          # scorched rim round the charcoal
    ck = g.mix(g.rng(g.noise(70, 3, .6), .40, .62), srgb("14110f"), srgb("2f2a27"))
    ck = g.mix(g.rng(g.attr("open1"), .95, .60, 0, .9), ck, srgb("060505"))
    ck = g.mix(g.mul(g.attr("ash"), g.rng(g.noise(60, 3, .6), .36, .50, .35, .95)), ck, srgb("bdb7b2"))   # blocks with a coat of grey ash
    c = g.mix(g.rng(char, .38, .56), c, ck)
    g.put(g.b.inputs["Base Color"], c); g.b.inputs["Roughness"].default_value = .86
    g.glow(g.mul(g.attr("ember"), g.rng(g.noise(30, 2, .5), .35, .60, .45, 1.0)))
    g.bump(g.add(g.mul(fib, 1.6), g.mul(fine, .4)), .0014)
    return g.m


def bed_material():
    g = G("MAT_Coals")
    n = g.noise(90, 3, .6); b = g.noise(28, 2, .5)
    c = g.mix(g.rng(n, .40, .64), srgb("1d1916"), srgb("3b3531"))
    c = g.mix(g.mul(g.attr("ash"), g.rng(b, .40, .52, .1, .95)), c, g.mix(g.rng(n, .38, .60), srgb("6f6a65"), srgb("a29c96")))
    c = g.mix(g.rng(g.attr("open1"), .9, .4, 0, .9), c, srgb("0a0807"))
    g.put(g.b.inputs["Base Color"], g.tone(c, .5, 1.1)); g.b.inputs["Roughness"].default_value = .95
    g.glow(g.mul(g.attr("ember"), g.rng(g.noise(16, 2, .5), .34, .58, .45, 1.05)))
    g.bump(g.add(n, b), .0014)
    return g.m


def parts(folder):
    """All sculpted parts as Blender objects with their materials."""
    split = wood_material("MAT_SplitWood", "2e251f", "6b594a", "a28d76"); grey = wood_material("MAT_Branch", "29231e", "655a51", "9c8f82", False)
    rock, coal = stone_material(), bed_material(); out = []
    for p in sorted(p for p in glob.glob(folder + "/*.npz") if not p.endswith("_clean.npz")):
        n = os.path.basename(p)[:-4]; d = dict(np.load(p)); d["up"] = d["N"][:, 2]; V, Fc = d["V"], d["F"]; me = bpy.data.meshes.new(n)
        me.vertices.add(len(V)); me.vertices.foreach_set("co", V.ravel())
        me.loops.add(Fc.size); me.loops.foreach_set("vertex_index", Fc.ravel())
        me.polygons.add(len(Fc)); me.polygons.foreach_set("loop_start", np.arange(0, Fc.size, 3, dtype=np.int32))
        me.update(calc_edges=True); me.polygons.foreach_set("use_smooth", np.ones(len(Fc), bool))
        for k in MASKS: me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", (d[k] if k in d else np.zeros(len(V))).astype(np.float32))
        me.attributes.new("lc", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", d["lc"].ravel())
        me.materials.append(split if n.startswith("log") else grey if n in ("branch", "stick") else coal if n == "bed" else rock)
        o = bpy.data.objects.new(n, me); bpy.context.scene.collection.objects.link(o); out.append(o)
    return out


def ref_camera(scale=4.0, box=(690, 370, 940, 570)):
    """The concept picture's camera, cropped to the campfire."""
    sc = bpy.context.scene; cd = bpy.data.cameras.new("REF_cam"); cam = bpy.data.objects.new("REF_cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    cd.sensor_width = 36; cd.lens = F / 1182 * 36; cd.shift_x = -(CENTRE[0] - 591) / 1182; cd.shift_y = (CENTRE[1] - 332.5) / 1182
    cam.location = CAM; cam.rotation_euler = Vector(-CAM).to_track_quat("-Z", "Y").to_euler()
    r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage = 1182, 665, int(scale * 100); r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = box[0] / 1182, box[2] / 1182; r.border_min_y, r.border_max_y = 1 - box[3] / 665, 1 - box[1] / 665
    return cam


def studio(samples=32, fire=True):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("W"); sc.world = w; bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = srgb("b3aba0"); bg.inputs[1].default_value = .62
    light("key", (2.6, -2.0, 3.6), 330, .9, (1, .97, .92), (0, 0, .1))
    if fire:
        for z, e in ((.17, 3.5), (.36, 3.0)):
            d = bpy.data.lights.new("fire", "POINT"); d.energy = e; d.color = (1, .42, .10); d.shadow_soft_size = .05
            o = bpy.data.objects.new("fire", d); o.location = (.0, .06, z); sc.collection.objects.link(o)
    bpy.ops.mesh.primitive_plane_add(size=40); p = bpy.context.object; m = bpy.data.materials.new("floor")
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = srgb("c8c0b6"); p.data.materials.append(m)

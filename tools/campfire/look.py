"""Blender helpers for the campfire: load the sculpted parts, materials, the picture's camera and light."""
import glob, os, sys
import bpy, numpy as np
from mathutils import Vector
sys.path.insert(1, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lantern"))
from scene import G as _G, srgb, light
from layout import CAM, CENTRE, F

MASKS = ("open1", "open2", "convex", "soot", "char", "ember", "ash", "bark", "end", "glow")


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
    def bump(s, h, dist, strength=.8):
        b = s.t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = strength; b.inputs["Distance"].default_value = dist
        s.put(b.inputs["Height"], h); s.put(s.b.inputs["Normal"], b.outputs[0])
    def glow(s, amount):
        """Ember light: dark red to orange-yellow with the amount."""
        c = s.mix(s.rng(amount, .15, .60), srgb("a01503"), srgb("ff4a08")); c = s.mix(s.rng(amount, .60, 1.0), c, srgb("ffb03a"))
        s.put(s.b.inputs["Emission Color"], s.mix(s.rng(amount, .04, .45), (0, 0, 0, 1), c)); s.b.inputs["Emission Strength"].default_value = 1.0


def stone_material():
    g = G("MAT_FireStone")
    grain = g.noise(230, 3, .7); blot = g.noise(20, 5, .62); big = g.noise(7, 3, .5); lay = g.noise(16, 4, .6, (1, 1, 4.5))
    c = g.mix(g.rng(blot, .36, .64), srgb("55504a"), srgb("847d73"))
    c = g.mix(g.rng(big, .42, .62, 0, .6), c, srgb("755a49"))                 # warm brown staining
    c = g.mix(g.rng(lay, .52, .68, 0, .45), c, srgb("56504a"))
    c = g.mix(g.rng(grain, .46, .32, 0, .65), c, srgb("3b3833"))
    c = g.mix(g.rng(grain, .60, .72, 0, .45), c, srgb("b5aea2"))
    c = g.mix(g.rng(g.mul(g.attr("convex"), g.rng(g.attr("open2"), .8, 1)), .14, .6, 0, .7), c, srgb("aaa294"))
    c = g.mix(g.rng(g.attr("open1"), .85, .45, 0, .9), c, srgb("221d19"))
    c = g.mix(g.rng(g.attr("open2"), .85, .3, 0, .45), c, srgb("453d34"))
    c = g.mix(g.rng(g.add(g.attr("soot"), g.rng(blot, .3, .7, -.25, .25)), .35, 1.05, 0, .72), c, srgb("2a2320"))   # soot on the fire side
    g.put(g.b.inputs["Base Color"], c); g.put(g.b.inputs["Roughness"], g.rng(blot, .3, .7, .78, .95))
    g.bump(g.add(g.mul(grain, 1.1), g.mul(g.noise(85, 5, .65), 1.2)), .0022)
    return g.m


def wood_material(name, dark, mid, pale, barky=True):
    g = G(name)
    char = g.attr("char"); fib = g.noise(150, 4, .65, (.06, 1, 1)); wide = g.noise(38, 3, .6, (.10, 1, 1)); blot = g.noise(14, 4, .6, (.5, 1, 1)); fine = g.noise(420, 2, .6, (.12, 1, 1))
    c = g.mix(g.rng(wide, .34, .66), srgb(mid), srgb(pale))
    c = g.mix(g.rng(fib, .52, .34, 0, .75), c, srgb(dark))
    c = g.mix(g.rng(blot, .50, .68, 0, .55), c, srgb(dark))
    c = g.mix(g.rng(fine, .56, .70, 0, .35), c, srgb(pale))
    if barky:
        bk = g.mix(g.rng(g.noise(60, 4, .65, (.35, 1, 1)), .38, .62), srgb("2e231a"), srgb("5b4835"))
        c = g.mix(g.attr("bark"), c, bk)
        ex = g.mix(g.rng(g.noise(120, 3, .6, (.1, 1, 1)), .4, .6), srgb("3a2a1b"), srgb("6d5033"))
        c = g.mix(g.mul(g.attr("end"), .85), c, ex)
    c = g.mix(g.rng(g.attr("open1"), .90, .45, 0, .92), c, srgb("1d140d"))
    c = g.mix(g.rng(g.attr("open2"), .8, .3, 0, .4), c, srgb("2b1e14"))
    c = g.mix(g.rng(g.mul(g.attr("convex"), g.rng(g.attr("open2"), .85, 1)), .3, .8, 0, .4), c, srgb(pale))
    scorch = g.rng(g.add(char, g.rng(blot, .3, .7, -.12, .12)), .02, .34, 0, .82)
    c = g.mix(scorch, c, srgb("2b1a10"))
    speck = g.noise(300, 4, .7)
    ck = g.mix(g.rng(speck, .42, .66), srgb("100e0d"), srgb("38332f"))
    ck = g.mix(g.rng(g.mul(g.attr("ash"), g.rng(speck, .25, .45)), .10, .5, 0, .9), ck, srgb("a39c94"))    # grey ash on the charcoal
    c = g.mix(g.rng(g.add(char, g.rng(fib, .3, .7, -.12, .12)), .34, .62), c, ck)
    g.put(g.b.inputs["Base Color"], c); g.put(g.b.inputs["Roughness"], g.rng(fib, .3, .7, .74, .94))
    g.glow(g.mul(g.attr("ember"), g.rng(g.noise(90, 3, .6), .30, .60, .45, 1.1)))
    g.bump(g.add(g.mul(fib, 1.6), g.add(g.mul(fine, .6), g.mul(g.mul(speck, char), 1.2))), .0016)
    return g.m


def bed_material():
    g = G("MAT_Coals")
    n = g.noise(170, 4, .7); b = g.noise(45, 4, .6)
    c = g.mix(g.rng(n, .40, .64), srgb("171412"), srgb("433c37"))
    c = g.mix(g.rng(g.mul(g.attr("ash"), g.rng(b, .36, .58)), .10, .75, 0, .9), c, g.mix(g.rng(n, .38, .60), srgb("6a645e"), srgb("b3aca4")))
    c = g.mix(g.rng(g.attr("open1"), .8, .3, 0, .85), c, srgb("0d0b0a"))
    g.put(g.b.inputs["Base Color"], c); g.b.inputs["Roughness"].default_value = .95
    g.glow(g.mul(g.attr("ember"), g.rng(g.noise(38, 4, .62), .34, .60, .22, 1.1)))
    g.bump(g.add(n, b), .002)
    return g.m


def parts(folder):
    """All sculpted parts as Blender objects with their materials."""
    split = wood_material("MAT_SplitWood", "37200f", "6a4727", "9a7344"); grey = wood_material("MAT_Branch", "33241a", "5c4433", "82684f", False)
    rock, coal = stone_material(), bed_material(); out = []
    for p in sorted(glob.glob(folder + "/*.npz")):
        n = os.path.basename(p)[:-4]; d = np.load(p); V, Fc = d["V"], d["F"]; me = bpy.data.meshes.new(n)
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
        for z, e in ((.17, 7.0), (.36, 5.0)):
            d = bpy.data.lights.new("fire", "POINT"); d.energy = e; d.color = (1, .42, .10); d.shadow_soft_size = .05
            o = bpy.data.objects.new("fire", d); o.location = (.0, .06, z); sc.collection.objects.link(o)
    bpy.ops.mesh.primitive_plane_add(size=40); p = bpy.context.object; m = bpy.data.materials.new("floor")
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = srgb("c8c0b6"); p.data.materials.append(m)

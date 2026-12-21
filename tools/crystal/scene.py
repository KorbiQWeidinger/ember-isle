"""Blender side of the crystal: materials, objects, the picture's camera and a review light."""
import math, os, sys
import bpy, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(1, os.path.join(HERE, "../lantern"))
import importlib.util
_s = importlib.util.spec_from_file_location("lantern_scene", os.path.join(HERE, "../lantern/scene.py"))
_l = importlib.util.module_from_spec(_s); _s.loader.exec_module(_l)
stone_mesh, G, srgb, light = _l.stone_mesh, _l.G, _l.srgb, _l.light
import parts, fit

# Resting pose of the two rings in the picture: (scale, lean to the side, lean to the viewer) in degrees, seen from the camera.
RING_POSES = [(1.0, 25, 17), (1.035, -25, 17)]


def link(name, V, F, mat, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V).tolist(), [], F); me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", np.full(len(F), smooth)); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def stone_material():
    g = G("MAT_PedestalStone"); moss = g.attr("moss")
    grain = g.noise(300, 3, .7); blot = g.noise(24, 5, .62); big = g.noise(6, 3, .5)
    c = g.mix(g.rng(blot, .36, .64), srgb("6b6254"), srgb("988c7b"))
    c = g.mix(g.rng(big, .44, .62, 0, .45), c, srgb("6e5c4b"))
    c = g.mix(g.rng(grain, .46, .32, 0, .7), c, srgb("3a352d"))
    c = g.mix(g.rng(grain, .60, .72, 0, .5), c, srgb("b5aa99"))
    c = g.mix(g.rng(g.math("MULTIPLY", g.attr("convex"), g.rng(g.attr("open2"), .8, 1)), .12, .6, 0, .65), c, srgb("b9ae9d"))   # worn edges
    c = g.mix(g.rng(g.attr("open1"), .82, .42, 0, .95), c, srgb("1d1812"))                                                       # dirt in cracks and carving
    c = g.mix(g.rng(g.attr("open2"), .85, .3, 0, .5), c, srgb("463d30"))
    mf = g.noise(330, 3, .75)
    mc = g.mix(g.rng(mf, .38, .66), srgb("33341a"), srgb("6b6638"))
    mm = g.rng(g.math("ADD", moss, g.rng(mf, .3, .7, -.42, .42)), .25, .9, 0, .85)
    g.put(g.b.inputs["Base Color"], g.mix(mm, c, mc)); g.put(g.b.inputs["Roughness"], g.rng(blot, .3, .7, .82, .97))
    h = g.math("ADD", g.math("MULTIPLY", grain, 1.1), g.math("MULTIPLY", g.noise(95, 5, .65), 1.2))
    b = g.t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .8; b.inputs["Distance"].default_value = .002
    g.put(b.inputs["Height"], h); g.put(g.b.inputs["Normal"], b.outputs[0]); return g.m


def emissive(name, color, strength=1.0):
    g = G(name); g.b.inputs["Base Color"].default_value = (0.02, .008, .004, 1); g.b.inputs["Roughness"].default_value = .12
    g.put(g.b.inputs["Emission Color"], color(g)); g.b.inputs["Emission Strength"].default_value = strength; return g.m


def gem_material():
    """Stand-in for Blender and other viewers; the game replaces it with its own shader (src/crystal.js)."""
    def color(g):
        n = g.t.nodes.new("ShaderNodeVertexColor"); n.layer_name = "Color"; return n.outputs["Color"]
    return emissive("MAT_Crystal", color)


def gem(turn=0):
    V, F, E, planes = parts.crystal()
    o = link("Crystal", V, F, gem_material())
    rng = np.random.default_rng(5); w = rng.normal(size=(6, 3)) * 14; ph = rng.uniform(0, 6, 6)
    cloud = np.sin(V @ w.T + ph).mean(1) * 1.4 + .35 - np.abs(V[:, 2] + .08) * .8
    lin = lambda h: np.array(srgb(h)[:3]); f = np.clip(cloud * .5 + .5, 0, 1)[:, None]
    c = lin("c23a0c") * (1 - f) + lin("ff9a1e") * f; e = E[:, None]; c = c * (1 - e) + lin("ffd873") * e
    a = o.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.c_[c, np.ones(len(c))].astype(np.float32).ravel())
    V, F = parts.runes(planes); r = link("Runes", V, F, emissive("MAT_Runes", lambda g: srgb("ffe98a"), 1.6))
    r.parent = o; o.location.z = parts.CENTRE; o.rotation_euler.z = turn; return o


def image(name, a, srgb_):
    h, w, _ = a.shape; im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = "sRGB" if srgb_ else "Non-Color"
    im.pixels.foreach_set(np.dstack([a, np.ones((h, w))]).astype(np.float32).ravel()); im.update(); im.pack(); return im


def wire(m, col, nor, orm):
    """Colour, normal and occlusion/roughness/metal images into a material the GLB exporter understands."""
    t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    def tex(im): n = t.nodes.new("ShaderNodeTexImage"); n.image = im; return n.outputs[0]
    t.links.new(tex(col), b.inputs["Base Color"])
    nm = t.nodes.new("ShaderNodeNormalMap"); t.links.new(tex(nor), nm.inputs["Color"]); t.links.new(nm.outputs[0], b.inputs["Normal"])
    s = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(tex(orm), s.inputs[0])
    t.links.new(s.outputs[1], b.inputs["Roughness"]); t.links.new(s.outputs[2], b.inputs["Metallic"])
    g = bpy.data.node_groups.get("glTF Material Output")
    if not g: g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    n = t.nodes.new("ShaderNodeGroup"); n.node_tree = g; t.links.new(s.outputs[0], n.inputs[0]); m.use_backface_culling = True


def rings(posed=True):
    from mathutils import Matrix
    m = bpy.data.materials.new("MAT_Rings"); c, n, o = parts.engraving()
    wire(m, image("rings_basecolor", c, True), image("rings_normal", n, False), image("rings_orm", o, False)); out = []
    az = np.load(os.path.join(HERE, "cam.npy"))[0]
    for k, (scale, side, front) in enumerate(RING_POSES):
        V, UV, F = parts.ring(parts.RING_R * scale); r = link("Ring_%s" % "AB"[k], V, F, m, True)
        l = r.data.uv_layers.new(name="UVMap"); l.data.foreach_set("uv", UV[np.array(F).ravel()].astype(np.float32).ravel())
        if posed:
            view = Matrix.Rotation(-az, 4, "Z")
            r.matrix_world = Matrix.Translation((0, 0, parts.CENTRE - .04)) @ view @ Matrix.Rotation(math.radians(side), 4, "Y") @ Matrix.Rotation(math.radians(front), 4, "X") @ view.inverted()
        else: r.location.z = parts.CENTRE
        out.append(r)
    return out


CROP = (55, 210, 235, 575)                       # part of the picture shown, in its pixels


def ref_camera(scale=4):
    from mathutils import Vector
    az, H, D, X, f, pit = np.load(os.path.join(HERE, "cam.npy")); c = fit.cam((az, H, D, X, f, pit))[0]
    sc = bpy.context.scene; cd = bpy.data.cameras.new("REF_cam"); cam = bpy.data.objects.new("REF_cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    cd.sensor_width = 36; cd.lens = f / 1182 * 36; cam.location = c; cam.rotation_euler = (math.pi / 2 - pit, 0, -az)
    r = sc.render; r.resolution_x, r.resolution_y = 1182, 665; r.resolution_percentage = int(scale * 100); r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = CROP[0] / 1182, CROP[2] / 1182; r.border_min_y, r.border_max_y = 1 - CROP[3] / 665, 1 - CROP[1] / 665


def studio(samples=32):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "Standard"; w = bpy.data.worlds.new("W"); sc.world = w
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = srgb("b3aba0"); bg.inputs[1].default_value = .65
    light("key", (3.4, -2.6, 4.2), 330, 1.3, (1, .97, .92)); light("fill", (-4, -2, 2), 14, 3, (1, .86, .76))
    d = bpy.data.lights.new("glow", "POINT"); d.energy = 4; d.color = (1, .42, .12); d.shadow_soft_size = .1
    o = bpy.data.objects.new("glow", d); o.location = (0, 0, .47); sc.collection.objects.link(o)
    bpy.ops.mesh.primitive_plane_add(size=40); m = bpy.data.materials.new("floor")
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = srgb("aea69b"); bpy.context.object.data.materials.append(m)

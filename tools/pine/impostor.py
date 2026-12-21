"""Photographs the pine from eight sides for the far-away version, which is a single flat picture.

  python3 impostor.py out     needs out/pine.blend; writes out/far.png and out/far_n.png

Sheet: 4 x 2 views of 256 x 512 px, one every 45 degrees, starting at the front.
One view covers WIDTH x HEIGHT metres; src/forest.js uses the same numbers.
"""
import math, os, sys
import bpy
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

out = os.path.abspath(sys.argv[1])
WIDTH, HEIGHT, BELOW = 5.6, 9.1, 0.2  # BELOW: metres shown under the ground line
W, HH, SS = 256, 512, 3
bpy.ops.wm.open_mainfile(filepath=f"{out}/pine.blend")
sc = bpy.context.scene
for o in sc.objects:
    o.hide_render = not o.name.startswith("near")
sc.render.engine = "CYCLES"
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 0
sc.cycles.transparent_max_bounces = 32
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = W * SS, HH * SS
sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = 1, 1
img = sc.render.image_settings
img.color_mode, img.color_depth = "RGBA", "16"
sc.world = bpy.data.worlds.new("w")
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type, cam.data.sensor_fit = "ORTHO", "HORIZONTAL"
cam.data.ortho_scale = WIDTH
# pixels are taller than wide on the sheet: squeeze by the pixel aspect
sc.render.pixel_aspect_y = (HEIGHT / HH) / (WIDTH / W) if HEIGHT / HH > WIDTH / W else 1
sc.render.pixel_aspect_x = (WIDTH / W) / (HEIGHT / HH) if WIDTH / W > HEIGHT / HH else 1
sc.collection.objects.link(cam)
sc.camera = cam


def emit(kind):
    """Replaces lighting by plain colour, or by the normal as the camera sees it."""
    for m in bpy.data.materials:
        nt = m.node_tree
        b = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not b:
            continue
        N = nt.nodes.new
        em = N("ShaderNodeEmission")
        if kind == "c":
            src = b.inputs["Base Color"].links[0].from_socket
            ao, k, mul = N("ShaderNodeAmbientOcclusion"), N("ShaderNodeMapRange"), N("ShaderNodeVectorMath")
            ao.inputs["Distance"].default_value, ao.samples = 0.8, 6
            k.inputs["To Min"].default_value = 0.52
            mul.operation = "SCALE"
            nt.links.new(ao.outputs["AO"], k.inputs["Value"])
            nt.links.new(src, mul.inputs[0]); nt.links.new(k.outputs[0], mul.inputs["Scale"])
            nt.links.new(mul.outputs[0], em.inputs[0])
        else:
            tr, h = N("ShaderNodeVectorTransform"), N("ShaderNodeVectorMath")
            tr.vector_type, tr.convert_from, tr.convert_to = "NORMAL", "WORLD", "CAMERA"
            # Blender turns normals round on the back of a face; the game does not, so turn them back.
            geo, sign, turn = N("ShaderNodeNewGeometry"), N("ShaderNodeMapRange"), N("ShaderNodeVectorMath")
            sign.inputs["To Min"].default_value, sign.inputs["To Max"].default_value = 1, -1
            turn.operation = "SCALE"
            nt.links.new(geo.outputs["Backfacing"], sign.inputs["Value"])
            nt.links.new(b.inputs["Normal"].links[0].from_socket, turn.inputs[0])
            nt.links.new(sign.outputs[0], turn.inputs["Scale"])
            nt.links.new(turn.outputs[0], tr.inputs[0])
            h.operation = "MULTIPLY_ADD"
            h.inputs[1].default_value, h.inputs[2].default_value = (0.5, 0.5, -0.5), (0.5, 0.5, 0.5)
            nt.links.new(tr.outputs[0], h.inputs[0]); nt.links.new(h.outputs[0], em.inputs[0])
        shader = em.outputs[0]
        if b.inputs["Alpha"].links:
            mix, clear = N("ShaderNodeMixShader"), N("ShaderNodeBsdfTransparent")
            nt.links.new(b.inputs["Alpha"].links[0].from_socket, mix.inputs[0])
            nt.links.new(clear.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
            shader = mix.outputs[0]
        o = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        nt.links.new(shader, o.inputs[0])


sheets = {}
for kind, view, spp in (("c", "Standard", 12), ("n", "Raw", 8)):
    emit(kind)
    sc.view_settings.view_transform = view
    sc.cycles.samples = spp
    big = np.zeros((HH * 2, W * 4, 4), np.float32)
    for i in range(8):
        a = math.radians(45 * i)
        cam.location = (math.sin(a) * 20, -math.cos(a) * 20, HEIGHT / 2 - BELOW)
        cam.rotation_euler = (math.pi / 2, 0, a)
        sc.render.filepath = f"{out}/_v.png"
        bpy.ops.render.render(write_still=True)
        p = np.asarray(Image.open(f"{out}/_v.png").convert("RGBA")).astype(np.float32) / 255
        rgb = p[..., :3] * p[..., 3:]
        q = np.dstack([rgb, p[..., 3]]).reshape(HH, SS, W, SS, 4).mean((1, 3))
        y, x = i // 4 * HH, i % 4 * W
        big[y:y + HH, x:x + W] = q
    al = big[..., 3]
    col = big[..., :3] / np.maximum(al, 1e-3)[..., None]
    idx = ndi.distance_transform_edt(al < 0.3, return_distances=False, return_indices=True)
    sheets[kind] = (col[idx[0], idx[1]], al)
os.remove(f"{out}/_v.png")
col, al = sheets["c"]
Image.fromarray((np.dstack([col, al]).clip(0, 1) * 255).round().astype(np.uint8)).save(f"{out}/far.png")
n = sheets["n"][0] * 2 - 1
n[..., 2] = np.abs(n[..., 2]) + 0.3  # softer light at the outline
n /= np.linalg.norm(n, axis=-1, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5).clip(0, 1) * 255).round().astype(np.uint8)).save(f"{out}/far_n.png")

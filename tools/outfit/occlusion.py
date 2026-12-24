"""How much soft light reaches each point of a garment while the outfit is worn: occlusion.py coat belt guard
bakes coat_ao.png (white: all of it) with the other pieces, his body and the travel trousers standing in the light's way."""
from fitlib import *
import bpy
from PIL import Image

name, others = sys.argv[1], sys.argv[2:]
REACH = 0.25  # m, what is further away does not darken

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def add(label, P, F, UV=None):
    m = bpy.data.meshes.new(label)
    m.from_pydata(np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).tolist(), [], F.tolist())
    m.shade_smooth()
    if UV is not None:
        m.uv_layers.new(name="uv").data.foreach_set("uv", UV.astype("f4").ravel())
    o = bpy.data.objects.new(label, m)
    scene.collection.objects.link(o)
    return o


z = np.load(name + "_w2.npz")
P, F, UV = z["P"], z["F"], z["UV"]
size = Image.open(f"{name}_color.png").size[0] // 2
if name in ("guard", "boot"):  # a mirrored pair shares its picture: one side is baked, the other stands in the way
    left = P[F][:, :, 0].mean(1) > 0
    add("twin", P, F[~left])
    F, UV = F[left], UV[left]
target = add(name, P, F, UV)
for other in others:
    q = np.load(other + "_w2.npz")
    add(other, q["P"], q["F"])
hidden = np.zeros(len(BT), bool)
for runs in json.load(open(REPO + "/public/wardrobe/ember-man-regions.json"))["regions"].values():
    for a, n in zip(runs[::2], runs[1::2]):
        hidden[a : a + n] = True
add("body", B, BT[~hidden])
if name != "boot":
    t = Glb(REPO + "/public/wardrobe/travel-trousers.glb").skinned()
    add("trousers", t["POSITION"].astype(float), t["triangles"])

image = bpy.data.images.new("ao", size, size)
image.colorspace_settings.name = "Non-Color"
material = bpy.data.materials.new("ao")
material.use_nodes = True
node = material.node_tree.nodes.new("ShaderNodeTexImage")
node.image = image
material.node_tree.nodes.active = node
target.data.materials.append(material)
scene.world = bpy.data.worlds.new("w")
scene.world.light_settings.distance = REACH
scene.render.engine = "CYCLES"
scene.cycles.samples = 48
scene.render.bake.margin = 8
target.select_set(True)
bpy.context.view_layer.objects.active = target
bpy.ops.object.bake(type="AO")
image.filepath_raw = f"{os.getcwd()}/{name}_ao.png"
image.file_format = "PNG"
image.save()
a = np.asarray(Image.open(f"{name}_ao.png").convert("L"))
print(name, "occlusion", np.percentile(a[a > 0], [5, 25, 50, 75]))

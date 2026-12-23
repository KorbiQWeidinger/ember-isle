"""Saves the pictures of kc.glb (Korbi's coat) as kc_color.png, kc_orm.png and kc_normal.png."""
import io, json, struct
from PIL import Image
d = open("kc.glb", "rb").read()
n = struct.unpack_from("<I", d, 12)[0]
j = json.loads(d[20 : 20 + n])
m = j["materials"][0]
pbr = m["pbrMetallicRoughness"]
for name, t in (("color", pbr["baseColorTexture"]), ("orm", pbr["metallicRoughnessTexture"]), ("normal", m["normalTexture"])):
    v = j["bufferViews"][j["images"][j["textures"][t["index"]]["source"]]["bufferView"]]
    s = 28 + n + v.get("byteOffset", 0)
    Image.open(io.BytesIO(d[s : s + v["byteLength"]])).convert("RGB").save(f"kc_{name}.png")

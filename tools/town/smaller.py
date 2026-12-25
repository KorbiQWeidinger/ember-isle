"""Makes pictures inside a finished GLB smaller, so that a phone can hold them; the shape stays as it is.
usage: python3 smaller.py <file.glb> normal=1024 [color=1024] [orm=512] [glow=512]"""
import io, json, struct, sys
from PIL import Image

path, sizes = sys.argv[1], {k: int(v) for k, v in (a.split("=") for a in sys.argv[2:])}
data = open(path, "rb").read()
n = struct.unpack("<I", data[12:16])[0]
doc, body = json.loads(data[20:20 + n]), data[28 + n:]
kinds = {}
for m in doc["materials"]:
    p = m.get("pbrMetallicRoughness", {})
    for kind, at in (("color", p.get("baseColorTexture")), ("orm", p.get("metallicRoughnessTexture")), ("normal", m.get("normalTexture")), ("glow", m.get("emissiveTexture"))):
        if at:
            t = doc["textures"][at["index"]]
            kinds[t.get("extensions", {}).get("EXT_texture_webp", t)["source"]] = kind
new = {}
for i, image in enumerate(doc["images"]):
    view = doc["bufferViews"][image["bufferView"]]
    size = sizes.get(kinds.get(i))
    picture = Image.open(io.BytesIO(body[view.get("byteOffset", 0):][:view["byteLength"]]))
    if size and picture.width > size:
        out = io.BytesIO()
        picture.convert("RGB").resize((size, size), Image.LANCZOS).save(out, "WEBP", quality=88, method=6)
        new[image["bufferView"]] = out.getvalue()
        print(path.split("/")[-1], kinds[i], picture.width, "->", size)
# Only the first buffer is in the file; what meshopt will unpack into another one has no bytes here
parts, at = [], 0
for i, view in enumerate(doc["bufferViews"]):
    packed = view.get("extensions", {}).get("EXT_meshopt_compression")
    place = packed or view
    if place.get("buffer", 0) != 0:
        continue
    chunk = new.get(i) or body[place.get("byteOffset", 0):][:place["byteLength"]]
    place["byteOffset"], place["byteLength"] = at, len(chunk)
    chunk += b"\0" * (-len(chunk) % 4)
    parts.append(chunk)
    at += len(chunk)
doc["buffers"][0]["byteLength"] = at
head = json.dumps(doc, separators=(",", ":")).encode()
head += b" " * (-len(head) % 4)
body = b"".join(parts)
open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(body)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(body), b"BIN\0") + body)

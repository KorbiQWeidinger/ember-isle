"""Moves a garment that was made for an earlier rig of the same body to the rig the character has now.
  python3 tools/wardrobe/rebind.py <earlier base.glb> <base.glb> <item.glb> <item.glb to write>
The body may have grown or shrunk between the two, but has to be the same one. The cloth takes over the joint weights of the
skin next to it. Material, texture coordinates and triangles stay as they are. Run refit.py on the result.
Needs numpy and scipy.
"""
import json
import struct
import sys

import numpy as np
from scipy.spatial import cKDTree

from rig import Glb, Surface, dense_weights

SOFT = 0.008  # metres over which the weights are averaged, so that both sides of the cloth bend alike

earlier, base, item = (Glb(path) for path in sys.argv[1:4])
old, body, cloth = earlier.skinned(), base.skinned(), item.skinned()
grown = np.ptp(body["POSITION"][:, 1]) / np.ptp(old["POSITION"][:, 1])
off = cKDTree(body["POSITION"]).query(old["POSITION"].astype(float) * grown)[0].max()
if off > 1e-4:
    raise SystemExit(f"These are two different bodies: they are up to {off * 1000:.1f} mm apart")

points = cloth["POSITION"].astype(float) * grown
_, first, weld = np.unique(np.round(points, 6), axis=0, return_index=True, return_inverse=True)
weld = weld.ravel()
at = points[first]

# The nearest skin of the lower body; on each side of the middle only that side's leg, as the other one is close at the crotch.
names = body["joints"]
BW = dense_weights(body, names)
B, BT = body["POSITION"].astype(float), body["triangles"]
arms = [i for i, name in enumerate(names) if any(w in name for w in ("Arm", "Hand", "Shoulder"))]
trunk = BW[:, arms].sum(1)[BT].max(1) < 0.3
low = B[BT][:, :, 1].min(1) < 1.25
weights = np.zeros((len(at), len(names)))
for side in (1, -1):
    mine = np.sign(at[:, 0] + 1e-9) == side
    skin = Surface(B, BT[trunk & low & (side * B[BT][:, :, 0].mean(1) > -0.01)]).place(B)
    weights[mine] = skin.at(BW)[skin.distance(at[mine])[1]]
tree = cKDTree(at)
smooth = np.zeros_like(weights)
for i, near in enumerate(tree.query_ball_point(at, SOFT * 2.5)):
    share = np.exp(-((at[near] - at[i]) ** 2).sum(1) / (2 * SOFT**2))
    smooth[i] = share @ weights[near] / share.sum()

top = np.argsort(-smooth, axis=1)[:, :4]
kept = np.take_along_axis(smooth, top, 1)
kept[kept < 0.002] = 0
kept /= kept.sum(1, keepdims=True)
top[kept == 0] = 0

# ---- Write it: the same file, with the new numbers at its end and the new joints as its nodes.
out = item.json
data = bytearray(item.data[item.start :])


def add(values, kind, component, target=None):
    data.extend(b"\0" * (-len(data) % 4))
    raw = values.tobytes()
    out["bufferViews"].append({"buffer": 0, "byteOffset": len(data), "byteLength": len(raw), **({"target": target} if target else {})})
    data.extend(raw)
    out["accessors"].append({"bufferView": len(out["bufferViews"]) - 1, "componentType": component, "count": len(values), "type": kind})
    return len(out["accessors"]) - 1


node = next(n for n in out["nodes"] if "skin" in n)
primitive = out["meshes"][node["mesh"]]["primitives"][0]
position = add(points.astype("<f4"), "VEC3", 5126, 34962)
box = out["accessors"][position]
box["min"], box["max"] = points.astype("<f4").min(0).tolist(), points.astype("<f4").max(0).tolist()
primitive["attributes"].update(
    POSITION=position, JOINTS_0=add(top[weld].astype("u1"), "VEC4", 5121, 34962), WEIGHTS_0=add(kept[weld].astype("<f4"), "VEC4", 5126, 34962)
)
skin = next(s for s in base.json["skins"])
index = {joint: i for i, joint in enumerate(skin["joints"])}
nodes = []
for joint in skin["joints"]:
    copy = {k: v for k, v in base.json["nodes"][joint].items() if k != "children"}
    children = [index[c] for c in base.json["nodes"][joint].get("children", []) if c in index]
    nodes.append({**copy, **({"children": children} if children else {})})
held = {c for n in nodes for c in n.get("children", [])}
nodes.append({"name": node["name"], "mesh": 0, "skin": 0})
nodes.append({"name": "Import joints", "children": [len(index), *(i for i in range(len(index)) if i not in held)]})
inverse = add(body["inverse"].transpose(0, 2, 1).reshape(-1, 16).astype("<f4"), "MAT4", 5126)
out.update(
    nodes=nodes, scene=0, scenes=[{"name": node["name"], "nodes": [len(nodes) - 1]}],
    skins=[{"joints": list(range(len(index))), "inverseBindMatrices": inverse}],
)

# Leave out what nothing uses any more.
used = sorted({*primitive["attributes"].values(), primitive["indices"], inverse})
out["accessors"] = [out["accessors"][i] for i in used]
primitive["attributes"] = {k: used.index(v) for k, v in primitive["attributes"].items()}
primitive["indices"], out["skins"][0]["inverseBindMatrices"] = used.index(primitive["indices"]), used.index(inverse)
holders = [*out["accessors"], *out["images"]]
packed, views = bytearray(), []
for i in sorted({h["bufferView"] for h in holders}):
    view = out["bufferViews"][i]
    start = view.get("byteOffset", 0)
    packed.extend(b"\0" * (-len(packed) % 4))
    views.append((i, {**view, "byteOffset": len(packed)}))
    packed.extend(data[start : start + view["byteLength"]])
new = {i: k for k, (i, _) in enumerate(views)}
for h in holders:
    h["bufferView"] = new[h["bufferView"]]
packed.extend(b"\0" * (-len(packed) % 4))
out["bufferViews"], out["buffers"] = [v for _, v in views], [{"byteLength": len(packed)}]
text = json.dumps(out, separators=(",", ":"), ensure_ascii=False).encode()
text += b" " * (-len(text) % 4)
with open(sys.argv[4], "wb") as f:
    f.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(packed), len(text), 0x4E4F534A) + text)
    f.write(struct.pack("<I4s", len(packed), b"BIN\0") + packed)
print(f"{sys.argv[4]}: grown by {grown:.4f}, {len(at)} points on {len({names[j] for j in np.unique(top)})} of {len(names)} joints")

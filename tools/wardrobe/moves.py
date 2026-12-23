"""Adds moves of an earlier rig of the same body to the character's file.
  python3 tools/wardrobe/moves.py <earlier base.glb> <base.glb> <base.glb to write> <clip>[=<new name>] [...]
Both rigs were bound to the same body in the same A pose, so a move is carried over by turning every part of the body as it
was turned before. The legs then bend a little more or less, so that the feet land where they did although the joints sit
elsewhere. Fingers that the earlier rig did not have are held as in the first moment of the base's own first clip.
Mesh, skeleton, weights, pictures and the clips of the base stay exactly as they are.
"""
import json
import struct
import sys

import numpy as np

from rig import Clips, Glb, bend, dense_weights

RATE = 30  # moments a second
SPINE = {"Spine": "Spine02", "Spine1": "Spine01", "Spine2": "Spine", "Neck": "neck"}  # other names in rigs of 24 joints
# The collarbones of the earlier rigs lie more level at rest than the ones of the base, which slope down. Turned alike, the shoulders would hang;
# so much of the difference is taken out.
LEVEL = 0.75
FINGERS = ("Thumb", "Index", "Middle", "Ring", "Pinky")

earlier, base = Glb(sys.argv[1]), Glb(sys.argv[2])
old, new = earlier.skinned(), base.skinned()
grown = np.ptp(new["POSITION"][:, 1]) / np.ptp(old["POSITION"][:, 1])
names = [n.split(":")[-1] for n in new["joints"]]
nodes = [next(i for i, n in enumerate(base.json["nodes"]) if n.get("name") == j) for j in new["joints"]]
above = {c: i for i, n in enumerate(base.json["nodes"]) for c in n.get("children", [])}
parent = [nodes.index(above[n]) if above.get(n) in nodes else -1 for n in nodes]
rest, old_rest = np.linalg.inv(new["inverse"]), np.linalg.inv(old["inverse"])


def depth(i):
    return 0 if parent[i] < 0 else 1 + depth(parent[i])


order = sorted(range(len(names)), key=depth)
old_names = [n.split(":")[-1] for n in old["joints"]]
called = {n: SPINE.get(n, n) if "Spine01" in old_names else n for n in names}
source = {i: old_names.index(called[n]) for i, n in enumerate(names) if called[n] in old_names}
clips_old, clips_new = Clips(earlier), Clips(base)
first = clips_new.pose(clips_new.names[0], 0, new) @ rest  # joints in the world


def unit(v):
    return v / np.linalg.norm(v)


def between(a, b):
    """The smallest turn from direction a to b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def quaternion(m):
    t = np.array([1 + m[0, 0] - m[1, 1] - m[2, 2], 1 - m[0, 0] + m[1, 1] - m[2, 2], 1 - m[0, 0] - m[1, 1] + m[2, 2], 1 + np.trace(m)])
    i = t.argmax()
    q = {
        0: [t[0], m[1, 0] + m[0, 1], m[0, 2] + m[2, 0], m[2, 1] - m[1, 2]],
        1: [m[1, 0] + m[0, 1], t[1], m[2, 1] + m[1, 2], m[0, 2] - m[2, 0]],
        2: [m[0, 2] + m[2, 0], m[2, 1] + m[1, 2], t[2], m[1, 0] - m[0, 1]],
        3: [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], t[3]],
    }[i]
    return unit(np.array(q))


def lifted(i):
    """Turns a collarbone of the base at rest towards where the earlier rig has it."""
    arm = names.index(names[i].replace("Shoulder", "Arm"))
    now = rest[arm][:3, 3] - rest[i][:3, 3]
    then = old_rest[source[arm]][:3, 3] - old_rest[source[i]][:3, 3]
    return between(now, unit(now) * (1 - LEVEL) + unit(then) * LEVEL)


lift_of = {}


def moment(clip, part):
    """Every joint in the world: the base's joints, posed like the earlier rig at this moment."""
    moved = clips_old.pose(clip, part, old).copy()
    moved[:, :3, 3] *= grown
    world = np.zeros((len(names), 4, 4))
    local = [rest[i] if parent[i] < 0 else np.linalg.inv(rest[parent[i]]) @ rest[i] for i in range(len(names))]

    def place(i, turn=None):
        world[i] = local[i] if parent[i] < 0 else world[parent[i]] @ local[i]
        if turn is not None:
            world[i][:3, :3] = turn @ rest[i][:3, :3]

    for i in order:
        if parent[i] < 0:
            world[i] = moved[source[i]] @ rest[i]
        elif i not in source and any(f in names[i] for f in FINGERS):
            world[i] = world[parent[i]] @ np.linalg.inv(first[parent[i]]) @ first[i]
        else:
            turn = moved[source[i]][:3, :3] if i in source else None
            if names[i].endswith("Shoulder"):
                turn = turn @ lift_of.setdefault(i, lifted(i))
            place(i, turn)

    for side in ("Left", "Right"):
        hip, knee, ankle, toe, end = (names.index(side + n) for n in ("UpLeg", "Leg", "Foot", "ToeBase", "Toe_End"))
        goal = (moved[source[ankle]] @ rest[ankle])[:3, 3]
        a, b = (np.linalg.norm(rest[q][:3, 3] - rest[p][:3, 3]) for p, q in ((hip, knee), (knee, ankle)))
        start = world[hip][:3, 3]
        way = goal - start
        far = np.clip(np.linalg.norm(way), abs(a - b) + 1e-3, a + b - 1e-4)
        way = unit(way)
        bend = world[knee][:3, 3] - start
        bend = unit(bend - (bend @ way) * way)
        along = (a * a - b * b + far * far) / (2 * far)
        bent = start + along * way + np.sqrt(max(a * a - along * along, 0)) * bend
        world[hip][:3, :3] = between(world[knee][:3, 3] - start, bent - start) @ world[hip][:3, :3]
        shin = world[ankle][:3, 3] - world[knee][:3, 3]
        world[knee][:3, :3] = between(shin, start + far * way - bent) @ world[knee][:3, :3]
        world[knee][:3, 3] = bent
        for i in (ankle, toe, end):
            place(i, moved[source[i]][:3, :3] if i in source else None)
    return world


out = base.json
data = bytearray(base.data[base.start :])
data = data[: out["buffers"][0]["byteLength"]]


def add(values, kind, limits=False):
    data.extend(b"\0" * (-len(data) % 4))
    values = np.asarray(values, "<f4")
    out["bufferViews"].append({"buffer": 0, "byteOffset": len(data), "byteLength": values.nbytes})
    data.extend(values.tobytes())
    box = {"min": [float(values.min())], "max": [float(values.max())]} if limits else {}
    out["accessors"].append({"bufferView": len(out["bufferViews"]) - 1, "componentType": 5126, "count": len(values), "type": kind, **box})
    return len(out["accessors"]) - 1


def lowest(poses):
    """The lowest point of the skin."""
    low = new["POSITION"][:, 1] < 0.15
    return min(bend(new["POSITION"][low].astype(float), weights[low], pose)[:, 1].min() for pose in poses)


weights = dense_weights(new, new["joints"])
floor = lowest(clips_new.pose(clips_new.names[-1], k / 20, new) for k in range(20))  # where the base's own feet stand
top = parent.index(-1)
for wish in sys.argv[4:]:
    clip, _, name = wish.partition("=")
    a = earlier.json["animations"][clips_old.names.index(clip)]
    length = max(earlier.json["accessors"][s["input"]]["max"][0] for s in a["samplers"])
    count = round(length * RATE) + 1
    worlds = np.array([moment(clip, k / (count - 1)) for k in range(count)])
    lift = floor - lowest(worlds @ new["inverse"])
    worlds[:, :, 1, 3] += lift
    time = add(np.linspace(0, length, count), "SCALAR", True)
    samplers, channels = [], []

    def track(i, path, values, kind):
        samplers.append({"input": time, "output": add(values, kind), "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": nodes[i], "path": path}})

    track(top, "translation", worlds[:, top, :3, 3], "VEC3")
    for i in range(len(names)):
        local = worlds[:, i] if parent[i] < 0 else np.linalg.inv(worlds[:, parent[i]]) @ worlds[:, i]
        turns = np.array([quaternion(m[:3, :3]) for m in local])
        for k in range(1, count):
            if turns[k] @ turns[k - 1] < 0:
                turns[k] *= -1
        track(i, "rotation", turns, "VEC4")
    out["animations"].append({"name": name or clip, "samplers": samplers, "channels": channels})
    print(f"{clip}: {length:.2f} s, {count} moments, lifted by {lift * 1000:.0f} mm so that the soles are at {floor * 1000:.0f} mm")

data.extend(b"\0" * (-len(data) % 4))
out["buffers"][0]["byteLength"] = len(data)
text = json.dumps(out, separators=(",", ":"), ensure_ascii=False).encode()
text += b" " * (-len(text) % 4)
with open(sys.argv[3], "wb") as f:
    f.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(data), len(text), 0x4E4F534A) + text)
    f.write(struct.pack("<I4s", len(data), b"BIN\0") + data)

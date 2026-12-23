"""Refits the edges of a leg garment to the body, so that waistband and cuffs sit close and stay so in every animation.
  python3 tools/wardrobe/refit.py <base.glb> <item.glb from extract.mjs> <item.glb to write> <regions.json> <region name>
The regions file may exist already: a region then keeps only what every garment covers. Delete the file to start over.
Needs numpy and scipy. Only positions, normals and joint weights near the edges change; the rest of the file stays as it is.
"""
import copy
import json
import os
import struct
import sys
import zlib

import numpy as np

from rig import Clips, Glb, Surface, bend, dense_weights

GAP = 0.003  # metres between the body and the inside of the cloth
MOVING = 0.002  # and at least this far in every move, for which it may move out by
ROOM = 0.004
COVER = 0.005  # the outside of the cloth is at least this far from the body
OVERLAP = 0.022  # so much of the body stays visible behind an edge
MOMENTS = 10  # of each clip, to measure

base, item = Glb(sys.argv[1]), Glb(sys.argv[2])
body, cloth = base.skinned(), item.skinned()
names = body["joints"]
B = body["POSITION"].astype(float)
BT = body["triangles"]
BW = dense_weights(body, names)
smooth = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))

# Corners that share a place are one point: they differ only in texture coordinates and must stay together.
_, first, weld = np.unique(np.round(cloth["POSITION"], 6), axis=0, return_index=True, return_inverse=True)
weld = weld.ravel()
before = cloth["POSITION"][first].astype(float)
CT = weld[cloth["triangles"]]
CT = CT[(CT[:, 0] != CT[:, 1]) & (CT[:, 1] != CT[:, 2]) & (CT[:, 2] != CT[:, 0])]
CW = dense_weights(cloth, names)[first]
n = len(before)

def normals(points):
    a, b, c = (points[CT[:, k]] for k in range(3))
    f = np.cross(b - a, c - a)
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, CT[:, k], f)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


# ---- The three edges: the waistband and two cuffs. "inside" counts metres from the rim into the garment.
arms = [i for i, name in enumerate(names) if any(w in name for w in ("Arm", "Hand", "Shoulder"))]
trunk = BW[:, arms].sum(1) < 0.3
start_normals = normals(before)


class Edge:
    def __init__(self, name, side, top):
        self.name, self.side, self.sign = name, side, 1 if top else -1
        height = before[:, 1]
        mine = np.full(n, True) if side == 0 else np.sign(before[:, 0]) == side
        zone = mine & (height > 0.9 if top else height < 0.2)
        self.centre = before[zone].mean(0)
        self.angles = np.linspace(-np.pi, np.pi, 72, endpoint=False)
        a = self.angle(before[zone])
        close = lambda x: np.abs((a - x + np.pi) % (2 * np.pi) - np.pi) < np.radians(9)
        self.rim = np.array([(self.sign * height[zone][close(x)]).max() for x in self.angles])
        self.zone = mine & (self.inside(before) < 0.14)
        r = before - self.centre
        r[:, 1] = 0
        r /= np.linalg.norm(r, axis=1, keepdims=True)
        facing = np.einsum("vd,vd->v", start_normals, r)
        self.inner = np.flatnonzero(self.zone & (facing < -0.5) & (self.inside(before) < 0.035))
        # Scraps of cloth deep inside the leg, which nobody sees, take no part in the fitting.
        c = B[BT].mean(1)
        part = trunk[BT].all(1) & (np.abs(self.inside(c)) < 0.16) & ((c[:, 1] > 0.8) if top else (c[:, 1] < 0.35))
        if side:
            part &= np.sign(c[:, 0]) == side
        self.body = Surface(B, BT[part])
        seen = self.body.place(B).distance(before)[0] > -0.02
        self.inner = self.inner[seen[self.inner]]
        # The outside is looked at between the corners too: a flat piece of cloth can cut into round skin.
        faces = (facing[CT] > 0.3).all(1) & self.zone[CT].all(1) & (self.inside(before)[CT].min(1) < 0.05) & seen[CT].all(1)
        self.outer = Surface(before, CT[faces], 0.006)

    def angle(self, p):
        return np.arctan2(p[..., 0] - self.centre[0], p[..., 2] - self.centre[2])

    def inside(self, p):
        return np.interp(self.angle(p), self.angles, self.rim, period=2 * np.pi) - self.sign * p[..., 1]


edges = [Edge("waistband", 0, True), Edge("left cuff", 1, False), Edge("right cuff", -1, False)]


clips = Clips(base)


def in_motion(moments):
    """For every clip: the pose at some moments, and the skin around each edge in that pose."""
    out = {}
    for clip in clips.names:
        poses = [clips.pose(clip, m, body) for m in moments]
        skins = [bend(B, BW, pose) for pose in poses]
        out[clip] = [(pose, [copy.copy(e.body).place(skin) for e in edges]) for pose, skin in zip(poses, skins)]
    return out


def measure(points, weights, moving):
    for k, e in enumerate(edges):
        rim = e.inner[e.inside(before)[e.inner] < 0.012]
        for clip, moments in moving.items():
            out = np.array([skins[k].distance(bend(e.outer.at(points), e.outer.at(weights), pose))[0] for pose, skins in moments])
            gap = [np.percentile(skins[k].distance(bend(points[rim], weights[rim], pose))[0], 95) for pose, skins in moments]
            print(f"  {e.name:10} {clip:37} outside of the cloth {out.min() * 1000:5.1f} mm or more from the body, "
                  f"at most {(out < 0).mean(1).max() * 100:2.0f}% of it under the skin, gap at the rim up to {max(gap) * 1000:4.1f} mm")


def spread(e, amounts, at):
    """Moves the cloth out from the skin by these amounts at the samples of its outside, and what is around them along."""
    move = np.zeros((n, 3))
    most = np.flatnonzero(amounts > 1e-5)
    if len(most):
        out = e.body.normals[at[most]] * [1, 0, 1]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        zone = np.flatnonzero(e.zone)
        fade = 1 - smooth((e.inside(before)[zone] - 0.03) / 0.08)
        far = ((before[zone][:, None] - e.outer.at(before)[most][None]) ** 2).sum(-1)
        share = np.exp(-np.maximum(np.sqrt(far) - 0.008, 0) ** 2 / (2 * 0.01**2)) * amounts[most]
        move[zone] = (fade * share.max(1))[:, None] * out[share.argmax(1)]
    return move


print("Before")
check = in_motion((np.arange(MOMENTS) + 0.5) / MOMENTS)  # other moments than the ones it is fitted to
measure(before, CW, check)

points, weights = before.copy(), CW.copy()
for e in edges:
    skin = e.body.place(B)
    inside = e.inside(before)
    zone = np.flatnonzero(e.zone)
    fade = 1 - smooth((inside[zone] - 0.03) / 0.08)  # all of it 3 cm into the garment, nothing from 11 cm on

    # Shape: the inside of the cloth goes to GAP from the skin, everything around it moves along, so the cloth keeps its thickness.
    for _ in range(12):
        d, at = skin.distance(points[e.inner])
        out = skin.normals[at] * [1, 0, 1]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        move = (GAP - d)[:, None] * out
        far = ((before[zone][:, None] - before[e.inner][None]) ** 2).sum(-1)
        pull = np.exp(-far / (2 * 0.012**2)) + 1e-9
        points[zone] += 0.7 * fade[:, None] * (pull @ move) / pull.sum(1, keepdims=True)
    for _ in range(6):
        d, at = skin.distance(e.outer.at(points))
        points += spread(e, np.maximum(COVER - d, 0), at)

    # Weights: the edge follows exactly the same bones as the skin under it.
    # Averaged over about a centimetre, so that both sides of the cloth bend alike.
    _, at = skin.distance(points[zone])
    share = np.exp(-((before[zone][:, None] - before[zone][None]) ** 2).sum(-1) / (2 * 0.008**2))
    skin_weights = share @ skin.at(BW)[at] / share.sum(1, keepdims=True)
    weights[zone] = weights[zone] * (1 - fade[:, None]) + skin_weights * fade[:, None]

# Four joints a point, as in the file.
top4 = np.argsort(-weights, axis=1)[:, :4]
w4 = np.take_along_axis(weights, top4, 1)
w4 /= w4.sum(1, keepdims=True)
changed = np.zeros(n, bool)
for e in edges:
    changed |= e.zone & (e.inside(before) < 0.11)
final = CW.copy()
final[changed] = 0
np.put_along_axis(final, top4, np.where(changed[:, None], w4, np.take_along_axis(final, top4, 1)), 1)

# Shape again, now in motion: where bending brings skin through the cloth, the cloth gets a little more room there.
fitting = [moment for moments in in_motion(np.arange(MOMENTS) / MOMENTS).values() for moment in moments]
for k, e in enumerate(edges):
    start, room = points, np.zeros(len(e.outer.bary))
    _, at = e.body.place(B).distance(e.outer.at(points))
    for _ in range(6):
        for pose, skins in fitting:
            d = skins[k].distance(bend(e.outer.at(points), e.outer.at(final), pose))[0]
            room = np.maximum(room, np.where(d < MOVING, np.minimum(room + (MOVING - d) / 2, ROOM), 0))
        points = start + spread(e, room, at)
points = points.astype(np.float32).astype(float)

print("After")
measure(points, final, check)
shift = np.linalg.norm(points - before, axis=1)
print(f"{changed.sum()} of {n} points refitted, moved by {shift[changed].mean() * 1000:.1f} mm on average, at most {shift.max() * 1000:.1f} mm")

# ---- Write the item: same file, other numbers in place.
own = [cloth["joints"].index(x) for x in names]
turn = normals(points) - normals(before)
for v in np.flatnonzero(changed[weld]):
    p = weld[v]
    cloth["POSITION"][v] = points[p]
    normal = cloth["NORMAL"][v] + turn[p]
    cloth["NORMAL"][v] = normal / np.linalg.norm(normal)
    cloth["JOINTS_0"][v] = [own[j] for j in top4[p]]
    cloth["WEIGHTS_0"][v] = w4[p]
box = item.json["accessors"][cloth["accessors"]["POSITION"]]
box["min"], box["max"] = cloth["POSITION"].min(0).tolist(), cloth["POSITION"].max(0).tolist()
text = json.dumps(item.json, separators=(",", ":"), ensure_ascii=False).encode()
text += b" " * (-len(text) % 4)
rest = bytes(item.data[item.start - 8 :])
with open(sys.argv[3], "wb") as f:
    f.write(struct.pack("<4sIIII", b"glTF", 2, 20 + len(text) + len(rest), len(text), 0x4E4F534A) + text + rest)

# ---- The part of the body to hide: everything deeper inside the trousers than OVERLAP, measured from the slanted rims.
corners = B[BT]
hidden = trunk[BT].all(1)
for e in edges:
    mine = (e.side == 0) | (np.sign(corners[:, :, 0].mean(1)) == e.side)
    hidden &= ~mine | (e.inside(corners).min(1) > OVERLAP)
index_crc = zlib.crc32(BT.astype("<u4").tobytes())
if os.path.exists(sys.argv[4]):  # garments that share a region only hide what all of them cover
    with open(sys.argv[4]) as f:
        known = json.load(f)
    runs = known["regions"].get(sys.argv[5], []) if known["indexCrc32"] == index_crc else []
    if runs:
        too = np.zeros(len(BT), bool)
        for start, count in zip(runs[::2], runs[1::2]):
            too[start : start + count] = True
        hidden &= too
covered = np.flatnonzero(hidden)
starts = covered[np.r_[True, np.diff(covered) > 1]]
ends = covered[np.r_[np.diff(covered) > 1, True]] + 1
regions = {
    "vertices": len(B),
    "triangles": len(BT),
    "indexCrc32": index_crc,
    "regions": {sys.argv[5]: [int(x) for pair in zip(starts, ends - starts) for x in pair]},
}
with open(sys.argv[4], "w") as f:
    f.write(json.dumps(regions, separators=(",", ":")) + "\n")
print(f"{len(covered)} of {len(BT)} triangles of the body are hidden")

"""Cleans up flaws of the Ember man that come with Meshy's model: skin and cloth that run into each other at the neckline,
the sleeves and the shorts, pale skin on the edge of the beard, a square on the hem of the shirt that is lit differently, and
four small toes that are one lump with brown patches. The eyes get a little greener. The skin at the edge of the clothes also moves with the cloth above it,
so that it does not come through at the armpits, the neck and the knees.
  python3 tools/wardrobe/retouch.py <base.glb> <retouched base.glb>
Skeleton, clips and everything else stay as they are. Needs numpy, scipy and Pillow; takes about 20 seconds.
"""
import io
import json
import struct
import sys
from collections import defaultdict, deque

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from rig import Glb, Surface

rng = np.random.default_rng(1)
base = Glb(sys.argv[1])
mesh = base.skinned()
KEYS = ("POSITION", "NORMAL", "TEXCOORD_0", "TANGENT", "JOINTS_0", "WEIGHTS_0")
V = {k: np.array(mesh[k]) for k in KEYS}
T = np.array(mesh["triangles"]).astype(np.int64)
material = base.json["materials"][0]
SLOTS = {
    "colour": material["pbrMetallicRoughness"]["baseColorTexture"]["index"],
    "rough": material["pbrMetallicRoughness"]["metallicRoughnessTexture"]["index"],
    "normal": material["normalTexture"]["index"],
}


def image_view(index):
    return base.json["images"][base.json["textures"][index]["source"]]["bufferView"]


def view_bytes(i):
    view = base.json["bufferViews"][i]
    at = base.start + view.get("byteOffset", 0)
    return bytes(base.data[at : at + view["byteLength"]])


pictures = {k: np.asarray(Image.open(io.BytesIO(view_bytes(image_view(i)))).convert("RGB")).astype(np.float32) for k, i in SLOTS.items()}
SIZE = len(pictures["colour"])


# ---- Where things are
def weld(points):
    _, first, back = np.unique(points.round(5), axis=0, return_index=True, return_inverse=True)
    return first, back.ravel()


def face_normals(points, triangles):
    n = np.cross(points[triangles[:, 1]] - points[triangles[:, 0]], points[triangles[:, 2]] - points[triangles[:, 0]])
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def parts():
    """The number of the loose part every triangle belongs to."""
    first, back = weld(V["POSITION"])
    w = back[T]
    n = len(first)
    graph = coo_matrix((np.ones(2 * len(w)), (np.r_[w[:, 0], w[:, 1]], np.r_[w[:, 1], w[:, 2]])), (n, n))
    return connected_components(graph, directed=False)[1][w[:, 0]]


def bake():
    """The triangle, place and normal under every pixel of the pictures."""
    face = np.full((SIZE, SIZE), -1, np.int32)
    place = np.zeros((SIZE, SIZE, 3), np.float32)
    normal = np.zeros((SIZE, SIZE, 3), np.float32)
    for f, t in enumerate(T):
        a = V["TEXCOORD_0"][t].astype(float) * SIZE - 0.5
        low, high = np.floor(a.min(0)).astype(int).clip(0), np.ceil(a.max(0)).astype(int).clip(None, SIZE - 1)
        x, y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
        if abs(d) < 1e-9:
            continue
        u = ((a[1, 1] - a[2, 1]) * (x - a[2, 0]) + (a[2, 0] - a[1, 0]) * (y - a[2, 1])) / d
        v = ((a[2, 1] - a[0, 1]) * (x - a[2, 0]) + (a[0, 0] - a[2, 0]) * (y - a[2, 1])) / d
        share = np.stack([u, v, 1 - u - v], -1)
        m = (share >= -1e-6).all(-1)
        face[y[m], x[m]] = f
        place[y[m], x[m]] = share[m] @ V["POSITION"][t]
        normal[y[m], x[m]] = share[m] @ V["NORMAL"][t]
    return face, place, normal


# ---- The hem of the shirt: its underside darkens the normals of the front everywhere but in one square. Front and underside
# get their own normals all the way round.
part = parts()
centre = V["POSITION"][T].mean(1)
flat = face_normals(V["POSITION"].astype(float), T)
sizes = np.bincount(part)
cloth = next(p for p in np.argsort(-sizes) if (part == p).any() and np.ptp(centre[part == p][:, 1]) > 0.7 and np.abs(centre[part == p][:, 0]).max() > 0.25 and centre[part == p][:, 1].min() > 0.3)
head = next(p for p in np.argsort(-sizes) if centre[part == p][:, 1].min() > 1.3)
feet = [p for p in range(len(sizes)) if centre[part == p][:, 1].min() < 0.03]


def split_hem():
    global T
    band = np.flatnonzero((part == cloth) & (centre[:, 1] > 0.82) & (centre[:, 1] < 0.99))
    first, back = weld(V["POSITION"])
    around = defaultdict(list)
    for f in np.flatnonzero(part == cloth):
        for v in T[f]:
            around[back[v]].append(f)
    area = np.linalg.norm(np.cross(V["POSITION"][T[:, 1]] - V["POSITION"][T[:, 0]], V["POSITION"][T[:, 2]] - V["POSITION"][T[:, 0]]), axis=1)
    fresh = {}
    extra = defaultdict(list)
    n = len(V["POSITION"])
    for f in band:
        for k, v in enumerate(T[f]):
            same = [g for g in around[back[v]] if flat[g] @ flat[f] > 0.75]
            if len(same) == len(around[back[v]]):
                continue
            want = (flat[same] * area[same, None]).sum(0)
            want /= np.linalg.norm(want)
            key = (v, *want.round(1))
            if key not in fresh:
                fresh[key] = n + len(extra["POSITION"])
                for name in KEYS:
                    extra[name].append(want if name == "NORMAL" else V[name][v])
            T[f, k] = fresh[key]
    for name in KEYS:
        V[name] = np.concatenate([V[name], np.array(extra[name], V[name].dtype)])
    print(f"hem of the shirt: {len(fresh)} corners with their own normal")


split_hem()


# ---- The toes
TOES = {"start": np.array([0.2585, 0.212]), "end": np.array([0.3435, 0.118]), "way": np.array([0.10, 0.995]), "cuts": [0, 0.35, 0.59, 0.80, 1.0]}
LONG, DEEP = 0.040, 0.0085  # metres: how far back the gaps between the toes reach, and how deep they are


def toe_place(points):
    """Across the small toes from 0 to 1, and how far in front of the line of their tips; both feet as if the left one."""
    p = np.stack([np.abs(points[:, 0]), points[:, 2]], 1)
    m = np.stack([TOES["end"] - TOES["start"], TOES["way"]], 1)
    return np.linalg.solve(m, (p - TOES["start"]).T)


def toe_round(points):
    """-1 to 1 across its own toe, the toe's number and how far the surface has to sink there, from 0 to 1."""
    s, t = toe_place(points)
    cuts = np.array(TOES["cuts"])
    i = np.clip(np.searchsorted(cuts, s) - 1, 0, 3)
    u = (s - cuts[i]) / (cuts[i + 1] - cuts[i]) * 2 - 1
    u = np.where(((i == 0) & (u < 0)) | ((i == 3) & (u > 0)), 0, u)  # the outer sides are round already
    sink = 1 - np.sqrt(1 - np.clip(np.abs(u), 0, 0.96) ** 2)
    back = np.clip((t + LONG) / (LONG * 0.75), 0, 1)
    return u, i, sink * back * back * (3 - 2 * back), t


def split(chosen_edge):
    """Halves the edges for which chosen_edge(a, b) says so, and cuts the triangles beside them."""
    global T, part
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1)
    edges, back = np.unique(e, axis=0, return_inverse=True)
    back = back.ravel().reshape(3, -1).T
    chosen = chosen_edge(V["POSITION"][edges[:, 0]], V["POSITION"][edges[:, 1]]) & np.isin(edges[:, 0], T[np.isin(part, feet)])
    a, b = edges[chosen].T
    number = np.full(len(edges), -1)
    number[chosen] = len(V["POSITION"]) + np.arange(len(a))
    joints, weights = [], []
    for i, j in zip(a, b):
        w = defaultdict(float)
        for v in (i, j):
            for q, x in zip(V["JOINTS_0"][v], V["WEIGHTS_0"][v]):
                w[int(q)] += float(x) / 2
        best = sorted(w.items(), key=lambda x: -x[1])[:4]
        best += [(0, 0.0)] * (4 - len(best))
        total = sum(x for _, x in best)
        joints.append([q for q, _ in best])
        weights.append([x / total for _, x in best])
    for name in KEYS:
        if name == "JOINTS_0":
            new = np.array(joints)
        elif name == "WEIGHTS_0":
            new = np.array(weights)
        else:
            new = (V[name][a].astype(float) + V[name][b]) / 2
            if name in ("NORMAL", "TANGENT"):
                new[:, :3] /= np.maximum(np.linalg.norm(new[:, :3], axis=1, keepdims=True), 1e-9)
            if name == "TANGENT":
                new[:, 3] = V[name][a][:, 3]
        V[name] = np.concatenate([V[name], new.reshape(-1, V[name].shape[1]).astype(V[name].dtype)])
    out, owner = [], []
    for f, t in enumerate(T):
        m = number[back[f]]
        cut = m >= 0
        if not cut.any():
            out.append(t)
            owner.append(part[f])
            continue
        k = {1: int(cut.argmax()), 2: int((~cut).argmax()), 3: 0}[int(cut.sum())]
        (p, q, r), (x, y, z) = np.roll(t, -k), np.roll(m, -k)  # x halves p-q, y halves q-r, z halves r-p
        if cut.sum() == 1:
            new = [(p, x, r), (x, q, r)]
        elif cut.sum() == 2:  # p-q stays whole
            new = [(z, y, r), (p, q, y), (p, y, z)]
        else:
            new = [(p, x, z), (x, q, y), (z, y, r), (x, y, z)]
        out += new
        owner += [part[f]] * len(new)
    T, part = np.array(out, np.int64), np.array(owner)


def near_toes(a, b):
    s, t = toe_place((a + b) / 2)
    return (s > -0.12) & (s < 1.12) & (t > -LONG * 1.15) & (np.linalg.norm(a - b, axis=1) > 0.0055)


def near_gaps(a, b):
    s, t = toe_place((a + b) / 2)
    off = np.abs(s[:, None] - np.array(TOES["cuts"])[None, 1:4]).min(1)
    return (off < 0.07) & (t > -LONG) & (np.linalg.norm(a - b, axis=1) > 0.003)


def shape_toes():
    old = len(V["POSITION"])
    before = len(T)
    for _ in range(3):
        split(near_toes)
    split(near_gaps)
    first, back = weld(V["POSITION"])
    w = back[T[np.isin(part, feet)]]
    P = V["POSITION"][first].astype(float)
    ends = np.unique(np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]]), axis=0)
    links = coo_matrix((np.ones(2 * len(ends)), (np.r_[ends[:, 0], ends[:, 1]], np.r_[ends[:, 1], ends[:, 0]])), (len(P), len(P))).tocsr()
    links.data[:] = 1
    count = np.maximum(np.asarray(links.sum(1)).ravel(), 1)
    s, t = toe_place(P)
    free = np.clip(np.minimum((s + 0.02) / 0.06, (t + LONG) / 0.012), 0, 1) * np.isin(np.arange(len(P)), w)

    def relax(times, amount):
        # A little in and a little back out, so that corners get round and nothing shrinks
        for _ in range(times):
            for step in (amount, -amount * 0.96):
                P[:] += (links @ P / count[:, None] - P) * (free * step)[:, None]

    def normals():
        n = np.zeros_like(P)
        f = np.cross(P[w[:, 1]] - P[w[:, 0]], P[w[:, 2]] - P[w[:, 0]])
        for k in range(3):
            np.add.at(n, w[:, k], f)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    relax(36, 0.6)
    _, _, sink, _ = toe_round(P)
    inside = (s > 0) & (s < 1)
    P -= normals() * (sink * inside * free * DEEP)[:, None]
    relax(4, 0.4)
    moved = np.linalg.norm(P - V["POSITION"][first], axis=1) > 1e-6
    n = normals()
    V["POSITION"][:] = np.where(moved[back, None], P[back], V["POSITION"])
    touched = np.zeros(len(P), bool)
    touched[w[moved[w].any(1)]] = True
    V["NORMAL"][:] = np.where(touched[back, None], n[back], V["NORMAL"])
    side = V["TANGENT"][:, :3] - (V["TANGENT"][:, :3] * V["NORMAL"]).sum(1, keepdims=True) * V["NORMAL"]
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    V["TANGENT"][:, :3] = np.where(touched[back, None], side, V["TANGENT"][:, :3])
    print(f"toes: {len(T) - before} more triangles, {len(V['POSITION']) - old} more points")


shape_toes()


# ---- The skin under the edges of the shirt and the shorts
UNDER, FADE = 0.0045, (0.012, 0.075)  # metres: how deep below the cloth; up to where the skin moves like it, and from where on its own
SKIN = [p for p in range(len(sizes)) if p != cloth and sizes[p] > 900]


def tuck_skin():
    skin = np.unique(T[np.isin(part, SKIN)])
    points = V["POSITION"][skin].astype(float)
    surface = Surface(V["POSITION"].astype(float), T[part == cloth]).place(V["POSITION"].astype(float))
    d, near = surface.tree.query(points, 60)
    # Only cloth that faces the same way: the inside of the arm lies close to the shirt's side, too
    same = np.einsum("pkd,pd->pk", surface.normals[near], V["NORMAL"][skin].astype(float)) > 0.35
    found = same.any(1)
    pick = same.argmax(1)
    d, near = d[np.arange(len(d)), pick], near[np.arange(len(near)), pick]
    found &= d < FADE[1]
    skin, points, d, near = skin[found], points[found], d[found], near[found]
    joints = len(mesh["joints"])
    every = np.zeros((len(V["POSITION"]), joints))
    np.add.at(every, (np.arange(len(every))[:, None], V["JOINTS_0"].astype(int)), V["WEIGHTS_0"])
    share = np.clip((FADE[1] - d) / (FADE[1] - FADE[0]), 0, 1)
    share = share * share * (3 - 2 * share)
    mixed = every[skin] * (1 - share[:, None]) + surface.at(every)[near] * share[:, None]
    best = np.argsort(-mixed, axis=1)[:, :4]
    weight = np.take_along_axis(mixed, best, 1)
    V["JOINTS_0"][skin] = best
    V["WEIGHTS_0"][skin] = weight / weight.sum(1, keepdims=True)
    # In a little, where it is covered or just beside the edge
    offset = points - surface.points[near]
    height = np.einsum("pd,pd->p", offset, surface.normals[near])
    beside = np.linalg.norm(offset - height[:, None] * surface.normals[near], axis=1)
    push = np.clip(height + UNDER, 0, 0.009) * np.clip(1 - (beside - 0.004) / 0.03, 0, 1)
    first, back = weld(V["POSITION"])
    way = np.zeros((len(first), 3))
    np.add.at(way, back[skin], V["NORMAL"][skin])
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    amount = np.zeros(len(first))
    np.maximum.at(amount, back[skin], push)
    V["POSITION"][:] -= (way * amount[:, None])[back].astype(V["POSITION"].dtype)
    print(f"skin at the edges: {len(skin)} points move with the cloth, {(push > 0.0005).sum()} pushed in by at most {push.max() * 1000:.1f} mm")


tuck_skin()


# ---- The pictures
face, place, normal = bake()
used = face >= 0
owner = np.where(used, part[np.maximum(face, 0)], -1)
colour = pictures["colour"]
red, blue, light = colour[..., 0], colour[..., 2], colour.mean(-1)
changed = np.zeros_like(used)


def fill(bad, good, reach=0.02, count=48, grain=2.5, flatten=True):
    """Paints bad pixels like the good ones nearest to them on the body, with a little grain."""
    ys, xs = np.nonzero(good)
    pick = rng.choice(len(ys), min(len(ys), 200000), replace=False)
    ys, xs = ys[pick], xs[pick]
    d, i = cKDTree(place[ys, xs]).query(place[bad], count)
    w = np.exp(-(((d - d[:, :1]) / reach) ** 2)) + 1e-9
    w /= w.sum(1, keepdims=True)
    for name in ("colour", "rough"):
        pictures[name][bad] = np.einsum("nk,nkc->nc", w, pictures[name][ys, xs][i])
    noise = gaussian_filter(rng.normal(size=bad.shape), 0.8)
    colour[bad] += (noise / noise.std() * grain)[bad][:, None]
    if flatten:
        pictures["normal"][bad] = (127.5, 127.5, 255)
    changed[bad] = True


def on(p):
    return np.isin(owner, p)


def grow(m, by, within):
    return binary_dilation(m, iterations=by) & within


near_cloth = np.zeros_like(used)
sk = on(SKIN)
near_cloth[sk] = cKDTree(V["POSITION"][np.unique(T[part == cloth])]).query(place[sk])[0] < 0.045

# Skin on the cloth
shirt = on([cloth])
bad = grow(shirt & ((red - blue > 14) | (light > 78)), 4, shirt)
fill(bad, shirt & ~bad, flatten=False)
print("cloth painted over skin:", bad.sum(), "pixels")
# Cloth on the skin
dark = sk & near_cloth & (red < 185) & (blue < 125) & ~((red - blue > 95) & (red < 185))
bad = grow(dark, 5, sk & near_cloth)
skin_like = sk & (red > 170) & (blue > 70)
fill(bad, skin_like & ~grow(bad, 3, sk), flatten=True)
print("skin painted over cloth:", bad.sum(), "pixels")


# The beard: what is not reached from the cheeks and the chin over gently bent edges
def beard_faces():
    first, back = weld(V["POSITION"])
    w = back[T]
    P = V["POSITION"][first].astype(float)
    n = face_normals(P, w)
    c = P[w].mean(1)
    zone = (part == head) & (c[:, 2] > -0.02) & (c[:, 1] > 1.46) & (c[:, 1] < 1.72)
    beside = defaultdict(list)
    for f in np.flatnonzero(zone):
        for k in range(3):
            beside[tuple(sorted((w[f, k], w[f, (k + 1) % 3])))].append(f)
    links = defaultdict(list)
    for fs in beside.values():
        if len(fs) == 2 and np.degrees(np.arccos(np.clip(n[fs[0]] @ n[fs[1]], -1, 1))) < 24:
            links[fs[0]].append(fs[1])
            links[fs[1]].append(fs[0])
    skin = np.zeros(len(T), bool)
    for seed in ((0.03, 1.55, 0.15), (-0.03, 1.55, 0.15), (0.09, 1.62, 0.1), (-0.09, 1.62, 0.1)):
        far = ((c - seed) ** 2).sum(1)
        far[~zone] = 9
        todo = deque([far.argmin()])
        while todo:
            f = todo.popleft()
            if not skin[f]:
                skin[f] = True
                todo.extend(links[f])
    return zone & ~skin & (c[:, 1] < 1.66), c, n


beard, c, n = beard_faces()
across, high, deep = np.abs(c[:, 0]), c[:, 1], c[:, 2]
under = (high < 1.565) & (n[:, 2] > 0.2) & (deep > 0.125)  # below the mouth
over = (high > 1.588) & (high < 1.6025) & (n[:, 1] > 0.3) & (deep > 0.12)  # above the moustache, not the nose
corner = (across < 0.064) & (high > 1.57) & (high < 1.59)
beard &= under | over | ((across > 0.052) & (across < 0.112) & (deep > 0.02) & ~corner & (high < 1.625))
hairy = used & beard[np.maximum(face, 0)]
pale = grow(hairy & (blue > 42), 3, hairy)
hair = on([head]) & (red > 90) & (red < 180) & (blue < 40) & (place[..., 1] < 1.66) & (place[..., 2] > 0)
fill(pale, hair & ~grow(pale, 5, used), count=2, grain=7, flatten=False)
print("beard painted over skin:", pale.sum(), "pixels")

# The eyes: from olive to a brownish green
eye = used & (np.abs(np.abs(place[..., 0]) - 0.045) < 0.03) & (np.abs(place[..., 1] - 1.665) < 0.028) & (place[..., 2] > 0.09)
iris = eye & (colour[..., 1] > 0.74 * red) & (blue < 0.8 * red) & (red > 28) & (light < 190)
for side in (1, -1):
    one = iris & (place[..., 0] * side > 0)
    iris[one] = np.linalg.norm(place[one] - np.median(place[one], 0), axis=1) < 0.014
soft = np.clip(gaussian_filter(iris.astype(np.float32), 0.8) * 1.6, 0, 1)[..., None] * eye[..., None]
colour[...] = colour * (1 - soft) + colour * [0.875, 0.99, 0.82] * soft
changed |= iris
print("eyes:", iris.sum(), "pixels")

# The toes: plain skin, darker between them, and nails
foot = on(feet)
across, front = np.zeros(used.shape), np.full(used.shape, -9.0)
across[foot], front[foot] = toe_place(place[foot])
warm = blue / np.maximum(red, 1)
usual = np.median(warm[foot & (front > -0.12)])
lump = foot & (across > -0.03) & (across < 1.2) & (front > -0.062)
brown = foot & (front > -0.075) & (warm < usual - 0.055) & (place[..., 1] > 0.012)
bad = grow(lump | grow(brown, 5, foot), 1, foot)
fill(bad, foot & ~bad & (front > -0.11) & (np.abs(warm - usual) < 0.04) & (red > 200), reach=0.03, count=200, grain=2)
u, toe, sink, front = toe_round(place[bad])
inside = (toe_place(place[bad])[0] > 0) & (toe_place(place[bad])[0] < 1)
top = np.clip((normal[bad][:, 1] - 0.25) / 0.3, 0, 1)
gap = np.clip(sink, 0, 1) ** 1.5 * inside
rosy = np.clip((front + 0.03) / 0.03, 0, 1) * inside
paint = colour[bad] * (1 - gap[:, None] * [0.22, 0.38, 0.45]) * (1 - rosy[:, None] * [0.0, 0.025, 0.02])
tips = np.array([np.percentile(front[(toe == i) & (np.abs(u) < 0.4) & (top > 0.3) & inside], 98) for i in range(4)])
nail = np.hypot(u / 0.52, (front - tips[toe] + 0.0085) / 0.0068)
plate = np.clip((1 - nail) / 0.15, 0, 1) * top * inside
rim = np.exp(-(((nail - 1.02) / 0.13) ** 2)) * top * inside
paint = paint * (1 - 0.13 * rim[:, None] * [0.7, 1.1, 1.2])
paint = paint + (paint * [1.01, 1.06, 1.09] + [3, 5, 5] - paint) * plate[:, None]
colour[bad] = paint
print("toes painted:", bad.sum(), "pixels")

# The pixels just outside of every painted piece take the colour of its edge
near, at = distance_transform_edt(~used, return_indices=True)
rim = ~used & (near < 9) & changed[at[0], at[1]]
for name in pictures:
    pictures[name][rim] = pictures[name][at[0][rim], at[1][rim]]


# ---- Writing
def png(picture):
    out = io.BytesIO()
    Image.fromarray(picture.round().clip(0, 255).astype(np.uint8)).save(out, "PNG", compress_level=9)
    return out.getvalue()


keep = np.unique(T)
number = np.full(len(V["POSITION"]), -1)
number[keep] = np.arange(len(keep))
fresh = {}
for name in KEYS:
    a = base.json["accessors"][mesh["accessors"][name]]
    values = V[name][keep].astype(mesh[name].dtype)
    a["count"] = len(values)
    a.pop("byteOffset", None)
    if "min" in a:
        a["min"], a["max"] = values.min(0).tolist(), values.max(0).tolist()
    fresh[a["bufferView"]] = values.tobytes()
a = base.json["accessors"][base.json["meshes"][0]["primitives"][0]["indices"]]
a["count"] = T.size
a.pop("min", None), a.pop("max", None)
fresh[a["bufferView"]] = number[T].astype("<u2").tobytes()
for name, i in SLOTS.items():
    fresh[image_view(i)] = png(pictures[name])
data = bytearray()
for i, view in enumerate(base.json["bufferViews"]):
    piece = fresh[i] if i in fresh else view_bytes(i)
    data.extend(b"\0" * (-len(data) % 4))
    view["byteOffset"], view["byteLength"] = len(data), len(piece)
    data.extend(piece)
data.extend(b"\0" * (-len(data) % 4))
base.json["buffers"][0]["byteLength"] = len(data)
text = json.dumps(base.json, separators=(",", ":"), ensure_ascii=False).encode()
text += b" " * (-len(text) % 4)
with open(sys.argv[2], "wb") as f:
    f.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(data), len(text), 0x4E4F534A) + text)
    f.write(struct.pack("<I4s", len(data), b"BIN\0") + data)
print(f"{len(keep)} points, {len(T)} triangles, {28 + len(text) + len(data)} bytes")

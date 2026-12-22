"""Which parts of Korbi's Meshy downloads are used in the world, how big they are, and how detailed.

levels: (triangles, texture size, with relief), from close to far.
"""
import numpy as np

LEAF = [(7000, 1024, True), (2000, 512, True), (450, 256, False)]
PINE = [(6500, 1024, True), (1800, 512, True), (450, 256, False)]
STONE = [(1800, 512, True), (400, 256, False)]

# part: number of the piece in the collection, see unpack.py. height in metres.
PIECES = {
    "pine_dense": dict(file="conifer", part=4, height=9.5, levels=PINE),
    "pine_wide": dict(file="conifer", part=22, height=11.5, levels=PINE),
    "pine_old": dict(file="conifer", part=12, height=10.0, levels=PINE),
    "pine_crooked": dict(file="conifer", part=20, height=5.6, levels=PINE),
    "pine_blue": dict(file="conifer", part=13, height=7.5, levels=PINE),
    "pine_open": dict(file="conifer", part=7, height=10.5, levels=PINE),
    "oak_great": dict(file="tree", part=1, height=9.0, levels=LEAF),
    "oak_split": dict(file="tree", part=17, height=8.2, levels=LEAF),
    "oak_twisted": dict(file="tree", part=21, height=7.6, levels=LEAF),
    "oak_round": dict(file="tree", part=22, height=6.4, levels=LEAF),
    "rock_slabs": dict(file="tree", part=3, height=1.1, levels=STONE),
    "rock_heap": dict(file="tree", part=18, height=1.0, levels=STONE),
    "rock_standing": dict(file="tree", part=15, height=1.7, levels=STONE),
    "stump": dict(file="tree", part=20, height=1.5, levels=STONE),
    "gate": dict(file="gate", height=5.6, levels=[(6500, 2048, True), (1300, 512, False)]),
    "stone_wall": dict(file="wall", height=0.95, levels=[(900, 1024, True), (160, 256, False)]),
    "ice_wall": dict(file="ice", height=13.0, levels=[(5000, 1024, True), (700, 512, False)]),
    "ice_block": dict(file="azure", height=4.0, levels=[(2500, 1024, True), (500, 256, False)]),
    "ice_crown": dict(file="crown", height=4.4, levels=[(9000, 2048, True)]),
    "ice_letters": dict(file="letters", height=1.5, levels=[(3000, 1024, True)]),
    "ice_spike": dict(file="spire", height=1.6, levels=[(1200, 512, True)]),
}


def load_piece(folder, name):
    """Standing on the origin at its size in the game: points and triangles, and a dense cloud of points with normals and colours."""
    spec = PIECES[name]
    d = np.load(f"{folder}/{spec['file']}.npz")
    P, F, keep = d["P"], d["F"].astype(np.int64), d["G"] == spec.get("part", 0)
    number = np.cumsum(keep) - 1
    F = number[F[keep[F[:, 0]]]]
    extra = d["SG"] == spec.get("part", 0)
    cloud, normals, colors = (np.concatenate([d[k][keep], d["S" + k][extra]]) for k in "PNC")
    P = P[keep]
    size = np.ptp(P[:, 1])
    foot = P[P[:, 1] < P[:, 1].min() + 0.04 * size]
    middle = (foot.min(0) + foot.max(0)) / 2
    origin = np.array([middle[0], P[:, 1].min(), middle[2]])
    scale = spec["height"] / size
    return ((P - origin) * scale).astype(np.float32), F, ((cloud - origin) * scale).astype(np.float32), normals, colors

"""Which Meshy download becomes which piece of the world, how big it is, and how detailed.

levels: (triangles, texture size, with relief), from close to far.
"""
import numpy as np

STONE = [(2400, 1024, True), (700, 512, True), (160, 256, False)]
GREY = np.array([0.3, 0.6, 0.1], np.float32)


def late_moss(c, strength=1.0):
    """Moss as it looks in late autumn: olive and a little darker instead of fresh green."""
    green = np.clip((c[:, 1:2] - np.maximum(c[:, 0:1], c[:, 2:3])) / 40, 0, 1) * strength
    light = c @ GREY
    olive = light[:, None] * np.array([1.02, 0.96, 0.42], np.float32)
    return c * (1 - 0.8 * green) + olive * 0.8 * green


def dark_moss(c):
    return late_moss(c) * np.array([1.12, 1.08, 1.06], np.float32)


def grey_stone(c):
    """The pale rocks a little darker, so that they belong to the others."""
    c = late_moss(c)
    light = c @ GREY / 255
    return c * (0.92 - 0.25 * np.clip(light - 0.35, 0, 1))[:, None]


def crown_blue(c):
    """Teal ice in the blue of the ice crown."""
    m = c.max(1, keepdims=True)
    vivid = (m - c.min(1, keepdims=True)) / np.maximum(m, 1)
    blue = np.stack([c[:, 0] * 1.05, c[:, 1] * 0.94, np.maximum(c[:, 2], c[:, 1]) * 1.17], -1)
    return c * (1 - np.clip(vivid * 2, 0, 1)) + blue * np.clip(vivid * 2, 0, 1)


# height in metres. up: the axis of the download that points up in the game (the default is y). slim: how wide it stays.
# foot: share of the height that is cut off below (a base of snow or earth). grade: changes to the colours.
PIECES = {
    "stump": dict(file="stump", height=0.95, levels=STONE, grade=late_moss),
    "log": dict(file="log", height=1.0, levels=STONE, grade=late_moss),
    "rock_heap": dict(file="heap", height=1.0, levels=STONE, grade=grey_stone),
    "rock_mossy": dict(file="monolith", height=1.35, levels=STONE, grade=dark_moss),
    "rock_standing": dict(file="monolith", height=2.5, up="-z", slim=0.55, levels=STONE, grade=dark_moss),
    "gate": dict(file="gate", height=5.6, levels=[(6500, 2048, True), (1300, 512, False)]),
    "stone_wall": dict(file="wall", height=0.9, levels=[(2000, 1024, True), (450, 512, True), (120, 256, False)], grade=dark_moss),
    "ice_wall": dict(file="ice", height=13.0, levels=[(5000, 1024, True), (700, 512, False)]),
    "ice_block": dict(file="citadel", height=4.0, levels=[(3000, 1024, True), (600, 512, False)], grade=crown_blue),
    "ice_crown": dict(file="crown", height=4.4, levels=[(9000, 2048, True)]),
    "ice_fall": dict(file="waterfall", height=11.0, levels=[(7000, 1024, True), (1400, 512, True)], grade=crown_blue),
    "ice_spike": dict(file="frostspire", height=1.6, levels=[(3000, 1024, True), (700, 512, False)]),
    # In files of their own: the shards of the golem's slam and the ember blade.
    "slam_spike": dict(file="spike", height=1.0, foot=0.16, levels=[(520, 512, True)], grade=crown_blue),
    "slam_needles": dict(file="needles", height=1.0, foot=0.10, levels=[(520, 512, True)], grade=crown_blue),
    "blade": dict(file="sword", height=1.0, levels=[(3200, 1024, True)]),
}


def load_piece(folder, name):
    """Standing on the origin at its size in the game: points and triangles, and a dense cloud of points with normals and colours."""
    spec = PIECES[name]
    d = np.load(f"{folder}/{spec['file']}.npz")
    P, F = d["P"], d["F"].astype(np.int64)
    cloud, normals, colors = (np.concatenate([d[k], d["S" + k]]) for k in "PNC")
    if "up" in spec:
        side = -1 if spec["up"] == "-z" else 1
        turn = lambda v: np.stack([v[:, 0], side * v[:, 2], -side * v[:, 1]], -1)
        P, cloud, normals = turn(P), turn(cloud), turn(normals)
    if "slim" in spec:
        s = np.array([spec["slim"], 1, spec["slim"]], np.float32)
        P, cloud, normals = P * s, cloud * s, normals / s
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    low = P[:, 1].min() + spec.get("foot", 0) * np.ptp(P[:, 1])
    if "foot" in spec:
        F = F[(P[F][:, :, 1] > low).any(1)]
        used, F = np.unique(F, return_inverse=True)
        P, F = P[used], F.reshape(-1, 3)
        # The blunt lower edge ends in the ground.
        P[:, 1] = np.maximum(P[:, 1], low - 0.03)
    if "grade" in spec:
        colors = np.clip(spec["grade"](colors.astype(np.float32)), 0, 255).astype(np.uint8)
    size = P[:, 1].max() - low
    foot = P[P[:, 1] < low + 0.04 * size]
    middle = (foot.min(0) + foot.max(0)) / 2
    origin = np.array([middle[0], low, middle[2]])
    scale = spec["height"] / size
    return ((P - origin) * scale).astype(np.float32), F, ((cloud - origin) * scale).astype(np.float32), normals.astype(np.float32), colors

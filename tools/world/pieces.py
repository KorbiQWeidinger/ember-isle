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


def altar_ice(c):
    """The dark teal altar in the paler blue of the ice around it."""
    c = 255 * (np.clip(c, 0, 255) / 255) ** 0.66
    light = c.mean(1, keepdims=True)
    return light + (crown_blue(c) - light) * 0.62


def altar_shape(p):
    """The round altar becomes a lectern: a slimmer foot, and a top that leans towards the reader (z) for the book."""
    # The rim is nearly level with the middle, so that the open book lies flat. The crystals on it stay as they are.
    above = p[:, 1] - 1
    y = np.where(above < 0, p[:, 1], 1 + np.where(above < 0.08, above * 0.15, above - 0.068))
    step = lambda a, b: np.clip((y - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((y - a) / (b - a), 0, 1))
    slim = 1 - 0.30 * step(0.12, 0.34) * (1 - step(0.50, 0.64))
    lean = step(0.42, 0.68) * np.tan(0.42)
    return np.stack([p[:, 0] * slim, y - p[:, 2] * lean, p[:, 2] * slim], -1)


BOOK = 0.584 / 1.9035  # from the tome's units to metres: its boards are 58.4 cm high
JOINT = -0.585  # where the boards end and the spine begins


def tome_cover(p):
    """The front board as src/story/book.js needs it: x from the hinge, y out of the book, z to the lower edge."""
    x, y, z = p.T
    emblem = np.hypot(x - 0.015, y - 0.01) < 0.335  # room for the emblem of the game
    z = np.where(emblem, np.minimum(z, 0.246), z)
    return np.stack([(x - JOINT) * 0.432 / (0.706 - JOINT), (z - 0.17) * 0.16 - 0.0035, -y * BOOK], -1)


def tome_spine(p):
    """The spine: x from the back board to the front one, y out of the book, z to the lower edge."""
    x, y, z = p.T
    return np.stack([(z + 0.2774) / 0.5545 * 0.102 - 0.0115, (JOINT - x) * 0.13 - 0.0035, -y * BOOK], -1)


def blank_emblem(P, N, C):
    """Plain leather where the lily was."""
    x, y = P[:, 0], P[:, 1]
    at = (np.hypot(x - 0.015, y - 0.01) < 0.335) & (P[:, 2] > 0.17)
    dark = np.flatnonzero(at & (C.max(1) < 75))
    C, N = C.copy(), N.copy()
    C[at] = C[np.random.default_rng(3).choice(dark, at.sum())]
    N[at] = (0, 0, 1)
    return N, C


def wall_blue(c):
    """The teal ice blocks halfway to crown_blue, in the clearer blue of the wall they stand at."""
    return 0.62 * crown_blue(c) + 0.38 * c * np.array([0.90, 1.04, 1.06], np.float32)


# height in metres. up: the axis of the download that points up in the game (the default is y). slim: how wide it stays.
# shape: bends the finished piece. cut: which part of the download is used, shaped by its own function to its final size.
# foot: share of the height that is cut off below (a base of snow or earth). grade: changes to the colours.
PIECES = {
    "stump": dict(file="stump", height=0.95, levels=STONE, grade=late_moss),
    "log": dict(file="log", height=1.0, levels=STONE, grade=late_moss),
    "rock_heap": dict(file="heap", height=1.0, levels=STONE, grade=grey_stone),
    "rock_mossy": dict(file="monolith", height=1.35, levels=[(5200, 1024, True), *STONE[1:]], grade=dark_moss),
    "rock_standing": dict(file="monolith", height=2.5, up="-z", slim=0.55, carve=True, levels=STONE, grade=dark_moss),
    "gate": dict(file="gate", height=5.6, levels=[(6500, 2048, True), (1300, 512, False)]),
    "stone_wall": dict(file="wall", height=0.9, levels=[(2000, 1024, True), (450, 512, True), (120, 256, False)], grade=dark_moss),
    "ice_wall": dict(file="ice", height=13.0, levels=[(5000, 1024, True), (700, 512, False)]),
    "ice_block": dict(file="citadel", height=4.0, levels=[(3000, 1024, True), (600, 512, False)], grade=wall_blue),
    "ice_crown": dict(file="crown", height=4.4, levels=[(9000, 2048, True)]),
    "ice_fall": dict(file="waterfall", height=11.0, levels=[(7000, 1024, True), (1400, 512, True)], grade=crown_blue),
    "ice_spike": dict(file="frostspire", height=1.6, levels=[(3000, 1024, True), (700, 512, False)]),
    # For the story guide: the altar that carries the book, and the binding of the book.
    "altar": dict(file="altar", height=1.0, wide=0.76, top=0.388, turn=np.pi, shape=altar_shape, levels=[(6000, 1024, True)], grade=altar_ice),
    "tome_cover": dict(file="tome", cut=lambda p: (p[:, 2] > 0.17) & (p[:, 0] > JOINT), prepare=blank_emblem, shape=tome_cover, levels=[(4500, 1024, True)]),
    "tome_spine": dict(file="tome", cut=lambda p: p[:, 0] < JOINT, shape=tome_spine, levels=[(2000, 1024, True)]),
    # In files of their own: the shards of the golem's slam and the ember blade.
    "slam_spike": dict(file="spike", height=1.0, foot=0.16, levels=[(520, 512, True)], grade=crown_blue),
    "slam_needles": dict(file="needles", height=1.0, foot=0.10, levels=[(520, 512, True)], grade=crown_blue),
    "blade": dict(file="sword", height=1.0, levels=[(3200, 1024, True)]),
}


def carve(P, N, C):
    """A spiral like the ones on the golem and over the cottage door, cut into both faces of the stone by its makers."""
    x, y = P[:, 0], P[:, 1] - 1.55
    r, a = np.hypot(x, y), np.arctan2(y, x)
    turn = 0.115  # m from one turn of the spiral to the next
    off = np.abs((r - a / (2 * np.pi) * turn + turn / 2) % turn - turn / 2)
    off = np.where(r < 0.30, off, 9.0)
    for up in (-0.42, -0.50):  # two lines below it
        off = np.minimum(off, np.where(np.abs(x) < 0.26, np.abs(y - up), 9.0))
    wear = 0.75 + 0.25 * np.sin(x * 23 + y * 31)
    deep = np.clip(1 - off / 0.019, 0, 1) * (np.abs(N[:, 2]) > 0.45) * wear
    C = C * (1 - 0.62 * np.sqrt(deep))[:, None]
    # The upper edge of each groove is dark, the lower one catches the light.
    N = N + np.array([0, 0.9, 0], np.float32) * (np.sin(deep * np.pi) * np.sign(y))[:, None]
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9), C


def bend(shape, P, N):
    """Moves points with shape() and turns their normals along."""
    P = P.astype(np.float64)
    step = 1e-4
    x, y, z = ((shape(P + d) - shape(P - d)) / (2 * step) for d in np.eye(3) * step)
    n = np.cross(y, z) * N[:, :1] + np.cross(z, x) * N[:, 1:2] + np.cross(x, y) * N[:, 2:]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def load_piece(folder, name):
    """Standing on the origin at its size in the game: points and triangles, and a dense cloud of points with normals and colours."""
    spec = PIECES[name]
    d = np.load(f"{folder}/{spec['file']}.npz")
    P, F = d["P"], d["F"].astype(np.int64)
    cloud, normals, colors = (np.concatenate([d[k], d["S" + k]]) for k in "PNC")
    if "cut" in spec:
        F = F[spec["cut"](P)[F].all(1)]
        used, F = np.unique(F, return_inverse=True)
        P, F = P[used], F.reshape(-1, 3)
        keep = spec["cut"](cloud)
        cloud, normals, colors = cloud[keep], normals[keep], colors[keep]
        if "prepare" in spec:
            normals, colors = spec["prepare"](cloud, normals, colors)
        shape = spec["shape"]
        return shape(P).astype(np.float32), F, shape(cloud).astype(np.float32), bend(shape, cloud, normals).astype(np.float32), colors
    if "turn" in spec:
        c, s = np.cos(spec["turn"]), np.sin(spec["turn"])
        turn = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], np.float32).T
        P, cloud, normals = P @ turn, cloud @ turn, normals @ turn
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
    size = spec.get("top", P[:, 1].max()) - low  # top: what counts as its height, where something sticks out above
    foot = P[P[:, 1] < low + 0.04 * size]
    middle = (foot.min(0) + foot.max(0)) / 2
    origin = np.array([middle[0], low, middle[2]])
    scale = spec["height"] / size
    if "carve" in spec:
        normals, colors = carve((cloud - origin) * scale, normals, colors.astype(np.float32))
        colors = np.clip(colors, 0, 255).astype(np.uint8)
    if "shape" in spec:
        wide = np.array([spec["wide"] / scale, 1, spec["wide"] / scale])
        place = lambda v: (v - origin) * scale * wide
        flat = normals / wide
        shape = spec["shape"]
        return shape(place(P)).astype(np.float32), F, shape(place(cloud)).astype(np.float32), bend(shape, place(cloud), flat).astype(np.float32), colors
    return ((P - origin) * scale).astype(np.float32), F, ((cloud - origin) * scale).astype(np.float32), normals.astype(np.float32), colors

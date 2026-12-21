"""Model in Three coordinates X left, Y up, Z forward. Dimensions from asset-brief."""

from math import sin, cos, tau
from pathlib import Path
import sys
import bpy
import bmesh
from mathutils import Vector as V

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
parts = {}
coords = {}
# Linear interpolation over these sRGB pigments gives each guard hair a painted tip.
ink = "21151b"
dark = "3b2323"
bark = "63302a"
red = "953923"
rust = "bf5124"
fox = "e57930"
sun = "ffac48"
gold = "ffcd68"
cream = "ffe7b7"
sand = "ce9563"
white = "fff8dd"


def pigment(c):
    return V([(int(c[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)])


def xyz(p):
    return V((p[0], -p[2], p[1]))


def pivot(name, parent, pos):
    coords[name] = []
    parts[name] = (parent, V(pos), [], [], [])
    return name


def sweep(owner, rings, n=10, underside=None):
    """Elliptical sections along a meridian. Ring = x y z halfwidth depth pigment."""
    _, origin, verts, faces, colors = parts[owner]
    start = len(verts)
    centers = [V(r[:3]) for r in rings]
    fur = max(row[3] for row in rings) > 0.025 and len(rings) != 7
    for j, (x, y, z, w, h, c) in enumerate(rings):
        t = (centers[min(j + 1, len(rings) - 1)] - centers[max(j - 1, 0)]).normalized()
        axis = V((0, 0, 1)) if owner == neck and len(rings) > 30 else V((1, 0, 0))
        up = t.cross(axis).normalized()
        right = up.cross(t)
        for i in range(n):
            coords[owner].append((i / n, j / (len(rings) - 1)) if fur else (0.006, 0.006))
            angle = tau * i / n
            p = centers[j] + right * (w * cos(angle)) + up * (h * sin(angle))
            verts.append(xyz(p - origin))
            col = pigment(c)
            if underside:
                col = col.lerp(pigment(underside), max(0, min(1, (-sin(angle) - 0.38) * 2)))
            colors.append((*col * (0.91 + 0.09 * cos(3 * angle + j * 0.7)), 1))
            if j:
                a = start + (j - 1) * n + i
                b = a + 1 if i < n - 1 else a + 1 - n
                faces.append((a, b, b + n, a + n))
    faces.extend([tuple(reversed(range(start, start + n))), tuple(range(len(verts) - n, len(verts)))])


def oval(node, x, y, z, w, h, d, c, n=10):
    sweep(
        node,
        [(x, y, z + d * sin(a), w * cos(a), h * cos(a), c) for a in (-1.46, -1, -0.5, 0, 0.5, 1, 1.46)],
        n,
    )


body = pivot("Body", None, (0, 0.84, 0))
neck = pivot("Neck", body, (0, 0.9, 0.42))
head = pivot("Head", neck, (0, 1.05, 0.72))
sweep(
    body,
    [
        (0, 0.86, -0.676, 0.04, 0.05, bark),
        (0, 0.86, -0.62, 0.16, 0.18, red),
        (0, 0.87, -0.47, 0.22, 0.235, rust),
        (0, 0.89, -0.34, 0.218, 0.242, fox),
        (0, 0.9, -0.15, 0.18, 0.219, rust),
        (0, 0.875, 0.01, 0.208, 0.256, rust),
        (0, 0.872, 0.2, 0.24, 0.306, red),
        (0, 0.88, 0.36, 0.25, 0.292, rust),
        (0, 0.88, 0.49, 0.21, 0.26, fox),
        (0, 0.87, 0.61, 0.143, 0.158, red),
        (0, 0.87, 0.66, 0.054, 0.068, bark),
    ],
    20,
    "8d452f",
)
sweep(
    neck,
    [
        (0, 0.88, 0.33, 0.23, 0.26, bark),
        (0, 0.93, 0.47, 0.262, 0.251, red),
        (0, 0.974, 0.57, 0.228, 0.208, fox),
        (0, 1.04, 0.706, 0.163, 0.135, rust),
    ],
    16,
    cream,
)
sweep(
    head,
    [
        (0, 1.06, 0.608, 0.09, 0.11, bark),
        (0, 1.108, 0.695, 0.19, 0.207, rust),
        (0, 1.101, 0.77, 0.196, 0.205, fox),
        (0, 1.08, 0.845, 0.168, 0.168, fox),
        (0, 1.06, 0.911, 0.111, 0.094, rust),
        (0, 1.042, 0.962, 0.085, 0.066, fox),
        (0, 1.021, 1.044, 0.061, 0.05, sand),
        (0, 1.026, 1.089, 0.041, 0.039, cream),
    ],
    16,
    white,
)
oval(head, 0, 1.033, 1.095, 0.049, 0.036, 0.039, ink)
tail = pivot("Tail", body, (0, 0.9, -0.54))
mid = pivot("TailMid", tail, (0, 0.64, -0.77))
tip = pivot("TailTip", mid, (0, 0.42, -0.9))
sweep(
    tail,
    [
        (0, 0.924, -0.47, 0.104, 0.097, bark),
        (0, 0.888, -0.62, 0.12, 0.109, red),
        (0, 0.795, -0.71, 0.14, 0.12, rust),
        (0, 0.64, -0.77, 0.144, 0.118, red),
        (0, 0.56, -0.8, 0.109, 0.084, bark),
    ],
    14,
)
sweep(
    mid,
    [
        (0, 0.737, -0.74, 0.11, 0.08, bark),
        (0, 0.648, -0.77, 0.145, 0.116, red),
        (0, 0.52, -0.82, 0.15, 0.123, fox),
        (0, 0.42, -0.9, 0.13, 0.109, rust),
        (0, 0.389, -0.97, 0.055, 0.05, sun),
    ],
    14,
)
sweep(
    tip,
    [
        (0, 0.48, -0.85, 0.104, 0.1, red),
        (0, 0.414, -0.9, 0.129, 0.114, fox),
        (0, 0.371, -0.966, 0.091, 0.081, sun),
        (0, 0.329, -1.074, 0.039, 0.037, gold),
        (0, 0.364, -1.196, 0.002, 0.003, white),
    ],
)
sweep(
    neck,
    [
        (0, 1.127, 0.613, 0.167, 0.11, fox),
        (0, 1.126, 0.428, 0.18, 0.112, rust),
        (0, 1.155, 0.246, 0.135, 0.081, red),
        (0, 1.235, 0.089, 0.003, 0.003, fox),
    ],
)
for s, S in [(1, "L"), (-1, "R")]:
    ear = pivot("Ear" + S, head, (s * 0.115, 1.2, 0.72))
    sweep(
        ear,
        [
            (s * 0.108, 1.15, 0.74, 0.1, 0.071, rust),
            (s * 0.14, 1.255, 0.723, 0.083, 0.061, bark),
            (s * 0.175, 1.34, 0.711, 0.05, 0.039, dark),
            (s * 0.205, 1.416, 0.72, 0.004, 0.004, ink),
        ],
    )
    x = 0.2 * s
    fore = pivot("Fore" + S, body, (x, 0.84, 0.465))
    elbow = pivot("Elbow" + S, fore, (x, 0.48, 0.385))
    wrist = pivot("Wrist" + S, elbow, (x, 0.125, 0.455))
    sweep(
        fore,
        [
            (x, 1.09, 0.408, 0.051, 0.07, bark),
            (x, 0.974, 0.445, 0.13, 0.177, rust),
            (x, 0.82, 0.473, 0.134, 0.167, fox),
            (x, 0.69, 0.455, 0.12, 0.136, red),
            (x, 0.505, 0.392, 0.086, 0.093, bark),
            (x, 0.429, 0.355, 0.042, 0.063, dark),
        ],
        14,
    )
    sweep(
        elbow,
        [
            (x, 0.565, 0.374, 0.066, 0.074, bark),
            (x, 0.486, 0.39, 0.09, 0.097, bark),
            (x, 0.36, 0.426, 0.072, 0.077, dark),
            (x, 0.22, 0.449, 0.065, 0.054, ink),
            (x, 0.12, 0.455, 0.062, 0.055, dark),
            (x, 0.09, 0.467, 0.04, 0.041, ink),
        ],
    )
    oval(wrist, x, 0.105, 0.474, 0.063, 0.071, 0.074, dark)
    x = 0.2 * s
    hind = pivot("Hind" + S, body, (x, 0.85, -0.46))
    knee = pivot("Knee" + S, hind, (x, 0.54, -0.305))
    hock = pivot("Hock" + S, knee, (x, 0.27, -0.575))
    sweep(
        hind,
        [
            (x, 1.06, -0.467, 0.061, 0.079, rust),
            (x, 0.956, -0.466, 0.121, 0.155, fox),
            (x, 0.818, -0.465, 0.139, 0.186, rust),
            (x, 0.697, -0.421, 0.133, 0.151, rust),
            (x, 0.55, -0.326, 0.095, 0.112, red),
            (x, 0.468, -0.282, 0.063, 0.061, bark),
        ],
        14,
    )
    sweep(
        knee,
        [
            (x, 0.596, -0.279, 0.074, 0.085, red),
            (x, 0.523, -0.329, 0.097, 0.107, red),
            (x, 0.398, -0.461, 0.083, 0.086, bark),
            (x, 0.276, -0.571, 0.068, 0.065, dark),
            (x, 0.246, -0.613, 0.031, 0.033, ink),
        ],
    )
    sweep(
        hock,
        [
            (x, 0.319, -0.578, 0.05, 0.054, bark),
            (x, 0.258, -0.571, 0.058, 0.066, dark),
            (x, 0.14, -0.538, 0.059, 0.053, ink),
            (x, 0.058, -0.498, 0.061, 0.061, dark),
        ],
    )
    for label, parent, x, z in [("F", wrist, s * 0.2, 0.49), ("H", hock, s * 0.2, -0.49)]:
        paw = pivot("Paw" + label + S, parent, (x, 0.066, z))
        oval(paw, x, 0.063, z, 0.083, 0.062, 0.105, dark)
        for i in (-1, 0, 1):
            end = z + 0.095 - 0.023 * abs(i)
            oval(paw, x + i * 0.058, 0.045, end, 0.035, 0.045, 0.066, "482a24", 8)
            oval(paw, x + i * 0.055, 0.023, end + 0.049, 0.014, 0.017, 0.032, ink, 6)


def lock(owner, a, b, w, h, base, shade, highlight, curve=(0, 0, 0)):
    a, b = V(a), V(b)

    def row(t, k, c):
        return (*(a.lerp(b, t) + V(curve) * (4 * t * (1 - t))), k * w, k * h, c)

    sweep(
        owner, [row(0, 0.35, base), row(0.31, 1, shade), row(0.6, 0.64, shade), row(1, 0.018, highlight)], 7
    )


def line(node, points, r, c, n=6):
    sweep(node, [(*p, r, r, c) for p in points], n)


def mirror(p):
    return (p[0] * s, p[1], p[2])


# Jaw and blaze
oval(head, 0, 0.98, 0.969, 0.071, 0.04, 0.113, cream)
oval(head, 0, 1.049, 1.112, 0.028, 0.009, 0.018, "865b51")
for s, S in [(1, "L"), (-1, "R")]:

    def tuft(owner, a, b, w, h, palette=(bark, rust, fox), curve=(0, 0, 0)):
        lock(owner, mirror(a), mirror(b), w, h, *palette, mirror(curve))

    ear = "Ear" + S
    sweep(
        ear,
        [
            (s * 0.123, 1.192, 0.801, 0.045, 0.009, red),
            (s * 0.14, 1.252, 0.783, 0.064, 0.016, sand),
            (s * 0.173, 1.331, 0.751, 0.036, 0.011, cream),
            (s * 0.199, 1.392, 0.73, 0.003, 0.003, ink),
        ],
    )
    for i in range(3):
        tuft(
            ear,
            (0.116 + i * 0.025, 1.205, 0.794),
            (0.13 + i * 0.027, 1.286 + i * 0.016, 0.784),
            0.017,
            0.012,
            (red, sand, cream),
        )
    # Swept almond socket and brow
    sweep(
        head,
        [
            (s * 0.052, 1.092, 0.945, 0.003, 0.003, bark),
            (s * 0.082, 1.109, 0.929, 0.021, 0.027, dark),
            (s * 0.116, 1.121, 0.901, 0.023, 0.031, ink),
            (s * 0.153, 1.139, 0.865, 0.015, 0.017, dark),
            (s * 0.18, 1.156, 0.823, 0.002, 0.003, bark),
        ],
    )
    oval(head, s * 0.102, 1.119, 0.927, 0.025, 0.02, 0.018, "ffb226")
    oval(head, s * 0.1, 1.118, 0.944, 0.007, 0.016, 0.005, ink)
    oval(head, s * 0.109, 1.128, 0.945, 0.006, 0.005, 0.004, white, 6)
    tuft(
        head, (0.047, 1.126, 0.922), (0.189, 1.19, 0.778), 0.028, 0.023, (red, fox, sun), (0.018, 0.012, 0.02)
    )
    tuft(
        head,
        (0.068, 1.096, 0.915),
        (0.253, 1.057, 0.654),
        0.059,
        0.042,
        (bark, rust, fox),
        (0.032, 0.016, 0.027),
    )
    for j in range(3):
        tuft(
            head,
            (0.061, 1.048 - 0.022 * j, 0.94 - 0.017 * j),
            (0.276 - 0.026 * j, 1.02 - 0.055 * j, 0.699 - 0.022 * j),
            0.056,
            0.042,
            (sand, white, cream),
            (0.03, 0.022, 0.021),
        )
    tuft(
        head,
        (0.037, 1.02, 1.078),
        (0.145, 1.036, 0.861),
        0.034,
        0.029,
        (cream, white, cream),
        (0.011, 0.005, 0.008),
    )
    line(
        head,
        [
            mirror(p)
            for p in [
                (0, 0.997, 1.097),
                (0.043, 0.99, 1.063),
                (0.073, 0.989, 0.998),
                (0.089, 0.994, 0.945),
                (0.124, 1.013, 0.891),
            ]
        ],
        0.006,
        ink,
    )
    # Layered throat, rough mantle, long chest hairs
    for j in range(4):
        x = 0.025 + j * 0.043
        tuft(
            neck,
            (x, 0.987, 0.68 - j * 0.025),
            (x * 1.07, 0.739 + j * 0.04, 0.62 - j * 0.027),
            0.072,
            0.073,
            (bark, cream, white),
            (0.005, 0.012, 0.047),
        )
        tuft(
            neck,
            (x, 0.816, 0.562 - j * 0.021),
            (x * 1.09, 0.615 + j * 0.034, 0.45),
            0.063,
            0.081,
            (dark, sand, cream),
            (0.008, -0.005, 0.044),
        )
    for i in range(4):
        y = 1.245 - i * 0.066
        x = 0.064 + i * 0.05
        tuft(
            neck,
            (x * 0.77, y - 0.079, 0.71 - i * 0.024),
            (x * 1.22, y + 0.069 - i * 0.018, 0.389 - i * 0.032),
            0.077,
            0.042,
            (dark, fox, sun),
            (0.019, 0.024, 0),
        )
        tuft(
            neck,
            (x * 0.9, y - 0.096, 0.509 - i * 0.026),
            (x * 1.16, y + 0.026 - i * 0.013, 0.162 - i * 0.031),
            0.081,
            0.059,
            (dark, rust, fox),
            (0.011, 0.026, 0),
        )
        tuft(
            neck,
            (x * 0.9, y - 0.109, 0.61 - i * 0.032),
            (x * 1.19, y - 0.037, 0.275 - i * 0.051),
            0.045,
            0.04,
            (dark, red, sun),
            (0.035, 0.032, 0),
        )
    for i in range(3):
        tuft(
            neck,
            (0.055 + i * 0.061, 1.18 - i * 0.055, 0.549),
            (0.087 + i * 0.073, 1.311 - i * 0.081, 0.30 - i * 0.057),
            0.033,
            0.025,
            (red, fox, sun),
            (0.021, 0.025, 0),
        )
        tuft(
            neck,
            (0.029 + i * 0.063, 1.13 - i * 0.051, 0.368),
            (0.055 + i * 0.083, 1.218 - i * 0.092, 0.087 - i * 0.046),
            0.039,
            0.023,
            (red, rust, sun),
            (0.019, 0.032, 0),
        )
        tuft(
            "Fore" + S,
            (0.227, 0.725, 0.356 + i * 0.066),
            (0.221, 0.426 - i * 0.019, 0.307 + i * 0.067),
            0.049,
            0.057,
            (bark, bark, red),
            (0.033, 0.013, -0.012),
        )
        tuft(
            "Hind" + S,
            (0.199, 0.825, -0.576 + i * 0.06),
            (0.254, 0.542, -0.487 + i * 0.068),
            0.042,
            0.047,
            (red, rust, sun),
            (0.057, 0, -0.018),
        )
        tuft(
            body,
            (0.076, 0.77, 0.3 - i * 0.132),
            (0.091, 0.581 + i * 0.061, 0.138 - i * 0.162),
            0.068,
            0.068,
            (dark, sand, cream),
            (0.008, -0.03, 0),
        )
    # Brush: broad center chevrons, uneven guard hairs and a wisp.
    for j, (owner, y, z, d, tone) in enumerate(
        [
            (tail, 0.987, -0.551, 0.296, (dark, red, rust)),
            (tail, 0.879, -0.638, 0.294, (bark, rust, fox)),
            (mid, 0.721, -0.756, 0.258, (red, fox, sun)),
            (mid, 0.592, -0.814, 0.228, (rust, sun, gold)),
            (tip, 0.461, -0.913, 0.164, (fox, gold, white)),
        ]
    ):
        for i in range(3):
            x = 0.033 + i * 0.06
            length = d - 0.027 * i + 0.042 * sin(j * 4 + i * 8 + s * 0.64)
            tuft(
                owner,
                (x * 0.61, y, z - 0.033 + i * 0.017),
                (x * (1.11 - 0.111 * j), y - length, z - 0.168 - 0.017 * j + 0.035 * i),
                0.065,
                0.043,
                tone,
                (0.024 + 0.012 * j, -0.01, -0.078 + 0.011 * j),
            )
        tuft(
            owner,
            (0.022, y + 0.025, z - 0.04),
            (0.002, y - d * 1.04, z - 0.182 - 0.016 * j),
            0.063,
            0.043,
            (tone[0], tone[1], tone[2]),
            (0.002, 0.003, -0.079 + 0.008 * j),
        )
        for i in range(3):
            x = 0.052 + i * 0.044
            tuft(
                owner,
                (x * 0.58, y - 0.014, z - 0.049 + i * 0.016),
                (
                    x * (1.26 - 0.133 * j),
                    y - d * 0.81 + 0.02 * i + 0.022 * cos(11 * j + s + i),
                    z - 0.177 - 0.017 * j + 0.035 * i,
                ),
                0.024,
                0.027,
                (tone[0], tone[1], tone[2]),
                (0.032, -0.01, -0.083 + 0.012 * j),
            )
    for owner, y, z, h, c in [
        (tail, 0.944, -0.617, 0.235, red),
        (tail, 0.834, -0.719, 0.21, rust),
        (mid, 0.692, -0.81, 0.202, fox),
        (mid, 0.56, -0.88, 0.18, sun),
        (tip, 0.453, -0.963, 0.128, gold),
    ]:
        tuft(
            owner,
            (0.027, y, z),
            (0.004, y - h - 0.054, z - 0.177),
            0.074,
            0.039,
            (bark, c, gold),
            (0.008, -0.019, -0.072),
        )
        tuft(
            owner,
            (0.071, y - 0.018, z + 0.035),
            (0.116, y - h * 0.965, z - 0.132),
            0.06,
            0.039,
            (bark, c, sun),
            (0.029, -0.011, -0.078),
        )
    tuft(
        tip,
        (0.04, 0.374, -0.966),
        (0.011, 0.371, -1.213),
        0.057,
        0.042,
        (sun, gold, white),
        (0.007, -0.048, 0),
    )
# Leash of dark leather, inset brass cord, faceted coal.
for r, dy, c in [(0.022, 0, dark), (0.006, -0.023, sand), (0.006, 0.023, sand)]:
    line(
        neck,
        [
            (0.27 * sin(a), 0.971 + dy - 0.213 * cos(a), 0.541 + 0.112 * cos(a))
            for a in [tau * i / 35.25 for i in range(36)]
        ],
        r,
        c,
        8,
    )
for z, w, h, c in [
    (0.61, 0.061, 0.078, bark),
    (0.625, 0.048, 0.062, gold),
    (0.634, 0.034, 0.049, red),
    (0.643, 0.023, 0.031, sun),
]:
    sweep(
        neck,
        [(0, 0.731, z - 0.02, w, h, c), (0, 0.731, z, w, h, c), (0, 0.731, z + 0.012, 0.004, 0.004, cream)],
        4,
    )


# Conform an amber meander to the surface of each moving part. Project before
# adding the strokes, so intersections never hit an earlier line.
from mathutils.bvhtree import BVHTree


def engrave(node, axis, sign, paths, radius=0.008):
    _, origin, verts, faces, _ = parts[node]
    surface = BVHTree.FromPolygons([V((v.x, v.z, -v.y)) + origin for v in verts], faces)
    direction = V((0, 0, 0))
    direction[axis] = -sign
    for path in paths:
        points = []
        for a, b in zip(path, path[1:]):
            steps = max(2, int((V(b) - V(a)).length / 0.021))
            for i in range(steps + 1):
                if points and i == 0:
                    continue
                u, v = V(a).lerp(V(b), i / steps)
                start = V((sign * 2, v, u)) if axis == 0 else V((u, v, sign * 2))
                hit = surface.ray_cast(start, direction)[0]
                if hit is None:
                    raise ValueError((node, start))
                points.append(hit)
        # Border in burnt umber
        line(node, [p + direction * radius * 0.55 for p in points], radius * 1.4, red, 7)
        line(node, [p - direction * radius * 0.24 for p in points], radius, gold, 7)


for s, S in [(1, "L"), (-1, "R")]:
    engrave(
        "Hind" + S,
        0,
        s,
        [
            [
                (-0.385, 0.689),
                (-0.551, 0.864),
                (-0.457, 0.949),
                (-0.373, 0.866),
                (-0.443, 0.8),
                (-0.488, 0.86),
                (-0.454, 0.888),
            ],
            [(-0.444, 0.664), (-0.559, 0.786)],
        ],
    )
    engrave(
        "Fore" + S,
        0,
        s,
        [
            [
                (0.319, 0.898),
                (0.429, 1.005),
                (0.583, 0.841),
                (0.477, 0.741),
                (0.4, 0.826),
                (0.459, 0.89),
                (0.514, 0.829),
                (0.484, 0.799),
            ],
            [(0.419, 0.736), (0.474, 0.678), (0.434, 0.617), (0.384, 0.683), (0.419, 0.736)],
        ],
    )
    engrave(
        body,
        0,
        s,
        [
            [(-0.34, 1.043), (-0.295, 1.081), (-0.014, 0.859), (0.224, 1.037), (0.36, 0.902)],
            [
                (-0.257, 1.104),
                (-0.011, 0.922),
                (0.108, 1.01),
                (-0.009, 1.086),
                (-0.096, 1.023),
                (-0.011, 0.965),
                (0.034, 1.008),
            ],
        ],
    )
engrave(head, 2, 1, [[(0, 1.155), (-0.035, 1.196), (0, 1.241), (0.035, 1.196), (0, 1.155)]], 0.005)
# Fit the shoulder and stifle spacing to the lateral drawing.
for key, (_, origin, verts, _, _) in parts.items():
    if key.startswith(("Fore", "Elbow", "Wrist", "PawF")):
        origin.z -= 0.058
    if key.startswith(("Hind", "Knee", "Hock", "PawH")):
        origin.z += 0.027
    if key in ["Head", "EarL", "EarR"]:
        origin.z += 0.008
    if key.startswith("Tail"):
        origin.z += 0.108
        org_y = origin.y
        for v in verts:
            v.y -= 0.036 + 0.041 * max(0, 1 - abs((org_y + v.z - 0.57) / 0.25))
            v.z -= 0.015
            v.x *= 0.8
    if key == "Body":
        for v in verts:
            v.y *= 0.9


def groom():
    # A seamless dry-brush multiplier. UVs follow the local sweep so hairs
    # run along limbs, along the flank and away from the crown.
    import numpy as np

    rng = np.random.default_rng(39)
    size = 512
    a = np.ones((size, size, 4), dtype="float32")
    for count, width, length in [(130, 13, 91), (900, 4, 50), (3200, 1.3, 25)]:
        for _ in range(count):
            x, y = rng.integers(size, size=2)
            w = width * rng.uniform(0.45, 1.2)
            h = length * rng.uniform(0.45, 1.25)
            j, i = np.mgrid[-int(h) : int(h) + 1, -int(w * 2) : int(w * 2) + 1]
            weight = np.clip(1 - abs((i - w * 0.46 * np.sin(j / h * 3)) / w) - abs(j / h), 0, 1)
            a[(y + j) % size, (x + i) % size, :3] *= 1 - weight[:, :, None] * rng.uniform(0.08, 0.35)
    a[:8, :8] = 1
    img = bpy.data.images.new("Brush", width=size, height=size, alpha=False)
    img.pixels.foreach_set(a.ravel())
    img.pack()
    return img


# Export
mat = bpy.data.materials.new("Copper fur")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Roughness"].default_value = 0.82
attr = mat.node_tree.nodes.new("ShaderNodeVertexColor")
attr.layer_name = "Fur"
paint = mat.node_tree.nodes.new("ShaderNodeTexImage")
paint.image = groom()
mix = mat.node_tree.nodes.new("ShaderNodeMixRGB")
mix.blend_type = "MULTIPLY"
mix.inputs[0].default_value = 0.82
mat.node_tree.links.new(attr.outputs["Color"], mix.inputs[1])
mat.node_tree.links.new(paint.outputs["Color"], mix.inputs[2])
mat.node_tree.links.new(mix.outputs[0], bsdf.inputs[0])

low = bpy.data.collections.new("LOW")
scene.collection.children.link(low)
nodes = {}
for name, (parent, org, verts, faces, colors) in parts.items():
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    col = mesh.color_attributes.new(name="Fur", type="BYTE_COLOR", domain="POINT")
    for v, c in zip(col.data, colors):
        v.color = c
    uv = mesh.uv_layers.new(name="Groom")
    for poly in mesh.polygons:
        sweep_uv = [coords[name][idx] for idx in poly.vertices]
        seam = max(u for u, v in sweep_uv) - min(u for u, v in sweep_uv) > 0.5
        for idx, (u, v) in zip(poly.loop_indices, sweep_uv):
            if seam and u < 0.5:
                u += 1
            uv.data[idx].uv = (u, v)
    mesh.materials.append(mat)
    for f in mesh.polygons:
        f.use_smooth = True
    node = nodes[name] = bpy.data.objects.new(name, mesh)
    low.objects.link(node)
    if parent:
        node.parent = nodes[parent]
    node.location = xyz(org - parts[parent][1] if parent else org)
out = Path(__file__).resolve().parents[3] / "public/fox.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out),
    export_format="GLB",
    export_animations=False,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
)
if "review" in sys.argv:
    Path("/tmp/fox").mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath="/tmp/fox/fox.blend")
    scene.render.engine = "CYCLES"
    scene.render.film_transparent = True
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    bpy.ops.object.light_add(type="SUN")
    bpy.context.object.rotation_euler = (0.5, -0.4, 0)
    bpy.context.object.data.energy = 3
    scene.display.shading.color_type = "VERTEX"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "WORLD"
    scene.display.shading.show_specular_highlight = False
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("Backdrop")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (0.62, 0.59, 0.56, 1)
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = "ORTHO"
    scene.render.resolution_percentage = 100
    scene.render.resolution_y = 480
    for name, p in [
        ("side", (-5, 0.588, 0.61)),
        ("front", (0, 0.1, 5)),
        ("back", (0, 0.16, -5)),
        ("angle", (-3, 1.3, 4)),
    ]:
        cam.location = xyz(p) + V((0, 0.15, 0.74))
        cam.rotation_euler = (-xyz(p)).to_track_quat("-Z", "Y").to_euler()
        scene.render.resolution_x = 400 if name in ("front", "back") else 840
        cam.data.ortho_scale = max(scene.render.resolution_x, 480) / 280
        scene.render.filepath = "/tmp/fox/" + name + ".png"
        bpy.ops.render.render(write_still=True)

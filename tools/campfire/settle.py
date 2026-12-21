"""Art direction pass over the baked GLB. Keep compressed maps and UVs intact."""

import math
import json
import struct
import sys
from pathlib import Path


def islands(vertices, indices):
    # Join UV splits by position to transform whole stones.
    parent = {}

    def root(p):
        while parent.setdefault(p, p) != p:
            p = parent[p]
        return p

    for i in range(0, len(indices), 3):
        a, b, c = (vertices[j] for j in indices[i : i + 3])
        parent[root(b)] = root(a)
        parent[root(c)] = root(a)
    groups = {}
    for i, p in enumerate(vertices):
        groups.setdefault(root(p), []).append(i)
    return groups.values()


def settle(path):
    data = bytearray(path.read_bytes())
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + size])
    mesh = doc["meshes"][0]["primitives"][0]

    def stream(index, fmt):
        accessor = doc["accessors"][index]
        view = doc["bufferViews"][accessor["bufferView"]]
        assert "byteStride" not in view
        start = 28 + size + view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return memoryview(data)[start : start + view["byteLength"]].cast(fmt)

    coords = stream(mesh["attributes"]["POSITION"], "f")
    points = list(zip(*[iter(coords)] * 3))
    normals = stream(mesh["attributes"]["NORMAL"], "f")
    assert max(coords[1::3]) > 0.50, "Start with a fresh export"
    count = 0
    for group in islands(points, stream(mesh["indices"], "H")):
        x, y, z = zip(*(points[i] for i in group))
        cx, cz = (min(x) + max(x)) / 2, (min(z) + max(z)) / 2
        radius = math.hypot(cx, cz)
        # Rest the fork on the shoulder of the right-hand stone. Lower the
        # outer ends of the suspended split logs to touch the bed of coals.
        if max(y) > 0.45:
            # Rotate around the contact point to preserve the tip silhouette.
            co, sn = math.cos(0.074), math.sin(0.074)
            for i in group:
                dx, dy = points[i][0] - 0.45, points[i][1] - 0.13
                coords[3 * i] = 0.432 + dx * co + dy * sn
                coords[3 * i + 1] = 0.084 + dy * co - dx * sn
                a, b = normals[3 * i : 3 * i + 2]
                normals[3 * i], normals[3 * i + 1] = a * co + b * sn, b * co - a * sn
                coords[3 * i + 2] += 0.067
        elif max(y) > 0.2 and min(y) > 0.035:
            lift = (min(y) - 0.028) / (max(y) - min(y))
            for i in group:
                coords[3 * i + 1] -= lift * (max(y) - points[i][1])
                a, b, c = normals[3 * i : 3 * i + 3]
                b /= 1 + lift
                length = math.hypot(a, b, c)
                normals[3 * i], normals[3 * i + 1], normals[3 * i + 2] = (
                    a / length,
                    b / length,
                    c / length,
                )
        elif max(y) < 0.03 and cx < -0.4:
            # Move the outlying loose chip next to the front stone.
            for i in group:
                coords[3 * i] += 0.35
                coords[3 * i + 2] += 0.292
        if radius < 0.38 or max(y) < 0.08:
            continue
        count += 1
        # Broaden the ring tangentially to close daylight gaps. Let each stone
        # sink into the ash and give the tops an uneven pitch toward the coals.
        nx, nz = cx / radius, cz / radius
        stretch = 1.24 if cz < -0.15 or (cx > 0.4 and cz > 0) else 1.09
        origin_x, origin_z = cx, cz
        if cx > 0.30 and cz < 0:
            cz += 0.035
            cx += 0.027
            stretch = 1.47
        tilt = 0.06 + 0.18 * math.sin(35 * cx + 11 * cz)
        height = 1.02 + 0.16 * math.sin(25 * cz - 12 * cx)
        # Pull the top corners in to soften the masonry-like silhouette.
        top = max(y)
        taper = 0.24 + 0.11 * math.sin(42 * cx - 9 * cz)
        for i in group:
            u, v, w = points[i]
            radial = (u - origin_x) * nx + (w - origin_z) * nz
            tangent = (w - origin_z) * nx - (u - origin_x) * nz
            factor = 1 - taper * (v / top) ** 2
            coords[3 * i] = cx * 0.98 + (nx * radial - nz * tangent * stretch) * factor
            coords[3 * i + 1] = v * (height + radial * tilt / top) - 0.008
            coords[3 * i + 2] = (
                cz * 0.98 + (nz * radial + nx * tangent * stretch) * factor
            )
            # Inverse transpose in the same local frame.
            a, b, c = normals[3 * i : 3 * i + 3]
            r, t = a * nx + c * nz, c * nx - a * nz
            slope = -2 * taper * v / (top * top * factor)
            pitch = tilt * v / top
            up = (b - slope * (radial * r + tangent * t)) / (
                height + radial * tilt / top - slope * radial * pitch
            )
            r = (r - pitch * up) / factor
            t /= stretch * factor
            length = math.hypot(r, t, up)
            normals[3 * i] = (nx * r - nz * t) / length
            normals[3 * i + 1] = up / length
            normals[3 * i + 2] = (nz * r + nx * t) / length
    assert count == 11, "Expected eleven whole stones"
    pos = doc["accessors"][mesh["attributes"]["POSITION"]]
    pos["min"] = [min(coords[i::3]) for i in range(3)]
    pos["max"] = [max(coords[i::3]) for i in range(3)]
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    total = len(data) + len(header) - size
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, total, len(header), b"JSON")
        + header
        + data[20 + size :]
    )


if __name__ == "__main__":
    settle(Path(sys.argv[1]))

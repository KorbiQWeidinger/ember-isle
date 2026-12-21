"""Bake the lantern's stone finish into the settled campfire's existing UV atlas."""

import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

from settle import islands


def ramp(v, low, high):
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def flame(u, v):
    # Five chisel cuts from tools/lantern/sculpt.py, scaled to a 65mm face.
    paths = [
        [(622, 138), (652, 182), (680, 235), (716, 276)],
        [(728, 222), (768, 280), (768, 325), (742, 352)],
        [(642, 192), (616, 248), (645, 305), (688, 334), (720, 340)],
        [(570, 240), (594, 298), (650, 345), (738, 385)],
        [(800, 285), (823, 320), (796, 355), (764, 384)],
    ]
    depth = np.zeros_like(u)
    t = np.linspace(0, 1, 100)
    for path in paths:
        line = CubicSpline(np.linspace(0, 1, len(path)), path)(t)
        d, i = cKDTree(line).query(np.c_[685 + u * 3450, 260 - v * 3900])
        depth = np.maximum(depth, ramp(d, 18 * (0.52 + 0.48 * np.sin(t[i] * np.pi)), 0))
    return depth


def atlas(vertices, normals, uv, faces, shape):
    # Position and facing at each texel, so every patch wraps across UV seams.
    attr = np.zeros((len(vertices), 7), np.float32)
    for group in islands(list(map(tuple, vertices)), faces.ravel()):
        p = vertices[group]
        center = (p.min(0) + p.max(0)) / 2
        if np.linalg.norm(center[[0, 2]]) > 0.38 and p[:, 1].max() > 0.08:
            attr[group, :4] = [1, *center]
        elif p[:, 1].max() > 0.2 and p[:, 1].max() < 0.43:
            _, _, axes = np.linalg.svd(p - p.mean(0), full_matrices=False)
            attr[group] = [2, *center, *axes[0]]
    out = np.zeros((*shape, 13), np.float32)
    data = np.c_[vertices, normals, attr]
    for tri in faces:
        a, b, c = uv[tri] * shape[::-1] - 0.5
        lo = np.ceil(np.minimum(np.minimum(a, b), c)).astype(int)
        hi = np.floor(np.maximum(np.maximum(a, b), c)).astype(int)
        y, x = np.mgrid[lo[1] : hi[1] + 1, lo[0] : hi[0] + 1]
        m, n = b - a, c - a
        det = m[0] * n[1] - n[0] * m[1]
        if abs(det) < 1e-8:
            continue
        s = ((x - a[0]) * n[1] - (y - a[1]) * n[0]) / det
        t = ((y - a[1]) * m[0] - (x - a[0]) * m[1]) / det
        ok = (s >= 0) & (t >= 0) & (s + t <= 1)
        out[y[ok], x[ok]] = np.c_[1 - s[ok] - t[ok], s[ok], t[ok]] @ data[tri]
    return out


def finish(color, normal, atlas):
    mask = atlas[:, :, 6] > 0.5
    p, n, kind, center, axis = np.split(atlas[mask], [3, 6, 7, 10], axis=1)
    stone = kind[:, 0] < 1.5
    rng = np.random.default_rng(411)

    def noise(scale):
        grid = rng.normal(size=(64, 64, 64)).astype(np.float32)
        return map_coordinates(grid, (p * scale).T, order=1, mode="grid-wrap")

    x, y, z = p.T
    cx, cy, cz = center.T
    radius = np.hypot(x, z)
    facing = (x * n[:, 0] + z * n[:, 2]) / np.maximum(0.001, radius)
    coarse, grain, dust = noise(20), noise(112), noise(505)
    luma = color[mask].mean(axis=1)
    grey = 0.68 * luma + 43 + 10 * coarse + 17 * grain + 25 * dust
    # Pale scuffed ridges on facets and flecks of dark exposed mineral.
    rim = ramp(
        np.linalg.norm((p - center)[:, [0, 2]], axis=1) + 0.46 * np.abs(y - cy),
        0.108,
        0.145,
    )
    grey += rim * (19 + 8 * grain)
    rock = grey[:, None] * [1.0, 0.99, 0.94]
    moss = ramp(coarse + 0.52 * grain + 0.36 * dust + 0.35 * noise(7), 0.38, 0.99)
    moss *= ramp(radius, 0.38, 0.456) * ramp(facing + 0.4 * n[:, 1], -0.12, 0.52)
    olive = np.array([91, 101, 36]) + (grain * 14 + dust * 40)[:, None]
    rock += (olive - rock) * moss[:, None]
    # One marker on the approach and two around the back of the ring.
    cuts = np.zeros_like(x)
    marked = (
        stone
        & (facing > 0.25)
        & (((cz > 0.36) & (abs(cx) < 0.1)) | ((cz < -0.1) & (abs(cx) > 0.28)))
    )
    u = (x * cz - z * cx) / np.maximum(0.01, np.hypot(cx, cz))
    cuts[marked] = flame(u[marked], (y - cy - 0.011)[marked])
    rock *= (1 - 0.65 * np.sqrt(cuts))[:, None]
    # Arc-shaped saw marks across exposed end grain, irregular dark bark at the edge.
    offset = p - center
    r = np.linalg.norm(np.cross(offset, axis), axis=1)
    end = ramp(abs((n * axis).sum(1)), 0.71, 0.96)
    rings = np.sin(r * 1100 + coarse * 0.9 + grain * 0.42)
    wood = color[mask] * [0.87, 0.78, 0.70] + (grain * 11 + dust * 13)[:, None]
    wood += (end * (39 + 21 * rings - 47 * ramp(r, 0.032, 0.048)))[:, None]
    color[mask] = np.where(stone[:, None], rock, wood)
    # Microrelief, including the bevel where the chisel meets the surface.
    height = np.zeros(mask.shape, np.float32)
    height[mask] = np.where(
        stone,
        0.16 * grain + 0.12 * dust + 0.56 * moss - 2.7 * cuts,
        0.065 * grain + 0.11 * end * rings,
    )
    dy, dx = np.gradient(gaussian_filter(height, 0.62))
    nmap = normal[mask] / 127.5 - 1
    nmap[:, 0] -= dx[mask]
    nmap[:, 1] += dy[mask]
    normal[mask] = (1 + nmap / np.linalg.norm(nmap, axis=1)[:, None]) * 127.5
    # Dilate only into unoccupied UV gutters.
    dist, near = distance_transform_edt(
        np.all(atlas[:, :, :3] == 0, axis=2), return_indices=True
    )
    gutter = (dist > 0) & (dist <= 5) & mask[tuple(near)]
    for image in (normal, color):
        image[gutter] = image[tuple(near[:, gutter])]


def bake(source, dest):
    raw = source.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20 : 20 + size])
    binary = raw[28 + size :]
    views = doc["bufferViews"]
    chunks = [
        binary[v["byteOffset"] : v["byteOffset"] + v["byteLength"]] for v in views
    ]
    textures = {im["name"]: im["bufferView"] for im in doc["images"]}

    def pixels(name):
        return np.array(
            Image.open(io.BytesIO(chunks[textures[name]])).convert("RGB"), np.float32
        )

    color, normal = pixels("campfire_color"), pixels("normal")

    def stream(i):
        acc = doc["accessors"][i]
        dtype = {5126: "<f4", 5123: "<u2"}[acc["componentType"]]
        return np.frombuffer(chunks[acc["bufferView"]], dtype).reshape(acc["count"], -1)

    mesh = doc["meshes"][0]["primitives"][0]
    v, n, uv = [
        stream(mesh["attributes"][k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0")
    ]
    faces = stream(mesh["indices"]).reshape(-1, 3)
    finish(color, normal, atlas(v, n, uv, faces, color.shape[:2]))
    for name, pix in [("campfire_color", color), ("normal", normal)]:
        buf = io.BytesIO()
        Image.fromarray(np.clip(pix, 0, 255).astype("uint8")).save(
            buf, "WEBP", quality=87
        )
        chunks[textures[name]] = buf.getvalue()
    packed = bytearray()
    for chunk, view in zip(chunks, views):
        view.update(byteOffset=len(packed), byteLength=len(chunk))
        packed.extend(chunk)
        packed.extend(b"\0" * (-len(chunk) % 4))
    doc["buffers"][0]["byteLength"] = len(packed)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    dest.write_bytes(
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(header) + len(packed), len(header), b"JSON"
        )
        + header
        + struct.pack("<I4s", len(packed), b"BIN\0")
        + packed
    )


if __name__ == "__main__":
    bake(Path(sys.argv[1]), Path(sys.argv[2]))

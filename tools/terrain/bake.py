"""Turn a sculpt into game meshes with baked textures, sampling the distance field directly (no ray tracing).
usage: bake.py workdir spec...   spec = name:triangles:resolution:output, e.g. cliff:2600:2048:cliff_near"""
import sys
import bpy
import bmesh
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from skimage.measure import marching_cubes
from sculpt_noise import noise

W = sys.argv[1]


def decimate(v, f, tris):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("m")
    me.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new("m", me)
    bpy.context.scene.collection.objects.link(o)
    for ratio in (min(1, 40000 / len(f)), None):
        m = o.modifiers.new("d", "DECIMATE")
        m.ratio = ratio or tris / len(o.data.polygons)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        o.data = me
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    under = [q for q in bm.faces if q.calc_center_median().z < 0.0 and q.normal.z < -0.5]
    bmesh.ops.delete(bm, geom=under, context="FACES")
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    # Bits left floating by the seams.
    bm.verts.ensure_lookup_table()
    bm.to_mesh(me)
    n = len(me.vertices)
    V = np.array([q.co for q in me.vertices], np.float32)
    T = np.array([p.vertices for p in me.polygons], np.uint32)
    N = np.array([q.normal for q in me.vertices], np.float32)
    bm.free()
    return V, T, N


def facet(V, F, limit=np.radians(28)):
    """Split vertices along sharp edges, so flat faces are lit flat and the normal map has nothing to undo."""
    e1, e2 = V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]
    big = np.cross(e1, e2)                       # length = twice the area: large faces lead
    unit = big / np.maximum(np.linalg.norm(big, axis=1, keepdims=True), 1e-12)
    around = {}
    for t, tri in enumerate(F):
        for v in tri:
            around.setdefault(int(v), []).append(t)
    new, nv, nn, nf = {}, [], [], np.zeros_like(F)
    for t, tri in enumerate(F):
        for k, v in enumerate(tri):
            near = [q for q in around[int(v)] if unit[q] @ unit[t] > np.cos(limit)]
            n = big[near].sum(0) if near else unit[t]
            n = n / max(np.linalg.norm(n), 1e-12)
            key = (int(v), *np.round(n, 2))
            if key not in new:
                new[key] = len(nv)
                nv.append(V[v])
                nn.append(n)
            nf[t, k] = new[key]
    return np.array(nv, np.float32), nf, np.array(nn, np.float32)


def closed(d, lo, vox, gap=0.05):
    """The same rock with cracks and seams filled: a clean start for very light meshes."""
    s = max(1, round(0.03 / vox))
    d, vox = np.pad(d[::s, ::s, ::s], 4, constant_values=1), vox * s
    grown = distance_transform_edt(d > 0) * vox < gap
    q = gaussian_filter(gap - distance_transform_edt(grown) * vox, 0.8)
    v, f, _, _ = marching_cubes(q, 0.0, spacing=(vox,) * 3)
    return (v + lo - 4 * vox).astype(np.float32), f[:, ::-1].astype(np.int32)


def raster(uv, F, res):
    """Texel centre -> triangle and barycentrics."""
    tri = np.full((res, res), -1, np.int32)
    bar = np.zeros((res, res, 3), np.float32)
    P = uv * res
    for i, t in enumerate(F):
        a, b, c = P[t]
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, res)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9 or x1 <= x0 or y1 <= y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        l = np.stack([l0, l1, 1 - l0 - l1], -1)
        m = l.min(-1) >= -0.002
        tri[y0:y1, x0:x1][m] = i
        bar[y0:y1, x0:x1][m] = l[m]
    return tri, bar


def mix(a, b, t):
    return a + (b - a) * t[..., None]


srgb = lambda h: (np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255) ** 2.2
ramp = lambda t, a, b: np.clip((t - a) / (b - a), 0, 1)


def fibres(P, N, seed):
    """Short moss blades: thin streaks in random directions, seen from outside the surface."""
    out = np.zeros(len(P), np.float32)
    for i in range(3):
        d = np.random.default_rng(seed + i).normal(0, 1, 3)
        d /= np.linalg.norm(d)
        along = (P @ d)[:, None] * d
        out = np.maximum(out, noise((P - along) + along * 0.22 + i * 3.1, 0.0085, seed + i))
    return out


LEAF = [(0, 1), (0.3, 0.42), (0.62, 0.78), (0.95, 0.4), (1.45, 0.72), (1.95, 0.28), (2.6, 0.34), (np.pi, 0.16)]


def cover(z, d, moss, lo, vox, blades=2600):
    """Real blades of moss and fallen leaves on the detailed block, coloured per vertex."""
    rng = np.random.default_rng(9)
    val = lambda A, Q: map_coordinates(A, ((Q - lo) / vox).T, order=1, mode="nearest")
    slope = lambda Q: np.stack([val(d, Q + vox * k) - val(d, Q - vox * k) for k in np.eye(3)], -1) / (2 * vox)
    P = z["v"]
    P = P[(val(moss, P) > 0.55) & (P[:, 2] > 0.2)]
    G = slope(P)
    # Thickest where a cushion ends at an edge: that is where it shows against the stone.
    rim = np.clip(1.15 - G[:, 2], 0.12, 1)
    clump = np.clip(noise(P, 0.13, 91) + 0.35, 0.01, 1) ** 2
    P = P[rng.choice(len(P), blades, replace=False, p=(rim * clump) / (rim * clump).sum())]
    G = slope(P)
    G /= np.linalg.norm(G, axis=1, keepdims=True)
    hue = noise(P, 0.55, 71) + 0.45 * noise(P, 0.12, 72) + rng.normal(0, 0.12, len(P))
    c = np.stack([np.interp(hue, [-0.3, 0.1, 0.7], [srgb(q)[k] for q in ("7d7838", "a5803c", "a06236")]) for k in range(3)], -1)
    way = G * 0.8 + [0, 0, 0.35] + rng.normal(0, 0.45, P.shape)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    side = np.cross(way, rng.normal(0, 1, P.shape))
    side *= 0.0085 / np.linalg.norm(side, axis=1, keepdims=True)
    tall = rng.uniform(0.03, 0.075, (len(P), 1))
    root = P - G * 0.008
    V = [np.stack([root - side, root + side, root + way * tall], 1).reshape(-1, 3)]
    C = [np.stack([c * 0.5, c * 0.5, c * 1.3], 1).reshape(-1, 3)]
    N = [np.repeat(G * 0.6 + [0, 0, 0.5], 3, 0)]
    F = [np.arange(3 * len(P)).reshape(-1, 3)]
    for i, q in enumerate(z["leaves"]):
        for _ in range(30):      # rest on top of the moss
            q = q + np.array([0, 0, 0.006]) * (val(d, q[None])[0] < 0.008)
        g = slope(q[None])[0]
        g /= np.linalg.norm(g)
        a = np.cross(g, [np.cos(i * 2.3), np.sin(i * 2.3), 0.1])
        a /= np.linalg.norm(a)
        b = np.cross(g, a)
        outline = LEAF + [(-t, l) for t, l in LEAF[-2:0:-1]]
        pts = [q] + [q + (a * np.sin(t) + b * np.cos(t)) * l * 0.09 + g * 0.03 * l * l for t, l in outline]
        n, at = len(outline), sum(map(len, V))
        V.append(np.array(pts))
        C.append(np.tile(srgb(("b8402a", "cf7a30", "cf7a30", "d08a3a", "b8402a", "c04a2c", "cf7a30")[i % 7]), (n + 1, 1)))
        N.append(np.tile(g, (n + 1, 1)))
        F.append(np.array([(at, at + 1 + k, at + 1 + (k + 1) % n) for k in range(n)]))
    for line in np.split(z["roots"], z["ends"][:-1]) if len(z["roots"]) else []:
        p, rad = line[:, :3], line[:, 3] * 0.75
        g = slope(p)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        p = p + g * (rad * 0.5)[:, None] + rng.normal(0, 0.008, p.shape)
        go = np.gradient(p, axis=0)
        go /= np.linalg.norm(go, axis=1, keepdims=True)
        a = np.cross(go, g)
        a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
        b = np.cross(a, go)
        at, sides, m = sum(map(len, V)), 5, len(p)
        for k in range(sides):
            t = 2 * np.pi * k / sides + 0.3
            n = a * np.cos(t) + b * np.sin(t)
            V.append(p + n * rad[:, None])
            N.append(n)
            C.append(np.tile(srgb("7a6550") * (0.55 + 0.45 * np.sin(t)), (m, 1)))
        F.append(np.array([q for k in range(sides) for i in range(m - 1) for j in [(k + 1) % sides]
                           for q in ((at + k * m + i, at + j * m + i, at + j * m + i + 1), (at + k * m + i, at + j * m + i + 1, at + k * m + i + 1))]))
    N = np.concatenate(N)
    np.savez(f"{W}/cliff_moss_mesh.npz", v=np.concatenate(V), f=np.concatenate(F), c=np.concatenate(C),
             n=N / np.linalg.norm(N, axis=1, keepdims=True), uv=np.zeros((len(N), 2)))


def bake(name, tris, res, out):
    z = np.load(f"{W}/{name}.npz")
    d, moss, lo, vox = z["d"].astype(np.float32), z["moss"].astype(np.float32), z["lo"], float(z["vox"])
    v, f = (z["v"], z["f"]) if tris > 1000 else closed(d, lo, vox)
    V, F, _ = decimate(v, f, tris)
    V, F, N = facet(V, F)
    at = xatlas.Atlas()
    at.add_mesh(V, F)
    co = xatlas.ChartOptions()
    co.max_cost, co.normal_deviation_weight, co.max_iterations = 6.0, 1.2, 3
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bilinear = res, max(3, res // 340), True
    at.generate(co, po)
    vm, F, uv = at[0]
    uv = np.array(uv, np.float32) * [at.width, at.height] / max(at.width, at.height)
    V, N = V[vm], N[vm]
    print(out, len(F), "triangles, charts", at.chart_count, "use %.2f" % at.utilization)

    tri, bar = raster(uv, F, res)
    hit = tri >= 0
    T, B = F[tri[hit]], bar[hit]
    P = np.einsum("ij,ijk->ik", B, V[T])
    Ns = np.einsum("ij,ijk->ik", B, N[T])
    Ns /= np.maximum(np.linalg.norm(Ns, axis=1, keepdims=True), 1e-6)
    val = lambda A, Q: map_coordinates(A, ((Q - lo) / vox).T, order=1, mode="nearest")

    def grad(fn, Q, e):
        return np.stack([fn(Q + e * k) - fn(Q - e * k) for k in np.eye(3)], -1) / (2 * e)

    # From the simple mesh onto the sculpted surface.
    lift = lambda Q: val(d, Q)
    for _ in range(4):
        g = grad(lift, P, vox)
        P = P - np.clip(lift(P), -0.05, 0.05)[:, None] * g / np.maximum((g * g).sum(1, keepdims=True), 0.3)
    g = grad(lift, P, vox * 1.2)
    G = g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6)

    mossy = np.clip(val(moss, P) * 1.5, 0, 1)

    # Open sky or crevice: how fast the distance grows when stepping away from the surface.
    ao = np.ones(len(P), np.float32)
    for s, w in ((0.04, 0.30), (0.10, 0.28), (0.22, 0.24), (0.42, 0.20)):
        ao -= w * np.clip(1 - val(d, P + G * s) / s, 0, 1)
    ao = np.clip(ao, 0.08, 1) * np.clip(0.55 + 0.45 * ramp(P[:, 2], -0.05, 0.5), 0, 1)
    # Worn edges: the field curves away on both sides.
    e = 0.02
    lap = sum(val(d, P + e * k) + val(d, P - e * k) for k in np.eye(3)) - 6 * val(d, P)
    edge = ramp(lap / e + 0.35 * noise(P, 0.06, 33), 0.5, 1.4) * ramp(noise(P, 0.17, 34), -0.6, 0.3) * (1 - mossy)
    crease = ramp(-lap / e, 0.35, 1.3)

    # Fine relief below the size of the sculpt grid.
    def stone(Q):
        return (0.0022 * noise(Q * [1, 1, 1.6], 0.05, 22) + 0.0016 * noise(Q, 0.024, 25) + 0.0011 * noise(Q, 0.012, 23))

    blades = fibres(P, G, 50)
    fine = max(0.004, 3.2 / res)
    rs = 1 - mossy
    if res >= 1024:
        b = grad(stone, P, fine) * rs[:, None] + grad(lambda Q: 0.007 * fibres(Q, G, 50), P, 0.003) * mossy[:, None]
    else:
        b = np.zeros_like(P)
    # Far away, steep seams would flicker as pale strips: keep the relief of the faces only.
    base = G if res > 1024 else mix(Ns, G, 0.9 * ramp((G * Ns).sum(1), 0.6, 0.85))
    nrm = base - 0.65 * (b - (b * G).sum(1, keepdims=True) * G)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)

    # Colours, read off the picture.
    n1, n2, n3 = noise(P, 0.45, 61), noise(P * [1, 1, 2], 0.09, 62), noise(P, 0.022, 63)
    c = mix(np.broadcast_to(srgb("7a7268"), P.shape), srgb("988d81"), ramp(n1 + 0.3 * n2, -0.9, 0.9))
    c = mix(c, srgb("7a6552"), 0.55 * ramp(noise(P, 0.6, 64) + 0.4 * n2, 0.25, 0.9))   # rusty faces
    c = c * (1 + 0.07 * n2 + 0.09 * n3)[:, None]
    c = mix(c, srgb("a0968a"), edge * 0.6)
    c = c * (1 - 0.35 * crease)[:, None]
    hue = noise(P, 0.55, 71) + 0.45 * noise(P, 0.12, 72)
    m = mix(np.broadcast_to(srgb("736d38"), P.shape), srgb("97753c"), ramp(hue, -0.25, 0.25))
    m = mix(m, srgb("925c38"), ramp(hue, 0.35, 0.8))
    m = m * (0.62 + 0.75 * ramp(blades, -0.1, 0.8))[:, None]
    film = 0.6 * ramp(noise(P, 0.3, 73) + 0.5 * n2, 0.0, 0.8) * ramp(G[:, 2], -0.1, 0.5) * (1 - mossy)
    c = mix(c, srgb("5d5a2c"), np.maximum(film, 0.55 * crease * (1 - mossy)))
    c = mix(c, m, np.clip(mossy * 1.35 + (blades - 0.3) * 0.7 * (mossy > 0.04), 0, 1) * (mossy > 0.02))
    # Shade goes straight into the colour: one texture less to read on phones.
    c = c * (0.55 + 0.45 * ramp(ao, 0.1, 0.8))[:, None]

    # Tangent frame as the game computes it: from positions and UVs, per triangle.
    p0, p1, p2 = (V[F[:, i]] for i in range(3))
    u0, u1, u2 = (uv[F[:, i]] for i in range(3))
    e1, e2, du1, du2 = p1 - p0, p2 - p0, u1 - u0, u2 - u0
    r = 1 / np.where(np.abs(q := du1[:, 0] * du2[:, 1] - du2[:, 0] * du1[:, 1]) < 1e-12, 1e-12, q)
    tan = (e1 * du2[:, 1:2] - e2 * du1[:, 1:2]) * r[:, None]
    t = tan[tri[hit]]
    t = t - (t * Ns).sum(1, keepdims=True) * Ns
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    bt = np.cross(Ns, t) * np.sign(q)[tri[hit]][:, None]
    tn = np.stack([(nrm * t).sum(1), (nrm * bt).sum(1), np.maximum((nrm * Ns).sum(1), 0.15)], -1)
    tn /= np.linalg.norm(tn, axis=1, keepdims=True)

    fill = distance_transform_edt(~hit, return_distances=False, return_indices=True)

    def write(kind, val3):
        im = np.zeros((res, res, 3), np.uint8)
        im[hit] = np.clip(val3 * 255 + 0.5, 0, 255)
        Image.fromarray(im[fill[0], fill[1]][::-1]).save(f"{W}/{out}_{kind}.png", compress_level=1)

    if tris < 1000:   # seen from afar: soften what the filled seams left in the texture
        im = np.zeros((res, res, 3), np.float32)
        im[hit] = c
        w = gaussian_filter(hit.astype(np.float32), 1.2)
        c = np.stack([gaussian_filter(im[..., k], 1.2) / np.maximum(w, 1e-3) for k in range(3)], -1)[hit]
    write("color", np.clip(c, 0, 1) ** (1 / 2.2))
    write("normal", tn * 0.5 + 0.5)
    np.savez(f"{W}/{out}_mesh.npz", v=V, f=F, n=N, uv=uv)
    if name == "cliff" and tris > 1000:
        cover(z, d, moss, lo, vox)


for spec in sys.argv[2:]:
    n, t, r, o = spec.split(":")
    bake(n, int(t), int(r), o)

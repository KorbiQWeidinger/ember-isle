"""Pack UVs and texture the model by projecting the concept sheet, then fill what no view shows."""
import os
import sys
import cv2
import numpy as np
from numba import njit
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import geo
import raster

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', 'reference')
T = 2048
S = 1233 / 1.65
VIEWS = {'front': ('scout-front.png', 348, 1295, 1), 'side': ('scout-side.png', 185, 1297, 1), 'back': ('scout-back.png', 321, 1291, -1)}
VD = {'front': np.array([0, 1., 0]), 'side': np.array([-1., 0, 0]), 'back': np.array([0, -1., 0])}
HAIR_H, FUR_H = 300, 90

# class -> roughness, metalness, relief strength, view sharpening of base colour
MAT = {'denim': (.88, 0, 1.0), 'coat': (.88, 0, 1.0), 'under': (.95, 0, 1.1), 'cream': (.95, 0, 1.0), 'trouser': (.92, 0, 1.0), 'wrap': (.95, 0, 1.0),
       'boot': (.62, 0, 1.0), 'foot': (.60, 0, 1.0), 'fur': (.95, 0, .6), 'furbase': (.95, 0, 1.0), 'strap': (.58, 0, .9), 'corset': (.60, 0, 1.0),
       'steel': (.38, .85, .5), 'brass': (.36, .85, .5), 'pouch': (.62, 0, 1.0), 'cord': (.8, 0, .5), 'grip': (.6, 0, 1.0), 'scabbard': (.55, 0, .8),
       'pauldron': (.55, 0, 1.0), 'scarf': (.95, 0, 1.0), 'tail': (.95, 0, 1.0), 'skin': (.55, 0, .25), 'face': (.52, 0, .12), 'ear': (.55, 0, .3), 'lash': (.8, 0, 0),
       'bracer': (.58, 0, 1.0), 'sleeve': (.88, 0, 1.0), 'cuff': (.9, 0, 1.0), 'creamcuff': (.95, 0, 1.0), 'hair': (.60, 0, 1.0)}
# classes with a set colour (linear painting is not useful there)
SOLID = {'steel': (150, 146, 140), 'brass': (196, 150, 84), 'cord': (120, 88, 60), 'lash': (38, 20, 16)}
# clean patch of each material on the sheet for detail in unseen areas: view, x0, x1, z0, z1
PATCH = {'coat': ('front', .085, .165, .73, .87), 'denim': ('front', .085, .165, .73, .87), 'sleeve': ('front', .085, .165, .73, .87), 'cuff': ('front', .085, .165, .73, .87),
         'under': ('front', .030, .062, .60, .70), 'cream': ('front', -.100, -.050, .59, .66), 'creamcuff': ('front', -.100, -.050, .59, .66),
         'trouser': ('front', .060, .150, .48, .575), 'wrap': ('front', .070, .160, .365, .405), 'scarf': ('back', -.23, -.12, 1.115, 1.150),
         'boot': ('front', .095, .160, .165, .195), 'foot': ('front', .110, .185, .02, .06), 'pouch': ('back', -.200, -.150, .84, .90),
         'strap': ('back', -.03, .10, .980, .998), 'corset': ('back', -.03, .10, 1.012, 1.030), 'bracer': ('front', .290, .330, .93, .97),
         'pauldron': ('front', -.165, -.130, 1.265, 1.295), 'furbase': ('back', .080, .165, .27, .325), 'skin': ('front', -.03, .03, 1.505, 1.535),
         'face': ('front', -.03, .03, 1.505, 1.535), 'ear': ('front', -.03, .03, 1.505, 1.535), 'scabbard': ('front', .225, .245, .68, .76), 'grip': ('front', .155, .17, .95, .99)}
DENS = {'face': 3.2, 'lash': .3, 'skin': 1.15, 'ear': 1.3, 'under': .8, 'pauldron': 1.25, 'scarf': 1.0, 'steel': .7, 'brass': .7, 'cord': .5, 'buttons': .6}


LEATHER = ['coat', 'under', 'scabbard', 'strap', 'pouch', 'corset', 'boot', 'foot', 'scarf', 'grip', 'bracer', 'pauldron', 'skin', 'ear']
NOT_RED = ['denim', 'coat', 'sleeve', 'cuff', 'cream', 'creamcuff', 'trouser', 'wrap', 'furbase', 'boot']


def cls_of(p):
    c = p.kw.get('cls')
    n = p.name.split('.')[0]
    return c or {'tunic': 'denim'}.get(n, n)


def swap(n):
    return n[:-2] + ('.R' if n.endswith('.L') else '.L') if n[-2:] in ('.L', '.R') else n


def pack(parts):
    """Every island becomes a rectangle; left limbs reuse the right side's space."""
    rects = []
    for p in parts:
        p.uv = np.zeros((len(p.V), 2))
        if p.kw.get('kind') in ('hair', 'fur'):
            y0, h = (0, HAIR_H) if p.kw['kind'] == 'hair' else (HAIR_H + 8, FUR_H)
            p.uv[:, 0] = 8 + p.UV[:, 0] * (T - 16)
            p.uv[:, 1] = y0 + 4 + p.UV[:, 1] * (h - 8)
            continue
        if p.name.endswith('.L') and any(q.name == swap(p.name) and len(q.V) == len(p.V) for q in parts) and p.kw['bone'] in ('leg', 'arm'):
            continue
        isl = getattr(p, 'isl', np.zeros(len(p.V), int))
        for i in np.unique(isl):
            m = isl == i
            u = p.UV[m] - p.UV[m].min(0)
            d = DENS.get(cls_of(p), 1.0) * DENS.get(p.name, 1.0)
            if cls_of(p) in ('coat', 'under', 'cream', 'pauldron') and i == 1:
                d *= .4  # inside of the cloth
            if cls_of(p) == 'strap' and p.name.startswith('tail'):
                d *= .5
            rects.append([p, m, u, u.max(0) * d, d])

    def shelves(k):
        pos, y, x, rowh = [], HAIR_H + FUR_H + 16, 4, 0
        order = sorted(range(len(rects)), key=lambda i: -min(rects[i][3]))
        for i in order:
            w, h = rects[i][3] * k
            rot = h > w
            if rot:
                w, h = h, w
            w, h = max(w, 3), max(h, 3)
            if x + w + 6 > T:
                x, y, rowh = 4, y + rowh + 6, 0
            if x + w + 6 > T or y + h + 6 > T:
                return None
            pos.append((i, x, y, rot))
            x += w + 6
            rowh = max(rowh, h)
        return pos
    lo, hi = 100, 4000
    for _ in range(30):
        k = (lo + hi) / 2
        lo, hi = (k, hi) if shelves(k) else (lo, k)
    for i, x, y, rot in shelves(lo):
        p, m, u, _, d = rects[i]
        q = u[:, ::-1] if rot else u
        p.uv[m] = q * d * lo + [x, y]
    for p in parts:
        if p.name.endswith('.L') and not p.uv.any():
            q = next(q for q in parts if q.name == swap(p.name))
            p.uv = q.uv.copy()
            p.shared = True
    print('texel density', round(lo), 'px/m, source', round(S))
    return lo


@njit(cache=True)
def fill_uv(uv, tri, V, N, pid, pos, nor, own):
    h, w = own.shape
    for k in range(tri.shape[0]):
        a, b, c = tri[k]
        x0, y0, x1, y1, x2, y2 = uv[a, 0], uv[a, 1], uv[b, 0], uv[b, 1], uv[c, 0], uv[c, 1]
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-9:
            continue
        for y in range(int(max(0, min(y0, y1, y2) - 1)), int(min(h - 1, max(y0, y1, y2) + 1)) + 1):
            for x in range(int(max(0, min(x0, x1, x2) - 1)), int(min(w - 1, max(x0, x1, x2) + 1)) + 1):
                px, py = x + .5, y + .5
                l0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / den
                l1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / den
                l2 = 1 - l0 - l1
                if min(l0, l1, l2) < -.03:
                    continue
                own[y, x] = pid[k]
                for j in range(3):
                    pos[y, x, j] = l0 * V[a, j] + l1 * V[b, j] + l2 * V[c, j]
                    nor[y, x, j] = l0 * N[a, j] + l1 * N[b, j] + l2 * N[c, j]


def load_view(v):
    f, cx, gr, sg = VIEWS[v]
    return np.asarray(Image.open(os.path.join(REF, f)).convert('RGB')), cx, gr, sg


def project(P, v, cx, gr, sg):
    c = P[:, 1] if v == 'side' else P[:, 0]
    return np.stack([cx + sg * c * S, gr - P[:, 2] * S], 1)


K = 2  # buffer resolution relative to the sheet


def view_buffers(parts, group):
    """ID and depth buffers of the model from each sheet camera, plus a cleaned, de-lit image."""
    out = {}
    for v in VIEWS:
        im, cx, gr, sg = load_view(v)
        h, w = im.shape[0] * K, im.shape[1] * K
        zb, ib = np.full((h, w), -9.0), np.full((h, w), -1)
        o, Ps, Ds, Ts, Is = 0, [], [], [], []
        for i, p in enumerate(parts):
            t = raster.tris(p.F)
            Ps.append(project(p.V, v, cx, gr, sg) * K)
            Ds.append(p.V @ VD[v])
            Ts.append(t + o)
            Is.append(np.full(len(t), group[i]))
            o += len(p.V)
        raster.zbuffer(np.concatenate(Ps), np.concatenate(Ds), np.concatenate(Ts), np.concatenate(Is), h, w, zb, ib)
        # what the picture itself shows as figure
        m = cv2.resize((ib >= 0).astype(np.uint8), (im.shape[1], im.shape[0]), interpolation=cv2.INTER_AREA)
        gc = np.full(m.shape, cv2.GC_BGD, np.uint8)
        gc[cv2.dilate(m, np.ones((25, 25))) > 0] = cv2.GC_PR_BGD
        gc[m > 0] = cv2.GC_PR_FGD
        gc[cv2.erode(m, np.ones((17, 17))) > 0] = cv2.GC_FGD
        cv2.grabCut(im[..., ::-1].copy(), gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
        fig = np.isin(gc, (cv2.GC_FGD, cv2.GC_PR_FGD))
        fd = ndi.distance_transform_edt(np.pad(fig, 1, constant_values=False))[1:-1, 1:-1]
        # distance of every pixel to the edge of its own part
        ed = np.zeros((h, w), np.float32)
        for g in np.unique(ib[ib >= 0]):
            s = ndi.find_objects((ib == g).astype(int))[0]
            s = tuple(slice(max(0, q.start - 1), q.stop + 1) for q in s)
            d = ndi.distance_transform_edt(ib[s] == g)
            ed[s] = np.where(ib[s] == g, d, ed[s])
        out[v] = dict(im=im.astype(np.float32) / 255, zb=zb, ib=ib, ed=ed / K, fd=fd, cx=cx, gr=gr, sg=sg)
    return out


def bil(im, x, y):
    n, W = len(x), 4096  # OpenCV limits a side to 32767, so sample as a block
    m = np.zeros((2, -(-n // W) * W), np.float32)
    m[0, :n], m[1, :n] = x - .5, y - .5
    r = cv2.remap(im, m[0].reshape(-1, W), m[1].reshape(-1, W), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return r.reshape(-1, 3)[:n]


def strands(w, h, rs, colors, dens, contrast):
    """Tileable strand strip: colour ramp driven by smooth streaks running along v."""
    r = np.random.RandomState(rs)
    u = np.arange(w) / w
    H = np.zeros((h, w))
    v = np.linspace(0, 1, h)[:, None]
    for f, a in dens:
        n = r.normal(size=f)
        for j, amp in ((0, 1.0), (1, .5)):
            m = r.normal(size=f)
            base = np.interp(u * f, np.arange(f + 1), np.append(n, n[0]))
            alt = np.interp(u * f, np.arange(f + 1), np.append(m, m[0]))
            t = .5 + .5 * np.sin(v * (2 + 2 * j) + r.uniform(0, 6))
            H += a * amp * (base * t + alt * (1 - t))
    H = (H - H.mean()) / H.std()
    c = np.array(colors, float) / 255
    q = np.clip(.5 + H * contrast, 0, 1) * (len(c) - 1)
    i = np.clip(q.astype(int), 0, len(c) - 2)
    fr = (q - i)[..., None]
    return c[i] * (1 - fr) + c[i + 1] * fr, H


def patch(vb, c):
    v, x0, x1, z0, z1 = PATCH[c]
    b = vb[v]
    a = project(np.array([[x0, x0, z0], [x1, x1, z1]]), 'front', b['cx'], b['gr'], b['sg'])
    (l, r), (t, d) = sorted(a[:, 0].astype(int)), sorted(a[:, 1].astype(int))
    return b['im'][t:d, l:r]


def noise_tile(pt, n=512):
    """Endless detail with the look of a small patch: its spectrum with random phase."""
    pt = pt.astype(np.float64)
    h, w = pt.shape[:2]
    lum = pt.mean(2)
    lum = lum / np.maximum(cv2.GaussianBlur(lum, (0, 0), 9), .02) - 1
    win = np.hanning(h + 2)[1:-1, None] * np.hanning(w + 2)[None, 1:-1]
    z = np.zeros((n, n))
    h, w = min(h, n), min(w, n)
    z[:h, :w] = (lum * win)[:h, :w]
    ph = np.fft.fft2(np.random.RandomState(1).normal(size=(n, n)))
    r = np.fft.ifft2(np.abs(np.fft.fft2(z)) * ph / np.abs(ph)).real
    return np.clip(1 + r / r.std() * min(lum.std(), .22), .5, 1.6)


def bake(parts):
    pack(parts)
    names = [p.name for p in parts]
    # fine pieces that belong to one visual unit share an id so they do not cut holes into each other
    unit_ = {'corsetrim': 'corset', 'flap': 'pouch'}
    ids = {}
    group = []
    for p in parts:
        c = cls_of(p)
        g = 'hair' if c == 'hair' else ('fur' + ('.L' if p.V[:, 0].mean() > 0 else '.R') + str(int(p.V[:, 2].mean() * 6))) if c in ('fur', 'furbase') else unit_.get(p.name, p.name)
        group.append(ids.setdefault(g, len(ids)))
    gname = list(ids)
    vb = view_buffers(parts, group)

    # each view was painted with its own light on the face: bring the skin to one tone before they meet
    tone = None
    for b in vb.values():
        im = b['im']
        sk = cv2.erode((b['ib'][::K, ::K] == ids['head']).astype(np.uint8), np.ones((3, 3))) > 0
        sk = (sk & (im.mean(2) > .32) & (im[..., 0] - im[..., 1] < .34)).astype(np.float32)
        b['face'] = im
        if sk.sum() < 200:
            continue
        tone = np.median(im[sk > 0], 0) if tone is None else tone
        bl = (cv2.GaussianBlur(im * sk[..., None], (0, 0), 9) + 1e-3 * tone) / (cv2.GaussianBlur(sk, (0, 0), 9) + 1e-3)[..., None]
        b['face'] = im * np.clip((tone / bl) ** .85, .7, 1.7).astype(np.float32)

    pos, nor, own = np.zeros((T, T, 3)), np.zeros((T, T, 3)), np.full((T, T), -1)
    for i, p in enumerate(parts):
        if p.kw.get('kind') in ('hair', 'fur') or getattr(p, 'shared', False):
            continue
        t = raster.tris(p.F)
        fill_uv(p.uv, t, p.V, raster.vertex_normals(p.V, t), np.full(len(t), i), pos, nor, own)
    used = own >= 0
    P, N, O = pos[used], nor[used], own[used]
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    grp = np.array(group)
    mg = np.array([ids.get(swap(g), ids[g]) for g in gname])
    cls = np.array([cls_of(p) for p in parts])
    tc = cls[O]

    col, wsum, best = np.zeros((len(P), 3)), np.zeros(len(P)), np.zeros(len(P))
    symm = np.isin(tc, ['coat', 'under', 'trouser', 'wrap', 'boot', 'foot', 'furbase', 'bracer', 'sleeve', 'cuff', 'creamcuff', 'skin', 'ear', 'corset', 'face'])
    for v, b in vb.items():
        h, w = b['ib'].shape
        for mir in (0, 1):
            Q, M = P.copy(), N.copy()
            if mir:
                Q[:, 0] *= -1
                M[:, 0] *= -1
            px = project(Q, v, b['cx'], b['gr'], b['sg'])
            ix = np.clip((px[:, 0] * K).astype(int), 0, w - 1)
            iy = np.clip((px[:, 1] * K).astype(int), 0, h - 1)
            want = mg[grp[O]] if mir else grp[O]
            face = M @ VD[v]
            ok = (b['ib'][iy, ix] == want) & (Q @ VD[v] > b['zb'][iy, ix] - .012) & (face > .12)
            e = b['ed'][iy, ix]
            small = np.isin(tc, ['strap', 'corset', 'cord', 'grip', 'pauldron', 'cream', 'scabbard'])
            lo = np.where(small, 1.5, 4.0)
            edge = np.clip((e - lo) / 5, 0, 1)
            fd = b['fd'][iy // K, ix // K]
            wt = np.clip(face, 0, 1) ** 2 * np.clip(edge + .02, 0, 1) * np.clip((fd - 3) / 4, 0, 1) * ok * (e > lo)
            if mir:
                wt *= np.where(symm, .35, np.where((v == 'side') & (tc == 'denim'), .35, 0))
            if v == 'side':
                wt *= np.where(tc == 'face', np.clip((face - .42) * 2.5, 0, 1) * np.clip((.080 - P[:, 1]) / .012, 0, 1), 1)
                wt *= np.where((tc == 'sleeve') & (P[:, 2] > 1.22), 0, 1)
            if v == 'front':
                wt *= np.where(tc == 'face', 2.2 * np.clip((face - .38) / .30, 0, 1) * np.clip((.0665 - np.abs(P[:, 0])) / .016, 0, 1), np.where(tc == 'ear', .25, 1))
            c = bil(b['im'], px[:, 0], px[:, 1])
            fm = tc == 'face'
            # scarf, hair and skin pixels that spill over a misaligned edge
            red = c[:, 0] - c[:, 1]
            wt *= np.where(np.isin(tc, NOT_RED) & (red > .17), 0, 1)
            wt *= np.where((tc == 'face') & (red > .36) & (c[:, 1] < .33) & (np.abs(P[:, 2] - 1.396) > .014), 0, 1)
            # hair painted over the skin at the edge of the face, and backdrop showing past thin parts
            lum, chroma = c.mean(1), c.max(1) - c.min(1)
            side = (tc == 'face') & ((np.abs(P[:, 0]) > .0655) | (P[:, 2] > 1.505)) & ~((np.abs(P[:, 2] - 1.482) < .022) & (np.abs(P[:, 0]) < np.where(P[:, 2] > 1.478, .069, .0635)))
            wt *= np.where(side & ((red > .27) | (lum < .50)), 0, 1)
            brow = (tc == 'face') & (P[:, 2] > 1.508) & (np.abs(P[:, 0]) > np.interp(P[:, 2], [1.508, 1.525, 1.55], [.046, .030, .016]))
            wt *= np.where(brow, 0, 1)
            wt *= np.where((tc == 'coat') & (lum > .56), 0, 1)
            wt *= np.where((tc == 'skin') & (P[:, 2] > .828) & (P[:, 2] < 1) & (lum < .60), 0, 1)  # cuff over the hand
            wt *= np.where((tc == 'face') & (P[:, 1] < .035) & (red > .25), 0, 1)                    # hair behind the jaw
            wt *= np.where((tc == 'face') & (np.abs(P[:, 0]) < .015) & (lum > .86), 0, 1)          # painted glint on the nose
            wt *= np.where((tc == 'ear') & (lum < .24), 0, 1)
            wt *= np.where(np.isin(tc, LEATHER) & (chroma < np.where(np.isin(tc, ['coat', 'under']), .06, .10)) & (lum > .42), 0, 1)
            c[fm] = bil(b['face'], px[fm, 0], px[fm, 1])
            q = wt ** np.where(fm, 1.5, 3)
            col += c * q[:, None]
            wsum += q
            best = np.maximum(best, wt)
    seen = best > .03
    col[seen] /= wsum[seen, None]
    conf = np.clip((best - .03) / .15, 0, 1)
    # fade out towards everything that was rejected, so projection and fill meet softly
    sm0 = np.zeros((T, T), np.uint8)
    sm0[used] = best > .06
    sm0[~used] = 1
    conf *= np.clip(ndi.distance_transform_edt(sm0)[used] / np.where(tc == 'face', 30, 9), 0, 1)
    print('texels seen %.0f%%' % (seen.mean() * 100))

    img = np.zeros((T, T, 3), np.float32)
    sm = np.zeros((T, T), np.float32)
    img[used], sm[used] = col * seen[:, None], seen
    # colours of the unseen: smooth average of near seen texels of the same material + detail patch
    fillc = np.zeros_like(col)
    aver = cv2.GaussianBlur(img, (0, 0), 6) / np.maximum(cv2.GaussianBlur(sm, (0, 0), 6), 1e-3)[..., None]
    lowc = aver[used]
    for c in np.unique(tc):
        m = tc == c
        if c in SOLID:
            fillc[m] = np.array(SOLID[c]) / 255
            continue
        if c == 'tail':  # the sheet shows the scarf blown sideways, so only its cloth is taken from there
            pt = patch(vb, 'scarf')
            q = (P[m] * S).astype(int) % 512
            fillc[m] = np.median(pt.reshape(-1, 3), 0) * (1 + .4 * (noise_tile(pt)[q[:, 2], q[:, 0]] - 1))[:, None]
            continue
        base = m & seen & (best > .15)
        if base.sum() < 50:
            base = m & seen
        if c == 'skin' or c == 'ear':
            base = np.isin(tc, ['skin', 'face']) & seen & (P[:, 2] < 1.45) if base.sum() < 500 else base
        if base.sum() < 20:
            print('no source for', c)
            fillc[m] = .3
            continue
        bi = np.flatnonzero(base)
        bi = bi[np.random.RandomState(0).permutation(len(bi))[:20000]]
        med = np.median(lowc[bi], 0)
        d, j = cKDTree(P[bi]).query(P[m], k=24, workers=-1)
        wd = 1 / (d + .012) ** 2
        near = (lowc[bi][j] * wd[..., None]).sum(1) / wd.sum(1, keepdims=True)
        k = np.clip(d[:, :1] / .12, 0, .75)
        low = near * (1 - k) + med * k
        if c in PATCH:
            pt = patch(vb, c)
            tile = noise_tile(pt)
            n, q = np.abs(N[m]), P[m] * S
            uu = np.where(n[:, 0] > n[:, 1], q[:, 1], q[:, 0])
            t = tile[q[:, 2].astype(int) % 512, uu.astype(int) % 512][:, None]
            low = low * (1 + (t - 1) * (.35 if c in ('face', 'skin', 'ear') else 1))
        fillc[m] = low
    solid = np.isin(tc, list(SOLID))
    conf[solid | (tc == 'tail')] = 0
    out = col * conf[:, None] * seen[:, None] + fillc * (1 - conf * seen)[:, None]
    # metal keeps a little painted wear
    mt = solid & seen & (tc != 'lash')
    lum = col[mt].mean(1, keepdims=True)
    out[mt] = fillc[mt] * np.clip(.65 + lum / max(lum.mean(), .05) * .35, .5, 1.4) if mt.any() else out[mt]
    img[used] = np.clip(out, 0, 1)

    # soften baked light: pull large scale brightness of each island towards its material median
    lumi = img @ np.array([.3, .59, .11], np.float32)
    for c in np.unique(tc):
        if c == 'lash' or c in SOLID:
            continue
        if c == 'face':  # even out the painted light on the skin itself, leaving brows, eyes and lips alone
            m = np.zeros((T, T), bool)
            m[used] = tc == c
            red = img[..., 0] - img[..., 1]
            sk = (m & (lumi > .32) & (red < .34)).astype(np.float32)
            bl = cv2.GaussianBlur(img * sk[..., None], (0, 0), 38) / np.maximum(cv2.GaussianBlur(sk, (0, 0), 38), 1e-3)[..., None]
            med = np.median(img[sk > 0], 0)
            img[m] = np.clip(img[m] * np.clip((med / np.maximum(bl[m], .05)) ** .85, .7, 1.5), 0, 1)
            continue
        skin = c in ('face', 'skin', 'ear')
        m = np.zeros((T, T), bool)
        m[used] = tc == c
        mf = m.astype(np.float32)
        bl = cv2.GaussianBlur(lumi * mf, (0, 0), 34) / np.maximum(cv2.GaussianBlur(mf, (0, 0), 34), 1e-3)
        med = np.median(bl[m])
        gain = np.clip((med / np.maximum(bl, .02)) ** (.62 if skin else .55), .65, 1.7) * (1.0 if skin else 1.24 if c in ('denim', 'coat', 'sleeve', 'cuff', 'trouser', 'wrap') else 1.06)
        img[m] = np.clip(img[m] * gain[m][:, None], 0, 1)

    # the game's filmic tone curve darkens and saturates: ease both beforehand
    for i, p in enumerate(parts):
        s_, g_ = (.84, 1.20) if cls[i] in ('face', 'skin', 'ear') else (.86, 1.06)
        m = own == i
        l = img[m] @ np.array([.3, .59, .11], np.float32)
        img[m] = np.clip((l[:, None] + (img[m] - l[:, None]) * s_) * g_, 0, 1)

    # surface maps
    rough, metal, relief = np.full((T, T), .9, np.float32), np.zeros((T, T), np.float32), np.zeros((T, T), np.float32)
    for i, p in enumerate(parts):
        r, mm, rl = MAT.get(cls[i], (.9, 0, .5))
        m = own == i
        rough[m], metal[m], relief[m] = r, mm, rl
    lumi = img @ np.array([.3, .59, .11], np.float32)
    uf = used.astype(np.float32)
    loc = cv2.GaussianBlur(lumi * uf, (0, 0), 7) / np.maximum(cv2.GaussianBlur(uf, (0, 0), 7), 1e-3)
    height = np.where(used, np.clip((lumi - loc) / np.maximum(loc, .08), -.8, .8), 0) * relief
    rough = np.clip(rough - .10 * np.clip((lumi - loc) / np.maximum(loc, .08), -1, 1) * (rough < .7), .05, 1)
    # wet eyes
    fi = names.index('head')
    eye = np.zeros((T, T), np.float32)
    fp = parts[fi]
    et = raster.tris(fp.F)
    et = et[fp.eye[et].all(1)]
    tmp = np.full((T, T), -1)
    fill_uv(fp.uv, et, fp.V, fp.V, np.zeros(len(et), int), np.zeros((T, T, 3)), np.zeros((T, T, 3)), tmp)
    eye[tmp >= 0] = 1
    es = cv2.GaussianBlur(eye, (0, 0), 1.2)[..., None]
    img = np.clip(img * (1 + .20 * es), 0, 1)
    q = pos - [0, 0, 1.4672]
    iris = (eye > 0) * np.clip((.0112 - np.hypot(np.abs(q[..., 0]) - .0425, q[..., 2])) / .0015, 0, 1)
    img *= 1 - iris[..., None] * np.array([.20, .10, .19], np.float32)  # grey-green, as on the sheet
    rough = np.where(eye > 0, .12, rough)
    height = np.where(eye > 0, 0, height)

    # hair and fur strips
    hc, hh = strands(T, HAIR_H, 5, [(66, 24, 15), (106, 44, 28), (133, 63, 42), (156, 84, 58), (184, 114, 84)], [(30, .5), (130, .7), (420, 1.0), (1000, 1.0)], .17)
    img[:HAIR_H] = hc
    height[:HAIR_H] = np.clip(hh * .22, -.6, .6)
    rough[:HAIR_H] = .60
    fc, fh = strands(T, FUR_H, 6, [(92, 74, 58), (128, 108, 88), (152, 132, 110), (182, 163, 140)], [(60, 1.0), (240, 1.0), (700, .7)], .22)
    y = HAIR_H + 8
    img[y - 8:y] = fc[:1]
    img[y:y + FUR_H] = fc
    img[HAIR_H:HAIR_H + 4] = hc[-1:]
    height[y:y + FUR_H] = np.clip(fh * .2, -.6, .6)
    used = used.copy()
    used[:y + FUR_H] = True

    # padding
    idx = ndi.distance_transform_edt(~used, return_distances=False, return_indices=True)
    img, rough, metal, height = img[tuple(idx)], rough[tuple(idx)], metal[tuple(idx)], height[tuple(idx)]
    height = cv2.GaussianBlur(height.astype(np.float32), (0, 0), .7)
    gy, gx = np.gradient(height * 2.6)
    n = np.stack([-gx, gy, np.ones_like(gx)], 2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return dict(base=(np.clip(img, 0, 1) * 255).astype(np.uint8), normal=((n * .5 + .5) * 255).round().astype(np.uint8),
                orm=(np.stack([np.ones_like(rough), rough, metal], 2) * 255).round().astype(np.uint8))

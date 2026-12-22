"""python headbuild.py OUT_DIR [voxel]: the finished head on its own (skin, eyes, hair) as head.glb, for review."""
import io
import json
import os
import pickle
import struct
import sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def write_glb(path, meshes, materials, images):
    """meshes: V (x, forward, up), N, uv, F, color, mat."""
    buf, views, acc, nodes, ms = bytearray(), [], [], [], []

    def view(b, target=None):
        while len(buf) % 4:
            buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), **({'target': target} if target else {})})
        buf.extend(b)
        return len(views) - 1

    def add(a, typ, comp, target):
        d = {'bufferView': view(a.tobytes(), target), 'componentType': comp, 'count': len(a) if typ != 'SCALAR' else a.size, 'type': typ}
        if typ == 'VEC3' and comp == 5126:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d)
        return len(acc) - 1
    Y = lambda a: np.stack([a[:, 0], a[:, 2], a[:, 1]], 1).astype('<f4')
    for m in meshes:
        F = np.asarray(m['F'])[:, ::-1]                                   # the axis swap mirrors
        N = m['N'] / (np.linalg.norm(m['N'], axis=1, keepdims=True) + 1e-9)
        at = {'POSITION': add(Y(m['V']), 'VEC3', 5126, 34962), 'NORMAL': add(Y(N), 'VEC3', 5126, 34962), 'TEXCOORD_0': add(m['uv'].astype('<f4'), 'VEC2', 5126, 34962)}
        if m.get('color') is not None:
            at['COLOR_0'] = add(np.concatenate([m['color'], np.ones((len(m['V']), 1))], 1).astype('<f4'), 'VEC4', 5126, 34962)
        if m.get('T') is not None:                                        # across the strands, as Blender derives it from the uvs
            t = np.cross(m['T'], N); t = t / (np.linalg.norm(t, axis=1, keepdims=True) + 1e-9)
            at['TANGENT'] = add(np.concatenate([Y(t), np.ones((len(t), 1), '<f4')], 1).astype('<f4'), 'VEC4', 5126, 34962)
        ms.append({'primitives': [{'attributes': at, 'indices': add(F.astype('<u4').ravel(), 'SCALAR', 5125, 34963), 'material': m['mat']}]})
        nodes.append({'mesh': len(ms) - 1, 'name': m['name']})
    ims = []
    for im in images:
        b = io.BytesIO(); im.save(b, 'PNG')
        ims.append({'bufferView': view(b.getvalue()), 'mimeType': 'image/png'})
    while len(buf) % 4:
        buf.append(0)
    g = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': ms, 'materials': materials, 'accessors': acc, 'bufferViews': views,
         'buffers': [{'byteLength': len(buf)}], 'images': ims, 'textures': [{'source': i, 'sampler': 0} for i in range(len(ims))], 'samplers': [{'magFilter': 9729, 'minFilter': 9987}]}
    j = json.dumps(g).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + buf)


def grid_tris(G):
    n, m = G.shape[:2]
    i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]).ravel()
    F = np.concatenate([np.stack([i, i + 1, i + m + 1], 1), np.stack([i, i + m + 1, i + m], 1)])
    V = G.reshape(-1, 3)
    c = G.mean((0, 1)); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (fn * (V[F].mean(1) - c)).sum() < 0:
        F = F[:, ::-1]; fn = -fn
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    N = N.reshape(n, m, 3); N[:, 0] = N[:, -1] = N[:, 0] + N[:, -1]
    return V, F, N.reshape(-1, 3)


def game(out):
    """Lighter version for the game: head.pkl and its textures, read by rig.py."""
    import hairdo
    import locks
    import skin
    locks.LEAN = True
    parts, tex = skin.build(.0008, 15000)
    trims = hairdo.build()
    a8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    hc, ha, hn = locks.texture()
    for k, v in tex.items():
        Image.fromarray(v).save(f'{out}/skin_{k}.png')
    g = a8(hc)
    Image.fromarray(np.dstack([g, g, g, a8(ha)])).save(f'{out}/hair_base.png')
    Image.fromarray(a8(hn * .5 + .5)).save(f'{out}/hair_normal.png')
    hair = [dict(p, bone=b, color=locks.tint(p['b'], p['q'])) for b, p in locks.collect().items()]
    tr = []
    for c, b, G in trims:
        V, F, N = grid_tris(G)
        rgb = {'cord': (128, 92, 62), 'steel': (116, 106, 94), 'brass': (158, 122, 74)}[c]
        tr.append(dict(V=V, F=F, N=N, uv=np.zeros((len(V), 2)), bone=b, color=np.tile((np.array(rgb) / 255) ** 2.2, (len(V), 1))))
    pickle.dump(dict(skin=[dict(p, bone='skin' if i == 0 else 'head') for i, p in enumerate(parts)], hair=hair, trim=tr), open(f'{out}/head.pkl', 'wb'))
    print('hair', sum(len(p['F']) for p in hair), 'triangles')


if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    what = sys.argv[3] if len(sys.argv) > 3 else 'all'
    import hairdo
    import locks
    if what in ('all', 'skin') or not os.path.exists(f'{out}/skin.pkl'):
        import skin
        parts, tex = skin.build(float(sys.argv[2]) if len(sys.argv) > 2 else .0007)
        pickle.dump((parts, tex), open(f'{out}/skin.pkl', 'wb'))
    parts, tex = pickle.load(open(f'{out}/skin.pkl', 'rb'))
    if what in ('all', 'strands') or not os.path.exists(f'{out}/strands.pkl'):
        pickle.dump(locks.texture(), open(f'{out}/strands.pkl', 'wb'))
    hc, ha, hn = pickle.load(open(f'{out}/strands.pkl', 'rb'))
    trims = hairdo.build()
    hair = locks.collect()
    meshes = [dict(p, name=f'skin{i}', mat=0) for i, p in enumerate(parts)]
    for b, p in hair.items():
        meshes.append(dict(V=p['V'], F=p['F'], N=p['N'], T=p['T'], uv=p['uv'], color=locks.tint(p['b'], p['q']), mat=1, name='hair_' + b))
    for i, (c, b, G) in enumerate(trims):
        V, F, N = grid_tris(G)
        meshes.append(dict(V=V, F=F, N=N, uv=np.zeros((len(V), 2)), mat={'cord': 2, 'steel': 3, 'brass': 4}[c], name=f'trim{i}'))
    # what she wears round the neck, for context in the review picture only
    if os.path.exists(f'{out}/../out/parts.pkl'):
        for q in pickle.load(open(f'{out}/../out/parts.pkl', 'rb')):
            if q['cls'] in ('scarf', 'denim', 'pauldron', 'strap', 'cream') and q['V'][:, 2].max() > 1.15:
                F = np.asarray(q['F']); F = np.concatenate([F[:, [0, 1, 2]], F[F[:, 2] != F[:, 3]][:, [0, 2, 3]]])
                V = q['V']; fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
                for k in range(3):
                    np.add.at(N, F[:, k], fn)
                meshes.append(dict(V=V, F=F, N=N, uv=np.zeros((len(V), 2)), mat={'scarf': 5, 'denim': 6, 'cream': 8}.get(q['cls'], 7), name='x_' + q['name']))
    a8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    g = a8(np.clip(hc, 0, 1))
    imgs = [Image.fromarray(tex['base']), Image.fromarray(tex['normal']), Image.fromarray(tex['orm']), Image.fromarray(np.dstack([g, g, g, a8(ha)])), Image.fromarray(a8(hn * .5 + .5))]
    T = lambda i: {'index': i}
    flat = lambda c, r, m: {'pbrMetallicRoughness': {'baseColorFactor': [*[(v / 255) ** 2.2 for v in c], 1], 'roughnessFactor': r, 'metallicFactor': m}}
    mats = [{'name': 'skin', 'pbrMetallicRoughness': {'baseColorTexture': T(0), 'metallicRoughnessTexture': T(2)}, 'normalTexture': T(1)},
            {'name': 'hair', 'pbrMetallicRoughness': {'baseColorTexture': T(3), 'roughnessFactor': .68, 'metallicFactor': 0}, 'normalTexture': T(4), 'alphaMode': 'MASK', 'alphaCutoff': .36, 'doubleSided': True},
            flat((128, 92, 62), .7, 0), flat((116, 106, 94), .52, .5), flat((158, 122, 74), .48, .5),
            flat((140, 70, 58), .9, 0), flat((62, 80, 100), .9, 0), flat((110, 70, 50), .6, 0), flat((190, 170, 140), .9, 0)]
    write_glb(f'{out}/head.glb', meshes, mats, imgs)
    print({m['name']: len(m['F']) for m in meshes if len(m['F']) > 700})

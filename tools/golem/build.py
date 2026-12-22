"""python build.py meshy-golem.glb out.glb : prepares the animated golem from Meshy for the game.

Keeps the clips the game has a use for, gives them plain names, puts them on the ground, takes the travel
out of the walks, cuts the roar out of a long scene and sets his size. It prints the ground speed of his
steps and the moment and place of the ground slam; src/golem.js uses them. Only numpy is needed.
"""
import json
import struct
import sys
import numpy as np

SRC, OUT = sys.argv[1:3]
FPS = 30
HEIGHT = 3.2  # metres to the tip of the crown, about twice the hero
# our name: Meshy's name, how it is set on the ground, seconds to keep (None: all)
#   steps: loop, taken in place, lowest steps on the floor; first: by its first frame; low: by its lowest frame
CLIPS = {
    'idle': ('Short_Breathe_and_Look_Around', 'first', None), 'walk': ('Walking', 'steps', None),
    'run': ('Running', 'steps', None), 'roar': ('Shouting_Angrily', 'first', (.3, 3.9)),
    'slam': ('Charged_Ground_Slam', 'first', None),
    # not in play yet, for the fight
    'kick': ('Boxing_Guard_Right_Straight_Kick', 'first', None), 'cast': ('Charged_Spell_Cast_1', 'first', None),
    'fallback': ('Shot_and_Fall_Backward', 'first', None), 'fallfront': ('Shot_and_Fall_Forward', 'low', None),
    'rise': ('Arise', 'low', None)}

raw = open(SRC, 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + n])
blob = bytearray(raw[28 + n:])
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    assert 'byteStride' not in v
    o, w, t = v.get('byteOffset', 0) + a.get('byteOffset', 0), WIDTH[a['type']], np.dtype(KIND[a['componentType']])
    return np.frombuffer(bytes(blob[o:o + a['count'] * w * t.itemsize]), t).reshape(-1, w)


def add(arr, kind):
    while len(blob) % 4:
        blob.append(0)
    arr = np.asarray(arr, np.float32)
    g['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': arr.nbytes})
    blob.extend(arr.tobytes())
    a = {'bufferView': len(g['bufferViews']) - 1, 'componentType': 5126, 'count': len(arr), 'type': kind}
    if kind == 'SCALAR':
        a['min'], a['max'] = [float(arr.min())], [float(arr.max())]
    g['accessors'].append(a)
    return len(g['accessors']) - 1


# Quaternions are x, y, z, w in the last axis.
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def rot(q, v):
    u, w = q[..., :3], q[..., 3:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


nodes = g['nodes']
ID = {x['name'].replace('mixamorig:', ''): i for i, x in enumerate(nodes)}
parent = {c: i for i, x in enumerate(nodes) for c in x.get('children', [])}
order, todo = [], [i for i in range(len(nodes)) if i not in parent]
while todo:
    order.append(todo.pop(0))
    todo += nodes[order[-1]].get('children', [])
restT = np.array([x.get('translation', [0, 0, 0]) for x in nodes], float)
restR = np.array([x.get('rotation', [0, 0, 0, 1]) for x in nodes], float)
skin = g['skins'][0]
prim = g['meshes'][0]['primitives'][0]['attributes']
P, J, W = read(prim['POSITION']).astype(float), read(prim['JOINTS_0']).astype(int), read(prim['WEIGHTS_0']).astype(float)
IBM = read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
joints = np.array(skin['joints'])
ARMATURE = nodes[ID['Armature']]
UNIT = HEIGHT / P[:, 1].max() * ARMATURE['scale'][0]  # bones are in centimetres; this makes metres at his final size
ARMATURE['scale'] = [UNIT] * 3
hips = ID['Hips']


def clip(name, keep):
    a = next(x for x in g['animations'] if x['name'] == name)
    a0, a1 = keep or (0, max(read(s['input'])[-1, 0] for s in a['samplers']))
    t = np.linspace(a0, a1, round((a1 - a0) * FPS) + 1)
    T, R = np.repeat(restT[None], len(t), 0), np.repeat(restR[None], len(t), 0)
    for c in a['channels']:
        s, i, path = a['samplers'][c['sampler']], c['target']['node'], c['target']['path']
        k, v = read(s['input'])[:, 0].astype(float), read(s['output']).astype(float)
        assert s.get('interpolation', 'LINEAR') == 'LINEAR' and path != 'scale'
        if path == 'rotation':
            for j in range(1, len(v)):
                if v[j] @ v[j - 1] < 0:
                    v[j] *= -1
        q = np.stack([np.interp(t, k, x) for x in v.T], 1)
        if path == 'rotation':
            R[:, i] = q / np.linalg.norm(q, axis=1, keepdims=True)
        else:
            T[:, i] = q
    return T, R


def world(T, R):
    """Bone positions and turns in armature space (centimetres, y up, z forward)."""
    wT, wR = np.empty_like(T), np.empty_like(R)
    for i in order:
        p = parent.get(i)
        if p is None or p == ID['Armature']:
            wT[:, i], wR[:, i] = T[:, i], R[:, i]
        else:
            wT[:, i], wR[:, i] = wT[:, p] + rot(wR[:, p], T[:, i]), qmul(wR[:, p], R[:, i])
    return wT, wR


def skinned(T, R, ids):
    """Positions of these vertices in metres, for every frame."""
    wT, wR = world(T, R)
    out = np.zeros((len(wT), len(ids), 3))
    for k in range(4):
        j = J[ids, k]
        local = np.einsum('nij,nj->ni', IBM[j][:, :3, :3], P[ids]) + IBM[j][:, :3, 3]
        out += W[ids, k][None, :, None] * (rot(wR[:, joints[j]], np.repeat(local[None], len(wT), 0)) + wT[:, joints[j]])
    return out * UNIT


def part(*names):
    want = [list(joints).index(ID[x]) for x in names]
    return np.flatnonzero((W * np.isin(J, want)).sum(1) > .5)


SOLE = [part(s + 'Foot', s + 'ToeBase') for s in ('Left', 'Right')]
FIST = {s: part(s + 'Hand') for s in ('Left', 'Right')}
BODY = np.arange(0, len(P), 3)


def ground(T, R, how):
    low = skinned(T, R, BODY)[:, :, 1].min(1) / UNIT
    if how != 'steps':
        T[:, hips, 1] -= low[0] if how == 'first' else low.min()
        return
    # the run leaves the floor, so set the lowest steps on it and push up only the frames that would still sink
    low -= (base := np.percentile(low, 25))
    push = np.maximum(-low, 0)
    for _ in range(2):
        push = np.maximum(push, (np.roll(push, 1) + np.roll(push, -1)) / 2)
    T[:, hips, 1] += push - base


def pace(T, R):
    """Ground speed the steps are made for (m/s), and where in the loop each foot lands (0 to 1)."""
    p = [skinned(T, R, ids) for ids in SOLE]
    low = np.stack([x[:, :, 1].min(1) for x in p], 1)
    z = np.stack([x[:, :, 2].mean(1) for x in p], 1)
    v = -np.diff(z, axis=0) * FPS
    foot = low[:-1].argmin(1)
    v = v[np.arange(len(v)), foot][low[:-1].min(1) < .04]
    return np.median(v), v.std(), z[:-1, 0].argmax() / (len(z) - 1), z[:-1, 1].argmax() / (len(z) - 1)


clips = {}
for ours, (theirs, how, keep) in CLIPS.items():
    T, R = clip(theirs, keep)
    if how == 'steps':  # the game moves him: take out the travel, keep the sway
        for ax in (0, 2):
            T[:, hips, ax] -= np.linspace(T[0, hips, ax], T[-1, hips, ax], len(T))
            T[:, hips, ax] -= T[:, hips, ax].mean()
    else:
        T[:, hips, [0, 2]] -= T[0, hips, [0, 2]]
    ground(T, R, how)
    clips[ours] = T, R

g['animations'] = []
for name, (T, R) in clips.items():
    low = skinned(T, R, BODY)[:, :, 1].min(1)
    line = f'{name:10} {(len(T) - 1) / FPS:5.2f} s  lowest point {low.min():+.3f} to {low.max():+.3f} m'
    if CLIPS[name][1] == 'steps':
        line += '  pace %.2f m/s (spread %.2f), feet land at %.2f and %.2f' % pace(T, R)
    if name == 'slam':
        for s, ids in FIST.items():
            f = skinned(T, R, ids).mean(1)
            k = f[:, 1].argmin()
            line += f'\n           {s} fist lowest at {k / FPS:.2f} s, {np.round(f[k], 2)}, height by frame around it {np.round(f[max(k - 5, 0):k + 2, 1], 2)}'
    print(line)
    for j in range(1, len(R)):
        R[j] *= np.where((R[j] * R[j - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    time = add(np.arange(len(T))[:, None] / FPS, 'SCALAR')
    an = {'name': name, 'samplers': [{'input': time, 'output': add(T[:, hips], 'VEC3')}],
          'channels': [{'sampler': 0, 'target': {'node': hips, 'path': 'translation'}}]}
    for i in joints:
        an['channels'].append({'sampler': len(an['samplers']), 'target': {'node': int(i), 'path': 'rotation'}})
        an['samplers'].append({'input': time, 'output': add(R[:, i], 'VEC4')})
    g['animations'].append(an)

# Stone and ice: nothing on him is metal, and there is nothing around him to reflect.
m = g['materials'][0]
m['name'] = 'golem'
m['doubleSided'] = False
m['pbrMetallicRoughness']['metallicFactor'] = 0

g['buffers'] = [{'byteLength': len(blob)}]
head = json.dumps(g).encode()
head += b' ' * (-len(head) % 4)
blob.extend(b'\0' * (-len(blob) % 4))
with open(OUT, 'wb') as fh:
    fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head
             + struct.pack('<I4s', len(blob), b'BIN\0') + blob)

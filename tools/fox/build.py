"""python build.py meshy-fox.glb out.glb : prepares the animated fox from Meshy for the game.

Meshy's clips come from different animals, so they stand at different heights and places, and swinging
paws dip under the floor. This script puts every clip on the same spot, lifts those paws with a small
leg solver, joins the jump clips into one leap and gives the clips plain names. Only numpy is needed.
"""
import json
import struct
import sys
import numpy as np

SRC, OUT = sys.argv[1:3]
FPS = 30
EARS = 0.87  # height of the ear tips in metres when she stands
# our name: Meshy's name, how it is set on the ground (loop: by its steps, start: by its first frame)
CLIPS = {
    'idle': ('fox_mon_xiaohuli_01_idle', 'start'), 'stretch': ('fox_mon_xiaohuli_01_idle1', 'start'),
    'sniff': ('fox_mon_xiaohuli_01_xiuwen', 'start'), 'sit': ('fox_mon_xiaohuli_01_sit', 'start'),
    'alert': ('wolf_alert', 'start'), 'look': ('dog_idle1', 'start'), 'eat': ('dog_chigouliang', 'start'),
    'walk': ('fox_mon_xiaohuli_01_walk', 'loop'), 'trot': ('dog_walk', 'loop'),
    'run': ('fox_mon_xiaohuli_01_run', 'loop'), 'sprint': ('dog_run', 'loop'), 'attack': ('wolf_run_fight_forward', 'loop'),
    'dead': ('wolf_dead', 'start'), 'jumpstart': ('wolf_jump_start', None), 'jumploop': ('wolf_jump_loop', None)}
LEGS = [('rearUpr.L', 'rearLwr.L', 'rearHorselink.L', 'rearToe.L'), ('rearUpr.R', 'rearLwr.R', 'rearHorselink.R', 'rearToe.R'),
        ('clavicle.L', 'frontLwr.L', 'frontHorselink.L', 'frontToe.L'), ('clavicle.R', 'frontLwr.R', 'frontHorselink.R', 'frontToe.R')]

raw = open(SRC, 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + n])
blob = bytearray(raw[28 + n:])
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    t, w = np.dtype(KIND[a['componentType']]), WIDTH[a['type']]
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    step = v.get('byteStride') or t.itemsize * w
    b = np.lib.stride_tricks.as_strided(np.frombuffer(bytes(blob[o:o + step * (a['count'] - 1) + t.itemsize * w]) + b'\0' * step, np.uint8), (a['count'], t.itemsize * w), (step, 1))
    return np.ascontiguousarray(b).view(t).reshape(a['count'], w)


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


def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


inv = lambda q: q * [-1, -1, -1, 1]
turn_x = lambda a: np.stack([np.sin(a / 2), a * 0, a * 0, np.cos(a / 2)], -1)


def rot(q, v):
    u, w = q[..., :3], q[..., 3:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


nodes = g['nodes']
ID = {x.get('name'): i for i, x in enumerate(nodes)}
parent = {c: i for i, x in enumerate(nodes) for c in x.get('children', [])}
order = []
todo = [i for i in range(len(nodes)) if i not in parent]
while todo:
    i = todo.pop(0)
    order.append(i)
    todo += nodes[i].get('children', [])
restT = np.array([x.get('translation', [0, 0, 0]) for x in nodes], float)
restR = np.array([x.get('rotation', [0, 0, 0, 1]) for x in nodes], float)
skin = g['skins'][0]
prim = g['meshes'][0]['primitives'][0]['attributes']
P, J, W = read(prim['POSITION']).astype(float), read(prim['JOINTS_0']).astype(int), read(prim['WEIGHTS_0']).astype(float)
IBM = read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
joints = np.array(skin['joints'])


def clip(name):
    a = next(x for x in g['animations'] if x['name'] == name)
    end = max(read(s['input'])[-1, 0] for s in a['samplers'])
    m = max(2, round(end * FPS) + 1)
    t = np.linspace(0, end, m)
    T, R = np.repeat(restT[None], m, 0), np.repeat(restR[None], m, 0)
    for c in a['channels']:
        s = a['samplers'][c['sampler']]
        k, v = read(s['input'])[:, 0].astype(float), read(s['output']).astype(float)
        i, path = c['target']['node'], c['target']['path']
        assert s.get('interpolation', 'LINEAR') == 'LINEAR'
        if path == 'scale':
            assert abs(v - 1).max() < 1e-2, (name, nodes[i]['name'], abs(v - 1).max())
            continue
        if path == 'rotation':
            for j in range(1, len(v)):
                if v[j] @ v[j - 1] < 0:
                    v[j] *= -1
        q = np.stack([np.interp(t, k, x) for x in v.T], 1)
        if path == 'rotation':
            R[:, i] = q / np.linalg.norm(q, axis=1, keepdims=True)
        else:
            T[:, i] = q
    return t, T, R


def world(T, R):
    wT, wR = np.empty_like(T), np.empty_like(R)
    for i in order:
        p = parent.get(i)
        if p is None:
            wT[:, i], wR[:, i] = T[:, i], R[:, i]
        else:
            wT[:, i], wR[:, i] = wT[:, p] + rot(wR[:, p], T[:, i]), qmul(wR[:, p], R[:, i])
    return wT, wR


def skinned(wT, wR, ids):
    out = np.zeros((len(wT), len(ids), 3))
    for k in range(J.shape[1]):
        j = J[ids, k]
        local = np.einsum('nij,nj->ni', IBM[j][:, :3, :3], P[ids]) + IBM[j][:, :3, 3]
        out += W[ids, k][None, :, None] * (rot(wR[:, joints[j]], np.repeat(local[None], len(wT), 0)) + wT[:, joints[j]])
    return out


def bound_to(name, least=.5):
    j = list(joints).index(ID[name])
    return np.flatnonzero((W * (J == j)).sum(1) > least)


PAW = {l[3]: bound_to(l[3]) for l in LEGS}
HEAD = bound_to('head')
hips = ID['hips']


def shift(T, R, d):
    """Moves the whole body by d (model space)."""
    _, wR = world(T, R)
    T[:, hips] += rot(inv(wR[:, parent[hips]]), np.broadcast_to(d, (len(T), 3)))


def soles(T, R):
    w = world(T, R)
    paws = [skinned(*w, PAW[l[3]]) for l in LEGS]
    return np.stack([p[:, :, 1].min(1) for p in paws], 1), np.stack([p[:, :, 2].mean(1) for p in paws], 1)


def lift_paws(T, R, name):
    """Bends the legs until no paw is under the floor, keeping each paw where it is along the body."""
    low0 = soles(T, R)[0].min()
    for _ in range(6):
        low, _z = soles(T, R)
        if low.min() > -.002:
            break
        for l, leg in enumerate(LEGS):
            need = np.maximum(0, -low[:, l])
            if need.max() < .002:
                continue
            need = np.maximum(need, np.convolve(np.pad(need, 1, mode='wrap' if name in LOOPS else 'edge'), [.25, .5, .25], 'valid'))
            wT, wR = world(T, R)
            toe = wT[:, ID[leg[3]]]
            piv = [wT[:, ID[b]] for b in leg[:3]]
            # a turn a about x moves the toe by a * (-(z - pz)) in y and a * (y - py) in z
            A = np.stack([np.stack([-(toe[:, 2] - p[:, 2]) for p in piv], 1), np.stack([toe[:, 1] - p[:, 1] for p in piv], 1)], 1)
            M = A @ A.transpose(0, 2, 1) + 2e-4 * np.eye(2)
            a = np.einsum('fij,fj->fi', A.transpose(0, 2, 1), np.linalg.solve(M, np.stack([need, need * 0], 1)[..., None])[..., 0])
            a = np.clip(a, -.5, .5)
            for k, b in enumerate(leg[:3]):
                wR = world(T, R)[1]
                q = qmul(qmul(inv(wR[:, parent[ID[b]]]), turn_x(a[:, k])), wR[:, parent[ID[b]]])
                R[:, ID[b]] = qmul(q, R[:, ID[b]])
            wR = world(T, R)[1]                       # the paw keeps its own direction
            q = qmul(qmul(inv(wR[:, parent[ID[leg[3]]]]), turn_x(-a.sum(1))), wR[:, parent[ID[leg[3]]]])
            R[:, ID[leg[3]]] = qmul(q, R[:, ID[leg[3]]])
    return low0, soles(T, R)[0].min()


LOOPS = {k for k, v in CLIPS.items() if v[1] == 'loop'} | {'idle', 'sit'}
done = {}
for name, (src, how) in CLIPS.items():
    t, T, R = clip(src)
    low, z = soles(T, R)
    if how == 'loop':
        floor = np.median(np.sort(low, 1)[:, :2]) if name in ('walk', 'trot') else np.percentile(low.min(1), 35)
        if name in ('walk', 'trot'):                  # a planted paw moves backwards; use only those
            v = np.gradient(z, t, axis=0)
            floor = np.median(low[v < 0])
        centre = z.mean()
    else:
        floor, centre = low[0].min() if name == 'sit' else low[0].mean(), z[0].mean()
    if name.startswith('jump'):
        wT, wR = world(T, R)
        start = done['idle'][1]
        h = world(start, done['idle'][2])[0][0, hips]
        # the game moves her through the air, the clip only poses her
        d = h[None] - wT[:, hips]
        T[:, hips] += rot(inv(wR[:, parent[hips]]), d)
    else:
        shift(T, R, np.array([0, -floor, -centre]))
        if name != 'dead':
            a, b = lift_paws(T, R, name)
            print(f'{name:9} lowest paw {a * 100:.1f} -> {b * 100:.1f} (hundredths)')
    done[name] = (t, T, R)

# leap: the start of the jump, then the airborne pose until she lands (1 s, src/transform.js)
t0, T0, R0 = done.pop('jumpstart')
t1, T1, R1 = done.pop('jumploop')
m = FPS + 1
t = np.linspace(0, 1, m)


def sample(tt, A, x, quat):
    f = np.clip(x / tt[-1], 0, 1) * (len(tt) - 1)
    i = int(min(f, len(tt) - 2))
    a, b = A[i], A[i + 1]
    if quat:
        b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    v = a + (b - a) * (f - i)
    return v / np.linalg.norm(v, axis=-1, keepdims=True) if quat else v


T, R = np.empty((m,) + T0.shape[1:]), np.empty((m,) + R0.shape[1:])
for f, x in enumerate(t):
    k = np.clip((x - .20) / .25, 0, 1)
    k = k * k * (3 - 2 * k)
    a, b = sample(t0, T0, x, False), sample(t1, T1, x % t1[-1], False)
    T[f] = a + (b - a) * k
    a, b = sample(t0, R0, x, True), sample(t1, R1, x % t1[-1], True)
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    q = a + (b - a) * k
    R[f] = q / np.linalg.norm(q, axis=-1, keepdims=True)
done['leap'] = (t, T, R)

w = world(*done['idle'][1:])
ears = skinned(*w, HEAD)[:, :, 1].max()
s = EARS / ears
for name in ('walk', 'trot', 'run', 'sprint', 'attack'):
    t, T, R = done[name]
    low, z = soles(T, R)
    v = np.gradient(z, t, axis=0)
    on = (low < .012) & (v < 0)
    print(f'{name:9} {t[-1]:.2f} s, planted paws move at {-np.median(v[on]) * s:.2f} m/s')

g['animations'] = []
for name, (t, T, R) in done.items():
    a = {'name': name, 'channels': [], 'samplers': []}
    ti = add(t[:, None], 'SCALAR')
    for i in joints:
        for path, X, rest, kind in (('translation', T, restT, 'VEC3'), ('rotation', R, restR, 'VEC4')):
            x = X[:, i]
            if path == 'rotation':
                x = x.copy()
                for j in range(1, len(x)):
                    if x[j] @ x[j - 1] < 0:
                        x[j] *= -1
            # every clip carries the same tracks, so blending never falls back on a stale pose
            if path == 'translation' and i != hips and all(abs(d[1][:, i] - rest[i]).max() < 1e-4 for d in done.values()):
                continue
            a['samplers'].append({'input': ti, 'output': add(x, kind), 'interpolation': 'LINEAR'})
            a['channels'].append({'sampler': len(a['samplers']) - 1, 'target': {'node': int(i), 'path': path}})
    g['animations'].append(a)

# one node above everything sets the size
sc = g['scenes'][g.get('scene', 0)]
nodes.append({'name': 'Fox', 'scale': [s] * 3, 'children': sc['nodes']})
sc['nodes'] = [len(nodes) - 1]
g['materials'][0]['doubleSided'] = False
g['materials'][0]['name'] = 'Fox'
g['buffers'][0]['byteLength'] = len(blob)
j = json.dumps(g).encode()
j += b' ' * (-len(j) % 4)
blob += b'\0' * (-len(blob) % 4)
open(OUT, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob)
print('scale', round(s, 3))

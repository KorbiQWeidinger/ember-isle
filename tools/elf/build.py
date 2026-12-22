"""python build.py emberleaf-wanderer.glb extras/ out.glb : prepares the animated elf from Meshy for the game.

Her download has walk and run but no standing idle and no leap. This script makes both out of poses in
the clips she does have (mostly the start, take-off and landing of the backflip), puts every clip on the
ground, gives them plain names and sets her size. The extras are single animations made for her later
through Meshy's API, on a simpler skeleton of its own; they are moved onto this one. Only numpy is needed.
"""
import json
import struct
import sys
from pathlib import Path
import numpy as np

SRC, EXTRAS, OUT = sys.argv[1:4]
FPS = 30
HEIGHT = 1.65  # metres, to the top of her hair
# our name: Meshy's name, how it is set on the ground
#   steps: loop, lowest point of every frame on the floor or above; first: by its first frame; low: by its lowest frame
CLIPS = {
    'walk': ('Walking', 'steps'), 'run': ('Running', 'steps'), 'backstep': ('BackLeft_run_inplace', 'steps'),
    'sneakright': ('Cautious_Crouch_Walk_Right_inplace', 'steps'), 'backflip': ('Backflip', 'first'),
    'block': ('Block1', 'first'), 'guard': ('Block5', 'first'), 'cheer': ('Clapping_Run', 'first'), 'pushup': ('push_up', 'low'),
    'rise': ('Arise', 'low'), 'knockback': ('BeHit_FlyUp_inplace', 'low'), 'dead': ('Dead', 'first'), 'fall': ('Fall3', 'low'),
    'climbup': ('climbing_up_wall', None), 'climbdown': ('climbing_down_wall', None), 'rope': ('Climb_Up_Rope', None),
    'ladder': ('Fast_Ladder_Climb', None), 'climbleft': ('Climb_Left_with_Both_Limbs', None),
    'climbright': ('Climb_Right_with_Both_Limbs_inplace', None)}


def load(path):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20:20 + n]), bytearray(raw[28 + n:])


g, blob = load(SRC)
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(i, g=g, blob=blob):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    assert 'byteStride' not in v
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    w = WIDTH[a['type']]
    return np.frombuffer(bytes(blob[o:o + a['count'] * w * np.dtype(KIND[a['componentType']]).itemsize]), KIND[a['componentType']]).reshape(-1, w)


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


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def about(axis, angle):
    """Turn about 'x' (her left), 'y' (up) or 'z' (forward), one angle in radians per frame."""
    q = np.zeros((len(angle), 4))
    q[:, 'xyz'.index(axis)], q[:, 3] = np.sin(angle / 2), np.cos(angle / 2)
    return q


def between(a, b):
    """Shortest turn that takes direction a to direction b."""
    a, b = unit(a), unit(b)
    return unit(np.concatenate([np.cross(a, b), 1 + (a * b).sum(-1, keepdims=True)], -1))


def slerp(a, b, k):
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    return unit(a + (b - a) * k)  # normalised lerp: close enough for these small steps


inv = lambda q: q * [-1, -1, -1, 1]
nodes = g['nodes']
ID = {x['name'].replace('mixamorig:', ''): i for i, x in enumerate(nodes)}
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
hips = ID['Hips']
ROOT = parent[hips]
UNIT = HEIGHT / P[:, 1].max() * nodes[ROOT].get('scale', [1])[0]  # one bone unit in metres at her final size
nodes[ROOT]['scale'] = [UNIT] * 3


def clip(name):
    a = next(x for x in g['animations'] if x['name'] == name)
    end = max(read(s['input'])[-1, 0] for s in a['samplers'])
    t = np.linspace(0, end, round(end * FPS) + 1)
    T, R = np.repeat(restT[None], len(t), 0), np.repeat(restR[None], len(t), 0)
    for c in a['channels']:
        s, i, path = a['samplers'][c['sampler']], c['target']['node'], c['target']['path']
        k, v = read(s['input'])[:, 0].astype(float), read(s['output']).astype(float)
        assert s.get('interpolation', 'LINEAR') == 'LINEAR'
        if path == 'scale':
            assert abs(v - 1).max() < .01, (name, nodes[i]['name'])
            continue
        if path == 'rotation':
            for j in range(1, len(v)):
                if v[j] @ v[j - 1] < 0:
                    v[j] *= -1
        q = np.stack([np.interp(t, k, x) for x in v.T], 1)
        (R if path == 'rotation' else T)[:, i] = unit(q) if path == 'rotation' else q
    return T, R


def world(T, R):
    """Bone positions and turns in armature space (y up, z forward)."""
    wT, wR = np.empty_like(T), np.empty_like(R)
    for i in order:
        p = parent.get(i)
        if p is None or p == ROOT:
            wT[:, i], wR[:, i] = T[:, i], R[:, i]
        else:
            wT[:, i], wR[:, i] = wT[:, p] + rot(wR[:, p], T[:, i]), qmul(wR[:, p], R[:, i])
    return wT, wR


def skinned(w, ids):
    wT, wR = w
    out = np.zeros((len(wT), len(ids), 3))
    for k in range(4):
        j = J[ids, k]
        local = np.einsum('nij,nj->ni', IBM[j][:, :3, :3], P[ids]) + IBM[j][:, :3, 3]
        out += W[ids, k][None, :, None] * (rot(wR[:, joints[j]], np.repeat(local[None], len(wT), 0)) + wT[:, joints[j]])
    return out


def part(*names):
    want = [list(joints).index(ID[x]) for x in names]
    return np.flatnonzero((W * np.isin(J, want)).sum(1) > .5)


SOLE = {s: part(s + 'Foot', s + 'ToeBase') for s in ('Left', 'Right')}
BODY = np.arange(0, len(P), 3)


def turn(R, bone, q):
    """Turns a bone, and all that hangs on it, by q given in armature space."""
    wR = world(np.repeat(restT[None], len(R), 0), R)[1]
    up = wR[:, parent[ID[bone]]] if bone != 'Hips' else np.tile([0, 0, 0, 1.], (len(R), 1))
    R[:, ID[bone]] = unit(qmul(qmul(qmul(inv(up), q), up), R[:, ID[bone]]))


def plant(T, R, side, ankle, foot):
    """Bends one leg so that its ankle and foot are exactly there, knee staying in its plane."""
    a, b, c = (ID[side + x] for x in ('UpLeg', 'Leg', 'Foot'))
    for _ in range(2):  # the second pass removes the rest of the error
        wT, _r = world(T, R)
        A, B, C = wT[:, a], wT[:, b], wT[:, c]
        l1, l2 = np.linalg.norm(B - A, axis=1), np.linalg.norm(C - B, axis=1)
        d = np.minimum(np.linalg.norm(ankle - A, axis=1), (l1 + l2) * .999)
        now = np.arccos(np.clip((unit(A - B) * unit(C - B)).sum(1), -1, 1))
        want = np.arccos(np.clip((l1 ** 2 + l2 ** 2 - d ** 2) / (2 * l1 * l2), -1, 1))
        h = unit(np.cross(A - B, C - B)) * np.sin((want - now) / 2)[:, None]
        turn(R, side + 'Leg', np.concatenate([h, np.cos((want - now) / 2)[:, None]], 1))
        wT, _r = world(T, R)
        turn(R, side + 'UpLeg', between(wT[:, c] - A, ankle - A))
    wR = world(T, R)[1]
    R[:, c] = unit(qmul(inv(wR[:, b]), foot))


def ground(T, R, how):
    low = skinned(world(T, R), BODY)[:, :, 1].min(1)
    if how == 'steps':
        # runs leave the floor, so only push frames up that would sink, after setting the lowest steps on it
        T[:, hips, 1] -= np.percentile(low, 25)
        low = low - np.percentile(low, 25)
        push = np.maximum(-low, 0)
        for _ in range(2):
            push = np.maximum(push, (np.roll(push, 1) + np.roll(push, -1)) / 2)
        T[:, hips, 1] += push
    elif how:
        T[:, hips, 1] -= low[0] if how == 'first' else low.min()


def pace(T, R):
    """Ground speed the steps are made for, in m/s: how fast the foot on the floor moves back.
    Also where in the loop the left foot lands (0 to 1)."""
    w = world(T, R)
    p = [skinned(w, ids) * UNIT for ids in SOLE.values()]
    low = np.stack([x[:, :, 1].min(1) for x in p], 1)
    z = np.stack([x[:, :, 2].mean(1) for x in p], 1)
    v = -np.diff(z, axis=0) * FPS
    foot = low[:-1].argmin(1)
    v = v[np.arange(len(v)), foot][low[:-1].min(1) < .03]
    return np.median(v), v.std(), z[:-1, 0].argmax() / (len(z) - 1)


# Bones of the extras' skeleton: its name -> ours. It counts the spine from the top and has no fingers.
THEIRS = {'Hips': 'Hips', 'Spine02': 'Spine', 'Spine01': 'Spine1', 'Spine': 'Spine2', 'neck': 'Neck', 'Head': 'Head',
          **{s + x: s + x for s in ('Left', 'Right') for x in
             ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase')}}


def quat(m):
    """Rotation of a 3x3 matrix, whatever its scale."""
    u, _, v = np.linalg.svd(m)
    m = u @ v
    w = np.linalg.eigh(np.array([
        [m[0, 0] - m[1, 1] - m[2, 2], m[1, 0] + m[0, 1], m[2, 0] + m[0, 2], m[2, 1] - m[1, 2]],
        [m[1, 0] + m[0, 1], m[1, 1] - m[0, 0] - m[2, 2], m[2, 1] + m[1, 2], m[0, 2] - m[2, 0]],
        [m[2, 0] + m[0, 2], m[2, 1] + m[1, 2], m[2, 2] - m[0, 0] - m[1, 1], m[1, 0] - m[0, 1]],
        [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], m[0, 0] + m[1, 1] + m[2, 2]]]))[1][:, -1]
    return w


def binding(s, ibm):
    """Position and turn of every joint in the pose the body was modelled in."""
    m = np.linalg.inv(ibm)
    return {j: (m[k, :3, 3], quat(m[k, :3, :3])) for k, j in enumerate(s['joints'])}


BIND = binding(skin, IBM)


def borrow(path, fingers):
    """An extra's movement on our skeleton. Both skeletons were fitted to the same body in the same pose, so
    every bone turns away from that pose by the same amount. `fingers` is a pose (R) to take the fingers from."""
    g2, blob2 = load(path)
    names = [x['name'] for x in g2['nodes']]
    up = {c: i for i, x in enumerate(g2['nodes']) for c in x.get('children', [])}
    s2 = g2['skins'][0]
    bind = binding(s2, read(s2['inverseBindMatrices'], g2, blob2).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float))
    a = max(g2['animations'], key=lambda a: len(a['channels']))
    end = max(read(s['input'], g2, blob2)[-1, 0] for s in a['samplers'])
    t = np.linspace(0, end, round(end * FPS) + 1)
    T2 = {i: np.tile(np.array(x.get('translation', [0, 0, 0]), float), (len(t), 1)) for i, x in enumerate(g2['nodes'])}
    R2 = {i: np.tile(np.array(x.get('rotation', [0, 0, 0, 1]), float), (len(t), 1)) for i, x in enumerate(g2['nodes'])}
    for c in a['channels']:
        s, path_ = a['samplers'][c['sampler']], c['target']['path']
        if path_ == 'scale':
            continue
        k, v = read(s['input'], g2, blob2)[:, 0].astype(float), read(s['output'], g2, blob2).astype(float)
        if path_ == 'rotation':
            for j in range(1, len(v)):
                if v[j] @ v[j - 1] < 0:
                    v[j] *= -1
        q = np.stack([np.interp(t, k, x) for x in v.T], 1)
        (R2 if path_ == 'rotation' else T2)[c['target']['node']] = unit(q) if path_ == 'rotation' else q

    def turned(i):
        return R2[i] if names[up[i]] == 'Armature' else qmul(turned(up[i]), R2[i])

    T, R = np.repeat(restT[None], len(t), 0), np.repeat(fingers[None], len(t), 0)
    want = {ID[ours]: qmul(qmul(turned(i), inv(bind[i][1])), BIND[ID[ours]][1])
            for i, ours in ((names.index(k), v) for k, v in THEIRS.items())}
    for i in order:
        if i in want:
            R[:, i] = want[i] if i == hips else unit(qmul(inv(want[parent[i]]), want[i]))
    i = names.index('Hips')
    size = body_height(g2, blob2) / P[:, 1].max()
    T[:, hips] = BIND[hips][0] + (T2[i] * g2['nodes'][up[i]]['scale'][0] - bind[i][0]) / size
    return T, R


def body_height(g2, blob2):
    return read(g2['meshes'][0]['primitives'][0]['attributes']['POSITION'], g2, blob2)[:, 1].max()


smooth = lambda x, a, b: (lambda k: k * k * (3 - 2 * k))(np.clip((x - a) / (b - a), 0, 1))
clips = {}
for ours, (theirs, how) in CLIPS.items():
    T, R = clip(theirs)
    if how == 'steps':
        # the game moves her: take out any travel, keep the sway
        for ax in (0, 2):
            T[:, hips, ax] -= np.linspace(T[0, hips, ax], T[-1, hips, ax], len(T)) - 0
            T[:, hips, ax] -= T[:, hips, ax].mean()
    elif how:
        T[:, hips, [0, 2]] -= T[0, hips, [0, 2]]
    ground(T, R, how)
    clips[ours] = T, R

flipT, flipR = clips['backflip']


def flip(at):
    """Poses of the backflip at these times (seconds)."""
    f = np.clip(np.asarray(at) * FPS, 0, len(flipT) - 1.001)
    i, k = f.astype(int), (f % 1)[:, None, None]
    return flipT[i] * (1 - k) + flipT[i + 1] * k, slerp(flipR[i], flipR[i + 1], k)


def idle(seconds=8):
    """Stands relaxed: breathes, shifts her weight and looks around, both feet staying where they are."""
    n = seconds * FPS + 1
    T, R = flip(np.zeros(n))
    a = np.linspace(0, 2 * np.pi, n)
    wT, wR = world(T, R)
    feet = {s: (wT[:, ID[s + 'Foot']].copy(), wR[:, ID[s + 'Foot']].copy()) for s in SOLE}
    breath, sway = np.sin(a * 2), np.sin(a)
    T[:, hips] += np.stack([.0135 * sway, -.0085 + .003 * breath, .004 * np.cos(a)], 1) / UNIT
    turn(R, 'Hips', about('z', -.012 * sway))
    turn(R, 'Spine', about('x', -.05 - .012 * breath))
    turn(R, 'Spine1', about('z', .014 * sway))
    turn(R, 'Spine2', about('x', -.02 - .018 * breath))
    look = .30 * np.sin(a) ** 3
    turn(R, 'Neck', qmul(about('y', IDLE_YAW / 2 + look * .4), about('x', np.full(n, IDLE_NOD / 2))))
    turn(R, 'Head', qmul(about('y', IDLE_YAW / 2 + look * .6), about('x', IDLE_NOD / 2 + .02 * np.sin(a + 1))))
    for s, m in (('Left', 1), ('Right', -1)):
        turn(R, s + 'Shoulder', about('z', m * .012 * breath))
        turn(R, s + 'Arm', about('x', .02 * np.sin(a + m)))
        plant(T, R, s, *feet[s])
    return T, R


IDLE_YAW, IDLE_NOD = 0., 0.
head = world(*flip([0]))[1][0, ID['Head']]
f = rot(qmul(head, inv(world(*[x[:1] for x in clips['walk']])[1][0, ID['Head']])), np.array([0, 0, 1.]))
IDLE_YAW, IDLE_NOD = -np.arctan2(f[0], f[2]) * .9, np.arcsin(f[1]) * .9
print('idle: head turned by', np.degrees([IDLE_YAW, IDLE_NOD]).round(1))


def stride(n, sweep):
    """Her longest running stride, arms thrown forward as in the take-off. `sweep` (frames) keeps it moving."""
    T, R = clips['run']
    w = world(T, R)[0]
    mid = np.argmax(np.abs(w[:, ID['LeftFoot'], 2] - w[:, ID['RightFoot'], 2]))
    at = (mid + sweep) % (len(T) - 1)
    i, k = at.astype(int), (at % 1)[:, None, None]
    flT, flR = np.repeat(T[[mid]], n, 0), slerp(R[i], R[i + 1], k)
    arms = [ID[s + x] for s in SOLE for x in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]
    flR[:, arms] = slerp(flR[:, arms], np.repeat(flip([.60])[1][:, arms], n, 0), .6)
    return flT, flR


def leap(seconds=1.0):
    """Crouch, spring, stretched flight, landing. In place and without height: src/transform.js moves her."""
    n = round(seconds * FPS) + 1
    t = np.linspace(0, seconds, n)
    upT, upR = flip(np.interp(t, [0, .14, .34], [.14, .36, .62]))
    dnT, dnR = flip(np.interp(t, [.66, .80, 1], [1.33, 1.43, 1.80]))
    flT, flR = stride(n, np.interp(t, [.25, .75], [-1.5, 1.5]))
    # take-off leans back for the flip: bring it upright
    turn(upR, 'Hips', about('x', .45 * smooth(t, .18, .34)))
    a, b = (smooth(t, .20, .36)[:, None, None], smooth(t, .58, .76)[:, None, None])
    T = (upT * (1 - a) + flT * a) * (1 - b) + dnT * b
    R = slerp(slerp(upR, flR, a), dnR, b)
    down = .5 * (smooth(t, 0, .1) * (1 - smooth(t, .2, .32)) + smooth(t, .62, .76) * (1 - .5 * smooth(t, .85, 1)))
    turn(R, 'Neck', about('x', -.5 * down))  # she looks where she is going, not at her feet
    turn(R, 'Head', about('x', -.6 * down))
    T[:, hips, [0, 2]] = 0
    T[:, hips, 1] -= np.minimum(skinned(world(T, R), BODY)[:, :, 1].min(1), 0)
    return T, R


def jump(air=.7, seconds=1.3):
    """A jump in place: in the air until `air`, then the landing. src/main.js moves her up and down."""
    n = round(seconds * FPS) + 1
    t = np.linspace(0, seconds, n)
    upT, upR = flip(np.interp(t, [0, .16], [.52, .64]))
    flT, flR = stride(n, np.interp(t, [0, .5], [-1.5, 1.5]))
    downT, downR = flip(np.interp(t, [air, air + .1, seconds], [1.36, 1.43, 2.1]))
    standT, standR = flip(np.zeros(n))
    turn(upR, 'Hips', about('x', .45 * smooth(t, 0, .16)))
    # she stretches down for the floor before she touches it
    k = (.55 * (1 - smooth(t, air - .02, air + .08)))[:, None, None]
    downT, downR = downT * (1 - k) + standT * k, slerp(downR, standR, k)
    a, b = smooth(t, .04, .22)[:, None, None], smooth(t, .38, air - .04)[:, None, None]
    T = (upT * (1 - a) + flT * a) * (1 - b) + downT * b
    R = slerp(slerp(upR, flR, a), downR, b)
    down = smooth(t, .42, air) * (1 - .6 * smooth(t, air + .1, seconds))
    turn(R, 'Neck', about('x', -.22 * down))
    turn(R, 'Head', about('x', -.28 * down))
    T[:, hips, [0, 2]] = 0
    low = skinned(world(T, R), BODY)[:, :, 1].min(1)
    T[:, hips, 1] -= np.where(t < air, np.minimum(low, 0), low)
    return T, R


clips['idle'], clips['leap'], clips['runjump'] = idle(), leap(), jump()

AIR = .7
relaxed, fist = clips['idle'][1][0], clips['guard'][1][0]
for ours, file, fingers in (('look', 'idle', relaxed), ('jump', 'regular-jump', relaxed),
                            ('combo', 'triple-combo-attack', fist), ('slash', 'right-hand-sword-slash', fist)):
    T, R = borrow(Path(EXTRAS) / (file + '.glb'), fingers)
    if ours == 'jump':
        # In the air for .7 s, then the landing; without height, because src/main.js moves her up and down.
        f = np.interp(np.arange(round(1.35 * FPS) + 1) / FPS, [0, AIR, 1.35], [.53, 1.13, 1.88]) * FPS
        i, k = np.minimum(f.astype(int), len(T) - 2), (f % 1)[:, None, None]
        T, R = T[i] * (1 - k) + T[i + 1] * k, slerp(R[i], R[i + 1], k)
        T[:, hips, 1] -= skinned(world(T, R), BODY)[:, :, 1].min(1)
        n = round(AIR * FPS)
        T[:n, hips, 1] = np.linspace(T[0, hips, 1], T[n, hips, 1], n, endpoint=False)
    # The game moves her: say how far the clip would, and take it out.
    path = (T[:, hips][:, [0, 2]] - T[0, hips, [0, 2]]) * UNIT
    print(f'{ours} travels (seconds: left, forward in m)', {round(j / FPS, 2): tuple(path[j].round(2).tolist()) for j in range(0, len(T), 8)})
    T[:, hips, [0, 2]] = 0
    ground(T, R, None if ours == 'jump' else 'steps')
    clips[ours] = T, R


g['animations'] = []
for name in ['idle', 'look', 'walk', 'run', 'leap', 'jump', 'runjump', 'combo', 'slash', *[k for k in CLIPS if k not in ('walk', 'run')]]:
    T, R = clips[name]
    low = skinned(world(T, R), BODY)[:, :, 1].min(1) * UNIT
    line = f'{name:10} {(len(T) - 1) / FPS:5.2f} s  lowest point {low.min():+.3f} to {low.max():+.3f} m'
    if CLIPS.get(name, (0, 0))[1] == 'steps':
        line += '  pace %.2f m/s (spread %.2f), left foot lands at %.2f' % pace(T, R)
        line += f'  loop gap {np.degrees(2 * np.arccos(np.clip(abs((R[0] * R[-1]).sum(-1)), 0, 1))).max():.1f} deg'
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

# Cloth, leather and skin: nothing here is bare metal, and there is nothing around her to reflect.
m = g['materials'][0]
m['name'] = 'elf'
m['pbrMetallicRoughness']['metallicFactor'] = 0

g['buffers'] = [{'byteLength': len(blob)}]
head = json.dumps(g).encode()
head += b' ' * (-len(head) % 4)
blob.extend(b'\0' * (-len(blob) % 4))
with open(OUT, 'wb') as fh:
    fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head
             + struct.pack('<I4s', len(blob), b'BIN\0') + blob)

"""python rig.py OUT_DIR hero.glb : skeleton, weights, clips and GLB export with Blender (bpy)."""
import math
import os
import pickle
import sys
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

SRC, GLB = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motion import clips  # noqa: E402

parts = pickle.load(open(f'{SRC}/parts.pkl', 'rb'))
FPS = 30

# name: head, tail, parent   (x = her left, f = forward, z = up)
BONES = {
    'hips': ((0, -.01, .93), (0, -.01, 1.03), None), 'spine': ((0, -.01, 1.03), (0, -.012, 1.14), 'hips'),
    'chest': ((0, -.012, 1.14), (0, -.02, 1.30), 'spine'), 'neck': ((0, -.015, 1.30), (0, 0, 1.39), 'chest'), 'head': ((0, 0, 1.39), (0, 0, 1.60), 'neck'),
    'pony1': ((0, -.080, 1.594), (0, -.150, 1.570), 'head'), 'pony2': ((0, -.150, 1.570), (0, -.170, 1.45), 'pony1'),
    'hairback1': ((0, -.095, 1.44), (0, -.135, 1.32), 'head'), 'hairback2': ((0, -.135, 1.32), (0, -.150, 1.20), 'hairback1'),
    'tailA1': ((-.075, -.12, 1.30), (-.098, -.158, 1.16), 'chest'), 'tailA2': ((-.098, -.158, 1.16), (-.112, -.168, 1.03), 'tailA1'), 'tailA3': ((-.112, -.168, 1.03), (-.125, -.186, .885), 'tailA2'),
    'tailB1': ((-.012, -.12, 1.29), (-.024, -.152, 1.15), 'chest'), 'tailB2': ((-.024, -.152, 1.15), (-.042, -.158, .985), 'tailB1')}
for s, m in (('L', 1), ('R', -1)):
    M = lambda p: (p[0] * m, p[1], p[2])
    for n, h, t, par in [
            ('shoulder', (.03, -.05, 1.27), (.135, -.057, 1.250), 'chest'), ('upperarm', (.135, -.057, 1.245), (.262, -.057, 1.045), 'shoulder.'),
            ('forearm', (.262, -.057, 1.045), (.364, .001, .876), 'upperarm.'), ('hand', (.364, .001, .876), (.400, .030, .802), 'forearm.'), ('fingers', (.400, .030, .802), (.392, .032, .735), 'hand.'),
            ('thigh', (.085, -.010, .86), (.108, -.014, .455), 'hips'), ('shin', (.108, -.014, .455), (.128, -.055, .095), 'thigh.'),
            ('foot', (.128, -.055, .095), (.147, .075, .030), 'shin.'), ('toe', (.147, .075, .030), (.151, .135, .022), 'foot.'),
            ('skirtF', (.075, .10, .92), (.100, .14, .62), 'hips'), ('skirtS', (.150, 0, .92), (.215, -.01, .62), 'hips'), ('skirtB', (.070, -.11, .92), (.090, -.155, .62), 'hips'),
            ('braid1', (.084, -.020, 1.455), (.100, .022, 1.362), 'head'), ('braid2', (.100, .022, 1.362), (.098, .105, 1.225), 'braid1.')]:
        BONES[f'{n}.{s}'] = (M(h), M(t), par + s if par.endswith('.') else par)

A = lambda *p: np.array(p, float)
head_ = {n: A(*b[0]) for n, b in BONES.items()}
tail_ = {n: A(*b[1]) for n, b in BONES.items()}
ss = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))


def chain(V, names, widths):
    """Weights along a bone chain: smooth hand-over at the plane that halves each joint."""
    w = {names[0]: np.ones(len(V))}
    for a, b, r in zip(names, names[1:], widths):
        j = head_[b]
        d = (tail_[a] - head_[a]) / np.linalg.norm(tail_[a] - head_[a]) + (tail_[b] - head_[b]) / np.linalg.norm(tail_[b] - head_[b])
        d /= np.linalg.norm(d)
        k = ss(((V - j) @ d) / (2 * r) + .5)
        w[b] = w[a] * k
        w[a] = w[a] * (1 - k)
    return w


def zchain(V, names, zs, r):
    w = {names[0]: np.ones(len(V))}
    for a, b, z in zip(names, names[1:], zs):
        k = ss((z - V[:, 2]) / (2 * r) + .5)
        w[b] = w[a] * k
        w[a] = w[a] * (1 - k)
    return w


def torso(V):
    w = zchain(V, ['chest', 'spine', 'hips'], [1.14, 1.02], .06)
    for s, m in (('L', 1), ('R', -1)):
        k = ss((V[:, 0] * m - .095) / .08) * ss((V[:, 2] - 1.17) / .10) * .55
        w['chest'] = w['chest'] * (1 - k)
        w['shoulder.' + s] = k
    return w


def skirt(V):
    k = ss((.925 - V[:, 2]) / .13)
    w = {'hips': 1 - k}
    a = np.abs(np.degrees(np.arctan2(V[:, 0], V[:, 1] + .008)))
    f = ss(1 - (a - 30) / 60)
    b = ss((a - 95) / 55)
    left = ss(V[:, 0] / .05 + .5)
    for n, q in (('skirtF', f), ('skirtB', b), ('skirtS', 1 - f - b)):
        w[n + '.L'] = k * np.clip(q, 0, 1) * left
        w[n + '.R'] = k * np.clip(q, 0, 1) * (1 - left)
    return w


TIE_D = lambda V: np.linalg.norm(V - [0, -.080, 1.594], axis=1)     # distance from the hair tie


def weights(p):
    V, b, n = p['V'], p['bone'], p.get('name', '')
    s = '.L' if V[:, 0].mean() > 0 else '.R'
    if b == 'torso':
        return torso(V)
    if b in ('skirt', 'skirttop'):
        return skirt(V)
    if b == 'arm':
        if n.startswith('hand'):
            w = chain(V, ['forearm' + s, 'hand' + s, 'fingers' + s], [.015, .012])
            t = ss((.383 - np.abs(V[:, 0])) / .006) * ss((V[:, 1] - .030) / .01)  # the thumb stays with the palm
            w['hand' + s] = w['hand' + s] + w['fingers' + s] * t
            w['fingers' + s] = w['fingers' + s] * (1 - t)
            return w
        return chain(V, ['shoulder' + s, 'upperarm' + s, 'forearm' + s, 'hand' + s], [.045, .030, .012])
    if b == 'leg':
        return chain(V, ['thigh' + s, 'shin' + s, 'foot' + s, 'toe' + s], [.05, .022, .015])
    if b == 'scarf':
        k = ss((V[:, 2] - 1.27) / .10) * .75
        return {'chest': 1 - k, 'neck': k}
    if b == 'neck':
        return zchain(V, ['head', 'neck', 'chest'], [1.385, 1.31], .03)
    if b == 'tail':
        return zchain(V, ['chest', 'tailA1', 'tailA2', 'tailA3'], [1.27, 1.16, 1.03], .04) if n == 'tailA' else zchain(V, ['chest', 'tailB1', 'tailB2'], [1.26, 1.14], .04)
    if b == 'pauldron':
        o = np.ones(len(V))
        return {'chest': o * .35, 'shoulder.R': o * .45, 'upperarm.R': o * .20}
    if b == 'skin':   # her face follows the head, the column under it bends with the neck
        k = ss((1.390 - V[:, 2]) / .05) * ss((1 - np.hypot(V[:, 0] / .062, (V[:, 1] + .010) / .066)) / .25)
        c = ss((1.330 - V[:, 2]) / .05)
        return {'head': 1 - k, 'neck': k * (1 - c), 'chest': k * c}
    if b in ('pony', 'hair_pony'):
        k = ss((TIE_D(V) - .02) / .24) if b == 'pony' else p['k']
        a, c = ss((k - .08) / .25), ss((k - .42) / .35)
        return {'head': 1 - a, 'pony1': a * (1 - c), 'pony2': a * c}
    if b in ('hair_back', 'back'):
        return zchain(V, ['head', 'hairback1', 'hairback2'], [1.42, 1.31], .05)
    if 'braid' in b:
        return zchain(V, ['head', 'braid1' + s, 'braid2' + s], [1.435, 1.355], .035)
    o = np.ones(len(V))
    return {'hips' if b in ('hips', 'sword') else 'head': o}


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
B = lambda p: Vector((p[0], -p[1], p[2]))

# one mesh, one material
V = np.concatenate([p['V'] for p in parts])
off = np.cumsum([0] + [len(p['V']) for p in parts])
faces, uvs = [], np.concatenate([p['uv'] for p in parts])
for p, o in zip(parts, off):
    P = p['V']
    for f in p['F']:
        f = [int(i) for i in (f if f[2] != f[3] else f[:3])]
        q = P[f]
        keep = [i for i in range(len(f)) if np.abs(q[i] - q[i - 1]).max() > 1e-7]  # collapsed cap edges
        if len(keep) > 2:
            faces.append([f[i] + int(o) for i in keep])
me = bpy.data.meshes.new('Hero')
me.from_pydata([B(v) for v in V], [], faces)
# (x, f, z) -> (x, -y, z) is a reflection, so the winding may need turning round
nm = np.zeros((len(me.polygons), 3))
me.polygons.foreach_get('normal', nm.ravel())
c = np.zeros((len(me.polygons), 3))
me.polygons.foreach_get('center', c.ravel())
hd = [i for i, p in enumerate(parts) if p['name'] == 'tunic'][0]
fv = np.array([pl.vertices[0] for pl in me.polygons])
sel = (fv >= off[hd]) & (fv < off[hd + 1])
if (nm[sel] * (c[sel] - c[sel].mean(0)))[:, :2].sum() < 0:
    me.flip_normals()
uv = me.uv_layers.new(name='UVMap')
li = np.zeros(len(me.loops), int)
me.loops.foreach_get('vertex_index', li)
q = uvs[li].copy()
q[:, 1] = 1 - q[:, 1]
uv.data.foreach_set('uv', q.ravel())
me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
ob = bpy.data.objects.new('Hero', me)
scene.collection.objects.link(ob)

# occlusion and hair tint in vertex colours
N = np.zeros((len(V), 3))
me.vertices.foreach_get('normal', N.ravel())
co = np.zeros((len(V), 3))
me.vertices.foreach_get('co', co.ravel())
# seam vertices share position: average their normals so tubes close without a crease
key = {}
grp = np.array([key.setdefault((pi, *np.round(v * 2e5).astype(int)), len(key)) for pi, p in enumerate(parts) for v in p['V']])
acc = np.zeros((len(key), 3))
np.add.at(acc, grp, N)
acc /= np.linalg.norm(acc, axis=1, keepdims=True) + 1e-9
N = acc[grp]
for p, o in zip(parts, off):  # hair and fur bring their own shading normals
    if p['N'] is not None:
        n = p['N'] * [1, -1, 1]
        N[o:o + len(n)] = n / np.linalg.norm(n, axis=1, keepdims=True)
bvh = BVHTree.FromPolygons([tuple(v) for v in co], [list(p.vertices) for p in me.polygons])
rs = np.random.RandomState(2)
rays = rs.normal(size=(20, 3))
rays /= np.linalg.norm(rays, axis=1, keepdims=True)
ao_u = np.zeros(len(key))
cnt = np.zeros(len(key))
first = np.unique(grp, return_index=True)[1]
for g, i in enumerate(first):
    n = N[i]
    o = Vector(co[i] + n * .0025)
    h_ = 0
    for r in rays:
        d = n * 1.02 + r
        hit = bvh.ray_cast(o, Vector(d), .11)
        if hit[0] is not None:
            h_ += 1 - hit[3] / .11
    ao_u[g] = 1 - h_ / len(rays)
ao = ao_u[grp]
col = np.ones((len(V), 4))
for p, o in zip(parts, off):
    s_ = slice(o, o + len(p['V']))
    hair_ = p['cls'] in ('hair',)
    k = .34 if hair_ else .18 if p['cls'] == 'fur' else (.05 if p['cls'] in ('face', 'skin', 'ear') else .22)
    v = (1 - k * 1.2) + k * 1.2 * ao[s_] ** .9
    if p['tint'] is not None:
        v = v * p['tint']
    if p['cls'] == 'lash':
        v = v * 0 + .8
    col[s_, :3] = np.clip(v, .05, 1.3)[:, None] ** 1.7
col[:, :3] = np.clip(col[:, :3], 0, 1)
ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
ca.data.foreach_set('color', col.ravel())
me.color_attributes.active_color = ca
me.normals_split_custom_set_from_vertices([tuple(n) for n in N])

mat = bpy.data.materials.new('Hero')
nt = mat.node_tree
bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')


def tex(f, space):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(f'{SRC}/{f}.png')
    t.image.colorspace_settings.name = space
    return t


t0, t1, t2 = tex('base', 'sRGB'), tex('normal', 'Non-Color'), tex('orm', 'Non-Color')
sep = nt.nodes.new('ShaderNodeSeparateColor')
nm_ = nt.nodes.new('ShaderNodeNormalMap')
vc = nt.nodes.new('ShaderNodeVertexColor')
vc.layer_name = 'Color'
mx = nt.nodes.new('ShaderNodeMix')
mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
mx.inputs[0].default_value = 1
L = nt.links.new
L(t0.outputs[0], mx.inputs[6]); L(vc.outputs[0], mx.inputs[7]); L(mx.outputs[2], bs.inputs['Base Color'])
L(t2.outputs[0], sep.inputs[0]); L(sep.outputs[1], bs.inputs['Roughness']); L(sep.outputs[2], bs.inputs['Metallic'])
L(t1.outputs[0], nm_.inputs[1]); L(nm_.outputs[0], bs.inputs['Normal'])
mat.use_backface_culling = True
me.materials.append(mat)

# skeleton
arm = bpy.data.armatures.new('Rig')
rig = bpy.data.objects.new('Rig', arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for n, (h0, t0_, par) in BONES.items():
    e = arm.edit_bones.new(n)
    e.head, e.tail = B(h0), B(t0_)
    if par:
        e.parent = arm.edit_bones[par]
bpy.ops.object.mode_set(mode='OBJECT')


def bind(ob, parts):
    off = np.cumsum([0] + [len(p['V']) for p in parts])
    W = {n: np.zeros(off[-1]) for n in BONES}
    for p, o in zip(parts, off):
        for n, w in weights(p).items():
            W[n][o:o + len(p['V'])] += w
    M = np.stack(list(W.values()), 1)
    M[M < .02] = 0
    cut = np.sort(M, 1)[:, -4][:, None]
    M[M < cut] = 0
    print(ob.name, 'unweighted', int((M.sum(1) < .5).sum()))
    M /= M.sum(1, keepdims=True)
    for j, n in enumerate(W):
        g = ob.vertex_groups.new(name=n)
        nz = np.flatnonzero(M[:, j])
        for lv in np.unique(np.round(M[nz, j], 3)):
            g.add(nz[np.round(M[nz, j], 3) == lv].tolist(), float(lv), 'REPLACE')
    ob.parent = rig
    ob.modifiers.new('Armature', 'ARMATURE').object = rig


def material(name, base=None, normal=None, orm=None, cut=None, tinted=False, rough=.6, metal=0., two_sided=False):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bs.inputs['Roughness'].default_value, bs.inputs['Metallic'].default_value = rough, metal
    new, L = nt.nodes.new, nt.links.new

    def img(f, space):
        t = new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(f'{SRC}/{f}.png')
        t.image.colorspace_settings.name = space
        return t
    c = None
    if base:
        t = img(base, 'sRGB'); c = t.outputs[0]
        if cut:                                                    # exported as an alpha test
            g = new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = cut
            L(t.outputs[1], g.inputs[0]); L(g.outputs[0], bs.inputs['Alpha'])
    if tinted:
        v = new('ShaderNodeVertexColor'); v.layer_name = 'Color'
        if c:
            x = new('ShaderNodeMix'); x.data_type, x.blend_type = 'RGBA', 'MULTIPLY'; x.inputs[0].default_value = 1
            L(c, x.inputs[6]); L(v.outputs[0], x.inputs[7]); c = x.outputs[2]
        else:
            c = v.outputs[0]
    L(c, bs.inputs['Base Color'])
    if normal:
        n = new('ShaderNodeNormalMap'); L(img(normal, 'Non-Color').outputs[0], n.inputs[1]); L(n.outputs[0], bs.inputs['Normal'])
    if orm:
        s = new('ShaderNodeSeparateColor'); L(img(orm, 'Non-Color').outputs[0], s.inputs[0]); L(s.outputs[1], bs.inputs['Roughness']); L(s.outputs[2], bs.inputs['Metallic'])
    m.use_backface_culling = not (cut or two_sided)
    return m


def add_mesh(name, parts, mat):
    """Triangles with their own normals: head, hair and hair trims from headbuild.py."""
    off = np.cumsum([0] + [len(p['V']) for p in parts])
    V, N, uv = (np.concatenate([p[k] for p in parts]) for k in ('V', 'N', 'uv'))
    F = np.concatenate([np.asarray(p['F']) + o for p, o in zip(parts, off)])[:, ::-1]      # B mirrors
    # Blender drops one of two faces that share their corners, and flat ones upset the tangents
    area = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1)
    F = F[area > 1e-12]
    F = F[np.sort(np.unique(np.sort(F, 1), axis=0, return_index=True)[1])]
    N = N * [1, -1, 1] / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(v) for v in V], [], F.tolist())
    assert len(me.polygons) == len(F)
    li = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
    q = uv[li].copy(); q[:, 1] = 1 - q[:, 1]
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', q.ravel())
    if 'color' in parts[0]:
        col = np.concatenate([p['color'] for p in parts])
        me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([col, np.ones((len(V), 1))], 1).ravel())
        me.color_attributes.active_color = me.color_attributes['Color']
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    bind(ob, parts)


bind(ob, parts)
H = pickle.load(open(f'{SRC}/head.pkl', 'rb'))
add_mesh('Head', H['skin'], material('skin', 'skin_base', 'skin_normal', 'skin_orm', two_sided=True))   # the lashes are single sheets
add_mesh('Hair', H['hair'], material('hair', 'hair_base', 'hair_normal', cut=.36, tinted=True, rough=.9))
add_mesh('Trim', H['trim'], material('trim', tinted=True, rough=.5, metal=.45))

# clips: motion.py gives turns about the character axes, converted into each bone's own frame
rest = {n: arm.bones[n].matrix_local.to_quaternion() for n in BONES}
for pb in rig.pose.bones:
    pb.rotation_mode = 'QUATERNION'
rig.animation_data_create()
AX = {'x': Vector((1, 0, 0)), 'y': Vector((0, 1, 0)), 'z': Vector((0, 0, 1))}
tracks = []
for name, (dur, loop, fn) in clips(head_, tail_).items():
    act = bpy.data.actions.new(name)
    act['loop'] = loop
    rig.animation_data.action = act
    n = round(dur * FPS)
    last = {}
    for fr in range(n + 1):
        turns, hip = fn((fr / n) % 1 if loop else fr / n)
        for b in BONES:
            q = Quaternion()
            for ax, ang in turns.get(b, []):
                q = Quaternion(AX[ax], ang) @ q
            r = rest[b]
            q = r.inverted() @ q @ r
            if b in last and last[b].dot(q) < 0:
                q.negate()
            last[b] = q
            pb = rig.pose.bones[b]
            pb.rotation_quaternion = q
            if b in turns:
                pb.keyframe_insert('rotation_quaternion', frame=fr)
        pb = rig.pose.bones['hips']
        pb.location = rest['hips'].inverted() @ B(hip)
        pb.keyframe_insert('location', frame=fr)
    tracks.append((name, act))
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.rotation_quaternion, pb.location = Quaternion(), Vector()
for name, act in tracks:
    t = rig.animation_data.nla_tracks.new()
    t.name = name
    t.strips.new(name, 0, act)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f'{SRC}/hero.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.abspath(GLB), export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_image_format='AUTO', export_tangents=True,
                          export_vertex_color='MATERIAL', export_yup=True, export_force_sampling=False, export_optimize_animation_size=True)
print('exported', os.path.getsize(GLB) // 1024, 'KB')

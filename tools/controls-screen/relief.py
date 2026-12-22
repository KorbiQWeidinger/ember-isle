"""Carve a height field and render it in Blender: bronze, stone, wood, ember."""
import bpy, numpy as np, os
from scipy import ndimage as nd
from PIL import Image
from paths import OUT, ROOT, UI
sm = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def noise(h, w, cell, stretch=1.0, seed=0):
    r = np.random.default_rng(seed); cy, cx = max(2, int(h/cell)+3), max(2, int(w/(cell*stretch))+3)
    g = r.standard_normal((cy, cx)).astype('f4')
    z = nd.zoom(g, (h/(cy-2)+.01, w/(cx-2)+.01), order=3)[:h, :w]
    if z.shape != (h, w): z = np.pad(z, ((0, h-z.shape[0]), (0, w-z.shape[1])), mode='edge')
    return z
def fbm(h, w, cell, oct=4, stretch=1.0, seed=0):
    o = 0; a = 1; s = 0
    for i in range(oct): o = o+a*noise(h, w, max(cell/2**i, 1.5), stretch, seed+i); s += a*a; a *= .55
    return o/np.sqrt(s)
def sdf(mask):  # pixels, positive inside
    m = mask > .5
    return (nd.distance_transform_edt(m)-nd.distance_transform_edt(~m)).astype('f4')
def cracks(h, w, n, seed, width=1.6):
    """Distance to cell borders, for chipped stone."""
    r = np.random.default_rng(seed); p = np.c_[r.uniform(0, h, n), r.uniform(0, w, n)]
    from scipy.spatial import cKDTree
    y, x = np.mgrid[0:h, 0:w]; wy = 14*noise(h, w, 60, 1, seed+9); wx = 14*noise(h, w, 60, 1, seed+19)
    d, _ = cKDTree(p).query(np.stack([y+wy, x+wx], -1).reshape(-1, 2), k=2, workers=-1)
    return (d[:, 1]-d[:, 0]).reshape(h, w).astype('f4')
class Piece:
    """Pixel arrays. Heights are in pixels too, so slopes look right at any size."""
    def __init__(s, w, h):
        s.w, s.h = w, h; z = lambda v=0.: np.full((h, w), v, 'f4')
        s.z = z(); s.a = z(); s.metal = z(); s.rough = z(.7); s.emit = z(); s.col = np.zeros((h, w, 3), 'f4')
        s.occ = z(1.)
        s.y, s.x = np.mgrid[0:h, 0:w].astype('f4')
    def put(s, m, col, metal, rough):
        m = np.clip(m, 0, 1); s.col = s.col*(1-m[..., None])+col*m[..., None]
        s.metal = s.metal*(1-m)+metal*m; s.rough = s.rough*(1-m)+rough*m
def bronze(p, seed=1):
    h, w = p.h, p.w; n = fbm(h, w, 90, 5, 1, seed); f = fbm(h, w, 9, 3, 1, seed+40)
    cav = np.clip((nd.gaussian_filter(p.z, 7)-p.z)/3.2, -1, 1)
    c = np.array([.40, .235, .105])*(1+.10*n+.05*f)[..., None]
    c = c*(1-.75*np.clip(cav, 0, 1))[..., None]+np.array([.62, .42, .22])*(.75*np.clip(-cav-.12, 0, 1))[..., None]
    pat = sm(.25, 1.1, n*.7+cav*1.6-.1)[..., None]
    c = c*(1-pat*.55)+np.array([.075, .15, .115])*pat*.55
    return np.clip(c, .01, 1).astype('f4'), .9-.55*pat[..., 0], np.clip(.36+.09*n+.05*f+.3*pat[..., 0], .2, .9)
def stone(p, seed=2, base=(.050, .045, .042)):
    n = fbm(p.h, p.w, 120, 5, 1, seed); f = fbm(p.h, p.w, 6, 2, 1, seed+5)
    cav = np.clip((nd.gaussian_filter(p.z, 6)-p.z)/4, -1, 1)
    c = np.array(base)*(1+.22*n+.14*f)[..., None]*(1-.6*np.clip(cav, 0, 1))[..., None]+.07*np.clip(-cav-.1, 0, 1)[..., None]
    return np.clip(c, .004, 1).astype('f4'), 0, np.clip(.62+.08*f, .4, 1)
def wood(p, seed=3, base=(.105, .052, .027), stretch=14):
    n = fbm(p.h, p.w, 40, 4, stretch, seed); f = fbm(p.h, p.w, 7, 3, stretch*1.6, seed+7)
    cav = np.clip((nd.gaussian_filter(p.z, 6)-p.z)/3, -1, 1)
    c = np.array(base)*(1+.28*n+.22*f)[..., None]*(1-.7*np.clip(cav, 0, 1))[..., None]+np.array([.09, .05, .028])*np.clip(-cav-.08, 0, 1)[..., None]
    return np.clip(c, .004, 1).astype('f4'), 0, np.clip(.62+.06*f, .4, 1)
def ember(p, m, sdist, strength=1.0, seed=4):
    """Molten ember in a carved groove: pale in the middle, deep orange at the rim."""
    core = sm(0, 20, sdist+3*noise(p.h, p.w, 22, 1, seed)); v = .85+.18*noise(p.h, p.w, 60, 1, seed+3)
    c = np.stack([.95+.05*core, .10+.24*core, .006+.035*core], -1)*v[..., None]
    p.put(m, c, 0, .6); p.emit = p.emit*(1-m)+m*strength
def render(p, out, size=None, samples=48, light=1.0):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    h, w = p.h, p.w; U = 1/512
    step = 1 if w*h < 1.3e6 else 2
    ys, xs = np.arange(0, h, step), np.arange(0, w, step); nh, nw = len(ys), len(xs)
    Y, X = np.meshgrid(ys, xs, indexing='ij')
    v = np.stack([(X-w/2)*U, (h/2-Y)*U, nd.gaussian_filter(p.z, .8)[::step, ::step]*U], -1).reshape(-1, 3)
    i = np.arange(nh*nw).reshape(nh, nw); f = np.stack([i[1:, :-1], i[1:, 1:], i[:-1, 1:], i[:-1, :-1]], -1).reshape(-1, 4)
    A = p.a[::step, ::step].reshape(-1); f = f[(A[f] > .001).any(1)]
    me = bpy.data.meshes.new('m'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel().astype('f4'))
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel().astype('i4'))
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype='i4')); me.polygons.foreach_set('loop_total', np.full(len(f), 4, 'i4'))
    me.update(); me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    uv = me.uv_layers.new(); q = v[f.ravel()]; uv.data.foreach_set('uv', np.c_[q[:, 0]/U/w+.5, q[:, 1]/U/h+.5].ravel().astype('f4'))
    ob = bpy.data.objects.new('o', me); sc.collection.objects.link(ob)
    m = bpy.data.materials.new('m'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; b = N['Principled BSDF']
    def img(name, a):
        im = bpy.data.images.new(name, w, h, float_buffer=True, is_data=True)
        if a.ndim == 2: a = np.repeat(a[..., None], 3, -1)
        im.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], -1)[::-1].astype('f4').ravel()); im.update()
        t = N.new('ShaderNodeTexImage'); t.image = im; return t.outputs[0]
    L.new(img('c', p.col), b.inputs['Base Color']); L.new(img('m', p.metal), b.inputs['Metallic']); L.new(img('r', p.rough), b.inputs['Roughness'])
    L.new(img('e', p.col*p.emit[..., None]), b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.05
    me.materials.append(m)
    def area(loc, size, e, col):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e*light; l.size = size; l.color = col; o = bpy.data.objects.new('l', l); sc.collection.objects.link(o)
        from mathutils import Vector
        o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    R = max(w, h)*U
    area((-1.5*R, 1.9*R, 1.7*R), R*.8, 62*R*R, (1, .9, .76)); area((1.9*R, -.6*R, 1.2*R), R*.8, 14*R*R, (.72, .82, 1)); area((.3*R, 1.2*R, 3*R), R*1.4, 16*R*R, (1, .95, .88))
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; T = wd.node_tree
    g = T.nodes.new('ShaderNodeTexGradient'); co = T.nodes.new('ShaderNodeTexCoord'); mp = T.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, 1.5708); mp.inputs['Location'].default_value = (.5, .5, 0); mp.inputs['Scale'].default_value = (.5, .5, .5)
    r = T.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (.05, .045, .05, 1); r.color_ramp.elements[1].color = (.75, .68, .58, 1)
    T.links.new(co.outputs['Generated'], mp.inputs[0]); T.links.new(mp.outputs[0], g.inputs[0]); T.links.new(g.outputs[0], r.inputs[0]); T.links.new(r.outputs[0], T.nodes['Background'].inputs[0]); T.nodes['Background'].inputs[1].default_value = .8
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(w, h)*U; o = bpy.data.objects.new('c', c); o.location = (0, 0, 10); sc.collection.objects.link(o); sc.camera = o
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4
    k = (size or w)/w; sc.render.resolution_x = round(w*k); sc.render.resolution_y = round(h*k); sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = str(OUT/f'raw-{os.getpid()}.png')
    bpy.ops.render.render(write_still=True)
    im = Image.open(OUT/f'raw-{os.getpid()}.png').convert('RGBA'); a = Image.fromarray((np.clip(p.a, 0, 1)*255).astype('uint8')).resize(im.size, Image.LANCZOS)
    im.putalpha(a); im.save(OUT/out); print(out, im.size, flush=True)

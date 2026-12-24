# rend.py: scene from npz parts. import and call
import bpy,numpy as np,math,os
from mathutils import Vector,Matrix
from PIL import Image
def start(res,sun=True):
    bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;S.render.engine='CYCLES';S.cycles.samples=10;S.cycles.use_denoising=True;S.cycles.max_bounces=2
    w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.42,.4,.39,1)
    for rot,e,c in(((.75,-.35,0),2.6,(1,.96,.9)),((-1.1,.0,-.7),1.5,(1,.95,.9)),((-1.1,0,.7),1.5,(.92,.94,1))):
        l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN'));l.data.energy=e;l.data.angle=.3;l.data.color=c;l.rotation_euler=rot;S.collection.objects.link(l)
    S.view_settings.view_transform='Standard';S.render.resolution_x,S.render.resolution_y=res
    c=bpy.data.objects.new('c',bpy.data.cameras.new('c'));S.collection.objects.link(c);S.camera=c;return S
z2=lambda q:np.stack([q[:,0],-q[:,2],q[:,1]],1)
def add(n,P,F,UV,col,nor=None):
    m=bpy.data.meshes.new(n);q=z2(P);m.vertices.add(len(q));m.vertices.foreach_set('co',q.astype('f4').ravel());m.loops.add(len(F)*3);m.loops.foreach_set('vertex_index',F.astype('i4').ravel());m.polygons.add(len(F));m.polygons.foreach_set('loop_start',np.arange(0,len(F)*3,3,dtype='i4'))
    m.uv_layers.new(name='uv').data.foreach_set('uv',UV.astype('f4').ravel());m.update();m.shade_smooth();a=bpy.data.materials.new(n);a.use_nodes=True;nt=a.node_tree;b=nt.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=.75
    x=nt.nodes.new('ShaderNodeTexImage');x.image=bpy.data.images.load(os.path.abspath(col));nt.links.new(x.outputs[0],b.inputs['Base Color'])
    if nor:
        x=nt.nodes.new('ShaderNodeTexImage');x.image=bpy.data.images.load(os.path.abspath(nor));x.image.colorspace_settings.name='Non-Color';k=nt.nodes.new('ShaderNodeNormalMap');nt.links.new(x.outputs[0],k.inputs['Color']);nt.links.new(k.outputs[0],b.inputs['Normal'])
    m.materials.append(a);o=bpy.data.objects.new(n,m);bpy.context.scene.collection.objects.link(o);return o
def move(o,P): o.data.vertices.foreach_set('co',z2(P).astype('f4').ravel());o.data.update()
def cam(mid,az,el,scale=None,dist=20):
    S=bpy.context.scene;c=S.camera;a,e=math.radians(az),math.radians(el);d=Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)));c.location=Vector((mid[0],-mid[2],mid[1]))+d*dist;c.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
    if scale:c.data.type='ORTHO';c.data.ortho_scale=scale;c.data.shift_x=c.data.shift_y=0
def concept(k=1.):
    """camera of the picture, 1152x1536"""
    S=bpy.context.scene;yaw,pit,d,f,cx,cy=CAM;cam((0,.65,.08),math.degrees(yaw),math.degrees(pit),None,d);c=S.camera.data;c.type='PERSP';W,H=1152,1536;c.sensor_fit='VERTICAL';c.sensor_height=36;c.lens=f*d/H*36
    c.shift_x=(W/2-cx)/H;c.shift_y=(cy-H/2)/H
CAM=(math.radians(-16.2),math.radians(2.4),4,1051.6,576.8,773.5)
def shot(p): bpy.context.scene.render.filepath=os.path.abspath(p);bpy.ops.render.render(write_still=True);return Image.open(p).convert('RGB')
def load(n): z=np.load(n+'_lo.npz');return z['P'].astype(float),z['F'],z['UV']

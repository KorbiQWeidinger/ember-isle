# frames.py out.png garment[,garment..] clip:part ... ; views from BOTH sides; trousers=travel
from fitlib import *
import bpy,math,os
from mathutils import Vector
from PIL import Image
out,gs=sys.argv[1],sys.argv[2].split(',');fr=sys.argv[3:]
VW=[tuple(map(float,v.split('/'))) for v in os.environ.get('VIEWS','25/8,205/8').split(',')]
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
man_img='man_color.png'
def img(glb,mesh,path):
    g=glb.json;m=g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index'];im=g['images'][g['textures'][m]['source']];v=g['bufferViews'][im['bufferView']];s=glb.start+v.get('byteOffset',0);open(path,'wb').write(glb.data[s:s+v['byteLength']]);return path
objs=[]
def add(n,P,F,UVl,W,tex,nor=None):
    m=bpy.data.meshes.new(n);m.from_pydata(P.tolist(),[],F.tolist());m.shade_smooth();m.uv_layers.new(name='uv').data.foreach_set('uv',UVl.astype('f4').ravel())
    a=bpy.data.materials.new(n);a.use_nodes=True;nt=a.node_tree;b=nt.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=.8
    x=nt.nodes.new('ShaderNodeTexImage');x.image=bpy.data.images.load(os.path.abspath(tex));nt.links.new(x.outputs[0],b.inputs['Base Color'])
    if nor:
        x=nt.nodes.new('ShaderNodeTexImage');x.image=bpy.data.images.load(nor);x.image.colorspace_settings.name='Non-Color';q=nt.nodes.new('ShaderNodeNormalMap');nt.links.new(x.outputs[0],q.inputs['Color']);nt.links.new(q.outputs[0],b.inputs['Normal'])
    m.materials.append(a);o=bpy.data.objects.new(n,m);S.collection.objects.link(o);objs.append((o,P,W))
def uvl(m): u=m['TEXCOORD_0'][m['triangles']].copy();u[...,1]=1-u[...,1];return u
hid=np.zeros(len(BT),bool)
reg=json.load(open(os.environ.get('REG',REPO+'/public/wardrobe/ember-man-regions.json')))['regions']
for nme,r in reg.items():
    for a,c in zip(r[::2],r[1::2]): hid[a:a+c]=True
pass
u=uvl(body);add('man',B,BT[~hid],u[~hid],BW,img(man,body,man_img))
tr=os.environ.get('TR','travel')
if tr!='none':
    g=Glb(f'{REPO}/public/wardrobe/{tr}-trousers.glb');t=g.skinned();add('tr',t['POSITION'].astype(float),t['triangles'],uvl(t),dense_weights(t,J),img(g,t,f'{tr}_color.png'))
for n in gs:
    z=np.load(n+'_w2.npz');add(n,z['P'],z['F'],z['UV'],z['W'],f'{os.getcwd()}/{n}_color.png',f'{os.getcwd()}/{n}_normal.png')
S.render.engine='CYCLES';S.cycles.samples=10;S.cycles.use_denoising=True;S.cycles.max_bounces=3
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.8,.82,1)
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN'));l.data.energy=2.8;l.rotation_euler=(.8,.2,-.5);S.collection.objects.link(l)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));S.collection.objects.link(cam);S.camera=cam;cam.data.type='ORTHO'
R=int(os.environ.get('RES',480));S.render.resolution_x=R;S.render.resolution_y=R;S.view_settings.view_transform='Standard'
im=Image.new('RGB',(R*len(fr),R*len(VW)));clips=Clips(man)
bx=os.environ.get('BOX')
for i,f in enumerate(fr):
    if f=='rest': pose=None
    else: c,p=f.split(':');c=[x for x in clips.names if x.startswith(c)][0];pose=clips.pose(c,float(p),body)
    mid=np.array([0,.95,0])
    for o,P,W in objs:
        q=P if pose is None else bend(P,W,pose)
        if o.name=='man': mid=q.mean(0);mid[1]=(q[:,1].min()+q[:,1].max())/2
        q=np.stack([q[:,0],-q[:,2],q[:,1]],1);o.data.vertices.foreach_set('co',q.astype('f4').ravel());o.data.update()
    cam.data.ortho_scale=2.05
    if bx: dx,y,sc=map(float,bx.split(','));mid=np.array([mid[0]+dx,y,mid[2]]);cam.data.ortho_scale=sc
    for k,(az,el) in enumerate(VW):
        a,e=math.radians(az),math.radians(el);d=Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))
        cam.location=Vector((mid[0],-mid[2],mid[1]))+d*20;cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler();p=f'{out}.{k}.png';S.render.filepath=p;bpy.ops.render.render(write_still=True)
        im.paste(Image.open(p).convert('RGB'),(i*R,k*R));os.remove(p)
im.save(out)

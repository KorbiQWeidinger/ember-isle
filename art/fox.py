"""Run from repo root with blender -b -t 4 -P art/fox.py. Blender Z up, nose along -Y."""
import bpy as b, math, random, os
from math import sin,cos,pi
from mathutils import Vector as V
b.ops.wm.read_factory_settings(use_empty=True)
random.seed(54)
def rgb(h):
 return tuple(((h>>i&255)/255)**2.2 for i in [16,8,0])
def mat(name,c,r=.76,metal=0,emit=0):
 m=b.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*rgb(c),1)
 p.inputs['Roughness'].default_value=r;p.inputs['Metallic'].default_value=metal
 if emit:
  p.inputs['Emission Color'].default_value=(*rgb(c),1);p.inputs['Emission Strength'].default_value=emit
 return m
fur=mat('Pelt',0xffffff)
ink=mat('Sable',0x1b1113)
nose=mat('Nose',0x211920,.38)
eye=mat('Iris',0xbb621d,.24)
pupil=mat('Pupil',0x0e0a0a,.14)
spark=mat('Catchlight',0xfff8de,.2,0,2)
cloth=mat('Madder',0x80211a)
hem=mat('Selvedge',0xe99950)
cream=mat('Linen',0xffdfa9)
brass=mat('Burnished brass',0xda8930,.31,.64)
amber=mat('Ember',0xff7611,.19,.2,1.35)
whisk=mat('Vibrissae',0x78513e)
def active(o):
 b.ops.object.select_all(action='DESELECT');o.select_set(True);b.context.view_layer.objects.active=o
def mod(o,kind,**args):
 active(o);m=o.modifiers.new(kind,kind)
 for k,v in args.items():setattr(m,k,v)
 b.ops.object.modifier_apply(modifier=m.name)
def obj(name,vs,fs,m,sub=0):
 mesh=b.data.meshes.new(name);mesh.from_pydata(vs,[],fs);mesh.update()
 o=b.data.objects.new(name,mesh);b.context.collection.objects.link(o);mesh.materials.append(m)
 if sub:mod(o,'SUBSURF',levels=sub)
 for p in mesh.polygons:p.use_smooth=True
 return o
def rings(name,rows,m=fur,up=False,n=16,sub=2):
 # centerline position, radius across, second radius, second center, lateral center
 vs=[];fs=[]
 for j,(a,w,h,d,x) in enumerate(rows):
  for i in range(n):
   u=i*2*pi/n
   vs.append((x+w*cos(u),d+h*sin(u),a) if up else (x+w*cos(u),a,d-h*sin(u)))
   k=j*n+i;l=j*n+(i+1)%n
   if j:fs.append((k-n,l-n,l,k))
 fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
 return obj(name,vs,fs,m,sub)
def oval(name,c,r,m,rot=(0,0,0),n=20):
 b.ops.mesh.primitive_uv_sphere_add(segments=n,ring_count=n//2,location=c)
 o=b.context.object;o.name=name;o.scale=r;o.rotation_euler=rot;o.data.materials.append(m)
 for p in o.data.polygons:p.use_smooth=True
 return o
def stroke(name,pts,r,m,n=6):
 vs=[];fs=[]
 for j,p in enumerate(pts):
  v=V(p);t=(V(pts[min(j+1,len(pts)-1)])-V(pts[max(j-1,0)])).normalized()
  a=t.orthogonal().normalized() if not j else (a-t*a.dot(t)).normalized()
  d=t.cross(a)
  for i in range(n):
   u=i*2*pi/n;vs.append(v+(a*cos(u)+d*sin(u))*r[j])
   k=j*n+i;l=j*n+(i+1)%n
   if j:fs.append((k-n,l-n,l,k))
 return obj(name,vs,fs,m,1)
body=rings('Ribcage',[(-.59,.04,.06,.94,0),(-.49,.17,.27,.87,0),(-.31,.223,.326,.842,0),(-.02,.216,.294,.862,0),(.27,.175,.21,.913,0),(.43,.17,.191,.915,0),(.655,.207,.241,.88,0),(.83,.19,.199,.89,0),(.945,.08,.105,.914,0),(.961,.02,.025,.91,0)])
rings('Ruff',[(.657,.095,.105,-.36,0),(.808,.203,.222,-.354,0),(1.016,.226,.255,-.418,0),(1.174,.173,.193,-.548,0),(1.326,.148,.156,-.61,0)],up=True)
rings('Skull',[(-1.026,.041,.032,1.248,0),(-.964,.074,.061,1.24,0),(-.89,.092,.084,1.247,0),(-.825,.137,.107,1.282,0),(-.784,.16,.155,1.308,0),(-.699,.221,.191,1.306,0),(-.587,.228,.218,1.302,0),(-.503,.184,.198,1.31,0),(-.416,.11,.14,1.319,0),(-.4,.036,.059,1.31,0)])
oval('Jaw',(0,-.863,1.186),(.08,.15,.043),fur)
for s in [-1,1]:
 oval('Cheek',(s*.116,-.677,1.254),(.117,.133,.099),fur)
 for rear in [False,True]:
  x=s*(.127 if rear else .113);a=s*(-.137 if rear else -.078)
  if rear:rows=[(.052,.031,.042,.705),(.148,.032,.041,.737),(.272,.038,.048,.783),(.322,.045,.054,.78),(.433,.053,.085,.681),(.565,.08,.102,.557),(.665,.111,.169,.614),(.823,.119,.201,.69),(.986,.091,.149,.689),(1.063,.041,.066,.671)]
  else:rows=[(.048,.038,.041,-.391),(.14,.032,.039,-.363),(.208,.039,.045,-.358),(.416,.041,.05,-.348),(.527,.053,.068,-.309),(.616,.067,.088,-.292),(.751,.084,.126,-.345),(.89,.104,.14,-.348),(1.034,.067,.088,-.28)]
  rings('Leg',[(z,w,d,y+a*max(0,1-z),x) for z,w,d,y in rows],up=True)
  y=(.668 if rear else -.427)+a*.95
  oval('Paw',(x,y,.054),(.059,.09,.047),fur)
  for i in [-1,0,1]:oval('Toe',(x+i*.034,y-.061+.011*abs(i),.038),(.024,.043,.033),fur)
active(body)
for o in b.context.scene.objects:o.select_set(True)
b.ops.object.join()
body.name='Pelt'
body.data.remesh_voxel_size=.009
b.ops.object.voxel_remesh()
mod(body,'SMOOTH',factor=.58,iterations=5)
mod(body,'DECIMATE',ratio=.225)
for p in body.data.polygons:p.use_smooth=True
tail=rings('Brush',[(.79,.047,.075,.951,0),(.98,.092,.106,.914,.026),(1.098,.131,.159,.79,.079),(1.19,.166,.201,.619,.13),(1.32,.19,.217,.43,.187),(1.51,.166,.182,.276,.238),(1.70,.117,.127,.21,.236),(1.877,.035,.042,.194,.197),(1.923,.002,.003,.218,.173)],sub=3)
def mix(a,c,t):
 t=max(0,min(1,t));return tuple(x+(y-x)*t for x,y in zip(a,c))
def paint(o,fn):
 attr=o.data.color_attributes.new(name='Coat',type='BYTE_COLOR',domain='POINT')
 for v in o.data.vertices:
  x,y,z=v.co;c=fn(abs(x),y,z,v.normal)
  attr.data[v.index].color=(*c,1)
 for p in o.data.polygons:p.use_smooth=True
red=rgb(0xbc541a);brown=rgb(0x7d2715);white=rgb(0xffefd9);dark=rgb(0x22171b)
def coat(x,y,z,n):
 c=mix(red,brown,(n.z-.44)*.86+.13*sin(y*13+x*11))
 if z<.72:
  c=mix(c,dark,(.56-z+.05*sin(y*24))*6)
 if y<-.48 and z>1.12:
  c=mix(c,white,(1.229+.32*x+.017*sin(x*24)-z)*55)
  c=mix(c,dark,(.061-math.hypot((x-.126)*.7,(z-1.339)*1.5))*19*min(1,max(0,(-y-.709)*16)))
 elif y<-.405 and z>.53:c=mix(c,white,(-y-.49+.21*(z-.68)-x*.24)*15)
 else:c=mix(c,white,(-n.z-.68)*2.8 if z>.53 else 0)
 return c
paint(body,coat)
paint(tail,lambda x,y,z,n:mix(mix(red,brown,.5),white,(y-1.45+.04*sin(41*z)+.03*sin(x*47))*13))
for s in [-1,1]:
 ear=rings('Ear',[(1.36,.117,.089,-.618,s*.13),(1.451,.113,.066,-.606,s*.151),(1.569,.077,.037,-.59,s*.195),(1.69,.035,.019,-.558,s*.222),(1.748,.003,.005,-.55,s*.23)],up=True)
 paint(ear,lambda x,y,z,n:mix(red,dark,(z-1.502)*7+(x-.2)*4))
 inner=rings('Concha',[(1.439,.056,.021,-.672,s*.157),(1.499,.082,.022,-.656,s*.174),(1.604,.044,.014,-.612,s*.203),(1.708,.001,.005,-.569,s*.225)],up=True)
 paint(inner,lambda x,y,z,n:mix(rgb(0xefaa78),dark,(z-1.445)*5))
 for side in [-1,1]:
  stroke('Ear edge',[(s*(.154+side*.084),-.666,1.44),(s*(.18+side*.068),-.651,1.517),(s*(.21+side*.03),-.603,1.63),(s*.227,-.571,1.704)],[.016,.013,.006,.001],ink)
 rot=(0,-s*.245,s*.65)
 oval('Lid',(s*.122,-.799,1.341),(.065,.024,.027),ink,rot,32)
 oval('Amber eye',(s*.122,-.803,1.342),(.044,.026,.023),eye,rot,32)
 oval('Pupil',(s*.131,-.819,1.343),(.017,.011,.021),pupil,rot)
 oval('Glint',(s*.132,-.829,1.351),(.005,.004,.005),spark)
 stroke('Kohl',[(s*.078,-.847,1.313),(s*.086,-.833,1.341),(s*.124,-.805,1.377),(s*.166,-.771,1.361),(s*.198,-.73,1.376)],[.002,.007,.012,.006,.001],ink)
 stroke('Smile',[(0,-1.02,1.212),(s*.06,-.976,1.197),(s*.077,-.89,1.192),(s*.105,-.795,1.203),(s*.135,-.762,1.233)],[.002,.003,.002,.0015,.001],ink)
 for i in range(3):
  oval('Star',(s*(.117+i*.019),-.837+i*.012,1.289+.009*abs(i-1)),(.0053,)*3,amber)
 for i in range(6):
  z=1.214+i*.005
  stroke('Whisker',[(s*.066,-.941+i*.011,z),(s*.175,-.949+i*.021,z+.014),(s*(.26+random.random()*.082),-.882+i*.02,z-.044+.018*i)],[.0014,.0009,.0002],whisk,4)
oval('Nose',(0,-1.023,1.249),(.055,.041,.034),nose,n=32)
for s in [-1,1]:oval('Nostril',(s*.028,-1.055,1.251),(.014,.007,.009),ink)
# Draped scarf folds follow the rising neck.
for j in range(5):
 pts=[]
 for i in range(51):
  a=i*2*pi/48
  pts.append(((.226-.009*j)*sin(a),-.456-.021*j-(.24-.008*j)*cos(a),1.004+.033*j+.041*sin(a*2+j*.64)-.066*cos(a)))
 stroke('Fold',pts,[.037]*len(pts),cloth,10)
 if j==0:stroke('Thread',[(x*1.11,y-.026*cos(i*pi/24),z-.029) for i,(x,y,z) in enumerate(pts)],[.002]*len(pts),hem)
for j in range(2):
 vs=[];fs=[]
 for i in range(36):
  t=i/35
  for k in range(9):
   v=k/8-.5
   vs.append((-.166-t*(.19+j*.24)+.032*sin(t*9)+v*.05,-.46+t*(.92-j*.21)+.051*v*sin(t*5),1.109+t*(.09-j*.24)+.041*sin(t*8+j)+v*(.138+.052*t)+.014*cos(9*v+t*7)-max(0,t-.86)*v*v))
   a=i*9+k
   if i*k:fs.append((a-10,a-1,a,a-9))
 ribbon=obj('Ribbon',vs,fs,cloth)
 ribbon.data.materials.append(cream)
 for p in ribbon.data.polygons:p.material_index=int(p.index//8>28+sin(p.index%8)*1.3)
 mod(ribbon,'SOLIDIFY',thickness=.006)
for size,y,m in [(1,-.737,brass),(.79,-.755,ink),(.71,-.764,amber),(.2,-.788,spark)]:
 vs=[(0,y,1+.11*size),(.078*size,y,1),(0,y,1-.11*size),(-.078*size,y,1),(0,y-.029*size,1),(0,y+.021*size,1)]
 gem=obj('Sunstone',vs,[(i,4,(i+1)%4) for i in range(4)]+[(i,(i+1)%4,5) for i in range(4)],m)
 for p in gem.data.polygons:p.use_smooth=False
nodes=fur.node_tree.nodes
a=nodes.new('ShaderNodeVertexColor');a.layer_name='Coat'
fur.node_tree.links.new(a.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
#RIG
# Three overlapping controls for the idle study. Feet remain in bind pose.
meshes=list(b.context.scene.objects)
b.ops.object.armature_add()
rig=b.context.object;rig.name='Mara'
b.ops.object.mode_set(mode='EDIT')
bones=rig.data.edit_bones
root=bones[0];root.name='Root';root.tail=(0,0,.4)
def bone(name,pos,parent):
 k=bones.new(name);k.head=pos;k.tail=V(pos)+V((0,0,.18));k.parent=parent;return k
rib=bone('Breath',(0,-.256,.66),root)
bone('Look',(0,-.543,1.202),rib)
bone('Sweep',(0,.82,.92),root)
b.ops.object.mode_set(mode='OBJECT')
def smooth(t):
 t=max(0,min(1,t));return t*t*(3-2*t)
for o in meshes:
 active(o)
 b.ops.object.transform_apply(location=True,rotation=True,scale=True)
 groups=[o.vertex_groups.new(name=n) for n in ('Root','Breath','Look','Sweep')]
 if o==body:
  for v in o.data.vertices:
   x,y,z=v.co
   head=smooth((z-1.071)/.195+(-y-.57)*1.6)
   chest=smooth((z-.504)/.34)*smooth((.39-y)/.58)
   for g,w in zip(groups,((1-head)*(1-chest),(1-head)*chest,head)):
    if w>0:g.add([v.index],w,'REPLACE')
 else:
  idx=3 if o==tail else 1 if o.name.startswith(('Sunstone','Ribbon','Fold','Thread')) else 2
  groups[idx].add(list(range(len(o.data.vertices))),1,'REPLACE')
 o.modifiers.new('Pose','ARMATURE').object=rig
 o.parent=rig
# Batch accessories by material.
for material in b.data.materials:
 if material==fur:continue
 items=[o for o in b.context.scene.objects if o.type=='MESH' and len(o.data.materials)==1 and o.data.materials[0]==material]
 if len(items)>1:
  active(items[0])
  for o in items:o.select_set(True)
  b.ops.object.join()
if os.environ.get('SAVE_BLEND'): b.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['SAVE_BLEND']),compress=True)
b.ops.export_scene.gltf(filepath=os.path.abspath('public/mara.glb'),export_vertex_color='ACTIVE',export_format='GLB')

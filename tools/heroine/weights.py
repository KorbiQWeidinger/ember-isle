from skel import *;import bpy
from place import squeeze,placed
z=np.load('body_lo.npz');P=squeeze(z['P'].astype(float));F=z['F'];step=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
m=bpy.data.meshes.new('b');k=P[F].mean(1)[:,1]<1.03;Q=P*10;m.from_pydata(np.stack([Q[:,0],-Q[:,2],Q[:,1]],1).tolist(),[],F[k].tolist());o=bpy.data.objects.new('b',m);S.collection.objects.link(o)
a=bpy.data.armatures.new('a');ao=bpy.data.objects.new('a',a);S.collection.objects.link(ao);bpy.context.view_layer.objects.active=ao;ao.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
v=lambda p:(p[0]*10,-p[2]*10,p[1]*10)
kid={'Hips':'Spine','Spine':'Spine1','Spine1':'Spine2','Spine2':'Neck','Neck':'Head','Head':'HeadTop_End'}
for i,n in enumerate(NAMES):
    if n in('HeadTop_End','headfront') or n.endswith('Toe_End'):continue
    b=a.edit_bones.new(n);b.head=v(JP[i]);ch=[c for c in range(len(NAMES)) if PAR[c]==i]
    if n in kid:t=JP[IDX[kid[n]]]
    elif n.endswith('Hand'):t=JP[IDX[n+'Middle1']]
    elif ch:t=JP[ch[0]]
    else:t=JP[i]+(JP[i]-JP[PAR[i]])*.9
    b.tail=v(t)
bpy.ops.object.mode_set(mode='OBJECT');o.select_set(True);bpy.context.view_layer.objects.active=ao;bpy.ops.object.parent_set(type='ARMATURE_AUTO')
W=np.zeros((len(P),len(NAMES)));g=[IDX[x.name] for x in o.vertex_groups]
for q in m.vertices:
    for e in q.groups:W[q.index,g[e.group]]=e.weight
print('unweighted below 1.0',((W.sum(1)<.01)&(P[:,1]<1.0)).sum())
# the head is one piece; the neck passes over into it
h=step((P[:,1]-.965)/.045);W/=np.maximum(W.sum(1,keepdims=True),1e-9);W[W.sum(1)<.5]=np.eye(len(NAMES))[IDX['Neck']];W*=1-h[:,None];W[:,IDX['Head']]+=h
# left and right never mix in arms and legs
for s,n in((1,'Right'),(-1,'Left')):
    k=(P[:,0]*s>.03);c=[i for i,x in enumerate(NAMES) if x.startswith(n)];W[np.ix_(k,c)]=0
W/=W.sum(1,keepdims=True);np.savez('body_w.npz',P=P,F=F,UV=z['UV'],W=W);
B=placed('band');w=np.zeros((len(B),len(NAMES)));w[:,IDX['Head']]=1;b=np.load('band_lo.npz');np.savez('band_w.npz',P=B,F=b['F'],UV=b['UV'],W=w)
for n in('Head','LeftArm','LeftHand','LeftHandIndex2','LeftLeg','LeftFoot','LeftToeBase'):print(n,(W[:,IDX[n]]>.5).sum())

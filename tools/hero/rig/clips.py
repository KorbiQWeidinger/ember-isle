"""all her clips on her own skeleton: Meshy's six, and the rest carried over from the hero before her (elfraw.glb, from tools/elf/build.py)"""
import json,numpy as np
from rig import load
FPS=30;r=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def qmul(a,b):
    ax,ay,az,aw=np.moveaxis(a,-1,0);bx,by,bz,bw=np.moveaxis(b,-1,0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz],-1)
def rot(q,v):u,w=q[...,:3],q[...,3:];t=2*np.cross(u,v);return v+w*t+np.cross(u,t)
unit=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True)
inv=lambda q:q*[-1,-1,-1,1]
def between(a,b):a,b=unit(a),unit(b);return unit(np.concatenate([np.cross(a,b),1+(a*b).sum(-1,keepdims=True)],-1))
def slerp(a,b,k):b=np.where((a*b).sum(-1,keepdims=True)<0,-b,b);return unit(a+(b-a)*k)
def quat(m):
    u,_,v=np.linalg.svd(m);m=u@v
    return np.linalg.eigh(np.array([[m[0,0]-m[1,1]-m[2,2],m[1,0]+m[0,1],m[2,0]+m[0,2],m[2,1]-m[1,2]],[m[1,0]+m[0,1],m[1,1]-m[0,0]-m[2,2],m[2,1]+m[1,2],m[0,2]-m[2,0]],[m[2,0]+m[0,2],m[2,1]+m[1,2],m[2,2]-m[0,0]-m[1,1],m[1,0]-m[0,1]],[m[2,1]-m[1,2],m[0,2]-m[2,0],m[1,0]-m[0,1],m[0,0]+m[1,1]+m[2,2]]]))[1][:,-1]
class Rig:
    def __init__(s,f):
        s.G,s.acc=load(f);N=s.G['nodes'];s.nm=[n.get('name','').replace('mixamorig:','') for n in N];s.ID={k:i for i,k in enumerate(s.nm)};s.par={c:i for i,n in enumerate(N) for c in n.get('children',[])}
        J=s.G['skins'][0]['joints'];ib=np.linalg.inv(s.acc(s.G['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float));s.J=J
        s.bP={j:ib[k][:3,3] for k,j in enumerate(J)};s.bR={j:quat(ib[k][:3,:3]) for k,j in enumerate(J)}
        s.order=[];todo=[s.ID['Hips']]
        while todo:i=todo.pop(0);s.order.append(i);todo+=[c for c in N[i].get('children',[]) if c in s.bP]
        s.unit=N[s.par[s.ID['Hips']]].get('scale',[1])[0]
        s.off={i:rot(inv(s.bR[s.par[i]]),s.bP[i]-s.bP[s.par[i]]) for i in s.order[1:]}
    def clip(s,name=None,G=None,acc=None):
        """world turns of the bones and place of the hips"""
        G=G or s.G;acc=acc or s.acc;A=G['animations'];a=next(x for x in A if x['name']==name) if name else max(A,key=lambda a:len(a['channels']))
        end=max(acc(x['input'])[-1,0] for x in a['samplers']);t=np.linspace(0,end,round(end*FPS)+1);nm=[n.get('name','').replace('mixamorig:','') for n in G['nodes']]
        R={i:np.repeat(np.array(s.G['nodes'][i].get('rotation',[0,0,0,1]),float)[None],len(t),0) for i in s.order};H=None
        for c in a['channels']:
            i=s.ID.get(nm[c['target']['node']]);x=a['samplers'][c['sampler']];p=c['target']['path']
            if i not in R or p=='scale':continue
            k,v=acc(x['input'])[:,0].astype(float),acc(x['output']).astype(float)
            if p=='rotation':
                for j in range(1,len(v)):
                    if v[j]@v[j-1]<0:v[j]*=-1
            q=np.stack([np.interp(t,k,y) for y in v.T],1)
            if p=='rotation':R[i]=unit(q)
            elif s.nm[i]=='Hips':H=q
        W={}
        for i in s.order:W[i]=R[i] if s.nm[i]=='Hips' else qmul(W[s.par[i]],R[i])
        return H,W
    def places(s,H,W):
        P={}
        for i in s.order:P[i]=H if s.nm[i]=='Hips' else P[s.par[i]]+rot(W[s.par[i]],s.off[i])
        return P
her=Rig('A.glb');elf=Rig('elfraw.glb');hip=her.ID['Hips']
b=np.load('body.npz');Q,F=b['Q'].astype(float),b['F'];jn=[her.nm[j] for j in her.J]
sub=np.arange(0,len(Q),9);feet={s:np.flatnonzero(F[:,[jn.index(s+'Foot'),jn.index(s+'ToeBase')]].sum(1)>.5) for s in('Left','Right')}
def skinned(H,W,ids):
    P=her.places(H,W);out=np.zeros((len(H),len(ids),3))
    for k,j in enumerate(her.J):
        w=F[ids,k]
        if j not in W or w.max()<=0:continue
        m=w>0;v=rot(inv(her.bR[j]),Q[ids][m]-her.bP[j]);out[:,m]+=w[m][None,:,None]*(rot(np.repeat(W[j][:,None],m.sum(),1),np.repeat(v[None],len(H),0))+P[j][:,None])
    tot=sum(F[ids,k] for k,j in enumerate(her.J) if j in W);return out/tot[None,:,None]
low=lambda H,W:skinned(H,W,sub)[:,:,1].min(1)
NEXT={**{s+a:s+b_ for s in('Left','Right') for a,b_ in(('Arm','ForeArm'),('ForeArm','Hand'),('UpLeg','Leg'),('Leg','Foot'),*((f'Hand{f}{i}',f'Hand{f}{i+1}') for f in('Thumb','Index','Middle','Ring','Pinky') for i in(1,2)),('Hand','HandMiddle1'))}}
def carry(name):
    H,W=elf.clip(name);n=len(H);O={}
    for i in her.order:
        k=her.nm[i];j=elf.ID.get(k)
        if j is None or j not in W:continue
        c=np.array([0,0,0,1.])
        m=NEXT.get(k) or (NEXT[k[:-1]+'2'] and None if k[-1:]=='3' else None)
        if k[-1:]=='3':m=None;a_,e_=k[:-1]+'2',k;d1=her.bP[her.ID[e_]]-her.bP[her.ID[a_]];d2=elf.bP[elf.ID[e_]]-elf.bP[elf.ID[a_]];c=between(d1,d2)
        elif m:c=between(her.bP[her.ID[m]]-her.bP[i],elf.bP[elf.ID[m]]-elf.bP[j])
        O[i]=qmul(qmul(qmul(W[j],inv(elf.bR[j])),np.repeat(c[None],n,0)),np.repeat(her.bR[i][None],n,0))
    for i in her.order:
        if i not in O:   # bones the other does not have move with their parent
            p=her.par[i];O[i]=qmul(O[p],np.repeat(qmul(inv(her.bR[p]),her.bR[i])[None],n,0))
    k=her.bP[hip][1]/elf.bP[elf.ID['Hips']][1];return her.bP[hip]+(H-elf.bP[elf.ID['Hips']])*k,O
def ground(H,W,how):
    l=low(H,W)
    if how=='steps':
        H[:,1]-=np.percentile(l,25);l=l-np.percentile(l,25);push=np.maximum(-l,0)
        for _ in range(2):push=np.maximum(push,(np.roll(push,1)+np.roll(push,-1))/2)
        H[:,1]+=push
    elif how=='all':H[:,1]-=l
    elif how:H[:,1]-=l[0] if how=='first' else l.min()
def pace(H,W):
    p=[skinned(H,W,i) for i in feet.values()];lo=np.stack([x[:,:,1].min(1) for x in p],1);z=np.stack([x[:,:,2].mean(1) for x in p],1);v=-np.diff(z,axis=0)*FPS;f=lo[:-1].argmin(1);v=v[np.arange(len(v)),f][lo[:-1].min(1)<.03];return np.median(v),v.std(),z[:-1,0].argmax()/(len(z)-1)
CL={}
for name,file,how in(('look','0-idle','steps'),('walk','1-walking-woman','steps'),('run','14-run-2','steps'),('jump','466-regular-jump',None),('combo','105-triple-combo-attack','steps'),('slash','219-right-hand-sword-slash','steps')):
    G,acc=load(file+'.glb');H,W=her.clip(None,G,acc);H=H.copy()
    if name in('walk','run'):
        first=max(np.degrees(2*np.arccos(np.clip(abs((W[i][0]*W[i][-1]).sum()),0,1))) for i in W);print(name,'hips travel',(H[-1]-H[0]).round(3),'open by',round(first,1))
        if first>3:H=np.r_[H,H[:1]];W={i:np.r_[v,v[:1]] for i,v in W.items()}
        H[:,[0,2]]-=np.linspace(0,1,len(H))[:,None]*(H[-1]-H[0])[[0,2]];H[:,[0,2]]-=H[:,[0,2]].mean(0)
        ground(H,W,'steps');d=pace(H,W);sh=round((d[2]-.2)*(len(H)-1));ro=lambda a:np.concatenate([x:=np.roll(a[:-1],-sh,0),x[:1]])
        gap=max(np.degrees(2*np.arccos(np.clip(abs((W[i][0]*W[i][-1]).sum()),0,1))) for i in W);H=ro(H);W={i:ro(v) for i,v in W.items()};print(name,'pace %.2f spread %.2f left lands %.2f'%pace(H,W),'loop gap',round(gap,1),'length',(len(H)-1)/FPS)
    else:
        if name=='jump':
            f=np.interp(np.arange(round(1.35*FPS)+1)/FPS,[0,.7,1.35],[.53,1.13,1.88])*FPS;i=np.minimum(f.astype(int),len(H)-2);k=(f%1)[:,None];H=H[i]*(1-k)+H[i+1]*k;W={j:slerp(v[i],v[i+1],k) for j,v in W.items()}
            H[:,1]-=low(H,W);m=21;H[:m,1]=np.linspace(H[0,1],H[m,1],m,endpoint=False)
        H[:,[0,2]]+=her.bP[hip][[0,2]]*0-H[0,[0,2]]*0;H[:,[0,2]]=her.bP[hip][[0,2]] if name!='look' else H[:,[0,2]]
        ground(H,W,how)
    CL[name]=H,W
for name,how in(('idle','all'),('leap',None),('runjump',None),('knockback','low'),('rise','low'),('guard','first'),('block','first'),('backflip','first'),('cheer','first'),('dead','first'),('fall','low'),*((k,'first') for k in('backstep','sneakright','pushup','climbup','climbdown','climbleft','climbright','ladder','rope'))):
    H,W=carry(name);H=H.copy()
    if how is None:H[:,1]-=np.minimum(low(H,W),0) if name=='leap' else np.where(np.arange(len(H))<21,np.minimum(low(H,W),0),low(H,W))
    else:ground(H,W,how)
    CL[name]=H,W
man={}
for name,(H,W) in CL.items():
    l=low(H,W);print(f'{name:10}{(len(H)-1)/FPS:6.2f} s low {l.min():+.3f}..{l.max():+.3f}')
    bones=[her.nm[i] for i in her.order if not her.nm[i].startswith(('Bone_','headfront','hair','pony','braid','tunic')) and not her.nm[i].endswith('_End')];out=[H.astype('<f4').ravel()]
    for k in bones:
        i=her.ID[k];q=W[i].copy() if i==hip else qmul(inv(W[her.par[i]]),W[i])
        for j in range(1,len(q)):
            if q[j]@q[j-1]<0:q[j]*=-1
        out.append(unit(q).astype('<f4').ravel())
    np.concatenate(out).tofile(f'clip_{name}.bin');man[name]=dict(n=len(H),bones=bones)
json.dump(dict(fps=FPS,clips=man),open('clips.json','w'))

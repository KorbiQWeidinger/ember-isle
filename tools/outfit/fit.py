from fitlib import *
from scipy.spatial import cKDTree
import time;t0=time.time()
name=sys.argv[1];z=np.load(name+'_w1.npz');P,F,UV=z['P'],z['F'],z['UV'];n=len(P)
E_=np.r_[F[:,:2],F[:,1:],F[:,[2,0]]];A=sp.coo_matrix((np.ones(len(E_)),(E_[:,0],E_[:,1])),(n,n));A=((A+A.T)>0).astype(float)
A=sp.diags(1/np.maximum(A.sum(1).A1 if hasattr(A.sum(1),'A1') else np.asarray(A.sum(1)).ravel(),1))@A
def diff(x,k,l=.5):
    for _ in range(k): x=(1-l)*x+l*(A@x)
    return x
ix=lambda *w:[i for i,b in enumerate(J) if any(q in b for q in w)]
arm,leg,head=ix('Arm','Hand'),ix('UpLeg','Leg','Foot','Toe'),ix('Head','head')
TR=[Glb(f'{REPO}/public/wardrobe/{x}-trousers.glb').skinned() for x in ('travel','armored')]
sleeve=np.abs(P[:,0])>np.interp(P[:,1],[.6,.86,1.0,1.15,1.25],[9,.33,.27,.235,.25])
sleeve&=P[:,1]>.7
skirt=(~sleeve)&(P[:,1]<1.0)
hw=BW[:,head].sum(1);lw=BW[:,leg].sum(1);aw=BW[:,arm].sum(1)
def surf(mask,step=.008): return Surface(B,BT[mask[BT].all(1)],step).place(B)
Sarm=surf((aw>.3)&(hw<.05));Stor=surf((hw<.6)&(aw<.7)&(B[:,1]>.8));Sleg=surf((aw<.05)&(B[:,1]<1.05)&(B[:,1]>.1))
trs=[]
for t in TR:
    tp=t['POSITION'].astype(float);tw=dense_weights(t,J);trs.append((tp,tw,t['triangles']))
def outer(p,t):
    c=p[t].mean(1);f=np.cross(p[t[:,1]]-p[t[:,0]],p[t[:,2]]-p[t[:,0]]);f/=np.linalg.norm(f,axis=1,keepdims=True)+1e-12
    ax=np.where(c[:,1:2]>.8,[[0,0,-.01]],np.stack([np.sign(c[:,0])*np.interp(c[:,1],[.1,.48,.89],[.21,.163,.12]),0*c[:,0],0*c[:,0]-.03],1));r=(c-ax)*[1,0,1];r/=np.linalg.norm(r,axis=1,keepdims=True)
    return t[((f*r).sum(1)>.2)&(p[t][:,:,1]>.25).all(1)]
Str=[Surface(p,outer(p,t),.01).place(p) for p,w,t in trs]
# --- room: body and both trousers stay inside. The surface is pushed out smoothly.
bowl=(P[:,1]>1.36)&(np.linalg.norm(P[:,[0,2]]-[0,-.02],axis=1)<.13)
Q=P.copy()
for it in range(14):
    need=np.zeros(n);dirn=np.zeros((n,3))
    for S,m,g in [(Sarm,sleeve,.006),(Stor,~sleeve&~skirt&~bowl,.006),(Sleg,skirt,.008)]+[(S,(~sleeve)&(Q[:,1]<1.12),.012) for S in Str]:
        i=np.flatnonzero(m);d,a=S.distance(Q[i]);d=np.where(np.abs(d)<.09,d,1)
        w=g-d;k=w>need[i];need[i[k]]=w[k];dirn[i[k]]=S.normals[a[k]]
    mv=np.maximum(need,0)[:,None]*dirn
    if it==0: print('needs room',(need>.002).sum(),'max',need.max().round(3))
    # spread: neighbours in space follow, so that both faces of the cloth move alike
    i=np.flatnonzero(need>.0005)
    if not len(i): break
    T=cKDTree(Q[i]);d,a=T.query(Q,k=min(24,len(i)),distance_upper_bound=.05);ok=np.isfinite(d);a=np.where(ok,a,0)
    w=np.where(ok,np.exp(-(d/.018)**2),0);far=np.exp(-(np.where(ok[:,0],d[:,0],1)/.02)**2)
    sm=(w[...,None]*mv[i][a]).sum(1)/np.maximum(w.sum(1),1e-9)[:,None]*far[:,None]
    same=sleeve[i][a[:,0]]==sleeve
    Q+=diff(sm*same[:,None],2)*.8
print('room done',round(time.time()-t0,1),'moved',np.percentile(np.linalg.norm(Q-P,axis=1),[50,90,100]).round(3))
# --- weights
bw=BW.copy();neck=J.index('mixamorig:Neck');sp2=J.index('mixamorig:Spine2')
bw[:,neck]+=bw[:,head].sum(1);bw[:,head]=0
hand=ix('Hand');
for s in ('Left','Right'):
    h=[i for i in hand if s in J[i]];bw[:,J.index(f'mixamorig:{s}ForeArm')]+=bw[:,h].sum(1);bw[:,h]=0
W=np.zeros((n,len(J)))
for S,m in [(Sarm,sleeve),(Stor,~sleeve&~skirt)]:
    _,a=S.distance(Q[m]);W[m]=S.at(bw)[a]
up=smooth((Q[:,1]-1.36)/.1)*(~sleeve);share=W[:,neck]*.55*up;W[:,neck]-=share;W[:,sp2]+=share
hips=J.index('mixamorig:Hips');k=np.flatnonzero(~sleeve&(Q[:,1]<1.08))
# skirt: the leg under it, blurred widely in space, more towards the hem
lb=bw.copy();
for s in ('Left','Right'):
    kn,ul=J.index(f'mixamorig:{s}Leg'),J.index(f'mixamorig:{s}UpLeg');low=[J.index(f'mixamorig:{s}{q}') for q in('Foot','ToeBase','Toe_End')]
    lb[:,kn]+=lb[:,low].sum(1);lb[:,low]=0
    keep=float(sys.argv[2]) if len(sys.argv)>2 else .5
    lb[:,ul]+=lb[:,kn]*(1-keep);lb[:,kn]*=keep
_,a=Sleg.distance(Q[k]);raw=Sleg.at(lb)[a]
cell=np.round(Q[k]/.02).astype(int);_,first=np.unique(cell,axis=0,return_index=True);cp=Q[k][first];cw=raw[first];ctr=cKDTree(cp)
depth=smooth((1.0-Q[k,1])/.35);sig=.02+.045*depth
d,a=ctr.query(Q[k],k=min(160,len(cp)));g=np.exp(-d**2/(2*sig[:,None]**2));sk=np.einsum('vk,vkj->vj',g,cw[a])/g.sum(1,keepdims=True)
f=smooth((1.04-Q[k,1])/.1)[:,None];W[k]=W[k]*(1-f)+sk*f
soft=np.clip(diff(((~skirt)).astype(float),3),0,1)[:,None];W=soft*diff(W,10)+(1-soft)*diff(W,3)
o=np.argsort(-W,1)[:,:4];w4=np.take_along_axis(W,o,1);w4/=w4.sum(1,keepdims=True);W4=np.zeros_like(W);np.put_along_axis(W4,o,w4,1)
np.savez(name+'_w2.npz',P=Q,F=F,UV=UV,W=W4,sleeve=sleeve,skirt=skirt)
print('weights',round(time.time()-t0,1))
clips=Clips(man)
Sl2=surf((aw<.05)&(B[:,1]<.95)&(B[:,1]>.1),.015);St2=[Surface(p,outer(p,t),.015) for p,w,t in trs]
hid=np.load('hide_'+name+'.npy');vis=BT[~hid];cu=vis[(aw[vis]>.5).all(1)&(np.abs(B[vis][:,:,0])<.52).all(1)]
Scu=Surface(B,cu,.008)
# --- room in motion: where a leg or wrist comes through in some move, the cloth lies further out there, up to a limit
kk=np.flatnonzero((~sleeve&(Q[:,1]<1.06))|(sleeve&(P[:,1]<1.02)));legs=~sleeve[kk];add=np.zeros((n,3));LIM=.035
poses=[clips.pose(c,m,body) for c in clips.names for m in np.arange(8)/8]
for rnd in range(5):
    want=np.zeros((len(kk),3));best=np.zeros(len(kk));qr=Q[kk]+add[kk]
    for pose in poses:
        M=np.einsum('vj,jab->vab',W4[kk],pose);q=np.einsum('vab,vb->va',M[:,:3,:3],qr)+M[:,:3,3]
        for S,geo,m in [(Sl2,(B,BW),legs),(Scu,(B,BW),~legs)]+[(S,(p,w),legs) for S,(p,w,t) in zip(St2,trs)]:
            S.place(bend(*geo,pose));i=np.flatnonzero(m);d,a=S.distance(q[i]);g=.004-d;b=(g>best[i])&(d>-.07)
            j=i[b];best[j]=g[b];want[j]=np.einsum('vba,vb->va',M[j][:,:3,:3],S.normals[a[b]])*g[b][:,None]
    i=np.flatnonzero(best>.001);print('  motion round',rnd,len(i),best.max().round(3),flush=True)
    if not len(i):break
    T=cKDTree(Q[kk][i]);d,a=T.query(Q[kk],k=min(24,len(i)),distance_upper_bound=.06);ok=np.isfinite(d);a=np.where(ok,a,0);w=np.where(ok,np.exp(-(d/.02)**2),0)
    sm=(w[...,None]*want[i][a]).sum(1)/np.maximum(w.sum(1),1e-9)[:,None]*np.exp(-(np.where(ok[:,0],d[:,0],1)/.025)**2)[:,None]*(legs[i][a[:,0]]==legs)[:,None]
    add[kk]+=sm*.6;add=diff(add,1);l=np.linalg.norm(add,axis=1,keepdims=True);add*=np.minimum(1,LIM/np.maximum(l,1e-9))
Q=Q+add;np.savez(name+'_w2.npz',P=Q,F=F,UV=UV,W=W4,sleeve=sleeve,skirt=skirt)
ks=np.flatnonzero(skirt)[::2]
for c in clips.names:
    r=[]
    for m in np.arange(10)/10+.05:
        pose=clips.pose(c,m,body);q=bend(Q[ks],W4[ks],pose);Sl2.place(bend(B,BW,pose));d=Sl2.distance(q)[0];row=[(( d<-.003)&(d>-.12)).mean()*100]
        for S,(p,w,t) in zip(St2,trs): S.place(bend(p,w,pose));d=S.distance(q)[0];row.append(((d<-.003)&(d>-.12)).mean()*100)
        r.append(row)
    print(f'{c:38} % of skirt inside legs / travel / armored: mean',np.mean(r,0).round(1),'worst',np.max(r,0).round(1))
print(round(time.time()-t0,1))

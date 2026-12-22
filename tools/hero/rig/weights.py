"""bones and weights of the heroine: the head as one piece, hair, braids and tunic on chains of their own"""
import json,sys
from classes import *
names=[G['nodes'][j]['name'].replace('mixamorig:','') for j in G['skins'][0]['joints']]
ib=acc(G['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
B=[]   # new bones: name, parent, place, end
def chain(n,parent,pts):
    for i in range(len(pts)-1):
        nm=f'{n}{i+1}';B.append((nm,parent,pts[i],pts[i+1]));names.append(nm);parent=nm
Y=[1.425,1.345,1.265,1.17]
X={'hairR':-.085,'hairM':0,'hairL':.085}
Zb=[-.085,-.115,-.135,-.13]
for n_,x in X.items():chain(n_,'Head',[(x*(.8 if i==0 else 1),y,z+(.02 if x else 0)) for i,(y,z) in enumerate(zip(Y,Zb))])
PONY=[(0,1.585,-.055),(0,1.600,-.115),(0,1.52,-.150),(0,1.41,-.140)];chain('pony','Head',PONY)
for s_,m_ in(('R',-1),('L',1)):chain('braid'+s_,'Spine2',[(m_*.097,1.268,.080),(m_*.090,1.18,.125)])   # only the tails below the ties swing; above them the braids lie on the scarf
for s_,x in(('Left',.10),('Right',-.10)):
    for e,z in(('Front',.09),('Back',-.07)):B.append((f'tunic{s_}{e}',f'{s_}UpLeg',(x*.8,.80,.03+z*.5),(x*1.3,.52,.03+z)));names.append(B[-1][0])
ix={n_:i for i,n_ in enumerate(names)};NB=len(names)
def full(d):
    F=np.zeros((len(d['POSITION']),NB),np.float32);np.add.at(F,(np.arange(len(F))[:,None],d['JOINTS_0'].astype(int)),d['WEIGHTS_0'].astype(np.float32));return F
def spread(y,ys):   # share of the head and of each bone of a chain at height y (ys: tops of the bones, falling)
    w=[];prev=np.ones(len(y))
    for i in range(len(ys)):
        t=r(ys[i]+.022,ys[i]-.045,y);w.append(prev*(1-t));prev=prev*t
    w.append(prev);return np.stack(w,1)   # head, b1, b2, ...
# --- groups of triangles
x,y,z=c.T
E=np.r_[T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]];ek=np.sort(E,1);ek=ek[:,0]*n+ek[:,1];o=np.argsort(ek);t3=np.tile(np.arange(len(T)),3)[o];same=ek[o][1:]==ek[o][:-1];ea,eb=t3[1:][same],t3[:-1][same]
A=coo_matrix((np.ones(2*len(ea)),(np.r_[ea,eb],np.r_[eb,ea])),(len(T),len(T))).tocsr()
from scipy.sparse.csgraph import connected_components as cc
back=lambda:(z<-.028-.10*(1.36-y).clip(0,.1))
low=y<1.36
cls=cl.copy()
cls[(cl==0)&(y>1.33)]=2                       # ties and beads go with the hair
for it in range(4):                           # crumbs of one class inside another
    changed=0
    for k in(2,3,1,4,0):
        m_=(cls==k)&(y<1.40);j=np.nonzero(m_)[0]
        if not len(j):continue
        nc,l=cc(A[j][:,j],False);size=np.bincount(l);bad=j[size[l]<45]
        if not len(bad):continue
        v=np.stack([np.asarray(A[bad]@((cls==q_)&~np.isin(np.arange(len(cls)),bad)).astype(float)).ravel() for q_ in range(5)],1);w=v.max(1)>0;cls[bad[w]]=v[w].argmax(1);changed+=w.sum()
    print('crumbs',changed)
line=lambda y:-.078-.37*np.clip(1.535-y,0,None)
g=np.zeros(len(T),int)                        # 0 torso 1 head 2 back hair 3 braids 4 ponytail 5 scarf 6 neck
hair=cls==2
g[(y>1.36)]=1
g[(cls==1)&(y>1.25)]=1
g[cls==3]=np.where(y[cls==3]<1.37,5,1)
g[hair&(y<1.47)&(z<-.02)&(np.abs(x)<.17)&(y>1.12)]=2
g[(cls==0)&(y>1.30)&(z<-.02)&(np.abs(x)<.14)&(z<-.06)]=2
br=(y<1.40)&(y>1.16)&(z>-.02)&(np.abs(x)>np.where(y<1.25,.066,.045))&(np.abs(x)<.125)&((z<.045)|(y<1.325));g[br&hair]=3
tie=(cls==0)&(y>1.245)&(y<1.295)&(z>.05)&(np.abs(x)>.075)&(np.abs(x)<.122);g[tie]=3
g[hair&(y<=1.36)&(g==0)&(y>1.30)]=1
g[(y>1.40)&(z<line(y))&(y<1.66)]=4
for it in range(4):                           # crumbs of a group go to the group around them
    for k in(5,0,3,2,1):
        j=np.nonzero(g==k)[0];nc,l=cc(A[j][:,j],False);size=np.bincount(l);bad=j[size[l]<(60 if k in(0,5) else 40)]
        if not len(bad):continue
        inb=np.zeros(len(g),bool);inb[bad]=1;v=np.stack([np.asarray(A[bad]@((g==q_)&~inb).astype(float)).ravel() for q_ in range(6)],1);w=v.max(1)>0;g[bad[w]]=v[w].argmax(1)
# --- weights as functions of place, so that a strand never tears
def col(x):   # share of right, middle, left column
    t=np.clip(x/.085,-1,1);a=np.abs(t);a=a*a*(3-2*a);return np.stack([np.where(t<0,a,0),1-a,np.where(t>0,a,0)],1)
def W_back(P):
    F=np.zeros((len(P),NB),np.float32);s_=spread(P[:,1],Y[:3]);k=col(P[:,0]);F[:,ix['Head']]=s_[:,0]
    for i in range(3):
        for j,nm in enumerate(X):F[:,ix[f'{nm}{i+1}']]=s_[:,i+1]*k[:,j]
    return F
def W_line(P,pts,nm,first):
    pts=np.array(pts);best=np.full(len(P),9.);at=np.zeros(len(P))
    for i in range(3):
        d=pts[i+1]-pts[i];t=((P-pts[i])@d)/(d@d);tc=np.clip(t,0 if i else -.5,1 if i<2 else 1.5);e=np.linalg.norm((P-pts[i]-tc[:,None]*d)*np.array([.3,1,1]),axis=1);k=e<best;best[k]=e[k];at[k]=i+tc[k]
    F=np.zeros((len(P),NB),np.float32);prev=np.ones(len(P))
    for i in range(3):
        t=r(i-.22 if i else first[0],i+.38 if i else first[1],at);F[:,ix['Head'] if i==0 else ix[f'{nm}{i}']]+=prev*(1-t);prev=prev*t
    F[:,ix[f'{nm}3']]+=prev;return F
own=full(h)
def W_head(P,sk):
    F=np.zeros((len(P),NB),np.float32);rad=np.hypot(P[:,0],P[:,2]-.012);t=sk*r(1.385,1.315,P[:,1])*r(.085,.060,rad)
    t2=r(1.335,1.285,P[:,1])*t;F[:,ix['Neck']]=t*(1-.45*t2);F[:,ix['Spine2']]=.45*t*t2;F[:,ix['Head']]=1-t;return F
def W_scarf(P):
    m_=vg==0;d_,j_=KD(VP[m_]).query(P,k=30);w_=1/(d_+.006)**2;w_/=w_.sum(1,keepdims=True);F=(clean(own)[vi[m_]][j_]*w_[...,None]).sum(1)
    t=(r(1.30,1.375,P[:,1])*r(.004,.03,d_[:,0])*.55)[:,None];F*=1-t;F[:,ix['Neck']]+=t[:,0];return F
def W_braid(P):
    F=W_scarf(P);t=r(1.305,1.395,P[:,1])[:,None];F*=1-t;F[:,ix['Head']]+=t[:,0]
    t=r(1.268,1.215,P[:,1])
    for nm,k in(('braidR1',P[:,0]<0),('braidL1',P[:,0]>=0)):q_=t*k;F*=(1-q_)[:,None];F[:,ix[nm]]+=q_
    return F
def clean(F):
    e=F[:,ix['Head']]+F[:,ix['Neck']]+F[:,ix['HeadTop_End']];F=F.copy();F[:,[ix['Head'],ix['Neck'],ix['HeadTop_End']]]=0
    for k in names:
        if k.startswith('Bone_') or k=='headfront':F[:,ix[k]]=0
    F[:,ix['Spine2']]+=1-F.sum(1);return F
key=I*8+g[:,None];u,inv=np.unique(key,return_inverse=True);vi,vg=u//8,u%8;NI=inv.reshape(-1,3);VP=P[vi]
skv=np.zeros(len(P));np.maximum.at(skv,I.ravel(),np.repeat((cls==1).astype(float),3))
F=clean(own)[vi]
for k,fn in((1,lambda P_:W_head(P_,skv[vi[vg==1]])),(2,W_back),(3,W_braid),(4,lambda P_:W_line(P_,PONY,'pony',(.45,1.1))),(5,W_scarf)):
    m_=vg==k;F[m_]=fn(VP[m_]);print(k,m_.sum())
# --- an under layer beneath hair and braids, where Meshy left no jacket and no scarf
import pymeshlab as ml
bd=D[1];bk=bd['POSITION'][:,1]>.9;tq=np.isin(vg,(0,5));SP=VP[tq];SN=h['NORMAL'][vi[tq]]
ms=ml.MeshSet();ms.add_mesh(ml.Mesh(vertex_matrix=np.r_[SP,bd['POSITION'][bk]].astype(float),v_normals_matrix=np.r_[SN,bd['NORMAL'][bk]].astype(float)))
ms.generate_surface_reconstruction_screened_poisson(depth=7,samplespernode=3.,pointweight=2.)
ms.apply_coord_laplacian_smoothing(stepsmoothnum=3);m=ms.current_mesh();V=m.vertex_matrix();FT=m.face_matrix();ce=V[FT].mean(1)
nz=np.cross(V[FT[:,1]]-V[FT[:,0]],V[FT[:,2]]-V[FT[:,0]]);vn=np.zeros_like(V)
for q_ in range(3):np.add.at(vn,FT[:,q_],nz)
vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12
dd=KD(np.r_[SP,bd['POSITION'][bk]]).query(ce)[0];ok=(ce[:,1]>1.13)&(ce[:,1]<1.37)&(np.abs(ce[:,0])<.17)&(dd>.006)&~((ce[:,2]>.05)&(ce[:,1]<1.235))&~((np.abs(ce[:,0])>.13)&(ce[:,1]<1.25))
for _ in range(2):   # a rim under the edges that are there
    t_=np.zeros(len(V),bool);t_[FT[ok].ravel()]=1;ok|=t_[FT].any(1)&(ce[:,1]>1.12)
FT=FT[ok];uq,iv=np.unique(FT,return_inverse=True);V=V[uq];vn=vn[uq];FT=iv.reshape(-1,3);V=V-vn*.005
rad=np.hypot(V[:,0]/1.25,V[:,2]-.02);d5=KD(VP[vg==5]).query(V)[0];d0=KD(VP[vg==0]).query(V)[0];red=(rad<.075)|(V[:,1]>1.31)|(d5<d0+.004);ce=V[FT].mean(1);fr=red[FT].sum(1)>1
Lb=cv2.cvtColor(cv2.imread('/tmp/j/hc2.jpg'),cv2.COLOR_BGR2LAB).astype(int);px=(U*Lb.shape[0]).astype(int).clip(0,Lb.shape[0]-1);cv_=Lb[px[:,1],px[:,0]]
def plain(k):   # a point of that cloth with its middle colour
    j=np.unique(vi[vg==k]) if k==5 else np.unique(I[(cls==4)&(g==0)]);j=j[cv_[j][:,2]<119] if k==0 else j;md=np.median(cv_[j],0)-np.array([0,9,10])*(k==5);print('colour',k,md);return U[j[np.abs(cv_[j]-md).sum(1).argmin()]]
u5,u4=plain(5),plain(0)
VV=V[FT].reshape(-1,3);NN=vn[FT].reshape(-1,3);UU=np.repeat(np.where(fr[:,None],u5,u4),3,0)
F=np.r_[F,W_scarf(VV)];k0=len(vi);vi=np.r_[vi,len(P)+np.arange(len(VV))];NI=np.r_[NI,k0+np.arange(len(VV)).reshape(-1,3)];print('under layer',len(FT))
h['POSITION']=np.r_[P,VV].astype('f4');h['NORMAL']=np.r_[h['NORMAL'],NN];h['TEXCOORD_0']=np.r_[U,UU]
def save(i,d,vi,I,F):
    top=np.argsort(-F,1)[:,:4];v=np.take_along_axis(F,top,1);v/=v.sum(1,keepdims=True);top[v<1e-4]=0
    for n_,a,t in(('pos',d['POSITION'][vi],'<f4'),('nor',d['NORMAL'][vi],'<f4'),('uv',d['TEXCOORD_0'][vi],'<f4'),('jo',top,'u1'),('we',v,'<f4'),('i',I.ravel(),'<u4')):a.astype(t).tofile(f'f{i}_{n_}.bin')
save(0,h,vi,NI,F)
b_=D[1];FB=clean(full(b_));Q=b_['POSITION']
# tunic: the share that hangs on a thigh hands over to a bone that can swing, more towards the hem
lb=cv2.cvtColor((cv2.imread('/tmp/j/bc2.jpg')/255).astype(np.float32),cv2.COLOR_BGR2LAB);uv=b_['TEXCOORD_0'];C=cv2.GaussianBlur(lb,(0,0),4)[(uv[:,1]*4096).astype(int).clip(0,4095),(uv[:,0]*4096).astype(int).clip(0,4095)]
hem=r(.78,.55,Q[:,1])*(Q[:,1]>.45)*(np.abs(Q[:,0])<.27);print('tunic zone',(hem>0).sum())
np.savez('body.npz',Q=Q,F=FB,C=C,hem=hem)
from hemcut import legs_of
BI=b_['I'].reshape(-1,3).astype(int);Lg,W3=legs_of(Q.astype(float),BI,C[BI].mean(1))
# the tunic hangs from the belt: hips at the top, its own bones towards the hem
FT_=FB.copy();yy=Q[:,1];inz=(np.abs(Q[:,0])<.27)&(yy>.40)&(yy<.86)
t=r(.84,.70,yy)*inz;arm=sum(FB[:,ix[k]] for k in names if any(q_ in k for q_ in('Arm','Hand','Shoulder')));t=t*(arm<.02);isT=np.zeros(len(Q),bool);isT[BI[~Lg].ravel()]=1
Lw=r(-.045,.045,Q[:,0]);Fw=r(-.05,.08,Q[:,2]);k=isT&(t>0);G_=np.zeros_like(FB);G_[:,ix['Hips']]=1-t
for s_,m_ in(('Left',Lw),('Right',1-Lw)):G_[:,ix[f'tunic{s_}Front']]+=t*m_*Fw;G_[:,ix[f'tunic{s_}Back']]+=t*m_*(1-Fw)
up=r(.80,.86,yy)[:,None];FT_[k]=(G_*(1-up)+FB*up)[k]
# legs and tunic get points of their own; the legs go on upwards under the tunic
key=BI*2+Lg[:,None];uq,iv=np.unique(key,return_inverse=True);bv=uq//2;bl=uq%2==1;BI2=iv.reshape(-1,3);FF=np.where(bl[:,None],FB[bv],FT_[bv]);PB=Q[bv].copy();NB_=b_['NORMAL'][bv].copy();UB=b_['TEXCOORD_0'][bv].copy()
tl=W3[Lg];rep=np.zeros(W3.max()+1,int);rep[tl.ravel()]=BI2[Lg].ravel();ed=np.r_[tl[:,[0,1]],tl[:,[1,2]],tl[:,[2,0]]];sk=np.sort(ed,1);_,i1,ct=np.unique(sk,axis=0,return_index=True,return_counts=True);ed=ed[i1[ct==1]];ed=ed[PB[rep[ed]][:,:,1].min(1)>.44]
e2=rep[ed];rv,ri=np.unique(e2,return_inverse=True);ri=ri.reshape(-1,2);J_={s_:np.linalg.inv(ib[ix[s_+'UpLeg']])[:3,3] for s_ in('Left','Right')};base=PB[rv];lay=[rv];TB=[];N0=len(PB)
for q_ in(.35,.7,1.):
    top=np.where((base[:,0]>0)[:,None],J_['Left'],J_['Right']);np_=base+(top-base)*np.array([.7*q_**.5,q_,.7*q_**.5]);np_[:,1]=np.maximum(np_[:,1],base[:,1])
    new=len(PB)+np.arange(len(rv));PB=np.r_[PB,np_.astype(PB.dtype)];NB_=np.r_[NB_,NB_[rv]];UB=np.r_[UB,UB[rv]+(np.random.default_rng(3).normal(0,.0,(len(rv),2))).astype(UB.dtype)];w_=FF[rv].copy()
    h_=.35*q_;w_*=1-h_;w_[:,ix['Hips']]+=h_;FF=np.r_[FF,w_];lo=lay[-1];TB+=[np.stack([lo[ri[:,1]],lo[ri[:,0]],new[ri[:,0]]],1),np.stack([lo[ri[:,1]],new[ri[:,0]],new[ri[:,1]]],1)];lay.append(new)
BI2=np.r_[BI2,*TB];print('legs',Lg.sum(),'under the tunic',sum(map(len,TB)))
b_=dict(POSITION=PB,NORMAL=NB_,TEXCOORD_0=UB);save(1,b_,np.arange(len(PB)),BI2,FF)
bind={k:np.linalg.inv(ib[i]) for i,k in enumerate(names[:len(ib)])};out=[]
for nm,p,a,e in B:
    w=np.eye(4);w[:3,3]=a;loc=np.linalg.inv(bind[p])@w;bind[nm]=w
    out.append(dict(name=nm,parent=p,local=loc.T.ravel().tolist(),ibm=np.linalg.inv(w).T.ravel().tolist(),tail=(np.array(e)-a).tolist()))
json.dump(out,open('bones.json','w'));print(len(out),'new bones',NB,'joints')
if len(sys.argv)>1:
    from glbout import write
    pal=np.array([[90,90,90],[150,200,255],[0,120,255],[60,220,60],[200,40,200],[60,0,200],[200,80,0],[0,0,0]],np.uint8);cv2.imwrite('pal.jpg',np.repeat(np.repeat(pal[None],32,0),32,1),[1,100])
    V=P[I].reshape(-1,3);N=h['NORMAL'][I].reshape(-1,3);u=np.c_[(np.repeat(g,3)+.5)/8,np.full(len(V),.5)];write('cls.glb',[('c',V,N,u,np.arange(len(V)).reshape(-1,3),'pal.jpg','fl.jpg','ro.jpg')])

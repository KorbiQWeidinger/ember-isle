import os, sys, io; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
exec(open('sel.py').read())
from glb import GLB
from scipy.sparse.csgraph import connected_components
staff=pale&(z<-0.10)&(x>-0.06)&(x<0.37)&(y>0.64)
top=pale&(z<-0.03)&(x>0.12)&(x<0.4)&(y>1.36)
lim=((z<-0.09)&(x>-0.07)&(y>0.8))|((z<-0.125)&(x>0.0)&(y>0.6))|((x>0.12)&(y>1.36)&(z<-0.02))
staff=dilate((staff|top)&lim,3,limit=lim)
crown=(pale&(y>1.555))|(y>1.67)
crown=dilate(crown,2,limit=(y>1.54))&~staff

from scipy.spatial import cKDTree as _T
_mir=v.copy(); _mir[:,0]*=-1
_d,_=_T(_mir[(x<-0.1)]).query(v)
asym=(_d>0.018)&(x>0.15)&(y>0.85)&~((y<1.05)&(z>0.04))
leaf=dilate(asym,1,limit=(x>0.14)&(y>0.84))
palish=(mx>0.35)&(sat<0.35)
scrap=dilate(pale&(x>0.2)&(y>0.7)&(y<1.3)&(z<0.06),3,limit=palish&(x>0.18)&(y>0.68)&(y<1.32))
low=staff&(y<0.9)
staff=(staff&~low)|leaf|scrap
loop=dilate(pale&(y>1.42)&(z<-0.02)&(np.abs(x)<0.09),2,limit=palish&(y>1.4)&(z<0))
loop=dilate(loop,3,limit=(y>1.4)&(z<-0.02)&(np.abs(x)<0.11))
crown=crown|loop
C=np.array([0,1.535,0.01]); R=np.array([0.098,0.112,0.105])
rho=np.linalg.norm((v-C)/R,axis=1)
proj=crown&(((rho<1.7)&(y<1.74))|loop)
dele=staff|(crown&~proj)
v2=v.copy()
v2[proj]=C+(v[proj]-C)/rho[proj,None]*1.0

from scipy.spatial import cKDTree
sk=(~low)&(~staff)&(z<0)&(y>0.5)&(y<1.0)
tr=cKDTree(v[sk][:,:2]); skv=v[sk]; skc=c[sk]
idx=np.where(low)[0]
cloth=np.zeros((len(v),3))
for i in idx:
    nb=tr.query_ball_point(v[i,:2],0.035)
    if not nb: continue
    zz=skv[nb,2]; v2[i,2]=zz.min()-0.002
    g=[k for k in nb if (skc[k].max()-skc[k].min())/max(skc[k].max(),1e-6)>0.2]
    cloth[i]=np.median(skc[g if g else nb],0)
keep=~dele[F].any(1)
F2=F[keep]
# drop small floating pieces
# weld by position (UV seams split vertices)
_,wid=np.unique(np.round(v*2e4).astype(np.int64),axis=0,return_inverse=True); wid=wid.ravel()
W2=wid[F2]; n=wid.max()+1; e=np.vstack([W2[:,[0,1]],W2[:,[1,2]],W2[:,[2,0]]])
Ad=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n))
_,lab=connected_components(Ad,directed=False)
fl=lab[W2[:,0]]; cnt=np.bincount(fl)
F2=F2[cnt[fl]>len(F2)*0.01]
L=np.linalg.norm(v2[F2[:,[1,2,0]]]-v2[F2],axis=2)
spike=(L.max(1)>0.035)&(v2[F2][:,:,1].min(1)>1.38)&(pale|crown|(y>1.6))[F2].all(1)&False
F2=F2[~spike]
print('faces',len(F),'->',len(F2),'spikes',spike.sum())
skinish=(c[:,0]>c[:,2]*1.25)&(mx>0.45)
neck=skinish&(z<-0.01)&(y>1.3)&(y<1.52)&(np.abs(x)<0.08)
painted=proj[F2].all(1)

G=GLB('c.glb'); p=G.g['meshes'][0]['primitives'][0]
mat=G.g['materials'][0]; T=lambda k: G.g['textures'][k]['index' if False else 'source']
bi=G.g['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
ni=G.g['textures'][mat['normalTexture']['index']]['source']
base=Image.open(io.BytesIO(G.image(bi))).convert('RGB'); nrm=Image.open(io.BytesIO(G.image(ni))).convert('RGB')
W,H=base.size
hair=(~pale)&(y>1.42)&(y<1.6)&(np.abs(x)>0.07)&(z<0.05)
hc=tuple(int(t*255) for t in np.median(c[hair],0)); print('hair colour',hc)
uv=np.load('cuv.npy')
mask=Image.new('L',(W,H),0); dm=ImageDraw.Draw(mask)
for f in F2[painted]:
    dm.polygon([(uv[i,0]*W,uv[i,1]*H) for i in f],fill=255)
from PIL import ImageFilter
mask=mask.filter(ImageFilter.MaxFilter(5))
# cloth patch where the staff end lay on the skirt
lowf=low[F2].all(1)
cm=Image.new('L',(W,H),0); dc=ImageDraw.Draw(cm)
for f in F2[lowf]: dc.polygon([(uv[i,0]*W,uv[i,1]*H) for i in f],fill=255)
cm=cm.filter(ImageFilter.MaxFilter(5))
ccol=tuple(int(t*255) for t in np.median(cloth[low&(cloth.sum(1)>0)],0)); print('cloth',ccol)
# hair-like fill: base hair colour with streak noise
rng=np.random.default_rng(1)
noise=rng.normal(0,1,(H//4,W//4)); ni_=Image.fromarray(((noise*20)+128).clip(0,255).astype(np.uint8)).resize((W,H),Image.BILINEAR)
fill=(np.array(hc,float)[None,None]*(0.8+0.4*(np.asarray(ni_)/255.0))[...,None]).clip(0,255).astype(np.uint8)
base=Image.composite(Image.fromarray(fill),base,mask)
cfill=(np.array(ccol,float)[None,None]*(0.85+0.3*(np.asarray(ni_)/255.0))[...,None]).clip(0,255).astype(np.uint8)
base=Image.composite(Image.fromarray(cfill),base,cm)
mask=Image.fromarray(np.maximum(np.asarray(mask),np.asarray(cm)))
nrm=Image.composite(Image.new('RGB',(W,H),(128,128,255)),nrm,mask)
def jpg(im):
    b=io.BytesIO(); im.save(b,'JPEG',quality=88); return b.getvalue()
G.set_image(bi,jpg(base)); G.set_image(ni,jpg(nrm))
# new positions
pa=G.g['accessors'][p['attributes']['POSITION']]
bv=G.add_view(v2.astype(np.float32).tobytes(),34962)
G.g['accessors'].append({'bufferView':bv,'componentType':5126,'count':len(v2),'type':'VEC3','min':v2.min(0).tolist(),'max':v2.max(0).tolist()})
p['attributes']['POSITION']=len(G.g['accessors'])-1
G.set_indices(p,F2); G.save('s1.glb')
np.save('s1_F.npy',F2); np.save('s1_v.npy',v2)

# Skull cap: a hair-coloured ellipsoid inside the head, bound to the Head bone,
# so any gap left by the crown shows hair instead of the inside of the face.
G=GLB('s1.glb'); mesh=G.g['meshes'][0]; p=mesh['primitives'][0]
skin=G.g['skins'][0]; names=[G.g['nodes'][j]['name'] for j in skin['joints']]; hj=names.index('Head')
nu,nv=48,32
th=np.linspace(0,np.pi,nv); ph=np.linspace(0,2*np.pi,nu,endpoint=False)
T,P=np.meshgrid(th,ph,indexing='ij')
dirs=np.stack([np.sin(T)*np.cos(P),np.cos(T),np.sin(T)*np.sin(P)],-1).reshape(-1,3)
Rc=R*np.array([0.97,0.97,0.95])
sc=np.ones_like(dirs); low_=dirs[:,1]<0
sc[low_,1]=1.7; sc[low_,0]=1-0.2*(-dirs[low_,1])
pos=(C+dirs*Rc*sc).astype(np.float32)
nrm=dirs/(Rc*sc); nrm=(nrm/np.linalg.norm(nrm,axis=1,keepdims=True)).astype(np.float32)
idx=[]
for i in range(nv-1):
    for j in range(nu):
        a=i*nu+j; b=i*nu+(j+1)%nu; c_=a+nu; d=b+nu
        idx+=[a,c_,b,b,c_,d]
# keep only the cap behind/above the face so it never shows through the face
keep_v=~((pos[:,2]>C[2]-0.02)&(pos[:,1]<C[1]+0.06))
idx=np.array(idx).reshape(-1,3); idx=idx[keep_v[idx].all(1)]
def acc(arr,ctype,typ,target=34962,minmax=False):
    bv=G.add_view(np.ascontiguousarray(arr).tobytes(),target)
    a={'bufferView':bv,'componentType':ctype,'count':len(arr),'type':typ}
    if minmax: a['min']=arr.min(0).tolist(); a['max']=arr.max(0).tolist()
    G.g['accessors'].append(a); return len(G.g['accessors'])-1
J=np.zeros((len(pos),4),np.uint16); J[:,0]=hj
Wt=np.zeros((len(pos),4),np.float32); Wt[:,0]=1
G.g['materials'].append({'name':'cap','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[(hc[0]/255)**2.2*0.6,(hc[1]/255)**2.2*0.6,(hc[2]/255)**2.2*0.6,1],'metallicFactor':0,'roughnessFactor':0.95}})
mesh['primitives'].append({'attributes':{'POSITION':acc(pos,5126,'VEC3',minmax=True),'NORMAL':acc(nrm,5126,'VEC3'),
  'JOINTS_0':acc(J,5123,'VEC4'),'WEIGHTS_0':acc(Wt,5126,'VEC4')},
  'indices':acc(idx.astype(np.uint32).ravel(),5125,'SCALAR',34963),'material':len(G.g['materials'])-1})
G.save('s1.glb'); print('cap tris',len(idx))

# parts.py file.glb out n : splits a Meshy file into its n separate things by gaps in x, saves npz + textures
import sys,json,struct,numpy as np,io,time
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
f,out,n=sys.argv[1],sys.argv[2],int(sys.argv[3]);b=open(f,'rb').read();jl=struct.unpack('<I',b[12:16])[0];g=json.loads(b[20:20+jl]);B=b[28+jl:]
print([ (m['name'] if 'name' in m else '',len(m['primitives'])) for m in g['meshes']],g['nodes'][:4],g['materials'],g.get('extensionsUsed'))
def acc(i):
    a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];t={5126:'f4',5125:'u4',5123:'u2'}[a['componentType']];c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    return np.frombuffer(B,t,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
p=g['meshes'][0]['primitives'][0];P=acc(p['attributes']['POSITION']);UV=acc(p['attributes']['TEXCOORD_0']);F=acc(p['indices']).reshape(-1,3).astype('i8')
m=g['materials'][p['material']];pb=m['pbrMetallicRoughness']
def img(k,name):
    s=g['textures'][k['index']];s=s.get('source',s.get('extensions',{}).get('EXT_texture_webp',{}).get('source'));v=g['bufferViews'][g['images'][s]['bufferView']];i=Image.open(io.BytesIO(B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGB');i.save(f'{out}_{name}.png',compress_level=1);print(name,i.size)
img(pb['baseColorTexture'],'color')
if 'metallicRoughnessTexture' in pb: img(pb['metallicRoughnessTexture'],'orm')
if 'normalTexture' in m: img(m['normalTexture'],'normal')
print('emissive' ,m.get('emissiveTexture'))

_,w=np.unique(np.round(P*1e5).astype('i8'),axis=0,return_inverse=True);w=w.ravel();W=w[F];k=w.max()+1
c=connected_components(coo_matrix((np.ones(len(F)*2),(np.r_[W[:,0],W[:,1]],np.r_[W[:,1],W[:,2]])),shape=(k,k)),directed=False)[1][W[:,0]]
nc=c.max()+1;Q=P[F];lo=np.full((nc,3),9.);hi=np.full((nc,3),-9.);np.minimum.at(lo,c,Q.min(1));np.maximum.at(hi,c,Q.max(1));size=np.bincount(c,minlength=nc)
g_=[]
for i in np.argsort(-size):
    if size[i]<50: continue
    m_=(lo[i]+hi[i])/2
    for q in g_:
        if (m_[:2]>q[0][:2]-.01).all() and (m_[:2]<q[1][:2]+.01).all(): q[2].append(i);q[0]=np.minimum(q[0],lo[i]);q[1]=np.maximum(q[1],hi[i]);break
    else: g_.append([lo[i],hi[i],[i]])
for j,(a,b_,l) in enumerate(g_):
    f_=F[np.isin(c,l)];u,ix=np.unique(f_,return_inverse=True);np.savez(f'{out}{j}_hi.npz',P=P[u],F=ix.reshape(-1,3),UV=UV[f_]);print(j,len(f_),len(l),a.round(3),b_.round(3))

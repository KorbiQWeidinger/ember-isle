import json,struct,numpy as np,time
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
f=open('set.glb','rb');f.seek(12);n=struct.unpack('<I',f.read(4))[0];f.read(4);j=json.loads(f.read(n));l=struct.unpack('<I',f.read(4))[0];f.read(4);B=f.read(l)
def acc(i,k,T):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];return np.frombuffer(B,T,offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*k).reshape(-1,k)
q=j['meshes'][0]['primitives'][0];P=acc(0,3,'<f4');UV=acc(1,2,'<f4');N=acc(2,3,'<f4');I=acc(3,1,'<u4').reshape(-1,3)
for k,im in enumerate(j['images']):
    v=j['bufferViews'][im['bufferView']];open(f'tex{k}.'+im['mimeType'][6:].replace('jpeg','jpg'),'wb').write(B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])
_,w=np.unique(P.copy().view('V12').ravel(),return_inverse=True);W=w[I];M=w.max()+1
c,L=connected_components(coo_matrix((np.ones(len(I)*2,'i1'),(np.r_[W[:,0],W[:,1]],np.r_[W[:,1],W[:,2]])),(M,M)),directed=False)
t=np.bincount(L[W[:,0]]);order=np.argsort(-t)
for name,k in zip(['coat','boot','guard','belt'],order):
    F=I[L[W[:,0]]==k];vs,F2=np.unique(F,return_inverse=True);F2=F2.reshape(-1,3)
    p=P[vs];_,ww=np.unique(w[vs],return_inverse=True);wp=np.zeros((ww.max()+1,3),'f4');wp[ww]=p
    np.savez(name+'_hi.npz',P=wp,F=ww[F2].astype('i4'),UV=UV[vs][F2].astype('f4'))
    print(name,len(F),len(wp),p.min(0).round(3),p.max(0).round(3))

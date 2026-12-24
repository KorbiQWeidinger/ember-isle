"""sheet.glb -> connected pieces, grouped where their boxes touch; prints a table"""
import trimesh,numpy as np,sys
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
n=sys.argv[1];s=trimesh.load(n+'.glb',process=False);k,g=next(iter(s.geometry.items()));T=s.graph.get(s.graph.geometry_nodes[k][0])[0]
v=trimesh.transform_points(g.vertices,T);f=np.asarray(g.faces);uv=np.asarray(g.visual.uv);m=g.visual.material
for a in('baseColorTexture','metallicRoughnessTexture','normalTexture','emissiveTexture'):
    t=getattr(m,a,None);print(a,t and t.size)
    if t:t.convert('RGB').save(f'{n}_{a[:4]}.png',compress_level=1)
u,inv=np.unique(np.round(v,6),axis=0,return_inverse=True);F=inv.ravel()[f];e=np.r_[F[:,:2],F[:,1:]]
c,l=cc(coo_matrix((np.ones(len(e),'i1'),(e[:,0],e[:,1])),shape=(len(u),)*2),directed=False);fl=l[F[:,0]]
lo=np.full((c,3),9e9);hi=-lo;P=u[F]
np.minimum.at(lo,fl,P.min(1));np.maximum.at(hi,fl,P.max(1));cnt=np.bincount(fl,minlength=c)
g=np.arange(c)                                    # join boxes that overlap in x and y (front view)
def find(i):
    while g[i]!=i:i=g[i]
    return i
o=[i for i in np.argsort(-cnt) if cnt[i]>30]
ch=True
B={i:[lo[i].copy(),hi[i].copy(),[i]] for i in o}
while ch:
    ch=False;K=list(B)
    for a in range(len(K)):
        for b in range(a+1,len(K)):
            A,C=B[K[a]],B[K[b]]
            if (A[0]<C[1]-1e-3).all() and (C[0]<A[1]-1e-3).all():
                A[0]=np.minimum(A[0],C[0]);A[1]=np.maximum(A[1],C[1]);A[2]+=C[2];del B[K[b]];ch=True;break
        if ch:break
for i,(a,b,q) in enumerate(sorted(B.values(),key=lambda x:x[0][0])):
    k=np.isin(fl,q);used,ix=np.unique(F[k],return_inverse=True);np.savez(f'{n}_{i}_hi.npz',P=u[used],F=ix.reshape(-1,3),UV=uv[f[k]]);print(i,len(q),k.sum(),a.round(3),b.round(3),(b-a).round(3))

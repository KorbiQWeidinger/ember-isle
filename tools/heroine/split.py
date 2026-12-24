"""body.glb and clothes.glb as delivered -> their unconnected pieces and pictures"""
import trimesh,numpy as np
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
def rd(f):
    s=trimesh.load(f,process=False);n,g=next(iter(s.geometry.items()));T=s.graph.get(s.graph.geometry_nodes[n][0])[0]
    return trimesh.transform_points(g.vertices,T),np.asarray(g.faces),np.asarray(g.visual.uv),g.visual.material
def sv(n,v,f,uv):
    u,inv=np.unique(np.round(v,6),axis=0,return_inverse=True);F=inv.ravel()[f];ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]);F=F[ok]
    used=np.unique(F);m=np.zeros(len(u),int);m[used]=np.arange(len(used));np.savez(n+'_hi.npz',P=u[used],F=m[F],UV=uv[f][ok]*[1,-1]+[0,1]);print(n,len(used),len(F),u[used].min(0),u[used].max(0))
def tex(n,m):
    for k,t in(('color',m.baseColorTexture),('orm',m.metallicRoughnessTexture),('normal',m.normalTexture)): t.convert('RGB').save(f'src/{n}_{k}.png',compress_level=1)
v,f,uv,m=rd('src/body.glb');tex('body',m);sv('body',v,f,uv)
v,f,uv,m=rd('src/clothes.glb');tex('clothes',m)
u,inv=np.unique(np.round(v,6),axis=0,return_inverse=True);F=inv.ravel()[f];e=np.r_[F[:,:2],F[:,1:]]
k,l=cc(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(u),)*2),directed=False);fl=l[F[:,0]]
for i,n in zip(np.argsort(-np.bincount(fl)),['coat','trousers','bootR','bootL','band']): sv(n,v,f[fl==i],uv)

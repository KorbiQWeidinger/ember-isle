import numpy as np
from scipy.spatial.transform import Rotation as R
from scipy.spatial import ConvexHull
for j,to,name in((0,(0,1,0),'pedestal'),(1,(0,0,1),'rune'),(2,(0,0,1),'gem'),(3,(0,0,1),'key')):
    z=np.load(f'menu{j}_hi.npz');P,F=z['P'].astype('f8'),z['F'];n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);a=np.linalg.norm(n,axis=1);ok=a>1e-14;n=n[ok]/a[ok,None];a=a[ok]
    v=np.array(to,float);guess=v if j==0 else np.array([0,.6,.8]) if np.ptp(P[:,2])>.3 and j!=3 else np.array([0,.3,.95])
    best=max(((lambda d:(a[(n@d)>.985].sum(),tuple(d)))(d/np.linalg.norm(d)) for d in [np.array([x,y,1.]) if j else np.array([x,1.,y]) for x in np.linspace(-.3,.3,13) for y in np.linspace(-.6,1.6,45)]))
    d=np.array(best[1])
    for _ in range(12):
        s=(n@d)>.97;d=(n[s]*a[s,None]).sum(0);d/=np.linalg.norm(d)
    r=R.align_vectors([v],[d])[0];Q=r.apply(P)
    # turn in the plane: smallest box, then diamond or square
    if j:
        h=Q[:,:2][ConvexHull(Q[:,:2]).vertices];ang=min(np.linspace(-20,20,401),key=lambda t:(lambda q:np.ptp(q,0).prod())(h@np.array([[np.cos(np.radians(t+(45 if j<3 else 0))),-np.sin(np.radians(t+(45 if j<3 else 0)))],[np.sin(np.radians(t+(45 if j<3 else 0))),np.cos(np.radians(t+(45 if j<3 else 0)))]])))
        Q=Q@R.from_euler('z',ang,degrees=True).as_matrix().T.T if False else Q@np.array([[np.cos(np.radians(ang)),-np.sin(np.radians(ang)),0],[np.sin(np.radians(ang)),np.cos(np.radians(ang)),0],[0,0,1]])
    else: ang=0
    print(name,'normal',d.round(3),'turn',round(ang,1),'size',np.ptp(Q,0).round(3))
    np.savez(f'menu{j}_hi.npz',P=Q.astype('f4'),F=F,UV=z['UV'])

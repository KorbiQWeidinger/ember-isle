import numpy as np
from glbany import read
from scipy.spatial import cKDTree as T
B=read('s.glb');H=read('H500.glb');P,Q=B[0],H[0];BN,HN=B[1],H[1];r=np.random.default_rng(0)
k=(P[:,1]>.30)&(P[:,1]<.72)&(abs(P[:,0])<.30);K=.05;t=T(np.c_[P[k],BN[k]*K]);up=P[k]
for name,sel in(('torso',(Q[:,1]<-.30)&(Q[:,1]>-.9)&(abs(Q[:,0])<.62)),('all',(Q[:,1]>-.8)&(abs(Q[:,0])<.7))):
    j=np.nonzero(sel)[0];j=r.choice(j,8000);q=Q[j];qn=HN[j];best=None
    tt=t if name=='torso' else T(np.c_[P,BN*K]);U0=up if name=='torso' else P
    for s0 in np.linspace(.22,.42,11):
        for oy in(.55,.6,.65,.7):
            s=s0;R=np.eye(3);o=np.array([0,oy,0.])
            for it in range(40):
                x=s*q@R.T+o;d,i=tt.query(np.c_[x,qn@R.T*K],workers=-1);m=d<np.quantile(d,.75);a=q[m];b=U0[i[m]]
                am,bm=a.mean(0),b.mean(0);u,S,V=np.linalg.svd((b-bm).T@(a-am));D=np.diag([1,1,np.linalg.det(u@V)]);R=u@D@V;s=(S*np.diag(D)).sum()/((a-am)**2).sum();o=bm-s*R@am
            e=np.sqrt((d[m]**2).mean())/s
            if s>.15 and(best is None or e<best[0]):best=(e,s,R,o,s0,oy)
    e,s,R,o,*z=best;print(name,'err',round(e,4),'scale',round(s,4),'o',o.round(4),'angles',np.degrees([R[2,1],R[0,2],R[1,0]]).round(2),z);np.savez(f'al_{name}.npz',s=s,R=R,o=o)

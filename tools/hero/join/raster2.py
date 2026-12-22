"""python raster.py model.glb out.npz : place, normal and the two texture directions of every texel of the head"""
import sys,numpy as np
from glbany import read
P,N,UV,I=read(sys.argv[1]);S=4096;q=P[I][:,:,1];I=I[(q.max(1)>float(sys.argv[3]))&(q.min(1)<float(sys.argv[4]))];Q=UV*S-.5
e1,e2=P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]];a1,a2=UV[I[:,1]]-UV[I[:,0]],UV[I[:,2]]-UV[I[:,0]];fn=np.cross(e1,e2);k=(fn**2).sum(1)[:,None]+1e-24
g1=np.cross(e2,fn)/k;g2=np.cross(fn,e1)/k;GU=g1*a1[:,:1]+g2*a2[:,:1];GV=g1*a1[:,1:]+g2*a2[:,1:]
A=Q[I];lo=(np.floor(A.min(1)).astype(int)-2).clip(0,S);hi=(np.ceil(A.max(1)).astype(int)+3).clip(0,S);best=np.full((S,S),-9.,np.float32);T=np.full((S,S),-1,np.int32);W2=np.zeros((S,S,2),np.float32)
d=(A[:,1,1]-A[:,2,1])*(A[:,0,0]-A[:,2,0])+(A[:,2,0]-A[:,1,0])*(A[:,0,1]-A[:,2,1])
for t in np.nonzero(abs(d)>1e-9)[0]:
    a,b,c=A[t];x=np.arange(lo[t,0],hi[t,0])[None];y=np.arange(lo[t,1],hi[t,1])[:,None]
    u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d[t];v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d[t];h=abs(d[t]);l=[np.hypot(*(b-c)),np.hypot(*(c-a)),np.hypot(*(a-b))]
    m=np.minimum(np.minimum(u*h/l[0],v*h/l[1]),(1-u-v)*h/l[2]);s=np.s_[lo[t,1]:hi[t,1],lo[t,0]:hi[t,0]];k=(m>-2)&(np.minimum(m,0)>best[s]);best[s][k]=np.minimum(m,0)[k];T[s][k]=t;W2[s][k]=np.stack([u[k],v[k]],1)
yy,xx=np.nonzero(T>=0);t=T[yy,xx];w=W2[yy,xx];w=np.c_[w,1-w.sum(1)][...,None];p=(P[I[t]]*w).sum(1);n=(N[I[t]]*w).sum(1);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9
np.savez(sys.argv[2],yy=yy,xx=xx,pos=p.astype('f4'),nor=n.astype('f4'),gu=GU[t].astype('f4'),gv=GV[t].astype('f4'));print(len(I),len(yy))

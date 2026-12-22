import numpy as np
def finer(P,N,U,I,where,size,rounds=4):
    """splits edges longer than size inside where(points); neighbours stay joined"""
    I=I.copy()
    for _ in range(rounds):
        E=np.stack([I[:,[0,1]],I[:,[1,2]],I[:,[2,0]]],1);S=np.sort(E,2);a,b=P[S[...,0]],P[S[...,1]];m=(np.linalg.norm(a-b,axis=2)>size)&where((a+b)/2)
        # the same place can carry two points (texture seams): decision depends on places only, so both sides split alike
        if not m.any():break
        key=S[...,0].astype(np.int64)*len(P)+S[...,1];u,inv=np.unique(key[m],return_inverse=True);i,j=u//len(P),u%len(P);n=N[i]+N[j];n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
        M=np.full(m.shape,-1);M[m]=len(P)+inv;P=np.r_[P,(P[i]+P[j])/2];N=np.r_[N,n];U=np.r_[U,(U[i]+U[j])/2];c=m.sum(1);out=[I[c==0]]
        k=c==3;A,B=I[k],M[k];out+=[np.stack(t,1) for t in((A[:,0],B[:,0],B[:,2]),(B[:,0],A[:,1],B[:,1]),(B[:,2],B[:,1],A[:,2]),(B[:,0],B[:,1],B[:,2]))]
        for r in range(3):
            A=np.roll(I,-r,1);B=np.roll(M,-r,1);w=np.roll(m,-r,1)
            k=(c==1)&w[:,0];out+=[np.stack((A[k,0],B[k,0],A[k,2]),1),np.stack((B[k,0],A[k,1],A[k,2]),1)]
            k=(c==2)&w[:,0]&w[:,1];out+=[np.stack((A[k,0],B[k,0],B[k,1]),1),np.stack((B[k,0],A[k,1],B[k,1]),1),np.stack((A[k,0],B[k,1],A[k,2]),1)]
        I=np.concatenate(out)
    return P,N,U,I

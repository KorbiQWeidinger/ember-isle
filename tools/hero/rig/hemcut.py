"""which triangles of the body are legs and which are tunic: the cheapest cut between knees and belt, along folds and changes of colour"""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import maximum_flow,breadth_first_order
def legs_of(Q,I,Ct):
    """Ct: Lab colour of each triangle. True for legs"""
    _,w=np.unique((Q*2e5).round().astype(int),axis=0,return_inverse=True);T=w.ravel()[I];n=T.max()+1;V=Q[I];c=V.mean(1);N=np.cross(V[:,1]-V[:,0],V[:,2]-V[:,0]);ar=np.linalg.norm(N,axis=1)/2;N/=2*ar[:,None]+1e-12
    zone=(c[:,1]>.36)&(c[:,1]<.95)&(np.abs(c[:,0])<.27);J=np.flatnonzero(zone);m=len(J)
    E=np.r_[T[J][:,[0,1]],T[J][:,[1,2]],T[J][:,[2,0]]];ln=np.linalg.norm(np.r_[V[J,0]-V[J,1],V[J,1]-V[J,2],V[J,2]-V[J,0]],axis=1);k=np.sort(E,1);k=k[:,0]*n+k[:,1];o=np.argsort(k,kind='stable');t=np.tile(np.arange(m),3)[o];s=k[o][1:]==k[o][:-1];a,b,l=t[1:][s],t[:-1][s],ln[o][1:][s]
    d=c[J[b]]-c[J[a]];fold=((d*N[J[a]]).sum(1)>0)*np.arccos(np.clip((N[J[a]]*N[J[b]]).sum(1),-1,1))   # only creases that go inwards
    dc=np.linalg.norm((Ct[J[a]]-Ct[J[b]])*[.4,1,1],axis=1)
    cap=l*(.03+np.exp(-fold/.35)*np.exp(-dc/14))
    src=np.zeros(m);snk=np.zeros(m);y=c[J,1];A=ar[J];L_=Ct[J]
    src[y<.44]=9;snk[y>.82]=9;snk+=A*25*((L_[:,2]<-3)&(y>.52));snk+=A*12*((L_[:,1]>11)&(y>.50));snk+=A*15*((N[J,1]<-.6)&(y>.50));src+=A*6*((L_[:,2]>5)&(L_[:,1]<8)&(y<.62))
    S=1e6;S_,K_=m,m+1;r=np.r_[a,b,np.full(m,S_),np.arange(m)];q=np.r_[b,a,np.arange(m),np.full(m,K_)];v=(np.r_[cap,cap,src,snk]*S).astype(np.int32)
    M=coo_matrix((v,(r,q)),(m+2,m+2)).tocsr();M.sum_duplicates();f=maximum_flow(M,S_,K_);R=M-f.flow;R.data[R.data<0]=0;R.eliminate_zeros();got=breadth_first_order(R,S_,return_predecessors=False)
    out=c[:,1]<=.40;g=np.zeros(m+2,bool);g[got]=1;out[J]=g[:m];return out&(np.abs(c[:,0])<.27),T
if __name__=='__main__':
    import cv2;from classes import D;b=D[1];Q=b['POSITION'].astype(float);I=b['I'].reshape(-1,3);uv=b['TEXCOORD_0']
    lb=cv2.cvtColor((cv2.resize(cv2.imread('/tmp/j/bc2.jpg'),(1024,1024),interpolation=cv2.INTER_AREA)/255).astype(np.float32),cv2.COLOR_BGR2LAB);u=(uv[I].mean(1)*1024).astype(int).clip(0,1023);Ct=lb[u[:,1],u[:,0]]
    L,T=legs_of(Q,I,Ct);print(L.sum(),(~L).sum())
    from glbout import write;cv2.imwrite('pal.jpg',np.repeat(np.repeat(np.array([[[90,90,90],[60,220,60]]],np.uint8),32,0),32,1),[1,100]);V=Q[I].reshape(-1,3);N=b['NORMAL'][I].reshape(-1,3);write('cls.glb',[('c',V,N,np.c_[(np.repeat(L,3)+.5)/2,np.full(len(V),.5)],np.arange(len(V)).reshape(-1,3),'pal.jpg','fl.jpg','ro.jpg')])

"""lays the lower rim of the new head model onto the body, cuts both there"""
import cv2,numpy as np
from scipy.spatial import cKDTree as KD
from glbany import read
from finer import finer
r=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def ycut(P):
    x,z=P[:,0],P[:,2];front=.424+.016*r(-.036,-.030,x)*r(.09,.05,x)-.014*r(.085,.10,np.abs(x))
    bk=.385+.007*r(.06,.045,np.abs(x));t=bk+(front-bk)*r(-.03,.03,z);return t+(.452-t)*r(.165,.195,np.abs(x))
inside=lambda P:P[:,1]-ycut(P)
def pre(P):
    """straps of the new model onto those of the body"""
    P=P.copy();a=np.radians(-2.6)*r(.50,.66,P[:,1]);c,q=np.cos(a),np.sin(a);X,Y=P[:,0]-.0,P[:,1]-.60;P[:,0],P[:,1]=c*X-q*Y,q*X+c*Y+.60
    x,y,z=P.T.copy()
    for cx,cy,k in((-.0475,.674,.0034),(.025,.676,.0028)):P[:,1]+=k*np.exp(-((x-cx)/.008)**2-((y-cy)/.007)**2)*(z>.04);f=r(.0,.04,z);b=1-f
    P[:,0]+=.019*f*r(.52,.45,y)*np.exp(-((x+.01)/.05)**2)+.006*f*r(.55,.45,y)*np.exp(-((x+.12)/.03)**2)
    P[:,1]-=.030*r(.0,-.04,z)*r(.55,.42,y)*np.exp(-(x/.09)**2);return P
if __name__=='__main__':
    HP,HN,HU,HI=read('P500.glb');BP,BN,BU,BI=read('s.glb')
    HP=pre(HP)
    # a crumb on her cheek pressed flat
    c=np.array([.0805,.7143,.0855]);u=np.cross([0,1,0],c0:=np.array([np.sin(.61),0,np.cos(.61)]));e=HP-c;f=np.hypot(e@u,e[:,1]);k=(f<.0065)&(np.abs(e@c0)<.012);g=(f>.0062)&(f<.012)&(np.abs(e@c0)<.012)
    M=np.c_[e@u,e[:,1],np.ones(len(e))];co=np.linalg.lstsq(M[g],(e@c0)[g],rcond=None)[0];co=np.linalg.lstsq(M[g&(np.abs(e@c0-M@co)<.0015)],(e@c0)[g&(np.abs(e@c0-M@co)<.0015)],rcond=None)[0];print('crumb',k.sum(),g.sum())
    HP[k]+=((M@co-e@c0)[k])[:,None]*c0;m=HN[g].mean(0);HN[k]=m/np.linalg.norm(m)
    zone=lambda p:(np.abs(inside(p.reshape(-1,3)))<.03).reshape(p.shape[:-1])
    HP,HN,HU,HI=finer(HP,HN,HU,HI,zone,.003,6);BP,BN,BU,BI=finer(BP,BN,BU,BI,zone,.003,6)
    nb=np.nonzero(np.abs(inside(BP))<.09)[0];t=KD(np.c_[BP[nb],BN[nb]*.04])
    d=inside(HP);k=np.nonzero((d>-.03)&(d<.10))[0]
    dd,i=t.query(np.c_[HP[k],HN[k]*.04],k=6,workers=-1);w=1/(dd+1e-4)**2;w/=w.sum(1,keepdims=True)
    b=(BP[nb][i]*w[...,None]).sum(1);n=(BN[nb][i]*w[...,None]).sum(1);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9
    off=((b-HP[k])*n).sum(1);off=np.where(np.abs(off)>.025,0,off);D=n*off[:,None]
    # calm: the move is the mean of the neighbourhood away from the rim, exact at the rim
    tr=KD(HP[k]);_,j=tr.query(HP[k],k=700,workers=-1);sm=np.median(D[j],1);sm=sm[j[:,:300]].mean(1)
    e=r(-.002,.007,d[k])[:,None];D=D*(1-e)+sm*e;HP[k]+=(D+n*.0004)*(1-r(.02,.10,d[k]))[:,None]
    q=(1-r(.0,.006,d[k]))[:,None];HN[k]=HN[k]*(1-q)+n*q;HN/=np.linalg.norm(HN,axis=1,keepdims=True)+1e-9
    print('off at rim',np.percentile(np.abs(off[np.abs(d[k])<.01]),[50,90,99]))
    np.savez('warp.npz',rim=HP[k],D=D)
    d=inside(HP);HI=HI[(d[HI]>0).all(1)]
    d=inside(BP);BP-=BN*(.004*r(.0,.006,d))[:,None];BI=BI[~(d[BI]>.012).all(1)]
    def clean(P,N,U,I):u,i=np.unique(I,return_inverse=True);return P[u],N[u],U[u],i.reshape(-1,3)
    a=clean(HP,HN,HU,HI);b=clean(BP,BN,BU,BI);print(len(a[3]),len(b[3]))
    np.savez('cut.npz',**{f'{n}{c}':v for n,s in(('h',a),('b',b)) for c,v in zip('PNUI',s)})

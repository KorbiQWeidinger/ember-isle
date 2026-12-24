"""twelve joints around the belt that hold the skirt: in every moment of a move each opens just far enough to clear the legs"""
from skel import *;import clips
K=12;PHI=np.arange(K)*2*np.pi/K;C0=np.array([0,.655,.098]);step=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
c=np.load('coat_w.npz');CP=c['P'];tr=np.load('trousers_w.npz');TP,TW=tr['P'],tr['W']
SK=(CP[:,1]<.66)&~((np.abs(CP[:,0])>.235)&(CP[:,1]>.58))
nrm=np.stack([np.sin(PHI),0*PHI,np.cos(PHI)],1);tan=np.stack([np.cos(PHI),0*PHI,-np.sin(PHI)],1)  # turning about -tan swings outwards
belt=CP[(np.abs(CP[:,1]-.655)<.012)&(np.abs(CP[:,0])<.2)]-C0
RAD=np.array([np.percentile((belt@n)[np.arctan2(belt@t,belt@n).__abs__()<.3],50) for n,t in zip(nrm,tan)]);PIV=C0+nrm*RAD[:,None]
print('radius',RAD.round(3))
az=lambda q:np.arctan2(q[:,0]-C0[0],q[:,2]-C0[2]);wrap=lambda a:(a+np.pi)%(2*np.pi)-np.pi
RHO=np.linspace(.04,.32,15)
def polar(q,k):
    d=q-PIV[k];r=d@nrm[k];h=-d[:,1];return np.hypot(r,h),np.arctan2(r,h)
S=CP[SK]
PROF=[]
for k in range(K):
    s=S[np.abs(wrap(az(S)-PHI[k]))<.32];rho,a=polar(s,k);p=np.array([np.percentile(a[np.abs(rho-x)<.02],12) if (np.abs(rho-x)<.02).sum()>3 else np.nan for x in RHO]);PROF.append(p)
PROF=np.array(PROF)
def weights():
    P,F,UV,W=c['P'],c['F'],c['UV'],c['W'];W=np.c_[W,np.zeros((len(P),K))];H=IDX['Hips']
    f=step((.655-P[:,1])/.05)*SK;u=(az(P)%(2*np.pi))/(2*np.pi/K);i=np.floor(u).astype(int)%K;g=step(u-np.floor(u));n=np.arange(len(P))
    N=np.zeros_like(W);N[n,56+i]+=f*(1-g);N[n,56+(i+1)%K]+=f*g
    base=np.zeros_like(W);base[:,H]=1;b=SK*step((.668-P[:,1])/.012);W=W*(1-b[:,None])+base*b[:,None];W=W*(1-f[:,None])+N;return P,F,UV,W
def need(M):
    """opening of each joint (radians) for these skinning matrices"""
    q=bend(TP,TW,M);h=np.linalg.inv(M[IDX['Hips']]);q=q@h[:3,:3].T+h[:3,3];a=az(q);out=np.zeros(K)
    g=h[:3,:3]@np.array([0,-1,0])  # down, as the hips see it
    for k in range(K):
        near=np.abs(wrap(a-PHI[k]))<.5;p=q[near];rho,al=polar(p,k);ok=(rho>.05)&(rho<.33)&(al>-1);s=np.interp(rho[ok],RHO[~np.isnan(PROF[k])],PROF[k][~np.isnan(PROF[k])]);d=al[ok]-s+.012/rho[ok]
        clear=np.percentile(d,99.5) if ok.sum()>5 else 0
        fall=np.arctan2(g@nrm[k],-g[1])*.55
        out[k]=max(clear,fall,-.12)
    return np.clip(out,-.12,1.75)
REST0=need(np.tile(np.eye(4),(56,1,1)));print('needed at rest, degrees',np.degrees(REST0).round(1))
def smooth_k(a): return np.maximum(a,(np.roll(a,1,-1)+np.roll(a,-1,-1))/2*.92)
def openings(clip,count,loop=True):
    a=np.array([need(clips.skin(clip,k/(count-1))) for k in range(count)]);a=smooth_k(a)
    from scipy.ndimage import maximum_filter1d,gaussian_filter1d
    m='wrap' if loop else 'nearest';b=a[:-1] if loop else a;b=gaussian_filter1d(maximum_filter1d(b,3,axis=0,mode=m),1.3,axis=0,mode=m);return np.r_[b,b[:1]] if loop else b
def turn(k,ang):
    from scipy.spatial.transform import Rotation as R;return R.from_rotvec(-tan[k]*ang).as_matrix()
def matrices(M,a):
    """the skinning matrices of the 56 joints and the skirt's"""
    H=M[IDX['Hips']];o=[]
    for k in range(K):
        m=np.eye(4);r=turn(k,a[k]);m[:3,:3]=r;m[:3,3]=PIV[k]-r@PIV[k];o.append(H@m)
    return np.r_[M,np.array(o)]
t=turn(0,.5)@np.array([0,-1,0]);assert t[2]>0,'swings the wrong way'
P,F,UV,W=weights();o=np.argsort(-W,1)[:,4:];np.put_along_axis(W,o,0,1);W/=W.sum(1,keepdims=True);np.savez('coat_w2.npz',P=P,F=F,UV=UV,W=W)

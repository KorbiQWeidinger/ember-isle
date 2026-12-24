from skel import *;from place import placed
import scipy.sparse as sp;from scipy.spatial import cKDTree
step=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
z=np.load('body_w.npz');B,BW=z['P'],z['W'];N=len(NAMES);E=np.eye(N);I=IDX
kb=(B[:,1]<1.0);T=cKDTree(B[kb]);Tw=BW[kb]
HAND=[i for i,n in enumerate(NAMES) if 'Hand' in n]
def smooth(F,W,n):
    m=len(W);e=np.r_[F[:,:2],F[:,1:],F[:,::2]];A=sp.coo_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(m,m)).tocsr();A.data[:]=1;D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1));A=D@A
    for _ in range(n):W=.4*W+.6*(A@W)
    return W
def near(P,k=12):
    d,i=T.query(P,k);w=1/(d+.004);w/=w.sum(1,keepdims=True);return np.einsum('vk,vkj->vj',w,Tw[i])
def side(x,soft): return step(x/soft/2+.5)
def coat():
    q=np.load('coat_lo.npz');F=q['F'];P=placed('coat');W=near(P)
    x=np.abs(P[:,0]);arm=(x>.17)&(P[:,1]>.6)|((x>.235)&(P[:,1]>.58)) # sleeves
    # the cape hangs from shoulders and chest: only a third of it goes with the arms
    W=smooth(F,W,12)
    for s,n in((1,'Left'),(-1,'Right')):
        A,Eb,H=(J[n+k] for k in('Arm','ForeArm','Hand'));A,Eb,H=map(np.array,(A,Eb,H));t=(P-Eb)@((H-Eb)/np.linalg.norm(H-Eb))
        u=(P-A)@((Eb-A)/np.linalg.norm(Eb-A));k=(P[:,0]*s>.10)&arm|((P[:,0]*s>.2)&(P[:,1]>.6))
        fw=step((t+.035)/.07);a=np.outer(1-fw,E[I[n+'Arm']])+np.outer(fw,E[I[n+'ForeArm']])
        b=step((P[:,0]*s-.13)/.07)*(P[:,1]>.58)*k;W=W*(1-b[:,None])+a*b[:,None]
        W[:,[i for i in HAND if n in NAMES[i]]]=0
    # below the belt: hips, more and more the legs
    y=P[:,1];sk=step((.665-y)/.03)*(x<.235)*(y<.68);sk=np.where((y<.60)&~((x>.235)&(y>.58)),1,sk)
    f=step((.62-y)/.22)*.62;l=side(P[:,0],.07);S=np.outer(1-f,E[I['Hips']])+np.outer(f*l,E[I['LeftUpLeg']])+np.outer(f*(1-l),E[I['RightUpLeg']]);W=W*(1-sk[:,None])+S*sk[:,None]
    W=smooth(F,W,8)
    # the hood lies on the shoulders and does not turn with the head
    h=[I['Head'],I['Neck']];W[:,I['Spine2']]+=W[:,h].sum(1);W[:,h]=0
    return P,F,q['UV'],W
def trousers():
    q=np.load('trousers_lo.npz');F=q['F'];P=placed('trousers');y=P[:,1];l=side(P[:,0],.03)
    kn=J['LeftLeg'][1];g=step((y-kn+.05)/.10);hp=step((y-.55)/.09)
    W=0
    for n,s in(('Left',l),('Right',1-l)): W=W+np.outer(s*(1-hp)*g,E[I[n+'UpLeg']])+np.outer(s*(1-hp)*(1-g),E[I[n+'Leg']])
    W=W+np.outer(hp,E[I['Hips']]);return P,F,q['UV'],smooth(F,W,6)
def boots():
    out=[]
    for n,s in(('bootL','Left'),('bootR','Right')):
        q=np.load(n+'_lo.npz');P=placed(n);y=P[:,1];a,t=np.array(J[s+'Foot']),np.array(J[s+'ToeBase']);d=(t-a)*[1,0,1];d/=np.linalg.norm(d)
        leg=step((y-.07)/.075);toe=step(((P-t)@d+.012)/.04)*(1-leg)
        W=np.outer(leg,E[I[s+'Leg']])+np.outer(toe,E[I[s+'ToeBase']])+np.outer(1-leg-toe,E[I[s+'Foot']]);out.append((P,q['F'],q['UV'],W))
    return out
if __name__=='__main__':
    bL,bR=boots()
    for n,g in(('coat',coat()),('trousers',trousers()),('bootL',bL),('bootR',bR)):
        P,F,UV,W=g;W=np.maximum(W,0);o=np.argsort(-W,1)[:,4:];np.put_along_axis(W,o,0,1);W/=W.sum(1,keepdims=True);np.savez(n+'_w.npz',P=P,F=F,UV=UV,W=W)
    print('ok')

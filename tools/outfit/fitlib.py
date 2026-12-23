import sys;import os;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../wardrobe'));REPO=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..')
import numpy as np,json
from rig import Glb,Clips,Surface,bend,dense_weights
from scipy.interpolate import RBFInterpolator
import scipy.sparse as sp
man=Glb(REPO+'/public/models/ember-man.glb');body=man.skinned();B=body['POSITION'].astype(float);BT=body['triangles'];J=body['joints']
JP={n:np.linalg.inv(m)[:3,3] for n,m in zip(J,body['inverse'])};BW=dense_weights(body,J)
smooth=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
def arm_axis(P,A,E,W,rad,ts=(.15,.35,.5,.7,.85,1.0)):
    """centres and radii of sleeve sections; ts 0=shoulder .5=elbow 1=wrist"""
    A,E,W=map(np.array,(A,E,W));out=[]
    for t in ts:
        a,b,f=(A,E,t*2) if t<=.5 else (E,W,t*2-1)
        c=a+(b-a)*f;d=(W-A)/np.linalg.norm(W-A)
        for _ in range(6):
            r=P-c;h=r@d;q=np.linalg.norm(r-h[:,None]*d,axis=1);k=(np.abs(h)<.02)&(q<rad)
            if t<.3: k&=P[:,0]>c[0]-rad*.6
            c0=(P[k].max(0)+P[k].min(0))/2;c0-=((c0-c)@d)*d;c=c0 if t>=.3 else c
        q=np.linalg.norm(P[k]-c-((P[k]-c)@d)[:,None]*d,axis=1)
        out.append((c,np.percentile(q,60),d))
    return out
def torso(P,y,wmax,dy=.02):
    k=(np.abs(P[:,1]-y)<dy)&(np.abs(P[:,0])<wmax);q=P[k];c=q[np.abs(q[:,0])<.05]
    return q[:,0].max(),c[:,2].min(),q[:,2].max()

import numpy as np, scipy.sparse as sp
from PIL import Image, ImageDraw
v=np.load('cv.npy'); c=np.load('cc.npy'); F=np.load('cF.npy')
x,y,z=v.T; mx=c.max(1); mn=c.min(1); sat=(mx-mn)/np.maximum(mx,1e-6)
pale=(mx>0.45)&(sat<0.3)
n=len(v)
e=np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]])
A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)).tocsr(); A=((A+A.T)>0).astype(np.int8)
def dilate(m,k,limit=None):
    for _ in range(k):
        m2=(A@m.astype(np.int8))>0
        m=m|(m2 if limit is None else (m2&limit))
    return m
def erode(m,k):
    return ~dilate(~m,k)
def plot(mask,ax,flip=False):
    a=np.full((900,600,3),30,np.uint8); P=v[:,ax].copy()
    if flip: P[:,0]*=-1
    X=((P[:,0]+0.5)*600).astype(int); Y=((1.85-P[:,1])*480).astype(int)
    ok=(X>=0)&(X<600)&(Y>=0)&(Y<900)
    a[Y[ok],X[ok]]=(c[ok]*255).astype(np.uint8)
    mk=ok&mask; a[Y[mk],X[mk]]=(255,0,255)
    return Image.fromarray(a)
def show(mask,out):
    W=Image.new('RGB',(1800,900))
    W.paste(plot(mask,(0,1)),(0,0)); W.paste(plot(mask,(2,1)),(600,0)); W.paste(plot(mask,(0,1),True),(1200,0)); W.save(out)

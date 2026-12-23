# takes the closing wall out of the coat's waist, nobody wears a coat with a floor
import numpy as np
from PIL import Image
z=np.load('coat_lo.npz');P,F,UV=z['P'].astype(float),z['F'],z['UV'];im=np.asarray(Image.open('coat_color.png').convert('RGB')).astype(int)
c=UV.mean(1);px=im[np.clip(((1-c[:,1])*2048).astype(int),0,2047),np.clip((c[:,0]*2048).astype(int),0,2047)]
q=P[F].mean(1);q[:,0]-=(P[:,0].min()+P[:,0].max())/2
f=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);f/=np.linalg.norm(f,axis=1,keepdims=True)
b=(f[:,1]<-.35)&(np.abs(q[:,0])<.24)&(q[:,1]>-.3)&(q[:,1]<.15)&(q[:,2]<.13)&(q[:,2]>-.22)
print('down facing in the middle',b.sum(),'y',np.percentile(q[b,1],[0,5,50,95,100]).round(3),'colour',np.median(px[b],0))
b&=(px[:,0]<130)&(px[:,0]>px[:,2]+5)&(q[:,2]<.12)
print('wall',b.sum(),np.percentile(q[b],[0,100],axis=0).round(3))
np.savez('coat_lo.npz.tmp.npz',P=z['P'],F=F[~b],UV=UV[~b]);import os;os.rename('coat_lo.npz','coat_lo_capped.npz');os.rename('coat_lo.npz.tmp.npz','coat_lo.npz')

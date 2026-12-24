# dark holes the bake left where two surfaces nearly touch (between fingers, strands): take the nearest good colour
import numpy as np,cv2;from PIL import Image;from scipy import ndimage as nd
def raster(UV,sel,n):
    m=np.zeros((n,n),'u1');p=np.round(np.stack([UV[sel][...,0]*n-.5,(1-UV[sel][...,1])*n-.5],-1)*256).astype('i4')
    for t in p:cv2.fillConvexPoly(m,t,255,shift=8)
    return cv2.dilate(m,np.ones((3,3),'u1'))>0
z=np.load('body_w.npz');P,F,UV=z['P'],z['F'],z['UV'];im=np.asarray(Image.open('body_color.png').convert('RGB')).copy();n=len(im)
c=P[F].mean(1);face=(c[:,1]>1.02)&(c[:,1]<1.18)&(c[:,2]>.14)&(np.abs(c[:,0])<.09)
s=im.max(-1);allm=raster(UV,np.ones(len(F),bool),n);keep=raster(UV,face,n)
print('dark texels',((s<40)&allm).sum(),'in face',((s<40)&keep).sum())
bad=(s<40)&~keep;bad=nd.binary_dilation(bad,iterations=3)&~keep
hand=raster(UV,(np.abs(c[:,0])>.25)&(c[:,1]<.72),n);good=allm&~bad
h=im[hand&good];skin=np.median(h,0);print('skin',skin,'dark in hand',(bad&hand).sum())
ix=nd.distance_transform_edt(~good,return_distances=False,return_indices=True);f=im[ix[0],ix[1]];im[bad]=f[bad]
k=bad&hand;im[k]=(skin*.8).astype('u1')
o=np.asarray(Image.open('body_normal.png').convert('RGB')).copy();o[bad]=(128,128,255);Image.fromarray(o).save('body_normal.png',compress_level=1);Image.fromarray(im).save('body_color.png',compress_level=1)
# the soles of one boot came out cream
for n_ in('bootR','bootL'):
    z=np.load(n_+'_w.npz');P,F,UV=z['P'],z['F'],z['UV'];q=P[F];N=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]);N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
    im=np.asarray(Image.open(n_+'_color.png').convert('RGB')).astype(float);m=raster(UV,q[:,:,1].max(1)<.03,len(im));L=im.mean(-1);cream=np.clip((im[...,0]-110)/50,0,1)*np.clip((im[...,2]-75)/40,0,1)*m
    print(n_,'cream',(cream>.5).sum());t=im/np.maximum(L[...,None],1)*0+np.array([72,58,50])*(L[...,None]/np.maximum(L[cream>.5].mean() if (cream>.5).any() else 1,1));im=im*(1-cream[...,None])+t*cream[...,None];Image.fromarray(im.clip(0,255).astype('u1')).save(n_+'_color.png',compress_level=1)

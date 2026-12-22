import numpy as np,cv2
from rig import load
from scipy.sparse import coo_matrix,diags
from scipy.spatial import cKDTree as KD
r=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
G,acc=load('heroine-rigged.glb');pr=G['meshes'][0]['primitives']
D=[{k:acc(v) for k,v in p['attributes'].items()}|{'I':acc(p['indices']).reshape(-1,3).astype(int)} for p in pr]
q=np.load('/tmp/j/ht5.npz');m=np.load('/tmp/j/masks.npz');M={}
for k in('hc','hair','skin'):
    a=np.zeros((4096,4096),np.float32);a[q['yy'],q['xx']]=m[k];M[k]=a
lab=cv2.cvtColor((cv2.imread('/tmp/j/hc.jpg')/255).astype(np.float32),cv2.COLOR_BGR2LAB)
h=D[0];P,I=h['POSITION'],h['I'];U=h['TEXCOORD_0']
_,f0,s=np.unique(np.round(P*1e5).astype(np.int64)@np.array([1,1<<20,1<<40]),return_index=True,return_inverse=True);n=len(f0)
def samp(img):  # mean over the triangle's inside, then over the triangles around a point
    out=0
    for w in((1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6)):
        c=(U[I]*np.array(w)[:,None]).sum(1);y=(c[:,1]*4096).astype(int).clip(0,4095);x=(c[:,0]*4096).astype(int).clip(0,4095);out=out+img[y,x]/4
    return out
T=s[I];tl=np.stack([samp(lab[...,k]) for k in range(3)],1);ts={k:samp(v) for k,v in M.items()}
c=P[I].mean(1);L,a,b=tl.T;ratio=b/(a+1e-3)
red=(a>16)&(L<62)
skin=(ts['skin']>.45)&(L>55)
jac=(ts['hc']>.4)
# 0 other (leather, ties, straps) 1 skin 2 hair 3 scarf 4 jacket
cl=np.where(skin,1,np.where(jac,4,np.where(red,np.where((ratio>.76)|(c[:,1]>1.365),2,3),0)))
np.savez('cl0.npz',cl=cl,T=T,s=s,f0=f0)
if __name__=='__main__':
    from glbout import write
    pal=np.array([[90,90,90],[150,200,255],[0,120,255],[60,0,200],[200,80,0]],np.uint8);cv2.imwrite('pal.png',np.repeat(np.repeat(pal[None],8,0),8,1))
    cv2.imwrite('pal.jpg',np.repeat(np.repeat(pal[None],32,0),32,1),[1,100]);cv2.imwrite('fl.jpg',np.full((8,8,3),(255,128,128),np.uint8));cv2.imwrite('ro.jpg',np.full((8,8,3),255,np.uint8))
    V=P[I].reshape(-1,3);N=h['NORMAL'][I].reshape(-1,3);u=np.c_[(np.repeat(cl,3)+.5)/5,np.full(len(V),.5)]
    write('cls.glb',[('c',V,N,u,np.arange(len(V)).reshape(-1,3),'pal.jpg','fl.jpg','ro.jpg')])

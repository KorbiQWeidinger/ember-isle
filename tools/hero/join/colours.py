"""colours of head and body brought together and nearer to the picture"""
import cv2,numpy as np
from scipy.spatial import cKDTree as KD
r=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
rd=lambda f:cv2.cvtColor((cv2.imread(f)/255).astype(np.float32),cv2.COLOR_BGR2LAB)
wr=lambda f,l:cv2.imwrite(f,np.clip(cv2.cvtColor(l.astype(np.float32),cv2.COLOR_LAB2BGR)*255+.5,0,255).astype(np.uint8),[1,96])
G=lambda x,s:cv2.GaussianBlur(x,(0,0),s)
# body: the coarse weave of cloth and leather made finer
B=rd('col.jpg');s=G(B,6);L,a,b=s[...,0],s[...,1],s[...,2]
cloth=r(5,-3,b)*r(60,50,L)*r(12,7,a)
lea=r(4,9,a)*r(42,34,L)*r(3,8,b)*r(24,18,a)
def calm(T,m,k,sg):
    w=m.astype(np.float32);q=G(T*w[...,None],sg)/(G(w,sg)[...,None]+1e-3);return T+(q-T)*(w*k*r(.2,.6,G(w,sg)))[...,None]
from warpcut import inside,pre
q=np.load('bt.npz');near=np.zeros(L.shape,np.float32);up=near.copy();near[q['yy'],q['xx']]=1-r(.015,.07,np.abs(inside(q['pos'])));up[q['yy'],q['xx']]=r(.27,.29,q['pos'][:,1]);near=cv2.dilate(near,np.ones((9,9)));up=cv2.dilate(up,np.ones((9,9)))
dark=up*r(32,19,L)*r(9,5,abs(a))*r(9,5,b)           # black cloth: navy as in the picture
B=calm(calm(B,cloth,.62+.3*near,9),np.maximum(lea,dark*.8),.45+.35*near,7)
B[...,0]+=dark*9;B[...,1]+=dark*.5;B[...,2]-=dark*7;B[...,0]*=1+.12*lea
n=cv2.imread('bn.jpg').astype(np.float32);k=np.maximum(cloth*(.55+.4*near),lea*(.4+.4*near))
if n.shape[0]!=4096:k=cv2.resize(k,n.shape[:2],interpolation=3)
n+=(np.float32([255,128,128])-n)*k[...,None];cv2.imwrite('bn2.jpg',n.clip(0,255).astype(np.uint8),[1,95])
q=np.load('bt.npz');p=q['pos'];w=r(-.020,-.014,p[:,0])*r(.036,.030,p[:,0])*r(.422,.425,p[:,1])*(p[:,1]<.47)*(p[:,2]>0)*r(34,40,B[q['yy'],q['xx'],0]);v=B[q['yy'],q['xx']];B[q['yy'],q['xx']]=v+(np.float32([25,14,15])+(v-[50,14,15])*.12-v)*w[:,None]
bp=q['pos'];bl=B[q['yy'],q['xx']];bc=cloth[q['yy'],q['xx']]
blue=(bc>.8);print('body blue',np.median(bl[blue],0));BLUE=np.median(bl[blue&(bl[:,2]<-6)],0);print(BLUE)
# head model
H=rd('hc.jpg');q=np.load('ht5.npz');P=pre(q['pos'].astype(float));yy,xx=q['yy'],q['xx'];h=H[yy,xx];hs=G(H,3)[yy,xx];L,a,b=hs.T
x,y,z=P.T;low=r(.625,.60,y)
hc=low*r(26,17,L)*r(8,5,a)*r(7,3,b)                      # jacket
# worn, paler places of the jacket
hc=np.maximum(hc,low*r(6,3.5,a)*r(12,8,b)*r(50,40,L)*(y<.6))
hc=np.maximum(hc,low*r(17,13,L)*r(15,12,a));lm=low*(1-hc)*r(6,9,a)*r(6,9,b)*r(48,42,L)*r(24,19,a)
rng=np.random.default_rng(0);j=np.nonzero(blue&(bp[:,1]<.47)&(bp[:,1]>.33))[0];j=rng.choice(j,60000,False);t=KD(bp[j])
m=np.nonzero(hc>.02)[0];d,i=t.query(P[m],k=40,workers=-1);T=np.median(bl[j][i],1)
far=1-np.exp(-(d[:,0]/.05));far=far[:,None];T=T*(1-far)+(BLUE+[1.,0,0])*far
lap=(r(.090,.094,abs(x))*r(.150,.146,abs(x))*(z>.03)*r(.505,.49,y))[m][:,None];T[:,0:1]*=1-.5*lap*far
det=np.clip(h[m][:,:1]-6,-6,34)*np.float32([[.75]]);N=np.c_[T[:,:1]+det,T[:,1:]+(h[m][:,1:]-[0,-3])*.25];w=hc[m][:,None];o=h.copy();o[m]=o[m]*(1-w)+N*w
# hair: copper instead of wine red; scarf a little lighter; skin warmer
tail=r(.080,.086,abs(x))*r(.575,.565,y)*(y>.44)*(z>.02)
red=r(13,18,a)*r(64,56,L);ratio=b/(a+1e-3)
hair=red*np.maximum(r(.74,.82,ratio)*np.maximum(r(.60,.62,y),(z<.02)),tail)
hair=np.maximum(hair,red*r(.64,.66,y));scarf=red*(1-hair)*(y<.68)*(y>.48)
def ap(w,M,A):
    global o;w=w[:,None];o=o*(1-w)+(o*np.float32(M)+np.float32(A))*w
want=np.maximum(o[:,2],.80*o[:,1]);tl=tail*red;o[:,1]=o[:,1]*(1-tl*.10);o[:,2]=o[:,2]*(1-tl)+want*tl;o[:,0]+=2*tl;o[:,0]*=1-.12*lm
brow=r(.772,.776,y)*r(.826,.822,y)*np.maximum(r(-.102,-.096,x)*r(-.018,-.024,x),r(-.002,.004,x)*r(.082,.076,x))*(z>.03);hair*=1-brow
ap(hair,(1.24,.93,1.10),(2.5,0,0));ap(scarf,(1.15,.95,.97),(1.5,0,0))
skin=r(64,70,L)*r(5,9,a)*r(12,16,b)*(y>.55);ap(skin,(.985,1.0,.86),(0,3.2,1.))
for cx in(-.065,.0425):
    d=np.hypot(x-cx,y-.7725);f=z>.05
    ir=r(.0045,.0065,d)*r(.0142,.0125,d)*f*r(62,50,L);o=o*(1-ir[:,None])+(o*np.float32([1.45,1.0,1.15])+np.float32([3,-1,3]))*ir[:,None]
    w=r(.0031,.0022,np.hypot(x-cx-.0036,y-.7725-.0012))*f;o=o*(1-w[:,None])+np.float32([97,0,2])*w[:,None]
H[yy,xx]=o
# paint a little past the edges of the islands
M=np.zeros((4096,4096),np.uint8);M[yy,xx]=1;print('texels',M.mean())
np.savez('masks.npz',hc=hc.astype('f2'),hair=hair.astype('f2'),skin=skin.astype('f2'))
wr('hc2.jpg',H);wr('bc2.jpg',B)

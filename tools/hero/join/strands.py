"""Sharp 1600 px pictures of her head: Real-ESRGAN (up.py), front scaled to the other two, thin flying hairs painted out."""
import cv2,numpy as np,onnxruntime as ort
W='/mnt/project-files/hero-new/work/'
def clean(im,n):
    lab=cv2.cvtColor(im,cv2.COLOR_BGR2LAB).astype(np.float32);sat=np.hypot(lab[...,1]-128,lab[...,2]-128)
    bgc=np.hypot(*(np.median(lab[:300,:150].reshape(-1,3),0)[1:]-128))
    med=cv2.medianBlur(im,5);l2=cv2.cvtColor(med,cv2.COLOR_BGR2LAB).astype(np.float32)
    seed=np.full(im.shape[:2],cv2.GC_PR_FGD,np.uint8);s=np.hypot(l2[...,1]-128,l2[...,2]-128)
    fg=((abs(s-bgc)>6)|(l2[...,0]<85)).astype(np.uint8)
    # background = what is joined to the top corners
    ff=fg.copy();m=np.zeros((1602,1602),np.uint8)
    for p in((3,3),(1596,3)):cv2.floodFill(ff,m,p,2)
    fg=(ff!=2).astype(np.uint8)
    op=cv2.morphologyEx(fg,cv2.MORPH_OPEN,cv2.getStructuringElement(2,(19,19)))
    c,lb,st,_=cv2.connectedComponentsWithStats(op);op=(lb==1+st[1:,4].argmax()).astype(np.uint8)
    gone=((cv2.dilate(fg,np.ones((7,7)))>0)&(cv2.dilate(op,np.ones((5,5)))==0)).astype(np.uint8)
    gone[1080:]=0
    bg=((cv2.dilate(fg,np.ones((15,15)))==0)).astype(np.float32);k=cv2.GaussianBlur(bg,(0,0),40)
    fill=cv2.GaussianBlur(im.astype(np.float32)*bg[...,None],(0,0),40)/(k[...,None]+1e-4)
    a=cv2.GaussianBlur(gone.astype(np.float32),(0,0),1.5)[...,None]
    out=(im*(1-a)+fill*a).clip(0,255).astype(np.uint8);cv2.imwrite(n,out)
S=ort.InferenceSession('r.onnx');f=cv2.imread(W+'clean-front.png');f=cv2.resize(f,None,fx=.5,fy=.5,interpolation=3)
f=cv2.copyMakeBorder(f,8,0,0,0,cv2.BORDER_REFLECT)[0:415,155:570]
y=S.run(None,{'x':f[...,::-1].astype(np.float32).transpose(2,0,1)[None]/255})[0][0].transpose(1,2,0)[...,::-1]
f=cv2.resize((y.clip(0,1)*255).round().astype(np.uint8),(1600,1600),interpolation=3)
clean(f,'m-front.png')
for k in('side','back'):clean(cv2.imread(f'head-{k}.png'),f'm-{k}.png')
A=[cv2.resize(cv2.imread(f'm-{k}.png'),(900,900),interpolation=3) for k in('front','side','back')]
o=np.hstack(A)
for v in(100,367,550):o[v]=(255,255,0)
cv2.imwrite('/tmp/n/m.jpg',o)

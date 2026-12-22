"""python cloth.py colours.png colours.jpg : lifts her blue tunic, olive trousers and hair, which Meshy made darker than in the picture."""
import sys,cv2,numpy as np
def ramp(a,b,x):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
lab=cv2.cvtColor((cv2.imread(sys.argv[1])/255.).astype(np.float32),cv2.COLOR_BGR2LAB)
s=cv2.GaussianBlur(lab,(0,0),5);L,a,b=s[...,0],s[...,1],s[...,2]
blue=ramp(2.5,-6,b);dark=ramp(52,36,L)
olive=ramp(9,5,a)*ramp(2,7,b)*dark
hair=ramp(17,23,a)*ramp(17,23,b)*ramp(58,48,L)
skin=ramp(58,66,L)*ramp(5,9,a)*ramp(12,17,b)
for w,k in((skin,(1.02,1.18,.86,0)),(blue,(1.38,.9,.9,4)),(olive,(1.3,.95,.95,5)),(hair,(1.1,.96,1.08,1.5))):
    w=w[...,None];n=lab*np.float32(k[:3])+np.float32([k[3],0,0]);lab=lab*(1-w)+n*w
cv2.imwrite(sys.argv[2],np.clip(cv2.cvtColor(lab.astype(np.float32),cv2.COLOR_LAB2BGR)*255,0,255).astype(np.uint8),[1,95])

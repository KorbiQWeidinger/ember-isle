"""python head.py meshy.glb straight.glb : turns the heroine's head to the front (Meshy had turned it to her left) and
stands it upright, softly through neck, scarf and hair. Needs numpy and tools/elder/glbio.py."""
import sys,numpy as np
from glbio import GLB
src,dst=sys.argv[1:3]
TURN,ROLL,ax,az,PIVOT=39.5,3.2,0,-.02,.62
def ramp(a,b,x):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
g=GLB(src);P,N=g.attribute("POSITION"),g.attribute("NORMAL")
y=P[:,1].copy();x,z=P[:,0]-ax,P[:,2]-az
r=np.hypot(x,z)
back=np.maximum(ramp(.02,-.07,z),ramp(.07,.115,abs(x))*ramp(.06,.0,z))
w=ramp(.49,.66,y)*(1-back)+ramp(.38,.76,y)*back
w*=1-ramp(.135,.18,r)*(1-ramp(.55,.62,y))
def turn(V,off):
    a=-np.radians(TURN)*w;c,s=np.cos(a),np.sin(a)
    X,Z=c*V[0]+s*V[2],-s*V[0]+c*V[2]
    b=np.radians(ROLL)*ramp(.56,.68,y);c,s=np.cos(b),np.sin(b)
    Y=V[1]-off
    return c*X-s*Y,s*X+c*Y+off,Z
X,Y,Z=turn((x,y,z),PIVOT);P[:,0],P[:,1],P[:,2]=X+ax,Y,Z+az
N[:]=np.stack(turn(N.T.copy(),0),1)

# her face, seen from the front in pixels of the check render (1200 px across 0.3, middle at y 0.72): eyes a little wider
# open, corners of the mouth a little up, as in the picture
D=.15/np.tan(np.pi/18)
k=(P[:,2]>.05)&(P[:,1]>.55)&(P[:,1]<.9)&(abs(P[:,0])<.12)
f=D/(D-P[k,2]);u=600+P[k,0]*f*4000;v=600-(P[k,1]-.72)*f*4000
dy=np.zeros(k.sum())
for cx,cy,sx,sy,a in((295,392,75,24,22),(722,390,75,24,22),(368,812,38,30,13),(650,806,38,30,10)):
    dy+=a*np.exp(-((u-cx)/sx)**2/2-((v-cy)/sy)**2/2)
P[k,1]+=dy/4000
g.save(dst)

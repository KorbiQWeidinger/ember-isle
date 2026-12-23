from fitlib import *
from scipy.spatial import cKDTree
aw_=BW[:,[i for i,b in enumerate(J) if 'Arm' in b or 'Hand' in b]].sum(1)
def load(n): z=np.load(n+'_lo.npz');return z['P'].astype(float),z['F'],z['UV']
def mirror(P,F,UV): return P*[-1,1,1],F[:,::-1],UV[:,::-1]
coats=[np.load(c+'_w2.npz') for c in('coat','kc')]
idx=lambda s:J.index('mixamorig:'+s)
def save(n,P,F,UV,W): 
    o=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,o,1);w/=w.sum(1,keepdims=True);X=np.zeros_like(W);np.put_along_axis(X,o,w,1);np.savez(n+'_w2.npz',P=P,F=F,UV=UV,W=X)
# ---- belt: level, then laid around the wider of the two coats
P,F,UV=load('belt');ring=P[:,1]>.7;cx=(P[ring,0].min()+P[ring,0].max())/2;P[:,0]-=cx
b=P[(P[:,2]<-.25)];fr=P[(np.abs(P[:,0])>.13)&(P[:,0]<.2)&(P[:,2]>.05)&ring]
back,front=(b[:,1].min()+b[:,1].max())/2,(fr[:,1].min()+fr[:,1].max())/2;zb,zf=-.29,fr[:,2].mean();t=np.arctan2(back-front,zf-zb);print('belt tilt',np.degrees(t).round(1))
c=np.array([0,(back+front)/2,(P[ring,2].min()+P[ring,2].max())/2]);R=np.array([[1,0,0],[0,np.cos(t),np.sin(t)],[0,-np.sin(t),np.cos(t)]]);Q0=(P-c)@R.T
cloth_y=np.percentile(Q0[(np.abs(Q0[:,0])>.18),1],.5)
# the cloth hangs straight down again
hang=Q0[:,1]<cloth_y;Q=(P-c).copy();
ax=np.array([0,cloth_y,0]);y0=cloth_y
Q=Q0.copy();h=Q0[:,1]<y0;off=(Q0[h]@R)-(np.array([0,y0,Q0[ring&(np.abs(Q0[:,0])<.05),2].max()])@R)+np.array([0,y0,Q0[ring&(np.abs(Q0[:,0])<.05),2].max()])
Q[h]=off
S=.84;Y=.985;Q*=S
W=np.zeros((len(Q),len(J)))
ang=np.arctan2(Q[:,0],Q[:,2]);A=np.linspace(-np.pi,np.pi,72,endpoint=False)
def prof(points,fn,y0,y1,w=.12):
    k=(points[:,1]>y0)&(points[:,1]<y1)&(np.abs(points[:,0])<.26);p=points[k];a=np.arctan2(p[:,0],p[:,2]+.01);r=np.hypot(p[:,0],p[:,2]+.01)
    return np.array([fn(r[np.abs((a-x+np.pi)%(2*np.pi)-np.pi)<w]) for x in A])
half=.035
coatr=np.max([prof(z['P'][~z['sleeve']],np.max,Y-half,Y+half) for z in coats],0)
r=np.hypot(Q[:,0],Q[:,2]);rg=Q[:,1]>y0*S
inner=np.array([np.percentile(r[rg&(np.abs((ang-x+np.pi)%(2*np.pi)-np.pi)<.12)],3) for x in A])
sm=lambda v,s=2:sum(np.roll(v,i)*np.exp(-i*i/(2*s*s)) for i in range(-8,9))/sum(np.exp(-i*i/(2*s*s)) for i in range(-8,9))
coatr=np.maximum(sm(coatr),coatr);inner=sm(inner,1);print('coat radius',coatr[::9].round(3),'belt inner',inner[::9].round(3))
d=np.interp(ang,A,coatr+.003-inner,period=2*np.pi);d=np.where(rg,d,np.interp(0,A,coatr+.003-inner))
u=np.stack([np.sin(ang),0*ang,np.cos(ang)],1);u[~rg]=[0,0,1]
Q=Q+u*d[:,None]+[0,Y,-.01]
print('belt height',(np.percentile(Q[rg&(np.abs(Q[:,0])>.12),1],[1,99])).round(3),'thickness',(np.percentile(np.hypot(Q[:,0],Q[:,2]+.01)[rg&(np.abs(ang)>1.4)&(np.abs(ang)<1.7)],[2,98])).round(3),'cloth to y',Q[:,1].min().round(3))
z=coats[0];s=~z['sleeve'];T=cKDTree(z['P'][s]);zw=z['W'][s]
def around(p): # the same all the way through and up the belt
    dd,a=T.query(np.stack([p[:,0],np.full(len(p),Y),p[:,2]],1),k=40);g=np.exp(-(dd/.05)**2)+1e-9;return np.einsum('vk,vkj->vj',g,zw[a])/g.sum(1,keepdims=True)
W=around(Q);f=np.array([[0,Y,Q[rg&(np.abs(Q[:,0])<.05),2].max()-.02]]);wf=around(f)[0];buck=smooth((.09-np.abs(Q[:,0]))/.03)*(Q[:,2]>0);W=W*(1-buck[:,None])+wf*buck[:,None]
dn=smooth((Y-.05-Q[:,1])/.3)*(~rg)*.32;W=W*(1-2*dn[:,None]);W[:,idx('LeftUpLeg')]+=dn;W[:,idx('RightUpLeg')]+=dn
save('belt',Q,F,UV,W);np.save('belt_cloth.npy',(~rg)[F].all(1))
# ---- arm guard
P,F,UV=load('guard');cy=np.array([(P[:,k].min()+P[:,k].max())/2 for k in range(3)]);P=P-cy
E1,H=JP['mixamorig:LeftForeArm'],JP['mixamorig:LeftHand'];d=(H-E1)/np.linalg.norm(H-E1);L=np.linalg.norm(H-E1);top,bot=.5,1.02
out=np.array([.75,0,.66]);out-=out@d*d;out/=np.linalg.norm(out);up=-d;side=np.cross(up,out)
sec=arm_axis(B,JP['mixamorig:LeftArm'],E1,H,.1,ts=(.7,.8,.9,1.));cs=np.array([c for c,_,_ in sec]);ct=np.array([(c-E1)@d/L for c in cs])
# its own axis leans, as seen from the side: straighten it
hh=np.linspace(P[:,1].min(),P[:,1].max(),9);mid=(hh[1:]+hh[:-1])/2;cz=[ (P[np.abs(P[:,1]-m)<.04][:,2].min()+P[np.abs(P[:,1]-m)<.04][:,2].max())/2 for m in mid];pz=np.polyfit(mid,cz,1);print('guard lean',pz.round(3));P[:,2]-=np.polyval(pz,P[:,1])
k=(P[:,1]-P[:,1].min())/np.ptp(P[:,1]);tt=bot+(top-bot)*k
axis=np.stack([np.interp(tt,ct,cs[:,i]) for i in range(3)],1);axis=E1+d*(tt*L)[:,None]+(axis-E1-((axis-E1)@d)[:,None]*d)
# just as wide as the closest sleeve needs, which is the one of Korbi's coat
z=coats[1];p=z['P'][z['sleeve']&(z['P'][:,0]>0)];ts_=((p-E1)@d)/L
def rr(p,t0): 
    k0=np.abs(((p-E1)@d)/L-t0)<.05;c0=E1+d*t0*L+np.array([np.interp(t0,ct,cs[:,i]) for i in range(3)])-E1-((np.array([np.interp(t0,ct,cs[:,i]) for i in range(3)])-E1)@d)*d
    q=p[k0]-c0;q-=(q@d)[:,None]*d;return np.percentile(np.linalg.norm(q,axis=1),92) if k0.sum()>5 else np.nan
tq=np.linspace(top,bot,8);need=np.array([rr(p,x) for x in tq]);skin=np.array([rr(B[(aw_>.5)&(B[:,0]>0)],x) for x in tq]);print('kc sleeve',need.round(3),'skin',skin.round(3))
c0=coats[0];print('set cuff',np.array([rr(c0['P'][c0['sleeve']&(c0['P'][:,0]>0)],x) for x in tq]).round(3))
raw=np.linalg.norm(P[:,[0,2]],axis=1);kq=(bot-tq)/(bot-top);shell=np.array([np.percentile(raw[np.abs(k-x)<.07],55) for x in kq])
goal=np.fmax(need+.004,skin+.012);goal=np.polyval(np.polyfit(tq,goal,2),tq);print('goal',goal.round(3))
rs=np.interp(tt,tq,goal/shell)[:,None]
Q=axis+rs*(P[:,:1]*side+P[:,2:]*out)
W=np.zeros((len(Q),len(J)));W[:,idx('LeftForeArm')]=1
PR,FR,UR=mirror(Q,F,UV);WR=np.zeros_like(W);WR[:,idx('RightForeArm')]=1
save('guard',np.r_[Q,PR],np.r_[F,FR+len(Q)],np.r_[UV,UR],np.r_[W,WR])
# ---- boot
P,F,UV=load('boot');c=[(P[P[:,1]<-.8,k].min()+P[P[:,1]<-.8,k].max())/2 for k in(0,2)];P=P-[c[0],P[:,1].min(),c[1]]
An,To=JP['mixamorig:LeftFoot'],JP['mixamorig:LeftToeBase'];yaw=np.arctan2((To-An)[0],(To-An)[2]);print('yaw',np.degrees(yaw).round(1))
SX,SY,SZ=.70,.59,.70;Q=P*[SX,SY,SZ];cR=np.array([[np.cos(yaw),0,np.sin(yaw)],[0,1,0],[-np.sin(yaw),0,np.cos(yaw)]])
foot=B[(B[:,1]<.05)&(B[:,0]>0)]@cR;mid=[(foot[:,k].min()+foot[:,k].max())/2 for k in(0,2)];cen=np.array([mid[0],0,mid[1]+.004])
Q=(Q+cen)@cR.T
# the shaft stands around the shin
hs=[.12,.2,.26,.32,.38];legc=np.array([[ (q[:,0].min()+q[:,0].max())/2,(q[:,2].min()+q[:,2].max())/2] for q in [B[(np.abs(B[:,1]-y)<.02)&(B[:,0]>0)] for y in hs]])
bc=np.array([[ (q[:,0].min()+q[:,0].max())/2,(q[:,2].min()+q[:,2].max())/2] for q in [Q[np.abs(Q[:,1]-y)<.025] for y in hs]])
mv=np.stack([np.interp(Q[:,1],hs,(legc-bc)[:,i]) for i in(0,1)],1)*smooth((Q[:,1]-.12)/.1)[:,None];print('shaft shift',(legc-bc).round(3).tolist());Q[:,[0,2]]+=mv
tr=[Glb(f'{REPO}/public/wardrobe/{x}-trousers.glb').skinned() for x in('travel','armored')]
hi=Q[:,1]>.16
for S_ in [Surface(t['POSITION'].astype(float),t['triangles'][(t['POSITION'][t['triangles']][:,:,1]<.45).all(1)&(t['POSITION'][t['triangles']][:,:,0]>0).all(1)],.006) for t in tr]:
    pass
np.savez('boot_dbg.npz',P=Q,F=F,UV=UV)
W=np.zeros((len(Q),len(J)));toe=smooth((((Q-To)@np.array([np.sin(yaw),0,np.cos(yaw)]))+.02)/.05)*(Q[:,1]<.2);leg=smooth((Q[:,1]-.10)/.13)
W[:,idx('LeftLeg')]=leg;W[:,idx('LeftToeBase')]=(1-leg)*toe;W[:,idx('LeftFoot')]=(1-leg)*(1-toe)
PR,FR,UR=mirror(Q,F,UV);WR=np.zeros_like(W)
for q in('Leg','ToeBase','Foot'): WR[:,idx('Right'+q)]=W[:,idx('Left'+q)]
print('boot top',Q[:,1].max().round(3))
save('boot',np.r_[Q,PR],np.r_[F,FR+len(Q)],np.r_[UV,UR],np.r_[W,WR])

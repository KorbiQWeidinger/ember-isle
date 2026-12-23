from fitlib import *
name=sys.argv[1]
H=JP['mixamorig:LeftHand']
bodyarm=(JP['mixamorig:LeftArm'],JP['mixamorig:LeftForeArm'],H,.1)
if name=='coat':
    z=np.load('coat_lo.npz');P=z['P'].astype(float);F=z['F'];UV=z['UV'];P[:,0]-=(P[:,0].min()+P[:,0].max())/2
    s,ty,tz=.84,1.0,.012;arm=((.29,.38,-.05),(.46,.1,-.05),(.6,-.1,.04),.17);end=.84
    levels=[(.25,.23,1.23),(.13,.23,1.125),(.03,.3,1.03),(-.12,.27,.915)];skirt=[(-.35,.74),(-.6,.58),(-.84,.42)];top=[(.5,.24),(.62,.1)]
else:
    g=Glb('kc.glb');q=g.json['meshes'][0]['primitives'][0];p=g.array(q['attributes']['POSITION']).astype(float);uv=g.array(q['attributes']['TEXCOORD_0']);T=g.array(q['indices']).reshape(-1,3)
    u,inv=np.unique(np.round(p,5),axis=0,return_inverse=True);F=inv.ravel()[T];UV=np.stack([uv[T][...,0],uv[T][...,1]],-1).copy();UV[...,1]=1-UV[...,1];P=u.astype(float)
    P[:,0]-=(P[:,0].min()+P[:,0].max())/2
    ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,2]!=F[:,0]);F=F[ok];UV=UV[ok]
    s,ty,tz=1.1,1.05,-.01;arm=((.2,.25,-.03),(.33,.06,-.05),(.455,-.12,.03),.12);end=1.0
    levels=[(.17,.18,1.23),(.08,.19,1.125),(-.02,.2,1.03),(-.12,.21,.915)];skirt=[(-.3,.72),(-.46,.55)];top=[(.32,.18),(.42,.08)]
src,dst=[],[]
def ring(c,r,d,c2,r2,d2):
    def fr(d): a=np.cross(d,[0,0,1]);a/=np.linalg.norm(a);return a,np.cross(d,a)
    a,b=fr(d);a2,b2=fr(d2)
    for t in np.arange(0,2*np.pi,np.pi/3):
        src.append(c+r*(a*np.cos(t)+b*np.sin(t)));dst.append(c2+r2*(a2*np.cos(t)+b2*np.sin(t)))
ts=np.array([.15,.35,.5,.7,.85,1.])
S0=arm_axis(P,*arm,ts=ts);tb=np.where(ts<=.35,ts,.35+(ts-.35)*(end-.35)/.65);S1=arm_axis(B,*bodyarm,ts=tb)
for (c,r,d),(c2,r2,d2) in zip(S0,S1): ring(c,r,d,c2,max(s*r*.95,r2+.012),d2)
n=len(src)
for i in range(n): src.append(src[i]*[-1,1,1]);dst.append(dst[i]*[-1,1,1])
for y,w,Y in levels:
    a=torso(P,y,w);b=torso(B,Y,{1.23:.22,1.125:.21}.get(Y,.25));print(y,np.round(a,3),np.round(b,3))
    hw=max(s*a[0],b[0]+.012) if Y<1.1 else s*a[0];cz=(b[1]+b[2])/2;hz=max(s*(a[2]-a[1])/2,(b[2]-b[1])/2+.012)
    for x,zz,X,Z in [(a[0],(a[1]+a[2])/2,hw,cz),(-a[0],(a[1]+a[2])/2,-hw,cz),(0,a[1],0,cz-hz),(0,a[2],0,cz+hz)]: src.append([x,y,zz]);dst.append([X,Y,Z])
hipz=(b[1]+b[2])/2-s*(a[1]+a[2])/2
for y,Y in skirt:
    for x,zz in [(.35,0),(-.35,0),(0,-.3),(0,.15),(.2,.15),(-.2,.15)]: src.append([x,y,zz]);dst.append([x*s*.97,Y,zz*s*.97+hipz])
for y,w in top:
    for x,zz in [(w,-.08),(-w,-.08),(0,-.2),(0,.05)]: src.append([x,y,zz]);dst.append([x*s,y*s+ty,zz*s+tz])
src,dst=np.array(src,float),np.array(dst,float)
Q=RBFInterpolator(src,dst,kernel='thin_plate_spline',smoothing=1e-4)(P)
print('moved vs similarity',np.percentile(np.linalg.norm(Q-(P*s+[0,ty,tz]),axis=1),[50,90,99,100]).round(3),Q.min(0).round(3),Q.max(0).round(3))
np.savez(name+'_w1.npz',P=Q,F=F,UV=UV)

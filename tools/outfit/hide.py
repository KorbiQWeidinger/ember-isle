from fitlib import *
# which triangles of the body each coat covers
H=JP['mixamorig:LeftHand'];A,E1=JP['mixamorig:LeftArm'],JP['mixamorig:LeftForeArm']
ab=np.abs(B[:,0])[:,None]*[1,0,0]+B*[0,1,1]
d2=(H-E1)/np.linalg.norm(H-E1);t=.5+.5*((ab-E1)@d2)/np.linalg.norm(H-E1)
aw=BW[:,[i for i,b in enumerate(J) if 'Arm' in b or 'Hand' in b]].sum(1);isarm=(aw>.5)
for n in ('coat','kc'):
    z=np.load(n+'_w1.npz');P=z['P'];k=(np.abs(P[:,0])<.04)&(P[:,2]>.05)&(P[:,1]<1.2)&(P[:,1]>.6);hem=P[k,1].min()
    S0=P[(P[:,0]>.3)&(P[:,1]>.8)&(P[:,1]<1.2)];p=S0*[1,1,1];tt=.5+.5*((p-E1)@d2)/np.linalg.norm(H-E1);end=np.percentile(tt[tt<1.3],99)
    v=np.where(isarm,t<end-.13,(B[:,1]>hem+.03)&(B[:,1]<1.385))
    h=v[BT].all(1);np.save('hide_'+n+'.npy',h);print(n,'vest hem',hem.round(3),'cuff end t',end.round(3),h.sum(),len(h))

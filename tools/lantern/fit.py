"""Recover the concept image camera and the lantern's measurements from hand-picked corners."""
import numpy as np
import os
from scipy.optimize import least_squares
# picks in displayed px -> full image px
P=lambda x,y:(480+x*.21,140+y*.21)
# tiers: name -> left, near, right points at one height ; None skip
T={'base_bot':[(100,1862),(405,1985),(940,1905)],
'base_top':[(100,1760),(400,1852),(940,1790)],
'tier2_bot':[(168,1748),(428,1842),(870,1782)],
'tier2_top':[(178,1660),(432,1712),(866,1690)],
'ped_bot':[(258,1600),(450,1672),(780,1625)],
'ped_flare':[(253,1565),(450,1600),(783,1590)],
'waist':[(335,1385),(470,1400),(697,1385)],
'ped_top':[(288,1215),(460,1245),(748,1222)],
'under_bot':[(290,1195),(455,1240),(760,1205)],
'plat_bot':[(152,1115),(425,1180),(890,1145)],
'plat_top':[(152,1035),(415,1098),(888,1068)],
'step_top':[(207,1015),(440,1060),(835,1032)],
'box_bot':[(243,1005),(440,1048),(800,1022)],
'box_top':[(240,600),(440,622),(800,602)],
'eave_bot':[(78,580),(420,612),(985,588)],
'eave_tip':[(32,462),(400,478),(1015,472)],
'cap_bot':[(387,315),(485,322),(657,315)],
'cap_top':[(390,265),(485,272),(655,266)],}
n=list(T);tip=P(520,78)
def cam(p):
    az,H,D,f,pit,x0=p; 
    c=np.array([-np.sin(az)*D,-np.cos(az)*D,H]) # front face is -Y, camera to its left(-x)
    fw=np.array([np.sin(az)*np.cos(pit),np.cos(az)*np.cos(pit),-np.sin(pit)])
    r=np.array([np.cos(az),-np.sin(az),0]);u=np.cross(r,fw);return c,fw,r,u,f,x0
def pr(C,X):
    c,fw,r,u,f,x0=C;d=np.asarray(X)-c;z=d@fw
    return np.array([591+x0+f*(d@r)/z,332.5-f*(d@u)/z])
def res(q,full=False):
    C=cam(q[:6]);o=[]
    for i,k in enumerate(n):
        w,z=q[6+2*i:8+2*i]
        for s,t in zip([(-w,w),(-w,-w),(w,-w)],T[k]):
            o+=list(pr(C,(*s,z))-P(*t))
    o+=list((pr(C,(0,0,q[-1]))-tip)*3); o+=[(q[-1]-1.7)*1e4, q[6+1]*1e4,q[5]*.0]
    return np.array(o)
z0=[0,.12,.12,.24,.26,.3,.5,.66,.66,.75,.82,.84,.84,1.22,1.22,1.33,1.46,1.5]
q=[.5,1.4,5,1200,.1,0]
for z in z0:q+=[.3,z]
s=least_squares(res,q+[1.7],loss='soft_l1',f_scale=1.0,x_scale=np.abs(q+[1.7])+.1,max_nfev=2000)
print('az %.1f H %.2f D %.2f f %.0f pitch %.1f x0 %.1f'%(np.degrees(s.x[0]),*s.x[1:4],np.degrees(s.x[4]),s.x[5]))
r=res(s.x)
for i,k in enumerate(n):print(k,'half %.3f z %.3f'%tuple(s.x[6+2*i:8+2*i]),r[6*i:6*i+6].round(1))
print(s.x[-1])
np.save(os.path.join(os.path.dirname(os.path.abspath(__file__)),'cam.npy'),s.x[:6])

"""Where every piece goes: whole pieces are scaled, turned and moved until they lie on the picture. Only the sleeves turn a little
at the shoulder, and the hair at the root of the ponytail is drawn through the band."""
import numpy as np
from scipy.spatial.transform import Rotation as R
raw=lambda n:np.load(n+'_lo.npz')['P'].astype(float)
unit=lambda v:np.array(v,float)/np.linalg.norm(v)
def sole_yaw(P):
    q=P[P[:,1]<P[:,1].min()+.03];h=q[:,[0,2]]-q[:,[0,2]].mean(0);w,v=np.linalg.eigh(np.cov(h.T));d=v[:,1];d=d*np.sign(d[1]);return np.degrees(np.arctan2(d[0],d[1]))
cfg=dict(coat=dict(s=[.65,.605,.72],t=[-.002,.726,.074]),trousers=dict(s=[.60,.53,.60],pitch=10,t=[0,.415,.062]),
 bootR=dict(s=.44,yaw=-18,t=[-.147,0,.043]),bootL=dict(s=.44,yaw=18,t=[.147,0,.043]),
 band=dict(s=.185,axis=[-.52,.53,-.65],gem=[.1,.8,.6],t=[-.054,1.267,-.043]))
def placed(n):
    P=raw(n);c=cfg[n]
    if n=='band':
        # flat axis of the ring, and where its stone sits
        C=P.mean(0);w,v=np.linalg.eigh(np.cov((P-C).T));ax=v[:,0]
        r=P-C;h=r@ax;q=r-h[:,None]*ax;f=np.linalg.norm(q,axis=1);C=C+ax*((h.max()+h.min())/2);
        from PIL import Image
        z=np.load('band_lo.npz');im=np.asarray(Image.open('band_color.png').convert('RGB')).astype(int);u=z['UV'].mean(1);px=im[np.clip(((1-u[:,1])*1024).astype(int),0,1023),np.clip((u[:,0]*1024).astype(int),0,1023)]
        hot=(px[:,0]>190)&(px[:,2]<90);g=q[z['F'][hot]].mean((0,1));g=unit(g-(g@ax)*ax)
        t2=np.cross(ax,g);C=C+t2*((q@t2).max()+(q@t2).min())/2
        A=unit(c['axis']);G=unit(np.array(c['gem'])-A*(np.array(c['gem'])@A))
        if c.get('flip'):ax=-ax
        S=np.stack([ax,g,np.cross(ax,g)],1);D=np.stack([A,G,np.cross(A,G)],1)
        # centre from the inner rim
        inn=f<np.percentile(f,30);C=C+(q[inn].max(0)+q[inn].min(0))/2*0
        return (P-C)@S@np.diag(np.broadcast_to(c['s'],3))@D.T+c['t']
    C=(P.max(0)+P.min(0))/2
    if 'yaw' in c:
        C[1]=P[:,1].min();return R.from_euler('y',c['yaw']-sole_yaw(P),degrees=True).apply((P-C)*c['s'])+c['t']
    P=R.from_euler('x',c.get('pitch',0),degrees=True).apply((P-C)*c['s'])+c['t']
    if n=='coat':  # the sleeves turn back at the shoulder, onto her arms
        step=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
        for s in(1,-1):
            A=np.array([s*.122,.875,.085]);w=step((P[:,0]*s-.10)/.09)*step((P[:,1]-.56)/.03)
            Q=R.from_euler('xz',[8,-3*s],degrees=True).apply(P-A)+A;P=P+(Q-P)*w[:,None]
    return P

def squeeze(P):
    """hair at the root of the ponytail goes through the band; returns points"""
    c=cfg['band'];A=unit(c['axis']);B=placed('band');b=B-c['t'];h=b@A;r=np.linalg.norm(b-h[:,None]*A,axis=1)
    ri=np.percentile(r,2);w0,w1=np.percentile(h,[1,99]);q=P-c['t'];H=q@A;V=q-H[:,None]*A;r=np.linalg.norm(V,axis=1)
    # strands on the upper side that cross the band outside it start above it instead
    up=np.array([0,1.,0])-A*A[1];up/=np.linalg.norm(up);st=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1));top=w1+.065;lo=-.024;ang=np.degrees(np.arctan2(V@np.cross(A,up),V@up))
    g=st((ang+80)/25)*st((130-ang)/25)*st((r-.028)/.014)*(H>lo)*(H<top)*st((.155-r)/.05)
    H=H+(w1+(H-lo)/(top-lo)*(top-w1)-H)*g
    lim=ri*.97+np.maximum(H-w1,0)*2;k=(H>w0+.004)&(H<w1+.014)&(r<.12)
    lim=np.where(k,lim,9);k4=6;n=r/((1+(r/lim)**k4)**(1/k4));f=np.where(k,n/np.maximum(r,1e-9),1)
    f=f+(1-f)*np.clip((H-w1)/.014,0,1)
    print('band inner',ri,'outer',np.linalg.norm(b-(b@A)[:,None]*A,axis=1).max(),'width',w0,w1,'moved',(f<.98).sum());P=c['t']+H[:,None]*A+V*f[:,None]
    # the corners of her mouth a little up, as in the picture
    g=lambda s:np.exp(-(((P[:,0]-s*.021)/.0085)**2+((P[:,1]-1.0445)/.007)**2))*(P[:,2]>.17);P[:,1]+=.0034*(g(1)+g(-1));return P

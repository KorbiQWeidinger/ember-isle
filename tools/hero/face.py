"""python face.py straight.glb out.glb colours.png : paints the face of Korbi's picture onto the heroine, over Meshy's
smeared eyes and the mark on her nose. straight.glb: from head.py, reduced. Pixels are those of the check render."""
import sys,cv2,json,struct,numpy as np
from scipy.interpolate import RBFInterpolator
src,dst,colours=sys.argv[1:4]
REF='/mnt/project-files/hero-new/refs/heroine-front.png'
raw=open(src,'rb').read();n=struct.unpack('<I',raw[12:16])[0];G=json.loads(raw[20:20+n]);B=raw[28+n:]
T={5121:np.uint8,5123:np.uint16,5125:np.uint32,5126:np.float32};C={'SCALAR':1,'VEC2':2,'VEC3':3}
def acc(i):
    a=G['accessors'][i];v=G['bufferViews'][a['bufferView']];t=np.dtype(T[a['componentType']]);c=C[a['type']];st=v.get('byteStride') or c*t.itemsize;o=v.get('byteOffset',0)+a.get('byteOffset',0)
    r=np.lib.stride_tricks.as_strided(np.frombuffer(B,np.uint8,offset=o)[:],(a['count'],c*t.itemsize),(st,1));r=np.ascontiguousarray(r).view(t).reshape(a['count'],c)
    return r.astype(np.float32)/np.iinfo(t).max if a.get('normalized') else r
def img(tex):
    v=G['bufferViews'][G['images'][G['textures'][tex]['source']]['bufferView']];o=v.get('byteOffset',0);return cv2.imdecode(np.frombuffer(B[o:o+v['byteLength']],np.uint8),1)
G['materials'][0]['pbrMetallicRoughness']['metallicFactor']=0;p=G['meshes'][0]['primitives'][0];P,N,UV=[acc(p['attributes'][k]) for k in('POSITION','NORMAL','TEXCOORD_0')];I=acc(p['indices']).reshape(-1,3).astype(int)
base=img(G['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']);H,W=base.shape[:2]
D=.15/np.tan(np.pi/18)
def screen(P):
    f=D/(D-P[:,2]);return np.stack([600+P[:,0]*f*4000,600-(P[:,1]-.72)*f*4000],1)
S=screen(P)
LOCKS=[[(330,10),(262,75),(218,170),(192,260),(163,390),(134,560),(118,600),(110,720),(92,775),(35,520),(80,200),(150,0)],[(690,0),(745,95),(775,190),(822,275),(900,395),(915,380),(915,670),(885,650),(868,480),(850,370),(828,310),(905,395),(1000,0)]]
# depth seen from the front, so that nothing behind the face is painted
cand=(P[I].mean(1)[:,2]>-.05)&(P[I].mean(1)[:,1]>.55)&(abs(P[I].mean(1)[:,0])<.2)
FN=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]);FN/=np.linalg.norm(FN,axis=1,keepdims=True)+1e-12
Z=np.full((1200,1200),-9.,np.float32)
def raster(tri):
    """whole pixels inside a triangle and their weights"""
    a=np.floor(tri.min(0)).astype(int);b=np.ceil(tri.max(0)).astype(int)+1
    x,y=np.meshgrid(np.arange(a[0],b[0]),np.arange(a[1],b[1]));x=x.ravel();y=y.ravel()
    d=(tri[1,1]-tri[2,1])*(tri[0,0]-tri[2,0])+(tri[2,0]-tri[1,0])*(tri[0,1]-tri[2,1])
    if abs(d)<1e-9:return None
    u=((tri[1,1]-tri[2,1])*(x-tri[2,0])+(tri[2,0]-tri[1,0])*(y-tri[2,1]))/d;v=((tri[2,1]-tri[0,1])*(x-tri[2,0])+(tri[0,0]-tri[2,0])*(y-tri[2,1]))/d
    w=1-u-v;return x,y,np.stack([u,v,w],1)
for t in np.where(cand&(FN[:,2]>0))[0]:
    q=raster(S[I[t]])
    if q is None:continue
    x,y,w=q;k=(w>-.01).all(1)&(x>=0)&(x<1200)&(y>=0)&(y<1200);np.maximum.at(Z,(y[k],x[k]),w[k]@P[I[t],2])
PAIRS=[((200,425),(350,640)),((410,420),(495,662)),((290,350),(415,586)),((300,458),(415,674)),((640,425),(672,658)),((805,415),(808,640)),((715,350),(742,586)),((715,464),(742,672)),
((440,312),(522,562)),((300,276),(410,520)),((185,302),(318,550)),((595,312),(636,562)),((705,276),(760,520)),((815,298),(850,550)),
((515,702),(580,824)),((412,660),(510,800)),((618,655),(650,796)),((520,420),(580,640)),((515,630),(580,765)),
((352,792),(470,907)),((655,788),(692,905)),((505,801),(585,911)),((505,768),(585,880)),((505,864),(585,953)),
((560,1050),(590,1068)),((150,600),(290,760)),((180,790),(318,870)),((260,920),(400,990)),((400,1000),(500,1050)),((870,640),(880,720)),((845,770),(850,860)),((750,910),(760,985)),((640,1030),(680,1045)),
((510,30),(590,320)),((230,130),(400,400)),((740,130),(780,400))]
m=RBFInterpolator(np.array([a for a,_ in PAIRS],float),np.array([b for _,b in PAIRS],float),kernel='thin_plate_spline',smoothing=20)
yy,xx=np.mgrid[0:1200:8,0:1200:8];M=m(np.stack([xx.ravel(),yy.ravel()],1).astype(float)).reshape(150,150,2).astype(np.float32)
M=cv2.warpAffine(M,np.float32([[8,0,0],[0,8,0]]),(1200,1200),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
art=cv2.imread(REF)[30:280,240:490];art=cv2.resize(art,(1200,1200),interpolation=cv2.INTER_LANCZOS4)
face=cv2.remap(art,M[...,0],M[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
# the picture is lit from her left: same brightness on both cheeks
poly=np.array([(270,75),(400,55),(620,50),(690,75),(745,200),(800,300),(838,400),(848,560),(835,720),(790,840),(715,935),(635,1020),(560,1030),(470,1015),(370,945),(300,865),(262,750),(245,600),(205,505),(168,450),(182,300),(225,200)])
mask=np.zeros((1200,1200),np.uint8);cv2.fillPoly(mask,[poly],255);inner=cv2.erode(mask,np.ones((21,21)));A=cv2.GaussianBlur(inner,(0,0),11).astype(np.float32)/255
skip=np.zeros((1200,1200),np.uint8)  # what is not skin does not count for how the skin is lit
for e in [((300,405),(135,75)),((718,405),(135,75)),((300,295),(150,38)),((705,295),(150,38)),((505,815),(180,75)),((515,680),(110,45))]:cv2.ellipse(skip,e[0],e[1],0,0,360,255,-1)
L=face.astype(np.float32);k=((mask>0)&(skip==0)).astype(np.float32)[...,None]
sm=lambda v,s:cv2.GaussianBlur(cv2.resize(v,(300,300),interpolation=cv2.INTER_AREA),(0,0),s/4)
low=sm(L*k,30)/(sm(k,30)[...,None]+1e-3);low=cv2.resize(low,(1200,1200),interpolation=cv2.INTER_CUBIC)
SKIN=np.float32([134,170,220])  # BGR, Meshy's own skin on neck and temples
face=np.clip(L*(SKIN/np.maximum(low,20))**.88,0,255)
cv2.imwrite('/tmp/h/face_flat.png',(face*A[...,None]+128*(1-A[...,None])).astype(np.uint8))
out=base.astype(np.float32);done=np.zeros((H,W),np.float32);UVp=UV*[W,H]-.5
for t in np.where(cand&(FN[:,2]>.12))[0]:
    s=S[I[t]]
    if s[:,0].max()<140 or s[:,0].min()>860 or s[:,1].min()>1040 or s[:,1].max()<40:continue
    q=raster(UVp[I[t]])
    if q is None:continue
    x,y,w=q;k=(w>-.35).all(1)&(x>=0)&(x<W)&(y>=0)&(y<H)
    if not k.any():continue
    x,y,w=x[k],y[k],w[k];sp=(w@s).astype(np.float32);z=w@P[I[t],2];q=np.clip(sp.round().astype(int),0,1199)
    see=z>Z[q[:,1],q[:,0]]-.006
    c=cv2.remap(face.astype(np.float32),sp[None,:,0],sp[None,:,1],cv2.INTER_LINEAR)[0];a=A[q[:,1],q[:,0]]*see*np.clip((FN[t,2]-.12)/.25,0,1)
    b=a>done[y,x];x,y,a,c=x[b],y[b],a[b],c[b];done[y,x]=a;out[y,x]=base[y,x]*(1-a[:,None])+c*a[:,None]
# locks beside her face: Meshy had painted skin on them
hair=np.zeros((1200,1200),np.uint8)
for q in LOCKS:cv2.fillPoly(hair,[np.array(q)],255)
hair=cv2.GaussianBlur(hair,(0,0),2).astype(np.float32)/255
for t in np.where(cand&(FN[:,2]>-.2))[0]:
    s=S[I[t]];c=s.mean(0).astype(int)
    if not(0<=c[0]<1200 and 0<=c[1]<1200) or hair[c[1],c[0]]<.05:continue
    q=raster(UVp[I[t]])
    if q is None:continue
    x,y,w=q;k=(w>-.35).all(1)&(x>=0)&(x<W)&(y>=0)&(y<H);x,y,w=x[k],y[k],w[k]
    if not len(x):continue
    sp=np.clip((w@s).round().astype(int),0,1199);c=base[y,x].astype(np.float32);l=c@[.114,.587,.299]
    pale=np.clip((c[:,1]/(c[:,2]+1)-.52)/.12,0,1)*np.clip((l-70)/30,0,1)*hair[sp[:,1],sp[:,0]]*((w@P[I[t],2])>Z[sp[:,1],sp[:,0]]-.004)*((sp[:,0]>150)|(w@P[I[t],2]>.02))
    new=np.float32([38,66,134])*(.45+.55*l/150)[:,None]
    out[y,x]=out[y,x]*(1-pale[:,None])+new*pale[:,None]
out=out.clip(0,255).astype(np.uint8);cv2.imwrite(colours,out);np.save('/tmp/h/done.npy',done.astype(np.float16))
j=cv2.imencode('.jpg',out,[1,95])[1].tobytes();B=B+b'\0'*(-len(B)%4);G['bufferViews'].append({'buffer':0,'byteOffset':len(B),'byteLength':len(j)});B+=j+b'\0'*(-len(j)%4)
G['images'][G['textures'][G['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']].update(bufferView=len(G['bufferViews'])-1,mimeType='image/jpeg');G['buffers'][0]['byteLength']=len(B)
t=json.dumps(G).encode();t+=b' '*(-len(t)%4)
open(dst,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(t)+len(B))+struct.pack('<II',len(t),0x4E4F534A)+t+struct.pack('<II',len(B),0x4E4942)+B)

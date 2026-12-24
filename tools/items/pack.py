# pack.py name out height originfrac(x,y,z of box, y up) [quality size]: low mesh + baked pictures -> glb with webp
import sys,json,struct,io,numpy as np
from PIL import Image
n,out,h=sys.argv[1],sys.argv[2],float(sys.argv[3]);o=[float(v) for v in sys.argv[4].split(',')]
z=np.load(n+'_lo.npz');P,F,UV=z['P'],z['F'],z['UV'];lo,hi=P.min(0),P.max(0);c=lo+(hi-lo)*np.array(o);s=h/(hi[1]-lo[1]);P=(P-c)*s
u=UV.reshape(-1,2).copy();u[:,1]=1-u[:,1]
fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);N=np.zeros_like(P)
for k in range(3):np.add.at(N,F[:,k],fn)
N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
V=np.c_[P[F.ravel()],N[F.ravel()],u].astype('f4');V,ix=np.unique(V,axis=0,return_inverse=True);ix=ix.ravel().astype('u2' if len(V)<65536 else 'u4')
blobs=[V[:,:3].tobytes(),V[:,3:6].tobytes(),V[:,6:].tobytes(),ix.tobytes()]
for k,q in(('color',90),('orm',84),('normal',90)):
    i=Image.open(f'{n}_{k}.png').convert('RGB')
    if k=='orm': i=i.resize((i.width//2,)*2)
    b=io.BytesIO();i.save(b,'WEBP',quality=q,method=5);blobs.append(b.getvalue())
bv=[];d=b''
for i,b in enumerate(blobs):
    v={'buffer':0,'byteOffset':len(d),'byteLength':len(b)}
    if i<4:v['target']=34962 if i<3 else 34963
    bv.append(v);d+=b+b'\0'*(-len(b)%4)
A=lambda i,t,c,ct=5126,**k:dict(bufferView=i,componentType=ct,count=c,type=t,**k)
T=lambda i:{'extensions':{'EXT_texture_webp':{'source':i}},'sampler':0}
g={'asset':{'version':'2.0'},'extensionsUsed':['EXT_texture_webp'],'extensionsRequired':['EXT_texture_webp'],'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':out}],
'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'TEXCOORD_0':2},'indices':3,'material':0}]}],
'materials':[{'name':out,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':1}},'normalTexture':{'index':2}}],
'textures':[T(0),T(1),T(2)],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],'images':[{'bufferView':4+i,'mimeType':'image/webp'} for i in range(3)],
'accessors':[A(0,'VEC3',len(V),min=V[:,:3].min(0).tolist(),max=V[:,:3].max(0).tolist()),A(1,'VEC3',len(V)),A(2,'VEC2',len(V)),A(3,'SCALAR',len(ix),5123 if ix.dtype==np.uint16 else 5125)],'bufferViews':bv,'buffers':[{'byteLength':len(d)}]}
j=json.dumps(g).encode();j+=b' '*(-len(j)%4);open(out+'.glb','wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(d))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(d),0x4E4942)+d)
print(out,len(F),'tris',(28+len(j)+len(d))//1024,'KB',((hi-lo)*s).round(3))

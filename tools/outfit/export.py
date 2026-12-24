from fitlib import *
import io,struct
from PIL import Image
OUT=sys.argv[1]
def normals(P,F):
    N=np.zeros_like(P);a,b,c=P[F[:,0]],P[F[:,1]],P[F[:,2]];f=np.cross(b-a,c-a);f/=np.linalg.norm(f,axis=1,keepdims=True)+1e-15
    for k in range(3):
        x,y=P[F[:,(k+1)%3]]-P[F[:,k]],P[F[:,(k+2)%3]]-P[F[:,k]];w=np.arccos(np.clip((x*y).sum(1)/(np.linalg.norm(x,axis=1)*np.linalg.norm(y,axis=1)+1e-15),-1,1));np.add.at(N,F[:,k],f*w[:,None])
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-15)
# Meshy's colours are paler than in the picture of the man: how much light they throw back, and how strong the colour is.
# Measured on patches of the page beside patches of the picture. Korbi's own coat stays as it came.
GRADE={'coat':(.62,1.3),'belt':(.55,1.3),'guard':(.55,1.4),'boot':(.6,1.35)}
def grade(im,gain,strength):
    a=np.asarray(im)/255.;a=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4);l=a@[.2126,.7152,.0722]
    a=np.clip(gain*(l[...,None]+strength*(a-l[...,None])),0,1);a=np.where(a<=.0031308,a*12.92,1.055*a**(1/2.4)-.055)
    return Image.fromarray(np.round(a*255).astype('u1'))
def jpg(n,k,size,q):
    im=Image.open(f'{n}_{k}.png').convert('RGB')
    if k=='color' and n=='belt':  # the coat's blue ran onto the belt's edge
        a=np.asarray(im).astype(float);d=np.clip((a[...,2]-a[...,0]+12)/16,0,1)[...,None];l=a.mean(-1,keepdims=True);a=a*(1-d)+l*np.array([1.42,.93,.65])*d;im=Image.fromarray(np.clip(a,0,255).astype('u1'))
    if k=='color' and n in GRADE: im=grade(im,*GRADE[n])
    if k=='orm': r,g,b_=im.split();im=Image.merge('RGB',(Image.open(f'{n}_ao.png').convert('L').resize(im.size,Image.LANCZOS),g,b_))
    if im.size[0]>size: im=im.resize((size,size),Image.LANCZOS)
    b=io.BytesIO();im.save(b,'JPEG',quality=q,subsampling=0);return b.getvalue()
def write(n,file,title,size):
    z=np.load(n+'_w2.npz');P,F,UV,W=z['P'],z['F'],z['UV'].astype('f4').copy(),z['W'];UV[...,1]=1-UV[...,1];N=normals(P,F)
    key=np.concatenate([F.reshape(-1,1),np.round(UV.reshape(-1,2)*65536)],1);_,first,ix=np.unique(key,axis=0,return_index=True,return_inverse=True)
    v=F.ravel()[first];o=np.argsort(-W[v],1)[:,:4];w=np.take_along_axis(W[v],o,1).astype('f4');w[w<.004]=0;w/=w.sum(1,keepdims=True);o=np.where(w>0,o,0)
    buf=bytearray();views=[];acc=[]
    def view(b,t=None):
        while len(buf)%4: buf.append(0)
        views.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(b),**({'target':t} if t else {})});buf.extend(b);return len(views)-1
    def a(x,ct,ty,t=None,mm=False):
        acc.append({'bufferView':view(x.tobytes(),t),'componentType':ct,'count':len(x) if ty!='SCALAR' else x.size,'type':ty,**({'min':x.min(0).tolist(),'max':x.max(0).tolist()} if mm else {})});return len(acc)-1
    prim={'attributes':{'POSITION':a(P[v].astype('<f4'),5126,'VEC3',34962,True),'NORMAL':a(N[v].astype('<f4'),5126,'VEC3',34962),'TEXCOORD_0':a(UV.reshape(-1,2)[first].astype('<f4'),5126,'VEC2',34962),'JOINTS_0':a(o.astype('<u2'),5123,'VEC4',34962),'WEIGHTS_0':a(w.astype('<f4'),5126,'VEC4',34962)},'indices':a(ix.ravel().astype('<u4'),5125,'SCALAR',34963),'material':0}
    ib=a(np.array([m.T for m in body['inverse']]).astype('<f4').reshape(-1,16),5126,'MAT4')
    im=[view(jpg(n,k,s,q)) for k,s,q in(('color',size,90),('orm',size//2,85),('normal',size,92))]
    # the man's own joints, nothing else of him
    src=man.json;node=next(x for x in src['nodes'] if 'skin' in x);js=src['skins'][node['skin']]['joints'];num={j:i for i,j in enumerate(js)}
    nodes=[{k:x for k,x in {**src['nodes'][j],'children':[num[c] for c in src['nodes'][j].get('children',[]) if c in num]}.items() if k in('name','translation','rotation','scale') or(k=='children' and x)} for j in js]
    kids={c for x in nodes for c in x.get('children',[])};roots=[i for i in range(len(nodes)) if i not in kids];nodes.append({'name':title,'mesh':0,'skin':0});nodes.append({'name':title+' rig','children':roots+[len(nodes)-1]})
    g={'asset':{'version':'2.0','generator':'ember-isle tools/outfit/export.py'},'scene':0,'scenes':[{'name':title,'nodes':[len(nodes)-1]}],'nodes':nodes,'meshes':[{'name':title,'primitives':[prim]}],'skins':[{'joints':list(range(len(js))),'inverseBindMatrices':ib}],
     'materials':[{'name':title,'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':1}},'normalTexture':{'index':2},'occlusionTexture':{'index':1}}],'textures':[{'sampler':0,'source':i} for i in range(3)],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],'images':[{'bufferView':i,'mimeType':'image/jpeg'} for i in im],'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(buf)}]}
    t=json.dumps(g,separators=(',',':')).encode();t+=b' '*(-len(t)%4);buf+=b'\0'*(-len(buf)%4)
    open(f'{OUT}/{file}.glb','wb').write(struct.pack('<4sIIII',b'glTF',2,28+len(t)+len(buf),len(t),0x4E4F534A)+t+struct.pack('<II',len(buf),0x4E4942)+buf);print(file,len(F),'triangles',round((28+len(t)+len(buf))/1e6,2),'MB')
for x in [('coat','caped-coat','Caped Coat',2048),('kc','ember-coat','Ember Coat',2048),('belt','ember-belt','Ember Belt',1024),('guard','arm-guards','Arm Guards',1024),('boot','ember-boots','Ember Boots',1024)]: write(*x)

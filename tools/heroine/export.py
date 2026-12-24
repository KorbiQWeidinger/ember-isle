"""export.py <repository> [piece ...]: writes her model with band and moves, the regions file and one file per garment"""
import sys,io,json,struct,zlib,os
from skel import *;import skirt,clips
from PIL import Image,ImageFilter
from scipy.spatial.transform import Rotation as R
REPO=sys.argv[1];only=sys.argv[2:]
G=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'grade.json')))
JN=['mixamorig:'+n if n!='headfront' else n for n in NAMES]+[f'Skirt{k:02d}' for k in range(skirt.K)]
PA=PAR+[IDX['Hips']]*skirt.K;RS=np.r_[REST,np.array([np.block([[np.eye(3),p[:,None]],[np.zeros((1,3)),np.ones((1,1))]]) for p in skirt.PIV])]
inv=np.linalg.inv
def lin(a):a=a/255.;return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def srgb(a):a=np.clip(a,0,1);return np.where(a<=.0031308,a*12.92,1.055*a**(1/2.4)-.055)*255
def tex(n,k,size,q):
    im=Image.open(f'{n}_{k}.png').convert('RGB')
    if k=='color' and n in G:
        a=lin(np.asarray(im).astype('f4')).astype('f4');r,g=a[...,0],np.maximum(a[...,1],1e-4);red=np.clip((r/g-2.1)/.7,0,1);light=np.clip((r-.30)/.2,0,1)
        w={'red':red*(1-.85*light if n=='body' else 1),};w['light']=(1-w['red'])*light;w['dark']=(1-w['red'])*(1-light)
        a=a*sum(w[q][...,None]*np.array(G[n].get(q,(1,1,1)),'f4') for q in w);im=Image.fromarray(srgb(a).round().astype('u1'))
    if k=='orm':
        r,g,b=im.split();ao=Image.open(n+'_ao.png').convert('L').filter(ImageFilter.GaussianBlur(1)).resize(im.size,Image.LANCZOS);im=Image.merge('RGB',(ao,g,b))
    if im.size[0]>size:im=im.resize((size,size),Image.LANCZOS)
    b=io.BytesIO();im.save(b,'JPEG',quality=q,subsampling=0);return b.getvalue()
def normals(P,F):
    N=np.zeros_like(P);a,b,c=P[F[:,0]],P[F[:,1]],P[F[:,2]];f=np.cross(b-a,c-a);f/=np.linalg.norm(f,axis=1,keepdims=True)+1e-15
    for k in range(3):
        x,y=P[F[:,(k+1)%3]]-P[F[:,k]],P[F[:,(k+2)%3]]-P[F[:,k]];w=np.arccos(np.clip((x*y).sum(1)/(np.linalg.norm(x,axis=1)*np.linalg.norm(y,axis=1)+1e-15),-1,1));np.add.at(N,F[:,k],f*w[:,None])
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-15)
def glow(s,n):
    """the amber stones and signs shine by themselves"""
    if n not in('coat','band'):return {}
    a=np.asarray(Image.open(n+'_color.png').convert('RGB')).astype(float);z=np.load(n+('_w2' if n=='coat' else '_w')+'.npz');m=np.clip((a[...,0]-195)/40,0,1)*np.clip((a[...,1]-a[...,2]-55)/40,0,1)*np.clip((a[...,0]-a[...,2]-105)/40,0,1)
    
    if n=='coat':
        import cv2
        P,F,UV=z['P'],z['F'],z['UV'];c=P[F].mean(1);k=(np.abs(c[:,0])<.035)&(np.abs(c[:,1]-.944)<.035)&(c[:,2]>.15);t=np.zeros(m.shape,'u1')
        for q in np.round(np.stack([UV[k][...,0]*len(m)-.5,(1-UV[k][...,1])*len(m)-.5],-1)).astype('i4'):cv2.fillConvexPoly(t,q,1)
        m=t*np.clip((a[...,0]-168)/45,0,1)*np.clip((a[...,0]-a[...,2]-70)/40,0,1);a[...,1]=np.maximum(a[...,1],150)
    print(n,'glow texels',(m>.5).sum());e=a*[1,.8,.45]*m[...,None];b=io.BytesIO();Image.fromarray(e.clip(0,255).astype('u1')).resize((512,512),Image.LANCZOS).save(b,'JPEG',quality=88)
    s.im.append({'bufferView':s.view(b.getvalue()),'mimeType':'image/jpeg'});s.tx.append({'sampler':0,'source':len(s.im)-1});return {'emissiveTexture':{'index':len(s.tx)-1},'emissiveFactor':[1,1,1]}
class W_:
    def __init__(s):s.buf=bytearray();s.v=[];s.a=[];s.im=[];s.tx=[];s.mt=[];s.me=[]
    def view(s,b,t=None):
        while len(s.buf)%4:s.buf.append(0)
        s.v.append({'buffer':0,'byteOffset':len(s.buf),'byteLength':len(b),**({'target':t} if t else {})});s.buf.extend(b);return len(s.v)-1
    def acc(s,x,ct,ty,t=None,mm=False):
        s.a.append({'bufferView':s.view(x.tobytes(),t),'componentType':ct,'count':len(x) if ty!='SCALAR' else x.size,'type':ty,**({'min':np.atleast_1d(x.min(0)).tolist(),'max':np.atleast_1d(x.max(0)).tolist()} if mm else {})});return len(s.a)-1
    def material(s,n,size):
        i=[]
        for k,z,q in(('color',size,91),('orm',size//2,85),('normal',min(size,2048),91)):
            s.im.append({'bufferView':s.view(tex(n,k,z,q)),'mimeType':'image/jpeg'});s.tx.append({'sampler':0,'source':len(s.im)-1});i.append(len(s.tx)-1)
        s.mt.append({'name':n,'doubleSided':n not in('body',),'pbrMetallicRoughness':{'baseColorTexture':{'index':i[0]},'metallicRoughnessTexture':{'index':i[1]}},'normalTexture':{'index':i[2]},'occlusionTexture':{'index':i[1]},'extensions':{'KHR_materials_specular':{'specularFactor':.55,'specularColorFactor':[1,.8,.62] if n=='body' else [1,.9,.8]}},**glow(s,n)});return len(s.mt)-1
    def prim(s,n,mat):
        z=np.load(n+('_w2' if n=='coat' else '_w')+'.npz');P,F,UV,W=z['P'].astype(float),z['F'],z['UV'].astype('f4').copy(),z['W']
        if W.shape[1]<len(JN):W=np.c_[W,np.zeros((len(W),len(JN)-W.shape[1]))]
        N=normals(P,F);reg=None
        if n=='body':
            c=P[F].mean(1);y=c[:,1];t=np.asarray(Image.open('body_color.png').convert('RGB')).astype(int);u=UV.mean(1);px=t[((1-u[:,1])*4095).astype(int),(u[:,0]*4095).astype(int)];navy=px[:,2]>px[:,0]-4;hand=(np.abs(c[:,0])>.285)&(y<.69);r=np.where((y>.975)|hand,0,np.where(y<.185,3,np.where((y<.61)|((y<.68)&navy),2,1)));o=np.argsort(r,kind='stable');F,UV,r=F[o],UV[o],r[o];reg={k:[int(np.argmax(r==i)),int((r==i).sum())] for i,k in((1,'upper-body'),(2,'legs'),(3,'feet'))}
        UV=UV.copy();UV[...,1]=1-UV[...,1]
        key=np.concatenate([F.reshape(-1,1),np.round(UV.reshape(-1,2)*65536)],1);_,first,ix=np.unique(key,axis=0,return_index=True,return_inverse=True)
        v=F.ravel()[first];o=np.argsort(-W[v],1)[:,:4];w=np.take_along_axis(W[v],o,1).astype('f4');w[w<.004]=0;w/=w.sum(1,keepdims=True);o=np.where(w>0,o,0);ind=ix.ravel().astype('<u4')
        p={'attributes':{'POSITION':s.acc(P[v].astype('<f4'),5126,'VEC3',34962,True),'NORMAL':s.acc(N[v].astype('<f4'),5126,'VEC3',34962),'TEXCOORD_0':s.acc(UV.reshape(-1,2)[first].astype('<f4'),5126,'VEC2',34962),'JOINTS_0':s.acc(o.astype('<u2'),5123,'VEC4',34962),'WEIGHTS_0':s.acc(w,5126,'VEC4',34962)},'indices':s.acc(ind,5125,'SCALAR',34963),'material':mat}
        s.tri=getattr(s,'tri',0)+len(F);return p,reg,ind,len(v)
    def nodes(s,title,meshes):
        nd=[]
        for i,n in enumerate(JN):
            l=RS[i] if PA[i]<0 else inv(RS[PA[i]])@RS[i];ch=[j for j in range(len(JN)) if PA[j]==i];nd.append({'name':n,'translation':l[:3,3].tolist(),'rotation':R.from_matrix(l[:3,:3]).as_quat().tolist(),**({'children':ch} if ch else {})})
        ib=s.acc(np.array([inv(m).T for m in RS]).astype('<f4').reshape(-1,16),5126,'MAT4');kids=[PA.index(-1)]
        for k,(nm,_) in enumerate(meshes):nd.append({'name':nm,'mesh':k,'skin':0});kids.append(len(nd)-1)
        nd.append({'name':title,'children':kids});s.nd=nd;s.sk=[{'joints':list(range(len(JN))),'inverseBindMatrices':ib}];s.me=[{'name':nm,'primitives':p} for nm,p in meshes]
    def save(s,path,anims=None):
        s.buf+=b'\0'*(-len(s.buf)%4);g={'asset':{'version':'2.0','generator':'ember-isle tools/heroine/export.py'},'scene':0,'extensionsUsed':['KHR_materials_specular'],'scenes':[{'nodes':[len(s.nd)-1]}],'nodes':s.nd,'meshes':s.me,'skins':s.sk,'materials':s.mt,'textures':s.tx,'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],'images':s.im,'accessors':s.a,'bufferViews':s.v,'buffers':[{'byteLength':len(s.buf)}],**({'animations':anims} if anims else {})}
        t=json.dumps(g,separators=(',',':')).encode();t+=b' '*(-len(t)%4);n=28+len(t)+len(s.buf);open(path,'wb').write(struct.pack('<4sIIII',b'glTF',2,n,len(t),0x4E4F534A)+t+struct.pack('<II',len(s.buf),0x4E4942)+s.buf);print(os.path.basename(path),s.tri,'triangles',round(n/1e6,2),'MB')
def animate(w):
    out=[]
    for c in clips.C.names:
        T=clips.length(c);n=round(T*30)+1;Ws=np.array([clips.moment(c,k/(n-1)) for k in range(n)]);op=skirt.openings(c,n,'Jump' not in c)
        tm=w.acc(np.linspace(0,T,n).astype('<f4'),5126,'SCALAR',None,True);sm=[];ch=[]
        def tr(i,path,v,k):sm.append({'input':tm,'output':w.acc(v.astype('<f4'),5126,k),'interpolation':'LINEAR'});ch.append({'sampler':len(sm)-1,'target':{'node':i,'path':path}})
        tr(PA.index(-1),'translation',Ws[:,PA.index(-1),:3,3],'VEC3')
        for i in range(len(JN)):
            if i<56:l=Ws[:,i] if PA[i]<0 else inv(Ws[:,PA[i]])@Ws[:,i];m=l[:,:3,:3]
            else:
                h=REST[IDX['Hips']][:3,:3];m=np.array([h.T@skirt.turn(i-56,a) for a in op[:,i-56]])
            q=R.from_matrix(m).as_quat()
            for k in range(1,n):
                if q[k]@q[k-1]<0:q[k]*=-1
            tr(i,'rotation',q,'VEC4')
        out.append({'name':c,'samplers':sm,'channels':ch})
    return out
if not only or 'body' in only:
    w=W_();p,reg,ind,nv=w.prim('body',w.material('body',4096));b,*_=w.prim('band',w.material('band',512));w.nodes('Ember heroine',[('Heroine',[p]),('Hair band',[b])]);w.save(REPO+'/public/models/ember-heroine.glb',animate(w))
    json.dump({'body':'ember-heroine','triangles':len(ind)//3,'vertices':nv,'indexCrc32':zlib.crc32(ind.tobytes()),'regions':reg},open(REPO+'/public/wardrobe/ember-heroine-regions.json','w'),indent=1);print(reg)
for f,title,ps,size in(('ember-tunic','Ember Tunic','coat',2048),('puffed-trousers','Puffed Trousers','trousers',2048),('buckled-boots','Buckled Boots','boots',2048)):
    if only and f not in only:continue
    w=W_()
    w=W_();p,*_=w.prim(ps,w.material(ps,size));w.nodes(title,[(title,[p])]);w.save(f'{REPO}/public/wardrobe/{f}.glb')

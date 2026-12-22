import json,struct,numpy as np
def write(path,prims):
    """prims: list of (name, P, N, UV, I, colours.jpg, relief.jpg, roughness.jpg)"""
    B=b'';G=dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0,name='Ferenc')],meshes=[dict(name='Ferenc',primitives=[])],bufferViews=[],accessors=[],images=[],textures=[],materials=[],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)])
    def view(b,t=None):
        nonlocal B;B+=b'\0'*(-len(B)%4);G['bufferViews'].append(dict(buffer=0,byteOffset=len(B),byteLength=len(b),**({'target':t} if t else {})));B+=b;return len(G['bufferViews'])-1
    def acc(a,ty,ct,t,**k):G['accessors'].append(dict(bufferView=view(a.tobytes(),t),componentType=ct,count=a.size//{'SCALAR':1,'VEC2':2,'VEC3':3}[ty],type=ty,**k));return len(G['accessors'])-1
    for name,P,N,U,I,*pics in prims:
        P=P.astype('<f4');at=dict(POSITION=acc(P,'VEC3',5126,34962,min=P.min(0).tolist(),max=P.max(0).tolist()),NORMAL=acc(N.astype('<f4'),'VEC3',5126,34962),TEXCOORD_0=acc(U.astype('<f4'),'VEC2',5126,34962))
        t=[]
        for f in pics:G['images'].append(dict(bufferView=view(open(f,'rb').read()),mimeType='image/jpeg'));G['textures'].append(dict(source=len(G['images'])-1,sampler=0));t.append(len(G['textures'])-1)
        G['materials'].append(dict(name=name,pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=1,baseColorTexture=dict(index=t[0]),metallicRoughnessTexture=dict(index=t[2])),normalTexture=dict(index=t[1]),doubleSided=True))
        G['meshes'][0]['primitives'].append(dict(attributes=at,indices=acc(I.astype('<u4').ravel(),'SCALAR',5125,34963),material=len(G['materials'])-1))
    B+=b'\0'*(-len(B)%4);G['buffers']=[dict(byteLength=len(B))];t=json.dumps(G).encode();t+=b' '*(-len(t)%4)
    open(path,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(t)+len(B))+struct.pack('<II',len(t),0x4E4F534A)+t+struct.pack('<II',len(B),0x4E4942)+B)

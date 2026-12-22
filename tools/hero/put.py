"""python put.py in.glb colours.jpg out.glb : swaps the colour picture of a GLB and takes the metal out of its material."""
import sys,json,struct
raw=open(sys.argv[1],'rb').read();n=struct.unpack('<I',raw[12:16])[0];G=json.loads(raw[20:20+n]);B=raw[28+n:];j=open(sys.argv[2],'rb').read()
m=G['materials'][0]['pbrMetallicRoughness'];m['metallicFactor']=0
t=G['textures'][m['baseColorTexture']['index']]['source'];B+=b'\0'*(-len(B)%4);G['bufferViews'].append({'buffer':0,'byteOffset':len(B),'byteLength':len(j)});B+=j+b'\0'*(-len(j)%4)
G['images'][t].update(bufferView=len(G['bufferViews'])-1,mimeType='image/jpeg');G['buffers'][0]['byteLength']=len(B)
t=json.dumps(G).encode();t+=b' '*(-len(t)%4)
open(sys.argv[3],'wb').write(struct.pack('<4sII',b'glTF',2,28+len(t)+len(B))+struct.pack('<II',len(t),0x4E4F534A)+t+struct.pack('<II',len(B),0x4E4942)+B)

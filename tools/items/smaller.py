# smaller.py file.glb size : makes the normal picture of a finished item smaller, for less room on the graphics card
import sys,json,struct,io
from PIL import Image
f,size=sys.argv[1],int(sys.argv[2]);b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];g=json.loads(b[20:20+n]);B=b[28+n:]
t=g['textures'][g['materials'][0]['normalTexture']['index']];i=t.get('extensions',{}).get('EXT_texture_webp',t)['source'];which=g['images'][i]['bufferView']
out=b''
for k,v in enumerate(g['bufferViews']):
    d=B[v.get('byteOffset',0):][:v['byteLength']]
    if k==which:
        im=Image.open(io.BytesIO(d)).convert('RGB')
        if im.width>size: o=io.BytesIO();im.resize((size,size),Image.LANCZOS).save(o,'WEBP',quality=92,method=6);d=o.getvalue()
    v['byteOffset']=len(out);v['byteLength']=len(d);out+=d+b'\0'*(-len(d)%4)
g['buffers'][0]['byteLength']=len(out);j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
open(f,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(out))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(out),b'BIN\0')+out)

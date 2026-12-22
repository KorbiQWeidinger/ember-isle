import sys,numpy as np
from glbany import read
from glbout import write
import json,struct
f,out,n=sys.argv[1:4];a=np.load(n);P,N,U,I=read(f)
raw=open(f,'rb').read();k=struct.unpack('<I',raw[12:16])[0];G=json.loads(raw[20:20+k]);B=raw[28+k:];m=G['materials'][0];pb=m['pbrMetallicRoughness']
for t,nm in((pb['baseColorTexture'],'hc'),(m['normalTexture'],'hn'),(pb['metallicRoughnessTexture'],'hm')):
    im=G['images'][G['textures'][t['index']]['source']];v=G['bufferViews'][im['bufferView']];o=v.get('byteOffset',0);open(nm+'.img','wb').write(B[o:o+v['byteLength']]);print(nm,im['mimeType'])
print(m)
import cv2
for nm in('hc','hn','hm'):cv2.imwrite(nm+'.jpg',cv2.imread(nm+'.img'),[1,95])
write(out,[('head',a['s']*P@a['R'].T+a['o'],N@a['R'].T,U,I,'hc.jpg','hn.jpg','hm.jpg')])

import json,struct,numpy as np
def read(f):
    raw=open(f,'rb').read();n=struct.unpack('<I',raw[12:16])[0];G=json.loads(raw[20:20+n]);B=raw[28+n:];T={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'};C={'SCALAR':1,'VEC2':2,'VEC3':3}
    def acc(i):
        a=G['accessors'][i];v=G['bufferViews'][a['bufferView']];t=np.dtype(T[a['componentType']]);c=C[a['type']];st=v.get('byteStride') or c*t.itemsize;o=v.get('byteOffset',0)+a.get('byteOffset',0)
        return np.ascontiguousarray(np.lib.stride_tricks.as_strided(np.frombuffer(B,np.uint8,offset=o),(a['count'],c*t.itemsize),(st,1))).view(t).reshape(a['count'],c)
    p=G['meshes'][0]['primitives'][0];return [acc(p['attributes'][k]).astype(float) for k in('POSITION','NORMAL','TEXCOORD_0')]+[acc(p['indices']).reshape(-1,3).astype(int)]

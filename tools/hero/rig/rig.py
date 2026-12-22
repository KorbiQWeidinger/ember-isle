import json,struct,numpy as np
def load(f):
    raw=open(f,'rb').read();n=struct.unpack('<I',raw[12:16])[0];G=json.loads(raw[20:20+n]);B=raw[28+n:];T={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'};C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
    def acc(i):
        a=G['accessors'][i];v=G['bufferViews'][a['bufferView']];t=np.dtype(T[a['componentType']]);c=C[a['type']];st=v.get('byteStride') or c*t.itemsize;o=v.get('byteOffset',0)+a.get('byteOffset',0)
        return np.ascontiguousarray(np.lib.stride_tricks.as_strided(np.frombuffer(B,np.uint8,offset=o),(a['count'],c*t.itemsize),(st,1))).view(t).reshape(a['count'],c)
    return G,acc

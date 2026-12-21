# Tiny GLB reader/writer for one skinned mesh: read arrays, replace indices.
import json, struct, numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class GLB:
    def __init__(s,path):
        d=open(path,'rb').read(); n=struct.unpack('<I',d[12:16])[0]
        s.g=json.loads(d[20:20+n]); o=20+n; bl=struct.unpack('<I',d[o:o+4])[0]
        s.bin=bytearray(d[o+8:o+8+bl])
    def acc(s,i):
        a=s.g['accessors'][i]; bv=s.g['bufferViews'][a['bufferView']]
        dt=np.dtype(CT[a['componentType']]); nc=NC[a['type']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',dt.itemsize*nc)
        raw=np.frombuffer(s.bin,np.uint8,count=st*(a['count']-1)+dt.itemsize*nc,offset=off)
        out=np.lib.stride_tricks.as_strided(raw,(a['count'],dt.itemsize*nc),(st,1)).copy().view(dt).reshape(a['count'],nc)
        if a.get('normalized'): out=out.astype(np.float32)/np.iinfo(dt).max
        return out
    def image(s,i):
        bv=s.g['bufferViews'][s.g['images'][i]['bufferView']]; o=bv.get('byteOffset',0)
        return bytes(s.bin[o:o+bv['byteLength']])
    def add_view(s,data,target=None):
        while len(s.bin)%4: s.bin.append(0)
        bv={'buffer':0,'byteOffset':len(s.bin),'byteLength':len(data)}
        if target: bv['target']=target
        s.bin+=data; s.g['bufferViews'].append(bv); return len(s.g['bufferViews'])-1
    def set_indices(s,prim,idx):
        idx=np.ascontiguousarray(idx.astype(np.uint32).ravel())
        bv=s.add_view(idx.tobytes(),34963)
        s.g['accessors'].append({'bufferView':bv,'componentType':5125,'count':int(idx.size),'type':'SCALAR'})
        prim['indices']=len(s.g['accessors'])-1
    def set_image(s,i,data,mime='image/jpeg'):
        s.g['images'][i]['bufferView']=s.add_view(data); s.g['images'][i]['mimeType']=mime
    def save(s,path):
        # Repack so unused buffer views do not bloat the file.
        used=set()
        for a in s.g['accessors']: used.add(a['bufferView'])
        for im in s.g['images']: used.add(im['bufferView'])
        for k in ('accessors',):
            pass
        nb=bytearray(); remap={}
        for i,bv in enumerate(s.g['bufferViews']):
            if i not in used: continue
            while len(nb)%4: nb.append(0)
            o=bv.get('byteOffset',0); chunk=s.bin[o:o+bv['byteLength']]
            nbv=dict(bv); nbv['byteOffset']=len(nb); nb+=chunk; remap[i]=nbv
        keys=sorted(remap); idx={k:j for j,k in enumerate(keys)}
        s.g['bufferViews']=[remap[k] for k in keys]
        for a in s.g['accessors']: a['bufferView']=idx[a['bufferView']]
        for im in s.g['images']: im['bufferView']=idx[im['bufferView']]
        while len(nb)%4: nb.append(0)
        s.g['buffers']=[{'byteLength':len(nb)}]
        j=json.dumps(s.g,separators=(',',':')).encode()
        while len(j)%4: j+=b' '
        out=struct.pack('<III',0x46546C67,2,12+8+len(j)+8+len(nb))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(nb),0x004E4942)+nb
        open(path,'wb').write(out)

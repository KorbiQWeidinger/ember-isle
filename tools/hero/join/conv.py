import zipfile,pickle,numpy as np,onnx,collections
from onnx import helper as h,numpy_helper as nh,TensorProto as T
z=zipfile.ZipFile('r.pth');root=z.namelist()[0].split('/')[0]
class FS:pass
class U(pickle.Unpickler):
    def persistent_load(s,p):return np.frombuffer(z.read(f'{root}/data/{p[2]}'),np.float32)
    def find_class(s,m,n):
        if n=='_rebuild_tensor_v2':return lambda st,off,size,stride,*a:np.lib.stride_tricks.as_strided(st[off:],size,[4*k for k in stride]).copy()
        if n=='OrderedDict':return collections.OrderedDict
        if m=='torch' :return FS
        raise Exception((m,n))
sd=U(z.open(f'{root}/data.pkl')).load();sd=sd.get('params_ema',sd)
N=[];I=[];c=0
def op(t,ins,**k):
    global c;c+=1;o=f't{c}';N.append(h.make_node(t,ins,[o],**k));return o
def conv(x,n):
    for s in('weight','bias'):I.append(nh.from_array(sd[f'{n}.{s}'],f'{n}.{s}'))
    return op('Conv',[x,n+'.weight',n+'.bias'],pads=[1]*4,kernel_shape=[3,3])
lr=lambda x:op('LeakyRelu',[x],alpha=.2)
I.append(nh.from_array(np.float32(.2),'k'));I.append(nh.from_array(np.float32([1,1,2,2]),'sc'))
f=conv('x','conv_first');b=f
for i in range(23):
    r0=b
    for j in(1,2,3):
        L=[b]
        for q in range(1,6):
            y=conv(L[0] if q==1 else op('Concat',L,axis=1),f'body.{i}.rdb{j}.conv{q}')
            if q<5:L.append(lr(y))
        b=op('Add',[op('Mul',[y,'k']),b])
    b=op('Add',[op('Mul',[b,'k']),r0])
f=op('Add',[f,conv(b,'conv_body')])
for u in('conv_up1','conv_up2'):f=lr(conv(op('Resize',[f,'','sc'],mode='nearest',coordinate_transformation_mode='asymmetric',nearest_mode='floor'),u))
f=conv(lr(conv(f,'conv_hr')),'conv_last');N[-1].output[0]='y'
g=h.make_graph(N,'g',[h.make_tensor_value_info('x',T.FLOAT,[1,3,None,None])],[h.make_tensor_value_info('y',T.FLOAT,[1,3,None,None])],I)
m=h.make_model(g,opset_imports=[h.make_opsetid('',13)]);m.ir_version=8;onnx.save(m,'r.onnx')

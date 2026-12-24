# frames.py out az/el,.. clip:part ...
from rend import *;from clips import *;import sys
out=sys.argv[1];V=[tuple(map(float,v.split('/'))) for v in sys.argv[2].split(',')];fr=sys.argv[3:]
import os,skirt;R=int(os.environ.get('RES',420));H=int(R*1.35);S=start((R,H));O=[];CACHE={};S.cycles.samples=6
hide=os.environ.get('BARE') is None
for n in(['body','band']+(['coat','trousers','bootL','bootR'] if hide else [])):
    z=np.load(n+('_w2' if n=='coat' else '_w')+'.npz');P,F,UV,W=z['P'],z['F'],z['UV'],z['W']
    if n=='body' and hide:
        c=P[F].mean(1);k=(c[:,1]>.975)|((np.abs(c[:,0])>.285)&(c[:,1]<.69));F,UV=F[k],UV[k]
    O.append((add(n,P,F,UV,n+'_color.png',n+'_normal.png'),P,W))
im=Image.new('RGB',(R*len(fr),H*len(V)))
for i,f in enumerate(fr):
    if f=='rest':M=None
    else:c,p=f.split(':');cl=[x for x in C.names if x.startswith(c)][0];M=skin(cl,float(p));ck=CACHE.setdefault(cl,skirt.openings(cl,41,'Jump' not in cl));M=skirt.matrices(M,ck[round(float(p)*40)])
    for o,P,W in O:
        q=P if M is None else bend(P,W,M[:W.shape[1]]);move(o,q)
        if o.name=='body':mid=[q[:,0].mean(),.69,q[:,2].mean()-.03]
    if M is not None and 'Jump' in f:mid[1]=.85
    for k,(a,e) in enumerate(V):cam(mid,a,e,float(os.environ.get('SC',1.62)));im.paste(shot(out+'.t.png'),(i*R,k*H))
os.remove(out+'.t.png');im.save(out)

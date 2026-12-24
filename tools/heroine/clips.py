"""the Ember man's moves on her joints: every part turns as his does, feet keep their (scaled) place"""
from skel import *
C=Clips(MAN);G=.673;unit=lambda v:v/np.linalg.norm(v)
def between(a,b):
    a,b=unit(a),unit(b);v,c=np.cross(a,b),a@b;k=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+k+k@k/(1+c)
inv=np.linalg.inv;LOC=[REST[i] if PAR[i]<0 else inv(REST[PAR[i]])@REST[i] for i in range(len(NAMES))]
DEPTH=lambda i:0 if PAR[i]<0 else 1+DEPTH(PAR[i])
ORDER=sorted(range(len(NAMES)),key=DEPTH)
HIPUP=J['Hips'][1]-J['LeftUpLeg'][1]-(MR[IDX['Hips']][1,3]-MR[IDX['LeftUpLeg']][1,3])*G
# her arms rest at another angle than his: turn that difference out, so that they hang as his do
FIX={}
for s in('Left','Right'):
    for a,b in(('Arm','ForeArm'),('ForeArm','Hand')):
        i,j=IDX[s+a],IDX[s+b];FIX[i]=between(REST[j][:3,3]-REST[i][:3,3],MR[j][:3,3]-MR[i][:3,3])
ARMS=float(__import__('os').environ.get('ARMS',.6))
def part(R_,f):
    from scipy.spatial.transform import Rotation as R;return R.from_rotvec(R.from_matrix(R_).as_rotvec()*f).as_matrix()
FIX={i:part(m,ARMS) for i,m in FIX.items()}
def moment(clip,p):
    mv=C.pose(clip,p,MB);W=np.zeros((len(NAMES),4,4))
    def place(i,turn=None):
        W[i]=LOC[i] if PAR[i]<0 else W[PAR[i]]@LOC[i]
        if turn is not None:W[i][:3,:3]=turn@REST[i][:3,:3]
    root=ORDER[0];rm=mv[root]@MR[root];d=(rm[:3,3]-MR[root][:3,3])*G
    for i in ORDER:
        t=mv[i][:3,:3]
        if i in FIX:t=t@FIX[i]
        place(i,t)
        if i==root:W[i][:3,3]=REST[root][:3,3]+d
    for s in('Left','Right'):
        hip,knee,ank,toe,end=(IDX[s+n] for n in('UpLeg','Leg','Foot','ToeBase','Toe_End'))
        goal=REST[ank][:3,3]+((mv[ank]@MR[ank])[:3,3]-MR[ank][:3,3])*G
        a,b=(np.linalg.norm(JP[q]-JP[p_]) for p_,q in((hip,knee),(knee,ank)));st=W[hip][:3,3];way=goal-st;far=np.clip(np.linalg.norm(way),abs(a-b)+1e-3,a+b-1e-4);way=unit(way)
        be=W[knee][:3,3]-st;be=unit(be-(be@way)*way);al=(a*a-b*b+far*far)/(2*far);bt=st+al*way+np.sqrt(max(a*a-al*al,0))*be
        W[hip][:3,:3]=between(W[knee][:3,3]-st,bt-st)@W[hip][:3,:3];sh=W[ank][:3,3]-W[knee][:3,3];W[knee][:3,:3]=between(sh,st+far*way-bt)@W[knee][:3,:3];W[knee][:3,3]=bt
        for i in(ank,toe,end):place(i,mv[i][:3,:3])
    return W
def skin(clip,p):return moment(clip,p)@inv(REST)
def length(clip):
    a=MAN.json['animations'][C.names.index(clip)];return max(MAN.json['accessors'][s['input']]['max'][0] for s in a['samplers'])

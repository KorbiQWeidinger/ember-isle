"""Her joints: names, order and directions of the Ember man's, at the places measured on her body."""
import numpy as np,os
from rig import Glb,Clips,bend,dense_weights
MAN=Glb(os.environ.get('MAN','ember-man.glb'));MB=MAN.skinned();NAMES=[n.replace('mixamorig:','') for n in MB['joints']];MR=np.linalg.inv(MB['inverse'])
nd=MAN.json['nodes'];_p={nd[c]['name'].replace('mixamorig:',''):n['name'].replace('mixamorig:','') for n in nd for c in n.get('children',[])}
PAR=[NAMES.index(_p[n]) if _p.get(n) in NAMES else -1 for n in NAMES]
J=dict(Hips=(0,.63,.095),Spine=(0,.69,.105),Spine1=(0,.765,.108),Spine2=(0,.845,.1),Neck=(0,.945,.088),Head=(0,1.01,.088),HeadTop_End=(0,1.3,.07),headfront=(0,1.01,.21))
L=dict(Shoulder=(.04,.905,.085),Arm=(.122,.868,.068),ForeArm=(.205,.765,.043),Hand=(.290,.668,.066),
 HandIndex1=(.340,.602,.102),HandIndex2=(.349,.574,.103),HandIndex3=(.349,.552,.103),HandMiddle1=(.343,.602,.083),HandMiddle2=(.353,.570,.082),HandMiddle3=(.353,.546,.082),
 HandRing1=(.342,.602,.065),HandRing2=(.352,.573,.064),HandRing3=(.352,.550,.063),HandPinky1=(.338,.602,.050),HandPinky2=(.346,.580,.048),HandPinky3=(.347,.562,.048),
 HandThumb1=(.297,.637,.088),HandThumb2=(.303,.603,.104),HandThumb3=(.309,.580,.110),
 UpLeg=(.074,.60,.088),Leg=(.103,.34,.05),Foot=(.139,.075,.012),ToeBase=(.172,.014,.09),Toe_End=(.195,.012,.165))
for k,v in L.items(): J['Left'+k]=v;J['Right'+k]=(-v[0],v[1],v[2])
JP=np.array([J[n] for n in NAMES]);REST=MR.copy();REST[:,:3,3]=JP
IDX={n:i for i,n in enumerate(NAMES)}

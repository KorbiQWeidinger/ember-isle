"""python build.py OUT_DIR : geometry + textures, saved for rig.py"""
import os
import pickle
import sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake
import body
import geo
import hair
import headbuild
import head
import raster

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
body.build()
head.build()
hair.build()
print(len(geo.PARTS), 'parts', sum(len(raster.tris(p.F)) for p in geo.PARTS), 'triangles')
tex = bake.bake(geo.PARTS)
for k, v in tex.items():
    Image.fromarray(v).save(f'{out}/{k}.png')
headbuild.game(out)   # head and hair come from the fine sculpt; the ones baked above only fill the atlas
OLD = ('face', 'lash', 'ear', 'hair')
keep = lambda p: bake.cls_of(p) not in OLD and not p.name.startswith(('neck', 'hairtie', 'bead'))
pickle.dump([dict(name=p.name, V=p.V, F=p.F, uv=p.uv / bake.T, bone=p.kw.get('bone'), cls=bake.cls_of(p), kind=p.kw.get('kind'),
                  tint=getattr(p, 'tint', None), k=getattr(p, 'k', None), N=getattr(p, 'N', None)) for p in geo.PARTS if keep(p)], open(f'{out}/parts.pkl', 'wb'))
if '-v' in sys.argv:
    from collections import Counter
    c = Counter()
    for p in geo.PARTS:
        c[p.name.split('.')[0]] += len(raster.tris(p.F))
    print(c.most_common(16))

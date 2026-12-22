import sys,numpy as np
from glbout import write
c=np.load('cut.npz');s=lambda k:[c[k+x] for x in'PNUI']
write(sys.argv[1],[('head',*s('h'),sys.argv[2],sys.argv[3],'hm.jpg'),('body',*s('b'),sys.argv[4],sys.argv[5],'bm.jpg')])

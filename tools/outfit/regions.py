from fitlib import *
import zlib
r=json.load(open(REPO+'/public/wardrobe/ember-man-regions.json'));m=len(BT)
low=np.zeros(m,bool)
for a,c in zip(r['regions']['lower-body'][::2],r['regions']['lower-body'][1::2]): low[a:a+c]=True
c,k=np.load('hide_coat.npy'),np.load('hide_kc.npy')
lw=BW[:,[i for i,b in enumerate(J) if 'Leg' in b or 'Foot' in b or 'Toe' in b]].sum(1)
feet=((B[:,1]<.32)&(lw>.5))[BT].all(1)&~low
up=c&k&~low;wr=k&~c&~low
def runs(h):
    v=np.flatnonzero(h);s=v[np.r_[True,np.diff(v)>1]];e=v[np.r_[np.diff(v)>1,True]]+1;return [int(x) for p in zip(s,e-s) for x in p]
r['regions'].update({'upper-body':runs(up),'wrists':runs(wr),'feet':runs(feet)})
print(low.sum(),up.sum(),wr.sum(),feet.sum(),'coat only',(c&~k&~low).sum());assert zlib.crc32(BT.astype('<u4').tobytes())==r['indexCrc32']
json.dump(r,open('regions.json','w'),separators=(',',':'))

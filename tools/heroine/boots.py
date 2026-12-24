# both boots in one picture side by side: a garment is one mesh
import numpy as np;from PIL import Image
a=[np.load(n+'_w.npz') for n in('bootL','bootR')];UV=[z['UV']*[.5,.5]+[.5*i,.5] for i,z in enumerate(a)]
np.savez('boots_w.npz',P=np.r_[a[0]['P'],a[1]['P']],F=np.r_[a[0]['F'],a[1]['F']+len(a[0]['P'])],UV=np.concatenate(UV),W=np.r_[a[0]['W'],a[1]['W']])
for k in('color','orm','normal','ao'):
    i=[Image.open(f'{n}_{k}.png').convert('RGB') for n in('bootL','bootR')];s=i[0].size[0];o=Image.new('RGB',(2*s,s if k=='x' else 2*s),(128,128,255) if k=='normal' else(90,60,45));o.paste(i[0],(0,0));o.paste(i[1],(s,0));o.save(f'boots_{k}.png')

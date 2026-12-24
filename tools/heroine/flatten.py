import numpy as np;from PIL import Image;from scipy import ndimage as nd
for n in('body','coat','trousers','bootR','bootL','band'):
    a=np.asarray(Image.open(n+'_normal.png').convert('RGB')).copy();b=nd.binary_dilation(a[...,2]<165,iterations=2);print(n,b.mean());a[b]=(128,128,255);Image.fromarray(a).save(n+'_normal.png',compress_level=1)

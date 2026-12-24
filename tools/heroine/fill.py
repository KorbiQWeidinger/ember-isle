import sys,numpy as np;from PIL import Image;from scipy import ndimage as nd
for n in sys.argv[1:]:
    I={k:np.asarray(Image.open(f'{n}_{k}.png').convert('RGB')).copy() for k in('color','orm','normal')}
    miss=(I['orm'].max(-1)==0)
    ix=nd.distance_transform_edt(miss,return_distances=False,return_indices=True)
    for k in('color','orm'): I[k]=I[k][ix[0],ix[1]]
    I['normal'][miss]=(128,128,255)
    print(n,miss.mean())
    for k in I: Image.fromarray(I[k]).save(f'{n}_{k}.png',compress_level=1)

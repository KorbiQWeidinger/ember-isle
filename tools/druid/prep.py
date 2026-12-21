# Read the decimated druid (c.glb) into arrays the step scripts use.
import os, sys, io; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import GLB
import numpy as np
from PIL import Image
G=GLB('c.glb'); p=G.g['meshes'][0]['primitives'][0]
v=G.acc(p['attributes']['POSITION']); uv=G.acc(p['attributes']['TEXCOORD_0']); F=G.acc(p['indices']).reshape(-1,3)
bi=G.g['textures'][G.g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
tex=np.asarray(Image.open(io.BytesIO(G.image(bi))).convert('RGB')).astype(float)/255
H,W,_=tex.shape; c=tex[((uv[:,1]%1)*(H-1)).astype(int),((uv[:,0]%1)*(W-1)).astype(int)]
np.save('cv.npy',v); np.save('cc.npy',c); np.save('cF.npy',F); np.save('cuv.npy',uv)

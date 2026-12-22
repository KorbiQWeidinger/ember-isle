import onnxruntime as ort,numpy as np,time
from PIL import Image
S=ort.InferenceSession('r.onnx');W='/mnt/project-files/hero-new/work/'
def go(im,n):
    t=time.time();x=np.asarray(im,np.float32).transpose(2,0,1)[None]/255
    y=S.run(None,{'x':x})[0][0].transpose(1,2,0);Image.fromarray((y.clip(0,1)*255).round().astype(np.uint8)).resize((1600,1600),3).save(n);print(n,time.time()-t,flush=True)
f=Image.open(W+'clean-front.png').convert('RGB');f=f.resize((f.width//2,f.height//2),4)
go(f.crop((170,0,556,386)),'head-front.png')
for k in('side','back'):
    f=Image.open(W+f'clean-{k}.png').convert('RGB');f=f.resize((f.width//2,f.height//2),4);go(f.crop((200,0,664,464)),f'head-{k}.png')

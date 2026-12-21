import sys, time, numpy as np, torch, rembg
from PIL import Image
sys.path.insert(0, "/home/user/work/TripoSR")
from tsr.system import TSR
from tsr.utils import remove_background, resize_foreground

torch.set_num_threads(4)
src = "/home/user/ember-isle/tools/reference/scout-front.png"
sess = rembg.new_session()
img = remove_background(Image.open(src).convert("RGB"), sess)
img.save("/home/user/work/out/front-cut.png")
img = resize_foreground(img, 0.7)
a = np.array(img).astype(np.float32) / 255.0
a = a[:, :, :3] * a[:, :, 3:4] + (1 - a[:, :, 3:4]) * 0.5
Image.fromarray((a * 255).astype(np.uint8)).save("/home/user/work/out/front-input.png")

t = time.time()
model = TSR.from_pretrained("/home/user/work/triposr-weights", config_name="config.yaml", weight_name="model.ckpt")
model.renderer.set_chunk_size(8192)
with torch.no_grad():
    codes = model([Image.fromarray((a * 255).astype(np.uint8))], device="cpu")
    print("encoded", time.time() - t)
    mesh = model.extract_mesh(codes, True, resolution=int(sys.argv[1]) if len(sys.argv) > 1 else 256)[0]
print("mesh", mesh.vertices.shape, mesh.faces.shape, time.time() - t)
mesh.export("/home/user/work/out/scout-raw.glb")
torch.save(codes, "/home/user/work/out/codes.pt")

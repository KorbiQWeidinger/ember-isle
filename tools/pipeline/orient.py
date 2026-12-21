import trimesh, numpy as np, sys
m = trimesh.load(sys.argv[1], force="mesh")
v = m.vertices.copy()
print("extent", v.min(0), v.max(0))
# TripoSR: z up, viewer along +x. Convert to y up, facing +z.
v = np.stack([-v[:, 1], v[:, 2], v[:, 0]], 1) if False else np.stack([v[:, 1], v[:, 2], v[:, 0]], 1)
v -= [ (v[:,0].min()+v[:,0].max())/2, v[:,1].min(), (v[:,2].min()+v[:,2].max())/2 ]
v *= 1.45 / v[:, 1].max()
m.vertices = v
m.export(sys.argv[2]); print("height", v[:,1].max(), "width", np.ptp(v[:,0]), "depth", np.ptp(v[:,2]))

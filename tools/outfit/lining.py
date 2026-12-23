"""Takes out the coat's lining above the hips after fit.py: nobody sees it there, and it came through the back."""
import numpy as np
z = dict(np.load("coat_w2.npz"))
w1 = np.load("coat_w1.npz")
P, F = w1["P"], w1["F"]
c = P[F].mean(1)
f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
f /= np.linalg.norm(f, axis=1, keepdims=True) + 1e-12
r = (c - [0, 0, -0.02]) * [1, 0, 1]
r /= np.linalg.norm(r, axis=1, keepdims=True)
lining = ((f * r).sum(1) < -0.2) & (c[:, 1] > 0.8) & (c[:, 1] < 1.1) & (c[:, 2] < 0.07) & ~z["sleeve"][F].any(1)
z["F"], z["UV"] = F[~lining], w1["UV"][~lining]
np.savez("coat_w2.npz", **z)
print(lining.sum(), "triangles of the lining removed")

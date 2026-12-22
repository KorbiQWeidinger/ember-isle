"""Stands Meshy's elder on the ground, turns his head to the front and greys his brows.
python head.py meshy.glb fixed.glb base.png   (base.png: his colours, for tunic.py)   needs numpy, opencv"""
import sys

import cv2
import numpy as np

from glbio import GLB

source, target, colours = sys.argv[1:]
TURN = 28  # degrees Meshy had turned his head to his left
AXIS = (0.005, 0.01)  # x, z of his neck


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


glb = GLB(source)
P, N, UV = glb.attribute("POSITION"), glb.attribute("NORMAL"), glb.attribute("TEXCOORD_0")
P[:, 1] -= P[:, 1].min()

# Beard and braids follow the head and fade out down his chest; the fur on his shoulders stays.
y = P[:, 1]
x, z = P[:, 0] - AXIS[0], P[:, 2] - AXIS[1]
r = np.hypot(x, z)
w = ramp(1.47, 1.66, y) * (1 - ramp(0.165, 0.235, r) * (1 - ramp(1.62, 1.70, y)))
c, s = np.cos(-np.radians(TURN) * w), np.sin(-np.radians(TURN) * w)
P[:, 0], P[:, 2] = c * x + s * z + AXIS[0], -s * x + c * z + AXIS[1]
nx, nz = N[:, 0].copy(), N[:, 2].copy()
N[:, 0], N[:, 2] = c * nx + s * nz, -s * nx + c * nz

image = cv2.imdecode(np.frombuffer(glb.image(0), np.uint8), 1)
H, W = image.shape[:2]
brows = (abs(P[:, 0] - AXIS[0]) < 0.066) & (P[:, 1] > 1.755) & (P[:, 1] < 1.805) & (P[:, 2] > 0.05)
where = np.zeros((H, W), np.uint8)
where[np.clip((UV[brows, 1] * H).astype(int), 0, H - 1), np.clip((UV[brows, 0] * W).astype(int), 0, W - 1)] = 255
where = cv2.erode(cv2.dilate(where, np.ones((9, 9))), np.ones((5, 5)))
hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
hair = ((hsv[..., 1] < 95) & (hsv[..., 2] < 175)).astype(np.float32)
a = cv2.GaussianBlur(hair, (0, 0), 1.6) * cv2.GaussianBlur(where.astype(np.float32) / 255, (0, 0), 4)
a = np.clip(a * 1.3, 0, 1)[..., None]
grey = np.clip(image.mean(2, keepdims=True) * np.array([0.96, 1, 1.02]) * 1.12 + 30, 0, 190)
image = (image * (1 - a) + grey * a).astype(np.uint8)
cv2.imwrite(colours, image)
del P, N, UV, y  # the file cannot grow while they look into it
glb.set_image(0, cv2.imencode(".jpg", image, [1, 95])[1].tobytes())
glb.save(target)

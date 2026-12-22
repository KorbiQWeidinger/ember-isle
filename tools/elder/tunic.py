"""Lightens his blue tunic, which Meshy made darker than in the picture.  python tunic.py base.png base.jpg   needs numpy, opencv"""
import sys

import cv2
import numpy as np

source, target = sys.argv[1:]


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


lab = cv2.cvtColor((cv2.imread(source) / 255.0).astype(np.float32), cv2.COLOR_BGR2LAB)
blue = ramp(1.5, -9, cv2.GaussianBlur(lab[..., 2], (0, 0), 5))[..., None]  # how blue the cloth is around here
light = lab * np.array([1.40, 0.95, 0.95], np.float32) + np.array([3, 0, 0], np.float32)
out = cv2.cvtColor((lab * (1 - blue) + light * blue).astype(np.float32), cv2.COLOR_LAB2BGR)
cv2.imwrite(target, np.clip(out * 255, 0, 255).astype(np.uint8), [1, 95])

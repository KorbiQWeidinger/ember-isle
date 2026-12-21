"""Where everything sits, read from the concept picture (1182x665 px).
Frame: metres, x right, y away from the picture's camera, z up, origin = centre of the ring on the ground.
Scale and focal length are the lantern's (../lantern/fit.py: 1801 px, 8.35 m to the campfire). Seen through that
camera's 11.5 degree view the ring would be an ellipse 1.5 times deeper than wide, so the view angle is
the one that makes the ring round: 16 degrees."""
import numpy as np
F, DIST, EL = 1801.0, 8.35, np.radians(16.0)
CENTRE = np.array([814.0, 527.0])                  # picture position of the ring centre on the ground
CAM = np.array([0, -DIST * np.cos(EL), DIST * np.sin(EL)])


def _ray(px, py):
    a, b = (px - CENTRE[0]) / F, -(py - CENTRE[1]) / F
    return np.array([a, np.cos(EL) + b * np.sin(EL), -np.sin(EL) + b * np.cos(EL)])


def ground(px, py, z=0.0):
    d = _ray(px, py); return CAM + d * (z - CAM[2]) / d[2]


def at(px, py, y):
    """The point seen at this pixel, `y` metres behind the ring centre."""
    d = _ray(px, py); return CAM + d * (y - CAM[1]) / d[1]


def project(P):
    d = np.asarray(P) - CAM; x, y, z = d[..., 0], d[..., 1], d[..., 2]
    dep = y * np.cos(EL) - z * np.sin(EL); up = y * np.sin(EL) + z * np.cos(EL)
    return np.stack([CENTRE[0] + F * x / dep, CENTRE[1] - F * up / dep], -1)

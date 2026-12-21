"""Measure the pedestal in the concept image. The camera (lens, tilt, height) is the one
recovered for the lantern, which stands in the same picture (tools/lantern/fit.py).
usage: fit.py  -> prints the sizes, writes cam.npy"""
import os
import numpy as np
from scipy.optimize import least_squares

HERE = os.path.dirname(os.path.abspath(__file__))
_, H0, _, F0, PIT0, _ = np.load(os.path.join(HERE, "../lantern/cam.npy"))
P = lambda x, y: (60 + x / 8, 380 + y / 8)   # picks were made on an 8x crop
# left, near and right corner of each edge
T = {
    "base_bot": [(90, 1240), (450, 1425), (1240, 1290)],
    "base_top": [(95, 1150), (470, 1300), (1235, 1180)],
    "step_bot": [(170, 1130), (495, 1275), (1155, 1155)],
    "step_top": [(175, 1080), (500, 1215), (1145, 1110)],
    "body_bot": [(225, 1095), (500, 1190), (1100, 1100)],
    "body_mid": [(275, 900), (512, 980), (1035, 920)],
    "body_top": [(285, 745), (515, 820), (1015, 765)],
    "neck_bot": [(250, 725), (510, 815), (1055, 745)],
    "neck_top": [(245, 685), (510, 760), (1065, 700)],
    "cap_bot": [(185, 650), (512, 755), (1120, 680)],
    "cap_top": [(185, 560), (510, 665), (1125, 575)],
}
K = list(T)


def cam(p):
    az, H, D, X, f, pit = p
    h = np.array([np.sin(az), np.cos(az), 0]); r = np.array([np.cos(az), -np.sin(az), 0])
    c = -h * D - r * X + [0, 0, H]
    fw = h * np.cos(pit) - np.array([0, 0, np.sin(pit)])
    return c, fw, r, np.cross(r, fw), f


def project(C, X):
    c, fw, r, u, f = C
    d = np.asarray(X, float) - c; z = d @ fw
    return np.stack([591 + f * (d @ r) / z, 332.5 - f * (d @ u) / z], -1)


def res(q):
    C = cam(q[:6]); o = []
    for i, k in enumerate(K):
        w, z = q[6 + 2 * i:8 + 2 * i]
        o += list((project(C, [(-w, w, z), (-w, -w, z), (w, -w, z)]) - [P(*t) for t in T[k]]).ravel())
    return np.array(o + [q[7] * 1e4, (q[1] - H0) * 60, (q[4] / F0 - 1) * 100, (q[5] - PIT0) * 600])


if __name__ == "__main__":
    q = [.5, H0, 5, -1.8, F0, PIT0]
    for z in np.linspace(0, .5, len(K)): q += [.3, z]
    s = least_squares(res, q, loss="soft_l1", x_scale=np.abs(q) + .1, max_nfev=2000)
    print("az %.1f H %.2f D %.2f X %.2f f %.0f pitch %.1f" % (np.degrees(s.x[0]), *s.x[1:5], np.degrees(s.x[5])))
    r = res(s.x)
    for i, k in enumerate(K): print(k, "half %.3f z %.3f" % tuple(s.x[6 + 2 * i:8 + 2 * i]), r[6 * i:6 * i + 6].round(1))
    np.save(os.path.join(HERE, "cam.npy"), s.x[:6])
    # vertical scale above the pedestal centre, for the crystal and the rings
    C = cam(s.x[:6])
    zs = np.linspace(.4, 1.6, 200); y = project(C, np.c_[zs * 0, zs * 0, zs])
    top = lambda py: np.interp(-(215 + py / 8), -y[:, 1], zs)
    for n, v in dict(tip=135, shoulder=540, widest=1165, low=1440, bottom=1720, ringmid=990).items(): print(n, "z %.3f" % top(v))
    m = project(C, [(0, 0, .9)])[0]; m2 = project(C, [C[2] * 1. + (0, 0, .9)])[0]
    print("centre px in crop", (m[0] - 60) * 8, "px per metre", m2[0] - m[0])

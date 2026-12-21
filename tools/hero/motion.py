"""Clips written as code. fn(u) returns turns {bone: [(axis, radians)]} and the hips offset (x, forward, z).

Axes: x = her left, y = backward, z = up. A negative x turn swings a hanging limb forward.
Feet follow planned ground paths through two bone IK, so a planted foot travels at exactly the
speed the clip is made for (walk 1.5 m/s, run 3.4 m/s).
"""
import numpy as np

pi, tau = np.pi, 2 * np.pi
sin, cos = np.sin, np.cos


def clips(H, Tl):
    sag = lambda v: np.arctan2(v[1], -v[2])  # forward angle of a hanging bone
    hip0, knee0, ank0 = H['thigh.L'], H['shin.L'], H['foot.L']
    L1, L2 = np.hypot(*(knee0 - hip0)[1:]), np.hypot(*(ank0 - knee0)[1:])
    r1, r2 = sag(knee0 - hip0), sag(ank0 - knee0)

    def leg(s, f, z, pitch, hip, turn=0., spread=0.):
        """Ankle at forward f and height z (world), foot pitched toes-down by pitch."""
        d = np.array([f - (hip0[1] + hip[1]), z - (hip0[2] + hip[2])])
        D = min(np.hypot(*d), (L1 + L2) * .999)
        a = np.arctan2(d[0], -d[1])
        k1 = np.arccos(np.clip((L1 ** 2 + D ** 2 - L2 ** 2) / (2 * L1 * D), -1, 1))
        k2 = np.arccos(np.clip((L2 ** 2 + D ** 2 - L1 ** 2) / (2 * L2 * D), -1, 1))
        th, sh = a + k1, a - k2
        t1 = -(th - r1)
        t2 = -(sh - r2)
        m = 1 if s == 'L' else -1
        return {'thigh.' + s: [('x', t1), ('y', m * spread), ('z', m * turn)], 'shin.' + s: [('x', t2 - t1)], 'foot.' + s: [('x', pitch - t2)]}

    def arms(o, s, down, swing, elbow, inward=0., wrist=0., curl=.15):
        m = 1 if s == 'L' else -1
        o['upperarm.' + s] = [('y', m * down), ('x', -swing), ('z', -m * inward)]
        o['forearm.' + s] = [('x', -elbow), ('z', -m * inward * .5)]
        o['hand.' + s] = [('x', wrist)]
        o['fingers.' + s] = [('y', m * curl)]
        o['shoulder.' + s] = [('z', m * swing * -.12)]

    def skirt(o, hipx=0.):
        """Panels are pushed by the thighs."""
        for s in 'LR':
            t = o['thigh.' + s][0][1]
            fwd, back = max(0, -t), max(0, t)
            o['skirtF.' + s] = [('x', -fwd * .72 + back * .10)]
            o['skirtB.' + s] = [('x', back * .70 - fwd * .12)]
            m = 1 if s == 'L' else -1
            o['skirtS.' + s] = [('x', t * .38), ('y', -m * (.04 + .10 * abs(t)))]

    az = ank0[2]
    lerp = lambda a, b, k: a + (b - a) * k
    sm = lambda k: k * k * (3 - 2 * k)

    def gait(u, stance, front, back, lift, heel, push, bend):
        """Ankle path for one foot over the cycle: planted from front to back, then swung through."""
        if u < stance:
            k = u / stance
            f = lerp(front, back, k)
            p = lerp(-heel, 0, min(1, k / .18)) if k < .18 else push * sm(max(0, (k - .58) / .42))
            z = az + max(0, p) * .115 + max(0, -p) * .045
            return f, z, p
        k = (u - stance) / (1 - stance)
        e = sm(k)
        # leaves and lands at ground speed so the path has no kink
        v = (front - back) / stance * (1 - stance)
        f = lerp(back, front, e) - v * (k * (1 - k) ** 2 - k * k * (1 - k)) * .8
        p = lerp(push, -heel, sm(min(1, k * 1.15)))
        z0, z1 = az + push * .115, az + heel * .045
        z = lerp(z0, z1, e) + lift * sin(pi * k ** bend)
        return f, z, p

    def walk(u):
        o = {}
        bob = -.022 + .013 * cos(2 * tau * (u - .30))
        hip = np.array([.014 * sin(tau * (u + .02)), .0, bob])
        c = -.030
        for s, ph in (('L', 0), ('R', .5)):
            f, z, p = gait((u + ph) % 1, .60, c + .33, c - .39, .055, .30, .75, .75)
            o.update(leg(s, f, z, p, hip, turn=.02, spread=.045))
            o['toe.' + s] = [('x', -max(0, p) * .55 if (u + ph) % 1 < .62 else 0)]
        w = cos(tau * u)  # +1 when the left foot lands in front
        o['hips'] = [('z', -.10 * w), ('y', .030 * sin(tau * u))]
        o['spine'] = [('z', .10 * w), ('x', .03), ('y', -.03 * sin(tau * u))]
        o['chest'] = [('z', .09 * w), ('x', .02)]
        o['neck'] = [('z', -.05 * w), ('x', -.01)]
        o['head'] = [('z', -.04 * w), ('x', -.01 + .012 * cos(2 * tau * u))]
        for s, m in (('L', -1), ('R', 1)):
            a = m * cos(tau * (u - .04))
            arms(o, s, .23, .06 + .40 * a, .30 + .20 * max(0, a) + .05 * a, inward=.10, curl=.25)
        skirt(o)
        return o, hip

    def run(u):
        o = {}
        hip = np.array([.008 * sin(tau * u), .02, -.050 + .030 * cos(2 * tau * (u - .42))])
        c = .005
        for s, ph in (('L', 0), ('R', .5)):
            k = (u + ph) % 1
            f, z, p = gait(k, .36, c + .24, c - .494, .30, .06, 1.15, .72)
            o.update(leg(s, f, z, p, hip, turn=.02, spread=.075))
            o['toe.' + s] = [('x', -max(0, p) * .5 if k < .38 else 0)]
        w = cos(tau * (u - .04))
        o['hips'] = [('x', .10), ('z', -.16 * w), ('y', .03 * sin(tau * u))]
        o['spine'] = [('x', .10), ('z', .15 * w)]
        o['chest'] = [('x', .08), ('z', .15 * w)]
        o['neck'] = [('x', -.10), ('z', -.08 * w)]
        o['head'] = [('x', -.12 + .02 * cos(2 * tau * u)), ('z', -.06 * w)]
        for s, m in (('L', -1), ('R', 1)):
            a = m * cos(tau * (u - .05))
            arms(o, s, .20, -.05 + .80 * a, 1.35 + .30 * a, inward=.28, wrist=-.05, curl=1.0)
        # leaning from the hips tips the legs too: undo it there
        for s in 'LR':
            o['thigh.' + s].insert(1, ('x', -.10))
        skirt(o)
        return o, hip

    def idle(u):
        o = {}
        b, sway = sin(tau * 2 * u), sin(tau * u)
        hip = np.array([.012 * sway, 0, -.008 + .0025 * b])
        for s, f in (('L', .015), ('R', -.03)):
            o.update(leg(s, ank0[1] + f, az, 0, hip, turn=.10, spread=.055 + (.012 * sway if s == 'L' else -.012 * sway)))
            o['toe.' + s] = [('x', 0)]
        o['hips'] = [('y', .012 * sway)]
        o['spine'] = [('x', -.012 * b), ('y', -.018 * sway)]
        o['chest'] = [('x', -.022 * b), ('z', .03 * sway)]
        look = .22 * sin(tau * u) ** 3
        o['neck'] = [('z', look * .4), ('x', .01 * b)]
        o['head'] = [('z', look * .6), ('x', .02 * sin(tau * u + 1)), ('y', .02 * sway)]
        for s in 'LR':
            arms(o, s, .27 + .012 * b, .02, .20 + .02 * b, inward=.12, curl=.22)
        skirt(o)
        return o, hip

    KEYS = {  # leap: crouch, push off, stretched flight, landing  (time -> values)
        't': [0, .18, .36, .55, .78, .90, 1], 'z': [0, -.17, .12, .42, .10, -.14, 0], 'pitch': [0, .55, .50, 1.05, .40, .45, 0],
        'fL': [0, .02, -.34, -.50, .10, .05, 0], 'zL': [0, .012, .12, .42, .16, 0, 0], 'pL': [0, 0, .9, 1.2, .1, 0, 0],
        'fR': [0, -.04, .16, -.36, .24, .08, 0], 'zR': [0, .008, .28, .34, .10, 0, 0], 'pR': [0, 0, .3, 1.1, -.1, 0, 0],
        'arm': [.02, -.75, 1.0, 2.1, 1.0, .1, .02], 'el': [.2, .5, .5, .25, .6, .5, .2]}

    def leap(u):
        from scipy.interpolate import PchipInterpolator
        g = {k: float(PchipInterpolator(KEYS['t'], v)(u)) for k, v in KEYS.items() if k != 't'}
        o, hip = {}, np.array([0, 0, g['z']])
        for s in 'LR':
            o.update(leg(s, ank0[1] + g['f' + s], az + g['z' + s], g['p' + s], hip, turn=.05, spread=.05))
            o['toe.' + s] = [('x', 0)]
        p = g['pitch']
        o['hips'] = [('x', p * .5)]
        for s in 'LR':
            o['thigh.' + s].insert(1, ('x', -p * .3))
        o['spine'] = [('x', p * .28)]
        o['chest'] = [('x', p * .22)]
        o['neck'] = [('x', -p * .30)]
        o['head'] = [('x', -p * .35)]
        for s in 'LR':
            arms(o, s, .22, g['arm'], g['el'], inward=.15, curl=.3)
        skirt(o)
        return o, hip

    return {'idle': (6.0, True, idle), 'walk': (.80, True, walk), 'run': (.60, True, run), 'leap': (.95, False, leap)}

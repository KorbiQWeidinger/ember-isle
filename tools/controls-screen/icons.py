"""Draw the carved symbols as black and white masks (-110..110 units, 1024 px)."""
import math
from PIL import Image, ImageDraw
import numpy as np
from paths import OUT
S, SS = 1024, 2
def bez(cmds):
    """cmds: ('M',x,y) ('L',x,y) ('C',x1,y1,x2,y2,x,y) -> points"""
    p = []
    for c in cmds:
        if c[0] in 'ML': p.append(c[1:])
        else:
            a = p[-1]; b, d, e = c[1:3], c[3:5], c[5:7]
            for i in range(1, 33):
                t = i / 32; u = 1 - t
                p.append(tuple(u**3*a[k]+3*u*u*t*b[k]+3*u*t*t*d[k]+t**3*e[k] for k in (0, 1)))
    return p
def draw(name, add, cut=(), more=()):  # add, then cut away, then add again
    n = S * SS; k = n / 220
    im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for shapes, v in ((add, 255), (cut, 0), (more, 255)):
        for s in shapes: d.polygon([((x+110)*k, (y+110)*k) for x, y in s], fill=v)
    im.resize((S, S), Image.LANCZOS).save(OUT/f'mask-{name}.png')
def spiral(cx, cy, r0, r1, a0, a1, w0, w1, n=140):
    o, i = [], []
    for q in range(n+1):
        t = q/n; a = a0+(a1-a0)*t; r = r0+(r1-r0)*t; w = (w0+(w1-w0)*t)/2
        o.append((cx+(r+w)*math.cos(a), cy+(r+w)*math.sin(a))); i.append((cx+(r-w)*math.cos(a), cy+(r-w)*math.sin(a)))
    return o+i[::-1]

def main():
    # Flame with a swirl at its heart: the crest on the lodge gable.
    left = bez([('M',4,96),('C',-52,96,-90,58,-84,6),('C',-80,20,-74,28,-64,32),('C',-78,-8,-70,-48,-46,-74),
      ('C',-48,-52,-42,-38,-32,-28),('C',-36,-64,-20,-92,6,-106),('C',-4,-76,16,-60,14,-32),('C',12,-10,-12,-4,-26,14),
      ('C',-44,40,-30,72,4,96)])
    right = bez([('M',16,97),('C',60,92,90,62,88,22),('C',84,32,78,36,72,36),('C',86,0,74,-40,48,-66),('C',52,-40,42,-28,34,-16),
      ('C',56,0,64,30,48,52),('C',38,66,24,72,8,70),('C',2,82,8,92,16,97)])
    drop = bez([('M',30,-70),('C',44,-50,42,-36,28,-20),('C',20,-34,22,-54,30,-70)])
    draw('flame', [left, right, drop, spiral(14,28,4,31,math.radians(-30),math.radians(-30+500),10,15)])

    # Jump: an arrowhead leaping off the ground.
    draw('jump', [[(0,-92),(70,-8),(76,28),(30,-16),(22,34),(0,14),(-22,34),(-30,-16),(-76,28),(-70,-8)],
      [(0,36),(56,82),(40,90),(0,60),(-40,90),(-56,82)]], [[(0,-52),(12,-34),(0,-14),(-12,-34)]])
    draw('rune',[[(0,-60),(44,0),(0,60),(-44,0)]],[[(0,-36),(26,0),(0,36),(-26,0)]],[[(0,-15),(11,0),(0,15),(-11,0)]])

    # Touch gestures: drag in any direction, drag sideways, hold still, three fingers
    disc = lambda x, y, r: [(x+r*math.cos(t*math.pi/40), y+r*math.sin(t*math.pi/40)) for t in range(80)]
    turned = lambda s, k: [[(x, y), (-y, x), (-x, -y), (y, -x)][k] for x, y in s]
    head = [(0, -96), (34, -56), (0, -68), (-34, -56)]
    gem = [(0, -26), (20, 0), (0, 26), (-20, 0)]
    draw('move', [gem]+[turned(head, k) for k in range(4)])
    wide = [(0, -98), (46, -40), (0, -60), (-46, -40)]
    draw('look', [gem, turned(wide, 1), turned(wide, 3)])
    ring = lambda r, w: spiral(0, 0, r, r, 0, 2*math.pi, w, w)
    draw('hold', [disc(0, 0, 24), ring(52, 12), ring(86, 8)])
    # Strike: a blade cutting across, and the arc it leaves
    turn = lambda s, a: [(x*math.cos(a)-y*math.sin(a), x*math.sin(a)+y*math.cos(a)) for x, y in s]
    blade = [(0, -104), (13, -80), (13, 34), (-13, 34), (-13, -80)]
    guard = [(-36, 40), (36, 40), (30, 54), (-30, 54)]
    grip = [(-8, 60), (8, 60), (8, 92), (0, 102), (-8, 92)]
    arc = bez([('M', -92, -34), ('C', -62, -84, -22, -98, 8, -96), ('C', -24, -78, -52, -56, -70, -14)])
    arc2 = [(-x, -y) for x, y in arc]
    draw('strike', [turn(q, math.radians(45)) for q in (blade, guard, grip)]+[arc, arc2])
    draw('three', [disc(-58, 22, 24), disc(0, -26, 24), disc(58, 22, 24)])


if __name__ == '__main__': main()
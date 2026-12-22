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
def draw(name, add, cut=(), more=()):
    n = S * SS; k = n / 220
    im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for shapes, v in ((add, 255), (cut, 0), (more, 255)):
        for s in shapes: d.polygon([((x+110)*k, (y+110)*k) for x, y in s], fill=v)
    im.resize((S, S), Image.LANCZOS).save(OUT/f'mask-{name}.png')
mir = lambda s: [(-x, y) for x, y in s]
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

    # Fox mask from the altar.
    half = [(0,-36),(15,-44),(50,-102),(66,-50),(64,-16),(92,18),(72,20),(80,42),(56,42),(34,64),(13,94),(0,100)]
    fox = half + mir(half)[::-1]
    eye = [(16,14),(30,0),(52,-6),(44,10),(28,18)]; ear = [(30,-46),(48,-80),(54,-44),(48,-28)]
    cheek = [(17,72),(24,40),(56,24),(40,40),(27,56)]
    nose = [(-9,86),(9,86),(0,95)]; brow = [(0,-30),(9,-16),(0,-2),(-9,-16)]
    draw('fox', [fox], [eye, mir(eye), ear, mir(ear), cheek, mir(cheek), brow], [[(0,-23),(4.5,-16),(0,-9),(-4.5,-16)]])

    # Elf: braided hair, long ears, scarf.
    face = bez([('M',0,-52),('C',26,-46,38,-26,38,0),('C',38,28,20,52,0,62)]); 
    hair = bez([('M',0,-84),('C',34,-92,58,-66,56,-30),('C',56,-12,54,0,46,18),('L',42,-18),('C',30,-26,12,-40,-6,-62)])
    earR = [(47,-14),(104,-44),(82,-4),(50,24),(44,20)]
    lock = bez([('M',44,30),('C',52,36,60,44,54,58),('C',50,66,44,70,34,74),('C',38,62,40,48,34,42)])
    eyeE = [(8,2),(18,-6),(31,-6),(26,4),(14,7)]
    scarf = bez([('M',-54,72),('C',-24,92,24,92,54,72),('L',60,90),('C',28,110,-28,110,-60,90)])
    draw('elf', [face+mir(face)[::-1], earR, mir(earR), lock, mir(lock)], [eyeE, mir(eyeE), [(-9,36),(9,36),(0,41)], [(0,2),(4,22),(-4,22)]], [])
    im = Image.open(OUT/'mask-elf.png'); 
    n=S*SS;k=n/220; lay=Image.new('L',(n,n)); d=ImageDraw.Draw(lay)
    P=lambda s:[((x+110)*k,(y+110)*k) for x,y in s]
    d.polygon(P(hair+mir(hair)[::-1]),fill=255); d.polygon(P(bez([('M',-22,-80),('C',-30,-108,4,-116,34,-104),('C',58,-96,74,-76,72,-50),('C',62,-66,44,-78,22,-80)])),fill=255); d.polygon(P(bez([('M',-20,-86),('L',30,-86),('L',36,-50),('L',-20,-50)])),fill=255); d.polygon(P(bez([('M',-52,-44),('C',-20,-40,14,-30,30,-8),('C',34,-30,22,-50,0,-62)])),fill=255); d.polygon(P(scarf),fill=255); lay=lay.resize((S,S),Image.LANCZOS)
    from PIL import ImageFilter
    gap=lay.filter(ImageFilter.MaxFilter(17)); a=np.array(im).astype(int)*(255-np.array(gap).astype(int))//255
    Image.fromarray(np.maximum(a,np.array(lay)).astype('uint8')).save(OUT/'mask-elf.png')

    # Jump: an arrowhead leaping off the ground.
    draw('jump', [[(0,-92),(70,-8),(76,28),(30,-16),(22,34),(0,14),(-22,34),(-30,-16),(-76,28),(-70,-8)],
      [(0,36),(56,82),(40,90),(0,60),(-40,90),(-56,82)]], [[(0,-52),(12,-34),(0,-14),(-12,-34)]])
    bar=lambda y,w:[(-w,y),(-w+9,y-11),(w-9,y-11),(w,y),(w-9,y+11),(-w+9,y+11)]
    draw('menu',[bar(-46,66),bar(0,66),bar(46,66)])
    draw('rune',[[(0,-60),(44,0),(0,60),(-44,0)]],[[(0,-36),(26,0),(0,36),(-26,0)]],[[(0,-15),(11,0),(0,15),(-11,0)]])

if __name__ == '__main__': main()

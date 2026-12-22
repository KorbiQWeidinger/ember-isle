"""Round pieces: a medal for each touch gesture."""
import sys
from relief import *
def icon(name, n, scale, oy=0):
    im = Image.open(OUT/f'mask-{name}.png'); k = int(n*scale); im = im.resize((k, k), Image.LANCZOS)
    o = Image.new('L', (n, n)); o.paste(im, ((n-k)//2, (n-k)//2+int(oy*n))); return np.asarray(o, 'f4')/255
def medal(name, out, n=1024, scale=.60, oy=0, inner=.755, band=True, clasps=True, face='stone', glow=1.0, size=512):
    p = Piece(n, n); R = n*.472; dx, dy = p.x-n/2+.5, p.y-n/2+.5; r = np.hypot(dx, dy)/R; th = np.arctan2(dy, dx)
    px = R  # pixels per radius
    ring = sm(inner-.004, inner+.004, r)
    # bronze ring: two raised beads with a carved band between
    b1 = np.exp(-((r-(inner+.03))/.022)**2); b2 = np.exp(-((r-.965)/.026)**2); z = ring*(26+15*b1+17*b2)
    if band:
        mid, hw = (inner+.965+.03)/2, (.965-inner-.03)/2-.035; cnt = 44
        t = ((th/(2*np.pi)*cnt) % 1)-.5; q = (r-mid)/hw
        tri = np.minimum(1-np.abs(t)*2.3-(q+1)*.5*(1), (q+.92)) ; tri2 = np.minimum((np.abs(t)*2.3)-1+(1-(q+1)*.5)*1.0-.12, .92-q)
        z += ring*7*sm(0, .13, np.maximum(tri, tri2))*(np.abs(q) < 1)
    face_m = 1-ring
    # stone face, dished, with chips and hairline cracks
    fz = 6+10*(r/inner)**4+3.2*fbm(n, n, 80, 5, 1, 11)+.7*fbm(n, n, 7, 2, 1, 15)
    ck = cracks(n, n, 26, 5); fz -= 5*np.exp(-(ck/2.6)**2)*sm(-.5, .8, noise(n, n, 200, 1, 77))
    z = z+face_m*fz
    if name:
        m = icon(name, n, scale, oy)*face_m; sd = sdf(m); g = sm(-1, 1.5, sd)
        rim = np.exp(-((sd+7)/4.5)**2)*face_m           # lip pushed up around the cut
        z = z+5*rim-g*(13+4*sm(0, 14, sd))
    cl = np.zeros((n, n), bool)
    if clasps:
        for k in range(4):
            a = k*np.pi/2; u = dx*np.cos(a)+dy*np.sin(a); v = -dx*np.sin(a)+dy*np.cos(a)
            d = np.minimum(np.minimum(u/R-(inner-.055), 1.045-u/R), .082-np.abs(v)/R)*R
            e = d > 0; h = 48+8*sm(0, 9, d)-3*sm(12, 14, d)*(1-sm(17, 19, d)); stud = np.hypot(u-R*(.5*(inner-.055+1.045)), v)
            h = h+11*np.sqrt(np.clip(1-(stud/21)**2, 0, 1)); z = np.where(e, h+.8*noise(n, n, 12, 1, 3), z); cl |= e
    p.z = z.astype('f4'); p.a = np.maximum(sm(0, 1.6, (1-r)*R), nd.gaussian_filter(cl.astype('f4'), .7))
    c, me, ro = stone(p); p.put(face_m, c, me, ro)
    c, me, ro = bronze(p); p.put(ring, c, me, ro)
    if clasps:
        c, me, ro = stone(p, 8, (.075, .078, .085)); p.put(nd.gaussian_filter(cl.astype('f4'), .7), c, .75, .45)
    if name: ember(p, g, sd, glow)
    render(p, out, size)
J = {n: (lambda n=n: medal(n, f'medal-{n}.png')) for n in ('move', 'look', 'jump', 'strike', 'hold', 'three')}
if __name__ == '__main__':
    for k in sys.argv[1:] or J: J[k]()

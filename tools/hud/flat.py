"""Flat pieces: panel frame, wood, key cap, controller, phone, crystal pips."""
import sys
from PIL import ImageFont, ImageDraw
from relief import *
from icons import bez
def box(p, x0, y0, x1, y1, r):  # rounded rectangle distance, positive inside
    cx, cy = (x0+x1)/2, (y0+y1)/2; qx = np.abs(p.x-cx)-(x1-x0)/2+r; qy = np.abs(p.y-cy)-(y1-y0)/2+r
    return -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))+np.minimum(np.maximum(qx, qy), 0)-r)
def raise_(p, d, base, top, bev): p.z = np.where(d > 0, base+top*sm(0, bev, d), p.z).astype('f4')
def frame():
    n = 1100; h = 800; p = Piece(n, h); o = box(p, 26, 26, n-26, h-26, 10); T = 58
    beam = (o > 0) & (o < T); edge = np.minimum(o, T-o)
    p.z = np.where(beam, 22+16*sm(0, 9, edge)-7*np.exp(-((o-T*.5)/5)**2), 0).astype('f4')
    p.a = sm(0, 1.5, np.minimum(o, T-o)+.5)
    horiz = np.minimum(p.y, h-p.y) < np.minimum(p.x, n-p.x)
    g = fbm(h, n, 9, 3, 16, 5); gv = fbm(n, h, 9, 3, 16, 6).T; p.z += np.where(beam, 1.5*np.where(horiz, g, gv), 0)
    c, me, ro = wood(p, 3, (.115, .055, .028)); cv, _, _ = wood_v(p, 4); p.put(beam*1., np.where(horiz[..., None], c, cv), 0, ro)
    # thin bronze strip along the inside
    st = np.exp(-((o-T*.5)/2.4)**2)*beam; b, bm, br = bronze(p, 3); p.put(sm(.35, .7, st), b, bm, br)
    br_m = np.zeros((h, n), 'f4'); X = np.minimum(p.x, n-1-p.x); Y = np.minimum(p.y, h-1-p.y); L = 172
    leg = np.minimum(np.minimum(np.maximum(np.minimum(L-X, 94-Y), np.minimum(94-X, L-Y)), X-12), Y-12)
    taper = np.minimum(leg, 1.0*(L+58-(X+Y)))
    e = taper > 0; z = 44+9*sm(0, 7, taper)-5*sm(11, 14, taper)
    # carved diamond in the corner, studs on the legs, angular knot along each arm
    q = 27-(np.abs(X-53)+np.abs(Y-53)); z += 5*np.exp(-((q)/3.2)**2)+9*sm(6, 12, q)
    for u, v in ((X, Y), (Y, X)): z += 8*np.sqrt(np.clip(1-(((u-134)**2+(v-53)**2)/81), 0, 1)); z -= 4*np.exp(-((np.abs(u-104)+np.abs(v-53)-13)/2.4)**2)
    p.z = np.where(e, z, p.z).astype('f4'); br_m = nd.gaussian_filter(e.astype('f4'), .7); p.a = np.maximum(p.a, br_m)
    b, bm, br = bronze(p, 5); p.put(br_m, b, bm, br); render(p, 'frame.png', n)
def wood_v(p, seed):
    t = Piece(p.h, p.w); t.z = p.z.T; c, m, r = wood(t, seed, (.115, .055, .028)); return c.transpose(1, 0, 2), m, r.T
def planks():
    n = 1024; p = Piece(n, n); k = 4; H = n/k; yy = p.y % H; row = (p.y//H).astype(int); d = np.minimum(yy, H-yy)
    g = np.zeros((n, n), 'f4')
    for i in range(k): m = row == i; g[m] = fbm(n, n, 12, 4, 20, 50+i*9)[m]
    p.z = (10*sm(0, 7, d)+1.7*g).astype('f4'); p.a[:] = 1
    c, me, ro = wood(p, 13, (.040, .021, .012), 18); p.put(p.a, c, 0, ro); render(p, 'wood.png', n)
def key(lit):
    n = 256; p = Piece(n, n); d = box(p, 10, 10, n-10, n-10, 34); p.a = sm(0, 1.6, d)
    t = box(p, 34, 28, n-34, n-42, 22); p.z = (30*sm(0, 22, d)+16*sm(-8, 10, t)-5*sm(8, 40, t)+1.5*fbm(n, n, 50, 4, 1, 3)+.5*fbm(n, n, 6, 2, 1, 5)).astype('f4')
    if lit: c, me, ro = bronze(p, 4); r = sm(-9, -5, t); p.put(p.a, c, me, ro); c, me, ro = stone(p, 2, (.055, .048, .044)); p.put(r, c, me, ro)
    else: c, me, ro = stone(p, 2, (.085, .078, .072)); p.put(p.a, c, me, ro)
    render(p, f"key{'-lit' if lit else ''}.png", 256)
def letters():  # Pillow cannot read woff2 files
    from fontTools.ttLib import TTFont
    ttf = OUT/'almendra-bold.ttf'
    if not ttf.exists(): f = TTFont(UI/'almendra-bold.woff2'); f.flavor = None; f.save(ttf)
    return str(ttf)
def text(p, s, x, y, size):
    im = Image.new('L', (p.w, p.h)); f = ImageFont.truetype(letters(), size); ImageDraw.Draw(im).text((x, y), s, font=f, fill=255, anchor='mm'); return np.asarray(im, 'f4')/255
def poly(p, pts):
    im = Image.new('L', (p.w, p.h)); ImageDraw.Draw(im).polygon(pts, fill=255); return np.asarray(im, 'f4')/255
def pad():
    w, h = 1240, 860; p = Piece(w, h); C = w/2
    half = bez([('M', C, 118), ('C', C+80, 118, C+110, 120, C+150, 108), ('C', C+200, 92, C+300, 88, C+352, 128), ('C', C+420, 190, C+500, 420, C+528, 600), ('C', C+546, 730, C+500, 800, C+430, 790), ('C', C+350, 776, C+300, 660, C+236, 610), ('C', C+190, 580, C+90, 578, C, 578)])
    m = poly(p, half+[(2*C-x, y) for x, y in half][::-1]); d = sdf(m)
    bum = bez([('M', C+128, 116), ('C', C+190, 60, C+310, 44, C+368, 128), ('C', C+300, 96, C+200, 100, C+128, 116)])
    bm_ = np.maximum(poly(p, bum), poly(p, [(2*C-x, y) for x, y in bum])); bd = sdf(bm_)
    z = np.where(d > 0, 78*np.sqrt(np.clip(1-(1-np.clip(d/92, 0, 1))**2, 0, 1)), 0)+1.8*fbm(h, w, 90, 5, 1, 21)+.5*fbm(h, w, 6, 2, 1, 23)
    z -= 5*np.exp(-(cracks(h, w, 30, 12)/2.4)**2)*sm(.1, 1, noise(h, w, 220, 1, 5))
    rim = np.exp(-((d-20)/7)**2); z += 7*rim
    z = np.where((bd > 0) & (d < 4), 26+14*sm(0, 12, bd), z)
    metal = sm(.3, .6, rim); emb = np.zeros((h, w), 'f4'); ed = np.full((h, w), -99., 'f4'); dark = np.zeros((h, w), 'f4')
    flatz = 74.
    def disc(x, y, r): return r-np.hypot(p.x-x, p.y-y)
    def glow(mask):
        nonlocal emb, ed, z
        s = sdf(mask); ed = np.maximum(ed, s); g = sm(-1, 1.5, s); emb = np.maximum(emb, g); z = z-9*g
    for x, y in ((C-300, 268), (C+156, 446)):  # sticks
        q = disc(x, y, 88); z = np.where(q > 0, flatz+10*sm(0, 6, q)-34*sm(12, 20, q), z); metal = np.maximum(metal, sm(0, 2, q)*(1-sm(14, 18, q)))
        q = disc(x, y, 62); z = np.where(q > 0, flatz-10+34*np.sqrt(np.clip(1-(1-np.clip(q/20, 0, 1))**2, 0, 1))-12*sm(16, 44, q), z); dark = np.maximum(dark, sm(0, 2, q))
        k = Image.open(OUT/'mask-rune.png').resize((92, 92)); im = Image.new('L', (w, h)); im.paste(k, (int(x)-46, y-46)); glow(np.asarray(im, 'f4')/255)
    dx, dy = np.abs(p.x-(C-156)), np.abs(p.y-446); q = np.maximum(np.minimum(24-dx, 68-dy), np.minimum(68-dx, 24-dy)); e = disc(C-156, 446, 84)
    z = np.where(e > 0, flatz+5*sm(0, 6, e)-12*sm(8, 14, e), z); z = np.where(q > 0, flatz+18*sm(0, 7, q), z); dark = np.maximum(dark, sm(0, 2, q))
    for s, x, y, on in (('Y', C+282, 200, 1), ('A', C+282, 336, 1), ('X', C+214, 268, 0), ('B', C+350, 268, 1)):
        q = disc(x, y, 35); z = np.where(q > -7, flatz-4, z); z = np.where(q > 0, flatz+22*np.sqrt(np.clip(1-(1-np.clip(q/16, 0, 1))**2, 0, 1)), z); dark = np.maximum(dark, sm(0, 2, q))
        if on: metal = np.maximum(metal, sm(-7, -5, q)*(1-sm(-1, 1, q)))
        t = text(p, s, x, y-1, 52)
        if on: glow(t)
        else: z = z-6*sm(.3, .7, t)
    for x, on in ((C-72, 0), (C+72, 1)):
        q = disc(x, 268, 23); z = np.where(q > 0, flatz+12*sm(0, 7, q), z); dark = np.maximum(dark, sm(0, 2, q)); 
        for j in (-8, 0, 8):
            b = ((np.abs(p.x-x) < 11) & (np.abs(p.y-268-j) < 2.2)).astype('f4')
            if on: glow(b)
            else: z = z-4*b
    im = Image.new('L', (w, h)); k = Image.open(OUT/'mask-flame.png').resize((104, 104), Image.LANCZOS); im.paste(k, (int(C)-52, 136)); f = np.asarray(im, 'f4')/255
    z = z+8*sm(.2, .8, f); metal = np.maximum(metal, sm(.2, .8, f))
    p.z = z.astype('f4'); p.a = np.maximum(sm(0, 1.6, d), sm(0, 1.6, bd))
    c, me, ro = stone(p, 2, (.066, .060, .057)); p.put(p.a, c, me, ro); c, me, ro = wood(p, 5, (.12, .058, .03), 6); 
    b, bm, br = bronze(p, 6); p.put(sm(-1, 1, bd)*(d < 4), b*.7, bm, br); p.put(metal, b, bm, br)
    c, me, ro = stone(p, 9, (.034, .031, .031)); p.put(dark*(1-metal), c, me, ro); ember(p, emb, ed, 1.0); render(p, 'controller.png', 1240)
def phone():
    w, h = 1240, 620; p = Piece(w, h); d = box(p, 14, 14, w-14, h-14, 64); s = box(p, 52, 52, w-52, h-52, 34)
    z = 34*sm(0, 16, d)+8*np.exp(-((s+8)/5)**2)-30*sm(-2, 4, s)+1.4*fbm(h, w, 70, 4, 1, 3); p.z = z.astype('f4'); p.a = sm(0, 1.6, d)*(1-sm(0, 1.6, s))
    c, me, ro = stone(p, 2); p.put(p.a, c, me, ro); b, bm, br = bronze(p, 6); p.put(sm(-15, -12, s)*p.a, b, bm, br); render(p, 'phone.png', 1240)
def mouse():
    w, h = 300, 440; p = Piece(w, h); d = box(p, 14, 14, w-14, h-14, 132); p.a = sm(0, 1.6, d)
    z = 70*np.sqrt(np.clip(1-(1-np.clip(d/80, 0, 1))**2, 0, 1))+1.4*fbm(h, w, 60, 4, 1, 3); rim = np.exp(-((d-14)/5)**2); z += 6*rim
    top = p.y < 190; z -= 9*np.exp(-((p.x-w/2)/3)**2)*top; z -= 9*np.exp(-((p.y-190)/3)**2)*(d > 22)
    r = np.minimum(np.minimum(d-30, p.x-w/2-14), 178-p.y); g = sm(-1, 1.5, r); g2 = g*(1-sm(8, 9.5, r)); z -= 8*g2
    wh = box(p, w/2-13, 66, w/2+13, 134, 13); z = np.where(wh > 0, 66+14*sm(0, 10, wh), z); p.z = z.astype('f4')
    c, me, ro = stone(p, 2, (.066, .060, .057)); p.put(p.a, c, me, ro); b, bm, br = bronze(p, 6); p.put(np.maximum(sm(.3, .6, rim), sm(0, 2, wh)), b, bm, br); ember(p, g2*(wh < 0), r, 1.); render(p, 'mouse.png', w)
def pip(full):
    n = 384; p = Piece(n, n); u, v = (p.x-n/2)/150, (p.y-n/2)/184; q = 1-np.abs(u)-np.abs(v); e = q > 0
    d = q*110; ring = (d > 0) & (d < 17); z = np.where(ring, 20+13*np.sin(np.clip(d/17, 0, 1)*np.pi), 0)
    f = np.minimum(np.minimum(q-.14, .30), .5-.55*np.abs(u+.25*v)+.0); core = d >= 17
    z = np.where(core, (18+95*np.clip(f, 0, 1)) if full else 4+2*fbm(n, n, 50, 3, 1, 4), z); p.z = z.astype('f4'); p.a = sm(0, 1.5, d)
    b, bm, br = bronze(p, 3); p.put(ring*1., b, bm, br); c, me, ro = stone(p, 2, (.03, .026, .025)); p.put(core*1., c, me, ro)
    if full:
        gy, gx = np.gradient(nd.gaussian_filter(p.z, 1)); lum = np.clip(.55-.35*gx-.45*gy+.18*fbm(n, n, 70, 4, 1, 8), .08, 1.2)
        col = np.stack([.98*np.ones_like(lum), .08+.42*lum**1.6, .004+.16*lum**2.6], -1); m = nd.gaussian_filter(core*1., .7); p.put(m, col, 0, .15); p.emit = m*(.35+.75*lum)
    render(p, f"pip-{'full' if full else 'empty'}.png", 192)
J = {'mouse': mouse, 'frame': frame, 'wood': planks, 'key': lambda: key(0), 'keylit': lambda: key(1), 'pad': pad, 'phone': phone, 'pip': lambda: pip(1), 'pip0': lambda: pip(0)}
if __name__ == '__main__':
    for k in sys.argv[1:] or J: J[k]()

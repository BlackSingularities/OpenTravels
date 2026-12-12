"""Painted postcards for the tour photos: sky gradient, sun, hills or sea, a silhouette.

Usage: tour_pictures.py <out_dir>   (frontend/public/tour)
"""
import random, sys
from PIL import Image, ImageDraw, ImageFilter
OUT = sys.argv[1]
W, H = 960, 640
def lerp(a, b, t): return tuple(int(a[i] + (b[i]-a[i])*t) for i in range(3))
SCENES = [
 # name, sky top, sky bottom, sun, land colors, kind
 ("etna",     (40,70,120),(240,170,120),(255,220,160),[(70,60,70),(110,80,70),(60,90,60)],"volcano"),
 ("taormina", (90,150,210),(200,225,240),(255,250,220),[(40,110,150),(90,120,80),(200,170,130)],"coast"),
 ("teatro",   (120,170,220),(235,225,200),(255,245,210),[(190,160,120),(160,130,100),(120,140,90)],"ruins"),
 ("siracusa", (230,120,90),(250,200,140),(255,235,180),[(30,80,120),(170,130,100),(120,90,80)],"town"),
 ("ortigia",  (60,120,190),(180,215,235),(255,255,230),[(20,90,140),(210,190,150),(150,120,90)],"town"),
 ("noto",     (100,160,215),(230,220,190),(255,240,200),[(200,160,100),(180,140,90),(140,120,80)],"church"),
 ("palermo",  (50,60,110),(230,130,110),(255,190,150),[(60,50,70),(90,70,80),(140,90,80)],"town"),
 ("mondello", (80,160,220),(210,235,245),(255,255,235),[(20,140,170),(230,215,170),(120,150,90)],"beach"),
 ("cefalu",   (70,130,200),(240,200,150),(255,230,170),[(30,100,140),(120,90,70),(190,150,110)],"rock"),
 ("lisboa",   (90,150,210),(240,210,170),(255,235,190),[(40,90,130),(220,170,120),(190,90,70)],"town"),
]
for idx,(name,top,bot,sun,land,kind) in enumerate(SCENES):
    random.seed(idx*7+3)
    im = Image.new("RGB",(W,H)); d = ImageDraw.Draw(im)
    hz = int(H*0.58)
    for y in range(H):
        d.line([(0,y),(W,y)], fill=lerp(top,bot,min(1,y/hz)))
    sx, sy, r = random.randint(200,760), random.randint(120,260), random.randint(40,70)
    glow = Image.new("RGB",(W,H),(0,0,0)); gd = ImageDraw.Draw(glow)
    gd.ellipse([sx-r*3,sy-r*3,sx+r*3,sy+r*3], fill=tuple(c//3 for c in sun)); glow = glow.filter(ImageFilter.GaussianBlur(60))
    im = Image.blend(im, Image.composite(glow, im, glow.convert("L")), 0.35)
    d = ImageDraw.Draw(im); d.ellipse([sx-r,sy-r,sx+r,sy+r], fill=sun)
    def ridge(base, amp, col, step=40):
        pts=[(0,H)]; y=base
        for x in range(0,W+step,step):
            y = max(base-amp, min(base+amp, y+random.randint(-amp//3,amp//3))); pts.append((x,y))
        pts.append((W,H)); d.polygon(pts, fill=col)
    if kind=="volcano":
        d.polygon([(120,H),(480,190),(560,200),(900,H)], fill=land[0]); d.polygon([(470,200),(520,120),(560,200)], fill=(230,230,235))
        ridge(hz+80,30,land[2])
    elif kind in ("coast","beach","rock"):
        d.rectangle([0,hz,W,H], fill=land[0])
        for i in range(14):
            y=hz+10+i*18; d.line([(random.randint(0,W//2),y),(random.randint(W//2,W),y)], fill=lerp(land[0],(255,255,255),0.25), width=2)
        if kind=="beach": d.polygon([(0,H),(0,H-120),(W*0.6,H-60),(W,H-90),(W,H)], fill=land[1])
        else: ridge(hz-25,25,land[1]); d.rectangle([0,hz+15,W,H], fill=land[0])
        if kind=="rock": d.polygon([(560,hz),(700,hz-210),(820,hz-150),(900,hz)], fill=land[2])
    else:
        ridge(hz-20,30,land[2])
        x=0
        while x<W:
            w=random.randint(60,130); h=random.randint(30,120); c=lerp(land[1],land[0],random.random())
            d.rectangle([x,hz+40-h,x+w,H], fill=c)
            for wy in range(hz+40-h+15, H-20, 28):
                for wx in range(x+10, x+w-12, 22):
                    d.rectangle([wx,wy,wx+8,wy+12], fill=lerp(c,(40,30,30),0.5))
            d.polygon([(x-6,hz+40-h),(x+w/2,hz+40-h-22),(x+w+6,hz+40-h)], fill=lerp(c,(150,60,40),0.5))
            x+=w+random.randint(0,8)
        if kind=="church":
            d.rectangle([380,hz-170,580,H], fill=land[0]); d.ellipse([430,hz-260,530,hz-140], fill=land[0])
        if kind=="ruins":
            for c in range(7): d.rectangle([180+c*80,hz-150,210+c*80,hz+60], fill=(235,215,180))
            d.rectangle([160,hz-175,740,hz-150], fill=(235,215,180))
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    im.save(f"{OUT}/{name}.jpg", quality=78, optimize=True, progressive=True)
print("ok")

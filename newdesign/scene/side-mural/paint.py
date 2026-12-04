"""Original hand-painted marks used only on the passage's right wall."""
from math import cos, sin, tau
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / '.asset-cache' / 'side-mural'
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(801)
N = (1440, 720)
ink = (77, 32, 22, 237)
red = (143, 49, 27, 234)
coal = (36, 24, 19, 238)
chalk = (223, 151, 86, 230)
canvas = Image.new('RGBA', N)
draw = ImageDraw.Draw(canvas)

def mark(points, width, color):
    pos = np.array(points, dtype=float)
    trace = []
    for a, b in zip(pos,pos[1:]):
        trace += [a+(b-a)*t for t in np.linspace(0,1,max(2,int(np.linalg.norm(b-a)/9)),endpoint=False)]
    trace.append(pos[-1])
    left, right = [], []
    for i,p in enumerate(trace):
        delta=trace[min(len(trace)-1,i+1)]-trace[max(0,i-1)]
        dx,dy=delta/(max(1,np.linalg.norm(delta)))
        w=width * rng.uniform(.35,.57) * (.56 if i in (0,len(trace)-1) else 1)
        left.append(tuple(p+[-dy*w,dx*w]))
        right.append(tuple(p+[dy*w,-dx*w]))
    draw.polygon(left+right[::-1],fill=color)

def dot(x,y,a,b,color):
    pts=[(x+a*cos(t)*rng.uniform(.87,1.13),y+b*sin(t)*rng.uniform(.86,1.14)) for t in np.linspace(0,tau,25)]
    draw.polygon(pts,fill=color)

def figure(x,y,size,joy=False):
    def pts(values): return [(x+u*size,y+v*size) for u,v in values]
    def line(values,width,color=red): mark(pts(values),width*size,color)
    a,b=pts([(4,-98)])[0]
    dot(a,b,12*size,14*size,red)
    draw.polygon(pts([(-4,-106),(-19,-122),(-16,-103),(-7,-90)]),fill=red)
    draw.polygon(pts([(-11,-77),(8,-80),(17,-68),(7,-42),(2,-22),(-12,-23),(-14,-50)]),fill=red)
    if joy:
        line([(-8,-70),(-29,-85),(-37,-115),(-29,-132)],8)
        line([(10,-73),(32,-78),(49,-101),(50,-121)],8)
        line([(2,-27),(24,-14),(16,7),(32,10)],10)
        line([(-8,-26),(-28,-6),(-49,-13),(-61,-22)],10)
        for px,py in [(-53,-127),(2,-148),(61,-132),(75,-100)]:
            line([(px,py),(px*1.26,py-15)],4,chalk)
    else:
        line([(-8,-74),(-22,-61),(-42,-49),(-45,-40)],8)
        line([(8,-74),(29,-64),(49,-70),(61,-77)],8)
        line([(0,-24),(11,-4),(31,8),(42,29),(56,30)],10)
        line([(-7,-26),(-18,-1),(-38,9),(-53,10)],10)
    line([(-13,-57),(-4,-54),(12,-54)],2.7,chalk)
    line([(-11,-51),(-2,-48),(9,-48)],2.2,chalk)

def save(name):
    raw=np.array(canvas)
    rough=rng.random(raw.shape[:2])
    spots=np.asarray(Image.fromarray(rng.integers(0,255,(58,112),dtype=np.uint8)).resize(N,Image.Resampling.BICUBIC))/255
    raw[:,:,3]=(raw[:,:,3]*(.60+.36*spots)*np.where(rough<.15+np.maximum(.30-spots,0),.2,1)).astype(np.uint8)
    rgba=Image.fromarray(raw)
    rgba.putalpha(rgba.getchannel('A').filter(ImageFilter.GaussianBlur(.35)))
    rgba.save(OUT / name, optimize=True)

# One winding line, a traveler, a deliberately hand-painted cancellation button.
mark([(42,500),(165,487),(268,504),(384,475),(465,493),(556,515),(653,514),(805,476),(933,493),(1115,526),(1290,500),(1378,481)],15,ink)
mark([(50,490),(160,481),(264,494),(374,469),(461,487),(553,507),(648,505),(798,468),(931,486),(1116,516),(1287,493),(1370,475)],6,chalk)
figure(310,436,2.04)
for x,y in [(91,451),(129,464),(179,450),(220,466),(451,453),(489,458),(528,463),(566,447)]:
    dot(x,y,12,4,coal);dot(x+13,y-4,4,3,red)

outline=[(669,327),(693,281),(757,270),(879,273),(960,266),(993,287),(1002,338),(989,398),(946,420),(809,425),(702,413),(674,386),(669,327)]
draw.polygon(outline,fill=(103,36,24,135))
mark(outline,18,coal)
mark([(688,326),(704,292),(773,283),(883,285),(951,278),(980,299),(985,345),(973,389),(945,404),(807,409),(713,397),(688,374),(688,326)],7,chalk)
# The right wall is viewed from decreasing texture U, so letter the
# button in screen-facing order while preserving the poses' direction.
def letter(points, width, color):
    mark([(1692-x,y) for x,y in points],width,color)

# 해
letter([(753,306),(784,304)],8,chalk)
letter([(745,318),(791,318)],8,chalk)
letter([(771,329),(756,334),(752,346),(768,354),(786,347),(789,335),(771,329)],7,chalk)
letter([(810,309),(807,378)],9,chalk)
letter([(808,342),(828,342)],8,chalk)
letter([(831,303),(829,381)],9,chalk)
# 지
letter([(865,313),(925,315)],9,chalk)
letter([(891,319),(883,348),(862,368)],9,chalk)
letter([(891,330),(905,350),(924,363)],9,chalk)
letter([(947,304),(942,380)],9,chalk)
for j in range(140):
    x,y=rng.uniform(46,1380),rng.uniform(175,558)
    dot(x,y,rng.uniform(.8,4.3),rng.uniform(.7,3.4),(127,71,39,89))
save('frieze.png')

canvas = Image.new('RGBA', N)
draw = ImageDraw.Draw(canvas)
figure(648,455,1.54,True)
figure(512,476,1.05,True)
for x,y in [(460,521),(512,521),(580,506),(660,484)]:
    dot(x,y,9,4,chalk)
save('joy.png')

"""Draw Lighter's wall in original ochre and charcoal marks, then grade the stone albedo."""
from pathlib import Path
from math import cos, pi, sin
from random import Random

import numpy as np
from PIL import Image, ImageDraw

cache = Path(__file__).resolve().parents[2] / '.asset-cache'
out = cache / 'mural'
out.mkdir(parents=True, exist_ok=True)

# Authoring units are 1000 × 660 for each section of the same wall.
W, H = 1600, 1056
scale = W / 1000
rng = Random(8347)
rust = (104, 27, 12, 253)
red = (135, 53, 33, 232)
charcoal = (27, 19, 14, 255)
soot = (52, 32, 23, 244)
ochre = (130, 78, 43, 226)
pale = (222, 162, 95, 233)
chalk = (236, 192, 132, 244)

def xy(p):
    return tuple(v * scale for v in p)

def stroke(points, width, color, curve=False):
    if curve:
        points = cubic(points)
    if len(points) < 2:
        return
    points = np.array(points, dtype=float)
    length = sum(np.linalg.norm(b - a) for a, b in zip(points, points[1:]))
    if length < 0.01:
        return
    left, right = [], []
    for i, (x, y) in enumerate(points):
        delta = points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]
        norm = max(float(np.linalg.norm(delta)), .001)
        dx, dy = -delta[1] / norm, delta[0] / norm
        taper = .42 if i in (0, len(points) - 1) else 1
        radius = width * .5 * taper * rng.uniform(.82, 1.21)
        left.append(xy((x + dx * radius, y + dy * radius)))
        right.append(xy((x - dx * radius, y - dy * radius)))
    draw.polygon(left + right[::-1], fill=color)

def cubic(p):
    result = []
    for a, b, c, d in zip(p[0::3], p[1::3], p[2::3], p[3::3]):
        for i in range(20):
            t = i / 20
            s = 1 - t
            result.append(tuple(s**3 * aa + 3*s*s*t*bb + 3*s*t*t*cc + t**3*dd for aa,bb,cc,dd in zip(a,b,c,d)))
    return result + [p[-1]]

def polygon(p, color):
    draw.polygon([xy(q) for q in p], fill=color)

def blob(x, y, rx, ry, color, angle=0):
    shape = []
    for i in range(25):
        a = i / 25 * 2 * pi
        r = rng.uniform(.91, 1.08)
        u, v = cos(a)*rx*r, sin(a)*ry*r
        shape.append((x + u*cos(angle) - v*sin(angle), y + u*sin(angle) + v*cos(angle)))
    polygon(shape, color)

def figure(x, y, size, action, color=rust, flip=1, traveler=True):
    # A repeated narrow torso, swept head and ankle marks identify the traveler.
    def P(points):
        return [(x + a * size * flip, y + b * size) for a,b in points]
    def line(points, width):
        stroke(P(points), width * size, color, len(points) == 4)
    lean = {'enter':10,'pull':19,'reach':13,'climb':6,'offer':0}[action]
    polygon(P([(-12,-82),(5+lean,-89),(15+lean,-74),(9,-39),(7,-27),(-9,-22),(-15,-39)]),color)
    hx,hy=P([(lean+1,-108)])[0]
    blob(hx,hy,11*size,14*size,color,-.35*flip)
    if traveler:
        polygon(P([(lean-4,-117),(lean-19,-130),(lean-14,-114),(lean-10,-104)]),color)
    hips = (0,-30)
    limbs = {
        'enter': [[(5+lean,-78),(20,-64),(37,-69),(47,-80)],[(-9,-77),(-18,-61),(-32,-62),(-36,-47)],
                  [hips,(8,-8),(30,6),(37,27)],[hips,(-12,-6),(-33,8),(-48,9)]],
        'pull': [[(5+lean,-78),(32,-99),(49,-100),(60,-85)],[(-9,-77),(-17,-57),(-27,-48),(-42,-49)],
                 [hips,(11,-16),(31,10),(46,13)],[hips,(-9,-7),(-21,18),(-14,35)]],
        'reach': [[(5+lean,-78),(25,-74),(34,-54),(53,-63)],[(-10,-74),(-22,-58),(-21,-48),(-31,-42)],
                  [hips,(4,-4),(26,13),(36,13)],[hips,(-18,-7),(-29,16),(-39,13)]],
        'climb': [[(7,-77),(13,-92),(30,-101),(39,-117)],[(-9,-73),(-9,-51),(-27,-42),(-32,-49)],
                  [hips,(9,-15),(27,-18),(32,4)],[hips,(-11,2),(-18,21),(-9,32)]],
        'offer': [[(12,-76),(33,-66),(41,-54),(58,-53)],[(-8,-70),(13,-51),(22,-52),(50,-62)],
                  [hips,(4,-7),(22,2),(23,21)],[hips,(-9,-2),(-18,18),(-9,22)]],
    }[action]
    for i, limb in enumerate(limbs):
        line(limb, 7.5 if i < 2 else 10)
        a,b = limb[-1]
        if i > 1:
            line([(a-3,b-1),(a+12,b+2)],5)
        else:
            line([(a-4,b),(a+5,b-2),(a+9,b-5)],3.5)
    if traveler:
        for a,b in [(-8,-62),(-3,-58),(2,-54)]:
            stroke(P([(a-6,b-5),(a+13,b+2)]),2.1*size,pale)

def door(x, floor, width, height, closed=False, faint=False):
    top = floor - height
    shade = (86, 50, 32, 160) if faint else soot
    sides = [(x+6,floor),(x-2,top+12),(x+width*.19,top-8),(x+width*.83,top+5),(x+width,top+28),(x+width-3,floor+2)]
    stroke(sides, 17 if closed else 14, shade)
    stroke([(x+14,floor-10),(x+12,top+12),(x+width*.53,top+9),(x+width-13,top+22),(x+width-16,floor-4)],6,pale)
    if closed:
        polygon([(x+12,floor),(x+16,top+19),(x+width-16,top+21),(x+width-14,floor)],(114,60,41,141))
        for t in (.24,.42,.62,.79):
            stroke([(x+width*t,top+19),(x+width*t+4,floor-7)],4,ochre)
        stroke([(x+7,floor-29),(x+width-7,top+35)],14,charcoal)
        stroke([(x+11,floor-31),(x+width-14,top+41)],4,pale)
    else:
        stroke([(x+8,top+12),(x+width*.42,top+35),(x+width*.48,floor-33),(x+15,floor-8)],10,rust)
        stroke([(x+28,top+28),(x+width*.32,top+43),(x+width*.37,floor-50)],4,red)
        blob(x+width*.39,floor-height*.47,4,4,charcoal)

def hand(x, y, ratio, invert=False):
    sign = -1 if invert else 1
    def P(points): return [(x+a*ratio,y+sign*b*ratio) for a,b in points]
    polygon(P([(-112,83),(-122,37),(-57,13),(-36,-5),(-18,-6),(13,8),(44,6),
               (59,21),(33,33),(12,35),(-5,51),(-44,50),(-81,69)]),soot)
    for a in [
        [(-27,6),(-14,-19),(16,-23),(73,-19)],
        [(-12,12),(13,-5),(48,-3),(93,-3)],
        [(-5,24),(24,8),(52,10),(88,15)],
        [(-16,33),(8,24),(50,28),(70,31)],
        [(-32,34),(-8,55),(15,61),(29,46)],
    ]:
        stroke(P(a),12*ratio,charcoal,True)
    for off in [0,14,27]:
        stroke(P([(-69+off,37),(-51+off,61)]),2.8*ratio,red)

def trail(points, emphasis=1):
    stroke(points, 8.5*emphasis, (120,65,37,218),True)
    stroke([(x,y-5) for x,y in points],2.7*emphasis,(190,116,63,181),True)

def tracks(points):
    for j,(x,y) in enumerate(points):
        blob(x,y+(j%2)*10,7,3.1,red,-.35)
        blob(x+8,y-5+(j%2)*10,2,2,soot)

def scars():
    for _ in range(40):
        x,y=rng.uniform(0,1000),rng.uniform(175,565)
        blob(x,y,rng.uniform(.9,4.5),rng.uniform(.9,2.8),rng.choice([ochre,pale,(97,62,44,87)]))

np_rng = np.random.default_rng(84)
def grain_field(w,h,a,b):
    coarse = Image.fromarray(np_rng.integers(0,256,(b,a), dtype=np.uint8))
    return np.asarray(coarse.resize((w,h),Image.Resampling.BICUBIC)).astype(np.float32)/255

source = np.asarray(Image.open(cache/'rock_Diffuse.jpg').convert('RGB'), dtype=np.float32)
source_luma = source.mean(2)
Y,X = np.mgrid[0:H,0:W]
for i in range(-1, 6):
    pigment = Image.new('RGBA',(W,H))
    draw = ImageDraw.Draw(pigment)
    if i == 0:
        trail([(0,506),(135,509),(170,489),(280,486),(454,482),(566,472),(670,479),(811,491),(882,506),(1000,517)])
        # One open threshold, with the traveler already passing its inner edge.
        door(474,464,181,258)
        figure(399,419,1.46,'enter')
        tracks([(275,469),(321,469),(365,466),(410,465),(672,461),(716,466)])
        stroke([(412,203),(440,173),(474,166),(510,172)],4,ochre,True)
        for x,y in [(620,230),(629,266),(630,305)]:
            stroke([(x,y),(x+17,y-8)],3.4,pale)
    elif i == 1:
        trail([(0,517),(149,525),(241,482),(383,496),(565,512),(653,559),(792,517),(876,480),(934,478),(1000,490)])
        figure(501,437,1.53,'pull')
        hand(610,316,1.05,True)
        hand(345,403,1.09)
        tracks([(203,472),(254,460),(290,458),(778,494),(805,482)])
    elif i == 2:
        trail([(0,490),(129,515),(253,506),(352,520),(423,544),(501,568),(601,552),(758,530),(909,550),(1000,519)])
        figure(382,426,1.39,'reach')
        figure(650,416,1.4,'offer',charcoal,-1,False)
        stroke([(502,332),(511,382),(562,384),(580,331)],8.5,rust,True)
        stroke([(499,333),(518,330),(556,337),(584,331)],7,soot,True)
        for x,y,r in [(519,317,8),(536,323,6),(551,316,8),(568,319,5),(543,301,6)]:
            blob(x,y,r,r*.73,red,-.3)
        stroke([(562,285),(577,268),(590,269),(602,253)],4,ochre,True)
        tracks([(205,482),(250,486),(305,477),(730,505),(768,514)])
    elif i == 3:
        trail([(0,519),(167,480),(233,544),(370,535),(496,529),(534,513),(654,513),
               (788,512),(780,556),(872,560),(926,563),(950,529),(1000,525)])
        door(303,457,133,190,True,True)
        door(453,459,152,255,True)
        door(638,455,110,182,True,True)
        figure(365,448,1.20,'climb')
        tracks([(177,495),(204,496),(244,484),(778,494),(817,494)])
        stroke([(390,224),(398,201),(384,186),(410,172)],4,ochre,True)
    else:
        trail([(0,525),(114,520),(145,558),(236,554),(350,549),(320,482),(411,482),
               (473,484),(474,539),(537,526),(579,516),(580,502),(592,490)],.72)
        tracks([(148,510),(208,520),(274,504),(353,510),(444,517),(507,505)])
        # Chalk follows the physical fissure at world x=52.
        stroke([(582,595),(558,538),(565,427),(578,409),(588,384),(616,361),(630,384),
                (658,402),(666,499),(647,562),(648,583)],9,chalk,True)
        stroke([(569,520),(552,493),(549,453)],4.5,red)
        stroke([(649,472),(676,446),(671,420)],4,ochre)
    scars()

    img = np.asarray(pigment, dtype=np.float32)
    # One world-aligned texture repeat across all five pieces, plus larger mineral blooms.
    world_x = X / W * 12 + 12*i
    world_z = (1 - Y/H) * 8.6
    xx = ((world_x/3.55)%1 * source.shape[1]).astype(int)
    yy = ((-world_z/3.55)%1 * source.shape[0]).astype(int)
    rock = source[yy,xx]
    luma = source_luma[yy,xx]
    large = grain_field(W,H,9,6)
    middle = grain_field(W,H,67,42)
    grains = np_rng.random((H,W))
    warm = np.array([1.14,1.05,.94])
    base = (0.34*rock + .66*luma[:,:,None]) * warm
    base *= (.74 + large[:,:,None]*.25)
    base -= np.clip(.32 - large[:,:,None],0,1)*29
    alpha = img[:,:,3] / 255 * (.71 + middle*.30)
    worn = (grains < .13 + np.maximum(0,.50-middle)*.75) | ((large<.32)&(middle<.32))
    alpha *= np.where(worn,.27,.98)
    paint = img[:,:,:3]*(.72 + .34*large[:,:,None]) + (luma[:,:,None]-115)*.18
    rgb = np.clip(base*(1-alpha[:,:,None])+paint*alpha[:,:,None],0,255).astype(np.uint8)
    Image.fromarray(rgb).save(out/f'panel-{i+1}.jpg',quality=92,subsampling=0)

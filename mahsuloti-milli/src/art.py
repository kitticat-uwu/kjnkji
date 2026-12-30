"""Рисунки сайта. Земля на y=0, вверх отрицательные значения."""
import math, random
def p(d, c='l', x=''): return f'<path class="{c}" pathLength="1" d="{d}"{x}/>'
def r(x, y, w, h, c='l', rx=0): return f'<rect class="{c}" pathLength="1" x="{x}" y="{y}" width="{w}" height="{h}"' + (f' rx="{rx}"' if rx else '') + '/>'
def o(x, y, q, c='l'): return f'<circle class="{c}" pathLength="1" cx="{x:g}" cy="{y:g}" r="{q:g}"/>'
def g(x, y, s, k=1, c=''): return f'<g transform="translate({x} {y})' + (f' scale({k})' if k != 1 else '') + '"' + (f' class="{c}"' if c else '') + f'>{s}</g>'
def leaf(x, y, a, k=1): return f'<path class="lf" transform="translate({x:g} {y:g}) rotate({a}) scale({k})" d="M0 0C5-7 15-7 20 0C15 7 5 7 0 0Z"/>'

def vine(h=92, seed=1):
    q = random.Random(seed); s = p(f'M0 0C6-{h*.3:g}-6-{h*.6:g} 0-{h}', 't')
    for i in range(4):
        y = -14 - i*(h-22)/3.4; s += leaf(0, y, -28 if i % 2 else 208, .8)
        if i < 3: x = -9 if i % 2 else 9; s += f'<rect class="cu" x="{x-3.5:g}" y="{y-14:g}" width="7" height="21" rx="3.5"/>'
    return s
def greenhouse(n=3, w=150, side=62):
    s = ''; R = w/2
    for i in range(n):
        x = i*w
        s += f'<path class="gl" d="M{x} 0V-{side}A{R} {R} 0 0 1 {x+w} -{side}V0Z"/>'
        for j in range(3): s += g(x + w*(.25+.25*j), 0, vine(74 if j != 1 else 88, i*3+j))
        s += p(f'M{x} 0V-{side}A{R} {R} 0 0 1 {x+w} -{side}V0') + p(f'M{x} -{side}H{x+w}', 'th')
        s += p(f'M{x+R} -{side}V-{side+R}M{x+R} -{side}L{x+R-R*.7071:.1f} -{side+R*.7071:.1f}M{x+R} -{side}L{x+R+R*.7071:.1f} -{side+R*.7071:.1f}', 'th')
    return s
def tree(R=44, h=46, fruit=1, seed=1):
    q = random.Random(seed); cy = -(h+R*.86)
    s = p(f'M0 0V{cy+8:g}M0 {-h*.75:g}L{R*.38:g} {-h-R*.42:g}M0 {-h*.95:g}L{-R*.36:g} {-h-R*.55:g}', 'l')
    s = o(0, cy, R, 'cr') + s + p(f'M{-R*.62:g} {cy-R*.28:g}A{R*.68:g} {R*.68:g} 0 0 1 {-R*.05:g} {cy-R*.7:g}', 'th')
    if fruit:
        for a, d in ((20,.62),(75,.7),(140,.66),(200,.72),(262,.5),(318,.74),(345,.28)):
            a += q.randint(-10, 10); s += o(R*d*math.cos(math.radians(a)), cy + R*d*math.sin(math.radians(a)), 5, 'fr' if fruit == 1 else 'pl')
    return s
def trellis(w=150):
    s = p(f'M0 0V-84M{w/2:g} 0V-84M{w} 0V-84') + p(f'M-8 -76H{w+8}M-8 -48H{w+8}', 'th')
    for x in (20, 56, 96, 132):
        s += leaf(x-6, -74, -20, .95) + leaf(x+4, -74, 200, .95)
        for dx, dy in ((-7,0),(0,0),(7,0),(-3.5,6.5),(3.5,6.5),(0,13)): s += o(x+dx, -62+dy, 4, 'pl')
    return s
def truck(label=''):
    s = r(0, -112, 214, 84, 'bx', 5) + r(0, -112, 214, 84, 'l', 5) + p('M0 -28H292', 'l')
    s += '<path class="cb" d="M224 -28V-88Q224 -94 230 -94H258Q264 -94 267 -89L284 -62Q292 -60 292 -52V-28Z"/>' + p('M224 -28V-88Q224 -94 230 -94H258Q264 -94 267 -89L284 -62Q292 -60 292 -52V-28Z')
    s += '<path class="wd" d="M240 -84H257L271 -61H240Z"/>' + p('M240 -84H257L271 -61H240Z', 'th') + p('M233 -48H241', 'l') + r(284, -46, 8, 8, 'fr')
    s += f'<image href="{{{{root}}}}img/logo-row-white.svg" x="38" y="-88" width="138" height="34"/>'
    for x in (36, 74, 254): s += g(x, -15, f'<g class="wh">{o(0,0,15,"ti")}{o(0,0,6,"hb")}<path class="sp" d="M0-6V6M-6 0H6"/></g>')
    return s
def house():
    s = r(0, -176, 220, 176, 'wl') + '<path class="pt" d="M0-176H118V-96H94V0H0Z"/>'
    s += p('M0 0V-176H220V0') + r(-10, -188, 240, 12, 'rf', 2) + r(-10, -188, 240, 12, 'l', 2)
    for x, y in ((24, -152), (144, -152), (24, -74)): s += r(x, y, 46, 48, 'wn', 2) + r(x, y, 46, 48, 'l', 2) + p(f'M{x+23} {y}V{y+48}M{x} {y+22}H{x+46}', 'th')
    s += r(150, -78, 42, 78, 'dr', 2) + r(150, -78, 42, 78, 'l', 2) + o(184, -38, 2.5, 'kn')
    s += p('M86 0V-138M250 0V-138M86 -96H250M86 -138H250M86 0L250 -96', 'sc') + r(80, -101, 176, 6, 'pk', 1)
    s += g(120, -101, r(-11,-15,22,15,'fr',2) + p('M-10-15A10 10 0 0 1 10-15','th'))
    s += r(100, -126, 34, 13, 'rl', 4) + p('M134 -119H142V-108H124V-100', 'l')
    return s
def plan():
    s = p('M22 -40L4 0M118 -40L136 0M70 -40V0') + r(0, -138, 140, 100, 'pp', 3) + r(0, -138, 140, 100, 'l', 3)
    s += p('M18 -122H122V-54H18Z', 'dw') + p('M18 -90H60M72 -90H88V-122M88 -78V-54', 'dw') + p('M60 -90A12 12 0 0 1 72 -102', 'th') + p('M18 -46H122M18 -49V-43M122 -49V-43', 'th')
    s += '<path class="fr" d="M104 -96l24 -40 9 5 -24 40 -10 5z"/>'
    return s
def cloche(k=1): return f'<g transform="scale({k})"><path class="cl" d="M-36 -8A36 36 0 0 1 36 -8Z"/>' + p('M-36 -8A36 36 0 0 1 36 -8M-44 -8H44M-40 0H40') + o(0, -49, 5, 'fr') + p('M-24 -15A25 25 0 0 1 -9 -34', 'th') + '</g>'
def bowl():
    s = ''
    for x, y, c in ((-20,-25,'fr'),(0,-28,'pl'),(19,-25,'fr'),(-9,-40,'cu2'),(10,-41,'fr')): s += o(x, y, 10, c)
    return s + '<path class="bw" d="M-36 -22H36A36 24 0 0 1 12 0H-12A36 24 0 0 1 -36 -22Z"/>' + p('M-36 -22H36A36 24 0 0 1 12 0H-12A36 24 0 0 1 -36 -22Z') + p('M-28 -14Q-21 -7 -14 -14T0 -14T14 -14T28 -14', 'th')
def teapot(): return '<path class="tp" d="M-18 0C-28 -10 -26 -32 0 -32C26 -32 28 -10 18 0Z"/>' + p('M-18 0C-28 -10 -26 -32 0 -32C26 -32 28 -10 18 0ZM23 -14C34 -14 32 -28 42 -30M-23 -10C-42 -8 -42 -30 -22 -25') + o(0, -36, 4, 'fr') + p('M-14 -12Q0 -4 14 -12', 'th')
def cup(): return '<path class="bw" d="M-12 -14H12C12 -5 7 0 4 0H-4C-7 0 -12 -5 -12 -14Z"/>' + p('M-12 -14H12C12 -5 7 0 4 0H-4C-7 0 -12 -5 -12 -14Z')
def bread():
    s = o(0, 0, 20, 'br') + o(0, 0, 20, 'l') + o(0, 0, 11, 'th')
    return f'<g transform="translate(0 -5) scale(1 .3)">{s}</g>'
def table(w=330, lights=1):
    n = 6; q = w/n; d = f'M0 -74H{w}V-26' + ''.join(f'A{q/2:g} {q/2.6:g} 0 0 1 {w-q*(i+1):g} -26' for i in range(n)) + 'Z'
    s = ''
    if lights:
        s += p(f'M-14 0V-196M{w+14} 0V-196') + p(f'M-14 -192Q{w/2:g} -120 {w+14} -192', 'th')
        for i in range(1, 9): k = i/9; s += o(-14+(w+28)*k, -192+144*k*(1-k)+5, 5, 'lt')
    s += p(f'M22 -20V0M{w-22} -20V0') + f'<path class="tc" d="{d}"/>' + p(d) + p(f'M0 -50H{w}', 'tl')
    s += g(56, -74, cloche(.94)) + g(136, -74, bowl()) + g(206, -74, teapot()) + g(256, -74, cup()) + g(296, -74, bread() + g(0,-7,bread()))
    return s
def laptop(): return r(-32, -46, 64, 42, 'wd', 3) + r(-32, -46, 64, 42, 'l', 3) + p('M-42 0H42L36 -4H-36Z') + p('M-20 -32H6M-20 -24H18M-20 -16H-2', 'th')
def desk(): return p('M0 -62H210M14 -62V0M196 -62V0') + r(0, -68, 210, 8, 'pk', 2) + r(0, -68, 210, 8, 'l', 2) + g(62, -68, laptop()) + ''.join(r(124, -78-9*i, 58-6*(i%2), 9, 'pp' if i%2 else 'wd', 1) + r(124, -78-9*i, 58-6*(i%2), 9, 'l', 1) for i in range(3)) + g(150, -96, cup())
def boxes(): return ''.join(r(x, y, w, h, 'pk', 2) + r(x, y, w, h, 'l', 2) + p(f'M{x+w/2-5:g} {y}V{y+14}H{x+w/2+5:g}V{y}', 'th') for x, y, w, h in ((0,-52,66,52),(72,-40,52,40),(14,-92,48,40)))

def svg(vb, s, cls, label=''):
    a = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg class="art {cls}" viewBox="{vb}" {a}>{s}</svg>'
MOUNT = 'M0 0L90 -58L150 -34L250 -120L320 -76L392 -138L470 -70L560 -104L640 -40L730 -92L850 -150L940 -88L1010 -118L1110 -48L1210 -110L1290 -66L1380 -128L1500 -60L1600 -96L1680 0Z'
def panorama(label):
    s = f'<g transform="translate(-60 300)"><path class="mt" d="{MOUNT}"/></g>'
    s += '<path class="gd" d="M-200 300H1800V420H-200Z"/>'
    s += g(24, 300, greenhouse(2)) + g(372, 300, tree(42, 44, 1, 2)) + g(462, 300, tree(33, 34, 2, 5))
    s += g(700, 300, house(), .98) + g(972, 300, plan(), .92) + g(1150, 300, table(262 and 330), .8)
    s += p('M-200 300H1800', 'l') + '<path class="rd" d="M-200 344H1800"/>'
    s += f'<g transform="translate(500 340)"><g class="truck">{g(0,0,truck(),.62)}</g></g>'
    return svg('0 70 1440 330', s, 'pano', label)
def scene(kind, label):
    b = '<path class="gd" d="M-50 300H650V420H-50Z"/>'; e = p('M-50 300H650')
    if kind == 'cat': s = g(80, 300, table(330), 1.32)
    if kind == 'rep': s = g(128, 300, house(), 1.34)
    if kind == 'buy': s = f'<g transform="translate(-60 300)" ><path class="mt" d="{MOUNT}"/></g>' + g(28, 300, boxes(), 1.05) + f'<g transform="translate(176 336)"><g class="truck2">{g(0,0,truck(),1.32)}</g></g>'
    if kind == 'con': s = g(40, 300, desk(), 1.32) + g(362, 300, plan(), 1.36)
    if kind == 'farm': s = f'<g transform="translate(-160 300)"><path class="mt" d="{MOUNT}"/></g>' + g(20, 300, greenhouse(2, 140, 58), 1.1) + g(384, 300, tree(48, 50, 1, 2), 1.05) + g(478, 300, tree(36, 38, 2, 4)) 
    if kind == 'farm': e = e + g(446, 372, trellis(), .8)
    return svg('0 0 600 380', b + s + e if kind != 'buy' else b + e + s, 'pic ' + kind, label)

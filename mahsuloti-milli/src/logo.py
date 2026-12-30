"""Логотип в кривых: перерисован по logo3.png (410 px), шрифт Josefin Sans."""
import sys, math
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
FD, OUT = sys.argv[1], sys.argv[2]
fonts = {w: TTFont(f'{FD}/josefin-sans-latin-{w}-normal.woff2') for w in (700, 400)}
def line(t, w, top, cap, x0, x1):
    f = fonts[w]; gs = f.getGlyphSet(); cm = f.getBestCmap()
    b = BoundsPen(gs); gs[cm[ord('H')]].draw(b); s = cap / b.bounds[3]
    adv = 0; pos = []
    for ch in t: g = gs[cm[ord(ch)]]; pos.append((g, adv)); adv += g.width * s
    bb = []
    for g, a in (pos[0], pos[-1]):
        b = BoundsPen(gs); g.draw(b); bb.append((a + b.bounds[0]*s, a + b.bounds[2]*s))
    ls = ((x1 - x0) - (bb[1][1] - bb[0][0])) / (len(t) - 1); out = []
    for i, (g, a) in enumerate(pos):
        p = SVGPathPen(gs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
        g.draw(TransformPen(p, (s, 0, 0, -s, x0 - bb[0][0] + a + ls*i, top + cap))); out.append(p.getCommands())
    return ''.join(out)
def pt(a): return f'{198.5+161.5*math.cos(math.radians(a)):.1f} {211.3+161.5*math.sin(math.radians(a)):.1f}'
def arc(a, b): return f'M{pt(a)}A161.5 161.5 0 0 1 {pt(b)}'
name = line('MAHSULOTI',700,179,20,30,370)+line('MILLI',700,217,20,119,280)
sub = line('LIMITED LIABILITY',400,264,9.5,106,309)+line('COMPANY',400,281,9.5,157,257)+line('SINCE 2014',400,326,7.5,159,254)
def full(c, g, t): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="24 44 352 336" role="img" aria-label="Mahsuloti Milli"><path d="{arc(-104.2,-15.4)}{arc(75.5,165.4)}" fill="none" stroke="{g}" stroke-width="2"/><path fill="{c}" d="{name}"/><path fill="{t}" d="{sub}"/></svg>'
row = line('MAHSULOTI',700,1,15,0,176)+line('MILLI',700,27,15,0,84)
open(OUT+'/logo-full.svg','w').write(full('#0097B2','#3D3B3A','#000'))
open(OUT+'/logo-full-white.svg','w').write(full('#fff','#fff','#fff'))
open(OUT+'/logo-row.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 43"><path fill="#0097B2" d="{row}"/></svg>')
fav='<svg xmlns="http://www.w3.org/2000/svg" viewBox="24 38 350 350"><rect x="24" y="38" width="350" height="350" rx="70" fill="#fff"/><g fill="none" stroke-width="30" stroke-linecap="round"><path stroke="#0097B2" d="M165 82A133 133 0 0 1 328 180"/><path stroke="#3D3B3A" d="M232 340A133 133 0 0 1 70 244"/></g><circle cx="198.500" cy="211.300" r="44" fill="#0097B2"/></svg>'
open(OUT+'/favicon.svg','w').write(fav)

"""Фото в формах, взятых из дел компании: теплица, фура, дом, реплика, блюдо с крышкой.
vb: размер рисунка, box: место фото в нём, path: контур фото в долях от box, over: линии поверх."""
def wheel(x, y=318): return f'<g transform="translate({x} {y})"><circle class="ti" r="34"/><g class="sp"><circle class="hb" r="14"/><path class="ln" d="M0-14V14M-14 0H14"/></g></g>'
S = dict(
  farm=dict(vb=(640, 380), box=(10, 10, 620, 360), path='M0 1V.43A.25 .43 0 0 1 .5 .43A.25 .43 0 0 1 1 .43V1Z',
    over='<path class="rib" d="M165 10V370M475 10V370M10 165H630M320 165V370M165 165L55 55M165 165L275 55M475 165L365 55M475 165L585 55"/>'),
  buy=dict(vb=(620, 352), box=(10, 40, 420, 262), path='M.03 0H.97Q1 0 1 .05V.95Q1 1 .97 1H.03Q0 1 0 .95V.05Q0 0 .03 0Z',
    over='<path class="ln" d="M10 308H604"/><path class="cab" d="M442 308V128Q442 114 456 114H522Q534 114 541 126L590 204Q604 210 604 226V308Z"/><path class="win" d="M468 138H520L558 202H468Z"/><path class="lamp" d="M590 250h14v22h-14z"/>' + wheel(80) + wheel(156) + wheel(528)),
  rep=dict(vb=(560, 470), box=(10, 10, 540, 460), path='M.05 1V.34L.5 .02L.95 .34V1Z',
    over='<path class="cab" d="M410 104V36H454V130Z"/><path class="roof" d="M12 181L280 19L548 181"/>'),
  con=dict(vb=(560, 440), box=(10, 10, 540, 420), path='M.06 0H.94Q1 0 1 .08V.74Q1 .82 .94 .82H.36L.2 1V.82H.06Q0 .82 0 .74V.08Q0 0 .06 0Z', over=''),
  cat=dict(vb=(620, 380), box=(40, 50, 540, 296), path='M0 1C0 .42 .2 0 .5 0S1 .42 1 1Z',
    over='<circle class="lamp" cx="310" cy="36" r="12"/><path class="tray" d="M10 353H610Q606 378 570 378H50Q14 378 10 353Z"/>'))
DEFS = '<svg class="defs" width="0" height="0" aria-hidden="true">' + ''.join(f'<clipPath id="sh-{k}" clipPathUnits="objectBoundingBox"><path d="{s["path"]}"/></clipPath>' for k, s in S.items()) + '</svg>'
def shape(kind, img, alt='', lazy=True):
    s = S[kind]; W, H = s['vb']; x, y, w, h = s['box']
    at = f'left:{x/W:.2%};top:{y/H:.2%};width:{w/W:.2%};height:{h/H:.2%};clip-path:url(#sh-{kind})'
    return (f'<div class="sh sh-{kind}" style="aspect-ratio:{W}/{H}"><div class="ph" style="{at}"><img src="{{{{root}}}}img/photo/{img}.webp" alt="{alt}"' + (' loading="lazy"' if lazy else '') + '></div>'
            + (f'<svg viewBox="0 0 {W} {H}" aria-hidden="true">{s["over"]}</svg>' if s['over'] else '') + '</div>')

#!/usr/bin/env python3
"""Собирает dist/ из content.py, shapes.py и static/. Запуск: python3 src/build.py"""
import json, shutil, pathlib, html, urllib.parse
from shapes import shape, DEFS
from content import *
WORKS = [w for w in WORKS if not (SITE_URL and w.get('demo'))]
assert WORKS, 'для рабочего сайта добавьте в WORKS настоящую работу'
B = pathlib.Path(__file__).resolve().parent.parent; D = B/'dist'
DIRS = dict(ru='', tj='tj/', en='en/')
e = html.escape
ICO = dict(copy='<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
           up='<path d="M12 19V5M6 11l6-6 6 6"/>', ok='<path d="M5 12.500l4.500 4.500L19 7.500"/>')
def ico(n): return f'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">{ICO[n]}</svg>'
ARCS = '<svg class="arcs" viewBox="0 0 330 330" aria-hidden="true"><path d="M125.400 8.400A161.500 161.500 0 0 1 320.700 122.100"/><path d="M205.400 321.400A161.500 161.500 0 0 1 8.700 205.700"/></svg>'

def shell(l, page, body, title, desc):
    t = T[l]; root = '../' if DIRS[l] else ''; home = '' if page == '' else 'index.html'
    alt = ''.join(f'<link rel="alternate" hreflang="{T[k]["code"]}" href="{SITE_URL}/{DIRS[k]}{page}">' for k in T) if SITE_URL else ''
    robots = f'<link rel="canonical" href="{SITE_URL}/{DIRS[l]}{page}">' if SITE_URL else '<meta name="robots" content="noindex">'
    langs = ''.join(f'<a href="{root}{DIRS[k]}{page or "index.html"}" lang="{T[k]["code"]}" hreflang="{T[k]["code"]}"' + (' aria-current="true"' if k == l else '') + f'>{T[k]["name"]}</a>' for k in T)
    nav = ''.join(f'<a href="{home}#{i}">{e(n)}</a>' for i, n in t['nav'])
    f = f'''<footer class="foot"><div class="wrap foot-g">
<img src="{root}img/logo-full-white.svg" width="190" height="181" alt="Mahsuloti Milli" loading="lazy">
<nav aria-label="{t['foot_nav']}"><h2>{t['foot_nav']}</h2>{nav}</nav>
<div><h2>{t['foot_serv']}</h2>{''.join(f'<a href="{home}#{s["id"]}">{e(s["h"])}</a>' for s in t['services'])}</div>
<div><h2>{t['nav'][-1][1]}</h2><a href="tel:{PHONE}">{PHONE_T}</a><a href="https://t.me/{PHONE}">Telegram</a><p>{e(t['c_addr'])}</p><a href="{MAP}">{t['c_map']}</a></div>
<div><h2>{t['foot_req']}</h2><p>ҶДММ «Маҳсулоти миллӣ»</p><p>{t['req'][2][0].split(' ')[0]} 040046104</p><p>{t['req'][3][0].split(' ')[0]} 0410025715</p></div>
</div><div class="wrap foot-b"><span>© 2026 ҶДММ «Маҳсулоти миллӣ»</span><a href="privacy.html">{t['privacy']}</a></div></footer>'''
    return f'''<!DOCTYPE html>
<html lang="{t['code']}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
{robots}{alt}
<meta property="og:type" content="website"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:image" content="{SITE_URL or TEST_URL}/img/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="{root}img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{root}fonts/geologica-{'latin' if l == 'en' else 'cyrillic'}-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{root}style.css">
<script>document.documentElement.classList.add('js')</script>
</head>
<body>
{DEFS}<a class="skip" href="#main">{t['skip']}</a>
<header class="head"><div class="wrap head-g">
<a class="logo" href="{'#main' if page == '' else 'index.html'}"><img src="{root}img/logo-row.svg" width="148" height="36" alt="Mahsuloti Milli"></a>
<button class="burger" type="button" aria-expanded="false" aria-controls="menu" data-open="{t['menu']}" data-close="{t['close']}">{t['menu']}</button>
<div class="menu" id="menu"><nav class="nav" aria-label="{t['menu']}">{nav}</nav>
<div class="langs" role="group" aria-label="{t['lang']}">{langs}</div>
<a class="btn" href="{home}#contacts">{t['cta']}</a></div>
</div></header>
<div id="page">{body}{f}</div>
<a class="up" href="#main" aria-label="{t['top']}">{ico('up')}</a>
<script src="{root}script.js" defer></script>
</body>
</html>'''.replace('{{root}}', root)

def index(l):
    t = T[l]; m = t['fm']
    serv = ''.join(f'''<article class="serv" id="{s['id']}"><div class="pic">{shape(s['id'], s['id'], e(s['a']))}</div>
<div class="serv-t"><h3>{e(s['h'])}</h3><p>{e(s['p'])}</p><ul>{''.join(f'<li>{e(x)}</li>' for x in s['li'])}</ul><a class="btn line" href="#contacts" data-pick="{s['id']}">{e(s['b'])}</a></div></article>''' for s in t['services'])
    works = ''.join(f'''<article class="work" data-cat="{w['cat']}"><div class="pair{'' if 'before' in w else ' one'}">{''.join(f'<figure><div class="ph"><img src="{{{{root}}}}img/photo/{w[k]}.webp" alt="" loading="lazy"></div>' + (f'<figcaption>{t["w_" + c]}</figcaption>' if 'before' in w else '') + '</figure>' for k, c in (('before', 'before'), ('photo', 'after')) if k in w)}</div>
<div>{f'<p class="demo">{t["w_demo"]}</p>' if w.get('demo') else ''}<h3>{e(w[l]['title'])}</h3><dl><dt>{t['w_task']}</dt><dd>{e(w[l]['task'])}</dd><dt>{t['w_how']}</dt><dd>{e(w[l]['how'])}</dd><dt>{t['w_res']}</dt><dd>{e(w[l]['res'])}</dd></dl></div></article>''' for w in WORKS)
    body = f'''<main id="main">
<section class="hero"><div class="wrap hero-g"><h1>{e(t['h1'])}</h1>
<div class="hero-s"><p class="lead">{e(t['lead'])}</p><div class="acts"><a class="btn" href="#contacts">{t['cta']}</a><a class="tel" href="tel:{PHONE}">{PHONE_T}</a></div></div></div></section>

<section class="sec" id="services"><div class="wrap"><h2>{t['s_h']}</h2>{serv}</div></section>

<section class="sec tint" id="works"><div class="wrap"><h2>{t['w_h']}</h2>
<div class="filt" role="group" aria-label="{t['w_h']}">{''.join(f'<button type="button" data-f="{k}" aria-pressed="{"true" if k == "all" else "false"}">{n}</button>' for k, n in t['w_f'])}</div>
<div class="works" aria-live="polite" data-load="{t['w_load']}">{works}
<div class="skel" hidden aria-hidden="true"><i class="sk-p"></i><div><i></i><i></i><i></i><i></i><i></i></div></div>
<div class="empty" hidden data-t='{e(json.dumps(t["empty"], ensure_ascii=False))}'><svg viewBox="0 0 160 90" aria-hidden="true"><path class="e1" d="M14 80V22a8 8 0 0 1 8-8h32l10 12h64a8 8 0 0 1 8 8v46Z"/><path class="e2" d="M36 48h60M36 62h38"/><circle class="e3" cx="124" cy="62" r="15"/><path class="e3" d="m135 73 12 12"/></svg>
<h3></h3><p>{t['empty_p']} <a href="tel:{PHONE}">{PHONE_T}</a></p><button class="btn line" type="button" data-all>{t['empty_b']}</button></div></div></div></section>

<section class="sec about" id="about"><div class="wrap about-g"><div><h2>{t['a_h']}</h2>{''.join(f'<p class="lead">{e(x)}</p>' for x in t['a_p'])}</div>
<dl class="req">{''.join(f'<div><dt>{e(a)}</dt><dd>{e(b)}</dd></div>' for a, b in t['req'])}</dl></div></section>

<section class="sec tint" id="steps"><div class="wrap"><h2>{t['p_h']}</h2><ol class="steps">{''.join(f'<li><h3>{e(a)}</h3><p>{e(b)}</p></li>' for a, b in t['steps'])}</ol></div></section>

<section class="sec" id="faq"><div class="wrap"><h2>{t['f_h']}</h2><dl class="faq">{''.join(f'<div><dt>{e(a)}</dt><dd>{e(b)}</dd></div>' for a, b in t['faq'])}</dl></div></section>

<section class="sec cont" id="contacts">{ARCS}<div class="wrap cont-g"><div class="cont-t"><h2>{t['c_h']}</h2>
<dl><dt>{t['c_phone']}</dt><dd class="big"><a href="tel:{PHONE}">{PHONE_T}</a><button class="copy" type="button" data-copy="{PHONE}" data-ok="{t['copied']}" aria-label="{t['copy']}" title="{t['copy']}">{ico('copy')}</button><span class="said" role="status"></span></dd><dd><a class="u" href="https://t.me/{PHONE}">{t['c_tg']}</a></dd>
<dt>{t['c_office']}</dt><dd>{e(t['c_addr'])}</dd><dd><a class="u" href="{MAP}">{t['c_map']}</a></dd></dl></div>
<div class="card"><form id="form" novalidate data-t='{e(json.dumps(m, ensure_ascii=False))}' data-tel="{PHONE}">
<fieldset id="f-service" aria-describedby="e-service"><legend>{m['service']}</legend><div class="opts">{''.join(f'<label><input type="radio" name="service" id="s-{k}" value="{k}"><span>{v}</span></label>' for k, v in m['names'].items())}</div><p class="err" id="e-service"></p></fieldset>
<div class="fld"><label for="i-name">{m['name']}</label><div class="inp"><input id="i-name" name="name" autocomplete="name" maxlength="80" required aria-describedby="e-name">{ico('ok')}</div><p class="err" id="e-name"></p></div>
<div class="fld"><label for="i-phone">{m['phone']}</label><div class="inp"><input id="i-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="22" placeholder="+992" required aria-describedby="e-phone">{ico('ok')}</div><p class="err" id="e-phone"></p></div>
<div class="fld"><label for="i-comment">{m['comment']} <small>{m['opt']}</small></label><textarea id="i-comment" name="comment" rows="3" maxlength="500" placeholder="{e(m['ph'])}"></textarea><p class="cnt" aria-hidden="true">0 / 500</p></div>
<button class="btn send" type="submit" aria-disabled="true">{m['submit']}</button><p class="note">{m['note']} <a href="privacy.html">{m['policy']}</a></p></form>
<div class="done" hidden tabindex="-1"><svg class="tick" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" pathLength="1"/><path d="M20 33l8.500 8.500L45 25" pathLength="1"/></svg><h3>{m['done_h']}</h3><p>{m['done_p']}</p><pre></pre>
<div class="acts"><a class="btn" id="tg" href="https://t.me/{PHONE}" target="_blank" rel="noopener">{m['open']}</a><button class="btn line" type="button" data-copy="" data-ok="{m['ctext_ok']}">{m['ctext']}</button><button class="plain" type="button" id="edit">{m['edit']}</button></div><span class="said" role="status"></span></div></div>
</div></section></main>'''
    return shell(l, '', body, t['title'], t['desc'])

def privacy(l):
    t = T[l]; q = t['priv']
    b = f'''<main id="main" class="wrap doc"><a class="u" href="index.html">{t['back']}</a><h1>{q['h']}</h1><p class="note">{q['date']}</p>''' + ''.join(f'<h2>{e(h)}</h2>' + ''.join('<p>' + e(x).replace(PHONE_T, PHONE_T.replace(' ', '&nbsp;')) + '</p>' for x in ps) for h, ps in q['s']) + '</main>'
    return shell(l, 'privacy.html', b, q['h'] + ' | Маҳсулоти миллӣ', q['s'][1][1][0])

NOT_FOUND = dict(ru='Страница не найдена', tj='Саҳифа ёфт нашуд', en='Page not found')
def missing():  # пути от корня: хостинг отдаёт эту страницу по любому неверному адресу
    rows = ''.join(f'<section lang="{T[k]["code"]}"><{h}>{NOT_FOUND[k]}</{h}><p><a class="u" href="/{DIRS[k]}">{T[k]["back"]}</a></p></section>' for k, h in (('ru', 'h1'), ('tj', 'h2'), ('en', 'h2')))
    return f'''<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{NOT_FOUND['ru']} | Маҳсулоти миллӣ</title><meta name="robots" content="noindex">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"></head>
<body><header class="head"><div class="wrap head-g"><a class="logo" href="/"><img src="/img/logo-row.svg" width="148" height="36" alt="Mahsuloti Milli"></a></div></header><main class="wrap doc">{rows}</main></body></html>'''

assert all(T[k].keys() == T['ru'].keys() and T[k]['fm'].keys() == T['ru']['fm'].keys() for k in T), 'языки расходятся'
shutil.rmtree(D, ignore_errors=True); shutil.copytree(B/'static', D)
for l, d in DIRS.items():
    (D/d).mkdir(exist_ok=True)
    (D/d/'index.html').write_text(index(l)); (D/d/'privacy.html').write_text(privacy(l))
(D/'404.html').write_text(missing())
print('dist готов')

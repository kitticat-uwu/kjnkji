// Проверка собранного сайта. Запуск: python3 -m http.server 8123 -d dist, затем node src/check.js
const { chromium } = require('playwright'), assert = require('assert');
const U = process.argv[2] || 'http://localhost:8123/';
(async () => {
  const b = await chromium.launch(), bad = [];
  const open = async (o, path = '') => { const p = await b.newPage(o); for (const ev of ['pageerror', 'requestfailed']) p.on(ev, e => bad.push(path + ' ' + (e.message || e.url()))); p.on('console', m => /error|warning/.test(m.type()) && bad.push(path + ' ' + m.text())); await p.goto(U + path, { waitUntil: 'load' }); return p; };
  // Ширины и языки: нет горизонтальной прокрутки и вылезающего текста, картинки грузятся, якоря и ссылки целы
  for (const path of ['index.html', 'tj/index.html', 'en/index.html', 'privacy.html', 'tj/privacy.html', 'en/privacy.html', '404.html']) {
    const p = await open({ viewport: { width: 1440, height: 900 } }, path);
    for (const w of [320, 360, 375, 390, 430, 519, 543, 759, 768, 872, 917, 960, 1024, 1199, 1200, 1280, 1366, 1440, 1920]) {
      await p.setViewportSize({ width: w, height: 800 });
      const r = await p.evaluate(() => { const W = document.documentElement.clientWidth; return { over: document.documentElement.scrollWidth - W, out: [...document.querySelectorAll('h1,h2,h3,p,a,button,dd,dt,li,label,input,legend')].filter(e => !e.closest('.skip') && e.checkVisibility({ visibilityProperty: true }) && !e.matches('.skip')).filter(e => { const q = e.getBoundingClientRect(); return q.right > W + 1 || q.left < -1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline'; }).map(e => e.tagName + ':' + e.textContent.trim().slice(0, 30)) }; });
      if (r.over > 0 || r.out.length) bad.push(`${path} ${w}: ${JSON.stringify(r)}`);
    }
    const l = await p.evaluate(async () => { const x = []; for (const a of document.querySelectorAll('a[href]')) { const h = a.getAttribute('href'); if (/^(https:|tel:)/.test(h)) continue; const u = new URL(h, location.href), r = await fetch(u); if (!r.ok) x.push(h); else if (u.hash && !new DOMParser().parseFromString(await r.text(), 'text/html').querySelector(u.hash)) x.push(h); } for (const i of document.images) if (i.loading !== 'lazy' && !i.naturalWidth) x.push(i.src); return x; });
    if (l.length) bad.push(path + ' ссылки ' + l); await p.close();
  }
  // Форма
  let p = await open({ viewport: { width: 1366, height: 800 } }, 'index.html');
  assert.equal(await p.locator('.bad').count(), 0);
  await p.click('[data-pick=buy]'); assert(await p.isChecked('#s-buy'));
  await p.click('.send', { force: true }); assert.equal(await p.locator('.fld.bad').count(), 2); assert(await p.isHidden('.done'));
  await p.fill('#i-name', 'Тест <b>'); await p.click('#i-phone'); await p.keyboard.type('931112233');
  assert.equal(await p.inputValue('#i-phone'), '+992 93 111 2233');
  assert.equal(await p.getAttribute('.send', 'aria-disabled'), 'false');
  await p.click('.send'); assert(await p.isVisible('.done')); assert.equal(await p.locator('.fx').count(), 1);
  const href = decodeURIComponent(await p.getAttribute('#tg', 'href')); assert(href.startsWith('https://t.me/+992939171793?text=') && href.includes('Тест <b>') && href.includes('+992 93 111 2233'));
  await p.waitForTimeout(1600); assert.equal(await p.locator('.fx').count(), 0);
  await p.click('#edit'); assert(await p.isVisible('#form')); assert.equal(await p.inputValue('#i-name'), 'Тест <b>');
  // Работы: скелетон, пустое состояние, возврат
  await p.click('[data-f=cat]'); assert(await p.isVisible('.skel')); await p.waitForTimeout(700); assert(await p.isVisible('.empty')); assert(await p.isHidden('.skel'));
  await p.click('[data-all]'); await p.waitForTimeout(700); assert(await p.isVisible('.work'));
  // Упругий край
  await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(200); await p.mouse.move(400, 300); await p.mouse.wheel(0, -120); await p.waitForTimeout(90);
  assert.match(await p.evaluate(() => document.querySelector('#page').style.transform), /translateY/); await p.waitForTimeout(1500); assert.equal(await p.evaluate(() => document.querySelector('#page').style.transform), '');
  await p.close();
  // Частота анимаций: число разных кадров за секунду
  p = await open({ viewport: { width: 1366, height: 800 } }, 'index.html');
  const fps = async (sel, prop, act) => p.evaluate(([sel, prop, act]) => new Promise(res => { const e = document.querySelector(sel), seen = []; if (act) document.querySelector(act).click(); const t0 = performance.now(); let a, z, last; (function go(t) { const v = getComputedStyle(e)[prop]; if (v !== last) { last = v; seen.push(t); } if (t - t0 < 400) return requestAnimationFrame(go); a = seen[1]; z = seen.at(-1); res(Math.round((seen.length - 2) / (z - a) * 1000)); })(t0); }), [sel, prop, act]);
  await p.waitForTimeout(700); const f = await fps('.skel i', 'backgroundPosition', '[data-f=cat]');
  console.log('кадров в секунду: скелетон', f); assert(f >= 21 && f <= 26, 'частота ' + f);
  await p.waitForTimeout(3000); assert.equal(await p.evaluate(() => document.getAnimations().length), 0); await p.close();
  // «Наверх» видна ниже первого экрана и не закрывает форму
  p = await open({ viewport: { width: 390, height: 844 } }, 'index.html');
  const upAt = async sel => { await p.evaluate(s => document.querySelector(s).scrollIntoView({ behavior: 'instant', block: 'center' }), sel); await p.waitForTimeout(500); return p.isVisible('.up'); };
  assert(await upAt('#about')); assert(!await upAt('#i-phone')); assert(await upAt('.foot-b')); await p.close();
  // Меню на телефоне
  p = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'index.html');
  assert(await p.isHidden('.nav')); await p.click('.burger'); await p.waitForTimeout(300); assert(await p.isVisible('.nav')); await p.keyboard.press('Escape'); await p.waitForTimeout(300); assert(await p.isHidden('.nav'));
  await p.click('.burger'); await p.click('.nav a[href="#faq"]'); await p.waitForTimeout(1200); assert(await p.isHidden('.nav')); const y = await p.evaluate(() => document.querySelector('#faq').getBoundingClientRect().top); assert(Math.abs(y - 88) < 90, 'якорь ' + y);
  await p.close();
  // Без анимаций и без скриптов страница читается
  p = await open({ viewport: { width: 1366, height: 800 }, reducedMotion: 'reduce' }, 'index.html'); assert(await p.isVisible('.serv')); await p.close();
  const c = await b.newContext({ javaScriptEnabled: false }); p = await c.newPage(); await p.goto(U); assert(await p.isVisible('.work')); assert(await p.isVisible('.nav'));
  await b.close(); console.log(bad.length ? [...new Set(bad)].join('\n') : 'всё в порядке'); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

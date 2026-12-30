(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* Все анимации идут с частотой 24 кадра в секунду. step получает прошедшее время и возвращает false, когда закончил. */
const FRAME = 1000 / 24;
function run(step) {
  let last = performance.now();
  requestAnimationFrame(function go(now) {
    const d = now - last;
    if (d >= FRAME) { const rest = d % FRAME; last = now - rest; if (step(d - rest) === false) return; }
    requestAnimationFrame(go);
  });
}
/* CSS-анимации и переходы браузер ведёт с частотой экрана, поэтому ставим их на паузу и двигаем сами */
const held = new WeakSet(); let ticking = false;
const tick = dt => {
  const all = document.getAnimations();
  for (const a of all) {
    if (!held.has(a)) { held.add(a); a.pause(); }
    const t = (a.currentTime || 0) + dt;
    if (t >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = t;
  }
  return ticking = all.length > 0;
};
const hold = () => { if (!ticking && !calm.matches && tick(0)) run(tick); };
for (const ev of ['transitionrun', 'animationstart']) document.addEventListener(ev, hold);

/* Меню на узком экране */
const head = $('.head'), burger = $('.burger');
const menu = on => { head.classList.toggle('open', on); burger.setAttribute('aria-expanded', on); burger.textContent = burger.dataset[on ? 'close' : 'open']; };
burger.addEventListener('click', () => menu(!head.classList.contains('open')));
$('.menu').addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
document.addEventListener('click', e => { if (!head.contains(e.target)) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && head.classList.contains('open')) { menu(false); burger.focus(); } });

/* Прогресс страницы, шагов и фуры; активный пункт меню */
const bar = $('.bar i'), up = $('.up'), steps = $('.steps'), truck = $('.truck'), wheels = $$('.truck .sp'), hero = $('.hero');
const links = $$('.nav a').filter(a => a.getAttribute('href')[0] === '#'), secs = links.map(a => $(a.getAttribute('href')));
let drive = truck && !calm.matches ? -760 : 0, queued = false;
function paint() {
  queued = false;
  const y = scrollY, max = root.scrollHeight - innerHeight, mid = innerHeight * .4;
  bar.style.transform = `scaleX(${max > 0 ? clamp(y / max, 0, 1) : 0})`;
  up.classList.toggle('on', y > innerHeight);
  if (truck) { const x = drive + (calm.matches ? 0 : clamp(y / hero.offsetHeight, 0, 1) * 620); truck.style.transform = `translateX(${x}px)`; wheels.forEach(w => w.style.transform = `rotate(${x * 6}deg)`); }
  if (steps) {
    const r = steps.getBoundingClientRect(), wide = innerWidth > 1023, n = steps.children.length;
    const p = calm.matches ? 1 : clamp(wide ? (innerHeight * .85 - r.top) / (innerHeight * .5) : (innerHeight * .65 - r.top) / r.height, 0, 1);
    steps.style.setProperty('--p', p); [...steps.children].forEach((li, i) => li.classList.toggle('on', p >= (i + .02) / n));
  }
  let cur = -1; secs.forEach((s, i) => { if (s.getBoundingClientRect().top <= mid) cur = i; });
  if (max - y < 4) cur = secs.length - 1;
  links.forEach((a, i) => i === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
}
const ask = () => { if (!queued) { queued = true; run(() => { paint(); return false; }); } };
addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); paint();
if (drive) { const from = drive; let t = -500; run(dt => { t += dt; const k = clamp(t / 1900, 0, 1); drive = from * (1 - k) ** 3; paint(); return k < 1; }); }

/* Рисунки прочерчиваются один раз */
$$('.art').forEach(a => { const q = $$('path,rect,circle,image', a); q.forEach((n, i) => n.style.setProperty('--d', (i / q.length * .9).toFixed(2) + 's')); });
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: .15 });
$$('.art').forEach(a => seen.observe(a));

/* Упругий край страницы для мыши и тачпада. На телефоне это делает сама система. */
const page = $('#page');
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let x = 0, v = 0, on = false, last = 0;
  const spring = () => {
    if (performance.now() - last > 40) for (let i = 0; i < 3; i++) { v += -x * .09; v *= .74; x += v; }
    if (Math.abs(x) < .3 && Math.abs(v) < .3) { x = v = 0; page.style.transform = ''; root.style.background = ''; return on = false; }
    page.style.transform = `translateY(${x}px)`;
  };
  addEventListener('wheel', e => {
    if (calm.matches || e.ctrlKey || e.target.closest('textarea,.menu')) return;
    const top = scrollY <= 0 && e.deltaY < 0, end = scrollY >= root.scrollHeight - innerHeight - 1 && e.deltaY > 0;
    if (!top && !end) return;
    const d = clamp(e.deltaY * (e.deltaMode ? 16 : 1), -60, 60);
    x = clamp(x - d * .35 * (1 - Math.abs(x) / 90), -80, 80); v = 0; last = performance.now();
    root.style.background = end ? '#3D3B3A' : '#fff';
    if (!on) { on = true; run(spring); }
  }, { passive: true });
}

/* Частицы: ответ на удачное действие */
function burst(el, n) {
  if (calm.matches) return;
  const b = el.getBoundingClientRect(), c = document.createElement('canvas'), k = Math.min(devicePixelRatio || 1, 2), g = c.getContext('2d');
  c.className = 'fx'; c.width = innerWidth * k; c.height = innerHeight * k; g.scale(k, k); document.body.append(c);
  const col = ['#0097B2', '#C93B4E', '#F2C14E', '#5FB7A6', '#3D3B3A'];
  const ps = Array.from({ length: n }, (_, i) => { const a = -Math.PI * Math.random(), s = 3 + Math.random() * 6; return { x: b.left + b.width / 2, y: b.top + b.height / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, r: 3 + Math.random() * 5, a: Math.random() * 6, c: col[i % 5], arc: i % 3 === 0 }; });
  let f = 0; run(() => {
    g.clearRect(0, 0, innerWidth, innerHeight); g.globalAlpha = clamp(2 - f / 32, 0, 1);
    for (const p of ps) { for (let i = 0; i < 3; i++) { p.vy += .22; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.a += .1; } g.beginPath(); g.fillStyle = g.strokeStyle = p.c; if (p.arc) { g.lineWidth = 3; g.lineCap = 'round'; g.arc(p.x, p.y, p.r + 3, p.a, p.a + 1.6); g.stroke(); } else { g.arc(p.x, p.y, p.r * .7, 0, 7); g.fill(); } }
    if ((f += 3) < 66) return true; c.remove(); return false;
  });
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {} t.remove(); return ok;
  }
}
$$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
  if (!await copy(b.dataset.copy)) return;
  const s = $('.said', b.closest('dd,.done')); s.textContent = b.dataset.ok; burst(b, 12); clearTimeout(b.t); b.t = setTimeout(() => s.textContent = '', 2500);
}));

/* Работы: фильтр, скелетон, пустое состояние */
const works = $('.works');
if (works) {
  const cards = $$('.work', works), skel = $('.skel', works), empty = $('.empty', works), names = JSON.parse(empty.dataset.t), btns = $$('.filt button'); let timer;
  const show = f => {
    btns.forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f)); clearTimeout(timer);
    works.style.minHeight = works.offsetHeight + 'px'; cards.forEach(c => c.hidden = true); empty.hidden = true; skel.hidden = false; works.setAttribute('aria-busy', 'true');
    timer = setTimeout(() => {
      skel.hidden = true; const hit = cards.filter(c => f === 'all' || c.dataset.cat === f);
      hit.forEach(c => { c.hidden = false; c.classList.add('fade'); });
      if (!hit.length) { $('h3', empty).textContent = names[f] || ''; empty.hidden = false; empty.classList.add('fade'); }
      works.style.minHeight = ''; works.removeAttribute('aria-busy');
    }, calm.matches ? 0 : 450);
  };
  btns.forEach(b => b.addEventListener('click', () => { if (b.getAttribute('aria-pressed') !== 'true') show(b.dataset.f); }));
  $('[data-all]').addEventListener('click', () => { show('all'); btns[0].focus({ preventScroll: true }); });
}

/* Форма: собирает сообщение для Telegram, на сервер ничего не уходит */
const form = $('#form');
if (form) {
  const m = JSON.parse(form.dataset.t), { service, name, phone, comment } = form.elements, box = { service: $('#f-service'), name: name.closest('.fld'), phone: phone.closest('.fld') };
  const digits = () => phone.value.replace(/\D/g, '').length;
  const ok = { service: () => !!service.value, name: () => name.value.trim().length > 1, phone: () => digits() >= 9 && digits() <= 15 };
  const send = $('.send', form), touched = {}, done = $('.done');
  const mark = k => { const good = ok[k](), bad = !!touched[k] && !good; box[k].classList.toggle('good', good); box[k].classList.toggle('bad', bad); $('#e-' + k).textContent = bad ? m['e_' + k] : ''; if (k !== 'service') form.elements[k].setAttribute('aria-invalid', bad); };
  const upd = () => { const n = Object.keys(ok).filter(k => ok[k]()).length; Object.keys(ok).forEach(mark); const t = m.prog.replace('{n}', n), s = $('.prog span'); if (s.textContent !== t) s.textContent = t; $('.prog .v').style.strokeDashoffset = 3 - n; send.setAttribute('aria-disabled', n < 3); $('.cnt').textContent = comment.value.length + ' / 500'; };
  phone.addEventListener('focus', () => { if (!phone.value) phone.value = '+992 '; });
  phone.addEventListener('blur', () => { if (digits() <= 3) phone.value = ''; upd(); });
  phone.addEventListener('input', () => {
    if (phone.selectionStart !== phone.value.length) return;
    const d = phone.value.replace(/\D/g, '');
    if (d.startsWith('992') && d.length <= 12) phone.value = '+992 ' + [d.slice(3, 5), d.slice(5, 8), d.slice(8)].filter(Boolean).join(' ');
  });
  form.addEventListener('input', upd);
  for (const k of ['name', 'phone']) form.elements[k].addEventListener('blur', () => { if (form.elements[k].value) touched[k] = true; upd(); });
  $$('[data-pick]').forEach(a => a.addEventListener('click', () => { $('#s-' + a.dataset.pick).checked = true; if (!done.hidden) back(); upd(); }));
  const back = () => { done.hidden = true; form.hidden = false; };
  form.addEventListener('submit', e => {
    e.preventDefault(); const bad = Object.keys(ok).filter(k => !ok[k]()); bad.forEach(k => touched[k] = true); upd();
    if (bad.length) { bad.forEach(k => { box[k].classList.remove('shake'); void box[k].offsetWidth; box[k].classList.add('shake'); }); (bad[0] === 'service' ? service[0] : form.elements[bad[0]]).focus(); return; }
    const text = [m.msg, `${m.m_service}: ${m.names[service.value]}`, `${m.m_name}: ${name.value.trim()}`, `${m.m_phone}: ${phone.value.trim()}`, comment.value.trim() && `${m.m_comment}: ${comment.value.trim()}`].filter(Boolean).join('\n');
    $('pre', done).textContent = text; $('#tg').href = `https://t.me/${form.dataset.tel}?text=${encodeURIComponent(text)}`; $('[data-copy]', done).dataset.copy = text;
    form.hidden = true; done.hidden = false; done.focus({ preventScroll: true }); if (done.getBoundingClientRect().top < 90) done.scrollIntoView({ block: 'center' }); burst($('.tick'), 42);
  });
  $('#edit').addEventListener('click', () => { back(); name.focus(); });
  upd();
}
})();

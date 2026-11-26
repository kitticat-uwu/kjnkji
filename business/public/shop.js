// Интернет-магазин для покупателей: каталог, корзина, оформление и отслеживание заказа.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('ru-RU');
const state = { info: { currency: 'сум', business_name: 'Магазин' }, products: [], cat: '', q: '', cart: loadCart() };
const money = (v) => `${nf.format(Math.round(Number(v) || 0))} ${state.info.currency}`;

function loadCart() { try { return JSON.parse(localStorage.getItem('shop-cart') || '{}'); } catch { return {}; } }
function saveCart() { try { localStorage.setItem('shop-cart', JSON.stringify(state.cart)); } catch { /* приватный режим */ } }

async function api(path, body) {
  const res = await fetch('/api/shop' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Не удалось связаться с магазином');
  return data;
}

let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

// Заглушка вместо фото: цвет по названию + инициалы
function placeholder(p) {
  let h = 0; for (const ch of p.name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const initials = p.name.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w[0])).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return `<div class="ph" style="background:linear-gradient(135deg,hsl(${h} 38% 90%),hsl(${(h + 30) % 360} 42% 80%));color:hsl(${h} 35% 30%)">${esc(initials)}</div>`;
}
const pic = (p) => (p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : placeholder(p));
const cartCount = () => Object.values(state.cart).reduce((s, n) => s + n, 0);
const byId = (id) => state.products.find((p) => p.id === Number(id));

function stockLabel(p) {
  if (p.available <= 0) return '<span class="stock out">Нет в наличии</span>';
  if (p.available <= 3) return `<span class="stock low">Осталось ${nf.format(p.available)} ${esc(p.unit)}</span>`;
  return '<span class="stock in">В наличии</span>';
}

function setQty(id, n) {
  const p = byId(id); if (!p) return;
  const q = Math.max(0, Math.min(n, p.available));
  if (n > p.available) toast(`В наличии только ${p.available} ${p.unit}`, true);
  if (q) state.cart[id] = q; else delete state.cart[id];
  saveCart(); updateCartBadge();
}
function updateCartBadge() {
  const n = cartCount(); const b = $('#cart-count');
  b.hidden = !n; b.textContent = n;
}

// ---------- Каталог ----------
function renderCatalog() {
  const i = state.info;
  const cats = [...new Set(state.products.map((p) => p.category).filter(Boolean))];
  const q = state.q.toLowerCase();
  const list = state.products.filter((p) => (!state.cat || p.category === state.cat) && (!q || (p.name + ' ' + p.category + ' ' + (p.description || '')).toLowerCase().includes(q)));
  $('#page').innerHTML = `
    ${!i.enabled ? '<div class="note" style="margin-top:20px">Магазин временно не принимает онлайн-заказы. Позвоните нам, чтобы заказать.</div>' : ''}
    <section class="hero">
      <div><h1>${esc(i.business_name)}</h1>${i.about ? `<p>${esc(i.about)}</p>` : '<p>Закажите онлайн — заберите в магазине или получите доставкой.</p>'}</div>
      <div class="hero-facts">
        ${i.delivery_enabled ? `<div class="fact"><b>Доставка</b>${i.delivery_price ? money(i.delivery_price) : 'бесплатно'}${i.free_delivery_from ? `, бесплатно от ${money(i.free_delivery_from)}` : ''}</div>` : ''}
        ${i.address ? `<div class="fact"><b>Самовывоз</b>${esc(i.address)}</div>` : ''}
        ${i.phone || i.hours ? `<div class="fact"><b>Связь</b>${esc(i.phone)}${i.phone && i.hours ? ' · ' : ''}${esc(i.hours)}</div>` : ''}
      </div>
    </section>
    ${cats.length > 1 ? `<div class="chips"><button class="chip ${state.cat ? '' : 'on'}" data-cat="">Все товары</button>${cats.map((c) => `<button class="chip ${c === state.cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="grid">${list.length ? list.map(cardHtml).join('') : '<div class="empty" style="grid-column:1/-1">Ничего не найдено</div>'}</div>`;
  $$('[data-cat]').forEach((b) => (b.onclick = () => { state.cat = b.dataset.cat; renderCatalog(); }));
  bindCards($('#page'));
}

function cardHtml(p) {
  const inCart = state.cart[p.id] || 0;
  return `<article class="card" data-id="${p.id}">
    <div class="img" data-open="${p.id}">${pic(p)}</div>
    <div class="body">
      <div class="cat">${esc(p.category)}</div>
      <div class="name" data-open="${p.id}">${esc(p.name)}</div>
      ${stockLabel(p)}
      <div class="price">${money(p.price)}</div>
      ${buyControl(p, inCart)}
    </div></article>`;
}
function buyControl(p, inCart) {
  if (inCart) return `<div class="stepper"><button data-dec="${p.id}" aria-label="Меньше">−</button><span>${inCart}</span><button data-inc="${p.id}" aria-label="Больше">+</button></div>`;
  return `<button class="add" data-add="${p.id}" ${p.available <= 0 || !state.info.enabled ? 'disabled' : ''}>${p.available <= 0 ? 'Нет в наличии' : 'В корзину'}</button>`;
}
function bindCards(root) {
  $$('[data-add]', root).forEach((b) => (b.onclick = () => { setQty(b.dataset.add, 1); refreshCard(b.dataset.add); toast('Добавлено в корзину'); }));
  $$('[data-inc]', root).forEach((b) => (b.onclick = () => { setQty(b.dataset.inc, (state.cart[b.dataset.inc] || 0) + 1); refreshCard(b.dataset.inc); }));
  $$('[data-dec]', root).forEach((b) => (b.onclick = () => { setQty(b.dataset.dec, (state.cart[b.dataset.dec] || 0) - 1); refreshCard(b.dataset.dec); }));
  $$('[data-open]', root).forEach((el) => (el.onclick = () => openProduct(el.dataset.open)));
}
function refreshCard(id) {
  const el = $(`.card[data-id="${id}"]`);
  if (el) { el.outerHTML = cardHtml(byId(id)); bindCards($(`.card[data-id="${id}"]`).parentElement); }
  const m = $('#modal-buy'); if (m && !$('#modal').hidden) { m.innerHTML = buyControl(byId(id), state.cart[id] || 0); bindCards(m); }
}

function openProduct(id) {
  const p = byId(id);
  const m = $('#modal'); m.hidden = false;
  $('#modal-body').innerHTML = `
    <div class="img">${pic(p)}</div>
    <div class="info">
      <button class="x" data-close aria-label="Закрыть">×</button>
      <div class="cat" style="color:var(--muted);font-size:13px">${esc(p.category)}</div>
      <h2>${esc(p.name)}</h2>
      ${stockLabel(p)}
      <div style="font-size:24px;font-weight:700">${money(p.price)}</div>
      ${p.description ? `<p style="margin:0;color:var(--muted)">${esc(p.description)}</p>` : ''}
      <div id="modal-buy" style="margin-top:auto">${buyControl(p, state.cart[p.id] || 0)}</div>
    </div>`;
  bindCards($('#modal-buy'));
}
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) $('#modal').hidden = true; });

// ---------- Корзина и оформление ----------
const drawer = $('#drawer');
$('#cart-btn').onclick = () => openCart();
drawer.addEventListener('click', (e) => { if (e.target === drawer || e.target.closest('[data-close]')) closeDrawer(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); $('#modal').hidden = true; } });
function closeDrawer() { drawer.hidden = true; if (!location.hash.startsWith('#/track')) renderCatalog(); }

function cartLines() {
  return Object.entries(state.cart).map(([id, qty]) => ({ p: byId(id), qty })).filter((l) => l.p);
}
function totals(delivery) {
  const items = cartLines().reduce((s, l) => s + l.qty * l.p.price, 0);
  const i = state.info;
  const del = delivery === 'delivery' ? (i.free_delivery_from && items >= i.free_delivery_from ? 0 : i.delivery_price) : 0;
  return { items, del, total: items + del };
}

function openCart() {
  drawer.hidden = false; $('#drawer-title').textContent = 'Корзина';
  const lines = cartLines();
  const body = $('#drawer-body');
  if (!lines.length) { body.innerHTML = '<div class="empty">Корзина пуста.<br>Добавьте товары из каталога.</div>'; return; }
  const t = totals('pickup');
  body.innerHTML = `
    ${lines.map(({ p, qty }) => `<div class="line"><div class="thumb">${pic(p)}</div>
      <div><div style="font-weight:600">${esc(p.name)}</div><div style="color:var(--muted);font-size:13.5px">${money(p.price)} × ${qty}</div>
        <div class="stepper"><button data-cdec="${p.id}" aria-label="Меньше">−</button><span>${qty}</span><button data-cinc="${p.id}" aria-label="Больше">+</button></div></div>
      <b>${money(p.price * qty)}</b></div>`).join('')}
    <div style="margin:14px 0">
      <div class="sum-row total"><span>Товары</span><span>${money(t.items)}</span></div>
      ${state.info.delivery_enabled && state.info.free_delivery_from && t.items < state.info.free_delivery_from ? `<div class="note" style="margin-top:8px">До бесплатной доставки: ${money(state.info.free_delivery_from - t.items)}</div>` : ''}
    </div>
    <button class="primary" id="to-checkout" ${state.info.enabled ? '' : 'disabled'}>Оформить заказ</button>`;
  $$('[data-cinc]', body).forEach((b) => (b.onclick = () => { setQty(b.dataset.cinc, state.cart[b.dataset.cinc] + 1); openCart(); }));
  $$('[data-cdec]', body).forEach((b) => (b.onclick = () => { setQty(b.dataset.cdec, state.cart[b.dataset.cdec] - 1); openCart(); }));
  $('#to-checkout').onclick = checkout;
}

function checkout() {
  $('#drawer-title').textContent = 'Оформление заказа';
  const i = state.info;
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('shop-buyer') || '{}'); } catch { /* нет данных */ }
  const body = $('#drawer-body');
  body.innerHTML = `
    <form class="form" id="co">
      <label>Ваше имя*<input name="name" required autocomplete="name" value="${esc(saved.name)}"></label>
      <label>Телефон*<input name="phone" type="tel" required autocomplete="tel" placeholder="+998 __ ___-__-__" value="${esc(saved.phone)}"></label>
      <div class="radio-cards">
        <label><input type="radio" name="delivery" value="pickup" checked><span>Самовывоз<small>${esc(i.address || 'из магазина')}</small></span></label>
        ${i.delivery_enabled ? `<label><input type="radio" name="delivery" value="delivery"><span>Доставка<small>${i.delivery_price ? money(i.delivery_price) : 'бесплатно'}${i.free_delivery_from ? `, от ${money(i.free_delivery_from)} — бесплатно` : ''}</small></span></label>` : ''}
      </div>
      <label id="addr" hidden>Адрес доставки*<textarea name="address" rows="2" autocomplete="street-address">${esc(saved.address)}</textarea></label>
      <div><div style="font-size:13px;color:var(--muted);margin-bottom:5px">Оплата при получении</div>
      <div class="radio-cards">
        <label><input type="radio" name="payment" value="cash" checked><span>Наличными</span></label>
        <label><input type="radio" name="payment" value="card"><span>Картой (Uzcard / Humo)</span></label>
        <label><input type="radio" name="payment" value="transfer"><span>Переводом (Click / Payme)</span></label>
      </div></div>
      <label>Комментарий<textarea name="comment" rows="2" placeholder="Удобное время, подъезд, пожелания"></textarea></label>
      <div id="sums"></div>
      <button class="primary" id="place">Подтвердить заказ</button>
      <button type="button" class="ghost" id="back">← Вернуться в корзину</button>
      <p style="font-size:12.5px;color:var(--muted);margin:0">Мы позвоним, чтобы подтвердить заказ. Оплата при получении.</p>
    </form>`;
  const form = $('#co');
  const sums = () => {
    const d = form.delivery.value; const t = totals(d);
    $('#addr').hidden = d !== 'delivery';
    $('#sums').innerHTML = `<div class="sum-row"><span>Товары</span><span>${money(t.items)}</span></div>
      ${d === 'delivery' ? `<div class="sum-row"><span>Доставка</span><span>${t.del ? money(t.del) : 'бесплатно'}</span></div>` : ''}
      <div class="sum-row total"><span>К оплате</span><span>${money(t.total)}</span></div>`;
  };
  $$('[name=delivery]', form).forEach((r) => (r.onchange = sums));
  $('#back').onclick = openCart;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    data.items = cartLines().map((l) => ({ product_id: l.p.id, qty: l.qty }));
    $('#place').disabled = true;
    try {
      const r = await api('/orders', data);
      try { localStorage.setItem('shop-buyer', JSON.stringify({ name: data.name, phone: data.phone, address: data.address })); } catch { /* ignore */ }
      state.cart = {}; saveCart(); updateCartBadge();
      body.innerHTML = `<div class="success"><div class="big">✓</div><h2>Заказ принят!</h2>
        <p>Номер вашего заказа:</p><div class="code">${esc(r.code)}</div>
        <p>Сумма: <b>${money(r.total)}</b>. Мы скоро позвоним по номеру ${esc(data.phone)}, чтобы подтвердить заказ.</p>
        <p style="color:var(--muted);font-size:14px">Статус можно посмотреть в разделе «Мой заказ» по номеру заказа и телефону.</p>
        <button class="primary" id="go-track">Отследить заказ</button></div>`;
      $('#go-track').onclick = () => { drawer.hidden = true; location.hash = `#/track/${r.code}`; };
      loadProducts();
    } catch (err) { toast(err.message, true); $('#place').disabled = false; }
  };
  sums();
}

// ---------- Отслеживание ----------
const STEPS = [['new', 'Заказ получен'], ['confirmed', 'Подтверждён'], ['ready', 'Собран'], ['shipped', 'Передан в доставку'], ['done', 'Получен']];
function renderTrack(code = '') {
  let phone = ''; try { phone = JSON.parse(localStorage.getItem('shop-buyer') || '{}').phone || ''; } catch { /* ignore */ }
  $('#page').innerHTML = `<div class="track"><div class="panel">
    <h2>Где мой заказ?</h2>
    <form class="form" id="tr" style="margin-top:14px">
      <label>Номер заказа<input name="code" required value="${esc(code)}" placeholder="Например, K7M2QX" style="text-transform:uppercase"></label>
      <label>Телефон, указанный в заказе<input name="phone" type="tel" required value="${esc(phone)}"></label>
      <button class="primary">Проверить</button>
    </form><div id="tr-res"></div></div>
    <p style="text-align:center"><a href="#/">← Вернуться в каталог</a></p></div>`;
  const form = $('#tr');
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const o = await api('/track', Object.fromEntries(new FormData(form).entries()));
      const steps = o.delivery === 'pickup' ? STEPS.filter(([s]) => s !== 'shipped') : STEPS;
      const idx = steps.findIndex(([s]) => s === o.status);
      $('#tr-res').innerHTML = `<hr style="border:none;border-top:1px solid var(--border);margin:18px 0">
        <h3>Заказ ${esc(o.code)} · ${money(o.total)}</h3>
        ${o.status === 'cancelled' ? '<p class="note" style="margin-top:12px">Заказ отменён. Если это ошибка, позвоните нам.</p>' : `<ol class="steps">${steps.map(([s, label], i) => `<li class="${i <= idx ? 'done' : ''} ${i === idx ? 'current' : ''}"><span>${label}</span></li>`).join('')}</ol>`}
        ${o.items.map((it) => `<div class="sum-row"><span>${esc(it.name)} × ${nf.format(it.qty)}</span><span>${money(it.qty * it.price)}</span></div>`).join('')}
        ${o.delivery_price ? `<div class="sum-row"><span>Доставка</span><span>${money(o.delivery_price)}</span></div>` : ''}`;
    } catch (err) { $('#tr-res').innerHTML = `<p class="note" style="margin-top:14px">${esc(err.message)}</p>`; }
  };
  if (code && phone) form.requestSubmit();
}

// ---------- Запуск ----------
async function loadProducts() { state.products = await api('/products'); }
function route() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'track') renderTrack(arg || ''); else renderCatalog();
  window.scrollTo(0, 0);
}
let searchTimer;
$('#search').oninput = (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.q = e.target.value.trim(); if (location.hash.startsWith('#/track')) location.hash = '#/'; else renderCatalog(); }, 200);
};
window.addEventListener('hashchange', route);

(async () => {
  try {
    [state.info] = await Promise.all([api('/info'), loadProducts()]);
    $('#shop-name').textContent = state.info.business_name;
    document.title = `${state.info.business_name} — интернет-магазин`;
    $('#foot').innerHTML = `<div><b style="color:var(--text)">${esc(state.info.business_name)}</b><br>${esc(state.info.address)}</div><div>${esc(state.info.phone)}<br>${esc(state.info.hours)}</div>`;
    // Убираем из корзины то, чего больше нет
    for (const id of Object.keys(state.cart)) { const p = byId(id); if (!p || p.available <= 0) delete state.cart[id]; else state.cart[id] = Math.min(state.cart[id], p.available); }
    saveCart(); updateCartBadge(); route();
  } catch (e) {
    $('#page').innerHTML = `<div class="empty">Магазин сейчас недоступен. Попробуйте позже.<br><small>${esc(e.message)}</small></div>`;
  }
})();

// Клиентская часть: одностраничное приложение без фреймворков.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const view = $('#view');
const state = { settings: { currency: '₽', business_name: 'Мой бизнес' }, cart: [], posCustomer: '', dashDays: 30 };

// ---------- Утилиты ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const money = (v) => `${nf.format(Math.round(Number(v || 0)))} ${state.settings.currency}`;
const qty = (v) => nf.format(Number(v || 0));
const date = (s) => (s ? new Date(s.replace(' ', 'T')).toLocaleDateString('ru-RU') : '—');
const dateTime = (s) => (s ? new Date(s.replace(' ', 'T')).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const today = () => new Date().toISOString().slice(0, 10);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`; el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3500);
}
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'error'); } };

// ---------- Модальное окно ----------
const modal = $('#modal');
function openModal(title, html, { wide = false } = {}) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('.modal', modal).classList.toggle('wide', wide);
  modal.hidden = false;
  setTimeout(() => $('input, select, textarea', modal)?.focus(), 30);
  return $('#modal-body');
}
const closeModal = () => { modal.hidden = true; $('#modal-body').innerHTML = ''; };
modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });
const formData = (form) => Object.fromEntries(new FormData(form).entries());

function confirmDialog(text) {
  return new Promise((resolve) => {
    const body = openModal('Подтверждение', `<p>${esc(text)}</p><div class="form-actions"><button data-no>Отмена</button><button class="primary" data-yes>Да</button></div>`);
    $('[data-yes]', body).onclick = () => { closeModal(); resolve(true); };
    $('[data-no]', body).onclick = () => { closeModal(); resolve(false); };
  });
}

const statusPill = {
  new: '<span class="pill accent">Новый</span>',
  ordered: '<span class="pill warn">Заказан у поставщика</span>',
  done: '<span class="pill ok">Выдан</span>',
  cancelled: '<span class="pill">Отменён</span>',
};
const paymentName = { cash: 'Наличные', card: 'Карта', transfer: 'Перевод' };
const movementName = { in: 'Приход', out: 'Списание', sale: 'Продажа', return: 'Возврат', adjust: 'Инвентаризация' };

// ---------- Навигация ----------
const routes = { dashboard: renderDashboard, pos: renderPos, sales: renderSales, products: renderProducts, customers: renderCustomers, preorders: renderPreorders, settings: renderSettings };
async function router() {
  const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
  const route = routes[name] ? name : 'dashboard';
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
  try { await routes[route](id); } catch (e) { view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
  refreshBadges();
}
window.addEventListener('hashchange', router);

async function refreshBadges() {
  try {
    const [low, pre] = await Promise.all([api('/products?low=1'), api('/preorders?status=active')]);
    const set = (el, n, title) => { el.hidden = !n; el.textContent = n; el.title = title; };
    set($('#low-badge'), low.length, 'Товары с низким остатком');
    set($('#pre-badge'), pre.length, 'Активные предзаказы');
  } catch { /* не критично */ }
}

// ---------- Дашборд ----------
function changeTag(v, label) {
  if (v === null || v === undefined) return `<div class="sub">${label}: нет данных</div>`;
  const cls = v >= 0 ? 'up' : 'down';
  return `<div class="sub"><span class="${cls}">${v >= 0 ? '▲' : '▼'} ${nf.format(Math.abs(v))}%</span> ${label}</div>`;
}

function barChart(series) {
  const W = 760, H = 240, pl = 56, pr = 10, pt = 10, pb = 26;
  const max = Math.max(1, ...series.map((d) => d.revenue));
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const iw = W - pl - pr, ih = H - pt - pb;
  const bw = iw / series.length;
  const y = (v) => pt + ih - (v / top) * ih;
  let s = '';
  for (let v = 0; v <= top + 1e-9; v += step) {
    s += `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${shortNum(v)}</text>`;
  }
  const labelEvery = Math.ceil(series.length / 8);
  series.forEach((d, i) => {
    const x = pl + i * bw;
    const h = (d.revenue / top) * ih;
    s += `<rect class="bar" x="${x + bw * 0.15}" y="${pt + ih - h}" width="${Math.max(1, bw * 0.7)}" height="${h}" rx="2"><title>${date(d.day)}: ${money(d.revenue)}, прибыль ${money(d.profit)}, продаж: ${d.count}</title></rect>`;
    if (i % labelEvery === 0) s += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${d.day.slice(8, 10)}.${d.day.slice(5, 7)}</text>`;
  });
  const pts = series.map((d, i) => `${pl + i * bw + bw / 2},${y(Math.max(0, d.profit))}`).join(' ');
  s += `<polyline class="line" points="${pts}"/>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Выручка по дням">${s}</svg>`;
}
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw) || p * 10;
}
const shortNum = (v) => (v >= 1e6 ? `${nf.format(v / 1e6)} млн` : v >= 1e3 ? `${nf.format(v / 1e3)} тыс` : nf.format(v));

async function renderDashboard() {
  const d = await api(`/dashboard?days=${state.dashDays}`);
  const k = d.kpi;
  const maxTop = Math.max(1, ...d.top_products.map((p) => p.revenue));
  const maxCat = Math.max(1, ...d.by_category.map((c) => c.revenue));
  view.innerHTML = `
    <div class="page-head">
      <h1>Дашборд</h1>
      <div class="segmented" id="days">${[7, 30, 90, 365].map((n) => `<button data-d="${n}" class="${n === state.dashDays ? 'on' : ''}">${n === 365 ? 'Год' : n + ' дн.'}</button>`).join('')}</div>
    </div>
    ${d.low_stock.length ? `<div class="alert">⚠ Низкий остаток у ${d.low_stock.length} ${plural(d.low_stock.length, 'товара', 'товаров', 'товаров')}: ${d.low_stock.slice(0, 4).map((p) => esc(p.name)).join(', ')}${d.low_stock.length > 4 ? '…' : ''}. <a href="#/products">Открыть склад</a></div>` : ''}
    <div class="grid kpis">
      <div class="card kpi"><div class="label">Выручка за ${d.days} дн.</div><div class="value">${money(k.revenue)}</div>${changeTag(k.revenue_change, 'к прошлому периоду')}</div>
      <div class="card kpi"><div class="label">Прибыль</div><div class="value">${money(k.profit)}</div><div class="sub">Маржа ${nf.format(k.margin)}%</div></div>
      <div class="card kpi"><div class="label">Продаж</div><div class="value">${k.count}</div>${changeTag(k.count_change, 'к прошлому периоду')}</div>
      <div class="card kpi"><div class="label">Средний чек</div><div class="value">${money(k.avg_check)}</div><div class="sub">Сегодня: ${money(k.today_revenue)} (${k.today_count})</div></div>
      <div class="card kpi"><div class="label">Склад по закупке</div><div class="value">${money(k.stock_cost)}</div><div class="sub">По ценам продажи: ${money(k.stock_retail)}</div></div>
    </div>
    <div class="grid two">
      <div class="card">
        <div class="page-head" style="margin-bottom:6px"><h2 style="margin:0">Выручка по дням</h2><div class="legend"><span><i style="background:var(--accent)"></i>Выручка</span><span><i style="background:var(--warn)"></i>Прибыль</span></div></div>
        ${barChart(d.series)}
      </div>
      <div class="card">
        <h2>Продажи по категориям</h2>
        ${d.by_category.length ? d.by_category.map((c) => `<div class="hbar"><span>${esc(c.category)}</span><span class="num small">${money(c.revenue)}</span><div class="track"><div class="fill" style="width:${(c.revenue / maxCat) * 100}%"></div></div></div>`).join('') : '<div class="empty">Нет продаж</div>'}
      </div>
    </div>
    <div class="grid halves" style="margin-top:14px">
      <div class="card">
        <h2>Топ товаров</h2>
        ${d.top_products.length ? d.top_products.map((p) => `<div class="hbar"><span>${esc(p.name)} <span class="muted small">× ${qty(p.qty)}</span></span><span class="num small">${money(p.revenue)}</span><div class="track"><div class="fill" style="width:${(p.revenue / maxTop) * 100}%"></div></div></div>`).join('') : '<div class="empty">Нет продаж</div>'}
      </div>
      <div class="card">
        <h2>Активные предзаказы</h2>
        ${d.active_preorders.length ? d.active_preorders.slice(0, 6).map((o) => `
          <div class="list-item"><div><div>${esc(o.product_name)} × ${qty(o.qty)}</div><div class="muted small">${esc(o.customer_name || '—')} · до ${date(o.due_date)}</div></div>
          <div>${o.overdue ? '<span class="pill danger">Просрочен</span>' : ''} ${o.can_fulfill ? '<span class="pill ok">Можно выдать</span>' : statusPill[o.status]}</div></div>`).join('') : '<div class="empty">Нет активных предзаказов</div>'}
        <div style="margin-top:8px"><a href="#/preorders">Все предзаказы →</a></div>
      </div>
      <div class="card">
        <h2>Лучшие клиенты</h2>
        ${d.top_customers.length ? d.top_customers.map((c) => `<div class="list-item"><a href="#/customers/${c.id}">${esc(c.name)}</a><span class="num">${money(c.revenue)} <span class="muted small">(${c.count})</span></span></div>`).join('') : '<div class="empty">Нет продаж клиентам</div>'}
      </div>
      <div class="card">
        <h2>Без продаж за период</h2>
        <p class="muted small" style="margin-top:-6px">Товары на складе, которые не продавались ${d.days} дн. Стоит подумать об акции.</p>
        ${d.slow_movers.length ? d.slow_movers.map((p) => `<div class="list-item"><span>${esc(p.name)}</span><span class="num muted small">${qty(p.stock)} ${esc(p.unit)} · ${money(p.stock * p.cost)}</span></div>`).join('') : '<div class="empty">Все товары продавались</div>'}
      </div>
    </div>`;
  $$('#days button').forEach((b) => (b.onclick = () => { state.dashDays = Number(b.dataset.d); renderDashboard(); }));
}
const plural = (n, one, few, many) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many; };

// ---------- Товары и склад ----------
async function renderProducts(id) {
  view.innerHTML = `
    <div class="page-head">
      <h1>Товары и склад</h1>
      <div class="toolbar">
        <input class="search" id="q" placeholder="Поиск: название, артикул, категория">
        <label class="small muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="low" style="width:auto"> Только низкий остаток</label>
        <a class="btn" href="/api/export/products.csv">Экспорт CSV</a>
        <button class="primary" id="add">+ Товар</button>
      </div>
    </div>
    <div class="table-wrap" id="list"></div>`;
  const load = guard(async () => {
    const rows = await api(`/products?q=${encodeURIComponent($('#q').value)}&low=${$('#low').checked ? 1 : ''}`);
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>Артикул</th><th>Название</th><th>Категория</th><th class="num">Цена</th><th class="num">Закупка</th><th class="num">Остаток</th><th class="num">Мин.</th><th class="num">В предзаказах</th><th></th></tr></thead><tbody>
      ${rows.map((p) => `<tr class="clickable" data-id="${p.id}">
        <td class="muted">${esc(p.sku)}</td><td>${esc(p.name)}</td><td>${esc(p.category)}</td>
        <td class="num">${money(p.price)}</td><td class="num muted">${money(p.cost)}</td>
        <td class="num">${p.stock <= 0 ? '<span class="pill danger">Нет</span>' : p.stock <= p.min_stock ? `<span class="pill warn">${qty(p.stock)} ${esc(p.unit)}</span>` : `${qty(p.stock)} ${esc(p.unit)}`}</td>
        <td class="num muted">${qty(p.min_stock)}</td><td class="num">${p.reserved ? qty(p.reserved) : '<span class="muted">—</span>'}</td>
        <td class="num"><button class="sm" data-stock="${p.id}">Приход / списание</button></td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">Товаров не найдено</div>';
    $$('tr[data-id]').forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest('button')) productCard(Number(tr.dataset.id), load); }));
    $$('[data-stock]').forEach((b) => (b.onclick = () => stockDialog(Number(b.dataset.stock), load)));
  });
  $('#q').oninput = debounce(load, 250);
  $('#low').onchange = load;
  $('#add').onclick = () => productForm(null, load);
  await load();
  if (id) productCard(Number(id), load);
}

function productForm(p, onSaved) {
  p = p || { unit: 'шт', price: '', cost: '', stock: '', min_stock: '' };
  const body = openModal(p.id ? 'Редактировать товар' : 'Новый товар', `
    <form class="form">
      <label class="full">Название*<input name="name" required value="${esc(p.name)}"></label>
      <label>Артикул<input name="sku" value="${esc(p.sku)}"></label>
      <label>Категория<input name="category" value="${esc(p.category)}" list="cats"></label>
      <label>Цена продажи<input name="price" type="number" step="0.01" min="0" value="${esc(p.price)}"></label>
      <label>Закупочная цена<input name="cost" type="number" step="0.01" min="0" value="${esc(p.cost)}"></label>
      ${p.id ? '' : `<label>Начальный остаток<input name="stock" type="number" step="any" min="0" value=""></label>`}
      <label>Мин. остаток (уведомление)<input name="min_stock" type="number" step="any" min="0" value="${esc(p.min_stock)}"></label>
      <label>Единица измерения<input name="unit" value="${esc(p.unit)}"></label>
      <datalist id="cats"></datalist>
      <div class="full form-actions">${p.id ? '<button type="button" class="danger" data-del style="margin-right:auto">Удалить</button>' : ''}<button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  api('/products').then((rows) => { $('#cats', body) && ($('#cats', body).innerHTML = [...new Set(rows.map((r) => r.category).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('')); }).catch(() => {});
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    if (p.id) await api(`/products/${p.id}`, { method: 'PUT', body: data }); else await api('/products', { method: 'POST', body: data });
    closeModal(); toast('Товар сохранён'); onSaved?.();
  });
  $('[data-del]', body)?.addEventListener('click', guard(async () => {
    if (!(await confirmDialog(`Удалить «${p.name}»? Если товар уже продавался, он будет перенесён в архив.`))) return;
    const r = await api(`/products/${p.id}`, { method: 'DELETE' });
    toast(r.archived ? 'Товар перенесён в архив' : 'Товар удалён'); onSaved?.();
  }));
}

async function stockDialog(id, onSaved) {
  const p = await api(`/products/${id}`);
  const body = openModal(`Склад: ${p.name}`, `
    <p class="muted" style="margin-top:0">Текущий остаток: <b>${qty(p.stock)} ${esc(p.unit)}</b></p>
    <form class="form">
      <label class="full">Операция<select name="type">
        <option value="in">Приход (поставка)</option><option value="out">Списание (брак, потеря)</option><option value="adjust">Инвентаризация (указать фактический остаток)</option>
      </select></label>
      <label><span id="qty-label">Количество</span><input name="qty" type="number" step="any" min="0" required></label>
      <label id="cost-wrap">Закупочная цена (если изменилась)<input name="cost" type="number" step="0.01" min="0" placeholder="${esc(p.cost)}"></label>
      <label class="full">Комментарий<input name="note" placeholder="Поставщик, номер накладной, причина списания…"></label>
      <div class="full form-actions"><button type="button" data-close>Отмена</button><button class="primary">Провести</button></div>
    </form>`);
  const type = $('[name=type]', body);
  type.onchange = () => { $('#qty-label', body).textContent = type.value === 'adjust' ? 'Фактический остаток' : 'Количество'; $('#cost-wrap', body).hidden = type.value !== 'in'; };
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    await api(`/products/${id}/stock`, { method: 'POST', body: formData(e.target) });
    closeModal(); toast('Операция проведена'); onSaved?.();
  });
}

async function productCard(id, onChanged) {
  const p = await api(`/products/${id}`);
  const body = openModal(p.name, `
    <div class="grid kpis" style="grid-template-columns:repeat(4,1fr)">
      <div class="kpi"><div class="label">Остаток</div><div class="value">${qty(p.stock)} <span class="small muted">${esc(p.unit)}</span></div></div>
      <div class="kpi"><div class="label">Цена</div><div class="value">${money(p.price)}</div></div>
      <div class="kpi"><div class="label">Закупка</div><div class="value">${money(p.cost)}</div></div>
      <div class="kpi"><div class="label">Наценка</div><div class="value">${p.cost ? nf.format(Math.round(((p.price - p.cost) / p.cost) * 100)) + '%' : '—'}</div></div>
    </div>
    <div class="toolbar" style="margin-bottom:12px"><button data-edit>Редактировать</button><button data-stock>Приход / списание</button></div>
    <h2>Движение товара</h2>
    <div class="table-wrap" style="max-height:320px;overflow:auto">${p.movements.length ? `<table><thead><tr><th>Дата</th><th>Операция</th><th class="num">Кол-во</th><th>Комментарий</th></tr></thead><tbody>
      ${p.movements.map((m) => `<tr><td class="small">${dateTime(m.created_at)}</td><td>${movementName[m.type]}</td><td class="num ${m.qty > 0 ? 'up' : 'down'}">${m.qty > 0 ? '+' : ''}${qty(m.qty)}</td><td class="muted small">${esc(m.note)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Движений нет</div>'}</div>`, { wide: true });
  $('[data-edit]', body).onclick = () => productForm(p, onChanged);
  $('[data-stock]', body).onclick = () => stockDialog(id, onChanged);
}

// ---------- Клиенты ----------
async function renderCustomers(id) {
  view.innerHTML = `
    <div class="page-head"><h1>Клиенты</h1>
      <div class="toolbar"><input class="search" id="q" placeholder="Поиск: имя, телефон, email"><a class="btn" href="/api/export/customers.csv">Экспорт CSV</a><button class="primary" id="add">+ Клиент</button></div>
    </div>
    <div class="table-wrap" id="list"></div>`;
  const load = guard(async () => {
    const rows = await api(`/customers?q=${encodeURIComponent($('#q').value)}`);
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>Имя</th><th>Телефон</th><th>Email</th><th class="num">Покупок</th><th class="num">Сумма</th><th>Последняя покупка</th><th>Заметки</th></tr></thead><tbody>
      ${rows.map((c) => `<tr class="clickable" data-id="${c.id}"><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td class="num">${c.sales_count}</td><td class="num">${money(c.total_spent)}</td><td>${date(c.last_purchase)}</td><td class="muted small">${esc(c.notes)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Клиентов не найдено</div>';
    $$('tr[data-id]').forEach((tr) => (tr.onclick = () => customerCard(Number(tr.dataset.id), load)));
  });
  $('#q').oninput = debounce(load, 250);
  $('#add').onclick = () => customerForm(null, load);
  await load();
  if (id) customerCard(Number(id), load);
}

function customerForm(c, onSaved) {
  c = c || {};
  const body = openModal(c.id ? 'Редактировать клиента' : 'Новый клиент', `
    <form class="form">
      <label class="full">Имя*<input name="name" required value="${esc(c.name)}"></label>
      <label>Телефон<input name="phone" type="tel" value="${esc(c.phone)}"></label>
      <label>Email<input name="email" type="email" value="${esc(c.email)}"></label>
      <label class="full">Заметки<textarea name="notes" rows="3">${esc(c.notes)}</textarea></label>
      <div class="full form-actions">${c.id ? '<button type="button" class="danger" data-del style="margin-right:auto">Удалить</button>' : ''}<button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    const saved = c.id ? await api(`/customers/${c.id}`, { method: 'PUT', body: data }) : await api('/customers', { method: 'POST', body: data });
    closeModal(); toast('Клиент сохранён'); onSaved?.(saved);
  });
  $('[data-del]', body)?.addEventListener('click', guard(async () => {
    if (!(await confirmDialog(`Удалить клиента «${c.name}»? Его продажи останутся в истории без привязки к клиенту.`))) return;
    await api(`/customers/${c.id}`, { method: 'DELETE' });
    toast('Клиент удалён'); onSaved?.();
  }));
}

async function customerCard(id, onChanged) {
  const c = await api(`/customers/${id}`);
  const done = c.sales.filter((s) => s.status === 'done');
  const total = done.reduce((s, x) => s + x.total, 0);
  const body = openModal(c.name, `
    <p class="muted" style="margin-top:0">${esc(c.phone) || 'Телефон не указан'}${c.email ? ' · ' + esc(c.email) : ''} · клиент с ${date(c.created_at)}</p>
    ${c.notes ? `<p>${esc(c.notes)}</p>` : ''}
    <div class="grid kpis" style="grid-template-columns:repeat(3,1fr)">
      <div class="kpi"><div class="label">Покупок</div><div class="value">${done.length}</div></div>
      <div class="kpi"><div class="label">Сумма покупок</div><div class="value">${money(total)}</div></div>
      <div class="kpi"><div class="label">Средний чек</div><div class="value">${money(done.length ? total / done.length : 0)}</div></div>
    </div>
    <div class="toolbar" style="margin-bottom:12px"><button data-edit>Редактировать</button><button data-sell>Новая продажа</button><button data-pre>Новый предзаказ</button></div>
    <h2>Предзаказы</h2>
    ${c.preorders.length ? c.preorders.map((o) => `<div class="list-item"><span>${esc(o.product_name)} × ${qty(o.qty)} <span class="muted small">до ${date(o.due_date)}</span></span>${statusPill[o.status]}</div>`).join('') : '<p class="muted">Нет</p>'}
    <h2 style="margin-top:14px">История покупок</h2>
    ${c.sales.length ? c.sales.map((s) => `<div class="list-item"><span>№${s.id} · ${dateTime(s.created_at)}</span><span>${s.status === 'cancelled' ? '<span class="pill">Отменена</span> ' : ''}<b>${money(s.total)}</b></span></div>`).join('') : '<p class="muted">Покупок пока нет</p>'}
  `, { wide: true });
  $('[data-edit]', body).onclick = () => customerForm(c, onChanged);
  $('[data-sell]', body).onclick = () => { closeModal(); state.posCustomer = String(id); location.hash = '#/pos'; };
  $('[data-pre]', body).onclick = () => preorderForm({ customer_id: id }, onChanged);
}

// ---------- Касса / новая продажа ----------
async function renderPos() {
  const [products, customers] = await Promise.all([api('/products'), api('/customers')]);
  view.innerHTML = `
    <div class="page-head"><h1>Новая продажа</h1><input class="search" id="q" placeholder="Найти товар"></div>
    <div class="pos">
      <div class="card"><div class="product-grid" id="tiles"></div></div>
      <div class="card">
        <h2>Чек</h2>
        <label class="small muted">Клиент
          <div style="display:flex;gap:6px;margin-top:4px">
            <select id="customer"><option value="">Без клиента</option>${customers.map((c) => `<option value="${c.id}">${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}</option>`).join('')}</select>
            <button id="new-customer" title="Новый клиент">+</button>
          </div>
        </label>
        <div id="cart" style="margin-top:10px"></div>
        <div class="form" style="margin-top:10px">
          <label>Скидка, ${esc(state.settings.currency)}<input id="discount" type="number" min="0" step="0.01" value="0"></label>
          <label>Оплата<select id="payment"><option value="card">Карта</option><option value="cash">Наличные</option><option value="transfer">Перевод</option></select></label>
          <label class="full">Комментарий<input id="note"></label>
        </div>
        <div class="cart-total"><span>Итого</span><span id="total">0</span></div>
        <button class="primary" id="checkout" style="width:100%;justify-content:center;padding:10px">Провести продажу</button>
      </div>
    </div>`;
  $('#customer').value = state.posCustomer;
  $('#customer').onchange = (e) => (state.posCustomer = e.target.value);
  $('#new-customer').onclick = () => customerForm(null, (c) => { if (c?.id) { state.posCustomer = String(c.id); renderPos(); } });

  const byId = new Map(products.map((p) => [p.id, p]));
  state.cart = state.cart.filter((l) => byId.has(l.product_id));
  const tiles = () => {
    const q = $('#q').value.toLowerCase();
    $('#tiles').innerHTML = products.filter((p) => (p.name + p.sku + p.category).toLowerCase().includes(q)).map((p) => `
      <button class="product-tile" data-id="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>
        <span class="name">${esc(p.name)}</span><span>${money(p.price)}</span>
        <span class="small ${p.stock <= p.min_stock ? 'down' : 'muted'}">${p.stock <= 0 ? 'Нет в наличии' : `В наличии: ${qty(p.stock)} ${esc(p.unit)}`}</span>
      </button>`).join('') || '<div class="empty">Ничего не найдено</div>';
    $$('.product-tile').forEach((b) => (b.onclick = () => {
      const p = byId.get(Number(b.dataset.id));
      const line = state.cart.find((l) => l.product_id === p.id);
      if (line) { if (line.qty < p.stock) line.qty++; else toast(`На складе только ${qty(p.stock)} ${p.unit}`, 'error'); } else state.cart.push({ product_id: p.id, qty: 1, price: p.price });
      cart();
    }));
  };
  const cart = () => {
    $('#cart').innerHTML = state.cart.length ? state.cart.map((l, i) => {
      const p = byId.get(l.product_id);
      return `<div class="cart-line"><span>${esc(p.name)}</span><input type="number" min="1" max="${p.stock}" step="any" value="${l.qty}" data-q="${i}" aria-label="Количество"><input type="number" min="0" step="0.01" value="${l.price}" data-p="${i}" aria-label="Цена"><button class="icon-btn" data-rm="${i}" aria-label="Убрать">×</button></div>`;
    }).join('') : '<div class="empty">Выберите товары слева</div>';
    $$('[data-q]').forEach((inp) => (inp.oninput = () => { state.cart[inp.dataset.q].qty = Number(inp.value); total(); }));
    $$('[data-p]').forEach((inp) => (inp.oninput = () => { state.cart[inp.dataset.p].price = Number(inp.value); total(); }));
    $$('[data-rm]').forEach((b) => (b.onclick = () => { state.cart.splice(Number(b.dataset.rm), 1); cart(); }));
    total();
  };
  const total = () => {
    const sub = state.cart.reduce((s, l) => s + l.qty * l.price, 0);
    $('#total').textContent = money(Math.max(0, sub - Number($('#discount').value || 0)));
    $('#checkout').disabled = !state.cart.length;
  };
  $('#discount').oninput = total;
  $('#q').oninput = tiles;
  $('#checkout').onclick = guard(async () => {
    const sale = await api('/sales', { method: 'POST', body: { customer_id: $('#customer').value || null, items: state.cart, discount: $('#discount').value, payment: $('#payment').value, note: $('#note').value } });
    state.cart = []; state.posCustomer = '';
    toast(`Продажа №${sale.id} на ${money(sale.total)} проведена`);
    renderPos(); refreshBadges();
  });
  tiles(); cart();
}

// ---------- Продажи ----------
async function renderSales() {
  const from = new Date(); from.setDate(from.getDate() - 29);
  view.innerHTML = `
    <div class="page-head"><h1>Продажи</h1>
      <div class="toolbar">
        <label class="small muted">с <input type="date" id="from" value="${from.toISOString().slice(0, 10)}" style="width:auto"></label>
        <label class="small muted">по <input type="date" id="to" value="${today()}" style="width:auto"></label>
        <a class="btn" href="/api/export/sales.csv">Экспорт CSV</a>
        <a class="btn primary" href="#/pos" style="background:var(--accent);color:#fff;border-color:var(--accent)">+ Продажа</a>
      </div>
    </div>
    <div class="grid kpis" id="sum"></div>
    <div class="table-wrap" id="list"></div>`;
  const load = guard(async () => {
    const rows = await api(`/sales?from=${$('#from').value}&to=${$('#to').value}`);
    const done = rows.filter((s) => s.status === 'done');
    const rev = done.reduce((s, x) => s + x.total, 0), prof = done.reduce((s, x) => s + x.total - x.cost_total, 0);
    $('#sum').innerHTML = `
      <div class="card kpi"><div class="label">Выручка</div><div class="value">${money(rev)}</div></div>
      <div class="card kpi"><div class="label">Прибыль</div><div class="value">${money(prof)}</div></div>
      <div class="card kpi"><div class="label">Продаж</div><div class="value">${done.length}</div></div>
      <div class="card kpi"><div class="label">Средний чек</div><div class="value">${money(done.length ? rev / done.length : 0)}</div></div>`;
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>№</th><th>Дата</th><th>Клиент</th><th>Товары</th><th>Оплата</th><th class="num">Сумма</th><th></th></tr></thead><tbody>
      ${rows.map((s) => `<tr class="clickable" data-id="${s.id}"><td>${s.id}</td><td class="small">${dateTime(s.created_at)}</td><td>${esc(s.customer_name || '—')}</td><td class="small">${esc(s.items_text)}</td><td>${paymentName[s.payment] || esc(s.payment)}</td><td class="num"><b>${money(s.total)}</b></td><td>${s.status === 'cancelled' ? '<span class="pill">Отменена</span>' : ''}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Нет продаж за выбранный период</div>';
    $$('tr[data-id]').forEach((tr) => (tr.onclick = () => saleCard(Number(tr.dataset.id), load)));
  });
  $('#from').onchange = load; $('#to').onchange = load;
  await load();
}

async function saleCard(id, onChanged) {
  const s = await api(`/sales/${id}`);
  const body = openModal(`Продажа №${s.id}`, `
    <p class="muted" style="margin-top:0">${dateTime(s.created_at)} · ${esc(s.customer_name || 'Без клиента')} · ${paymentName[s.payment] || esc(s.payment)} ${s.status === 'cancelled' ? '· <span class="pill">Отменена</span>' : ''}</p>
    <div class="table-wrap"><table><thead><tr><th>Товар</th><th class="num">Кол-во</th><th class="num">Цена</th><th class="num">Сумма</th></tr></thead><tbody>
      ${s.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${qty(i.qty)}</td><td class="num">${money(i.price)}</td><td class="num">${money(i.qty * i.price)}</td></tr>`).join('')}
    </tbody></table></div>
    ${s.discount ? `<p class="num">Скидка: ${money(s.discount)}</p>` : ''}
    <div class="cart-total"><span>Итого</span><span>${money(s.total)}</span></div>
    ${s.note ? `<p class="muted">${esc(s.note)}</p>` : ''}
    <div class="form-actions">${s.status === 'done' ? '<button class="danger" data-cancel>Отменить продажу (возврат на склад)</button>' : ''}<button data-print>Печать чека</button><button data-close>Закрыть</button></div>`);
  $('[data-print]', body).onclick = () => printReceipt(s);
  $('[data-cancel]', body)?.addEventListener('click', guard(async () => {
    if (!(await confirmDialog(`Отменить продажу №${s.id}? Товары вернутся на склад.`))) return;
    await api(`/sales/${s.id}/cancel`, { method: 'POST' });
    toast('Продажа отменена'); onChanged?.();
  }));
}

function printReceipt(s) {
  const w = window.open('', '_blank', 'width=380,height=600');
  if (!w) return toast('Разрешите всплывающие окна для печати', 'error');
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Чек №${s.id}</title><style>body{font:13px monospace;padding:12px}td{padding:2px 0}.r{text-align:right}hr{border:none;border-top:1px dashed #000}</style>
    <h3 style="text-align:center;margin:0">${esc(state.settings.business_name)}</h3><p style="text-align:center">Чек №${s.id}<br>${dateTime(s.created_at)}</p><hr>
    <table style="width:100%">${s.items.map((i) => `<tr><td>${esc(i.name)}<br>${qty(i.qty)} × ${money(i.price)}</td><td class="r">${money(i.qty * i.price)}</td></tr>`).join('')}</table><hr>
    ${s.discount ? `<p>Скидка: ${money(s.discount)}</p>` : ''}<h3>ИТОГО: ${money(s.total)}</h3><p>Оплата: ${paymentName[s.payment] || esc(s.payment)}</p><p style="text-align:center">Спасибо за покупку!</p>`);
  w.document.close(); w.focus(); w.print();
}

// ---------- Предзаказы ----------
async function renderPreorders() {
  view.innerHTML = `
    <div class="page-head"><h1>Предзаказы</h1>
      <div class="toolbar">
        <div class="segmented" id="flt"><button data-s="active" class="on">Активные</button><button data-s="done">Выданные</button><button data-s="cancelled">Отменённые</button><button data-s="">Все</button></div>
        <a class="btn" href="/api/export/preorders.csv">Экспорт CSV</a>
        <button class="primary" id="add">+ Предзаказ</button>
      </div>
    </div>
    <div class="table-wrap" id="list"></div>`;
  let status = 'active';
  const load = guard(async () => {
    const rows = await api(`/preorders?status=${status}`);
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>№</th><th>Клиент</th><th>Товар</th><th class="num">Кол-во</th><th class="num">Предоплата</th><th>Срок</th><th>Статус</th><th>Комментарий</th><th></th></tr></thead><tbody>
      ${rows.map((o) => `<tr>
        <td>${o.id}</td><td>${esc(o.customer_name || '—')}<div class="muted small">${esc(o.customer_phone)}</div></td>
        <td>${esc(o.product_name || '—')}${['new', 'ordered'].includes(o.status) ? `<div class="small ${o.can_fulfill ? 'up' : 'muted'}">На складе: ${qty(o.product_stock)}</div>` : ''}</td>
        <td class="num">${qty(o.qty)}</td><td class="num">${o.deposit ? money(o.deposit) : '—'}</td>
        <td>${date(o.due_date)} ${o.overdue ? '<span class="pill danger">Просрочен</span>' : ''}</td>
        <td>${statusPill[o.status]}</td><td class="muted small">${esc(o.note)}</td>
        <td class="num">${['new', 'ordered'].includes(o.status) ? `
          ${o.status === 'new' ? `<button class="sm" data-ordered="${o.id}">Заказан</button>` : ''}
          <button class="sm primary" data-fulfill="${o.id}" ${o.can_fulfill ? '' : 'disabled title="Недостаточно товара на складе"'}>Выдать</button>
          <button class="sm" data-edit="${o.id}">Изменить</button>` : ''}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Предзаказов нет</div>';
    $$('[data-ordered]').forEach((b) => (b.onclick = guard(async () => { await api(`/preorders/${b.dataset.ordered}`, { method: 'PUT', body: { status: 'ordered' } }); toast('Отмечен как заказанный у поставщика'); load(); })));
    $$('[data-fulfill]').forEach((b) => (b.onclick = guard(async () => {
      if (!(await confirmDialog('Выдать предзаказ клиенту? Будет создана продажа и товар спишется со склада.'))) return;
      await api(`/preorders/${b.dataset.fulfill}/fulfill`, { method: 'POST' }); toast('Предзаказ выдан, продажа создана'); load(); refreshBadges();
    })));
    $$('[data-edit]').forEach((b) => (b.onclick = guard(async () => preorderForm(await api(`/preorders/${b.dataset.edit}`), load))));
  });
  $$('#flt button').forEach((b) => (b.onclick = () => { status = b.dataset.s; $$('#flt button').forEach((x) => x.classList.toggle('on', x === b)); load(); }));
  $('#add').onclick = () => preorderForm(null, load);
  await load();
}

async function preorderForm(o, onSaved) {
  o = o || {};
  const editing = Boolean(o.id);
  const [customers, products] = await Promise.all([api('/customers'), api('/products')]);
  const body = openModal(editing ? `Предзаказ №${o.id}` : 'Новый предзаказ', `
    <form class="form">
      <label class="full">Клиент*<select name="customer_id" required ${editing ? 'disabled' : ''}><option value="">— выберите —</option>${customers.map((c) => `<option value="${c.id}" ${c.id === o.customer_id ? 'selected' : ''}>${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}</option>`).join('')}</select></label>
      <label class="full">Товар*<select name="product_id" required ${editing ? 'disabled' : ''}><option value="">— выберите —</option>${products.map((p) => `<option value="${p.id}" ${p.id === o.product_id ? 'selected' : ''}>${esc(p.name)} (на складе: ${qty(p.stock)})</option>`).join('')}</select></label>
      <label>Количество<input name="qty" type="number" min="1" step="any" value="${esc(o.qty ?? 1)}"></label>
      <label>Предоплата, ${esc(state.settings.currency)}<input name="deposit" type="number" min="0" step="0.01" value="${esc(o.deposit ?? 0)}"></label>
      <label>Срок<input name="due_date" type="date" value="${esc(o.due_date)}"></label>
      ${editing ? `<label>Статус<select name="status"><option value="new">Новый</option><option value="ordered">Заказан у поставщика</option><option value="cancelled">Отменён</option></select></label>` : '<span></span>'}
      <label class="full">Комментарий<input name="note" value="${esc(o.note)}" placeholder="Размер, цвет, когда позвонить…"></label>
      <div class="full form-actions"><button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  if (editing) $('[name=status]', body).value = o.status;
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    if (editing) await api(`/preorders/${o.id}`, { method: 'PUT', body: data }); else await api('/preorders', { method: 'POST', body: data });
    closeModal(); toast('Предзаказ сохранён'); onSaved?.(); refreshBadges();
  });
}

// ---------- Настройки ----------
async function renderSettings() {
  const s = state.settings;
  view.innerHTML = `
    <div class="page-head"><h1>Настройки</h1></div>
    <div class="card" style="max-width:560px">
      <form class="form" id="f">
        <label class="full">Название бизнеса<input name="business_name" value="${esc(s.business_name)}"></label>
        <label>Валюта<input name="currency" value="${esc(s.currency)}"></label>
        <div class="full form-actions"><button class="primary">Сохранить</button></div>
      </form>
    </div>
    <div class="card" style="max-width:560px;margin-top:14px">
      <h2>Резервная копия</h2>
      <p class="muted">Все данные хранятся в одном файле <code>business/data/business.db</code>. Чтобы сделать резервную копию, скопируйте этот файл. Выгрузки в Excel доступны кнопками «Экспорт CSV» в каждом разделе.</p>
    </div>`;
  $('#f').onsubmit = guard(async (e) => {
    e.preventDefault();
    state.settings = await api('/settings', { method: 'PUT', body: formData(e.target) });
    applySettings(); toast('Настройки сохранены');
  });
}

function applySettings() {
  $('#brand-name').textContent = state.settings.business_name;
  document.title = `${state.settings.business_name} · Управление`;
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---------- Запуск ----------
(async () => {
  try { state.settings = await api('/settings'); applySettings(); } catch { /* используем значения по умолчанию */ }
  router();
})();

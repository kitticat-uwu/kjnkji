// Клиентская часть: одностраничное приложение без фреймворков.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const view = $('#view');
const state = { settings: { currency: 'сум', business_name: 'Мой бизнес' }, user: null, cart: [], posCustomer: '', dashDays: 30 };
const isOwner = () => state.user?.role === 'owner';

// ---------- Утилиты ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const money = (v) => `${nf.format(Math.round(Number(v || 0)))} ${state.settings.currency}`;
const qty = (v) => nf.format(Number(v || 0));
// Короткая запись больших сумм для карточек: «260,6 млн сум» (полная сумма — во всплывающей подсказке)
const kmoney = (v) => {
  const n = Number(v || 0), a = Math.abs(n);
  const short = a >= 1e9 ? `${nf.format(Math.round(n / 1e8) / 10)} млрд` : a >= 1e7 ? `${nf.format(Math.round(n / 1e5) / 10)} млн` : nf.format(Math.round(n));
  return `<span title="${money(n)}">${short} ${esc(state.settings.currency)}</span>`;
};
const date = (s) => (s ? new Date(s.replace(' ', 'T')).toLocaleDateString('ru-RU') : '—');
const dateTime = (s) => (s ? new Date(s.replace(' ', 'T')).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const today = () => new Date().toISOString().slice(0, 10);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  if (!String(res.headers.get('content-type') || '').includes('application/json')) throw new Error('NO_SERVER');
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/')) { state.user = null; showAuth(); throw new Error('Сессия истекла, войдите снова'); }
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`; el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3500);
}
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (e.message === 'NO_SERVER') showNoServer(); else toast(e.message, 'error'); } };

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
const paymentName = { cash: 'Наличные', card: 'Карта', transfer: 'Перевод', debt: 'В долг', online: 'Онлайн' };
const orderStatus = {
  new: '<span class="pill warn">Новый</span>', confirmed: '<span class="pill accent">Подтверждён</span>', ready: '<span class="pill accent">Собран</span>',
  shipped: '<span class="pill accent">В доставке</span>', done: '<span class="pill ok">Выполнен</span>', cancelled: '<span class="pill">Отменён</span>',
};
// Миниатюра товара: фото или цветная заглушка с инициалами
function thumb(p, size = 40) {
  if (p.image) return `<img class="thumb" src="${esc(p.image)}" alt="" style="width:${size}px;height:${size}px" loading="lazy">`;
  let h = 0; for (const ch of p.name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
  const ini = (p.name || '?').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w[0])).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return `<span class="thumb ph" style="width:${size}px;height:${size}px;background:hsl(${h} 38% 90%);color:hsl(${h} 35% 30%);font-size:${Math.round(size / 2.8)}px">${esc(ini)}</span>`;
}
// Уменьшаем фото в браузере перед загрузкой (до 1200 px, JPEG)
function readImage(file, max = 1200) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error('Выберите файл изображения'));
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('Не удалось прочитать изображение'));
    img.src = URL.createObjectURL(file);
  });
}
const movementName = { in: 'Приход', out: 'Списание', sale: 'Продажа', return: 'Возврат', adjust: 'Инвентаризация' };

// ---------- Навигация ----------
const routes = { dashboard: renderDashboard, orders: renderOrders, pos: renderPos, sales: renderSales, products: renderProducts, customers: renderCustomers, preorders: renderPreorders, purchases: renderPurchases, expenses: renderExpenses, settings: renderSettings };
const OWNER_ROUTES = ['dashboard', 'purchases', 'expenses'];
async function router() {
  const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (!state.user) return showAuth();
  let route = routes[name] ? name : (isOwner() ? 'dashboard' : 'pos');
  if (!isOwner() && OWNER_ROUTES.includes(route)) route = 'pos';
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
  try { await routes[route](id); } catch (e) { view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
  refreshBadges();
}
window.addEventListener('hashchange', router);

async function refreshBadges() {
  try {
    const [low, pre, re, ord] = await Promise.all([api('/products?low=1'), api('/preorders?status=active'), isOwner() ? api('/reorder') : [], api('/orders?status=new')]);
    const set = (el, n, title) => { el.hidden = !n; el.textContent = n; el.title = title; };
    set($('#low-badge'), low.length, 'Товары с низким остатком');
    set($('#pre-badge'), pre.length, 'Активные предзаказы');
    set($('#re-badge'), re.length, 'Товары, которые пора дозаказать');
    set($('#ord-badge'), ord.length, 'Новые онлайн-заказы');
    document.title = `${ord.length ? `(${ord.length}) ` : ''}${state.settings.business_name} · Управление`;
  } catch { /* не критично */ }
}


// Сервер старее страницы (обновили файлы, но не перезапустили программу) — объясняем, что сделать
const APP_VERSION = '3.1';
function checkServerVersion(me) {
  if (me.app_version === APP_VERSION || $('#stale-banner')) return;
  const el = document.createElement('div');
  el.id = 'stale-banner'; el.className = 'stale-banner';
  el.innerHTML = '<b>Программа обновлена, но сервер работает в старой версии.</b> Закройте чёрное окно программы и снова запустите <code>start.bat</code>, затем обновите страницу (F5). Пока этого не сделать, часть разделов (дашборд, магазин, Excel) может не работать.';
  document.body.prepend(el);
}

// ---------- Excel: экспорт и импорт ----------
const XLS_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M9 13l4 5M13 13l-4 5"/></svg>';
const exportBtns = (name) => `<span class="btn-group"><a class="btn" data-export="${name}" href="/api/export/${name}.xlsx" title="Скачать таблицу Excel">${XLS_ICON}Excel</a><a class="btn" data-export="${name}" href="/api/export/${name}.csv" title="Скачать CSV">CSV</a></span>`;
const importBtn = (name) => `<button class="btn" data-import="${name}" title="Загрузить из Excel или CSV">${XLS_ICON}Импорт</button>`;
// Для продаж и расходов выгружаем выбранный период
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-export]');
  if (a) {
    const from = $('#from')?.value, to = $('#to')?.value;
    const base = a.getAttribute('href').split('?')[0];
    a.href = from && to && ['sales', 'expenses'].includes(a.dataset.export) ? `${base}?from=${from}&to=${to}` : base;
    return;
  }
  const b = e.target.closest('button[data-import]');
  if (b) importDialog(b.dataset.import, () => router());
});

function readFileB64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('Не удалось прочитать файл'));
    r.readAsDataURL(file);
  });
}
function importDialog(entity, onDone) {
  const what = entity === 'products' ? 'товары' : 'клиентов';
  const cols = entity === 'products'
    ? '<b>Название</b> (обязательно), Артикул, Категория, Ед., Цена, Закупка, Остаток, Мин. остаток, Штрихкод, В магазине, Описание'
    : '<b>Имя</b> (обязательно), Телефон, Email, Заметки';
  const match = entity === 'products' ? 'по ID, артикулу, штрихкоду или названию' : 'по ID или телефону';
  const body = openModal(`Импорт: ${what}`, `
    <div class="import">
      <p class="muted small" style="margin-top:0">Загрузите файл Excel (.xlsx) или CSV. Первая строка — заголовки колонок: ${cols}. Порядок колонок любой, лишние колонки игнорируются.</p>
      <p class="muted small">Существующие записи находятся ${match} и обновляются, новые добавляются.${entity === 'products' ? ' Если указан остаток, он выставляется как при инвентаризации.' : ''}</p>
      <div class="toolbar" style="margin:10px 0"><a class="btn" href="/api/template/${entity}.xlsx">${XLS_ICON}Скачать шаблон</a><a class="btn" href="/api/export/${entity}.xlsx">${XLS_ICON}Текущие данные</a></div>
      <label class="drop" id="drop"><input type="file" id="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden><span id="drop-text">Выберите файл или перетащите его сюда</span></label>
      <div id="result"></div>
      <div class="form-actions"><button type="button" data-close>Отмена</button><button class="primary" id="go" disabled>Импортировать</button></div>
    </div>`, { wide: true });
  let b64 = '';
  const show = (r) => {
    const n = (v) => `<b>${v}</b>`;
    $('#result', body).innerHTML = `
      <div class="import-sum">
        <div><span>Новых</span>${n(r.created)}</div><div><span>Обновится</span>${n(r.updated)}</div>
        <div><span>Без изменений</span>${n(r.unchanged)}</div><div class="${r.skipped ? 'bad' : ''}"><span>С ошибками</span>${n(r.skipped)}</div>
      </div>
      ${r.errors.length ? `<div class="alert">${r.errors.map((e) => `Строка ${e.line}: ${esc(e.message)}`).join('<br>')}</div>` : ''}
      ${r.preview.length ? `<div class="table-wrap" style="max-height:260px;overflow:auto"><table><thead><tr><th>Строка</th><th></th><th>Название</th><th>Детали</th></tr></thead><tbody>
        ${r.preview.map((x) => `<tr><td class="muted">${x.line}</td><td>${x.action === 'created' ? '<span class="pill ok">новый</span>' : '<span class="pill accent">обновление</span>'}</td><td>${esc(x.name)}</td><td class="small muted">${esc(x.details)}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
  };
  const pick = guard(async (file) => {
    if (!file) return;
    if (file.size > 10e6) throw new Error('Файл больше 10 МБ');
    $('#drop-text', body).textContent = file.name;
    $('#go', body).disabled = true;
    $('#result', body).innerHTML = '<div class="muted small">Проверяю файл…</div>';
    b64 = await readFileB64(file);
    try {
      const r = await api(`/import/${entity}`, { method: 'POST', body: { file: b64, dry_run: true } });
      show(r);
      $('#go', body).disabled = !(r.created + r.updated);
      $('#go', body).textContent = r.created + r.updated ? `Импортировать (${r.created + r.updated})` : 'Нечего импортировать';
    } catch (e) { $('#result', body).innerHTML = `<div class="alert">${esc(e.message)}</div>`; throw e; }
  });
  $('#file', body).onchange = (e) => pick(e.target.files[0]);
  const drop = $('#drop', body);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); pick(e.dataTransfer.files[0]); };
  $('#go', body).onclick = guard(async () => {
    $('#go', body).disabled = true;
    const r = await api(`/import/${entity}`, { method: 'POST', body: { file: b64, dry_run: false } });
    closeModal();
    toast(`Импорт завершён: новых ${r.created}, обновлено ${r.updated}${r.skipped ? `, пропущено ${r.skipped}` : ''}`);
    onDone?.();
  });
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
  // Если сервер старой версии, части полей нет — показываем то, что есть, и подсказку
  const outdated = !Array.isArray(d.by_channel) || !Array.isArray(d.active_orders);
  for (const key of ['series', 'top_products', 'by_category', 'top_customers', 'low_stock', 'active_preorders', 'slow_movers', 'expenses_by_category', 'by_channel', 'active_orders', 'reorder']) if (!Array.isArray(d[key])) d[key] = [];
  const k = { revenue: 0, profit: 0, count: 0, avg_check: 0, margin: 0, expenses: 0, net_profit: 0, today_revenue: 0, today_count: 0, stock_cost: 0, stock_retail: 0, debt_total: 0, online_new: 0, ...(d.kpi || {}) };
  d.days = d.days || state.dashDays;
  const maxTop = Math.max(1, ...d.top_products.map((p) => p.revenue));
  const maxCat = Math.max(1, ...d.by_category.map((c) => c.revenue));
  view.innerHTML = `
    <div class="page-head">
      <h1>Дашборд</h1>
      <div class="toolbar">
        <div class="segmented" id="days">${[7, 30, 90, 365].map((n) => `<button data-d="${n}" class="${n === state.dashDays ? 'on' : ''}">${n === 365 ? 'Год' : n + ' дн.'}</button>`).join('')}</div>
        <a class="btn" href="/api/export/report.xlsx?days=${d.days}" title="Сводка, продажи по дням, товары, категории, продажи и расходы за период">${XLS_ICON}Отчёт в Excel</a>
      </div>
    </div>
    ${outdated ? '<div class="alert">Сервер работает на старой версии программы, поэтому часть данных не показывается. Закройте окно с запущенным start.bat и запустите start.bat снова.</div>' : ''}
    ${d.low_stock.length ? `<div class="alert">⚠ Низкий остаток у ${d.low_stock.length} ${plural(d.low_stock.length, 'товара', 'товаров', 'товаров')}: ${d.low_stock.slice(0, 4).map((p) => esc(p.name)).join(', ')}${d.low_stock.length > 4 ? '…' : ''}. <a href="#/products">Открыть склад</a></div>` : ''}
    <div class="grid kpis">
      <div class="card kpi"><div class="label">Выручка за ${d.days} дн.</div><div class="value">${kmoney(k.revenue)}</div>${changeTag(k.revenue_change, 'к прошлому периоду')}</div>
      <div class="card kpi"><div class="label">Валовая прибыль</div><div class="value">${kmoney(k.profit)}</div><div class="sub">Маржа ${nf.format(k.margin)}%</div></div>
      <div class="card kpi"><div class="label">Чистая прибыль</div><div class="value ${k.net_profit < 0 ? 'down' : ''}">${kmoney(k.net_profit)}</div><div class="sub">Расходы: ${kmoney(k.expenses)}</div></div>
      <div class="card kpi"><div class="label">Продаж</div><div class="value">${k.count}</div>${changeTag(k.count_change, 'к прошлому периоду')}</div>
      <div class="card kpi"><div class="label">Средний чек</div><div class="value">${kmoney(k.avg_check)}</div><div class="sub">Сегодня: ${kmoney(k.today_revenue)} (${k.today_count})</div></div>
      <div class="card kpi"><div class="label">Склад по закупке</div><div class="value">${kmoney(k.stock_cost)}</div><div class="sub">По ценам продажи: ${kmoney(k.stock_retail)}</div></div>
      <div class="card kpi"><div class="label">Онлайн-продажи</div><div class="value">${kmoney((d.by_channel.find((c) => c.channel === 'online') || {}).revenue)}</div><div class="sub"><a href="#/orders">Новых заказов: ${k.online_new}</a></div></div>
      <div class="card kpi"><div class="label">Долги клиентов</div><div class="value ${k.debt_total > 0 ? 'down' : ''}">${kmoney(k.debt_total)}</div><div class="sub"><a href="#/customers/debtors">Должники</a></div></div>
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
        <h2>Онлайн-заказы в работе</h2>
        ${d.active_orders.length ? d.active_orders.map((o) => `<div class="list-item"><span><a href="#/orders/${o.id}">${esc(o.code)}</a> · ${esc(o.name)}<div class="muted small">${esc(o.items_text)}</div></span><span>${orderStatus[o.status]}</span></div>`).join('') + '<div style="margin-top:8px"><a href="#/orders">Все заказы →</a></div>' : '<div class="empty">Нет заказов в работе. <a href="/shop" target="_blank">Открыть магазин</a></div>'}
      </div>
      <div class="card">
        <h2>Лучшие клиенты</h2>
        ${d.top_customers.length ? d.top_customers.map((c) => `<div class="list-item"><a href="#/customers/${c.id}">${esc(c.name)}</a><span class="num">${money(c.revenue)} <span class="muted small">(${c.count})</span></span></div>`).join('') : '<div class="empty">Нет продаж клиентам</div>'}
      </div>
      <div class="card">
        <h2>Пора дозаказать</h2>
        <p class="muted small" style="margin-top:-6px">По скорости продаж за 30 дней, с учётом предзаказов и уже заказанного.</p>
        ${d.reorder.length ? d.reorder.map((r) => `<div class="list-item"><span>${esc(r.name)}<div class="muted small">${r.stock - r.reserved <= 0 ? 'закончился' : `остаток ${qty(r.stock)}${r.days_left !== null ? `, хватит на ~${r.days_left} дн.` : ''}`}${r.reserved ? `, отложено ${qty(r.reserved)}` : ''}</div></span><span class="pill ${r.urgent ? 'warn' : ''}">+${qty(r.suggest)} ${esc(r.unit)}</span></div>`).join('') + '<div style="margin-top:8px"><a href="#/purchases/reorder">Создать закупку →</a></div>' : '<div class="empty">Запасов хватает</div>'}
      </div>
      <div class="card">
        <h2>Расходы по статьям</h2>
        ${d.expenses_by_category.length ? d.expenses_by_category.map((c) => `<div class="list-item"><span>${esc(c.category)}</span><span class="num">${money(c.amount)}</span></div>`).join('') + '<div style="margin-top:8px"><a href="#/expenses">Все расходы →</a></div>' : '<div class="empty">Расходов нет. <a href="#/expenses">Добавить</a></div>'}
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
        ${isOwner() ? `${exportBtns('products')}${importBtn('products')}
        <button class="primary" id="add">+ Товар</button>` : ''}
      </div>
    </div>
    <div class="table-wrap" id="list"></div>`;
  const load = guard(async () => {
    const rows = await api(`/products?q=${encodeURIComponent($('#q').value)}&low=${$('#low').checked ? 1 : ''}`);
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th></th><th>Артикул</th><th>Название</th><th>Категория</th><th class="num">Цена</th>${isOwner() ? '<th class="num">Закупка</th>' : ''}<th class="num">Остаток</th><th class="num">Мин.</th><th class="num">Отложено</th>${isOwner() ? '<th></th>' : ''}</tr></thead><tbody>
      ${rows.map((p) => `<tr class="clickable" data-id="${p.id}">
        <td style="width:48px">${thumb(p)}</td><td class="muted">${esc(p.sku)}</td><td>${esc(p.name)}${p.online ? '' : ' <span class="pill" title="Не показывается в интернет-магазине">не в магазине</span>'}</td><td>${esc(p.category)}</td>
        <td class="num">${money(p.price)}</td>${isOwner() ? `<td class="num muted">${money(p.cost)}</td>` : ''}
        <td class="num">${p.stock <= 0 ? '<span class="pill danger">Нет</span>' : p.stock <= p.min_stock ? `<span class="pill warn">${qty(p.stock)} ${esc(p.unit)}</span>` : `${qty(p.stock)} ${esc(p.unit)}`}</td>
        <td class="num muted">${qty(p.min_stock)}</td><td class="num">${p.reserved ? qty(p.reserved) : '<span class="muted">—</span>'}</td>
        ${isOwner() ? `<td class="num"><button class="sm" data-stock="${p.id}">Приход / списание</button></td>` : ''}</tr>`).join('')}
      </tbody></table>` : '<div class="empty">Товаров не найдено</div>';
    $$('tr[data-id]').forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest('button')) productCard(Number(tr.dataset.id), load); }));
    $$('[data-stock]').forEach((b) => (b.onclick = () => stockDialog(Number(b.dataset.stock), load)));
  });
  $('#q').oninput = debounce(load, 250);
  $('#low').onchange = load;
  if ($('#add')) $('#add').onclick = () => productForm(null, load);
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
      <label>Штрихкод<input name="barcode" value="${esc(p.barcode)}" placeholder="Отсканируйте или введите"></label>
      <label class="full">Описание для интернет-магазина<textarea name="description" rows="3">${esc(p.description)}</textarea></label>
      <label class="full check"><input type="checkbox" name="online" value="1" ${p.online === 0 ? '' : 'checked'}> Показывать в интернет-магазине</label>
      <datalist id="cats"></datalist>
      <div class="full form-actions">${p.id ? '<button type="button" class="danger" data-del style="margin-right:auto">Удалить</button>' : ''}<button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  api('/products').then((rows) => { $('#cats', body) && ($('#cats', body).innerHTML = [...new Set(rows.map((r) => r.category).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('')); }).catch(() => {});
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    data.online = data.online ? 1 : 0;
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
    <div class="product-head">
      <div class="photo">${p.image ? `<img src="${esc(p.image)}" alt="">` : thumb(p, 120)}</div>
      <div>
        ${p.description ? `<p style="margin-top:0">${esc(p.description)}</p>` : '<p class="muted" style="margin-top:0">Описания нет</p>'}
        <p class="muted small">${p.barcode ? `Штрихкод: ${esc(p.barcode)} · ` : ''}${p.online ? 'Показывается в интернет-магазине' : 'Скрыт из интернет-магазина'}</p>
        ${isOwner() ? `<div class="toolbar"><label class="btn"><input type="file" accept="image/*" id="photo" hidden>${p.image ? 'Заменить фото' : 'Загрузить фото'}</label>${p.image ? '<button data-rmphoto>Удалить фото</button>' : ''}</div>` : ''}
      </div>
    </div>
    <div class="grid kpis" style="grid-template-columns:repeat(4,1fr)">
      <div class="kpi"><div class="label">Остаток</div><div class="value">${qty(p.stock)} <span class="small muted">${esc(p.unit)}</span></div></div>
      <div class="kpi"><div class="label">Цена</div><div class="value">${money(p.price)}</div></div>
      ${isOwner() ? `<div class="kpi"><div class="label">Закупка</div><div class="value">${money(p.cost)}</div></div>
      <div class="kpi"><div class="label">Наценка</div><div class="value">${p.cost ? nf.format(Math.round(((p.price - p.cost) / p.cost) * 100)) + '%' : '—'}</div></div>` : ''}
    </div>
    ${isOwner() ? '<div class="toolbar" style="margin-bottom:12px"><button data-edit>Редактировать</button><button data-stock>Приход / списание</button></div>' : ''}
    <h2>Движение товара</h2>
    <div class="table-wrap" style="max-height:320px;overflow:auto">${p.movements.length ? `<table><thead><tr><th>Дата</th><th>Операция</th><th class="num">Кол-во</th><th>Комментарий</th></tr></thead><tbody>
      ${p.movements.map((m) => `<tr><td class="small">${dateTime(m.created_at)}</td><td>${movementName[m.type]}</td><td class="num ${m.qty > 0 ? 'up' : 'down'}">${m.qty > 0 ? '+' : ''}${qty(m.qty)}</td><td class="muted small">${esc(m.note)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Движений нет</div>'}</div>`, { wide: true });
  if (isOwner()) {
    $('[data-edit]', body).onclick = () => productForm(p, onChanged);
    $('[data-stock]', body).onclick = () => stockDialog(id, onChanged);
    $('#photo', body).onchange = guard(async (e) => {
      const f = e.target.files[0]; if (!f) return;
      toast('Загружаю фото…');
      await api(`/products/${id}/image`, { method: 'POST', body: { data: await readImage(f) } });
      toast('Фото сохранено'); onChanged?.(); productCard(id, onChanged);
    });
    $('[data-rmphoto]', body)?.addEventListener('click', guard(async () => {
      await api(`/products/${id}/image`, { method: 'DELETE' }); toast('Фото удалено'); onChanged?.(); productCard(id, onChanged);
    }));
  }
}

// ---------- Клиенты ----------
async function renderCustomers(id) {
  view.innerHTML = `
    <div class="page-head"><h1>Клиенты</h1>
      <div class="toolbar"><input class="search" id="q" placeholder="Поиск: имя, телефон, email"><label class="small muted check"><input type="checkbox" id="debtors" ${id === 'debtors' ? 'checked' : ''}> Только должники</label>${isOwner() ? exportBtns('customers') + importBtn('customers') : ''}<button class="primary" id="add">+ Клиент</button></div>
    </div>
    <div class="table-wrap" id="list"></div>`;
  const load = guard(async () => {
    const rows = await api(`/customers?q=${encodeURIComponent($('#q').value)}&debtors=${$('#debtors').checked ? 1 : ''}`);
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>Имя</th><th>Телефон</th><th>Email</th><th class="num">Долг</th><th class="num">Покупок</th><th class="num">Сумма</th><th>Последняя покупка</th><th>Заметки</th></tr></thead><tbody>
      ${rows.map((c) => `<tr class="clickable" data-id="${c.id}"><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td class="num">${c.debt > 0 ? `<span class="pill danger">${money(c.debt)}</span>` : '<span class="muted">—</span>'}</td><td class="num">${c.sales_count}</td><td class="num">${money(c.total_spent)}</td><td>${date(c.last_purchase)}</td><td class="muted small">${esc(c.notes)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Клиентов не найдено</div>';
    $$('tr[data-id]').forEach((tr) => (tr.onclick = () => customerCard(Number(tr.dataset.id), load)));
  });
  $('#q').oninput = debounce(load, 250);
  $('#debtors').onchange = load;
  $('#add').onclick = () => customerForm(null, load);
  await load();
  if (id && id !== 'debtors') customerCard(Number(id), load);
}

function customerForm(c, onSaved) {
  c = c || {};
  const body = openModal(c.id ? 'Редактировать клиента' : 'Новый клиент', `
    <form class="form">
      <label class="full">Имя*<input name="name" required value="${esc(c.name)}"></label>
      <label>Телефон<input name="phone" type="tel" value="${esc(c.phone)}"></label>
      <label>Email<input name="email" type="email" value="${esc(c.email)}"></label>
      <label class="full">Заметки<textarea name="notes" rows="3">${esc(c.notes)}</textarea></label>
      <div class="full form-actions">${c.id && isOwner() ? '<button type="button" class="danger" data-del style="margin-right:auto">Удалить</button>' : ''}<button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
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
    <div class="grid kpis" style="grid-template-columns:repeat(4,1fr)">
      <div class="kpi"><div class="label">Долг</div><div class="value ${c.debt > 0 ? 'down' : ''}">${money(Math.max(0, c.debt))}</div></div>
      <div class="kpi"><div class="label">Покупок</div><div class="value">${done.length}</div></div>
      <div class="kpi"><div class="label">Сумма покупок</div><div class="value">${money(total)}</div></div>
      <div class="kpi"><div class="label">Средний чек</div><div class="value">${money(done.length ? total / done.length : 0)}</div></div>
    </div>
    <div class="toolbar" style="margin-bottom:12px"><button data-edit>Редактировать</button><button data-sell>Новая продажа</button><button data-pre>Новый предзаказ</button>${c.debt > 0 ? '<button class="primary" data-pay>Принять оплату долга</button>' : ''}${c.phone ? `<a class="btn" href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">Позвонить</a>` : ''}</div>
    ${c.payments.length ? `<h2>Оплаты долга</h2>${c.payments.map((x) => `<div class="list-item"><span>${dateTime(x.created_at)} <span class="muted small">${esc(x.note)}</span></span><b class="up">−${money(x.amount)}</b></div>`).join('')}<div style="height:14px"></div>` : ''}
    ${c.orders.length ? `<h2>Онлайн-заказы</h2>${c.orders.map((o) => `<div class="list-item"><span><a href="#/orders/${o.id}">${esc(o.code)}</a> · ${dateTime(o.created_at)}</span><span>${orderStatus[o.status]} <b>${money(o.total)}</b></span></div>`).join('')}<div style="height:14px"></div>` : ''}
    <h2>Предзаказы</h2>
    ${c.preorders.length ? c.preorders.map((o) => `<div class="list-item"><span>${esc(o.product_name)} × ${qty(o.qty)} <span class="muted small">до ${date(o.due_date)}</span></span>${statusPill[o.status]}</div>`).join('') : '<p class="muted">Нет</p>'}
    <h2 style="margin-top:14px">История покупок</h2>
    ${c.sales.length ? c.sales.map((s) => `<div class="list-item"><span>№${s.id} · ${dateTime(s.created_at)}${s.payment === 'debt' ? ' <span class="pill danger">в долг</span>' : ''}${s.channel === 'online' ? ' <span class="pill accent">онлайн</span>' : ''}</span><span>${s.status === 'cancelled' ? '<span class="pill">Отменена</span> ' : ''}<b>${money(s.total)}</b></span></div>`).join('') : '<p class="muted">Покупок пока нет</p>'}
  `, { wide: true });
  $('[data-edit]', body).onclick = () => customerForm(c, onChanged);
  $('[data-sell]', body).onclick = () => { closeModal(); state.posCustomer = String(id); location.hash = '#/pos'; };
  $('[data-pre]', body).onclick = () => preorderForm({ customer_id: id }, onChanged);
  $('[data-pay]', body)?.addEventListener('click', () => {
    const b2 = openModal(`Оплата долга: ${c.name}`, `
      <p class="muted" style="margin-top:0">Текущий долг: <b>${money(c.debt)}</b></p>
      <form class="form"><label>Сумма*<input name="amount" type="number" min="0.01" step="0.01" required value="${c.debt}"></label>
      <label>Комментарий<input name="note" placeholder="Наличные, перевод…"></label>
      <div class="full form-actions"><button type="button" data-close>Отмена</button><button class="primary">Принять оплату</button></div></form>`);
    $('form', b2).onsubmit = guard(async (e) => {
      e.preventDefault();
      await api(`/customers/${id}/payments`, { method: 'POST', body: formData(e.target) });
      toast('Оплата принята'); onChanged?.(); customerCard(id, onChanged);
    });
  });
}

// ---------- Касса / новая продажа ----------
async function renderPos() {
  const [products, customers] = await Promise.all([api('/products'), api('/customers')]);
  view.innerHTML = `
    <div class="page-head"><h1>Новая продажа</h1><input class="search" id="q" placeholder="Поиск или сканер штрихкода, Enter" autocomplete="off"></div>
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
          <label>Оплата<select id="payment"><option value="card">Карта</option><option value="cash">Наличные</option><option value="transfer">Перевод</option><option value="debt">В долг (нужен клиент)</option></select></label>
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
    $('#tiles').innerHTML = products.filter((p) => (p.name + p.sku + p.category + (p.barcode || '')).toLowerCase().includes(q)).map((p) => `
      <button class="product-tile" data-id="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>
        ${thumb(p, 44)}<span class="name">${esc(p.name)}</span><span class="price">${money(p.price)}</span>
        <span class="small ${p.stock <= p.min_stock ? 'down' : 'muted'}">${p.stock <= 0 ? 'Нет в наличии' : `В наличии: ${qty(p.stock)} ${esc(p.unit)}`}</span>
        ${p.reserved ? `<span class="small" style="color:var(--warn)">Под предзаказ: ${qty(p.reserved)}</span>` : ''}
      </button>`).join('') || '<div class="empty">Ничего не найдено</div>';
    $$('.product-tile').forEach((b) => (b.onclick = () => addToCart(byId.get(Number(b.dataset.id)))));
  };
  const addToCart = (p) => {
    {
      const line = state.cart.find((l) => l.product_id === p.id);
      if (line) { if (line.qty < p.stock) line.qty++; else toast(`На складе только ${qty(p.stock)} ${p.unit}`, 'error'); } else state.cart.push({ product_id: p.id, qty: 1, price: p.price });
      const inCart = state.cart.find((l) => l.product_id === p.id).qty;
      if (p.reserved && inCart > p.stock - p.reserved) toast(`Внимание: ${qty(p.reserved)} ${p.unit} «${p.name}» отложены под заказы клиентов`);
      cart();
    }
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
  // Сканер штрихкода вводит код и нажимает Enter
  $('#q').onkeydown = guard(async (e) => {
    if (e.key !== 'Enter') return;
    const code = e.target.value.trim(); if (!code) return;
    const exact = products.find((p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase());
    const p = exact ? byId.get(exact.id) : byId.get((await api(`/products/by-code?code=${encodeURIComponent(code)}`)).id);
    if (!p) throw new Error('Товар не найден');
    if (p.stock <= 0) throw new Error(`«${p.name}» нет в наличии`);
    addToCart(p); e.target.value = ''; tiles();
  });
  $('#q').focus();
  $('#checkout').onclick = guard(async () => {
    if ($('#payment').value === 'debt' && !$('#customer').value) throw new Error('Для продажи в долг выберите клиента');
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
        ${isOwner() ? exportBtns('sales') : ''}
        <a class="btn primary" href="#/pos" style="background:var(--accent);color:#fff;border-color:var(--accent)">+ Продажа</a>
      </div>
    </div>
    <div class="grid kpis" id="sum"></div>
    <div class="table-wrap" id="list"></div>`;
  const load = guard(async () => {
    const rows = await api(`/sales?from=${$('#from').value}&to=${$('#to').value}`);
    const done = rows.filter((s) => s.status === 'done');
    const rev = done.reduce((s, x) => s + x.total, 0), prof = done.reduce((s, x) => s + x.total - (x.cost_total || 0), 0);
    $('#sum').innerHTML = `
      <div class="card kpi"><div class="label">Выручка</div><div class="value">${kmoney(rev)}</div></div>
      ${isOwner() ? `<div class="card kpi"><div class="label">Валовая прибыль</div><div class="value">${kmoney(prof)}</div></div>` : ''}
      <div class="card kpi"><div class="label">Продаж</div><div class="value">${done.length}</div></div>
      <div class="card kpi"><div class="label">Средний чек</div><div class="value">${kmoney(done.length ? rev / done.length : 0)}</div></div>`;
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>№</th><th>Дата</th><th>Клиент</th><th>Товары</th><th>Оплата</th><th>Продавец</th><th class="num">Сумма</th><th></th></tr></thead><tbody>
      ${rows.map((s) => `<tr class="clickable" data-id="${s.id}"><td>${s.id}</td><td class="small">${dateTime(s.created_at)}</td><td>${esc(s.customer_name || '—')}${s.channel === 'online' ? ' <span class="pill accent">онлайн</span>' : ''}</td><td class="small">${esc(s.items_text)}</td><td>${s.payment === 'debt' ? '<span class="pill danger">В долг</span>' : paymentName[s.payment] || esc(s.payment)}</td><td class="small muted">${esc(s.user_name || '—')}</td><td class="num"><b>${money(s.total)}</b></td><td>${s.status === 'cancelled' ? '<span class="pill">Отменена</span>' : ''}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Нет продаж за выбранный период</div>';
    $$('tr[data-id]').forEach((tr) => (tr.onclick = () => saleCard(Number(tr.dataset.id), load)));
  });
  $('#from').onchange = load; $('#to').onchange = load;
  await load();
}

async function saleCard(id, onChanged) {
  const s = await api(`/sales/${id}`);
  const body = openModal(`Продажа №${s.id}`, `
    <p class="muted" style="margin-top:0">${dateTime(s.created_at)} · ${esc(s.customer_name || 'Без клиента')} · ${paymentName[s.payment] || esc(s.payment)}${s.user_name ? ' · продавец: ' + esc(s.user_name) : ''} ${s.status === 'cancelled' ? '· <span class="pill">Отменена</span>' : ''}</p>
    <div class="table-wrap"><table><thead><tr><th>Товар</th><th class="num">Кол-во</th><th class="num">Цена</th><th class="num">Сумма</th></tr></thead><tbody>
      ${s.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${qty(i.qty)}</td><td class="num">${money(i.price)}</td><td class="num">${money(i.qty * i.price)}</td></tr>`).join('')}
    </tbody></table></div>
    ${s.discount ? `<p class="num">Скидка: ${money(s.discount)}</p>` : ''}
    <div class="cart-total"><span>Итого</span><span>${money(s.total)}</span></div>
    ${s.prepaid ? `<p class="num">Предоплата: ${money(s.prepaid)} · Оплачено при выдаче: <b>${money(s.total - s.prepaid)}</b></p>` : ''}
    ${s.note ? `<p class="muted">${esc(s.note)}</p>` : ''}
    <div class="form-actions">${s.status === 'done' && isOwner() ? '<button class="danger" data-cancel>Отменить продажу (возврат на склад)</button>' : ''}<button data-print>Печать чека</button><button data-close>Закрыть</button></div>`);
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
    ${s.discount ? `<p>Скидка: ${money(s.discount)}</p>` : ''}<h3>ИТОГО: ${money(s.total)}</h3>${s.prepaid ? `<p>Предоплата: ${money(s.prepaid)}<br>К оплате: ${money(s.total - s.prepaid)}</p>` : ''}<p>Оплата: ${paymentName[s.payment] || esc(s.payment)}</p><p style="text-align:center">Спасибо за покупку!</p>`);
  w.document.close(); w.focus(); w.print();
}

// ---------- Предзаказы ----------
async function renderPreorders() {
  view.innerHTML = `
    <div class="page-head"><h1>Предзаказы</h1>
      <div class="toolbar">
        <div class="segmented" id="flt"><button data-s="active" class="on">Активные</button><button data-s="done">Выданные</button><button data-s="cancelled">Отменённые</button><button data-s="">Все</button></div>
        ${isOwner() ? exportBtns('preorders') : ''}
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
      const o = rows.find((x) => x.id === Number(b.dataset.fulfill));
      const rest = o.qty * o.product_price - o.deposit;
      if (!(await confirmDialog(`Выдать предзаказ клиенту? Будет создана продажа и товар спишется со склада.${o.deposit ? ` Предоплата ${money(o.deposit)}, к доплате ${money(rest)}.` : ''}`))) return;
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

// ---------- Онлайн-заказы ----------
const NEXT_STATUS = {
  new: ['confirmed', 'Подтвердить'],
  confirmed: ['ready', 'Собран'],
  ready: (o) => (o.delivery === 'delivery' ? ['shipped', 'Передать в доставку'] : ['done', 'Выдан клиенту']),
  shipped: ['done', 'Доставлен'],
};
const nextStep = (o) => { const n = NEXT_STATUS[o.status]; return typeof n === 'function' ? n(o) : n; };

async function renderOrders(id) {
  view.innerHTML = `
    <div class="page-head"><h1>Онлайн-заказы</h1>
      <div class="toolbar">
        <div class="segmented" id="flt"><button data-s="active" class="on">В работе</button><button data-s="done">Выполненные</button><button data-s="cancelled">Отменённые</button><button data-s="">Все</button></div>
        <a class="btn" href="/shop" target="_blank" rel="noopener">Открыть магазин ↗</a>
        ${isOwner() ? exportBtns('orders') : ''}
      </div>
    </div>
    <p class="muted small" style="margin-top:-8px">Покупатели оформляют заказы на странице <a href="/shop" target="_blank">/shop</a>. Товар из заказа сразу откладывается, а при выдаче создаётся продажа и товар списывается со склада.</p>
    <div class="table-wrap" id="list"></div>`;
  let status = 'active';
  const load = guard(async () => {
    const rows = await api(`/orders?status=${status}`);
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>Заказ</th><th>Дата</th><th>Покупатель</th><th>Товары</th><th>Получение</th><th class="num">Сумма</th><th>Статус</th><th></th></tr></thead><tbody>
      ${rows.map((o) => { const n = nextStep(o); return `<tr class="clickable" data-id="${o.id}">
        <td><b>${esc(o.code)}</b></td><td class="small">${dateTime(o.created_at)}</td>
        <td>${esc(o.name)}<div class="muted small">${esc(o.phone)}</div></td><td class="small">${esc(o.items_text)}</td>
        <td class="small">${o.delivery === 'delivery' ? `Доставка<div class="muted">${esc(o.address)}</div>` : 'Самовывоз'}</td>
        <td class="num"><b>${money(o.total)}</b><div class="muted small">${paymentName[o.payment] || ''}</div></td><td>${orderStatus[o.status]}</td>
        <td class="num">${n ? `<button class="sm primary" data-next="${o.id}" data-to="${n[0]}">${n[1]}</button>` : ''}</td></tr>`; }).join('')}
    </tbody></table>` : `<div class="empty">${status === 'active' ? 'Новых заказов нет. Поделитесь ссылкой на магазин с покупателями.' : 'Заказов нет'}</div>`;
    $$('tr[data-id]').forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest('button')) orderCard(Number(tr.dataset.id), load); }));
    $$('[data-next]').forEach((b) => (b.onclick = guard(async () => {
      if (b.dataset.to === 'done' && !(await confirmDialog('Заказ выдан клиенту? Будет создана продажа, товар спишется со склада.'))) return;
      await api(`/orders/${b.dataset.next}/status`, { method: 'POST', body: { status: b.dataset.to } });
      toast('Статус заказа обновлён'); load(); refreshBadges();
    })));
  });
  $$('#flt button').forEach((b) => (b.onclick = () => { status = b.dataset.s; $$('#flt button').forEach((x) => x.classList.toggle('on', x === b)); load(); }));
  await load();
  if (id) orderCard(Number(id), load);
}

async function orderCard(id, onChanged) {
  const o = await api(`/orders/${id}`);
  const n = nextStep(o);
  const active = !['done', 'cancelled'].includes(o.status);
  const body = openModal(`Заказ ${o.code}`, `
    <p class="muted" style="margin-top:0">${dateTime(o.created_at)} · ${orderStatus[o.status]}${o.sale_id ? ` · продажа №${o.sale_id}` : ''}</p>
    <div class="grid halves" style="margin-bottom:12px">
      <div><div class="muted small">Покупатель</div><b>${esc(o.name)}</b><div><a href="tel:${esc(o.phone.replace(/[^+\d]/g, ''))}">${esc(o.phone)}</a>${o.customer_id ? ` · <a href="#/customers/${o.customer_id}">карточка клиента</a>` : ''}</div></div>
      <div><div class="muted small">Получение и оплата</div><b>${o.delivery === 'delivery' ? 'Доставка' : 'Самовывоз'}</b>${o.address ? `<div>${esc(o.address)}</div>` : ''}<div>${paymentName[o.payment] || esc(o.payment)} при получении</div></div>
    </div>
    ${o.comment ? `<div class="alert">${esc(o.comment)}</div>` : ''}
    <div class="table-wrap"><table><thead><tr><th>Товар</th><th class="num">Кол-во</th><th class="num">Цена</th><th class="num">Сумма</th>${active ? '<th class="num">На складе</th>' : ''}</tr></thead><tbody>
      ${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${qty(i.qty)}</td><td class="num">${money(i.price)}</td><td class="num">${money(i.qty * i.price)}</td>${active ? `<td class="num ${i.product_stock < i.qty ? 'down' : ''}">${qty(i.product_stock)}</td>` : ''}</tr>`).join('')}
    </tbody></table></div>
    ${o.delivery_price ? `<p class="num">Доставка: ${money(o.delivery_price)}</p>` : ''}
    <div class="cart-total"><span>Итого</span><span>${money(o.total)}</span></div>
    <div class="form-actions">
      ${active && isOwner() ? '<button class="danger" data-cancel style="margin-right:auto">Отменить заказ</button>' : ''}
      <button data-close>Закрыть</button>
      ${n ? `<button class="primary" data-next="${n[0]}">${n[1]}</button>` : ''}
    </div>`, { wide: true });
  $('[data-next]', body)?.addEventListener('click', guard(async (e) => {
    const to = e.target.dataset.next;
    if (to === 'done' && !(await confirmDialog('Заказ выдан клиенту? Будет создана продажа, товар спишется со склада.'))) return;
    await api(`/orders/${id}/status`, { method: 'POST', body: { status: to } });
    toast('Статус заказа обновлён'); onChanged?.(); refreshBadges(); orderCard(id, onChanged);
  }));
  $('[data-cancel]', body)?.addEventListener('click', guard(async () => {
    if (!(await confirmDialog(`Отменить заказ ${o.code}? Отложенный товар снова станет доступен.`))) return;
    await api(`/orders/${id}/status`, { method: 'POST', body: { status: 'cancelled' } });
    toast('Заказ отменён'); onChanged?.(); refreshBadges();
  }));
}

// ---------- Закупки и поставщики ----------
const purchaseStatus = { draft: '<span class="pill warn">Ожидается</span>', received: '<span class="pill ok">Принята</span>', cancelled: '<span class="pill">Отменена</span>' };

async function renderPurchases(tab = 'list') {
  view.innerHTML = `
    <div class="page-head"><h1>Закупки</h1>
      <div class="toolbar">
        <div class="segmented" id="tabs"><button data-t="list">Закупки</button><button data-t="reorder">Что дозаказать <span class="badge" id="re-count" hidden></span></button><button data-t="suppliers">Поставщики</button></div>
        ${exportBtns('purchases')}
        <button class="primary" id="add">+ Закупка</button>
      </div>
    </div>
    <div id="tab"></div>`;
  $$('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { location.hash = `#/purchases/${b.dataset.t}`; }; });
  $('#add').onclick = () => purchaseForm(null, () => renderPurchases('list'));
  api('/reorder').then((r) => { const el = $('#re-count'); if (el) { el.hidden = !r.length; el.textContent = r.length; } }).catch(() => {});
  if (tab === 'suppliers') return renderSuppliersTab();
  if (tab === 'reorder') return renderReorderTab();
  const rows = await api('/purchases');
  $('#tab').innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>№</th><th>Дата</th><th>Поставщик</th><th>Товары</th><th class="num">Сумма</th><th>Статус</th><th></th></tr></thead><tbody>
    ${rows.map((p) => `<tr class="clickable" data-id="${p.id}"><td>${p.id}</td><td class="small">${dateTime(p.received_at || p.created_at)}</td><td>${esc(p.supplier_name || '—')}</td><td class="small">${esc(p.items_text)}</td><td class="num">${money(p.total)}</td><td>${purchaseStatus[p.status]}</td>
      <td class="num">${p.status === 'draft' ? `<button class="sm primary" data-receive="${p.id}">Принять на склад</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div>` : '<div class="card empty">Закупок пока нет. Создайте первую или откройте «Что дозаказать».</div>';
  $$('tr[data-id]').forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest('button')) purchaseCard(Number(tr.dataset.id)); }));
  $$('[data-receive]').forEach((b) => (b.onclick = guard(async () => {
    if (!(await confirmDialog(`Принять закупку №${b.dataset.receive} на склад? Остатки увеличатся, закупочные цены обновятся.`))) return;
    await api(`/purchases/${b.dataset.receive}/receive`, { method: 'POST' });
    toast('Товар принят на склад'); renderPurchases('list'); refreshBadges();
  })));
}

async function renderReorderTab() {
  const rows = await api('/reorder');
  $('#tab').innerHTML = `
    <p class="muted">Расчёт по продажам за последние 30 дней: сколько товара уходит в день, на сколько дней хватит свободного остатка (без отложенного под предзаказы) и сколько заказать, чтобы хватило на 30 дней. Уже заказанное в ожидаемых закупках учитывается.</p>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th><input type="checkbox" id="all" checked style="width:auto"></th><th>Товар</th><th class="num">Остаток</th><th class="num">Под предзаказ</th><th class="num">Уже заказано</th><th class="num">Продаж в день</th><th class="num">Хватит на</th><th class="num">Заказать</th><th class="num">≈ Сумма</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><input type="checkbox" data-pick="${r.id}" checked style="width:auto"></td><td>${esc(r.name)} ${r.urgent ? '<span class="pill warn">Срочно</span>' : ''}</td>
        <td class="num">${qty(r.stock)}</td><td class="num">${r.reserved ? qty(r.reserved) : '—'}</td><td class="num">${r.on_order ? qty(r.on_order) : '—'}</td>
        <td class="num">${nf.format(r.per_day)}</td><td class="num">${r.days_left === null ? '—' : `${r.days_left} дн.`}</td>
        <td class="num"><input type="number" min="1" step="any" value="${r.suggest}" data-qty="${r.id}" style="width:80px"></td><td class="num muted">${money(r.suggest * r.cost)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="form-actions"><button class="primary" id="make">Создать закупку из выбранного</button></div>` : '<div class="card empty">Сейчас дозаказывать нечего: запасов хватает минимум на 2 недели.</div>'}`;
  if (!rows.length) return;
  $('#all').onchange = (e) => $$('[data-pick]').forEach((c) => (c.checked = e.target.checked));
  $('#make').onclick = () => {
    const items = $$('[data-pick]').filter((c) => c.checked).map((c) => ({ product_id: Number(c.dataset.pick), qty: Number($(`[data-qty="${c.dataset.pick}"]`).value) })).filter((i) => i.qty > 0);
    if (!items.length) return toast('Выберите хотя бы один товар', 'error');
    purchaseForm({ items }, () => { location.hash = '#/purchases/list'; });
  };
}

async function renderSuppliersTab() {
  const rows = await api('/suppliers');
  $('#tab').innerHTML = `
    <div class="toolbar" style="margin-bottom:12px"><button id="add-sup">+ Поставщик</button></div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Поставщик</th><th>Телефон</th><th>Email</th><th class="num">Закупок</th><th class="num">На сумму</th><th>Заметки</th></tr></thead><tbody>
      ${rows.map((x) => `<tr class="clickable" data-id="${x.id}"><td>${esc(x.name)}</td><td>${esc(x.phone)}</td><td>${esc(x.email)}</td><td class="num">${x.purchases_count}</td><td class="num">${money(x.purchases_total)}</td><td class="muted small">${esc(x.notes)}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="card empty">Поставщиков пока нет</div>'}`;
  $('#add-sup').onclick = () => supplierForm(null, renderSuppliersTab);
  $$('tr[data-id]').forEach((tr) => (tr.onclick = () => supplierForm(rows.find((x) => x.id === Number(tr.dataset.id)), renderSuppliersTab)));
}

function supplierForm(x, onSaved) {
  x = x || {};
  const body = openModal(x.id ? 'Поставщик' : 'Новый поставщик', `
    <form class="form">
      <label class="full">Название*<input name="name" required value="${esc(x.name)}"></label>
      <label>Телефон<input name="phone" value="${esc(x.phone)}"></label>
      <label>Email<input name="email" type="email" value="${esc(x.email)}"></label>
      <label class="full">Заметки<textarea name="notes" rows="2">${esc(x.notes)}</textarea></label>
      <div class="full form-actions">${x.id ? '<button type="button" class="danger" data-del style="margin-right:auto">Удалить</button>' : ''}<button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    if (x.id) await api(`/suppliers/${x.id}`, { method: 'PUT', body: data }); else await api('/suppliers', { method: 'POST', body: data });
    closeModal(); toast('Поставщик сохранён'); onSaved?.();
  });
  $('[data-del]', body)?.addEventListener('click', guard(async () => {
    if (!(await confirmDialog(`Удалить поставщика «${x.name}»? Закупки останутся в истории.`))) return;
    await api(`/suppliers/${x.id}`, { method: 'DELETE' }); toast('Поставщик удалён'); onSaved?.();
  }));
}

async function purchaseForm(pu, onSaved) {
  pu = pu || { items: [] };
  const editing = Boolean(pu.id);
  const [suppliers, products] = await Promise.all([api('/suppliers'), api('/products')]);
  const byId = new Map(products.map((p) => [p.id, p]));
  let lines = pu.items.map((i) => ({ product_id: i.product_id, qty: i.qty, cost: i.cost ?? byId.get(i.product_id)?.cost ?? 0 }));
  const body = openModal(editing ? `Закупка №${pu.id}` : 'Новая закупка', `
    <form class="form">
      <label>Поставщик<select name="supplier_id"><option value="">— не указан —</option>${suppliers.map((x) => `<option value="${x.id}" ${x.id === pu.supplier_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label>Комментарий<input name="note" value="${esc(pu.note)}" placeholder="Номер накладной, срок поставки…"></label>
      <label class="full">Добавить товар<select id="add-line"><option value="">— выберите товар —</option>${products.map((p) => `<option value="${p.id}">${esc(p.name)} (остаток ${qty(p.stock)})</option>`).join('')}</select></label>
      <div class="full" id="lines"></div>
      <div class="full cart-total"><span>Сумма закупки</span><span id="ptotal"></span></div>
      <div class="full form-actions"><button type="button" data-close>Отмена</button><button type="button" id="save-draft">Сохранить как ожидаемую</button><button class="primary">Сохранить и принять на склад</button></div>
    </form>`, { wide: true });
  const draw = () => {
    $('#lines', body).innerHTML = lines.length ? `<div class="table-wrap"><table><thead><tr><th>Товар</th><th class="num">Кол-во</th><th class="num">Закупочная цена</th><th class="num">Сумма</th><th></th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td>${esc(byId.get(l.product_id)?.name || '—')}</td><td class="num"><input type="number" min="0" step="any" value="${l.qty}" data-q="${i}" style="width:90px"></td><td class="num"><input type="number" min="0" step="0.01" value="${l.cost}" data-c="${i}" style="width:130px"></td><td class="num">${money(l.qty * l.cost)}</td><td><button type="button" class="icon-btn" data-rm="${i}" aria-label="Убрать">×</button></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Добавьте товары</div>';
    $('#ptotal', body).textContent = money(lines.reduce((s, l) => s + l.qty * l.cost, 0));
    $$('[data-q]', body).forEach((inp) => (inp.onchange = () => { lines[inp.dataset.q].qty = Number(inp.value); draw(); }));
    $$('[data-c]', body).forEach((inp) => (inp.onchange = () => { lines[inp.dataset.c].cost = Number(inp.value); draw(); }));
    $$('[data-rm]', body).forEach((b) => (b.onclick = () => { lines.splice(Number(b.dataset.rm), 1); draw(); }));
  };
  $('#add-line', body).onchange = (e) => {
    const id = Number(e.target.value); if (!id) return;
    if (!lines.some((l) => l.product_id === id)) lines.push({ product_id: id, qty: 1, cost: byId.get(id).cost });
    e.target.value = ''; draw();
  };
  const save = (receive) => guard(async () => {
    const data = { ...formData($('form', body)), items: lines.filter((l) => l.qty > 0) };
    let saved;
    if (editing) {
      saved = await api(`/purchases/${pu.id}`, { method: 'PUT', body: data });
      if (receive) saved = await api(`/purchases/${pu.id}/receive`, { method: 'POST' });
    } else saved = await api('/purchases', { method: 'POST', body: { ...data, receive } });
    closeModal(); toast(receive ? `Закупка №${saved.id} принята на склад` : `Закупка №${saved.id} сохранена`); onSaved?.(); refreshBadges();
  });
  $('#save-draft', body).onclick = save(false);
  $('form', body).onsubmit = (e) => { e.preventDefault(); save(true)(); };
  draw();
}

async function purchaseCard(id) {
  const p = await api(`/purchases/${id}`);
  if (p.status === 'draft') return purchaseForm(p, () => renderPurchases('list'));
  const body = openModal(`Закупка №${p.id}`, `
    <p class="muted" style="margin-top:0">${esc(p.supplier_name || 'Поставщик не указан')} · создана ${dateTime(p.created_at)}${p.received_at ? ' · принята ' + dateTime(p.received_at) : ''} · ${purchaseStatus[p.status]}</p>
    <div class="table-wrap"><table><thead><tr><th>Товар</th><th class="num">Кол-во</th><th class="num">Цена</th><th class="num">Сумма</th></tr></thead><tbody>
      ${p.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${qty(i.qty)}</td><td class="num">${money(i.cost)}</td><td class="num">${money(i.qty * i.cost)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="cart-total"><span>Итого</span><span>${money(p.total)}</span></div>
    ${p.note ? `<p class="muted">${esc(p.note)}</p>` : ''}
    <div class="form-actions"><button data-close>Закрыть</button></div>`);
  return body;
}

// ---------- Расходы ----------
async function renderExpenses() {
  const from = new Date(); from.setDate(1);
  view.innerHTML = `
    <div class="page-head"><h1>Расходы</h1>
      <div class="toolbar">
        <label class="small muted">с <input type="date" id="from" value="${from.toISOString().slice(0, 10)}" style="width:auto"></label>
        <label class="small muted">по <input type="date" id="to" value="${today()}" style="width:auto"></label>
        ${exportBtns('expenses')}
        <button class="primary" id="add">+ Расход</button>
      </div>
    </div>
    <div class="grid two"><div class="table-wrap" id="list"></div><div class="card" id="by-cat"></div></div>`;
  const load = guard(async () => {
    const rows = await api(`/expenses?from=${$('#from').value}&to=${$('#to').value}`);
    const total = rows.reduce((s, e) => s + e.amount, 0);
    const cats = {};
    rows.forEach((e) => (cats[e.category] = (cats[e.category] || 0) + e.amount));
    const max = Math.max(1, ...Object.values(cats));
    $('#list').innerHTML = rows.length ? `<table><thead><tr><th>Дата</th><th>Статья</th><th>Комментарий</th><th class="num">Сумма</th></tr></thead><tbody>
      ${rows.map((e) => `<tr class="clickable" data-id="${e.id}"><td>${date(e.date)}</td><td>${esc(e.category)}</td><td class="muted small">${esc(e.note)}</td><td class="num">${money(e.amount)}</td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Расходов за период нет</div>';
    $('#by-cat').innerHTML = `<h2>Итого: ${money(total)}</h2>` + (Object.keys(cats).length ? Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="hbar"><span>${esc(c)}</span><span class="num small">${money(v)}</span><div class="track"><div class="fill" style="width:${(v / max) * 100}%"></div></div></div>`).join('') : '<div class="empty">Нет данных</div>');
    $$('tr[data-id]').forEach((tr) => (tr.onclick = () => expenseForm(rows.find((e) => e.id === Number(tr.dataset.id)), load)));
  });
  $('#from').onchange = load; $('#to').onchange = load;
  $('#add').onclick = () => expenseForm(null, load);
  await load();
}

async function expenseForm(e, onSaved) {
  e = e || { date: today(), category: 'Прочее' };
  const cats = await api('/expense-categories');
  const body = openModal(e.id ? 'Расход' : 'Новый расход', `
    <form class="form">
      <label>Дата<input name="date" type="date" required value="${esc(e.date)}"></label>
      <label>Сумма, ${esc(state.settings.currency)}*<input name="amount" type="number" min="0.01" step="0.01" required value="${esc(e.amount ?? '')}"></label>
      <label class="full">Статья<input name="category" list="exp-cats" value="${esc(e.category)}"><datalist id="exp-cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <label class="full">Комментарий<input name="note" value="${esc(e.note)}"></label>
      <div class="full form-actions">${e.id ? '<button type="button" class="danger" data-del style="margin-right:auto">Удалить</button>' : ''}<button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  $('form', body).onsubmit = guard(async (ev) => {
    ev.preventDefault();
    const data = formData(ev.target);
    if (e.id) await api(`/expenses/${e.id}`, { method: 'PUT', body: data }); else await api('/expenses', { method: 'POST', body: data });
    closeModal(); toast('Расход сохранён'); onSaved?.();
  });
  $('[data-del]', body)?.addEventListener('click', guard(async () => {
    if (!(await confirmDialog('Удалить этот расход?'))) return;
    await api(`/expenses/${e.id}`, { method: 'DELETE' }); toast('Расход удалён'); onSaved?.();
  }));
}

// ---------- Настройки и сотрудники ----------
const CURRENCIES = [['сум', 'Узбекский сум (сум)'], ['₽', 'Российский рубль (₽)'], ['₸', 'Казахстанский тенге (₸)'], ['$', 'Доллар США ($)'], ['€', 'Евро (€)'], ['сом', 'Киргизский сом (сом)'], ['смн', 'Таджикский сомони (смн)']];
const roleName = { owner: 'Владелец', seller: 'Продавец' };

async function renderSettings() {
  const s = state.settings;
  const known = CURRENCIES.some(([c]) => c === s.currency);
  view.innerHTML = `
    <div class="page-head"><h1>Настройки</h1></div>
    <div class="grid halves">
      ${isOwner() ? `<div class="card">
        <h2>Бизнес</h2>
        <form class="form" id="f">
          <label class="full">Название бизнеса<input name="business_name" value="${esc(s.business_name)}"></label>
          <label>Валюта<select id="cur">${CURRENCIES.map(([c, n]) => `<option value="${esc(c)}" ${c === s.currency ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="" ${known ? '' : 'selected'}>Другая…</option></select></label>
          <label id="cur-own" ${known ? 'hidden' : ''}>Обозначение валюты<input name="currency" value="${esc(s.currency)}" maxlength="8"></label>
          <div class="full form-actions"><button class="primary">Сохранить</button></div>
        </form>
      </div>` : ''}
      <div class="card">
        <h2>Мой пароль</h2>
        <p class="muted small" style="margin-top:-6px">Вы вошли как <b>${esc(state.user.name)}</b> (${esc(state.user.username)}, ${roleName[state.user.role]}).</p>
        <form class="form" id="pw">
          <label class="full">Текущий пароль<input name="old_password" type="password" required autocomplete="current-password"></label>
          <label class="full">Новый пароль (не короче 6 символов)<input name="new_password" type="password" required minlength="6" autocomplete="new-password"></label>
          <div class="full form-actions"><button class="primary">Сменить пароль</button></div>
        </form>
      </div>
    </div>
    ${isOwner() ? `
    <div class="grid halves" style="margin-top:14px">
      <div class="card">
        <h2>Интернет-магазин</h2>
        <p class="muted small" style="margin-top:-6px">Ссылка для покупателей: <a href="/shop" target="_blank">${esc(location.origin)}/shop</a></p>
        <form class="form" id="shop-f">
          <label class="full check"><input type="checkbox" name="shop_enabled" value="1" ${s.shop_enabled === '1' ? 'checked' : ''}> Принимать онлайн-заказы</label>
          <label class="full">О магазине (показывается покупателям)<textarea name="shop_about" rows="2">${esc(s.shop_about)}</textarea></label>
          <label>Телефон<input name="shop_phone" value="${esc(s.shop_phone)}"></label>
          <label>Часы работы<input name="shop_hours" value="${esc(s.shop_hours)}" placeholder="Ежедневно 10:00–20:00"></label>
          <label class="full">Адрес самовывоза<input name="shop_address" value="${esc(s.shop_address)}"></label>
          <label class="full check"><input type="checkbox" name="delivery_enabled" value="1" ${s.delivery_enabled === '1' ? 'checked' : ''}> Есть доставка</label>
          <label>Стоимость доставки<input name="delivery_price" type="number" min="0" step="1" value="${esc(s.delivery_price)}"></label>
          <label>Бесплатно от суммы (0 — нет)<input name="free_delivery_from" type="number" min="0" step="1" value="${esc(s.free_delivery_from)}"></label>
          <div class="full form-actions"><button class="primary">Сохранить</button></div>
        </form>
      </div>
      <div class="card">
        <h2>Уведомления в Telegram</h2>
        <p class="muted small" style="margin-top:-6px">Новые онлайн-заказы будут приходить вам в Telegram.</p>
        <ol class="small muted" style="padding-left:18px;margin-top:0">
          <li>В Telegram откройте <b>@BotFather</b>, отправьте <code>/newbot</code> и скопируйте токен.</li>
          <li>Напишите своему боту любое сообщение.</li>
          <li>Узнайте свой chat_id у бота <b>@userinfobot</b> (или добавьте бота в группу и укажите id группы).</li>
        </ol>
        <form class="form" id="tg-f">
          <label class="full">Токен бота<input name="telegram_bot_token" type="password" autocomplete="off" placeholder="${s.telegram_bot_token_set ? 'Сохранён. Введите новый, чтобы заменить' : '123456:ABC-DEF…'}"></label>
          <label class="full">chat_id<input name="telegram_chat_id" value="${esc(s.telegram_chat_id)}" placeholder="Например, 123456789"></label>
          <div class="full form-actions"><button type="button" id="tg-test" ${s.telegram_bot_token_set ? '' : 'disabled'}>Отправить проверку</button><button class="primary">Сохранить</button></div>
        </form>
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="page-head" style="margin-bottom:8px"><h2 style="margin:0">Сотрудники</h2><button id="add-user">+ Сотрудник</button></div>
      <p class="muted small" style="margin-top:0">Продавец может проводить продажи, вести клиентов и предзаказы. Он не видит дашборд, закупочные цены, расходы и закупки, не может менять товары и отменять продажи.</p>
      <div class="table-wrap" id="users"></div>
    </div>
    <div class="card" style="margin-top:14px">
      <h2>Резервная копия</h2>
      <p class="muted">Все данные хранятся в одном файле базы. Скачивайте копию хотя бы раз в неделю и храните её отдельно (флешка, облако). Чтобы восстановить данные, остановите программу и замените файл <code>business/data/business.db</code> скачанной копией.</p>
      <a class="btn" href="/api/backup">Скачать резервную копию</a>
    </div>` : ''}`;
  if (isOwner()) {
    $('#cur').onchange = (e) => { $('#cur-own').hidden = e.target.value !== ''; if (e.target.value) $('[name=currency]').value = e.target.value; };
    $('#f').onsubmit = guard(async (e) => {
      e.preventDefault();
      const data = formData(e.target);
      if ($('#cur').value) data.currency = $('#cur').value;
      state.settings = await api('/settings', { method: 'PUT', body: data });
      applySettings(); toast('Настройки сохранены');
    });
    $('#shop-f').onsubmit = guard(async (e) => {
      e.preventDefault();
      const data = formData(e.target);
      data.shop_enabled = data.shop_enabled ? '1' : '0'; data.delivery_enabled = data.delivery_enabled ? '1' : '0';
      state.settings = await api('/settings', { method: 'PUT', body: data });
      toast('Настройки магазина сохранены');
    });
    $('#tg-f').onsubmit = guard(async (e) => {
      e.preventDefault();
      state.settings = await api('/settings', { method: 'PUT', body: formData(e.target) });
      toast('Telegram сохранён'); renderSettings();
    });
    $('#tg-test').onclick = guard(async () => { await api('/settings/telegram-test', { method: 'POST' }); toast('Проверочное сообщение отправлено'); });
    const loadUsers = guard(async () => {
      const users = await api('/users');
      $('#users').innerHTML = `<table><thead><tr><th>Имя</th><th>Логин</th><th>Роль</th><th>Статус</th><th>Создан</th></tr></thead><tbody>
        ${users.map((u) => `<tr class="clickable" data-id="${u.id}"><td>${esc(u.name)}${u.id === state.user.id ? ' <span class="muted small">(вы)</span>' : ''}</td><td>${esc(u.username)}</td><td>${roleName[u.role]}</td><td>${u.active ? '<span class="pill ok">Активен</span>' : '<span class="pill">Отключён</span>'}</td><td class="small">${date(u.created_at)}</td></tr>`).join('')}
      </tbody></table>`;
      $$('#users tr[data-id]').forEach((tr) => (tr.onclick = () => userForm(users.find((u) => u.id === Number(tr.dataset.id)), loadUsers)));
    });
    $('#add-user').onclick = () => userForm(null, loadUsers);
    loadUsers();
  }
  $('#pw').onsubmit = guard(async (e) => {
    e.preventDefault();
    await api('/auth/password', { method: 'POST', body: formData(e.target) });
    e.target.reset(); toast('Пароль изменён');
  });
}

function userForm(u, onSaved) {
  const editing = Boolean(u);
  u = u || { role: 'seller', active: 1 };
  const body = openModal(editing ? `Сотрудник: ${u.name}` : 'Новый сотрудник', `
    <form class="form">
      <label class="full">Имя*<input name="name" required value="${esc(u.name)}"></label>
      <label>Логин*<input name="username" required value="${esc(u.username)}" ${editing ? 'disabled' : ''} autocomplete="off"></label>
      <label>Роль<select name="role"><option value="seller">Продавец</option><option value="owner">Владелец</option></select></label>
      <label>${editing ? 'Новый пароль (оставьте пустым, чтобы не менять)' : 'Пароль* (не короче 6 символов)'}<input name="password" type="password" ${editing ? '' : 'required'} minlength="6" autocomplete="new-password"></label>
      ${editing ? `<label>Доступ<select name="active"><option value="1">Активен</option><option value="0">Отключён</option></select></label>` : '<span></span>'}
      <div class="full form-actions"><button type="button" data-close>Отмена</button><button class="primary">Сохранить</button></div>
    </form>`);
  $('[name=role]', body).value = u.role;
  if (editing) $('[name=active]', body).value = u.active ? '1' : '0';
  $('form', body).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    if (editing) { if (!data.password) delete data.password; data.active = data.active === '1'; await api(`/users/${u.id}`, { method: 'PUT', body: data }); }
    else await api('/users', { method: 'POST', body: data });
    closeModal(); toast('Сотрудник сохранён'); onSaved?.();
  });
}

function applySettings() {
  $('#brand-name').textContent = state.settings.business_name;
  document.title = `${state.settings.business_name} · Управление`;
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---------- Вход ----------
async function showAuth() {
  document.body.classList.add('auth-mode');
  closeModal();
  let needsSetup = false;
  try { needsSetup = (await api('/auth/me')).needs_setup; } catch { /* сервер недоступен */ }
  const screen = $('#auth');
  screen.hidden = false;
  screen.innerHTML = `
    <div class="auth-card card">
      <div class="brand" style="padding:0 0 14px"><span class="brand-mark"></span><span>${esc(state.settings.business_name)}</span></div>
      ${needsSetup ? `<h1>Первый запуск</h1><p class="muted">Создайте учётную запись владельца. Позже в настройках можно добавить продавцов.</p>` : '<h1>Вход</h1>'}
      <form class="form" style="grid-template-columns:1fr;margin-top:14px">
        ${needsSetup ? '<label>Ваше имя<input name="name" required autocomplete="name"></label>' : ''}
        <label>Логин<input name="username" required autocomplete="username"></label>
        <label>Пароль${needsSetup ? ' (не короче 6 символов)' : ''}<input name="password" type="password" required ${needsSetup ? 'minlength="6" autocomplete="new-password"' : 'autocomplete="current-password"'}></label>
        ${needsSetup ? '<label>Повторите пароль<input name="password2" type="password" required autocomplete="new-password"></label>' : ''}
        <button class="primary" style="justify-content:center;padding:10px;margin-top:4px">${needsSetup ? 'Создать и войти' : 'Войти'}</button>
      </form>
    </div>`;
  $('input', screen).focus();
  $('form', screen).onsubmit = guard(async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    if (needsSetup && data.password !== data.password2) throw new Error('Пароли не совпадают');
    const r = await api(needsSetup ? '/auth/setup' : '/auth/login', { method: 'POST', body: data });
    await startApp(r.user);
  });
}

async function startApp(user) {
  state.user = user;
  $('#auth').hidden = true;
  document.body.classList.remove('auth-mode');
  $$('[data-owner]').forEach((el) => (el.hidden = !isOwner()));
  $('#me').innerHTML = `<div>${esc(user.name)}</div><div class="muted small">${roleName[user.role]}</div>`;
  try { state.settings = await api('/settings'); applySettings(); } catch { /* значения по умолчанию */ }
  router();
}

$('#logout').onclick = guard(async () => {
  await api('/auth/logout', { method: 'POST' });
  state.user = null; state.cart = [];
  location.hash = '';
  showAuth();
});

// ---------- Запуск ----------
(async () => {
  try {
    const me = await api('/auth/me');
    checkServerVersion(me);
    if (me.user) await startApp(me.user); else showAuth();
  } catch (e) { showNoServer(); }
})();

// Страница открыта не через сервер программы (двойной щелчок по index.html, Live Server в VS Code и т.п.)
function showNoServer() {
  document.body.classList.add('auth-mode');
  const screen = $('#auth');
  screen.hidden = false;
  screen.innerHTML = `
    <div class="auth-card card" style="width:min(560px,100%)">
      <h1>Сервер программы не запущен</h1>
      <p>Эту страницу нельзя открывать напрямую как файл или через Live Server: ей нужен сервер программы, который хранит данные.</p>
      <ol style="padding-left:20px;line-height:1.7">
        <li>Установите Node.js версии 22 или новее с <a href="https://nodejs.org" target="_blank" rel="noopener">nodejs.org</a> (кнопка LTS).</li>
        <li>Откройте папку <code>business</code> и дважды щёлкните <code>start.bat</code>. Не закрывайте чёрное окно, пока работаете.</li>
        <li>Сайт откроется сам по адресу <a href="http://localhost:3000">http://localhost:3000</a>.</li>
      </ol>
    </div>`;
}

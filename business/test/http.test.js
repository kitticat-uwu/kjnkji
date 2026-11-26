import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server/server.js';

let server, base;
before(async () => {
  server = createServer(':memory:', { demo: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = async (path, { method = 'GET', body, cookie } = {}) => {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
};

test('вход, роли и защита API', async () => {
  assert.equal((await call('/api/customers')).status, 401);
  assert.equal((await call('/api/auth/me')).data.needs_setup, true);
  assert.equal((await call('/api/auth/setup', { method: 'POST', body: { username: 'owner', password: '123' } })).status, 400);

  const setup = await call('/api/auth/setup', { method: 'POST', body: { username: 'owner', name: 'Матин', password: 'secret123' } });
  assert.equal(setup.status, 201);
  const owner = setup.cookie;
  assert.match(owner, /^sid=[a-f0-9]{64}$/);
  assert.equal((await call('/api/auth/setup', { method: 'POST', body: { username: 'x', password: 'secret123' } })).status, 400);

  assert.equal((await call('/api/auth/me', { cookie: owner })).data.user.role, 'owner');
  assert.equal((await call('/api/users', { method: 'POST', cookie: owner, body: { username: 'seller1', name: 'Продавец', password: 'pass1234', role: 'seller' } })).status, 201);
  const p = (await call('/api/products', { method: 'POST', cookie: owner, body: { name: 'Товар', price: 100, cost: 70, stock: 3 } })).data;

  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'seller1', password: 'wrong' } })).status, 401);
  const seller = (await call('/api/auth/login', { method: 'POST', body: { username: 'seller1', password: 'pass1234' } })).cookie;

  assert.equal((await call('/api/dashboard', { cookie: seller })).status, 403);
  assert.equal((await call('/api/products', { method: 'POST', cookie: seller, body: { name: 'X' } })).status, 403);
  const list = (await call('/api/products', { cookie: seller })).data;
  assert.equal(list[0].cost, undefined, 'продавец не видит закупочную цену');

  const sale = await call('/api/sales', { method: 'POST', cookie: seller, body: { items: [{ product_id: p.id, qty: 1 }] } });
  assert.equal(sale.status, 201);
  assert.equal(sale.data.user_name, 'Продавец');
  assert.equal(sale.data.cost_total, undefined);

  // Изменяющие запросы не в JSON отклоняются (защита от CSRF)
  const form = await fetch(base + '/api/customers', { method: 'POST', headers: { Cookie: owner, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'name=x' });
  assert.equal(form.status, 415);

  // Интернет-магазин работает без входа и не раскрывает закупочные цены
  const shopProducts = (await call('/api/shop/products')).data;
  assert.equal(shopProducts[0].cost, undefined);
  assert.equal(shopProducts[0].stock, undefined);
  const order = await call('/api/shop/orders', { method: 'POST', body: { name: 'Покупатель', phone: '+998 90 000 11 22', items: [{ product_id: p.id, qty: 1 }] } });
  assert.equal(order.status, 201);
  assert.match(order.data.code, /^[A-Z0-9]{6}$/);
  assert.equal((await call('/api/orders')).status, 401);
  const orders = (await call('/api/orders?status=new', { cookie: seller })).data;
  assert.equal(orders.length, 1);
  assert.equal((await call(`/api/orders/${orders[0].id}/status`, { method: 'POST', cookie: seller, body: { status: 'cancelled' } })).status, 403);
  assert.equal((await call(`/api/orders/${orders[0].id}/status`, { method: 'POST', cookie: seller, body: { status: 'confirmed' } })).status, 201);
  const shopPage = await fetch(base + '/shop');
  assert.match(await shopPage.text(), /shop\.js/);

  await call('/api/auth/logout', { method: 'POST', cookie: seller });
  assert.equal((await call('/api/customers', { cookie: seller })).status, 401);
});

test('Excel: выгрузка и импорт через HTTP только для владельца', async () => {
  const login = await call('/api/auth/login', { method: 'POST', body: { username: 'owner', password: 'secret123' } });
  const owner = login.cookie;
  const x = await fetch(base + '/api/export/report.xlsx?days=30', { headers: { Cookie: owner } });
  assert.equal(x.status, 200);
  assert.match(x.headers.get('content-type'), /spreadsheetml/);
  const buf = Buffer.from(await x.arrayBuffer());
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal((await fetch(base + '/api/export/report.xlsx')).status, 401);
  assert.equal((await fetch(base + '/api/template/products.xlsx', { headers: { Cookie: owner } })).status, 200);
  const file = Buffer.from('Название;Цена;Остаток\nИмпорт-товар;10;3\n').toString('base64');
  const dry = await call('/api/import/products', { method: 'POST', cookie: owner, body: { file } });
  assert.equal(dry.data.dry_run, true);
  assert.equal(dry.data.created, 1);
  const done = await call('/api/import/products', { method: 'POST', cookie: owner, body: { file, dry_run: false } });
  assert.equal(done.data.created, 1);
  assert.equal((await call('/api/import/products', { method: 'POST', cookie: owner, body: {} })).status, 400);
});

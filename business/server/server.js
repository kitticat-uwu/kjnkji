// HTTP-сервер: отдаёт сайт (папка public) и REST API по адресу /api/*.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApi, HttpError } from './api.js';

// Версия программы. Страница сверяет её с сервером и подсказывает перезапуск, если сервер старый.
export const APP_VERSION = '3.1';
import { createAuth } from './auth.js';
import { seedDemo } from './seed.js';
import { sendTelegram, orderMessage } from './notify.js';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'business.db');
const COOKIE = 'sid';

export function createServer(dbFile = DB_FILE, { demo = process.env.DEMO !== '0' } = {}) {
  const { db, isNew } = openDb(dbFile);
  const api = createApi(db);
  const auth = createAuth(db);
  if (isNew && demo) seedDemo(api);
  const DATA_DIR = path.dirname(dbFile === ':memory:' ? DB_FILE : dbFile);
  const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

  // Ограничение частоты заказов с одного адреса (защита от спама)
  const orderHits = new Map();
  const limitOrders = (ip) => {
    const now = Date.now();
    const hits = (orderHits.get(ip) || []).filter((t) => now - t < 3600000);
    if (hits.length >= 10) throw new HttpError(429, 'Слишком много заказов. Позвоните нам, пожалуйста');
    hits.push(now); orderHits.set(ip, hits);
  };
  const notifyOrder = (order) => {
    const s = api.settings.get({ secrets: true });
    if (!s.telegram_bot_token || !s.telegram_chat_id) return;
    sendTelegram(s.telegram_bot_token, s.telegram_chat_id, orderMessage(order, s.currency))
      .catch((e) => console.error('Telegram:', e.message));
  };

  // Загрузка фото товара: data URL (jpeg/png/webp) → файл в data/uploads
  const saveImage = (productId, dataUrl) => {
    const m = String(dataUrl || '').match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw new HttpError(400, 'Поддерживаются изображения JPG, PNG или WEBP');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 3 * 1024 * 1024) throw new HttpError(413, 'Фото больше 3 МБ, уменьшите его');
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const file = `p${productId}-${crypto.randomBytes(6).toString('hex')}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
    const { old } = api.products.setImage(productId, `/uploads/${file}`);
    removeUpload(old);
    return api.products.get(productId);
  };
  const removeUpload = (url) => {
    const m = String(url || '').match(/^\/uploads\/([\w.-]+)$/);
    if (m) fs.rm(path.join(UPLOAD_DIR, m[1]), { force: true }, () => {});
  };

  // Маршруты: [метод, шаблон, доступ, обработчик(ctx)]. Доступ: 'public' | 'user' (любой сотрудник) | 'owner'
  const R = [
    ['GET', '/api/auth/me', 'public', ({ user }) => ({ user, needs_setup: auth.needsSetup(), app_version: APP_VERSION })],
    ['POST', '/api/auth/setup', 'public', ({ body, res }) => withCookie(res, auth.setup(body))],
    ['POST', '/api/auth/login', 'public', ({ body, res, ip }) => withCookie(res, auth.login(body, ip))],
    ['POST', '/api/auth/logout', 'public', ({ token, res }) => { auth.logout(token); setCookie(res, '', 0); return { ok: true }; }],
    ['POST', '/api/auth/password', 'user', ({ user, body }) => auth.changePassword(user.id, body)],

    ['GET', '/api/users', 'owner', () => auth.list()],
    ['POST', '/api/users', 'owner', ({ body }) => auth.create(body)],
    ['PUT', '/api/users/:id', 'owner', ({ p, body, user }) => auth.update(p.id, body, user.id)],

    ['GET', '/api/settings', 'user', () => api.settings.get()],
    ['PUT', '/api/settings', 'owner', ({ body }) => api.settings.update(body)],
    ['POST', '/api/settings/telegram-test', 'owner', async () => {
      const s = api.settings.get({ secrets: true });
      try { await sendTelegram(s.telegram_bot_token, s.telegram_chat_id, `✅ ${s.business_name}: уведомления о заказах подключены`); }
      catch (e) { throw new HttpError(400, `Не удалось отправить: ${e.message}`); }
      return { ok: true };
    }],

    // Интернет-магазин (без входа)
    ['GET', '/api/shop/info', 'public', () => api.shop.info()],
    ['GET', '/api/shop/products', 'public', () => api.shop.products()],
    ['POST', '/api/shop/orders', 'public', ({ body, ip }) => {
      limitOrders(ip);
      const order = api.shop.placeOrder(body);
      notifyOrder(order);
      return { code: order.code, total: order.total };
    }],
    ['POST', '/api/shop/track', 'public', ({ body }) => api.shop.track(body.code, body.phone)],

    // Онлайн-заказы в админке
    ['GET', '/api/orders', 'user', ({ q }) => api.orders.list(q)],
    ['GET', '/api/orders/:id', 'user', ({ p }) => api.orders.get(p.id)],
    ['POST', '/api/orders/:id/status', 'user', ({ p, body, user }) => {
      if (body.status === 'cancelled' && user.role !== 'owner') throw new HttpError(403, 'Отменить заказ может только владелец');
      return api.orders.setStatus(p.id, body.status, user.id);
    }],
    ['GET', '/api/dashboard', 'owner', ({ q }) => api.dashboard(q)],
    ['GET', '/api/reorder', 'owner', ({ q }) => api.reorder(q)],

    ['GET', '/api/customers', 'user', ({ q }) => api.customers.list(q)],
    ['POST', '/api/customers', 'user', ({ body }) => api.customers.create(body)],
    ['GET', '/api/customers/:id', 'user', ({ p }) => api.customers.get(p.id)],
    ['PUT', '/api/customers/:id', 'user', ({ p, body }) => api.customers.update(p.id, body)],
    ['DELETE', '/api/customers/:id', 'owner', ({ p }) => api.customers.remove(p.id)],
    ['POST', '/api/customers/:id/payments', 'user', ({ p, body }) => api.customers.addPayment(p.id, body)],

    ['GET', '/api/products', 'user', ({ q, user }) => hideCost(user, api.products.list(q))],
    ['GET', '/api/products/by-code', 'user', ({ q, user }) => hideCost(user, api.products.byCode(q.code))],
    ['POST', '/api/products', 'owner', ({ body }) => api.products.create(body)],
    ['POST', '/api/import/products', 'owner', ({ body }) => importFile('products', body)],
    ['POST', '/api/import/customers', 'owner', ({ body }) => importFile('customers', body)],
    ['POST', '/api/products/:id/image', 'owner', ({ p, body }) => saveImage(p.id, body.data)],
    ['DELETE', '/api/products/:id/image', 'owner', ({ p }) => { const { old } = api.products.setImage(p.id, ''); removeUpload(old); return api.products.get(p.id); }],
    ['GET', '/api/products/:id', 'user', ({ p, user }) => hideCost(user, api.products.get(p.id))],
    ['PUT', '/api/products/:id', 'owner', ({ p, body }) => api.products.update(p.id, body)],
    ['DELETE', '/api/products/:id', 'owner', ({ p }) => api.products.remove(p.id)],
    ['POST', '/api/products/:id/stock', 'owner', ({ p, body }) => api.products.stock(p.id, body)],

    ['GET', '/api/sales', 'user', ({ q, user }) => hideCost(user, api.sales.list(q))],
    ['POST', '/api/sales', 'user', ({ body, user }) => hideCost(user, api.sales.create({ ...body, user_id: user.id }))],
    ['GET', '/api/sales/:id', 'user', ({ p, user }) => hideCost(user, api.sales.get(p.id))],
    ['POST', '/api/sales/:id/cancel', 'owner', ({ p }) => api.sales.cancel(p.id)],

    ['GET', '/api/preorders', 'user', ({ q }) => api.preorders.list(q)],
    ['POST', '/api/preorders', 'user', ({ body }) => api.preorders.create(body)],
    ['GET', '/api/preorders/:id', 'user', ({ p }) => api.preorders.get(p.id)],
    ['PUT', '/api/preorders/:id', 'user', ({ p, body }) => api.preorders.update(p.id, body)],
    ['DELETE', '/api/preorders/:id', 'owner', ({ p }) => api.preorders.remove(p.id)],
    ['POST', '/api/preorders/:id/fulfill', 'user', ({ p, user }) => api.preorders.fulfill(p.id, user.id)],

    ['GET', '/api/suppliers', 'owner', () => api.suppliers.list()],
    ['POST', '/api/suppliers', 'owner', ({ body }) => api.suppliers.create(body)],
    ['PUT', '/api/suppliers/:id', 'owner', ({ p, body }) => api.suppliers.update(p.id, body)],
    ['DELETE', '/api/suppliers/:id', 'owner', ({ p }) => api.suppliers.remove(p.id)],

    ['GET', '/api/purchases', 'owner', ({ q }) => api.purchases.list(q)],
    ['POST', '/api/purchases', 'owner', ({ body }) => api.purchases.create(body)],
    ['GET', '/api/purchases/:id', 'owner', ({ p }) => api.purchases.get(p.id)],
    ['PUT', '/api/purchases/:id', 'owner', ({ p, body }) => api.purchases.update(p.id, body)],
    ['POST', '/api/purchases/:id/receive', 'owner', ({ p }) => api.purchases.receive(p.id)],
    ['POST', '/api/purchases/:id/cancel', 'owner', ({ p }) => api.purchases.cancel(p.id)],

    ['GET', '/api/expenses', 'owner', ({ q }) => api.expenses.list(q)],
    ['GET', '/api/expense-categories', 'owner', () => api.expenses.categories()],
    ['POST', '/api/expenses', 'owner', ({ body }) => api.expenses.create(body)],
    ['PUT', '/api/expenses/:id', 'owner', ({ p, body }) => api.expenses.update(p.id, body)],
    ['DELETE', '/api/expenses/:id', 'owner', ({ p }) => api.expenses.remove(p.id)],
  ];
  const routes = R.map(([method, pattern, access, handler]) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '(\\d+)'; }) + '$');
    return { method, re, keys, access, handler };
  });

  function importFile(entity, body) {
    const b64 = String(body.file || '').replace(/^data:[^,]*,/, '');
    if (!b64) throw new HttpError(400, 'Файл не выбран');
    const buf = Buffer.from(b64, 'base64');
    if (buf.length > 10e6) throw new HttpError(413, 'Файл больше 10 МБ');
    return api.importTable(entity, buf, { dryRun: body.dry_run !== false });
  }

  // Продавцу не показываем закупочные цены и себестоимость
  function hideCost(user, data) {
    if (user.role === 'owner') return data;
    const strip = (o) => { if (o && typeof o === 'object') { delete o.cost; delete o.cost_total; if (Array.isArray(o.items)) o.items.forEach(strip); } return o; };
    return Array.isArray(data) ? data.map(strip) : strip(data);
  }

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
  const SECURITY_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };

  function setCookie(res, token, maxAgeSec) {
    const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${secure}`);
  }
  function withCookie(res, { user, token }) {
    setCookie(res, token, auth.SESSION_DAYS * 86400);
    return { user };
  }
  const readCookie = (req) => {
    const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
    return m ? m[1] : null;
  };

  const send = (res, status, data, type = 'application/json; charset=utf-8', extra = {}) => {
    const body = typeof data === 'string' ? data : JSON.stringify(data);
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra });
    res.end(body);
  };

  const readBody = (req, limit = 1e6) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Слишком большой запрос')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Некорректный JSON')); }
    });
    req.on('error', reject);
  });

  const requireAccess = (access, user) => {
    if (access === 'public') return;
    if (!user) throw new HttpError(401, 'Требуется вход в систему');
    if (access === 'owner' && user.role !== 'owner') throw new HttpError(403, 'Недостаточно прав: раздел доступен только владельцу');
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        const token = readCookie(req);
        const user = auth.userByToken(token);
        // Защита от CSRF: изменяющие запросы принимаются только как JSON
        if (!['GET', 'HEAD'].includes(req.method) && !String(req.headers['content-type'] || '').startsWith('application/json')) {
          throw new HttpError(415, 'Ожидается JSON');
        }

        const exp = url.pathname.match(/^\/api\/(export|template)\/(\w+)\.(csv|xlsx)$/);
        if (exp && req.method === 'GET') {
          requireAccess('owner', user);
          const [, kind, name, ext] = exp;
          const q = Object.fromEntries(url.searchParams);
          const stamp = new Date().toISOString().slice(0, 10);
          const file = `${kind === 'template' ? 'template-' : ''}${name}-${stamp}.${ext}`;
          const disp = { 'Content-Disposition': `attachment; filename="${file}"` };
          if (ext === 'csv' && kind === 'export') return send(res, 200, api.exportCsv(name, q), 'text/csv; charset=utf-8', disp);
          if (ext === 'xlsx') {
            const data = kind === 'template' ? api.importTemplate(name) : name === 'report' ? api.reportXlsx(q) : api.exportXlsx(name, q);
            res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Cache-Control': 'no-store', ...disp, ...SECURITY_HEADERS });
            return res.end(data);
          }
          throw new HttpError(404, 'Неизвестный формат');
        }
        if (url.pathname === '/api/backup' && req.method === 'GET') {
          requireAccess('owner', user);
          const tmp = path.join(path.dirname(dbFile === ':memory:' ? DB_FILE : dbFile), `backup-${Date.now()}.db`);
          db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
          const data = fs.readFileSync(tmp); fs.unlinkSync(tmp);
          const stamp = new Date().toISOString().slice(0, 10);
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="business-${stamp}.db"`, ...SECURITY_HEADERS });
          return res.end(data);
        }

        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = url.pathname.match(r.re);
          if (!m) continue;
          requireAccess(r.access, user);
          const p = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
          const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req, url.pathname.endsWith('/image') ? 5e6 : url.pathname.startsWith('/api/import/') ? 15e6 : 1e6) : {};
          const result = await r.handler({ p, q: Object.fromEntries(url.searchParams), body, user, token, res, ip: req.socket.remoteAddress || '' });
          return send(res, req.method === 'POST' ? 201 : 200, result);
        }
        throw new HttpError(404, 'Метод API не найден');
      }

      // Фото товаров
      const up = url.pathname.match(/^\/uploads\/([\w.-]+)$/);
      if (up) {
        const f = path.join(UPLOAD_DIR, up[1]);
        if (!fs.existsSync(f)) throw new HttpError(404, 'Нет файла');
        const ext = path.extname(f).slice(1);
        res.writeHead(200, { 'Content-Type': `image/${ext === 'jpg' ? 'jpeg' : ext}`, 'Cache-Control': 'public, max-age=86400', ...SECURITY_HEADERS });
        return fs.createReadStream(f).pipe(res);
      }
      // Интернет-магазин для покупателей
      if (url.pathname === '/shop' || url.pathname === '/shop/') {
        res.writeHead(200, { 'Content-Type': MIME['.html'], ...SECURITY_HEADERS });
        return fs.createReadStream(path.join(PUBLIC_DIR, 'shop.html')).pipe(res);
      }
      // Статические файлы сайта
      let file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(url.pathname)));
      if (!file.startsWith(PUBLIC_DIR)) throw new HttpError(403, 'Доступ запрещён');
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC_DIR, 'index.html');
      // no-cache: после обновления программы браузер сразу берёт новые файлы
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Внутренняя ошибка сервера' : e.message });
      else res.end();
    }
  });
  server.db = db;
  server.api = api;
  server.auth = auth;
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createServer();
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`\nПорт ${PORT} уже занят: скорее всего, программа уже запущена в другом окне.`);
      console.error('Закройте старое чёрное окно программы (или перезагрузите компьютер) и запустите start.bat снова.\n');
    } else console.error(e);
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    console.log(`Бизнес-система запущена: http://localhost:${PORT}`);
    console.log(`Интернет-магазин для покупателей: http://localhost:${PORT}/shop`);
    console.log(`База данных: ${DB_FILE}`);
    if (server.auth.needsSetup()) console.log('Первый запуск: откройте сайт и создайте учётную запись владельца.');
  });
}

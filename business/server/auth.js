// Пользователи, пароли и сессии. Пароли хранятся только в виде хеша scrypt с солью.
import crypto from 'node:crypto';
import { HttpError } from './api.js';

const SESSION_DAYS = 30;
const MAX_FAILS = 8;           // попыток входа
const LOCK_MS = 10 * 60 * 1000; // на 10 минут после превышения

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [algo, saltHex, hashHex] = String(stored).split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active, created_at: u.created_at });

export function createAuth(db) {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const fails = new Map(); // ключ: IP, значение: { count, until }

  const validatePassword = (p) => {
    if (String(p || '').length < 6) throw new HttpError(400, 'Пароль должен быть не короче 6 символов');
    return String(p);
  };
  const validateUsername = (u) => {
    const s = String(u || '').trim();
    if (!/^[\p{L}\p{N}._-]{3,32}$/u.test(s)) throw new HttpError(400, 'Логин: 3–32 символа, буквы, цифры, точка, дефис или подчёркивание');
    return s;
  };
  const getUser = (id) => {
    const u = one('SELECT * FROM users WHERE id = ?', id);
    if (!u) throw new HttpError(404, 'Сотрудник не найден');
    return u;
  };
  const activeOwners = () => one("SELECT COUNT(*) AS n FROM users WHERE role = 'owner' AND active = 1").n;

  const createSession = (userId) => {
    const token = crypto.randomBytes(32).toString('hex');
    run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)', token, userId, Date.now() + SESSION_DAYS * 86400000);
    return token;
  };

  return {
    SESSION_DAYS,
    needsSetup: () => one('SELECT COUNT(*) AS n FROM users').n === 0,

    // Первый запуск: создание владельца
    setup(b) {
      if (one('SELECT COUNT(*) AS n FROM users').n) throw new HttpError(400, 'Владелец уже создан');
      const name = String(b.name || '').trim() || 'Владелец';
      const r = run("INSERT INTO users (username, name, role, password_hash) VALUES (?,?, 'owner', ?)",
        validateUsername(b.username), name, hashPassword(validatePassword(b.password)));
      const user = getUser(r.lastInsertRowid);
      return { user: publicUser(user), token: createSession(user.id) };
    },

    login(b, ip = '') {
      const f = fails.get(ip);
      if (f && f.until > Date.now()) throw new HttpError(429, 'Слишком много неудачных попыток. Попробуйте через 10 минут');
      const u = one('SELECT * FROM users WHERE username = ? AND active = 1', String(b.username || '').trim());
      if (!u || !verifyPassword(b.password || '', u.password_hash)) {
        const cur = f && f.until > Date.now() - LOCK_MS ? f : { count: 0, until: 0 };
        cur.count++;
        if (cur.count >= MAX_FAILS) { cur.until = Date.now() + LOCK_MS; cur.count = 0; }
        fails.set(ip, cur);
        throw new HttpError(401, 'Неверный логин или пароль');
      }
      fails.delete(ip);
      return { user: publicUser(u), token: createSession(u.id) };
    },

    logout(token) { if (token) run('DELETE FROM sessions WHERE token = ?', token); },

    userByToken(token) {
      if (!token) return null;
      const u = one(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`, token, Date.now());
      return publicUser(u);
    },

    changePassword(userId, b) {
      const u = getUser(userId);
      if (!verifyPassword(b.old_password || '', u.password_hash)) throw new HttpError(400, 'Текущий пароль указан неверно');
      run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(validatePassword(b.new_password)), userId);
      return { ok: true };
    },

    // ----- Управление сотрудниками (только владелец) -----
    list: () => all('SELECT * FROM users ORDER BY role, name').map(publicUser),
    create(b) {
      const role = b.role === 'owner' ? 'owner' : 'seller';
      const username = validateUsername(b.username);
      if (one('SELECT id FROM users WHERE username = ?', username)) throw new HttpError(400, 'Такой логин уже занят');
      const name = String(b.name || '').trim();
      if (!name) throw new HttpError(400, 'Укажите имя сотрудника');
      const r = run('INSERT INTO users (username, name, role, password_hash) VALUES (?,?,?,?)',
        username, name, role, hashPassword(validatePassword(b.password)));
      return publicUser(getUser(r.lastInsertRowid));
    },
    update(id, b, actingUserId) {
      const u = getUser(id);
      const role = b.role === undefined ? u.role : (b.role === 'owner' ? 'owner' : 'seller');
      const active = b.active === undefined ? u.active : (b.active && b.active !== '0' ? 1 : 0);
      if (u.role === 'owner' && u.active && (role !== 'owner' || !active) && activeOwners() <= 1) {
        throw new HttpError(400, 'Должен остаться хотя бы один активный владелец');
      }
      if (id === actingUserId && !active) throw new HttpError(400, 'Нельзя отключить самого себя');
      const name = String(b.name ?? u.name).trim() || u.name;
      run('UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?', name, role, active, id);
      if (b.password) run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(validatePassword(b.password)), id);
      if (!active || b.password) run('DELETE FROM sessions WHERE user_id = ?', id);
      return publicUser(getUser(id));
    },
  };
}

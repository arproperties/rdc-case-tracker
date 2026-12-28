// Passwords, sessions and access checks.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { pool } from './db.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'rdc_sess';
const IDLE_HOURS = 8;
const SECURE = process.env.SESSION_SECURE === 'true';

// ---------- Passwords (scrypt, built into Node) ----------
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, saltHex, keyHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !keyHex) return false;
  const key = await scrypt(pw, Buffer.from(saltHex, 'hex'), 64);
  const want = Buffer.from(keyHex, 'hex');
  return want.length === key.length && crypto.timingSafeEqual(key, want);
}

// ---------- Sessions (stored in the database, token kept only as a hash) ----------
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
function setCookie(res, value, maxAgeSec) {
  res.append('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE ? '; Secure' : ''}`);
}

export async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const csrf = crypto.randomBytes(32).toString('hex');
  await pool.query(`INSERT INTO sessions (id, user_id, csrf, expires_at) VALUES ($1, $2, $3, now() + interval '${IDLE_HOURS} hours')`,
    [sha(token), userId, csrf]);
  await pool.query('DELETE FROM sessions WHERE expires_at < now()'); // tidy up
  setCookie(res, token, IDLE_HOURS * 3600);
}

export async function endSession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await pool.query('DELETE FROM sessions WHERE id = $1', [sha(token)]);
  setCookie(res, '', 0);
}

/** Middleware: sets req.user = {id, username, name, role} and req.csrf when logged in. */
export async function loadSession(req, res, next) {
  try {
    const token = readCookie(req, COOKIE);
    if (token) {
      const { rows } = await pool.query(
        `UPDATE sessions s SET expires_at = now() + interval '${IDLE_HOURS} hours'
           FROM users u
          WHERE s.id = $1 AND s.expires_at > now() AND u.id = s.user_id
        RETURNING u.id, u.username, u.name, u.role, s.csrf`, [sha(token)]);
      if (rows[0]) {
        const { csrf, ...user } = rows[0];
        req.user = user; req.csrf = csrf;
      }
    }
    next();
  } catch (e) { next(e); }
}

export function requireLogin(json) {
  return (req, res, next) => {
    if (req.user) return next();
    if (json) return res.status(401).json({ error: 'Please log in again.' });
    res.redirect('/login');
  };
}

export function requireAdmin(json) {
  return (req, res, next) => {
    if (!req.user) return json ? res.status(401).json({ error: 'Please log in again.' }) : res.redirect('/login');
    if (req.user.role !== 'admin') return json ? res.status(403).json({ error: 'Only admins can change cases.' }) : res.status(403).send('Admins only.');
    next();
  };
}

/** For JSON writes: the X-CSRF header must match the session. For forms: the csrf field. */
export function checkCsrf(req) {
  if (!req.csrf) return false;
  const sent = Buffer.from(String(req.get('X-CSRF') || (req.body && req.body.csrf) || ''));
  const want = Buffer.from(req.csrf);
  return sent.length === want.length && crypto.timingSafeEqual(sent, want);
}

// ---------- Login throttling (per IP, in memory) ----------
const fails = new Map();
export function tooManyFails(ip) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.at > 15 * 60e3) { fails.delete(ip); return false; }
  return f.n >= 8;
}
export function noteFail(ip) { const f = fails.get(ip) || { n: 0, at: Date.now() }; f.n++; f.at = Date.now(); fails.set(ip, f); }
export function clearFails(ip) { fails.delete(ip); }

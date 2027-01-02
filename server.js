// RDC Case Tracker — Node.js + PostgreSQL.
//   npm start            then open http://localhost:3000
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { pool, UserError } from './lib/db.js';
import { hashPassword, verifyPassword, startSession, endSession, loadSession, requireLogin, requireAdmin, checkCsrf,
  tooManyFails, noteFail, clearFails } from './lib/auth.js';
import { loadAll, saveCase, deleteCase, addUpdate, toggleSaifsys } from './lib/cases.js';
import { loginPage, setupPage, usersPage, themesPage, emailPage, chatPage } from './lib/pages.js';
import { mailAccount, connectMailbox, disconnectMailbox } from './lib/mail.js';
import { ask, getPrefs, savePrefs } from './lib/chat.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // behind the host's proxy, for the client IP

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use('/assets', express.static(path.join(ROOT, 'public/assets'), { maxAge: '1h' }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(loadSession);

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const userCount = async () => (await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n;

// Login and setup forms need a CSRF token before anyone is logged in: a short-lived cookie pair.
function preCsrf(req, res) {
  let t = (req.headers.cookie || '').match(/(?:^|;\s*)rdc_pre=([a-f0-9]{64})/)?.[1];
  if (!t) {
    t = crypto.randomBytes(32).toString('hex');
    res.append('Set-Cookie', `rdc_pre=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600${process.env.SESSION_SECURE === 'true' ? '; Secure' : ''}`);
  }
  return t;
}
const preOk = req => {
  const t = (req.headers.cookie || '').match(/(?:^|;\s*)rdc_pre=([a-f0-9]{64})/)?.[1];
  return !!t && req.body?.csrf === t;
};

// ---------- First run ----------
app.get('/setup', wrap(async (req, res) => {
  if (await userCount()) return res.redirect('/login');
  res.send(setupPage({ csrf: preCsrf(req, res) }));
}));
app.post('/setup', wrap(async (req, res) => {
  if (await userCount()) return res.redirect('/login');
  const v = { name: String(req.body.name || '').trim(), username: String(req.body.username || '').trim() };
  const pw = String(req.body.password || '');
  let error = '';
  if (!preOk(req)) error = 'The form expired. Please try again.';
  else if (!/^[A-Za-z0-9._-]{3,50}$/.test(v.username)) error = 'Username: 3–50 letters, numbers, dots or dashes.';
  else if (!v.name) error = 'Add your name.';
  else if (pw.length < 10) error = 'Password: at least 10 characters.';
  if (error) return res.status(400).send(setupPage({ csrf: preCsrf(req, res), error, v }));
  await pool.query(`INSERT INTO users (username, name, password_hash, role) SELECT $1, $2, $3, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)`,
    [v.username, v.name, await hashPassword(pw)]);
  res.redirect('/login');
}));

// ---------- Login / logout ----------
app.get('/login', wrap(async (req, res) => {
  if (!(await userCount())) return res.redirect('/setup');
  if (req.user) return res.redirect('/');
  res.send(loginPage({ csrf: preCsrf(req, res) }));
}));
app.post('/login', wrap(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const again = error => res.status(400).send(loginPage({ csrf: preCsrf(req, res), error, username }));
  if (!preOk(req)) return again('The form expired. Please try again.');
  if (tooManyFails(req.ip)) return again('Too many wrong tries. Wait 15 minutes and try again.');
  const { rows } = await pool.query('SELECT id, password_hash FROM users WHERE username = $1', [username]);
  if (!rows[0] || !(await verifyPassword(String(req.body.password || ''), rows[0].password_hash))) {
    noteFail(req.ip);
    return again('Wrong username or password.');
  }
  clearFails(req.ip);
  await pool.query('UPDATE users SET last_login = now() WHERE id = $1', [rows[0].id]);
  await startSession(res, rows[0].id);
  res.redirect('/');
}));
app.post('/logout', wrap(async (req, res) => {
  if (req.user && checkCsrf(req)) await endSession(req, res);
  res.redirect('/login');
}));

// ---------- Main page ----------
app.get('/', requireLogin(false), (req, res) => {
  res.set('Cache-Control', 'no-store').sendFile(path.join(ROOT, 'public/index.html'));
});

// ---------- API ----------
app.get('/api/load', requireLogin(true), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store').json({ ...(await loadAll()), user: req.user, csrf: req.csrf });
}));

// ---------- AI chat and email (every logged-in person; read-only for cases and mail) ----------
app.get('/chat', requireLogin(false), wrap(async (req, res) => {
  const [account, prefs] = await Promise.all([mailAccount(req.user.id), getPrefs(req.user.id)]);
  res.set('Cache-Control', 'no-store').send(chatPage({ csrf: req.csrf, me: req.user, account, prefs }));
}));
// One question at a time per person: each one can run many lookups and costs API credit.
const asking = new Set();
app.post('/api/chat', requireLogin(true), wrap(async (req, res) => {
  if (!checkCsrf(req)) return res.status(419).json({ error: 'Your session expired. Reload the page.' });
  if (asking.has(req.user.id)) return res.status(429).json({ error: 'Still answering your last question.' });
  asking.add(req.user.id);
  try { res.json(await ask(req.user, req.body?.history, req.body?.context)); } finally { asking.delete(req.user.id); }
}));
app.post('/api/chat-prefs', requireLogin(true), wrap(async (req, res) => {
  if (!checkCsrf(req)) return res.status(419).json({ error: 'Your session expired. Reload the page.' });
  await savePrefs(req.user.id, req.body?.instructions);
  res.json({ ok: true });
}));

app.get('/email', requireLogin(false), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store').send(emailPage({ csrf: req.csrf, me: req.user, account: await mailAccount(req.user.id) }));
}));
app.post('/email', requireLogin(false), wrap(async (req, res) => {
  const b = req.body || {};
  const again = async extra => res.status(extra.error ? 400 : 200).send(emailPage({ csrf: req.csrf, me: req.user, account: await mailAccount(req.user.id), ...extra }));
  if (!checkCsrf(req)) return again({ error: 'The form expired. Please try again.' });
  if (b.do === 'disconnect') { await disconnectMailbox(req.user.id); return again({ ok: 'Mailbox disconnected. Its password was deleted.' }); }
  try {
    await connectMailbox(req.user.id, b);
    again({ ok: 'Connected. The AI chat can now read this mailbox.' });
  } catch (e) {
    if (e instanceof UserError) return again({ error: e.message, v: { email: b.email, host: b.host, port: b.port, username: b.username } });
    throw e;
  }
}));

const ACTIONS = { save_case: saveCase, delete_case: deleteCase, add_update: addUpdate, toggle_saifsys: toggleSaifsys };
app.post('/api/:action', requireAdmin(true), wrap(async (req, res) => {
  const fn = ACTIONS[req.params.action];
  if (!fn) return res.status(404).json({ error: 'Unknown request.' });
  if (!checkCsrf(req)) return res.status(419).json({ error: 'Your session expired. Reload the page.' });
  await fn(req.body || {}, req.user);
  res.json({ ok: true });
}));

// ---------- Staff accounts (admins) ----------
async function renderUsers(req, res, extra = {}) {
  const { rows } = await pool.query('SELECT id, username, name, role, last_login FROM users ORDER BY name');
  res.status(extra.error ? 400 : 200).send(usersPage({ csrf: req.csrf, me: req.user, users: rows, ...extra }));
}
app.get('/themes', requireLogin(false), (req, res) => res.set('Cache-Control', 'no-store').send(themesPage({ csrf: req.csrf, me: req.user })));
app.get('/users', requireAdmin(false), wrap(renderUsers));
app.post('/users', requireAdmin(false), wrap(async (req, res) => {
  if (!checkCsrf(req)) return renderUsers(req, res, { error: 'The form expired. Please try again.' });
  const b = req.body, id = Number(b.id) || 0, self = id === req.user.id;
  const pw = String(b.password || '');
  try {
    if (b.do === 'add') {
      const username = String(b.username || '').trim(), name = String(b.name || '').trim();
      if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) throw new UserError('Username: 3–50 letters, numbers, dots or dashes.');
      if (!name) throw new UserError('Add a name.');
      if (pw.length < 10) throw new UserError('Password: at least 10 characters.');
      await pool.query('INSERT INTO users (username, name, password_hash, role) VALUES ($1, $2, $3, $4)',
        [username, name, await hashPassword(pw), b.role === 'admin' ? 'admin' : 'viewer']);
      return renderUsers(req, res, { ok: `Added ${username}.` });
    }
    if (b.do === 'reset') {
      if (pw.length < 10) throw new UserError('Password: at least 10 characters.');
      await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(pw), id]);
      if (!self) await pool.query('DELETE FROM sessions WHERE user_id = $1', [id]); // log them out everywhere
      return renderUsers(req, res, { ok: 'Password changed.' });
    }
    if (b.do === 'role' && !self) {
      await pool.query('UPDATE users SET role = $1 WHERE id = $2', [b.role === 'admin' ? 'admin' : 'viewer', id]);
      return renderUsers(req, res, { ok: 'Role changed.' });
    }
    if (b.do === 'delete' && !self) {
      await pool.query('DELETE FROM users WHERE id = $1', [id]);
      return renderUsers(req, res, { ok: 'Account removed.' });
    }
    renderUsers(req, res);
  } catch (e) {
    if (e instanceof UserError) return renderUsers(req, res, { error: e.message });
    if (e.code === '23505') return renderUsers(req, res, { error: 'That username is taken.' });
    throw e;
  }
}));

// ---------- Errors ----------
app.use((req, res) => res.status(404).send('Not found'));
app.use((err, req, res, _next) => {
  if (err instanceof UserError) return res.status(422).json({ error: err.message });
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'Bad request.' });
  console.error('[rdc]', err);
  const msg = 'Something went wrong on the server. Nothing was saved.';
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: msg });
  res.status(500).send(msg);
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`RDC case tracker running at http://localhost:${PORT}`));

// Small server-rendered pages: login, first-run setup, staff accounts.
import { esc } from './db.js';

const shell = (title, body, cls = '') => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · RDC Case Tracker</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/app.css?v=10">
<script>try{var t=localStorage.getItem('rdc.theme');if(t&&t!=='ember')document.documentElement.dataset.theme=t}catch(e){}</script>
</head><body class="${cls}"><div class="grain" aria-hidden="true"></div>${body}</body></html>`;

const msg = (error, ok) => (error ? `<p class="err">${esc(error)}</p>` : '') + (ok ? `<p class="okmsg">${esc(ok)}</p>` : '');

export const loginPage = ({ csrf, error, username = '' }) => shell('Log in', `
<form method="post" action="/login" class="authbox glass">
  <div class="orb" aria-hidden="true"></div>
  <h1>RDC <em>Tracker</em></h1>
  <p class="sub">Ain Al Reem Properties · sign in to see every dispute and where it stands.</p>
  ${msg(error)}
  <input type="hidden" name="csrf" value="${esc(csrf)}">
  <label>Username<input name="username" autocomplete="username" required autofocus value="${esc(username)}"></label>
  <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
  <button class="btn pri">Sign in</button>
</form>`, 'auth');

export const setupPage = ({ csrf, error, v = {} }) => shell('Set up', `
<form method="post" action="/setup" class="authbox glass">
  <div class="orb" aria-hidden="true"></div>
  <h1>Set <em>up</em></h1>
  <p class="sub">Create the first admin account. This page closes once an account exists.</p>
  ${msg(error)}
  <input type="hidden" name="csrf" value="${esc(csrf)}">
  <label>Your name<input name="name" required value="${esc(v.name)}"></label>
  <label>Username<input name="username" autocomplete="username" required value="${esc(v.username)}"></label>
  <label>Password (10+ characters)<input name="password" type="password" autocomplete="new-password" required minlength="10"></label>
  <button class="btn pri">Create admin</button>
</form>`, 'auth');

export const usersPage = ({ csrf, me, users, error, ok }) => {
  const hid = (doId, id) => `<input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="do" value="${doId}"><input type="hidden" name="id" value="${id}">`;
  const rows = users.map(u => {
    const self = u.id === me.id;
    return `<tr>
      <td>${esc(u.name)}${self ? ' (you)' : ''}</td>
      <td>${esc(u.username)}</td>
      <td>${self ? esc(u.role) : `<form method="post" class="inline">${hid('role', u.id)}<select name="role" onchange="this.form.submit()"><option${u.role === 'admin' ? ' selected' : ''}>admin</option><option${u.role === 'viewer' ? ' selected' : ''}>viewer</option></select><noscript><button class="btn sm">Set</button></noscript></form>`}</td>
      <td>${u.last_login ? esc(new Date(u.last_login).toLocaleString('en-GB', { timeZone: 'Asia/Dubai' })) : '—'}</td>
      <td><form method="post" class="inline">${hid('reset', u.id)}<input name="password" type="password" minlength="10" placeholder="10+ characters" autocomplete="new-password" required><button class="btn sm">Set</button></form></td>
      <td>${self ? '' : `<form method="post" class="inline" onsubmit="return confirm('Remove this account?')">${hid('delete', u.id)}<button class="btn sm">Remove</button></form>`}</td>
    </tr>`;
  }).join('');
  return shell('Staff accounts', `
<header class="topbar">
  <div class="orb" aria-hidden="true"></div>
  <div class="brand"><h1>RDC <em>Case Tracker</em></h1></div>
  <div class="who"><a href="/" class="linkbtn">← Back to cases</a></div>
</header>
<main class="wrap users">
  <section class="hero"><div><div class="label">Admin</div><h2>Staff <em>accounts</em></h2><p>Admins can change cases. Viewers can only read.</p></div></section>
  ${msg(error, ok)}
  <div class="panel glass">
  <table class="utable">
    <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Last login</th><th>New password</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  </div>
  <form method="post" class="fm adduser glass">
    <h3>Add a <em class="grad">staff member</em></h3>
    ${hid('add', 0)}
    <label>Name<input name="name" required></label>
    <label>Username<input name="username" required autocomplete="off"></label>
    <label>Password<input name="password" type="password" minlength="10" required autocomplete="new-password"></label>
    <label>Role<select name="role"><option value="viewer">viewer (read only)</option><option value="admin">admin (can change cases)</option></select></label>
    <div class="row"><button class="btn pri">Add</button></div>
  </form>
</main>`);
};

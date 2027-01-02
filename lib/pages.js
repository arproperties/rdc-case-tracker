// Small server-rendered pages: login, first-run setup, staff accounts.
import { esc } from './db.js';

const shell = (title, body, cls = '') => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · RDC Case Tracker</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/app.css?v=34">
<script>try{var t=localStorage.getItem('rdc.theme');if(t&&/^(lavender|soft|graphite|ocean|espresso)$/.test(t))document.documentElement.dataset.theme=t}catch(e){}</script>
</head><body class="${cls}"><div class="grain" aria-hidden="true"></div>${body}${body.includes('class="side"') ? '<script src="/assets/theme.js?v=33"></script>' + (body.includes('buddy.js') ? '' : '<script src="/assets/buddy.js?v=33"></script>') : ''}</body></html>`;


// The same left menu as the main page (public/index.html), for the staff page. Filters link back with ?f=.
const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CHAT_IC = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>';
const MAIL_IC = '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>';
const sideMenu = (me, csrf, active = '') => `<aside class="side" id="side" aria-label="Menu">
  <div class="side-brand"><div class="orb" aria-hidden="true"></div><div><div class="side-t">RDC Tracker</div><div class="side-s">Ain Al Reem Properties</div></div>
    <button type="button" class="side-x" onclick="document.getElementById('side').classList.remove('open')" aria-label="Close menu">${ic('<path d="M18 6 6 18M6 6l12 12"/>')}</button></div>
  <nav class="side-nav">
    <a href="/" class="nav">${ic('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>')}<span>Overview</span></a>
    ${me.role === 'admin' ? `<p class="navh">Admin</p>
    <a href="/?new=1" class="nav">${ic('<path d="M12 5v14M5 12h14"/>')}<span>New dispute</span></a>
    <a href="/users" class="nav ${active === 'users' ? 'on" aria-current="page' : ''}">${ic('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>')}<span>Staff accounts</span></a>` : ''}
    <p class="navh">Assistant</p>
    <a href="/chat" class="nav ${active === 'chat' ? 'on" aria-current="page' : ''}">${ic(CHAT_IC)}<span>AI chat</span></a>
    <a href="/email" class="nav ${active === 'email' ? 'on" aria-current="page' : ''}">${ic(MAIL_IC)}<span>Email</span></a>
    <p class="navh">Look</p>
    <a href="/themes" class="nav themebtn ${active === 'themes' ? 'on" aria-current="page' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.7 1.7-1.7H16c3.1 0 5.6-2.5 5.6-5.6C22 6 17.5 2 12 2Z"/></svg><span>Theme</span><i aria-hidden="true"></i></a>
  </nav>
  <div class="side-foot"><div class="side-av">${esc(String(me.name || '?').trim().slice(0, 1).toUpperCase())}</div>
    <div class="side-who"><div>${esc(me.name)}</div><small>${me.role === 'admin' ? 'Admin · can change cases' : 'Viewer · read only'}</small></div>
    <form method="post" action="/logout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="side-out" title="Log out" aria-label="Log out">${ic('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>')}</button></form></div>
</aside>`;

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
  const hues = [265, 310, 200, 330, 222, 190, 285, 245];
  const ago = d => { if (!d) return 'Never logged in'; const m = Math.round((Date.now() - new Date(d)) / 60000); if (m < 2) return 'Active just now'; if (m < 60) return `Active ${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `Active ${h} h ago`; const dd = Math.round(h / 24); return dd < 30 ? `Active ${dd} day${dd > 1 ? 's' : ''} ago` : 'Last seen ' + new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai' }); };
  const admins = users.filter(u => u.role === 'admin').length;
  const rows = users.map((u, i) => {
    const self = u.id === me.id, init = esc(String(u.name || '?').trim().slice(0, 1).toUpperCase());
    const when = u.last_login ? esc(new Date(u.last_login).toLocaleString('en-GB', { timeZone: 'Asia/Dubai' })) : '';
    return `<div class="urow" data-s="${esc((u.name + ' ' + u.username).toLowerCase())}">
      <div class="uav" style="--h:${hues[u.id % hues.length]}">${init}</div>
      <div class="uname"><b>${esc(u.name)}${self ? ' <span class="you">You</span>' : ''}</b><span>@${esc(u.username)}</span></div>
      <div class="urole">${self ? `<span class="rchip ${u.role === 'admin' ? 'adm' : ''}">${u.role === 'admin' ? 'Admin' : 'Viewer'}</span>` : `<form method="post" class="inline">${hid('role', u.id)}<select name="role" aria-label="Role for ${esc(u.name)}" onchange="this.form.submit()"><option value="admin"${u.role === 'admin' ? ' selected' : ''}>Admin</option><option value="viewer"${u.role === 'viewer' ? ' selected' : ''}>Viewer</option></select><noscript><button class="btn sm">Set</button></noscript></form>`}</div>
      <p class="useen" title="${when}"><span class="dot ${u.last_login && Date.now() - new Date(u.last_login) < 864e5 ? 'on' : ''}"></span>${ago(u.last_login)}</p>
      <div class="uacts">
        <details class="pw"><summary class="btn sm">${ic('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')}Password</summary>
          <form method="post" class="inline pwform glass">${hid('reset', u.id)}<input name="password" type="password" minlength="10" placeholder="New password, 10+ characters" autocomplete="new-password" required><button class="btn sm pri">Save</button></form></details>
        ${self ? '' : `<form method="post" class="inline" id="rm${u.id}">${hid('delete', u.id)}<button type="button" class="btn sm danger" title="Remove" aria-label="Remove ${esc(u.name)}" onclick="askRemove(${u.id}, this.dataset.n)" data-n="${esc(u.name)}">${ic('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>')}</button></form>`}
      </div>
    </div>`;
  }).join('');
  return shell('Staff accounts', `
${sideMenu(me, csrf, 'users')}
<div class="app">
<header class="topbar">
  <button type="button" class="menubtn" onclick="document.getElementById('side').classList.add('open')" aria-label="Open menu">${ic('<path d="M4 6h16M4 12h16M4 18h16"/>')}</button>
  <div class="brand"><h1>Staff <em>accounts</em></h1></div>
</header>
<main class="wrap users">
  <section class="hero glass panel-line uhero">
    <div><p class="label">Admin</p><h2>Your <em>team</em></h2><p class="lead">Admins can change cases. Viewers can only read.</p></div>
    <div class="ustats">
      <div class="stat"><span class="ic">${ic('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>')}</span><span><b>${users.length}</b><span class="l">Accounts</span></span></div>
      <div class="stat att"><span class="ic">${ic('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>')}</span><span><b>${admins}</b><span class="l">Admins</span></span></div>
      <div class="stat sky"><span class="ic">${ic('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>')}</span><span><b>${users.length - admins}</b><span class="l">Viewers</span></span></div>
    </div>
  </section>
  ${msg(error, ok)}
  <section class="panel glass panel-line team">
    <div class="teamhead"><div><h3>Team members</h3><p>${users.length} account${users.length === 1 ? '' : 's'} can open this tracker.</p></div>
      <div class="teamtools"><label class="usearch">${ic('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')}<input id="uq" type="search" placeholder="Search name or username" aria-label="Search staff"></label>
      <button type="button" class="btn pri" onclick="document.getElementById('dlgAdd').showModal()">${ic('<path d="M12 5v14M5 12h14"/>')}Add member</button></div></div>
    <div class="ulist" id="ulist">${rows}</div>
    <p class="unone" id="unone" hidden>No staff match your search.</p>
    <nav class="upager" id="upager" aria-label="Pages"></nav>
    ${users.length < 3 ? `<button type="button" class="uempty" onclick="document.getElementById('dlgAdd').showModal()"><span class="ic">${ic('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>')}</span><span><b>Invite your team</b><small>Give staff a viewer login so they can read cases without changing them.</small></span></button>` : ''}
  </section>
  <dialog id="dlgAdd" aria-label="Add a staff member">
    <form method="post" class="fm adduser">
      <button type="button" class="side-x dx" onclick="this.closest('dialog').close()" aria-label="Close">${ic('<path d="M18 6 6 18M6 6l12 12"/>')}</button>
      <div class="addhead"><span class="ic">${ic('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>')}</span><div><h3>Add a <em>staff member</em></h3><p>They log in with this username and password.</p></div></div>
      ${hid('add', 0)}
      <label>Full name<input name="name" required placeholder="e.g. Sara Khan"></label>
      <label>Username<input name="username" required autocomplete="off" placeholder="e.g. sara"></label>
      <label>Password<input name="password" type="password" minlength="10" required autocomplete="new-password" placeholder="10+ characters"></label>
      <fieldset class="rolepick"><legend>Role</legend>
        <label><input type="radio" name="role" value="viewer" checked><span><b>Viewer</b><small>Can only read</small></span></label>
        <label><input type="radio" name="role" value="admin"><span><b>Admin</b><small>Can change cases</small></span></label>
      </fieldset>
      <button class="btn pri wide">${ic('<path d="M12 5v14M5 12h14"/>')}Add member</button>
    </form>
  </dialog>
  <dialog id="dlgRm" aria-label="Remove staff member">
    <button type="button" class="side-x pane-x" onclick="this.closest('dialog').close()" aria-label="Close">${ic('<path d="M18 6 6 18M6 6l12 12"/>')}</button>
    <div class="fm rmpane">
      <div class="addhead"><span class="ic danger">${ic('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>')}</span><div><h3>Remove <em id="rmName"></em>?</h3><p>They will be logged out and can no longer open the tracker. Their past work stays.</p></div></div>
      <div class="row"><button type="button" class="btn" onclick="this.closest('dialog').close()">Cancel</button><button type="button" class="btn danger" id="rmGo">Remove</button></div>
    </div>
  </dialog>
  <script>
    var rmId=null;function askRemove(id,n){rmId=id;document.getElementById('rmName').textContent=n;document.getElementById('dlgRm').showModal()}
    document.getElementById('rmGo').addEventListener('click',function(){if(rmId)document.getElementById('rm'+rmId).submit()});
    (function(){var PER=10,page=1,q=document.getElementById('uq'),rows=[].slice.call(document.querySelectorAll('#ulist .urow')),pager=document.getElementById('upager'),none=document.getElementById('unone');
      function draw(){var t=q.value.trim().toLowerCase(),hit=rows.filter(function(r){return !t||r.dataset.s.indexOf(t)>-1}),pages=Math.max(1,Math.ceil(hit.length/PER));if(page>pages)page=pages;
        rows.forEach(function(r){r.hidden=true});hit.slice((page-1)*PER,page*PER).forEach(function(r){r.hidden=false});none.hidden=hit.length>0;
        if(pages<2){pager.innerHTML=hit.length?'<span class="pinfo">'+hit.length+' of '+rows.length+'</span>':'';return}
        var h='<span class="pinfo">'+((page-1)*PER+1)+'–'+Math.min(page*PER,hit.length)+' of '+hit.length+'</span><div class="pbtns"><button type="button" class="pg" data-p="'+(page-1)+'"'+(page<2?' disabled':'')+' aria-label="Previous page">‹</button>';
        for(var i=1;i<=pages;i++)h+='<button type="button" class="pg'+(i===page?' on':'')+'" data-p="'+i+'"'+(i===page?' aria-current="page"':'')+'>'+i+'</button>';
        pager.innerHTML=h+'<button type="button" class="pg" data-p="'+(page+1)+'"'+(page>=pages?' disabled':'')+' aria-label="Next page">›</button></div>'}
      q.addEventListener('input',function(){page=1;draw()});pager.addEventListener('click',function(e){var b=e.target.closest('[data-p]');if(b&&!b.disabled){page=+b.dataset.p;draw()}});draw()})();
  </script>
</main>
</div>`);
};

export const themesPage = ({ csrf, me }) => shell('Theme', `
${sideMenu(me, csrf, 'themes')}
<div class="app">
<header class="topbar">
  <button type="button" class="menubtn" onclick="document.getElementById('side').classList.add('open')" aria-label="Open menu">${ic('<path d="M4 6h16M4 12h16M4 18h16"/>')}</button>
  <div class="brand"><h1>Page <em>style</em></h1></div>
</header>
<main class="wrap themes">
  <section class="hero glass panel-line"><p class="label">Look</p><h2>Pick your <em>theme</em></h2><p class="lead">Tap a style to use it straight away. It is saved on this device only.</p></section>
  <h3 class="tgroup">Dark</h3><div class="tgrid" id="tDark"></div>
  <h3 class="tgroup">Light</h3><div class="tgrid" id="tLight"></div>
</main>
</div>`);

const pageTop = (me, csrf, active, title) => `${sideMenu(me, csrf, active)}
<div class="app">
<header class="topbar">
  <button type="button" class="menubtn" onclick="document.getElementById('side').classList.add('open')" aria-label="Open menu">${ic('<path d="M4 6h16M4 12h16M4 18h16"/>')}</button>
  <div class="brand"><h1>${title}</h1></div>
</header>`;

// ---------- Email: connect this person's own mailbox ----------
export const emailPage = ({ csrf, me, account, error, ok, v = {} }) => shell('Email', `
${pageTop(me, csrf, 'email', 'Email <em>connector</em>')}
<main class="wrap mailpage">
  <section class="hero glass panel-line"><p class="label">Assistant</p><h2>Your <em>mailbox</em></h2>
    <p class="lead">Connect your email and the AI chat can search and read it when you ask, for example “what did RDC send about 02/12345/2026?”. Only you can use your mailbox. It is read-only: nothing is sent, moved, deleted or marked as read, and no mail is copied into the tracker.</p></section>
  ${msg(error, ok)}
  ${account ? `<section class="panel glass panel-line mailbox">
    <div class="mbrow"><span class="ic">${ic(MAIL_IC)}</span><div><b>${esc(account.email)}</b><small>Connected ${esc(new Date(account.connected_at).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai' }))} · ${esc(account.host)}:${account.port}</small></div>
      <a class="btn sm pri" href="/chat">Open AI chat</a>
      <form method="post" class="inline"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="do" value="disconnect"><button class="btn sm danger">Disconnect</button></form></div>
  </section>` : ''}
  <section class="panel glass panel-line">
    <form method="post" class="fm" autocomplete="off">
      <h3>${account ? 'Connect a <em>different mailbox</em>' : 'Connect <em>your email</em>'}</h3>
      <input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="do" value="connect">
      <label>Email address<input name="email" type="email" required value="${esc(v.email || '')}" placeholder="you@ainalreem.ae"></label>
      <label>Password<input name="password" type="password" required autocomplete="new-password" placeholder="Your email password or app password"></label>
      <details class="w"${v.host ? ' open' : ''}><summary>Advanced (server)</summary>
        <div class="jgrid">
          <label>IMAP server<input name="host" value="${esc(v.host || '')}" placeholder="Found from your address"></label>
          <label>Port<input name="port" inputmode="numeric" value="${esc(v.port || '')}" placeholder="993"></label>
          <label class="w">Login name<input name="username" value="${esc(v.username || '')}" placeholder="Usually your email address"></label>
        </div></details>
      <p class="meta w">Works with any IMAP mailbox: Titan, Zoho, cPanel hosting, Gmail (use an app password), Yahoo. If the login fails with the right password, turn on IMAP in your email settings. The password is stored encrypted.</p>
      <div class="w"><button class="btn pri">Test and connect</button></div>
    </form>
  </section>
</main>
</div>`);

// ---------- AI chat ----------
export const chatPage = ({ csrf, me, account, prefs }) => shell('AI chat', `
${pageTop(me, csrf, 'chat', 'AI <em>chat</em>')}
<main class="wrap chatpage" data-csrf="${esc(csrf)}">
  <section class="panel glass panel-line chat">
    <div class="chathead">
      <div><h3>Ask about your <em>cases</em></h3>
        <p class="meta">${account ? `Reads the tracker and <b>${esc(account.email)}</b>. Read-only.` : 'Reads the tracker. <a href="/email">Connect your email</a> so it can read RDC and lawyer emails too.'}</p></div>
      <div class="chattools">
        <button type="button" class="btn sm" id="prefsBtn" aria-expanded="false" aria-controls="prefs">${ic('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>')}How I want answers</button>
        <button type="button" class="btn sm danger" id="delChat" hidden>${ic('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/><path d="M10 11v5M14 11v5"/>')}Delete chat</button>
        <button type="button" class="btn sm" id="newChat">${ic('<path d="M12 5v14M5 12h14"/>')}New chat</button>
      </div>
    </div>
    <form class="prefs fm" id="prefs" hidden>
      <label class="w">Tell the AI how to answer you. It follows this in every chat.
        <textarea id="prefsText" rows="4" maxlength="4000" placeholder="e.g. Answer in a short table: case number, status, next step, deadline. Put anything overdue first. Give Arabic judgment text in English. Keep it under 10 lines.">${esc(prefs)}</textarea></label>
      <div class="w row"><button class="btn sm pri">Save</button><span class="meta" id="prefsMsg" role="status"></span></div>
    </form>
    <div class="bd-confirm chatconfirm" id="delBox" role="alertdialog" aria-labelledby="delBoxT" hidden>
      <span class="bd-cic" aria-hidden="true">${ic('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/><path d="M10 11v5M14 11v5"/>')}</span>
      <div><b id="delBoxT">Delete this chat?</b><small>The whole conversation is removed and can’t be brought back. This also clears it from the Lex window.</small></div>
      <div class="bd-cbtns"><button type="button" class="btn sm" id="delNo">Cancel</button><button type="button" class="btn sm danger" id="delYes">Delete</button></div>
    </div>
    <div class="msgs" id="msgs" aria-live="polite">
      <div class="hello" id="hello">
        <p>Ask anything about your RDC disputes${account ? ' and the emails about them' : ''}. For example:</p>
        <div class="sugg">
          <button type="button" class="chip">Which open cases need attention, and why?</button>
          ${account ? '<button type="button" class="chip">What did RDC email me this week?</button><button type="button" class="chip">Find every email about my newest enforcement case and summarise it.</button>' : ''}
          <button type="button" class="chip">List the cases we won this year with their judgment dates.</button>
        </div>
      </div>
    </div>
    <form class="composer" id="composer">
      <textarea id="q" rows="1" placeholder="Ask about a case, tenant, unit or email…" aria-label="Your question" maxlength="8000"></textarea>
      <button class="btn pri" id="send" aria-label="Send">${ic('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>')}</button>
    </form>
  </section>
</main>
</div>
<script src="/assets/buddy.js?v=33"></script><script src="/assets/chat.js?v=33"></script>`);

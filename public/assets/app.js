// RDC case tracker — page logic (ported from the Claude artifact prototype).
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Filled in by the first load: the session's CSRF token and the user's role.
let CSRF = '', IS_ADMIN = false, USER = '', counted = false;

// ---------- Reference lists ----------
const PRE = { '01': 'Conciliation', '02': 'First Instance', '03': 'Appeal', '04': 'Enforcement', '09': 'Offer And Deposit' };
const AB = { 'Conciliation': 'CON', 'First Instance': 'FI', 'Appeal': 'APP', 'Reconsideration': 'REC', 'Objection': 'OBJ', 'Enforcement': 'ENF', 'Offer And Deposit': 'O&D', 'Payment Writ': 'PW', 'Petition Order': 'PO', 'Grievance': 'GRV' };
const OPEN = new Set(['Active', 'Pending', 'On Hold', 'PendingForPayment', 'Draft']);
const LATER = ['Appeal', 'Enforcement', 'Reconsideration', 'Objection'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ORDER = ['Conciliation', 'First Instance', 'Appeal', 'Reconsideration', 'Objection', 'Enforcement', 'Offer And Deposit', 'Payment Writ', 'Petition Order', 'Grievance'];
const VERB = { 'Conciliation': 'Conciliation opened', 'First Instance': 'Case filed (first instance)', 'Appeal': 'Appeal filed', 'Enforcement': 'Enforcement opened', 'Offer And Deposit': 'Offer and deposit filed', 'Reconsideration': 'Reconsideration filed', 'Objection': 'Objection filed', 'Payment Writ': 'Payment writ filed', 'Petition Order': 'Petition order filed', 'Grievance': 'Grievance filed' };
const NOUN = { 'Conciliation': 'Conciliation', 'First Instance': 'First-instance case', 'Appeal': 'Appeal', 'Enforcement': 'Enforcement', 'Offer And Deposit': 'Offer and deposit', 'Reconsideration': 'Reconsideration', 'Objection': 'Objection' };
const SAY = { Active: 'still running', Closed: 'closed', Pending: 'pending', PendingForPayment: 'waiting for fee payment', 'On Hold': 'on hold', Draft: 'draft', Cancel: 'cancelled', Rejected: 'rejected' };
const WHAT = { 'Conciliation': 'Conciliation: a settlement attempt before the main case', 'First Instance': 'First-instance case: the main rental claim, decided by a judgment', 'Appeal': 'Appeal: a challenge to the first-instance judgment', 'Enforcement': 'Enforcement: carrying out a judgment (payment, eviction or handover)', 'Offer And Deposit': 'Offer and deposit: an amount offered and deposited through RDC', 'Reconsideration': 'Reconsideration: a request to review a final judgment', 'Objection': 'Objection against an order', 'Payment Writ': 'Payment writ: a fast order to pay a fixed amount', 'Petition Order': 'Petition order: a quick court order on request', 'Grievance': 'Grievance against a decision' };
const PL = { 'Conciliation': 'conciliation', 'First Instance': 'first-instance case', 'Appeal': 'appeal', 'Enforcement': 'enforcement', 'Offer And Deposit': 'offer and deposit', 'Reconsideration': 'reconsideration', 'Objection': 'objection' };

// ---------- Date helpers ----------
const fmt = d => { if (!d) return '—'; const p = String(d).split('-'); return p.length < 3 ? esc(d) : (+p[2]) + ' ' + MON[+p[1] - 1] + ' ' + p[0]; };
const mon = d => { if (!d) return '—'; const p = d.split('-'); return MON[+p[1] - 1] + ' ' + p[0]; };
const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
function span(a, b) {
  if (!a || !b) return '—';
  const x = a.split('-').map(Number), y = b.split('-').map(Number);
  const m = (y[0] - x[0]) * 12 + (y[1] - x[1]) - (y[2] < x[2] ? 1 : 0);
  if (m >= 12) { const yr = Math.floor(m / 12), r = m % 12; return yr + 'y' + (r ? ' ' + r + 'm' : ''); }
  if (m >= 1) return m + (m === 1 ? ' month' : ' months');
  const dd = Math.round((new Date(y[0], y[1] - 1, y[2]) - new Date(x[0], x[1] - 1, x[2])) / 864e5);
  return dd + (dd === 1 ? ' day' : ' days');
}
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const slug = s => String(s || '').toLowerCase().replace(/[^a-z]+/g, '-');
// Initials avatar with a steady hue per name, kept in the purple–pink–blue band of the theme.
const HUES = [265, 285, 310, 330, 200, 222, 245, 190];
function avatar(name) {
  const w = String(name || '?').replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  const ini = ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av" style="--h:${HUES[h % HUES.length]}" aria-hidden="true">${esc(ini)}</span>`;
}

// ---------- State ----------
let cases = {}, disputes = {}, meta = {}, loaded = false;
let filter = 'open', sel = null, showDel = false, q = '';
try { sel = localStorage.getItem('rdc.sel'); filter = localStorage.getItem('rdc.filter') || 'open'; } catch (e) { /* private mode */ }

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500); }
function showMsg(m) { $('#items').innerHTML = `<p class="empty">${esc(m)}</p>`; }

// ---------- Server ----------
async function load() {
  const r = await fetch('/api/load', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (r.status === 401) { location.href = '/login'; return; }
  if (!r.ok) throw new Error('Could not load cases (' + r.status + ').');
  const j = await r.json();
  if (!CSRF) {
    CSRF = j.csrf; IS_ADMIN = j.user.role === 'admin'; USER = String(j.user.name || '').split(' ')[0];
    $('#who').textContent = j.user.name;
    $('#whoRole').textContent = IS_ADMIN ? 'Admin · can change cases' : 'Viewer · read only';
    $('#whoAv').textContent = String(j.user.name || '?').trim().slice(0, 1).toUpperCase();
    $('#logoutCsrf').value = CSRF;
    document.querySelectorAll('.admin-only').forEach(e => { e.hidden = !IS_ADMIN; });
    if (IS_ADMIN) setupAdmin();
  }
  cases = {}; for (const c of j.cases) cases[c.no] = c;
  disputes = j.disputes || {}; meta = j.meta || {};
  loaded = true;
  render();
}
async function api(action, body) {
  try {
    const r = await fetch('/api/' + action, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF': CSRF },
      body: JSON.stringify(body)
    });
    if (r.status === 401) { location.href = '/login'; return { ok: false }; }
    const j = await r.json().catch(() => ({ error: 'Unexpected reply from the server.' }));
    if (!r.ok || j.error) return { ok: false, error: j.error || 'Could not save.' };
    await load();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'No connection to the server. Nothing was saved.' };
  }
}

// ---------- Text built from the data ----------
function judgBox(c) {
  const j = c.judgment;
  if (j && (j.en || j.ar || j.short)) return `<div class="jd ${j.result === 'Lost' ? 'lost' : ''}"><div class="jl">Judgment${j.kind ? ' · ' + esc(j.kind) : ''}${j.date ? ' · ' + fmt(j.date) : ''}${j.no ? ' · no. ' + esc(j.no) : ''}${j.result ? `<span class="res r-${slug(j.result)}">${esc(j.result)}</span>` : ''}</div>${j.en ? `<p>${esc(j.en)}</p>` : j.short ? `<p>${esc(j.short)}</p>` : ''}${j.ar ? `<details><summary>Original Arabic text</summary><p dir="rtl" lang="ar" class="ar">${esc(j.ar)}</p></details>` : ''}</div>`;
  if (c.status === 'Closed' && ['First Instance', 'Appeal', 'Reconsideration'].includes(c.type)) return '<div class="jd none">Judgment not added yet.</div>';
  return '';
}
function caseSum(c, f) {
  const s = [(WHAT[c.type] || c.type) + '.'];
  const filed = fmt(c.sub);
  if (c.status === 'Deleted') s.push(`Filed ${filed} but deleted before it went ahead, so it was refiled or dropped.`);
  else {
    s.push(`Filed ${filed}` + (c.act && c.act !== c.sub ? `, accepted ${fmt(c.act)}.` : c.act ? ', accepted the same day.' : '.'));
    if (OPEN.has(c.status)) s.push(`${SAY[c.status] ? SAY[c.status][0].toUpperCase() + SAY[c.status].slice(1) : c.status} for ${span(c.act || c.sub, today())}.`);
    else s.push(c.status === 'Closed' ? 'Now closed' + (c.verdict ? ' with verdict ' + c.verdict + '.' : '.') : 'Ended as ' + c.status.toLowerCase() + '.');
  }
  if (c.parent) { const p = cases[c.parent]; s.push(`It follows ${c.parent}${p ? ' (' + p.type.toLowerCase() + ')' : ''}.`); }
  else if (LATER.includes(c.type) && c.status !== 'Deleted') s.push('Which earlier case it follows is not confirmed yet.');
  const next = f.cases.filter(x => x.parent === c.no);
  if (next.length) s.push('Led to ' + next.map(x => x.no + ' (' + x.type.toLowerCase() + ')').join(' and ') + '.');
  const ev = (c.events || []).slice().sort((a, b) => (a.d || '').localeCompare(b.d || '')).pop();
  if (ev) s.push(`Last update ${fmt(ev.d)}: ${ev.t}`);
  return s.join(' ');
}
function famSum(f) {
  const live = f.cases.filter(c => c.status !== 'Deleted'), del = f.cases.length - live.length, parts = [];
  for (const t of ORDER) {
    const g = live.filter(c => c.type === t); if (!g.length) continue;
    const op = g.filter(c => OPEN.has(c.status)).length, cl = g.length - op, n = PL[t] || t.toLowerCase();
    const word = g.length + ' ' + n + (g.length > 1 && !n.endsWith('deposit') ? 's' : '');
    const st = op && cl ? `${op} running, ${cl} closed` : op ? (g.length > 1 ? 'all still running' : 'still running') : (g.length > 1 ? 'all closed' : 'closed');
    parts.push(`${word} (${st})`);
  }
  let s = `${plural(f.cases.length, 'case number')} with ${f.party} since ${mon(f.first)}.`;
  if (parts.length) s += ' ' + parts.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.';
  if (del) s += ` ${del} filing${del > 1 ? 's were' : ' was'} deleted and refiled or dropped.`;
  if (f.att.length) s += ` ${f.att.length} thing${f.att.length > 1 ? 's need' : ' needs'} checking (see yellow box).`;
  return s;
}

// ---------- Disputes ----------
function fams() {
  const m = {};
  for (const c of Object.values(cases)) { const k = c.family || c.no; (m[k] || (m[k] = { key: k, cases: [] })).cases.push(c); }
  return Object.values(m).map(f => {
    f.cases.sort((a, b) => (a.sub || '9999').localeCompare(b.sub || '9999') || a.no.localeCompare(b.no));
    const live = f.cases.filter(c => c.status !== 'Deleted');
    f.cur = live[live.length - 1] || f.cases[f.cases.length - 1];
    f.party = (disputes[f.key] && disputes[f.key].title) || f.cur.party || 'Unnamed party';
    f.first = (f.cases.find(c => c.sub) || {}).sub || '';
    f.open = live.some(c => OPEN.has(c.status));
    f.last = f.cases.reduce((a, c) => (c.sub || '') > a ? c.sub : a, '');
    f.units = [...new Set(f.cases.map(c => c.unit).filter(Boolean))];
    // Needs attention: our own flags plus two automatic rules.
    const r = [];
    for (const c of f.cases) if (c.flag) r.push(c.no + ': ' + c.flag);
    const hasStart = live.some(c => c.type === 'First Instance' || c.type === 'Conciliation');
    if (!hasStart && live.some(c => LATER.includes(c.type))) r.push('No first-instance case in this dispute yet');
    if (hasStart) for (const c of live) if (LATER.includes(c.type) && !c.parent && !c.flag) r.push(c.no + ': which case it follows is not set');
    f.att = r;
    return f;
  }).sort((a, b) => (b.open - a.open) || (b.att.length > 0) - (a.att.length > 0) || b.last.localeCompare(a.last));
}
let keepSys = false; // saifsys flag is no longer shown; keep the stored value on edit
const FILTERS = [['open', 'Open disputes', f => f.open], ['att', 'Need attention', f => f.att.length > 0], ['closed', 'Closed', f => !f.open], ['all', 'All', () => true]];
function matches(f) {
  if (!q) return true;
  const hay = [f.party, ...f.cases.flatMap(c => [c.no, c.unit, c.parties, c.party, c.notes, c.verdict])].join(' ').toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}

// ---------- Hero: greeting, core, priority queue ----------
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  open: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  att: svg('<path d="m10.3 3.9-8.2 14A2 2 0 0 0 3.8 21h16.4a2 2 0 0 0 1.7-3.1l-8.2-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>'),
  closed: svg('<path d="M20 6 9 17l-5-5"/>'),
  all: svg('<path d="M3 7h18M3 12h18M3 17h18"/>'),
};
const TONE = { att: 'att', closed: 'ok' };
function dubaiNow() {
  const d = new Date();
  return { time: d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' }), hour: +d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hour12: false }) };
}
function renderHero(all, total) {
  const now = dubaiNow();
  const greet = now.hour < 12 ? 'Good morning' : now.hour < 17 ? 'Good afternoon' : 'Good evening';
  const att = all.filter(f => f.att.length), open = all.filter(f => f.open);
  const line = att.length ? `${plural(att.length, 'dispute')} need${att.length === 1 ? 's' : ''} you.` : open.length ? `${plural(open.length, 'dispute')} still running.` : 'All clear. Nothing open.';
  $('#greet').innerHTML = `${greet}${USER ? ', ' + esc(USER) : ''}.<br><em>${esc(line)}</em>`;
  $('#clock').textContent = `RDC Dubai · ${now.time} Dubai`;
  $('#live').classList.toggle('alert', att.length > 0);
  const core = $('#core'); core.classList.remove('busy'); core.classList.toggle('alert', att.length > 0);
  $('#scan').textContent = `${plural(total, 'case number')} in ${plural(all.length, 'dispute')}, ${open.length} open.` + (meta.lastScan ? ` Last portal scan ${fmt(meta.lastScan)}.` : '') + ' Pick one below to read its full story.';
  $('#qcount').textContent = att.reduce((n, f) => n + f.att.length, 0);
  $('#queue').innerHTML = att.length ? att.map((f, i) => `<button type="button" class="qitem" data-k="${esc(f.key)}" style="animation-delay:${i * 40}ms"><span class="bar3"></span><span style="min-width:0"><b>${esc(f.party)}</b><span class="t">${esc(f.att[0])}${f.att.length > 1 ? ` · +${f.att.length - 1} more` : ''}</span></span><span class="tag">Check</span></button>`).join('')
    : `<div class="qclear"><div>${svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>')}Nothing waiting for you. All clear.</div></div>`;
}
// Numbers count up once on first load (instant with reduce motion).
function countUp(root) {
  const els = [...root.querySelectorAll('[data-n]')];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach(e => { e.textContent = e.dataset.n; }); return; }
  let t0; const step = t => { t0 ??= t; const k = Math.min(1, (t - t0) / 750), e = 1 - (1 - k) ** 3; els.forEach(el => { el.textContent = Math.round(+el.dataset.n * e); }); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
setInterval(() => { if (loaded) $('#clock').textContent = `RDC Dubai · ${dubaiNow().time} Dubai`; }, 30000);

// ---------- Render ----------
function render() {
  if (!loaded) return;
  const all = fams(), total = Object.keys(cases).length;
  if (!FILTERS.some(x => x[0] === filter)) filter = 'open';
  $('#sub').textContent = 'Ain Al Reem Properties L.L.C.';
  renderHero(all, total);
  $('#stats').innerHTML = FILTERS.map(([k, l, fn]) => `<button type="button" class="stat ${TONE[k] || ''} ${filter === k ? 'on' : ''}" data-f="${k}" aria-pressed="${filter === k}"><span class="ic" aria-hidden="true">${ICON[k]}</span><span><b data-n="${all.filter(fn).length}">${counted ? all.filter(fn).length : 0}</b><span class="l">${l}</span></span></button>`).join('');
  if (!counted) { counted = true; countUp($('#stats')); }
  const fn = FILTERS.find(x => x[0] === filter)[2];
  const shown = all.filter(f => fn(f) && matches(f));
  const label = FILTERS.find(x => x[0] === filter)[1];
  $('#listLabel').textContent = label; $('#listCount').textContent = shown.length;
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  if (page > pages) page = pages;
  const slice = shown.slice((page - 1) * PER, page * PER);
  $('#items').innerHTML = (slice.length ? slice.map(f => {
    const chain = f.cases.filter(c => showDel || c.status !== 'Deleted').map(c => `<span class="pill ${OPEN.has(c.status) ? 'open' : ''} ${c.status === 'Deleted' ? 'del' : ''}" title="${esc(c.type + ' ' + c.no + ' · ' + c.status)}">${esc(AB[c.type] || c.type)}</span>`).join('');
    return `<button type="button" class="item ${f.key === sel ? 'sel' : ''}" data-k="${esc(f.key)}">${avatar(f.party)}<span class="nm"><span class="t">${esc(f.party)}</span>${f.att.length ? '<span class="dot" title="Needs attention"></span>' : ''}</span><span class="chain">${chain}</span><span class="meta">${esc(f.cur.no)} · ${esc(f.cur.status)} · ${fmt(f.cur.sub)}${f.units.length ? ' · Unit ' + esc(f.units.join(', ')) : ''}</span></button>`;
  }).join('') : `<p class="empty">${total ? 'No disputes match.' : 'No cases yet.' + (IS_ADMIN ? ' Add one with New dispute.' : '')}</p>`);
  renderPager(shown.length, pages);
  renderDetail(all.find(f => f.key === sel));
}

function renderPager(n, pages) {
  const el = $('#lpager');
  if (pages < 2) { el.innerHTML = ''; return; }
  const from = (page - 1) * PER + 1, to = Math.min(page * PER, n);
  const nums = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…');
  el.innerHTML = `<span class="pinfo">${from}–${to} of ${n}</span><div class="pbtns"><button type="button" class="pg" data-p="${page - 1}" ${page < 2 ? 'disabled' : ''} aria-label="Previous page">‹</button>`
    + nums.map(i => i === '…' ? '<span class="pgap">…</span>' : `<button type="button" class="pg ${i === page ? 'on' : ''}" data-p="${i}" ${i === page ? 'aria-current="page"' : ''}>${i}</button>`).join('')
    + `<button type="button" class="pg" data-p="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">›</button></div>`;
}

function renderDetail(f) {
  const d = $('#detail');
  if (!f) { d.innerHTML = '<div class="placeholder"><div><div class="orb" aria-hidden="true"></div><h3>Pick a <em class="grad">dispute</em></h3><p>Its full story, judgments and court activity open here.</p></div></div>'; return; }
  const list = f.cases.filter(c => showDel || c.status !== 'Deleted'), hid = f.cases.length - list.length;
  const live = f.cases.filter(c => c.status !== 'Deleted'), openC = live.filter(c => OPEN.has(c.status)), nDel = f.cases.length - live.length;
  const dur = span(f.first, openC.length ? today() : f.last);

  let head;
  if (!live.length) head = 'Never went through: every filing was deleted.';
  else if (openC.length) { const byT = {}; for (const c of openC) byT[c.type] = (byT[c.type] || 0) + 1; head = 'Still open: ' + Object.entries(byT).map(([t, n]) => plural(n, (NOUN[t] || t).toLowerCase())).join(' and ') + ' running.'; }
  else head = 'Finished. The last case closed; nothing is open.';

  // Month-by-month story; deleted filings fold into the next refiling of the same type.
  const story = []; const dels = {};
  for (const c of f.cases) {
    if (c.status === 'Deleted') { dels[c.type] = (dels[c.type] || 0) + 1; continue; }
    const pre = dels[c.type] || 0; dels[c.type] = 0;
    story.push(`<li><time>${mon(c.sub)}</time><span>${esc(VERB[c.type] || c.type + ' filed')}${pre ? ` after ${plural(pre, 'deleted attempt')}` : ''}: <b>${esc(SAY[c.status] || c.status.toLowerCase())}</b>${c.judgment && c.judgment.short ? ' · ' + esc(c.judgment.short) : c.verdict ? ' · verdict ' + esc(c.verdict) : ''}<span class="meta">${esc(c.no)}${c.parent ? ' · follows ' + esc(c.parent) : ''}</span></span></li>`);
  }
  const left = Object.values(dels).reduce((a, b) => a + b, 0);
  if (left) { const lastDel = f.cases.filter(c => c.status === 'Deleted').pop(); story.push(`<li class="gone"><time>${mon(lastDel.sub)}</time><span>${plural(left, 'filing')} deleted and never refiled</span></li>`); }

  d.innerHTML = `<div class="dh"><div class="who2">${avatar(f.party)}<div><h2>${esc(f.party)}</h2><p class="meta">${f.units.length ? 'Unit ' + esc(f.units.join(', ')) + ' · ' : ''}First filed ${fmt(f.first)}</p></div></div>${IS_ADMIN ? `<button type="button" class="btn pri sm" data-next="${esc(f.key)}">+ Add next case</button>` : ''}</div>
  <div class="kpis"><div class="kpi"><b>${f.cases.length}</b><span>Case numbers</span></div><div class="kpi ${openC.length ? 'hot' : ''}"><b>${openC.length}</b><span>Open now</span></div><div class="kpi"><b>${live.length - openC.length}</b><span>Closed</span></div><div class="kpi"><b>${nDel}</b><span>Deleted refilings</span></div><div class="kpi"><b>${dur}</b><span>${openC.length ? 'Running for' : 'Lasted'}</span></div></div>
  <p class="head ${openC.length ? 'open' : ''}">${esc(head)}</p>
  <p class="para">${esc(famSum(f))}</p>
  <h3 class="sec">The story so far</h3>
  <ol class="story">${story.join('')}</ol>
  ${f.att.length ? `<div class="warn"><b>Needs attention</b><ul>${f.att.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
  <h3 class="sec">Case details</h3>
  <ol class="tl">${list.map(c => caseItem(c, f)).join('')}</ol>
  ${hid ? `<p class="hidden-note">${plural(hid, 'deleted filing')} hidden. Tick “Show deleted filings” to see them.</p>` : ''}`;
}

function caseItem(c, f) {
  const o = OPEN.has(c.status), dl = c.status === 'Deleted';
  const ev = (c.events || []).slice().sort((a, b) => (a.d || '').localeCompare(b.d || ''));
  const no = esc(c.no);
  return `<li class="${o ? 'open' : ''} ${dl ? 'del' : ''}"><span class="nd"></span><div class="case">
  <div class="st">${esc(c.type)} · ${esc(c.cat || '')}</div>
  <div class="cn">${no}<span class="badge ${o ? 'open' : ''} s-${slug(c.status)}">${esc(c.status)}</span></div>
  ${judgBox(c)}
  <p class="sum">${esc(caseSum(c, f))}</p>
  <dl class="facts"><div><dt>Submitted</dt><dd>${fmt(c.sub)}</dd></div><div><dt>Activated</dt><dd>${fmt(c.act)}</dd></div><div><dt>Follows</dt><dd>${esc(c.parent || '—')}</dd></div><div><dt>Verdict</dt><dd>${esc(c.verdict || '—')}</dd></div><div><dt>Unit</dt><dd>${esc(c.unit || '—')}</dd></div>${(c.related || []).length ? `<div><dt>Related on portal</dt><dd>${esc(c.related.join(', '))}</dd></div>` : ''}${c.parties ? `<div style="grid-column:1/-1"><dt>Parties on portal</dt><dd>${esc(c.parties)}</dd></div>` : ''}</dl>
  ${c.flag ? `<p class="warn">${esc(c.flag)}</p>` : ''}${c.notes ? `<p class="note">${esc(c.notes)}</p>` : ''}
  ${ev.length ? `<ul class="ev">${ev.map(e => `<li><time>${fmt(e.d)}</time>${esc(e.t)}${e.u ? `<span class="by">· ${esc(e.u)}</span>` : ''}</li>`).join('')}</ul>` : ''}
  ${(c.activity || []).length ? `<details class="actv"><summary>Court activity on the portal (${c.activity.length})</summary><ul class="ev">${c.activity.map(e => `<li><time>${fmt(e.d)}</time>${esc(e.t)}</li>`).join('')}</ul></details>` : ''}
  ${IS_ADMIN ? `<div class="acts"><button type="button" class="btn sm" data-upd="${no}">Add update</button><button type="button" class="btn sm" data-edit="${no}">Edit</button></div>` : ''}</div></li>`;
}

// ---------- Events (everyone) ----------
function setFilter(e) { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; page = 1; try { localStorage.setItem('rdc.filter', filter); } catch (x) { } render(); }
$('#stats').addEventListener('click', setFilter);
// Left menu: always shown on wide screens, slides in on phones and tablets.
function menu(open) { $('#side').classList.toggle('open', open); $('#scrim').hidden = !open; $('#menuBtn').setAttribute('aria-expanded', String(open)); }
$('#menuBtn').addEventListener('click', () => menu(true));
$('#sideClose').addEventListener('click', () => menu(false));
$('#scrim').addEventListener('click', () => menu(false));
document.querySelector('[data-nav="top"]').addEventListener('click', e => { e.preventDefault(); menu(false); scrollTo({ top: 0, behavior: 'smooth' }); });
$('#sideNew').addEventListener('click', () => { menu(false); $('#newDispute').click(); });
let openNew = false, page = 1;
const PER = 10;
try { const q = new URLSearchParams(location.search); const f = q.get('f'); openNew = q.has('new'); if (f) filter = f; if (f || openNew) history.replaceState(null, '', '/'); } catch (x) { }
function pick(e) {
  const b = e.target.closest('[data-k]'); if (!b) return;
  const changed = sel !== b.dataset.k;
  sel = b.dataset.k; try { localStorage.setItem('rdc.sel', sel); } catch (x) { }
  render();
  if (changed) { const d = $('#detail'); d.classList.remove('enter'); void d.offsetWidth; d.classList.add('enter'); }
  if (innerWidth <= 900 || e.currentTarget.id === 'queue') $('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('#list').addEventListener('click', pick);
$('#queue').addEventListener('click', pick);
function setQ(e) { const v = e.target.value; q = v.trim().toLowerCase(); page = 1; render(); }
$('#lq').addEventListener('input', setQ);
$('#lpager').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b || b.disabled) return; page = +b.dataset.p; render(); $('#items').scrollTop = 0; $('#list').scrollTop = 0; });
$('#showDel').addEventListener('change', e => { showDel = e.target.checked; render(); });

// ---------- Admin: case form (wired up after the first load confirms the role) ----------
function setupAdmin() {
  let editNo = null, famKey = null, delArmed = false;

  function openCase(kind, c, fk) {
    editNo = c ? c.no : null; famKey = fk; delArmed = false;
    $('#fTitle').textContent = kind === 'edit' ? 'Edit case' : kind === 'next' ? 'Add next case to this dispute' : 'New dispute';
    const fam = Object.values(cases).filter(x => x.family === fk && x.no !== editNo).sort((a, b) => (a.sub || '').localeCompare(b.sub || ''));
    $('#fParent').innerHTML = '<option value="">None / not confirmed</option>' + fam.map(x => `<option value="${esc(x.no)}">${esc(x.no + ' · ' + x.type + (x.status === 'Deleted' ? ' (deleted)' : ''))}</option>`).join('');
    // Show what the portal says, so the user can confirm the link. We never pre-pick a parent.
    const rel = new Set(c ? (c.related || []) : []);
    if (c) for (const x of fam) if ((x.related || []).includes(c.no)) rel.add(x.no);
    $('#fRel').textContent = rel.size ? 'Portal lists as related: ' + [...rel].join(', ') + '. Pick the one this case follows.' : 'Only set “Follows case” when the portal or a judgment confirms it.';
    const last = fam.filter(x => x.status !== 'Deleted').pop();
    const v = c || { type: kind === 'next' ? 'Enforcement' : 'First Instance', cat: last ? last.cat : 'Residential', status: 'Active', party: last ? last.party : '', unit: last ? last.unit : '', parent: '', sub: today() };
    $('#fNo').value = c ? c.no : ''; $('#fType').value = v.type; $('#fCat').value = v.cat || 'Residential'; $('#fStatus').value = v.status || 'Active';
    $('#fParent').value = v.parent || ''; $('#fParty').value = v.party || ''; $('#fUnit').value = v.unit || ''; $('#fVerdict').value = v.verdict || '';
    $('#fSub').value = v.sub || ''; $('#fAct').value = v.act || ''; $('#fFlag').value = v.flag || ''; $('#fNotes').value = v.notes || ''; keepSys = !!v.saifsys;
    const j = v.judgment || {};
    $('#jKind').value = j.kind || ''; $('#jResult').value = j.result || ''; $('#jDate').value = j.date || ''; $('#jNo').value = j.no || '';
    $('#jShort').value = j.short || ''; $('#jEn').value = j.en || ''; $('#jAr').value = j.ar || '';
    $('#fJ').open = !!(j.en || j.ar || j.short);
    $('#fDel').hidden = kind !== 'edit'; $('#fDel').textContent = 'Remove case'; $('#fErr').textContent = '';
    $('#dlgCase').showModal(); $('#fNo').focus();
  }

  $('#fNo').addEventListener('input', e => {
    const m = e.target.value.trim().match(/^(\d{2})\//); if (m && PRE[m[1]]) $('#fType').value = PRE[m[1]];
    const k = e.target.value.match(/-(Residential|Commercial|Industrial)/i); if (k) $('#fCat').value = k[1][0].toUpperCase() + k[1].slice(1).toLowerCase();
  });
  $('#fCancel').onclick = () => $('#dlgCase').close();
  $('#fDel').onclick = async () => {
    if (!delArmed) { delArmed = true; $('#fDel').textContent = 'Tap again to remove'; return; }
    const r = await api('delete_case', { no: editNo });
    if (r.ok) { $('#dlgCase').close(); toast('Case removed from the tracker.'); } else $('#fErr').textContent = r.error;
  };
  $('#fCase').addEventListener('submit', async e => {
    e.preventDefault();
    const m = $('#fNo').value.trim().match(/^(\d{2})\/(\d{5})\/(\d{4})/);
    if (!m) { $('#fErr').textContent = 'Write the case number as it shows on the portal, like 04/12345/2026.'; return; }
    const no = m[1] + '/' + m[2] + '/' + m[3];
    if (no !== editNo && cases[no]) { $('#fErr').textContent = 'That case number is already in the tracker.'; return; }
    const party = $('#fParty').value.trim(); if (!party) { $('#fErr').textContent = 'Add the other party’s name.'; return; }
    const body = {
      orig_no: editNo || '', no, family: famKey, type: $('#fType').value, cat: $('#fCat').value, status: $('#fStatus').value,
      parent: $('#fParent').value, party, unit: $('#fUnit').value.trim(), verdict: $('#fVerdict').value.trim(),
      sub: $('#fSub').value, act: $('#fAct').value, flag: $('#fFlag').value.trim(), notes: $('#fNotes').value.trim(), saifsys: keepSys,
      judgment: { kind: $('#jKind').value.trim(), result: $('#jResult').value, date: $('#jDate').value, no: $('#jNo').value.trim(), short: $('#jShort').value.trim(), en: $('#jEn').value.trim(), ar: $('#jAr').value.trim() }
    };
    $('#fSave').disabled = true;
    const r = await api('save_case', body);
    $('#fSave').disabled = false;
    if (r.ok) { $('#dlgCase').close(); sel = famKey; try { localStorage.setItem('rdc.sel', sel); } catch (x) { } render(); toast('Saved.'); }
    else $('#fErr').textContent = r.error;
  });

  // Update form
  let updNo = null;
  function openUpd(no) { updNo = no; $('#uTitle').textContent = 'Add update to ' + no; $('#uDate').value = today(); $('#uText').value = ''; $('#uErr').textContent = ''; $('#dlgUpd').showModal(); $('#uText').focus(); }
  $('#uCancel').onclick = () => $('#dlgUpd').close();
  $('#fUpd').addEventListener('submit', async e => {
    e.preventDefault();
    const t = $('#uText').value.trim(); if (!t) { $('#uErr').textContent = 'Write what happened.'; return; }
    $('#uSave').disabled = true;
    const r = await api('add_update', { no: updNo, d: $('#uDate').value || today(), t });
    $('#uSave').disabled = false;
    if (r.ok) { $('#dlgUpd').close(); toast('Update saved.'); } else $('#uErr').textContent = r.error;
  });

  $('#detail').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.next) openCase('next', null, b.dataset.next);
    else if (b.dataset.edit) { const c = cases[b.dataset.edit]; openCase('edit', c, c.family); }
    else if (b.dataset.upd) openUpd(b.dataset.upd);
  });
  $('#newDispute').onclick = () => openCase('new', null, 'f-' + Date.now().toString(36));
}

// ---------- Start ----------
load().then(() => { if (openNew && IS_ADMIN) $('#newDispute').click(); }).catch(e => showMsg((e.name === 'TimeoutError' ? 'The server took too long to answer.' : e.message || 'Could not load cases.') + ' Press Ctrl+F5 to try again.'));
})();

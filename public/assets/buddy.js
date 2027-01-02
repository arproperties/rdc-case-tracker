// Lex, the legal buddy: a chat bubble at the bottom right of every page.
// It talks to the same /api/chat as the AI chat page and shares its conversation (sessionStorage 'rdc.chat'),
// so a chat started here carries on across pages and on the full-screen chat page.
(function () {
  'use strict';
  var KEY = 'rdc.chat', OPEN_KEY = 'rdc.buddy.open';

  // ---------- a small, safe Markdown: escape first, then add only our own tags ----------
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var inline = function (s) {
    return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  };
  var cells = function (row) { return row.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); };
  function md(text) {
    var lines = String(text).replace(/\r/g, '').split('\n'), out = [], i = 0;
    while (i < lines.length) {
      var l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
        var head = cells(l), body = []; i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
        out.push('<div class="tscroll"><table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          body.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
        continue;
      }
      if (/^```/.test(l)) { var code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; out.push('<pre>' + esc(code.join('\n')) + '</pre>'); continue; }
      var h = l.match(/^(#{1,4})\s+(.*)/); if (h) { out.push('<h4>' + inline(h[2]) + '</h4>'); i++; continue; }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
        var ol = /^\s*\d/.test(l), items = [];
        while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push('<li>' + inline(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, '')) + '</li>');
        out.push((ol ? '<ol>' : '<ul>') + items.join('') + (ol ? '</ol>' : '</ul>')); continue;
      }
      if (!l.trim()) { i++; continue; }
      var para = []; while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*([-*•]|\d+[.)])\s|\s*\|)/.test(lines[i])) para.push(inline(lines[i++]));
      if (!para.length) para.push(inline(lines[i++]));
      out.push('<p>' + para.join('<br>') + '</p>');
    }
    return out.join('');
  }

  // ---------- the shared conversation ----------
  function loadHistory() {
    var h = [];
    try { h = JSON.parse(sessionStorage.getItem(KEY) || '[]'); if (!Array.isArray(h)) h = []; } catch (e) { h = []; }
    return h;
  }
  function saveHistory(h) { try { sessionStorage.setItem(KEY, JSON.stringify(h.slice(-40))); } catch (e) { /* private mode */ } }
  // A question left unanswered (the page changed while it was being answered) is taken back, so it can be asked again.
  function takeBackUnanswered(h) { return h.length && h[h.length - 1].role === 'user' ? h.pop().text : ''; }

  // Where the person is, so "this dispute" makes sense to the AI.
  function context() {
    var c = { page: location.pathname };
    if (location.pathname === '/') {
      try { c.dispute = localStorage.getItem('rdc.sel') || ''; } catch (e) { /* private mode */ }
      var t = document.querySelector('#items .item.sel .t') || document.querySelector('#detail h2, #detail h3');
      if (t && c.dispute) c.title = t.textContent.trim();
    }
    return c;
  }
  var csrf = function () { var i = document.querySelector('form[action="/logout"] input[name="csrf"]'); return i ? i.value : ''; };

  async function askServer(history) {
    var r = await fetch('/api/chat', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF': csrf() },
      body: JSON.stringify({ history: history.map(function (m) { return { role: m.role, text: m.text }; }), context: context() }) });
    if (r.status === 401) { location.href = '/login'; throw new Error('Please log in again.'); }
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
    return j;
  }

  // The chat page uses these too.
  window.rdcChat = { esc: esc, md: md, loadHistory: loadHistory, saveHistory: saveHistory, takeBackUnanswered: takeBackUnanswered, ask: askServer };

  // ---------- the bubble (every page with the side menu, except the full chat page) ----------
  if (!document.querySelector('.side') || document.querySelector('.chatpage')) return;

  var ic = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var SCALES = '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>';

  var root = document.createElement('div'); root.className = 'bd';
  root.innerHTML =
    '<section class="bd-panel" id="bdPanel" role="dialog" aria-label="Lex, your legal buddy" hidden>' +
      '<header class="bd-head">' +
        '<span class="bd-av" aria-hidden="true">' + ic(SCALES) + '</span>' +
        '<div class="bd-id"><b>Lex</b><small><i class="bd-live"></i><span id="bdState">Your legal buddy · online</span></small></div>' +
        '<button type="button" class="bd-ic" id="bdNew" title="New chat" aria-label="New chat">' + ic('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>') + '</button>' +
        '<button type="button" class="bd-ic bd-del" id="bdDel" title="Delete chat" aria-label="Delete chat" hidden>' + ic('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/><path d="M10 11v5M14 11v5"/>') + '</button>' +
        '<a class="bd-ic" href="/chat" title="Open full screen" aria-label="Open full screen">' + ic('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>') + '</a>' +
        '<button type="button" class="bd-ic" id="bdClose" title="Close" aria-label="Close">' + ic('<path d="M18 6 6 18M6 6l12 12"/>') + '</button>' +
      '</header>' +
      '<div class="bd-confirm" id="bdConfirm" role="alertdialog" aria-labelledby="bdConfirmT" hidden>' +
        '<span class="bd-cic" aria-hidden="true">' + ic('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/><path d="M10 11v5M14 11v5"/>') + '</span>' +
        '<div><b id="bdConfirmT">Delete this chat?</b><small>The whole conversation is removed and can’t be brought back.</small></div>' +
        '<div class="bd-cbtns"><button type="button" class="btn sm" id="bdDelNo">Cancel</button><button type="button" class="btn sm danger" id="bdDelYes">Delete</button></div>' +
      '</div>' +
      '<div class="bd-msgs" id="bdMsgs" aria-live="polite">' +
        '<div class="bd-hello" id="bdHello">' +
          '<span class="bd-big" aria-hidden="true">' + ic(SCALES) + '</span>' +
          '<h3 id="bdHi">Hi, I’m <em>Lex</em></h3>' +
          '<p>Your legal buddy for RDC disputes. Ask me about any case, tenant, unit, judgment or email, or how to do something in the tracker.</p>' +
          '<div class="bd-sugg" id="bdSugg"></div>' +
        '</div>' +
      '</div>' +
      '<form class="bd-comp" id="bdForm">' +
        '<textarea id="bdQ" rows="1" maxlength="8000" placeholder="Ask Lex anything…" aria-label="Your question"></textarea>' +
        '<button class="bd-send" id="bdSend" aria-label="Send">' + ic('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>') + '</button>' +
      '</form>' +
      '<p class="bd-foot">Reads only · never changes a case or sends email</p>' +
    '</section>' +
    '<button type="button" class="bd-fab" id="bdFab" aria-controls="bdPanel" aria-expanded="false" aria-label="Ask Lex, your legal buddy">' +
      '<span class="bd-ring" aria-hidden="true"></span>' +
      '<span class="bd-face">' + ic(SCALES) + '</span>' +
      '<span class="bd-x">' + ic('<path d="M18 6 6 18M6 6l12 12"/>') + '</span>' +
      '<span class="bd-badge" id="bdBadge" hidden></span>' +
      '<span class="bd-tip" aria-hidden="true">Ask Lex</span>' +
    '</button>';
  document.body.appendChild(root);

  var $ = function (id) { return document.getElementById(id); };
  var panel = $('bdPanel'), fab = $('bdFab'), msgs = $('bdMsgs'), hello = $('bdHello'), form = $('bdForm'), q = $('bdQ'), send = $('bdSend');
  var history = loadHistory(), busy = false;
  var firstName = function () { var w = document.querySelector('.side-who > div'); var n = w ? w.textContent.trim().split(/\s+/)[0] : ''; return n && n !== '…' ? n : ''; };

  function suggestions() {
    var c = context(), list;
    if (c.page === '/' && c.dispute) {
      list = [c.title ? 'Sum up the dispute with ' + c.title : 'Sum up the dispute I have open', 'What is the next step here?', 'Any emails about this dispute?'];
    } else list = ['What needs attention right now?', 'Which cases did we win this year?', 'What did RDC email me this week?'];
    list.push(document.querySelector('#staffLink:not([hidden]), a[href="/users"]') ? 'How do I add a new case?' : 'What can I do in this tracker?');
    $('bdSugg').innerHTML = list.map(function (s) { return '<button type="button" class="bd-chip">' + esc(s) + '</button>'; }).join('');
    var n = firstName(); $('bdHi').innerHTML = 'Hi' + (n ? ' ' + esc(n) : '') + ', I’m <em>Lex</em>';
  }

  function bubble(role, text, steps, isErr) {
    hello.hidden = true;
    var d = document.createElement('div'); d.className = 'msg ' + (role === 'user' ? 'me' : 'ai') + (isErr ? ' bad' : '');
    d.innerHTML = role === 'user' ? '<p>' + esc(text).replace(/\n/g, '<br>') + '</p>' : md(text);
    if (steps && steps.length) {
      var s = document.createElement('details'); s.className = 'steps';
      s.innerHTML = '<summary>' + steps.length + ' lookup' + (steps.length > 1 ? 's' : '') + '</summary><ul>' + steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      d.appendChild(s);
    }
    msgs.appendChild(d); $('bdDel').hidden = false;
    return d;
  }
  var toEnd = function () { msgs.scrollTop = msgs.scrollHeight; };
  function drawAll() {
    msgs.querySelectorAll('.msg').forEach(function (m) { m.remove(); });
    hello.hidden = history.length > 0; $('bdDel').hidden = !history.length; $('bdConfirm').hidden = true;
    history.forEach(function (m) { bubble(m.role, m.text, m.steps); });
    toEnd();
  }

  function setOpen(on, focus) {
    panel.hidden = !on; root.classList.toggle('on', on);
    fab.setAttribute('aria-expanded', String(on)); fab.setAttribute('aria-label', on ? 'Close Lex' : 'Ask Lex, your legal buddy');
    try { sessionStorage.setItem(OPEN_KEY, on ? '1' : ''); } catch (e) { /* private mode */ }
    if (on) { $('bdBadge').hidden = true; history = loadHistory(); suggestions(); drawAll(); if (focus) q.focus(); }
  }
  fab.addEventListener('click', function () { setOpen(panel.hidden, true); });
  $('bdClose').addEventListener('click', function () { setOpen(false); fab.focus(); });
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setOpen(false); fab.focus(); } });

  var grow = function () { q.style.height = 'auto'; q.style.height = Math.min(q.scrollHeight, 160) + 'px'; };
  q.addEventListener('input', grow);
  q.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var text = q.value.trim(); if (!text || busy) return;
    busy = true; send.disabled = true; q.value = ''; grow();
    history = loadHistory(); takeBackUnanswered(history);
    history.push({ role: 'user', text: text }); saveHistory(history); bubble('user', text); toEnd();
    var wait = bubble('assistant', ''); wait.classList.add('wait');
    wait.innerHTML = '<span class="dots"><i></i><i></i><i></i></span> Lex is checking the files…'; toEnd();
    $('bdState').textContent = 'Looking it up…';
    try {
      var j = await askServer(history);
      wait.remove();
      history.push({ role: 'assistant', text: j.reply, steps: j.steps }); saveHistory(history);
      var d = bubble('assistant', j.reply, j.steps);
      msgs.scrollTop = d.offsetTop - 12; // start of the answer, not the end of a long one
      if (panel.hidden) $('bdBadge').hidden = false;
    } catch (err) {
      wait.remove(); history.pop(); saveHistory(history);
      bubble('assistant', err.message, null, true); toEnd(); q.value = text; grow();
    } finally {
      busy = false; send.disabled = false; $('bdState').textContent = 'Your legal buddy · online';
      if (!panel.hidden) q.focus();
    }
  });

  $('bdSugg').addEventListener('click', function (e) { var b = e.target.closest('.bd-chip'); if (b) { q.value = b.textContent; grow(); form.requestSubmit(); } });
  // Delete: ask first, inside the window.
  var confirmBox = $('bdConfirm');
  $('bdDel').addEventListener('click', function () { if (busy) return; confirmBox.hidden = false; $('bdDelNo').focus(); });
  $('bdDelNo').addEventListener('click', function () { confirmBox.hidden = true; $('bdDel').focus(); });
  confirmBox.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); confirmBox.hidden = true; $('bdDel').focus(); } });
  $('bdDelYes').addEventListener('click', function () {
    history = []; saveHistory(history); q.value = ''; grow(); drawAll(); suggestions();
    var st = $('bdState'); st.textContent = 'Chat deleted'; setTimeout(function () { if (!busy) st.textContent = 'Your legal buddy · online'; }, 2500);
    q.focus();
  });
  $('bdNew').addEventListener('click', function () { if (busy) return; history = []; saveHistory(history); drawAll(); suggestions(); q.focus(); });

  // Keep it open across page changes in this tab; put back a question the last page did not get an answer to.
  var left = takeBackUnanswered(history); if (left) { saveHistory(history); q.value = left; }
  var wasOpen = false; try { wasOpen = sessionStorage.getItem(OPEN_KEY) === '1'; } catch (e) { /* private mode */ }
  if (wasOpen) setOpen(true, false);
  // The main page fills in the user's name and the dispute list after it loads.
  document.addEventListener('click', function (e) { if (!panel.hidden && !busy && history.length === 0 && e.target.closest('#items .item')) setTimeout(suggestions, 0); });
})();

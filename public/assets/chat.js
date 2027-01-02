// AI chat page. The conversation lives in this browser tab only (sessionStorage); the server keeps no chat log.
(function () {
  var root = document.querySelector('.chatpage'), csrf = root.dataset.csrf;
  var msgs = document.getElementById('msgs'), hello = document.getElementById('hello');
  var form = document.getElementById('composer'), q = document.getElementById('q'), send = document.getElementById('send');
  // Shared with the Lex bubble on other pages (public/assets/buddy.js, loaded first): same conversation, same Markdown.
  var C = window.rdcChat, esc = C.esc, md = C.md, busy = false;
  var history = C.loadHistory(), left = C.takeBackUnanswered(history);
  var keep = function () { C.saveHistory(history); };
  if (left) { keep(); q.value = left; }

  function bubble(role, text, steps, isErr) {
    hello.hidden = true;
    var d = document.createElement('div'); d.className = 'msg ' + (role === 'user' ? 'me' : 'ai') + (isErr ? ' bad' : '');
    d.innerHTML = role === 'user' ? '<p>' + esc(text).replace(/\n/g, '<br>') + '</p>' : md(text);
    if (steps && steps.length) {
      var s = document.createElement('details'); s.className = 'steps';
      s.innerHTML = '<summary>' + steps.length + ' lookup' + (steps.length > 1 ? 's' : '') + '</summary><ul>' + steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      d.appendChild(s);
    }
    msgs.appendChild(d); d.scrollIntoView({ block: 'end', behavior: 'smooth' });
    return d;
  }
  history.forEach(function (m) { bubble(m.role, m.text, m.steps); });

  var grow = function () { q.style.height = 'auto'; q.style.height = Math.min(q.scrollHeight, 220) + 'px'; };
  q.addEventListener('input', grow);
  q.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var text = q.value.trim(); if (!text || busy) return;
    busy = true; send.disabled = true; q.value = ''; grow();
    history.push({ role: 'user', text: text }); keep(); bubble('user', text);
    var wait = bubble('assistant', ''); wait.classList.add('wait'); wait.innerHTML = '<span class="dots"><i></i><i></i><i></i></span> Looking it up…';
    try {
      var j = await C.ask(history);
      wait.remove();
      history.push({ role: 'assistant', text: j.reply, steps: j.steps }); keep(); bubble('assistant', j.reply, j.steps);
    } catch (err) {
      wait.remove(); history.pop(); keep(); // the question was not answered: take it back so it can be asked again
      bubble('assistant', err.message, null, true); q.value = text; grow();
    } finally { busy = false; send.disabled = false; q.focus(); }
  });

  document.querySelectorAll('.sugg .chip').forEach(function (b) { b.addEventListener('click', function () { q.value = b.textContent; grow(); form.requestSubmit(); }); });
  // Delete chat: ask first.
  var del = document.getElementById('delChat'), box = document.getElementById('delBox');
  var showDel = function () { del.hidden = !history.length; };
  new MutationObserver(showDel).observe(msgs, { childList: true }); showDel();
  del.addEventListener('click', function () { if (busy) return; box.hidden = false; document.getElementById('delNo').focus(); });
  document.getElementById('delNo').addEventListener('click', function () { box.hidden = true; del.focus(); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { box.hidden = true; del.focus(); } });
  document.getElementById('delYes').addEventListener('click', function () {
    history = []; keep(); msgs.querySelectorAll('.msg').forEach(function (m) { m.remove(); }); hello.hidden = false; box.hidden = true; q.value = ''; q.focus();
  });
  document.getElementById('newChat').addEventListener('click', function () {
    if (busy) return; history = []; keep(); msgs.querySelectorAll('.msg').forEach(function (m) { m.remove(); }); hello.hidden = false; q.focus();
  });

  // ---------- how I want answers ----------
  var prefs = document.getElementById('prefs'), pbtn = document.getElementById('prefsBtn'), pmsg = document.getElementById('prefsMsg');
  pbtn.addEventListener('click', function () { prefs.hidden = !prefs.hidden; pbtn.setAttribute('aria-expanded', String(!prefs.hidden)); if (!prefs.hidden) document.getElementById('prefsText').focus(); });
  prefs.addEventListener('submit', async function (e) {
    e.preventDefault(); pmsg.textContent = 'Saving…';
    try {
      var r = await fetch('/api/chat-prefs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': csrf },
        body: JSON.stringify({ instructions: document.getElementById('prefsText').value }) });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(j.error || 'Could not save.');
      pmsg.textContent = 'Saved. The next answer follows it.';
    } catch (err) { pmsg.textContent = err.message; }
  });
})();

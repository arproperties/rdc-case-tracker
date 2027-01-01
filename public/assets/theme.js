// Theme page (/themes). The real colours live in app.css; these only draw the previews.
(() => {
const grid = document.getElementById('tDark');
if (!grid) return;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// [id, name, note, page, panel, side, accent, second accent, text]
const THEMES = [
  ['midnight', 'Midnight', 'Deep purple glow. The default.', '#13111F', '#242038', '#1B1530', '#A78BFA', '#F472B6', '#F4F1FF'],
  ['graphite', 'Graphite', 'Calm grey, soft blue.', '#17181B', '#27282D', '#1E1F23', '#8EA3F5', '#7FCFBF', '#ECEDF0'],
  ['ocean', 'Ocean', 'Cool navy and teal.', '#0D1620', '#172636', '#0F1D2B', '#38BDF8', '#2DD4BF', '#E8F4FB'],
  ['espresso', 'Espresso', 'Warm brown and amber.', '#1A1512', '#2A221D', '#211A16', '#F0A35E', '#E07A5F', '#F7EEE6'],
  ['lavender', 'Lavender', 'Bright and fresh.', '#E9E7F3', '#FFFFFF', '#2A1F4D', '#7C3AED', '#DB2777', '#1D1830'],
  ['soft', 'Soft light', 'Gentle light grey.', '#D9D6E0', '#EAE8F0', '#2E2748', '#6D4FC2', '#B8467A', '#221D33'],
];
const DARK = new Set(['midnight', 'graphite', 'ocean', 'espresso']);
const cur = () => document.documentElement.dataset.theme || 'midnight';
function card([id, name, note, bg, panel, side, a, b, ink]) {
  const on = cur() === id, line = DARK.has(id) ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.07)';
  return `<button type="button" class="tcard ${on ? 'on' : ''}" data-id="${id}" aria-pressed="${on}">
    <span class="tprev" style="background:${bg}" aria-hidden="true">
      <span class="tp-side" style="background:${side}"><i style="background:linear-gradient(135deg,${a},${b})"></i><s></s><s></s><s></s></span>
      <span class="tp-main">
        <span class="tp-hero" style="background:${panel};border-color:${line}"><i style="background:linear-gradient(135deg,${a},${b})"></i><span><b style="background:${ink}"></b><b style="background:linear-gradient(90deg,${a},${b})"></b></span></span>
        <span class="tp-stats">${[a, '#F5B83D', '#34D399', b].map(c => `<span style="background:${panel};border-color:${line}"><i style="background:${c}"></i></span>`).join('')}</span>
        <span class="tp-rows" style="background:${panel};border-color:${line}">${[1, 2, 3].map(() => `<span><i style="background:${a}"></i><b style="background:${ink}"></b></span>`).join('')}</span>
      </span>
    </span>
    <span class="tmeta"><span><b>${esc(name)}</b><small>${esc(note)}</small></span><span class="tcheck">${on ? 'In use' : 'Use'}</span></span>
  </button>`;
}
function render() {
  document.getElementById('tDark').innerHTML = THEMES.filter(t => DARK.has(t[0])).map(card).join('');
  document.getElementById('tLight').innerHTML = THEMES.filter(t => !DARK.has(t[0])).map(card).join('');
}
document.querySelector('.themes').addEventListener('click', e => {
  const c = e.target.closest('[data-id]'); if (!c) return;
  const id = c.dataset.id;
  if (id === 'midnight') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = id;
  try { localStorage.setItem('rdc.theme', id); } catch (x) { /* private mode */ }
  render();
});
render();
})();

// Dialogs open as right-side panels: slide out on close, close on Esc or a click outside.
(() => {
  const P = HTMLDialogElement.prototype, close = P.close;
  P.close = function (v) {
    if (!this.open || this.classList.contains('closing')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return close.call(this, v);
    this.classList.add('closing');
    setTimeout(() => { this.classList.remove('closing'); close.call(this, v); }, 220);
  };
  document.addEventListener('cancel', e => { if (e.target instanceof HTMLDialogElement) { e.preventDefault(); e.target.close(); } }, true);
  document.addEventListener('mousedown', e => { if (e.target instanceof HTMLDialogElement && e.target.open) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left) e.target.close(); } });
})();

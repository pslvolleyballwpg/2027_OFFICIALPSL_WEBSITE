/* =====================================================
   PSL FREE AGENTS  -  player list + "List yourself" form.
   Players are saved to the "Free Agents" tab of the PSL Google Sheet
   through the Apps Script (Code.gs). Nothing secret lives here.
   ===================================================== */
(function () {
// ▼ Paste your existing PSL Apps Script web app URL here (the same /exec URL your other forms use)
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyRrEHXg-X1zAGmIIgAZoLveWwschBuxIoGb_YQYvKD0-jQpgx-WUfbgSvWJd9DM38zEw/exec';

const POS = ['Setter', 'Outside Hitter', 'Opposite Hitter', 'Middle Blocker', 'Libero', 'Defensive Specialist'];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s).toLowerCase();
const splitPos = s => String(s || '').split(/[,/]+/).map(x => x.trim()).filter(Boolean);
const ago = t => {
  const ms = Date.parse(t); if (!ms) return '';
  const d = Math.floor((Date.now() - ms) / 86400000);
  return d <= 0 ? 'Listed today' : d === 1 ? 'Listed yesterday' : `Listed ${d} days ago`;
};

let players = [], filter = '', loaded = false;

// Talks to the Google Apps Script the same way your contact and pre-register forms do
// (a script tag with a callback), which avoids the browser's cross-site blocking.
function callScript(params) {
  return new Promise((resolve, reject) => {
    const cb = 'pslFa' + Date.now() + Math.random().toString(36).slice(2, 8);
    const tag = document.createElement('script');
    const timer = setTimeout(() => { done(); reject(new Error('timeout')); }, 20000);
    function done() { clearTimeout(timer); delete window[cb]; tag.remove(); }
    window[cb] = data => { done(); resolve(data); };
    tag.onerror = () => { done(); reject(new Error('network')); };
    tag.src = SCRIPT_URL + '?' + new URLSearchParams(Object.assign({}, params, {callback: cb, t: Date.now()}));
    document.body.appendChild(tag);
  });
}
const NOT_DEPLOYED = 'The Google script hasn’t been updated yet. In Apps Script, deploy a new version.';

function showEmpty(title, text) {
  $('empty').hidden = false;
  $('empty').innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p>`;
}

/* ---------- Board ---------- */
function render() {
  $('count').textContent = loaded ? players.length : '–';

  const counts = {};
  players.forEach(p => splitPos(p.positions).forEach(x => {
    const k = norm(x); counts[k] = counts[k] || {label: x, n: 0}; counts[k].n++;
  }));
  const ord = k => { const i = POS.map(norm).indexOf(k); return i < 0 ? 99 : i; };
  const keys = Object.keys(counts).sort((a, b) => ord(a) - ord(b) || a.localeCompare(b));
  if (filter && !counts[filter]) filter = '';
  const btn = (k, label) => `<button type="button" class="filter-button${filter === k ? ' active' : ''}" data-p="${esc(k)}" aria-pressed="${filter === k}">${esc(label)}</button>`;
  $('chips').innerHTML = keys.length
    ? btn('', 'All Positions') + keys.map(k => btn(k, `${counts[k].label} (${counts[k].n})`)).join('')
    : '';

  const q = norm($('q').value.trim());
  const list = players.filter(p => {
    if (filter && !splitPos(p.positions).some(x => norm(x) === filter)) return false;
    return !q || norm([p.firstName, p.lastName, p.positions, p.experience].join(' ')).includes(q);
  });

  $('grid').innerHTML = list.map(p => {
    const name = `${p.firstName || ''} ${p.lastName || ''}`.trim();
    const contacts = [['EMAIL', p.email], ['PHONE', p.phone]].filter(r => r[1]);
    return `<article class="card fa-card">
      <div class="card-number">${splitPos(p.positions).map(esc).join(' / ').toUpperCase()}</div>
      <div><h3>${esc(name)}</h3><div class="fa-when">${esc(ago(p.timestamp))}</div></div>
      ${p.experience ? `<p>${esc(p.experience)}</p>` : ''}
      <div class="fa-contact">
        ${contacts.map(r => `<div><small>${r[0]}</small><span>${esc(r[1])}</span><button class="btn btn-outline small" type="button" data-copy="${esc(r[1])}">Copy</button></div>`).join('')}
      </div>
    </article>`;
  }).join('');

  if (!loaded) return;
  if (!players.length) showEmpty('No players listed yet', 'Be the first: fill out the form below and teams will be able to find you.');
  else if (!list.length) showEmpty('No match', 'Try another position or clear the search.');
  else $('empty').hidden = true;
}

async function loadPlayers() {
  try {
    const data = await callScript({form: 'freeagents'});
    if (!data || !data.ok) throw new Error((data && data.error) || 'Load failed');
    if (!Array.isArray(data.players)) throw new Error(NOT_DEPLOYED);
    players = (data.players || []).sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
    loaded = true; render();
  } catch (err) {
    showEmpty('Couldn’t load players', err.message === NOT_DEPLOYED ? NOT_DEPLOYED : 'Please refresh the page in a moment.');
    console.error(err);
  }
}

/* ---------- Position dropdown ---------- */
// The position boxes are written in free-agents.html; only add them here if they're missing
if (!$('pos-0')) $('posList').innerHTML = POS.map((p, i) => `<label><input type="checkbox" name="positions" value="${p}" id="pos-${i}">${p}</label>`).join('');
const selectedPos = () => POS.filter((_, i) => $('pos-' + i).checked);
function syncPos() {
  const sel = selectedPos();
  $('posSum').textContent = sel.length ? sel.join(', ') : 'Choose position(s)';
  $('posSum').classList.toggle('ph', !sel.length);
}
$('posList').addEventListener('change', syncPos);
document.addEventListener('click', e => { if (!e.target.closest('#posDD')) $('posDD').open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('posDD').open) { $('posDD').open = false; $('posSum').focus(); } });
syncPos();

/* ---------- Form ---------- */
const msg = (text, ok) => { $('formMsg').textContent = text; $('formMsg').className = 'form-error' + (ok ? ' fa-success' : ''); };

let saving = false;
$('form').addEventListener('submit', async e => {
  e.preventDefault();
  if (saving) return;
  const v = id => $(id).value.trim();
  const data = {
    form: 'freeagent',
    firstName: v('f-first'), lastName: v('f-last'), positions: selectedPos().join(', '),
    experience: v('f-exp'), email: v('f-email'), phone: v('f-phone'), website: v('f-website')
  };
  if (!data.firstName) { msg('Please enter your first name.'); return $('f-first').focus(); }
  if (!data.lastName) { msg('Please enter your last name.'); return $('f-last').focus(); }
  if (!data.positions) { msg('Please choose at least one position.'); return $('posSum').focus(); }
  if (!data.experience) { msg('Please tell teams about your experience.'); return $('f-exp').focus(); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { msg('Please enter a valid email address.'); return $('f-email').focus(); }
  if ((data.phone.match(/\d/g) || []).length < 7) { msg('Please enter a full phone number.'); return $('f-phone').focus(); }

  saving = true; $('save').disabled = true; msg('');
  $('save').textContent = 'SAVING...';
  try {
    const out = await callScript(data);
    if (!out || !out.ok) throw new Error((out && out.error) || 'Save failed');
    if (!out.saved) throw new Error(NOT_DEPLOYED);
    msg(out.updated ? 'Your listing was updated.' : 'You’re on the list! Teams can now find you above.', true);
    $('form').reset(); syncPos();
    await loadPlayers();
  } catch (err) {
    msg(err.message === 'timeout' || err.message === 'network' ? 'Couldn’t reach the server. Check your connection and try again.' : err.message);
  } finally { saving = false; $('save').disabled = false; $('save').textContent = 'POST LISTING →'; }
});

/* ---------- Filters & copy ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.classList.contains('filter-button') && t.dataset.p !== undefined) { filter = t.dataset.p; render(); return; }
  if (t.dataset.copy !== undefined) {
    try { await navigator.clipboard.writeText(t.dataset.copy); t.textContent = 'Copied'; }
    catch { t.textContent = 'Select & copy'; }
    setTimeout(() => t.textContent = 'Copy', 1600);
  }
});
$('q').addEventListener('input', render);

if (SCRIPT_URL.startsWith('http')) loadPlayers();
else showEmpty('Almost ready', 'Add your Apps Script web app URL to SCRIPT_URL in this page.');
})();

/* 221 SEN BARBER — Gestion du salon (gérant + coiffeurs)
   Cahier des coupes · Dépenses · Comptes · Réservations · Clients */
const S = window.SBStore;
const $ = id => document.getElementById(id);

const BARBERS = ['Bocar', 'Do', 'Vito'];
const BOOK_BARBERS = [...BARBERS, 'Peu importe'];
const STATUSES = ['En attente', 'Confirmé', 'Terminé', 'Annulé'];
const PAYS = ['Espèces', 'Wave', 'Orange Money'];
const OTHER = '__autre__';

/* Tarifs officiels du salon (FCFA) — pré-remplissent le montant, qui reste modifiable. */
const SERVICES = [
  ['Adultes', [
    ['Coupe Dégradé / Taper Classique', 6000],
    ['Coupe + Wave Stylée', 8000],
    ['Coupe + Teinture', 8000],
    ['Coupe + Teinture + Barbe', 10000],
    ['Coupe Personnalisée', 10000],
    ['Coupe Européenne Simple', 8000],
    ['Coupe Européenne Personnalisée', 10000],
    ['Rasage Tondeuse', 5000],
    ['Boule à Zéro', 5000],
    ['Contours Précis', 3000],
    ['Barbe Simple', 1500],
    ['Barbe Complète', 2500],
  ]],
  ['Adolescents', [
    ['Coupe Dégradé / Taper Moderne (Ado)', 5000],
    ['Coupe + Wave Stylée (Ado)', 8000],
    ['Rasage Tondeuse (Ado)', 4000],
    ['Contours Précis (Ado)', 1500],
  ]],
  ['Enfants', [
    ['Coupe Dégradé / Tapet (Enfant)', 4000],
    ['Coupe + Wave Stylée (Enfant)', 7000],
    ['Rasage Tondeuse (Enfant)', 3000],
    ['Contours Précis (Enfant)', 1500],
  ]],
  ['Soins & formules', [
    ['Shampoing Simple', 1000],
    ['Shampoing Enfants', 1000],
    ['Shampoing Adulte', 1500],
    ['Shampoing + Massage', 3000],
    ['Teinte Noire', 1500],
    ['Teinte Couleur', 8000],
    ['Défrichage Pro', 2000],
    ['Soins de Visage', null],
    ['Installation Dreadlocks', null],
    ['Installation Sisterlocks', null],
    ['Resserrage et Traitement', null],
  ]],
];
const PRICE = {};
SERVICES.forEach(([, list]) => list.forEach(([n, p]) => { PRICE[n] = p; }));

let DATA = { bookings: [], clients: [], cuts: [], expenses: [] };
let PERIOD = { key: 'today', from: '', to: '' };
let TAB = 'cahier';

/* ---------- utilitaires ---------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function today() { return ymd(new Date()); }
function addDays(iso, n) { const d = new Date(iso + 'T00:00'); d.setDate(d.getDate() + n); return ymd(d); }
function money(n) { return (Number(n) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ') + ' F'; }
function fmtDay(iso) {
  if (iso === today()) return "Aujourd'hui";
  return new Date(iso + 'T00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
}
function fmtShort(iso) { return new Date(iso + 'T00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }); }
function fmtDT(d, t) {
  return new Date(d + 'T00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) + ' · ' + t;
}
function fmtCreated(iso) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
function sum(rows, key) { return rows.reduce((t, r) => t + (Number(r[key]) || 0), 0); }
function isToday(isoTs) { return ymd(new Date(isoTs)) === today(); }
function payClass(p) { return p === 'Wave' ? 'wave' : p === 'Orange Money' ? 'om' : 'cash'; }

function flash(id, msg) {
  const a = $(id);
  a.textContent = msg; a.classList.add('show');
  clearTimeout(a._t);
  a._t = setTimeout(() => a.classList.remove('show'), 6000);
}
function hide(id) { $(id).classList.remove('show'); }

function fail(err) {
  const m = (err && err.message) || '';
  if (/Session invalide/i.test(m)) { S.staffLogout(); location.reload(); return; }
  const a = $('dashError');
  a.textContent = /Could not find the function|schema cache/i.test(m)
    ? "La partie gestion n'est pas encore activée sur la base de données."
    : (m || 'Service momentanément indisponible. Vérifiez votre connexion et réessayez.');
  a.classList.add('show');
}

/* ---------- connexion ---------- */
$('adminLoginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    await S.staffLogin($('adm-who').value, $('adm-pass').value);
    await enterDash();
  } catch (err) {
    const a = $('admError'); a.textContent = err.message; a.classList.add('show');
  } finally { if (btn) btn.disabled = false; }
});
$('logoutBtn').onclick = () => { S.staffLogout(); location.reload(); };

/* ---------- onglets ---------- */
function showTab(tab) {
  TAB = tab;
  document.querySelectorAll('#admTabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  ['cahier', 'depenses', 'comptes', 'rdv', 'clients'].forEach(t => $('panel-' + t).classList.toggle('hidden', t !== tab));
  $('periodBar').classList.toggle('hidden', tab === 'rdv' || tab === 'clients');
}
document.querySelectorAll('#admTabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });

/* ---------- période ---------- */
function periodRange(key) {
  const t = today();
  if (key === 'yesterday') { const y = addDays(t, -1); return [y, y]; }
  if (key === 'week') return [addDays(t, -6), t];
  if (key === 'month') return [t.slice(0, 8) + '01', t];
  if (key === 'lastmonth') {
    const d = new Date(); d.setDate(0);            // dernier jour du mois précédent
    const end = ymd(d);
    return [end.slice(0, 8) + '01', end];
  }
  return [t, t];
}
function periodLabel() {
  const names = { today: "aujourd'hui", yesterday: 'hier', week: '7 derniers jours', month: 'ce mois', lastmonth: 'le mois dernier' };
  if (names[PERIOD.key]) return names[PERIOD.key];
  return PERIOD.from === PERIOD.to ? 'le ' + fmtShort(PERIOD.from) : 'du ' + fmtShort(PERIOD.from) + ' au ' + fmtShort(PERIOD.to);
}
function whenTag() { return ` <span class="when">${esc(periodLabel())}</span>`; }
async function setPeriod(key, from, to) {
  if (key !== 'custom') [from, to] = periodRange(key);
  if (from > to) [from, to] = [to, from];
  PERIOD = { key, from, to };
  $('p-from').value = from; $('p-to').value = to;
  document.querySelectorAll('#periodChips button').forEach(b => b.classList.toggle('active', b.dataset.p === key));
  await loadMoney();
}
document.querySelectorAll('#periodChips button').forEach(b => { b.onclick = () => setPeriod(b.dataset.p); });
['p-from', 'p-to'].forEach(id => {
  $(id).addEventListener('change', () => {
    const f = $('p-from').value, t = $('p-to').value;
    if (f && t) setPeriod('custom', f, t);
  });
});
/* Si on note une ligne à une date hors de la période affichée, on affiche ce jour-là. */
async function showDay(date) {
  if (date < PERIOD.from || date > PERIOD.to) await setPeriod('custom', date, date);
  else await loadMoney();
}

/* ---------- chargement ---------- */
async function loadMoney() {
  try {
    const [cuts, expenses] = await Promise.all([S.listCuts(PERIOD.from, PERIOD.to), S.listExpenses(PERIOD.from, PERIOD.to)]);
    DATA.cuts = cuts; DATA.expenses = expenses;
    hide('dashError');
    renderStats(); renderCuts(); renderExpenses(); renderComptes();
  } catch (err) { fail(err); }
}
async function loadBookings() {
  try {
    const [bookings, clients] = await Promise.all([S.staffBookings(), S.staffClients()]);
    DATA.bookings = bookings; DATA.clients = clients;
    renderStats(); renderBookings(); renderClients();
  } catch (err) {
    $('bookingsBody').innerHTML = '<tr><td colspan="6"><p class="empty">Service momentanément indisponible. Vérifiez votre connexion et réessayez.</p></td></tr>';
    fail(err);
  }
}

/* ---------- chiffres du haut ---------- */
function renderStats() {
  const manager = S.isManager();
  const waiting = DATA.bookings.filter(b => b.status === 'En attente').length;
  $('st-1').textContent = DATA.cuts.length;
  $('st-2').textContent = money(sum(DATA.cuts, 'amount'));
  $('st-3').textContent = money(sum(DATA.cuts, 'tip'));
  if (manager) {
    $('lb-1').textContent = 'Coupes'; $('lb-2').textContent = 'Recettes'; $('lb-3').textContent = 'Pourboires';
    $('lb-4').textContent = 'Dépenses';
    $('st-4').textContent = money(sum(DATA.expenses, 'amount'));
  } else {
    $('lb-1').textContent = 'Mes coupes'; $('lb-2').textContent = 'Mes recettes'; $('lb-3').textContent = 'Mes pourboires';
    $('lb-4').textContent = 'RDV en attente';
    $('st-4').textContent = waiting;
  }
  $('rdvDot').classList.toggle('hidden', !waiting);
}

/* ====================== CAHIER DES COUPES ====================== */
(function buildServiceSelect() {
  $('c-service').innerHTML =
    SERVICES.map(([group, list]) =>
      `<optgroup label="${esc(group)}">` +
      list.map(([n, p]) => `<option value="${esc(n)}">${esc(n)}${p ? ' — ' + money(p) : ''}</option>`).join('') +
      '</optgroup>').join('') +
    `<option value="${OTHER}">Autre (préciser)…</option>`;
})();

function onServiceChange() {
  const v = $('c-service').value;
  const other = v === OTHER;
  $('c-other-wrap').classList.toggle('hidden', !other);
  $('c-other').required = other;
  if (!other && PRICE[v]) $('c-amount').value = PRICE[v];
  else $('c-amount').value = '';
}
$('c-service').addEventListener('change', onServiceChange);

function getPay() { return ($('c-pay').querySelector('.active') || {}).dataset.v || 'Espèces'; }
function setPay(v) { $('c-pay').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.v === v)); }
$('c-pay').querySelectorAll('button').forEach(b => { b.onclick = () => setPay(b.dataset.v); });

function resetCutForm() {
  $('c-service').selectedIndex = 0;
  $('c-other').value = ''; $('c-tip').value = ''; $('c-client').value = '';
  setPay('Espèces');
  onServiceChange();                 // remet le montant du tarif
}

$('cutForm').addEventListener('submit', async e => {
  e.preventDefault();
  hide('cutError'); hide('cutOk');
  const manager = S.isManager();
  const sel = $('c-service').value;
  const service = sel === OTHER ? $('c-other').value.trim() : sel;
  const amount = parseInt($('c-amount').value, 10);
  const tip = parseInt($('c-tip').value, 10) || 0;
  const barber = manager ? $('c-barber').value : S.currentStaff().name;
  const date = $('c-date').value || today();

  if (manager && !barber) return flash('cutError', 'Choisissez le coiffeur.');
  if (!service) return flash('cutError', 'Indiquez la prestation.');
  if (isNaN(amount) || amount < 0) return flash('cutError', 'Indiquez le montant payé.');

  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    await S.addCut({ barber, client: $('c-client').value.trim(), service, amount, tip, pay: getPay(), date });
    resetCutForm();
    flash('cutOk', `✓ Coupe notée — ${barber} · ${money(amount)}${tip ? ' + ' + money(tip) + ' de pourboire' : ''}`);
    await showDay(date);
  } catch (err) {
    if (/Session invalide/i.test(err.message)) return fail(err);
    flash('cutError', err.message);
  } finally { if (btn) btn.disabled = false; }
});

$('f-cut-barber').addEventListener('input', renderCuts);

function renderCuts() {
  const manager = S.isManager();
  const fb = manager ? $('f-cut-barber').value : '';
  const rows = fb ? DATA.cuts.filter(c => c.barber === fb) : DATA.cuts;
  $('cutsTitle').innerHTML = (manager ? 'Coupes' : 'Mes coupes') + whenTag();

  const body = $('cutsBody'), foot = $('cutsFoot');
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="3"><p class="empty">Aucune coupe notée sur cette période.</p></td></tr>';
    foot.innerHTML = '';
    return;
  }
  body.innerHTML = rows.map(c => {
    const canDel = manager || isToday(c.createdAt);
    const who = [c.barber, c.clientName, fmtDay(c.date)].filter(Boolean).map(esc).join(' · ');
    return `<tr>
      <td><span class="cname">${esc(c.service)}</span><span class="s2">${who}</span><span class="s2"><span class="pill ${payClass(c.pay)}">${esc(c.pay)}</span></span></td>
      <td class="num">${money(c.amount)}${c.tip ? `<span class="s2 tip">+ ${money(c.tip)} pourboire</span>` : ''}</td>
      <td class="act">${canDel ? `<button class="del" data-id="${c.id}" title="Supprimer" aria-label="Supprimer">×</button>` : ''}</td>
    </tr>`;
  }).join('');
  foot.innerHTML = `<tr><td>Total · ${rows.length} coupe${rows.length > 1 ? 's' : ''}</td>
    <td class="num">${money(sum(rows, 'amount'))}<span class="s2 tip">+ ${money(sum(rows, 'tip'))} pourboires</span></td><td></td></tr>`;

  body.querySelectorAll('button.del').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Supprimer cette ligne du cahier ?')) return;
      btn.disabled = true;
      try { await S.deleteCut(btn.dataset.id); } catch (err) { fail(err); }
      await loadMoney();
    };
  });
}

/* ====================== DÉPENSES ====================== */
$('expForm').addEventListener('submit', async e => {
  e.preventDefault();
  hide('expError'); hide('expOk');
  const label = $('e-label').value.trim();
  const amount = parseInt($('e-amount').value, 10);
  const date = $('e-date').value || today();
  if (!label) return flash('expError', 'Indiquez ce qui a été acheté ou payé.');
  if (isNaN(amount) || amount <= 0) return flash('expError', 'Indiquez le montant.');

  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    await S.addExpense({ label, category: $('e-category').value, amount, date });
    $('e-label').value = ''; $('e-amount').value = '';
    flash('expOk', `✓ Dépense notée — ${label} · ${money(amount)}`);
    await showDay(date);
  } catch (err) {
    if (/Session invalide/i.test(err.message)) return fail(err);
    flash('expError', err.message);
  } finally { if (btn) btn.disabled = false; }
});

function renderExpenses() {
  const manager = S.isManager();
  const rows = DATA.expenses;
  $('expTitle').innerHTML = (manager ? 'Dépenses' : 'Mes dépenses notées') + whenTag();
  const body = $('expBody'), foot = $('expFoot');
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="3"><p class="empty">Aucune dépense notée sur cette période.</p></td></tr>';
    foot.innerHTML = '';
    return;
  }
  body.innerHTML = rows.map(x => {
    const canDel = manager || isToday(x.createdAt);
    const meta = [x.category, x.createdBy ? 'noté par ' + x.createdBy : '', fmtDay(x.date)].filter(Boolean).map(esc).join(' · ');
    return `<tr>
      <td><span class="cname">${esc(x.label)}</span><span class="s2">${meta}</span></td>
      <td class="num">${money(x.amount)}</td>
      <td class="act">${canDel ? `<button class="del" data-id="${x.id}" title="Supprimer" aria-label="Supprimer">×</button>` : ''}</td>
    </tr>`;
  }).join('');
  foot.innerHTML = `<tr><td>Total · ${rows.length} dépense${rows.length > 1 ? 's' : ''}</td>
    <td class="num">${money(sum(rows, 'amount'))}</td><td></td></tr>`;

  body.querySelectorAll('button.del').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Supprimer cette dépense ?')) return;
      btn.disabled = true;
      try { await S.deleteExpense(btn.dataset.id); } catch (err) { fail(err); }
      await loadMoney();
    };
  });
}

/* ====================== COMPTES ====================== */
function renderComptes() {
  const manager = S.isManager();
  const cuts = DATA.cuts, exps = DATA.expenses;
  const rec = sum(cuts, 'amount'), tips = sum(cuts, 'tip'), dep = sum(exps, 'amount');
  $('cptTitle').innerHTML = (manager ? 'Comptes' : 'Mes comptes') + whenTag();

  /* bilan (gérant) */
  $('balanceBox').classList.toggle('hidden', !manager);
  $('exportBtn').classList.toggle('hidden', !manager);
  $('bl-rec').textContent = money(rec);
  $('bl-dep').textContent = money(dep);
  $('bl-net').textContent = money(rec - dep);
  $('bl-net').parentElement.classList.toggle('neg', rec - dep < 0);

  /* par coiffeur */
  const names = manager ? [...new Set([...BARBERS, ...cuts.map(c => c.barber)])] : [S.currentStaff().name];
  $('cptBarbers').innerHTML = names.map(n => {
    const r = cuts.filter(c => c.barber === n);
    return `<tr><td class="cname">${esc(n)}</td><td class="num">${r.length}</td>
      <td class="num">${money(sum(r, 'amount'))}</td><td class="num tip">${money(sum(r, 'tip'))}</td></tr>`;
  }).join('');
  $('cptBarbersFoot').innerHTML = manager
    ? `<tr><td>Total salon</td><td class="num">${cuts.length}</td><td class="num">${money(rec)}</td><td class="num tip">${money(tips)}</td></tr>`
    : '';

  /* par moyen de paiement */
  $('cptPay').innerHTML = PAYS.map(p => {
    const r = cuts.filter(c => c.pay === p);
    return `<tr><td><span class="pill ${payClass(p)}">${esc(p)}</span></td><td class="num">${r.length}</td><td class="num">${money(sum(r, 'amount'))}</td></tr>`;
  }).join('');

  /* dépenses par catégorie (gérant) */
  $('cptCatWrap').classList.toggle('hidden', !manager);
  const cats = {};
  exps.forEach(x => { cats[x.category] = (cats[x.category] || 0) + x.amount; });
  const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  $('cptCat').innerHTML = catRows.length
    ? catRows.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num">${money(v)}</td></tr>`).join('')
    : '<tr><td colspan="2"><p class="empty sm">Aucune dépense.</p></td></tr>';

  /* jour par jour */
  $('thDayDep').classList.toggle('hidden', !manager);
  $('thDayNet').classList.toggle('hidden', !manager);
  const days = {};
  cuts.forEach(c => { (days[c.date] = days[c.date] || { n: 0, rec: 0, tip: 0, dep: 0 }); days[c.date].n++; days[c.date].rec += c.amount; days[c.date].tip += c.tip; });
  if (manager) exps.forEach(x => { (days[x.date] = days[x.date] || { n: 0, rec: 0, tip: 0, dep: 0 }); days[x.date].dep += x.amount; });
  const dayKeys = Object.keys(days).sort().reverse();
  $('cptDays').innerHTML = dayKeys.length
    ? dayKeys.map(k => {
      const d = days[k];
      return `<tr><td>${esc(fmtDay(k))}</td><td class="num">${d.n}</td><td class="num">${money(d.rec)}</td><td class="num tip">${money(d.tip)}</td>` +
        (manager ? `<td class="num">${money(d.dep)}</td><td class="num ${d.rec - d.dep < 0 ? 'bad' : 'good'}">${money(d.rec - d.dep)}</td>` : '') + '</tr>';
    }).join('')
    : `<tr><td colspan="${manager ? 6 : 4}"><p class="empty sm">Rien sur cette période.</p></td></tr>`;
}

/* Export CSV (s'ouvre dans Excel) — gérant */
$('exportBtn').onclick = () => {
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [['Type', 'Jour', 'Coiffeur', 'Libellé', 'Client', 'Paiement', 'Catégorie', 'Montant', 'Pourboire', 'Noté par']];
  DATA.cuts.forEach(c => lines.push(['Coupe', c.date, c.barber, c.service, c.clientName, c.pay, '', c.amount, c.tip, c.createdBy]));
  DATA.expenses.forEach(x => lines.push(['Dépense', x.date, '', x.label, '', '', x.category, x.amount, '', x.createdBy]));
  const csv = '﻿' + lines.map(l => l.map(q).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `221senbarber-comptes-${PERIOD.from}_${PERIOD.to}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* ====================== RÉSERVATIONS ====================== */
['f-search', 'f-barber', 'f-status', 'f-date'].forEach(id => { $(id).addEventListener('input', renderBookings); });

/* Un rendez-vous terminé se note dans le cahier : on pré-remplit le formulaire. */
function prefillCutFromBooking(b) {
  if (S.isManager()) $('c-barber').value = BARBERS.includes(b.barber) ? b.barber : '';
  if (b.service in PRICE) { $('c-service').value = b.service; onServiceChange(); }
  else { $('c-service').value = OTHER; onServiceChange(); $('c-other').value = b.service || ''; }
  $('c-client').value = b.clientName || '';
  $('c-date').value = today();
  showTab('cahier');
  flash('cutOk', `Rendez-vous de ${b.clientName || 'ce client'} terminé : vérifiez le montant, ajoutez le pourboire, puis enregistrez.`);
  $('cutForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('c-amount').focus({ preventScroll: true });
}

function renderBookings() {
  const manager = S.isManager();
  const q = $('f-search').value.trim().toLowerCase();
  const fb = $('f-barber').value, fs = $('f-status').value, fd = $('f-date').value;
  let rows = DATA.bookings;
  if (q) rows = rows.filter(b => (b.clientName + ' ' + b.clientPhone).toLowerCase().includes(q));
  if (manager && fb) rows = rows.filter(b => b.barber === fb);
  if (fs) rows = rows.filter(b => b.status === fs);
  if (fd) rows = rows.filter(b => b.date === fd);

  const body = $('bookingsBody');
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="6"><p class="empty">Aucune réservation.</p></td></tr>';
    return;
  }
  body.innerHTML = rows.map(b => {
    const barberCell = manager
      ? `<select class="bb" data-id="${b.id}">${BOOK_BARBERS.map(x => `<option${x === b.barber ? ' selected' : ''}>${x}</option>`).join('')}</select>`
      : esc(b.barber);
    const delCell = manager ? `<button class="del" data-id="${b.id}" title="Supprimer" aria-label="Supprimer">×</button>` : '';
    return `<tr data-id="${b.id}">
      <td><div class="cname">${esc(b.clientName)}</div><div class="cphone"><a href="tel:${esc(b.clientPhone)}" style="color:inherit">${esc(b.clientPhone)}</a></div></td>
      <td>${esc(b.service)}${b.note ? `<div class="cphone">${esc(b.note)}</div>` : ''}</td>
      <td>${barberCell}</td>
      <td>${fmtDT(b.date, b.time)}</td>
      <td><select class="st" data-id="${b.id}">${STATUSES.map(s => `<option${s === b.status ? ' selected' : ''}>${s}</option>`).join('')}</select></td>
      <td>${delCell}</td>
    </tr>`;
  }).join('');

  body.querySelectorAll('select.st').forEach(sel => {
    sel.onchange = async () => {
      sel.disabled = true;
      const booking = DATA.bookings.find(b => b.id === sel.dataset.id);
      const done = sel.value === 'Terminé';
      try { await S.setBookingStatus(sel.dataset.id, sel.value); } catch (err) { fail(err); }
      await loadBookings();
      if (done && booking) prefillCutFromBooking(booking);
    };
  });
  body.querySelectorAll('select.bb').forEach(sel => {
    sel.onchange = async () => {
      sel.disabled = true;
      try { await S.setBookingBarber(sel.dataset.id, sel.value); } catch (err) { fail(err); }
      await loadBookings();
    };
  });
  body.querySelectorAll('button.del').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Supprimer cette réservation ?')) return;
      btn.disabled = true;
      try { await S.deleteBooking(btn.dataset.id); } catch (err) { fail(err); }
      await loadBookings();
    };
  });
}

/* ====================== CLIENTS ====================== */
function renderClients() {
  const body = $('clientsBody');
  if (!DATA.clients.length) {
    body.innerHTML = '<tr><td colspan="4"><p class="empty">Aucun client.</p></td></tr>';
    return;
  }
  body.innerHTML = DATA.clients.map(c => {
    const n = DATA.bookings.filter(b => b.clientId === c.id).length;
    return `<tr>
      <td class="cname">${esc(c.name)}</td>
      <td><a href="tel:${esc(c.phone)}" style="color:inherit">${esc(c.phone)}</a></td>
      <td>${fmtCreated(c.createdAt)}</td>
      <td>${n}</td>
    </tr>`;
  }).join('');
}

/* ====================== ENTRÉE ====================== */
async function enterDash() {
  const me = S.currentStaff();
  if (!me) return;
  const manager = me.role === 'gerant';

  $('loginView').style.display = 'none';
  $('dashView').style.display = '';
  $('logoutBtn').classList.remove('hidden');

  $('dashEyebrow').textContent = manager ? 'Espace gérant' : 'Coiffeur · ' + me.name;
  $('dashTitle').textContent = manager ? 'Comptes du salon' : 'Mon cahier';
  $('c-barber-wrap').classList.toggle('hidden', !manager);
  $('f-cut-barber').classList.toggle('hidden', !manager);
  $('f-barber').style.display = manager ? '' : 'none';

  const t = today();
  ['c-date', 'e-date'].forEach(id => { $(id).value = t; $(id).max = t; });
  onServiceChange();
  showTab('cahier');
  await Promise.all([setPeriod('today'), loadBookings()]);
}

/* déjà connecté → on entre directement */
if (S.currentStaff()) enterDash();

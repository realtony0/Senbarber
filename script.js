/* 221 SEN BARBER — page d'accueil */

document.getElementById('year').textContent = new Date().getFullYear();

/* Menu mobile */
const menuBtn = document.getElementById('menuBtn');
const topNav = document.getElementById('topNav');
function setMenu(open) {
  topNav.classList.toggle('open', open);
  menuBtn.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', open);
  menuBtn.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
}
menuBtn.addEventListener('click', () => setMenu(!topNav.classList.contains('open')));
topNav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

/* « Réserver avec Bocar » : le coiffeur est déjà choisi en arrivant sur le compte */
document.querySelectorAll('a[data-barber]').forEach(a => {
  a.addEventListener('click', () => {
    localStorage.setItem('sb_pending_booking', JSON.stringify({ barber: a.dataset.barber }));
  });
});

/* Formulaire de réservation → compte client (compte.html) */
const dateInput = document.getElementById('f-date');
const now = new Date();
const todayIso = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
dateInput.min = todayIso;

document.getElementById('bookForm').addEventListener('submit', e => {
  e.preventDefault();
  localStorage.setItem('sb_pending_booking', JSON.stringify({
    barber: document.getElementById('f-barber').value,
    service: document.getElementById('f-service').value,
    date: dateInput.value,
    time: document.getElementById('f-time').value,
  }));
  window.location.href = 'compte.html';
});

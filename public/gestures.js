// Gestes tactiles : balayer une ligne, appui long, tirer la liste pour actualiser.
import { S, archiveRows, deleteRows, rowMenu, sync, targets } from './app.js';

// « row » : une fonction, qui rend la ligne au moment du geste.
export function attachSwipe(el, row) {
  let x0 = null, y0 = 0, dx = 0, active = false, hold = 0;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    // Après un appui long, certains téléphones n'envoient pas de clic : la marque ne doit pas faire ignorer
    // le toucher suivant.
    delete el.dataset.held;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; active = false;
    // Appui long : le menu du message (iOS n'envoie pas de clic droit).
    clearTimeout(hold);
    hold = setTimeout(() => { if (x0 == null || active) return; el.dataset.held = '1'; navigator.vibrate?.(8); rowMenu({ x: x0, y: y0 }, S.sel.has(row().id) ? targets() : [row()]); }, 520);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (x0 == null) return;
    dx = e.touches[0].clientX - x0;
    const dy = e.touches[0].clientY - y0;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(hold);
    if (!active && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5) active = true;
    if (!active) return;
    el.style.transform = `translateX(${dx}px)`;
    el.classList.toggle('swipe-right', dx > 0);
    el.classList.toggle('swipe-left', dx < 0);
  }, { passive: true });
  const end = () => {
    clearTimeout(hold);
    if (x0 == null) return;
    const go = active && Math.abs(dx) > Math.min(140, el.offsetWidth * 0.35);
    el.style.transform = ''; el.classList.remove('swipe-right', 'swipe-left');
    x0 = null;
    if (go) { if (dx > 0) archiveRows([row()]); else if (dx < 0) deleteRows([row()]); }
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}
export function attachPull(list, tip) {
  const READY = 60;
  let y0 = null, pull = 0, busy = false;
  const set = (px, smooth) => { tip.style.transition = smooth ? 'height .18s ease' : 'none'; tip.style.height = px + 'px'; tip.classList.toggle('is-ready', px >= READY); };
  list.addEventListener('touchstart', (e) => { y0 = !busy && e.touches.length === 1 && list.scrollTop <= 0 ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const dy = e.touches[0].clientY - y0;
    if (dy <= 0 || list.scrollTop > 0) { pull = 0; set(0, false); return; }
    pull = Math.min(96, dy * 0.5);
    set(pull, false);
  }, { passive: true });
  const end = async () => {
    if (y0 == null) return;
    y0 = null;
    if (pull < READY) return set(0, true);
    busy = true; tip.classList.add('is-loading'); set(48, true);
    try { await sync(); } finally { busy = false; tip.classList.remove('is-loading'); set(0, true); }
  };
  list.addEventListener('touchend', end);
  list.addEventListener('touchcancel', end);
}


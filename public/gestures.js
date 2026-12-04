// Gestes tactiles : balayer une ligne, appui long, tirer la liste pour actualiser.
import { h, icon } from './ui.js';
import { sync } from './app.js';

// Balayer une ligne. « pick(sens) » (1 : vers la droite, -1 : vers la gauche) : ce que fait le balayage dans ce sens,
// { key, label, icon, run(ligne) }, ou rien, et la ligne ne bouge pas. « hold(point) » : l'appui long.
// Sous la ligne qui glisse, l'action qu'on fera, à sa couleur ; passé le seuil, son icône grossit : lâcher la fait.
export function attachSwipe(el, { pick, hold: onHold = null }) {
  let x0 = null, y0 = 0, dx = 0, active = false, hold = 0, side = 0, act = null, under = null, armed = false;
  const limit = () => Math.min(140, el.offsetWidth * 0.35);
  const reset = () => {
    el.style.transform = ''; el.style.removeProperty('--dx'); el.classList.remove('is-swiping');
    under?.remove(); under = null; act = null; side = 0; armed = false;
  };
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    // Après un appui long, certains téléphones n'envoient pas de clic : la marque ne doit pas faire ignorer
    // le toucher suivant.
    delete el.dataset.held;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; active = false; reset();
    // Appui long : le menu du message (iOS n'envoie pas de clic droit).
    clearTimeout(hold);
    if (onHold) hold = setTimeout(() => { if (x0 == null || active) return; el.dataset.held = '1'; navigator.vibrate?.(8); onHold({ x: x0, y: y0 }); }, 520);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (x0 == null) return;
    dx = e.touches[0].clientX - x0;
    const dy = e.touches[0].clientY - y0;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(hold);
    if (!active && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5) active = true;
    if (!active) return;
    // L'action se décide pour chaque sens, et change si le doigt revient de l'autre côté.
    const s = Math.sign(dx);
    if (s !== side) {
      under?.remove(); under = null; armed = false;
      side = s; act = s ? pick(s) : null;
      if (act) el.prepend(under = h('div.swipe-bg', { 'aria-hidden': 'true', 'data-k': act.key, class: s > 0 ? 'to-right' : 'to-left' }, icon(act.icon, 20), h('span', act.label)));
      el.classList.toggle('is-swiping', !!act);
    }
    if (!act) { el.style.transform = ''; return; }
    el.style.transform = `translateX(${dx}px)`;
    el.style.setProperty('--dx', Math.abs(dx) + 'px');
    const on = Math.abs(dx) > limit();
    if (on !== armed) { armed = on; under.classList.toggle('is-armed', on); if (on) navigator.vibrate?.(8); }
  }, { passive: true });
  // Le système qui reprend le toucher (défilement, geste de l'appareil) annule : rien ne se fait.
  const end = (e) => {
    clearTimeout(hold);
    if (x0 == null) return;
    const go = active && armed && e.type === 'touchend' ? act : null;
    reset(); x0 = null;
    go?.run(el);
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


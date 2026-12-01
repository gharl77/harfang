// Agenda : déplacer un événement, l'allonger, ou en tracer un nouveau, d'un geste. À la souris, aussitôt ; au doigt, après un appui
// d'un instant (sinon, on fait défiler la page).
import { addDays } from './caltime.js';
import { h, locale } from './ui.js';

const STEP = 15, FAR = 5, HOLD = 420, EDGE = 36; // minutes ; pixels avant de bouger ; attente au doigt ; bord où la grille défile
const minutes = (y, col) => { const r = col.getBoundingClientRect(); return Math.max(0, Math.min(1440, Math.round(((y - r.top) / r.height) * 1440 / STEP) * STEP)); };
const at = (day, min) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min);
const dayIn = (el) => { const [y, m, d] = el.dataset.day.split('-').map(Number); return new Date(y, m - 1, d); };
// « root » : l'agenda ; « hours » : la grille des heures (elle défile) ; « eventOf(élément) » : l'événement qu'il montre ;
// « can(x) » : peut-il bouger ? « move(x, à) » : il a bougé ; « make(début, fin) » : un nouveau est tracé ; « rest() » : le geste est
// fini (pendant, la grille ne se redessine pas).
export function attachDrag(root, { hours, eventOf, can, move, make, rest }) {
  let g = null, quiet = 0;
  const fmt = (d) => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(d);
  // La colonne (ou la case du mois) sous le pointeur ; à côté, la plus proche.
  const under = (sel, x, y) => {
    const list = [...root.querySelectorAll(sel)].filter((el) => el.offsetParent);
    const gap = (el) => { const r = el.getBoundingClientRect(); return Math.max(r.left - x, 0, x - r.right) + Math.max(r.top - y, 0, y - r.bottom); };
    return list.reduce((best, el) => (!best || gap(el) < gap(best) ? el : best), null);
  };
  const stop = () => {
    if (!g) return;
    clearTimeout(g.timer); cancelAnimationFrame(g.frame);
    g.ghost?.remove(); g.el?.classList.remove('is-moving');
    for (const el of root.querySelectorAll('.is-target')) el.classList.remove('is-target');
    document.body.classList.remove('cal-dragging');
    for (const [k, fn] of Object.entries(ON)) removeEventListener(k, fn, k === 'keydown');
    g = null;
    rest();
  };
  function begin() {
    g.on = true;
    document.body.classList.add('cal-dragging');
    g.el?.classList.add('is-moving');
    if (g.kind !== 'day') { g.ghost = h('div.cal-ghost', { 'aria-hidden': 'true' }, h('b'), h('span')); if (g.color) g.ghost.style.setProperty('--c', g.color); }
    const roll = () => {
      if (!g?.on) return;
      if (g.kind !== 'day') {
        const r = hours.getBoundingClientRect(), top = hours.querySelector('.cal-time-top')?.offsetHeight || 0, up = r.top + top + EDGE - g.y, down = g.y - (r.bottom - EDGE);
        if (up > 0 || down > 0) { hours.scrollTop += (up > 0 ? -Math.min(up, EDGE) : Math.min(down, EDGE)) / 3; follow(); }
      }
      g.frame = requestAnimationFrame(roll);
    };
    follow(); roll();
  }
  function follow() {
    if (g.kind === 'day') {
      const cell = under(g.cells, g.x, g.y);
      for (const el of root.querySelectorAll('.is-target')) el.classList.toggle('is-target', el === cell);
      cell?.classList.add('is-target');
      g.days = cell ? Math.round((dayIn(cell) - g.from) / 86400e3) : 0;
      return;
    }
    const col = g.kind !== 'move' ? g.col : under('.cal-time-col', g.x, g.y) || g.col, day = dayIn(col);
    let a, b;
    if (g.kind === 'move') { const len = g.len, top = Math.max(0, Math.min(1440 - Math.min(len, 1440), Math.round((minutes(g.y, col) - g.grip) / STEP) * STEP)); a = at(day, top); b = new Date(a.getTime() + g.real); g.show = [top, Math.min(1440, top + len)]; } else {
      const base = g.kind === 'size' ? g.top : g.first, m = minutes(g.y, col), lo = g.kind === 'size' ? base : Math.min(base, m), hi = g.kind === 'size' ? Math.max(base + STEP, m) : Math.max(base, m, lo + STEP);
      a = g.kind === 'size' ? g.xe.start : at(day, lo); b = at(day, hi); g.show = [lo, hi];
    }
    g.to = { start: a, end: b };
    if (g.ghost.parentNode !== col) col.append(g.ghost);
    g.ghost.style.setProperty('--t', String(g.show[0] / 60)); g.ghost.style.setProperty('--d', String((g.show[1] - g.show[0]) / 60));
    g.ghost.firstChild.textContent = g.title; g.ghost.lastChild.textContent = `${fmt(a)} – ${fmt(b)}`;
  }
  root.addEventListener('pointerdown', (ev) => {
    if (g || ev.button !== 0 || !ev.isPrimary) return;
    const el = ev.target.closest?.('.cal-ev'), col = ev.target.closest?.('.cal-time-col'), xe = el && eventOf(el);
    if (el && (!xe || !can(xe))) return;
    const common = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, touch: ev.pointerType === 'touch', on: false };
    if (el && col && el.classList.contains('is-block')) {
      const day = dayIn(col), next = addDays(day, 1), grip = !!ev.target.closest('.cal-grip');
      // Un bout d'événement à cheval sur deux jours : on le prend par son début, on l'allonge par sa fin.
      if (grip ? xe.end <= day || xe.end > next : xe.start < day) return;
      const top = Math.max(0, (xe.start - day) / 60e3);
      g = { ...common, kind: grip ? 'size' : 'move', el, col, xe, title: xe.e.title || '', color: el.style.getPropertyValue('--c'), real: xe.end - xe.start, len: Math.max(STEP, Math.round((xe.end - xe.start) / 60e3)), top, grip: minutes(ev.clientY, col) - top };
    } else if (el) {
      const cell = el.closest('.cal-day, .cal-time-all[data-day]');
      if (!cell) return;
      g = { ...common, kind: 'day', el, xe, cells: cell.classList.contains('cal-day') ? '.cal-day' : '.cal-time-all[data-day]', from: dayIn(cell), days: 0 };
    } else if (col && ev.target === col && ev.pointerType === 'mouse') {
      g = { ...common, kind: 'draw', col, title: '', first: minutes(ev.clientY, col) };
    } else return;
    for (const [k, fn] of Object.entries(ON)) addEventListener(k, fn, k === 'keydown');
    if (g.touch) g.timer = setTimeout(() => { if (g && !g.on) { navigator.vibrate?.(15); begin(); } }, HOLD);
  });
  const onMove = (ev) => {
    if (!g || ev.pointerId !== g.id) return;
    if (!root.isConnected) return stop();
    g.x = ev.clientX; g.y = ev.clientY;
    const far = Math.hypot(g.x - g.x0, g.y - g.y0);
    if (g.on) return follow();
    if (g.touch) { if (far > 10) stop(); return; }
    if (far > FAR) begin();
  };
  const finish = (ev, done) => {
    if (!g || ev.pointerId !== g.id) return;
    const was = g;
    stop();
    if (!was.on) return;
    quiet = Date.now();
    if (!done) return;
    if (was.kind === 'draw') make(was.to.start, was.to.end);
    else if (was.kind === 'day') { if (was.days) move(was.xe, { start: addDays(was.xe.start, was.days), end: addDays(was.xe.end, was.days) }); } else if (was.to.start.getTime() !== was.xe.start.getTime() || was.to.end.getTime() !== was.xe.end.getTime()) move(was.xe, was.to);
  };
  const ON = { pointermove: onMove, pointerup: (ev) => finish(ev, true), pointercancel: (ev) => finish(ev, false), keydown: (ev) => { if (g?.on && ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); quiet = Date.now(); stop(); } } };
  // Au doigt, une fois pris, l'événement suit le doigt : la page ne défile plus.
  root.addEventListener('touchmove', (ev) => { if (g?.on) ev.preventDefault(); }, { passive: false });
  root.addEventListener('contextmenu', (ev) => { if (g?.touch) ev.preventDefault(); });
  // Le clic qui suit un geste n'ouvre rien.
  root.addEventListener('click', (ev) => { if (Date.now() - quiet < 350) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  return { busy: () => !!g?.on };
}

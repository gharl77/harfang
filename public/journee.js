// « Ma journée » : à droite de la boîte de réception, ce qui attend aujourd'hui — l'agenda (tous les comptes, les agendas abonnés, les
// anniversaires), les tâches dues ou en retard, les messages « À faire » du jour. On y dépose un message pour en faire un événement ou
// une tâche. Sur un écran étroit, il s'ouvre par-dessus, quand on le demande, sans changer le réglage.
import { FULL_PROPS, S, fail, moduleCtx, setView } from './app.js';
import { CAP, has, jmap } from './jmap.js';
import { birthSource, feedSource, mainSource, otherAccounts, otherSource } from './agendas.js';
import { taskSource, tasksHere } from './taches.js';
import { todoSource, todoable } from './todo.js';
import { addDays, dayOf, spanOf, upFirst } from './caltime.js';
import { eventFrom, taskFrom } from './reader.js';
import { h, ibtn, icon, locale, prefs, savePrefs, t, toast } from './ui.js';

const WIDE = 1040; // en deçà (largeur de la zone du courriel), pas de place pour une colonne de plus
let el = null, timer = 0, seq = 0, readAt = 0, shownDay = '';
const fmt = (o) => new Intl.DateTimeFormat(locale(), o);
const mainOf = () => el?.closest('.main') || document.querySelector('.main');
// La même mesure que la règle @container de app.css : la largeur de la zone, sans ses marges intérieures.
const wide = () => { const m = mainOf(); if (!m) return false; const cs = getComputedStyle(m); return m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) >= WIDE; };
export const dayShown = () => !!el && (el.classList.contains('is-sheet') || (prefs.dayPanel === 'on' && wide()));

// Le volet, vide, à placer dans la page ; il se remplit quand il paraît.
export function dayPanel() {
  el = h('aside.day', { 'aria-label': t('Ma journée'), tabIndex: -1, onkeydown: (e) => { if (e.key === 'Escape' && el.classList.contains('is-sheet')) { e.stopPropagation(); closeSheet(); } } });
  readAt = 0;
  clearInterval(timer);
  // Toutes les cinq minutes s'il est sous les yeux ; minuit passé, c'est une autre journée.
  timer = setInterval(() => { if (!el?.isConnected) return clearInterval(timer); if (!document.hidden && dayShown() && (Date.now() - readAt > 5 * 60e3 || shownDay !== today())) load(); return undefined; }, 60e3);
  queueMicrotask(paintToggle);
  return el;
}
// Le bouton de l'en-tête : enfoncé quand le volet est là.
export function dayButton() {
  return ibtn('sun', t('Ma journée'), () => toggleDay(), { class: 'top-day', 'aria-pressed': 'false', 'aria-keyshortcuts': 'D' });
}
function paintToggle() {
  if (!el?.isConnected) return;
  const main = mainOf(), on = prefs.dayPanel === 'on';
  if (main) main.dataset.day = on ? 'on' : 'off';
  document.querySelectorAll('.top-day').forEach((b) => b.setAttribute('aria-pressed', String(dayShown())));
  if (dayShown() && Date.now() - readAt > 60e3) load();
}
// Montrer ou cacher. Assez de place : le réglage change (il suit l'appareil). Sinon : par-dessus, le temps d'y jeter un œil.
export async function toggleDay(show = null) {
  if (S.view !== 'mail') { await setView('mail'); show = true; }
  if (!el?.isConnected) return;
  if (!wide()) { if (show === false || (show === null && el.classList.contains('is-sheet'))) closeSheet(); else openSheet(); return; }
  closeSheet();
  prefs.dayPanel = (show ?? prefs.dayPanel !== 'on') ? 'on' : 'off';
  savePrefs();
  paintToggle();
  if (prefs.dayPanel === 'on') el.focus({ preventScroll: true });
}
function openSheet() {
  el.classList.add('is-sheet');
  document.body.classList.add('day-sheet');
  paintToggle(); load();
  el.focus({ preventScroll: true });
}
function closeSheet() {
  if (!el?.classList.contains('is-sheet')) return;
  el.classList.remove('is-sheet');
  document.body.classList.remove('day-sheet');
  paintToggle();
}
// La place change (fenêtre, dossiers repliés) : le volet suit.
addEventListener('resize', () => { if (el?.isConnected) paintToggle(); });

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const timeOf = (d) => fmt({ hour: '2-digit', minute: '2-digit' }).format(d);

// Ce qu'il y a aujourd'hui, lu de toutes les sources de l'agenda, chacune à part : celle qui manque n'arrête pas les autres.
async function read() {
  const ctx = moduleCtx(), from = dayOf(new Date()), to = addDays(from, 1);
  const main = mainSource(ctx), births = birthSource(() => setView('calendar'));
  births.accountId = ctx.accountId;
  const others = await Promise.all(otherAccounts().map((a) => otherSource(a, ctx).catch(() => null)));
  const sources = [main, ctx.feeds && feedSource(), births, ...others].filter(Boolean);
  // Les calendriers masqués dans l'agenda le sont ici aussi.
  const off = (src, id) => (prefs.agendasOff || []).includes(`${src.key}|${id}`) || (src === main && (prefs.hiddenCals || []).includes(id));
  let missed = 0;
  const lists = await Promise.all(sources.map(async (src) => {
    try { return (await src.read(from, to)).filter((e) => e.status !== 'cancelled' && !Object.keys(e.calendarIds || {}).some((id) => off(src, id))).map((e) => ({ e, src, ...spanOf(e) })); } catch { missed++; return []; }
  }));
  const events = lists.flat().filter((x) => x.start < to && (x.end > from || x.start >= from)).sort((a, b) => (a.allDay === b.allDay ? a.start - b.start : a.allDay ? -1 : 1));
  // Les tâches dont l'échéance est aujourd'hui ou passée ; les messages « À faire » de même.
  const tasks = tasksHere() ? taskSource(ctx) : null;
  const dueList = async (src) => { try { return (await src.all()).map((e) => ({ e, src, ...spanOf(e) })).filter((x) => x.start < to).sort((a, b) => a.start - b.start); } catch { missed++; return []; } };
  const todos = todoable() && prefs.todoOn ? todoSource((compte, message) => ctx.openMessage(compte, message)) : null;
  return { from, events, tasks: tasks ? await dueList(tasks) : null, todos: todos ? await dueList(todos) : null, missed };
}
async function load() {
  if (!el?.isConnected) return;
  const mine = ++seq;
  readAt = Date.now(); shownDay = today();
  if (!el.firstChild) el.replaceChildren(head(new Date()), h('p.day-wait', h('span.spin'), t('Chargement…')));
  el.setAttribute('aria-busy', 'true');
  try {
    const r = await read();
    if (mine === seq && el?.isConnected) paint(r);
  } catch (e) { if (mine === seq) fail(e); } finally { if (mine === seq) el?.removeAttribute('aria-busy'); }
}
function head(day) {
  return h('div.day-head',
    h('div.day-title', h('h2', t('Ma journée')), h('span.day-date', upFirst(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(day)))),
    ibtn('refresh', t('Actualiser'), () => load(), { class: 'day-refresh' }),
    ibtn('x', t('Fermer'), () => toggleDay(false), { class: 'day-close' }));
}
function paint({ from, events, tasks, todos, missed }) {
  const now = new Date();
  const part = (kind, title, ic, items, empty, drop) => h('section.day-part', { 'data-kind': kind, ...(drop ? dropZone(drop) : {}) },
    h('h3', icon(ic, 16), h('span', title), items.length ? h('span.day-count', String(items.length)) : null),
    items.length ? h('ul.day-list', items) : h('p.day-empty', empty),
    drop && h('p.day-drop', drop.hint));
  const when = (x) => (x.start < from ? fmt({ day: 'numeric', month: 'short' }).format(x.start) : x.allDay ? t('Toute la journée') : timeOf(x.start));
  const evRow = (x) => {
    const past = !x.allDay && x.end <= now, here = !x.allDay && x.start <= now && x.end > now, place = Object.values(x.e.locations || {})[0]?.name || '';
    return h('li', h('button.day-item', { type: 'button', class: [past && 'is-past', here && 'is-now'].filter(Boolean).join(' '), onclick: () => openEvent(x) },
      h('span.day-when', when(x), !x.allDay && h('small', timeOf(x.end))),
      h('span.day-what', h('span.day-name', x.e.title || t('(sans titre)')), place && h('small', place)),
      x.src?.title && x.src.key !== 'births' && h('span.day-src', { 'aria-hidden': 'true', title: x.src.title })));
  };
  const late = (x) => (x.allDay ? x.start < from : x.start < now);
  const dueRow = (x, open) => h('li', h('button.day-item', { type: 'button', class: late(x) ? 'is-late' : '', onclick: () => open(x) },
    h('span.day-when', late(x) ? h('strong', t('En retard')) : when(x)),
    h('span.day-what', h('span.day-name', x.e.title || t('(sans titre)')), late(x) ? h('small', when(x)) : null)));
  const canEvent = has(CAP.calendars) || otherAccounts().length > 0;
  el.replaceChildren(...[head(now),
    part('events', t('Agenda'), 'calendar', events.map(evRow), t('Rien à l’agenda aujourd’hui.'), canEvent && { kind: 'event', hint: t('Déposez un message ici pour en faire un événement.') }),
    tasks && part('tasks', t('Tâches'), 'tasks', tasks.map((x) => dueRow(x, openTask)), t('Aucune tâche pour aujourd’hui.'), { kind: 'task', hint: t('Déposez un message ici pour en faire une tâche.') }),
    todos && todos.length > 0 && part('todos', t('À faire'), 'todo', todos.map((x) => dueRow(x, (y) => y.src.open(y))), '', null),
    missed > 0 && h('p.day-missed', t('Une partie n’a pas pu être lue.')),
    h('div.day-foot', h('button.linkbtn', { type: 'button', onclick: () => setView('calendar') }, t('Ouvrir l’agenda')), tasksHere() && h('button.linkbtn', { type: 'button', onclick: () => setView('tasks') }, t('Voir les tâches')))].filter(Boolean));
}
// Un clic sur un événement ouvre l'agenda (au jour d'aujourd'hui) ; une tâche s'ouvre sur place.
function openEvent(x) {
  if (x.src?.open) return x.src.open(x);
  return setView('calendar');
}
async function openTask(x) {
  if (await x.src.open(x)) load();
}
// Déposer un message (glissé de la liste) : un événement, ou une tâche, d'après lui. Tout se change avant d'enregistrer.
function dropZone({ kind }) {
  return {
    ondragover: (e) => { if (!S.dragging) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; e.currentTarget.classList.add('is-drop'); },
    ondragleave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('is-drop'); },
    ondrop: async (e) => {
      e.preventDefault(); e.currentTarget.classList.remove('is-drop');
      const rows = S.dragging; S.dragging = null; document.body.classList.remove('dragging');
      const id = rows?.[0]?.email?.id;
      if (!id) return;
      if (rows.length > 1) toast(t('Seul le premier message est utilisé.'));
      try {
        const r = await jmap([['Email/get', { accountId: S.acc, ids: [id], properties: FULL_PROPS, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]);
        const mail = r.e.list[0];
        if (!mail) return;
        if (kind === 'event') await eventFrom(mail); else await taskFrom(mail);
        load();
      } catch (err) { fail(err); }
    },
  };
}

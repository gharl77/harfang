// Tâches (JSCalendar « Task », JMAP Tasks) : ce qu'on en montre et comment on les range. Une tâche a peut-être une échéance (« due »),
// à l'heure murale de son fuseau, ou un jour seulement (« showWithoutTime »). Rien ici ne dépend du navigateur.
import { utcToWall, wall, wallToUtc, zoneOf } from './ical.js';
import { occurrences, rulesOf } from './recur.js';

export const OPEN = ['needs-action', 'in-process'];
// « progress » manquant : à faire.
export const progressOf = (task) => task?.progress || 'needs-action';
export const isDone = (task) => !OPEN.includes(progressOf(task));
export const repeats = (task) => rulesOf(task).length > 0;
// L'échéance à l'heure d'ici : « 2026-12-04 » (un jour), « 2026-12-04T14:30 » ; vide s'il n'y en a pas. (Comme celle d'un courriel
// à faire : voir afaire.js.)
export function dueHere(task, zone) {
  const due = task?.due;
  if (!due || !/^\d{4}-\d{2}-\d{2}/.test(due)) return '';
  if (task.showWithoutTime || due.length < 16) return due.slice(0, 10);
  const from = task.timeZone && task.timeZone !== zone ? zoneOf(task.timeZone) : null, ms = from && wallToUtc(due, from);
  return (ms != null && zone ? utcToWall(ms, zone) : due).slice(0, 16);
}
// Le plus pressé d'abord ; à échéance égale, la plus importante (1 l'est le plus, 0 ne dit rien) ; puis par titre.
export function sortTasks(list, zone) {
  const rank = (t) => (t.priority > 0 && t.priority <= 9 ? t.priority : 10);
  return [...list].sort((a, b) => {
    const x = dueHere(a, zone) || '9999', y = dueHere(b, zone) || '9999';
    return x < y ? -1 : x > y ? 1 : rank(a) - rank(b) || String(a.title || '').localeCompare(String(b.title || '')) || (a.id < b.id ? -1 : 1);
  });
}
// La priorité d'iCalendar, en trois mots : 1 à 4 haute, 5 moyenne, 6 à 9 basse.
export const priorityName = (n) => (!(n > 0 && n <= 9) ? '' : n < 5 ? 'high' : n === 5 ? 'medium' : 'low');
export const PRIORITY = { high: 1, medium: 5, low: 9 };
// Une tâche qui se répète, une fois faite, revient à sa prochaine date : son échéance et son début avancent d'autant, et la règle reste.
// Rend { due, start } (ceux qu'elle a), ou null s'il n'y a plus de prochaine fois ou que la règle ne se lit pas.
export function nextTime(task) {
  const said = String(task?.start || task?.due || ''), anchor = said.length === 10 ? said + 'T00:00:00' : said.length === 16 ? said + ':00' : said.slice(0, 19), rules = rulesOf(task);
  if (!rules.length || rules.some((r) => r.unreadable) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(anchor)) return null;
  const tz = task.showWithoutTime ? null : task.timeZone || null, zone = tz ? zoneOf(tz) : null;
  const real = (local) => (zone ? wallToUtc(local, zone) : null) ?? wall(local);
  const from = real(anchor), list = occurrences({ id: 't', start: anchor, timeZone: tz, showWithoutTime: !!task.showWithoutTime, duration: 'PT0S', recurrenceRules: rules, recurrenceOverrides: task.recurrenceOverrides || null }, from, from + 11 * 366 * 86400e3, tz || 'Etc/UTC');
  const next = list.find((o) => o.start > anchor);
  if (!next) return null;
  const step = wall(next.start) - wall(anchor), move = (local) => (local ? new Date(wall(local) + step).toISOString().slice(0, 19) : undefined);
  return { ...(task.due ? { due: move(task.due) } : {}), ...(task.start ? { start: move(task.start) } : {}) };
}

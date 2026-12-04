// Rappels d'agenda et de tâches, pendant que Harfang est ouvert. (Fermé, c'est le serveur qui prévient, pour les comptes « à
// l'écoute » : voir lib/watch.js.) Les événements du jour et du lendemain, et les tâches à faire, sont relus de temps en temps.
import { otherAccounts, reachAccount } from './agendas.js';
import { CAP, api, bind, has, ref } from './jmap.js';
import { onWake } from './net.js';
import { FAR, FAR_AGAIN, NEAR, alarmKey, alarmsOf, alarmText, remindOf, taskAlarms, taskEvent, taskText } from './alarms.js';
import { meetingOf } from './meet.js';
import { spread } from './recur.js';
import { lang, prefs, t, toast } from './ui.js';

export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const KEY = 'harfang.rappels', AGAIN = 10 * 60e3, LATE = 10 * 60e3;
let list = [], far = [], ctx = null, readAt = 0, farAt = 0, timer = 0, shown = new Set();

// Ce qui a déjà été dit, dans un autre onglet ou avant un rechargement. Ce que la personne a fermé y est noté en négatif : on ne
// le lui redit pas.
const said = () => { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}')).filter(([, at]) => Date.now() - Math.abs(at) < 2 * 86400e3)); } catch { return {}; } };
const write = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sans mémoire */ } };
function mark(key) {
  const all = said(), had = key in all;
  write({ ...all, [key]: all[key] < 0 ? all[key] : Date.now() });
  return had;
}
const closed = (key) => { shown.add(key); write({ ...said(), [key]: -Date.now() }); };
// Un mot dans la page, qui reste jusqu'à ce qu'on le ferme.
// « join » : la réunion en ligne, s'il y en a une ; « task » : c'est une tâche, que le bouton montre.
export const tellAlarm = ({ title, body }, key, open, join = null, task = false) => toast(`${t('Rappel')} : ${title} — ${body}`, { timeout: 15 * 60e3, onClose: () => closed(key),
  action: join ? { label: t('Rejoindre'), fn: () => window.open(join.url, '_blank', 'noopener,noreferrer') } : { label: task ? t('Tâches') : t('Agenda'), fn: open } });
// Les comptes qui ont un agenda ou des tâches : celui qui est ouvert, et les autres de la personne.
async function places(c) {
  const out = has(CAP.calendars) || has(CAP.tasks) ? [{ run: bind(), accountId: c.accountId(), elsewhere: () => c.elsewhere(), cal: has(CAP.calendars), tasks: has(CAP.tasks) }] : [];
  for (const a of otherAccounts()) {
    try {
      const r = await reachAccount(a), cal = r.caps.has(CAP.calendars), tasks = r.caps.has(CAP.tasks);
      if (cal || tasks) out.push({ run: r.run, accountId: r.accountId, elsewhere: () => c.elsewhere(a), cal, tasks });
    } catch { /* il ne répond pas */ }
  }
  return out;
}
// Les tâches à faire qui demandent un rappel (voir taskAlarms). Des comptes qui partagent les mêmes tâches (celles que Harfang garde)
// donnent les mêmes clés : elles ne sont dites qu'une fois.
async function tasksIn({ run, accountId, elsewhere }) {
  const r = await run([['Task/query', { accountId, filter: { progress: ['needs-action', 'in-process'] }, limit: 2000 }, 'q'],
    ['Task/get', { accountId, '#ids': ref('q', 'Task/query', '/ids'), properties: ['id', 'uid', 'title', 'due', 'start', 'timeZone', 'showWithoutTime', 'progress', 'alerts'] }, 't']], [CAP.tasks]);
  return (r.t.list || []).filter((x) => x.alerts).flatMap((task) => { const e = taskEvent(task); return taskAlarms(task, prefs.remind, ZONE).map((at) => ({ e, at, key: alarmKey(e, at), elsewhere, task })); });
}
export async function readAlarms(all = false) {
  if (!ctx || remindOf(prefs.remind) === 'off') { list = []; far = []; return; }
  const mine = ctx, now = readAt = Date.now(), stamp = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z', where = await places(mine);
  if (ctx !== mine) return;
  const readIn = async ({ run, accountId, elsewhere }, from, to, limit) => {
    const query = (expand) => run([['Calendar/get', { accountId, ids: null }, 'c'], ['CalendarEvent/query', { accountId, filter: { after: stamp(from), before: stamp(to) }, ...(expand ? { expandRecurrences: true, timeZone: ZONE } : {}), limit }, 'q'],
      ['CalendarEvent/get', { accountId, '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']], [CAP.calendars]);
    const r = await query(true).catch((e) => { if (e.auth || e.net) throw e; return query(false); });
    const usualOf = (e) => { const c = r.c.list.find((x) => e.calendarIds?.[x.id]); return (e.showWithoutTime ? c?.defaultAlertsWithoutTime : c?.defaultAlertsWithTime) || null; };
    return spread(r.e.list, from, to, ZONE).flatMap((e) => alarmsOf(e, prefs.remind, ZONE, usualOf(e)).map((at) => ({ e, at, key: alarmKey(e, at), elsewhere })));
  };
  // Les agendas abonnés dont la personne a demandé les rappels (Agenda → Agendas abonnés) : ceux qu'ils prévoient, sinon les siens.
  const fromFeeds = async (from, to) => {
    try {
      const iso = (ms) => encodeURIComponent(new Date(ms).toISOString()), r = await api(`/api/feeds/events?after=${iso(from)}&before=${iso(to)}&remind=1`);
      return spread(r.events || [], from, to, ZONE).flatMap((e) => alarmsOf(e, prefs.remind, ZONE).map((at) => ({ e, at, key: alarmKey(e, at), elsewhere: () => !!mine.feedsElsewhere?.() })));
    } catch { return []; }
  };
  // Un compte qui ne répond pas n'empêche pas les rappels des autres. Les tâches, sans date de fin, sont relues avec les plus proches.
  const read = async (from, to, limit, tasks = false) => {
    const jobs = where.flatMap((p) => [p.cal && readIn(p, from, to, limit), tasks && p.tasks && tasksIn(p).then((l) => l.filter((x) => x.at > from && x.at < to))].filter(Boolean));
    const [r, subscribed] = await Promise.all([Promise.allSettled(jobs), fromFeeds(from, to)]);
    if (r.length && r.every((x) => x.status === 'rejected')) throw r[0].reason;
    return [...r.flatMap((x) => x.value || []), ...subscribed];
  };
  try {
    const near = await read(now - 3600e3, now + NEAR, 300, true);
    if (ctx !== mine) return;
    list = near;
    if (!all && now - farAt < FAR_AGAIN) return;
    farAt = now;
    const later = await read(now + NEAR, now + FAR, 500);
    if (ctx === mine) far = later.filter((x) => x.at < now + 2 * FAR_AGAIN);
  } catch { /* à la prochaine fois */ }
}
function tick() {
  if (!ctx) return;
  const now = Date.now();
  if (now - readAt > AGAIN) readAlarms();
  for (const { e, key, elsewhere, task } of [...list, ...far].filter((x) => x.at <= now && x.at > now - LATE && !shown.has(x.key))) {
    if (shown.has(key)) continue;
    shown.add(key);
    if (said()[key] < 0) continue; // fermé avant un rechargement, ou dans un autre onglet
    const before = mark(key), said1 = task ? taskText(task, { lang: lang(), zone: ZONE }) : alarmText(e, { lang: lang(), zone: ZONE }), join = task ? null : meetingOf(e);
    // Sous les yeux : un mot dans la page. Sinon, une notification, sauf si le serveur s'en charge.
    if (!document.hidden) tellAlarm(said1, key, task ? () => ctx.openTasks?.() : () => ctx.open(), join, !!task);
    else if (!before && !elsewhere()) ctx.notify(said1, key, join, !!task);
  }
}
// « c » : { accountId(), open(), openTasks(), elsewhere(compte) : le serveur prévient-il déjà cet appareil, feedsElsewhere() : de même
// pour les agendas abonnés, notify(texte, clé, réunion, tâche) }. Sans agenda nulle part, il reste ceux auxquels on s'abonne.
export function watchReminders(c) {
  ctx = c; list = []; far = []; readAt = farAt = 0;
  clearInterval(timer);
  setTimeout(() => readAlarms().then(tick), 2500);
  timer = setInterval(tick, 15e3);
}
// Déjà montré par une notification du serveur : pas deux fois.
export const reminded = (key) => { const had = shown.has(key) || said()[key] < 0; shown.add(key); mark(key); return had; };
onWake(() => { if (ctx) readAlarms().then(tick); });

// Rappels d'agenda, pendant que Harfang est ouvert. (Fermé, c'est le serveur qui prévient, pour les comptes « à l'écoute » :
// voir lib/watch.js.) Les événements du jour et du lendemain sont relus de temps en temps.
import { CAP, has, jmap, ref } from './jmap.js';
import { onWake } from './net.js';
import { alarmKey, alarmsOf, alarmText, remindOf } from './alarms.js';
import { lang, prefs, t, toast } from './ui.js';

export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const KEY = 'harfang.rappels', AGAIN = 10 * 60e3, LATE = 10 * 60e3;
let list = [], ctx = null, readAt = 0, timer = 0, shown = new Set();

// Ce qui a déjà été dit, dans un autre onglet ou avant un rechargement.
const said = () => { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}')).filter(([, at]) => Date.now() - at < 2 * 86400e3)); } catch { return {}; } };
function mark(key) {
  const all = said(), had = key in all;
  try { localStorage.setItem(KEY, JSON.stringify({ ...all, [key]: Date.now() })); } catch { /* sans mémoire */ }
  return had;
}
export async function readAlarms() {
  if (!ctx || !has(CAP.calendars) || remindOf(prefs.remind) === 'off') { list = []; return; }
  readAt = Date.now();
  const mine = ctx, accountId = mine.accountId(), stamp = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z';
  const query = (expand) => jmap([['Calendar/get', { accountId, ids: null }, 'c'], ['CalendarEvent/query', { accountId, filter: { after: stamp(Date.now() - 3600e3), before: stamp(Date.now() + 49 * 3600e3) }, ...(expand ? { expandRecurrences: true, timeZone: ZONE } : {}), limit: 200 }, 'q'],
    ['CalendarEvent/get', { accountId, '#ids': ref('q', 'CalendarEvent/query', '/ids') }, 'e']], [CAP.calendars]);
  try {
    const r = await query(true).catch((e) => { if (e.auth || e.net) throw e; return query(false); });
    if (ctx !== mine) return;
    const usualOf = (e) => { const c = r.c.list.find((x) => e.calendarIds?.[x.id]); return (e.showWithoutTime ? c?.defaultAlertsWithoutTime : c?.defaultAlertsWithTime) || null; };
    list = r.e.list.flatMap((e) => alarmsOf(e, prefs.remind, ZONE, usualOf(e)).map((at) => ({ e, at, key: alarmKey(e, at) })));
  } catch { /* à la prochaine fois */ }
}
function tick() {
  if (!ctx) return;
  const now = Date.now();
  if (now - readAt > AGAIN) readAlarms();
  for (const { e, key } of list.filter((x) => x.at <= now && x.at > now - LATE && !shown.has(x.key))) {
    shown.add(key);
    const before = mark(key), { title, body } = alarmText(e, { lang: lang(), zone: ZONE });
    // Sous les yeux : un mot dans la page, qui reste. Sinon, une notification, sauf si le serveur s'en charge.
    if (!document.hidden) toast(`${t('Rappel')} : ${title} — ${body}`, { timeout: 15 * 60e3, action: { label: t('Agenda'), fn: () => ctx.open() } });
    else if (!before && !ctx.elsewhere()) ctx.notify({ title, body }, key);
  }
}
// « c » : { accountId(), open(), elsewhere() : le serveur prévient-il déjà cet appareil, notify(texte, clé) }
export function watchReminders(c) {
  ctx = c; list = []; readAt = 0;
  clearInterval(timer);
  if (!has(CAP.calendars)) { ctx = null; return; }
  setTimeout(() => readAlarms().then(tick), 2500);
  timer = setInterval(tick, 15e3);
}
// Déjà montré par une notification du serveur : pas deux fois.
export const reminded = (key) => { const had = shown.has(key); shown.add(key); mark(key); return had; };
onWake(() => { if (ctx) readAlarms().then(tick); });

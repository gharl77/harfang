// Rappels d'agenda, pendant que Harfang est ouvert. (Fermé, c'est le serveur qui prévient, pour les comptes « à l'écoute » :
// voir lib/watch.js.) Les événements du jour et du lendemain sont relus de temps en temps.
import { otherAccounts, reachAccount } from './agendas.js';
import { CAP, bind, has, ref } from './jmap.js';
import { onWake } from './net.js';
import { FAR, FAR_AGAIN, NEAR, alarmKey, alarmsOf, alarmText, remindOf } from './alarms.js';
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
// « join » : la réunion en ligne, s'il y en a une.
export const tellAlarm = ({ title, body }, key, open, join = null) => toast(`${t('Rappel')} : ${title} — ${body}`, { timeout: 15 * 60e3, onClose: () => closed(key), action: join ? { label: t('Rejoindre'), fn: () => window.open(join.url, '_blank', 'noopener,noreferrer') } : { label: t('Agenda'), fn: open } });
// Les comptes qui ont un agenda : celui qui est ouvert, et les autres de la personne.
async function places(c) {
  const out = has(CAP.calendars) ? [{ run: bind(), accountId: c.accountId(), elsewhere: () => c.elsewhere() }] : [];
  for (const a of otherAccounts()) { try { const r = await reachAccount(a); if (r.caps.has(CAP.calendars)) out.push({ run: r.run, accountId: r.accountId, elsewhere: () => c.elsewhere(a) }); } catch { /* il ne répond pas */ } }
  return out;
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
  // Un compte qui ne répond pas n'empêche pas les rappels des autres.
  const read = async (from, to, limit) => { const r = await Promise.allSettled(where.map((p) => readIn(p, from, to, limit))); if (r.length && r.every((x) => x.status === 'rejected')) throw r[0].reason; return r.flatMap((x) => x.value || []); };
  try {
    const near = await read(now - 3600e3, now + NEAR, 300);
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
  for (const { e, key, elsewhere } of [...list, ...far].filter((x) => x.at <= now && x.at > now - LATE && !shown.has(x.key))) {
    if (shown.has(key)) continue;
    shown.add(key);
    if (said()[key] < 0) continue; // fermé avant un rechargement, ou dans un autre onglet
    const before = mark(key), said1 = alarmText(e, { lang: lang(), zone: ZONE });
    // Sous les yeux : un mot dans la page. Sinon, une notification, sauf si le serveur s'en charge.
    if (!document.hidden) tellAlarm(said1, key, () => ctx.open(), meetingOf(e));
    else if (!before && !elsewhere()) ctx.notify(said1, key, meetingOf(e));
  }
}
// « c » : { accountId(), open(), elsewhere(compte) : le serveur prévient-il déjà cet appareil, notify(texte, clé) }
export function watchReminders(c) {
  ctx = c; list = []; far = []; readAt = farAt = 0;
  clearInterval(timer);
  if (!has(CAP.calendars) && !otherAccounts().length) { ctx = null; return; }
  setTimeout(() => readAlarms().then(tick), 2500);
  timer = setInterval(tick, 15e3);
}
// Déjà montré par une notification du serveur : pas deux fois.
export const reminded = (key) => { const had = shown.has(key) || said()[key] < 0; shown.add(key); mark(key); return had; };
onWake(() => { if (ctx) readAlarms().then(tick); });

// Rappels d'agenda : quand prévenir d'un événement, et ce qu'on en dit. La page et le serveur (comptes à l'écoute) s'en servent de
// la même façon. Rien ici ne dépend du navigateur.
import { durationMs, wall, wallToUtc, zoneOf } from './ical.js';

// Ce que la personne veut : « off » (aucun rappel), « own » (ceux que l'événement demande), ou un nombre de minutes pour les
// événements qui n'en demandent pas.
export const REMIND = ['off', 'own', '0', '5', '10', '15', '30', '60', '1440'];
export const remindOf = (v) => (REMIND.includes(String(v)) ? String(v) : 'own');

// Jusqu'où regarder : les événements proches, souvent ; plus loin, de temps en temps, car un rappel peut être demandé une semaine
// ou un mois avant.
export const NEAR = 49 * 3600e3, FAR = 32 * 86400e3, FAR_AGAIN = 3600e3;

const local = (stamp, zone) => wallToUtc(stamp, zoneOf(zone) || { name: 'Etc/UTC' }) ?? wall(stamp);
// Le début réel, en millisecondes. « zone » : le fuseau de la personne, pour une journée entière ou une heure sans fuseau.
export function startOf(e, zone = 'Etc/UTC') {
  if (e.utcStart && !e.showWithoutTime) return Date.parse(e.utcStart);
  return local(e.start, (!e.showWithoutTime && e.timeZone) || zone);
}
const signed = (iso) => durationMs(String(iso).replace(/^[+-]/, '')) * (String(iso).startsWith('-') ? -1 : 1);
// Les moments où prévenir. « usual » : voir REMIND ; « defaults » : les rappels d'usage du calendrier.
export function alarmsOf(e, usual = 'own', zone = 'Etc/UTC', defaults = null) {
  const how = remindOf(usual), start = startOf(e, zone);
  if (how === 'off' || !Number.isFinite(start) || ['cancelled'].includes(e.status)) return [];
  const own = Object.values((e.useDefaultAlerts && defaults) || e.alerts || {}).map((a) => {
    const tr = a?.trigger || {};
    if (a?.action === 'email' || a?.acknowledged) return null;
    if (tr.when) return Date.parse(tr.when);
    const from = tr.relativeTo === 'end' ? start + (durationMs(e.duration) || 0) : start;
    return tr.offset ? from + signed(tr.offset) : null;
  }).filter((x) => Number.isFinite(x));
  if (own.length) return [...new Set(own)].sort((x, y) => x - y);
  // Une journée entière n'a pas d'heure dont se rapprocher.
  return how === 'own' || e.showWithoutTime ? [] : [start - Number(how) * 60e3];
}
// De quoi ne prévenir qu'une fois.
export const alarmKey = (e, at) => `${e.uid || e.id}|${e.recurrenceId || e.start}|${at}`;
const WORDS = {
  fr: { none: '(sans titre)', day: 'Toute la journée', now: 'Maintenant' },
  en: { none: '(untitled)', day: 'All day', now: 'Now' },
};
// « Dentiste » / « demain, 9 h 30 — Clinique du centre ».
export function alarmText(e, { lang = 'fr', zone = 'Etc/UTC', now = Date.now() } = {}) {
  const w = WORDS[lang] || WORDS.fr, loc = lang === 'en' ? 'en-CA' : 'fr-CA', start = startOf(e, zone), place = Object.values(e.locations || {})[0]?.name || '';
  const days = (ms) => Math.floor(wallDay(ms, zone) / 86400e3), gap = days(start) - days(now);
  const day = gap === 0 ? '' : gap === 1 ? (lang === 'en' ? 'Tomorrow' : 'Demain') : new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone }).format(start);
  const hour = e.showWithoutTime ? w.day : new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(start);
  return { title: String(e.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || w.none, body: [[day, day ? hour.charAt(0).toLowerCase() + hour.slice(1) : hour].filter(Boolean).join(', '), place.slice(0, 120)].filter(Boolean).join(' — ') };
}
// ---------- tâches ----------
const stampOf = (v) => { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T00:00:00' : s.slice(0, 19); };
// Une tâche vue comme un événement d'un instant, à son échéance : de quoi la nommer, et ne la rappeler qu'une fois.
export const taskEvent = (task) => ({ id: 'tache-' + task.id, uid: 'tache-' + (task.uid || task.id), title: task.title || '', start: stampOf(task.due),
  timeZone: task.showWithoutTime ? null : task.timeZone || null, showWithoutTime: !!task.showWithoutTime, duration: 'PT0S', task: true });
// Une tâche à faire rappelle ce qu'elle demande, compté de son échéance (« end ») ou de son début (« start » ; à défaut, l'échéance).
// Le réglage des événements (« usual ») ne s'y applique pas, sauf « off ». Faite, ou sans échéance : rien.
export function taskAlarms(task, usual = 'own', zone = 'Etc/UTC') {
  const date = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ''));
  if (remindOf(usual) === 'off' || !date(task?.due) || !['needs-action', 'in-process'].includes(task.progress || 'needs-action')) return [];
  const e = taskEvent(task), due = startOf(e, zone), from = date(task.start) ? startOf({ ...e, start: stampOf(task.start) }, zone) : due;
  if (!Number.isFinite(due)) return [];
  const out = Object.values(task.alerts || {}).map((a) => {
    const tr = a?.trigger || {};
    if (a?.action === 'email' || a?.acknowledged) return null;
    if (tr.when) return Date.parse(tr.when);
    return tr.offset ? (tr.relativeTo === 'end' ? due : from) + signed(tr.offset) : null;
  }).filter((x) => Number.isFinite(x));
  return [...new Set(out)].sort((x, y) => x - y);
}
// « Payer la facture » / « Échéance : demain, 14:30 ».
export function taskText(task, { lang = 'fr', zone = 'Etc/UTC', now = Date.now() } = {}) {
  const en = lang === 'en', loc = en ? 'en-CA' : 'fr-CA', e = taskEvent(task), at = startOf(e, zone);
  const gap = Math.floor(wallDay(at, zone) / 86400e3) - Math.floor(wallDay(now, zone) / 86400e3);
  const day = gap === 0 ? (en ? 'today' : 'aujourd’hui') : gap === 1 ? (en ? 'tomorrow' : 'demain') : gap === -1 ? (en ? 'yesterday' : 'hier')
    : new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone }).format(at);
  const hour = e.showWithoutTime ? '' : new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(at);
  return { title: String(task.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || (WORDS[lang] || WORDS.fr).none, body: (en ? 'Due ' : 'Échéance : ') + [day, hour].filter(Boolean).join(', ') };
}
function wallDay(ms, zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms).map((x) => [x.type, x.value]));
  return Date.UTC(p.year, p.month - 1, p.day);
}

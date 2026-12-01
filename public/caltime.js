// Agenda : les dates et les heures, telles que l'affichage, la fiche d'un événement et ses invitations s'en servent.
import { locale, prefs, t } from './ui.js';
import { durationMs, wallToUtc, zoneOf } from './ical.js';

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const upFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function durationIso(ms) {
  const min = Math.max(0, Math.round(ms / 60e3));
  const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60), mm = min % 60;
  return 'P' + (d ? d + 'D' : '') + (hh || mm || !d ? 'T' + (hh ? hh + 'H' : '') + (mm || !hh ? mm + 'M' : '') : '');
}
// Heure « murale » d'un fuseau → instant réel. Un fuseau inconnu vaut celui d'ici.
export function zoned(local, tz) {
  const zone = tz && tz !== LOCAL_TZ ? zoneOf(tz) : null, ms = zone ? wallToUtc(local, zone) : null;
  if (ms != null) return new Date(ms);
  const [y, mo, d, hh, mi, s] = local.split(/[-T:]/).map(Number);
  return new Date(y, mo - 1, d, hh || 0, mi || 0, s || 0);
}
// Une journée entière se compte en jours du calendrier : celles du changement d'heure n'ont pas vingt-quatre heures.
const daysOf = (iso) => Math.max(1, Math.round((durationMs(iso) || 86400e3) / 86400e3));
export function spanOf(e) {
  const allDay = !!e.showWithoutTime;
  const start = e.utcStart && !allDay ? new Date(e.utcStart) : zoned(e.start, allDay ? null : e.timeZone);
  return { start, end: allDay ? addDays(start, daysOf(e.duration)) : new Date(start.getTime() + durationMs(e.duration)), allDay };
}
// Le premier jour de la semaine (0 : dimanche) : celui qu'on a choisi ; sinon, celui d'ici.
const SUNDAY = /^(?:CA|US|MX|JP|KR|TW|HK|IL|IN|BR|CO|PE|VE|ZA|PH|TH|ID|SG|PR|DO|GT|SV|HN|NI|PA|PY|ET|KE)$/;
export function weekStart() {
  if (/^[016]$/.test(String(prefs.weekStart))) return Number(prefs.weekStart);
  try {
    // Le fuseau dit mieux que la langue où l'on est : un navigateur en français de France, au Québec, y commence sa semaine le dimanche.
    if (/^(?:America|Canada|US)\//.test(LOCAL_TZ)) return /Argentina|Buenos_Aires|Santiago|Punta_Arenas|Montevideo|Guayaquil|La_Paz|Costa_Rica|Martinique|Guadeloupe|Cayenne|Miquelon/.test(LOCAL_TZ) ? 1 : 0;
    const l = [navigator.language, ...(navigator.languages || [])].filter(Boolean).map((x) => new Intl.Locale(x)).find((x) => x.region);
    if (!l) return 1;
    const w = l.getWeekInfo?.() || l.weekInfo;
    return w?.firstDay ? w.firstDay % 7 : SUNDAY.test(l.region) ? 0 : 1;
  } catch { return 0; }
}
export const weekOf = (d) => addDays(dayOf(d), -((d.getDay() - weekStart() + 7) % 7));
export const DOW = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
export const dowName = (day, width = 'long') => new Intl.DateTimeFormat(locale(), { weekday: width }).format(new Date(2026, 1, 1 + DOW.indexOf(day)));
export const nthName = (n) => ({ 1: t('premier'), 2: t('deuxième'), 3: t('troisième'), 4: t('quatrième'), '-1': t('dernier') })[n] || String(n);
// « Chaque semaine (mar., jeu.), 10 fois »
export function describeRule(rule) {
  if (!rule) return t('plusieurs fois');
  const n = rule.interval || 1, every = { daily: [t('chaque jour'), t('tous les {0} jours', n)], weekly: [t('chaque semaine'), t('toutes les {0} semaines', n)], monthly: [t('chaque mois'), t('tous les {0} mois', n)], yearly: [t('chaque année'), t('tous les {0} ans', n)] }[rule.frequency]?.[n > 1 ? 1 : 0];
  if (!every) return t('plusieurs fois');
  const long = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }), by = rule.byDay || [];
  const days = rule.frequency === 'weekly' && by.length ? ` (${by.map((d) => dowName(d.day, 'short')).join(', ')})` : rule.frequency === 'monthly' && by.length === 1 && by[0].nthOfPeriod ? ` (${t('le {0} {1}', nthName(by[0].nthOfPeriod), dowName(by[0].day))})` : '';
  return every + days + (rule.count ? ', ' + t('{0} fois', rule.count) : rule.until ? ', ' + t('jusqu’au {0}', long.format(zoned(rule.until, null))) : '');
}
// « mardi 1 décembre 2026, 14 h 00 – 15 h 00 »
export function whenText({ start, end, allDay }) {
  const day = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });
  const last = allDay ? addDays(end, -1) : end, same = day.format(start) === day.format(last);
  if (allDay) return same ? day.format(start) : `${day.format(start)} – ${day.format(last)}`;
  return `${day.format(start)}, ${time.format(start)}${end > start ? ` – ${same ? time.format(end) : `${day.format(end)}, ${time.format(end)}`}` : ''}`;
}

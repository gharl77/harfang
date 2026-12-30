// Les dates d'un événement qui se répète (JSCalendar) : le serveur les déplie d'ordinaire lui-même ; sinon, la page et l'écoute le
// font ici. Tout se calcule à l'heure murale de l'événement : un cours de 9 h reste à 9 h, heure d'été ou non. Rien ici ne dépend du
// navigateur.
import { durationMs, utcToWall, wall, wallToUtc, zoneOf } from './ical.js';

const DAY = 86400e3, DAYS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const MOST = 1000, TRIES = 40000;
export const rulesOf = (e) => (Array.isArray(e?.recurrenceRules) ? e.recurrenceRules : e?.recurrenceRule ? [e.recurrenceRule] : []).filter((r) => r?.frequency);
export const isSeries = (e) => rulesOf(e).length > 0 || Object.keys(e?.recurrenceOverrides || {}).length > 0;
const local = (ms) => new Date(ms).toISOString().slice(0, 19);
const midnight = (ms) => Math.floor(ms / DAY) * DAY;
const dow = (ms) => new Date(ms).getUTCDay();
const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

// Les jours d'un mois que désigne une règle.
function daysIn(y, m, rule, baseDay) {
  const last = lastDay(y, m), at = (d) => Date.UTC(y, m, d), all = Array.from({ length: last }, (_, i) => i + 1);
  let out = null;
  if (rule.byMonthDay?.length) out = new Set(rule.byMonthDay.map((n) => (n > 0 ? n : last + n + 1)).filter((d) => d >= 1 && d <= last));
  if (rule.byDay?.length) {
    const set = new Set();
    for (const { day, nthOfPeriod: n } of rule.byDay) {
      const list = all.filter((d) => DAYS[dow(at(d))] === day);
      for (const d of n ? [list.at(n > 0 ? n - 1 : n)].filter((x) => x != null && (n < 0 ? list.length >= -n : true)) : list) set.add(d);
    }
    out = out ? new Set([...out].filter((d) => set.has(d))) : set;
  }
  if (!out) out = new Set(baseDay <= last ? [baseDay] : []);
  return [...out].sort((a, b) => a - b).map(at);
}
// La semaine de l'année où tombe un jour, et combien l'année en compte : la première est celle qui a au moins quatre jours dans l'année.
function weekOf(ms, first) {
  const mid = ms - ((dow(ms) - first + 7) % 7) * DAY + 3 * DAY, y = new Date(mid).getUTCFullYear(), jan = Date.UTC(y, 0, 1), len = (Date.UTC(y + 1, 0, 1) - jan) / DAY;
  return { n: Math.floor((mid - jan) / DAY / 7) + 1, of: Math.floor((len - 1 - ((first + 3 - dow(jan) + 14) % 7)) / 7) + 1 };
}
// Une année entière, passée au crible : « le 100e jour », « la semaine 20 », « le 20e lundi », « tous les vendredis 13 ».
function daysInYear(y, rule, months, base) {
  const jan = Date.UTC(y, 0, 1), len = (Date.UTC(y + 1, 0, 1) - jan) / DAY, first = Math.max(0, DAYS.indexOf(rule.firstDayOfWeek || 'mo')), { byYearDay: yd, byWeekNo: wn, byMonthDay: md } = rule;
  // Une semaine sans son jour : celui du début.
  const by = rule.byDay?.length ? rule.byDay : wn?.length && !md?.length && !yd?.length ? [{ day: DAYS[dow(base)] }] : [], out = [];
  for (let i = 0; i < len; i++) {
    const ms = jan + i * DAY, d = new Date(ms), m = d.getUTCMonth(), day = d.getUTCDate(), last = lastDay(y, m);
    if (months.length && !months.includes(m)) continue;
    if (yd?.length && !yd.includes(i + 1) && !yd.includes(i - len)) continue;
    if (md?.length && !md.includes(day) && !md.includes(day - last - 1)) continue;
    if (wn?.length) { const w = weekOf(ms, first); if (!wn.includes(w.n) && !wn.includes(w.n - w.of - 1)) continue; }
    // « Le 2e mardi » : du mois si la règle en nomme, sinon de l'année.
    const [at, size] = months.length ? [day - 1, last] : [i, len];
    if (by.length && !by.some(({ day: k, nthOfPeriod: n }) => k === DAYS[dow(ms)] && (!n || (n > 0 ? Math.floor(at / 7) + 1 === n : Math.floor((size - 1 - at) / 7) + 1 === -n)))) continue;
    out.push(ms);
  }
  return out;
}
// Les jours (à minuit) d'une période, dans l'ordre. « high » : au-delà, une année ne compte plus.
function* daysOf(rule, base, high) {
  const step = Math.max(1, rule.interval || 1), start = midnight(base), d0 = new Date(start), y0 = d0.getUTCFullYear(), m0 = d0.getUTCMonth(), dd = d0.getUTCDate();
  const months = (rule.byMonth || []).map((x) => parseInt(x, 10) - 1).filter((x) => x >= 0 && x < 12), inMonth = (ms) => !months.length || months.includes(new Date(ms).getUTCMonth());
  const pos = (list) => (rule.bySetPosition?.length ? list.filter((_, i) => rule.bySetPosition.includes(i + 1) || rule.bySetPosition.includes(i - list.length)) : list);
  const daily = (ms) => inMonth(ms) && (!rule.byDay?.length || rule.byDay.some((x) => x.day === DAYS[dow(ms)])) && (!rule.byMonthDay?.length || rule.byMonthDay.some((n) => { const d = new Date(ms), last = lastDay(d.getUTCFullYear(), d.getUTCMonth()); return (n > 0 ? n : last + n + 1) === d.getUTCDate(); }));
  for (let i = 0; i < TRIES; i++) {
    if (rule.frequency === 'daily') { const ms = start + i * step * DAY; yield daily(ms) ? [ms] : []; } else if (rule.frequency === 'weekly') {
      const first = Math.max(0, DAYS.indexOf(rule.firstDayOfWeek || 'mo')), week = start - ((dow(start) - first + 7) % 7) * DAY + i * step * 7 * DAY;
      const days = (rule.byDay?.length ? rule.byDay.map((x) => DAYS.indexOf(x.day)) : [dow(start)]).map((n) => week + ((n - first + 7) % 7) * DAY).sort((a, b) => a - b);
      yield pos(days.filter(inMonth));
    } else if (rule.frequency === 'monthly') {
      const y = y0 + Math.floor((m0 + i * step) / 12), m = (m0 + i * step) % 12;
      yield !months.length || months.includes(m) ? pos(daysIn(y, m, rule, dd)) : [];
    } else if (rule.frequency === 'yearly') {
      const y = y0 + i * step;
      if (Date.UTC(y, 0, 1) > high) return;
      yield pos(rule.byYearDay?.length || rule.byWeekNo?.length || (rule.byDay?.length && !months.length && !rule.byMonthDay?.length) ? daysInYear(y, rule, months, start) : (months.length ? [...new Set(months)].sort((a, b) => a - b) : [m0]).flatMap((m) => daysIn(y, m, rule, dd)));
    } else return;
  }
}
// Une retouche : « locations/l1/name » désigne une seule valeur.
export function patched(e, patch) {
  const out = structuredClone(e);
  for (const [key, value] of Object.entries(patch || {})) {
    const parts = key.split('/').map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~'));
    if (parts.some((x) => x === '__proto__' || x === 'constructor')) continue;
    let cur = out;
    for (const k of parts.slice(0, -1)) cur = cur[k] && typeof cur[k] === 'object' ? cur[k] : (cur[k] = {});
    if (value === null) delete cur[parts.at(-1)]; else cur[parts.at(-1)] = value;
  }
  return out;
}
// Les occurrences qui touchent la fenêtre [from, to[ (en millisecondes, temps réel). « zone » : celui de la personne, pour un
// événement sans fuseau.
export function occurrences(e, from, to, zone = 'Etc/UTC') {
  const rules = rulesOf(e), over = e.recurrenceOverrides || {}, tz = zoneOf((!e.showWithoutTime && e.timeZone) || zone) || { name: 'Etc/UTC' };
  const real = (stamp) => wallToUtc(stamp, tz) ?? wall(stamp), base = wall(e.start), time = base - midnight(base), span = (durationMs(e.duration) || (e.showWithoutTime ? DAY : 0)) || 0;
  const keys = new Set([local(base)]);
  // La fenêtre, à l'heure murale, avec une marge : le décalage d'un fuseau ne dépasse pas quatorze heures.
  const low = from - span - DAY, high = to + DAY;
  for (const rule of rules) {
    const until = rule.until ? wall(rule.until.length > 10 ? rule.until : rule.until + 'T23:59:59') : Infinity;
    let n = 0, done = false, quiet = 0;
    for (const days of daysOf(rule, base, high)) {
      for (const d of days) {
        const at = d + time;
        if (at < base) continue;
        if (at > until || at > high || (rule.count && n >= rule.count)) { done = true; break; }
        n++;
        if (at >= low && keys.size < MOST) keys.add(local(at));
      }
      quiet = days.length ? 0 : quiet + 1;
      if (done || quiet > 2000) break;
    }
  }
  for (const k of Object.keys(over)) if (!over[k]?.excluded) keys.add(k);
  const out = [];
  for (const rid of keys) {
    const patch = over[rid];
    if (patch?.excluded) continue;
    const { recurrenceRules, recurrenceRule, recurrenceOverrides, utcStart, utcEnd, ...plain } = patched(e, patch || {});
    const one = { ...plain, start: patch?.start || rid, recurrenceId: rid, baseEventId: e.id, id: `${e.id}~${rid}` },
      // Une exception peut avoir son propre fuseau, ou devenir une journée entière.
      s = wallToUtc(one.start, zoneOf((!one.showWithoutTime && one.timeZone) || zone) || tz) ?? real(one.start), len = (durationMs(one.duration) || (one.showWithoutTime ? DAY : 0));
    if (s < to && s + Math.max(len, 1) > from) out.push(one);
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : 1));
}
// Une liste d'événements, dont les séries sont dépliées si le serveur ne l'a pas fait.
export const spread = (list, from, to, zone) => list.flatMap((e) => (isSeries(e) && !e.recurrenceId && e.start ? occurrences(e, from, to, zone) : [e]));

// ---------- règle ↔ choix d'un formulaire, et texte iCalendar ----------
// Les répétitions courantes, reconnues ; toute autre est « keep » : on n'y touche pas.
export function choiceOf(rule) {
  if (!rule) return 'never';
  const extra = ['byMonth', 'byYearDay', 'byWeekNo', 'byHour', 'byMinute', 'bySetPosition'].some((k) => rule[k]?.length), n = rule.interval || 1, days = rule.byDay || [], md = rule.byMonthDay || [];
  if (extra) return 'keep';
  if (rule.frequency === 'daily' && !days.length && !md.length) return n === 1 ? 'daily' : 'keep';
  if (rule.frequency === 'weekly' && !md.length && days.every((x) => !x.nthOfPeriod)) return n === 1 ? 'weekly' : n === 2 ? 'biweekly' : 'keep';
  if (rule.frequency === 'monthly' && n === 1) return !days.length && md.length < 2 && !(md[0] < 0) ? 'monthly' : days.length === 1 && days[0].nthOfPeriod && !md.length ? 'nth' : 'keep';
  if (rule.frequency === 'yearly' && n === 1 && !days.length && !md.length) return 'yearly';
  return 'keep';
}
// « start » : le premier jour ; « days » : ceux de la semaine (« mo », « tu »…) ; « end » : { until } ou { count } ou rien.
export function ruleFrom(choice, start, { days = [], end = {} } = {}) {
  const ms = wall(start), d = new Date(ms), rule = { '@type': 'RecurrenceRule' };
  if (choice === 'daily') rule.frequency = 'daily';
  else if (choice === 'weekly' || choice === 'biweekly') {
    Object.assign(rule, { frequency: 'weekly', ...(choice === 'biweekly' ? { interval: 2 } : {}) });
    const list = days.length ? days : [DAYS[d.getUTCDay()]];
    rule.byDay = DAYS.filter((x) => list.includes(x)).map((day) => ({ '@type': 'NDay', day }));
  } else if (choice === 'monthly') Object.assign(rule, { frequency: 'monthly', byMonthDay: [d.getUTCDate()] });
  else if (choice === 'nth') { const n = Math.ceil(d.getUTCDate() / 7), last = d.getUTCDate() + 7 > lastDay(d.getUTCFullYear(), d.getUTCMonth()); Object.assign(rule, { frequency: 'monthly', byDay: [{ '@type': 'NDay', day: DAYS[d.getUTCDay()], nthOfPeriod: last && n > 3 ? -1 : n }] }); } else if (choice === 'yearly') rule.frequency = 'yearly';
  else return null;
  if (end.until) rule.until = end.until.length > 10 ? end.until : end.until + 'T23:59:59';
  else if (end.count > 0) rule.count = Math.min(999, Math.round(end.count));
  return rule;
}
// « FREQ=WEEKLY;BYDAY=MO » ; « utc » : la fin en temps universel, si l'événement a un fuseau ; « days » : une simple date, pour des
// journées entières.
export function ruleText(rule, utc = null, days = false) {
  const up = (x) => String(x).toUpperCase(), p = ['FREQ=' + up(rule.frequency)];
  if (rule.interval > 1) p.push('INTERVAL=' + rule.interval);
  if (rule.count) p.push('COUNT=' + rule.count);
  if (rule.until) { const ms = utc ? utc(rule.until) : wall(rule.until); p.push('UNTIL=' + new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '').slice(0, days ? 8 : utc ? 16 : 15)); }
  if (rule.byDay?.length) p.push('BYDAY=' + rule.byDay.map((x) => (x.nthOfPeriod || '') + up(x.day)).join(','));
  if (rule.byMonthDay?.length) p.push('BYMONTHDAY=' + rule.byMonthDay.join(','));
  if (rule.byMonth?.length) p.push('BYMONTH=' + rule.byMonth.join(','));
  if (rule.bySetPosition?.length) p.push('BYSETPOS=' + rule.bySetPosition.join(','));
  if (rule.byYearDay?.length) p.push('BYYEARDAY=' + rule.byYearDay.join(','));
  if (rule.byWeekNo?.length) p.push('BYWEEKNO=' + rule.byWeekNo.join(','));
  if (rule.firstDayOfWeek) p.push('WKST=' + up(rule.firstDayOfWeek));
  return p.join(';');
}
// Un fuseau décrit pour les autres logiciels : ses changements d'heure, un par un, autour d'une date.
export function zoneLines(name, at, years = 6) {
  if (!name || /^(?:etc\/)?utc$/i.test(name)) return [];
  const off = (ms) => wall(utcToWall(ms, name)) - ms, text = (o) => `${o < 0 ? '-' : '+'}${String(Math.floor(Math.abs(o) / 3600e3)).padStart(2, '0')}${String(Math.round(Math.abs(o) % 3600e3 / 60e3)).padStart(2, '0')}`;
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '').slice(0, 15), out = [], begin = Date.UTC(new Date(at).getUTCFullYear() - 1, 0, 1), end = begin + years * 366 * DAY;
  const part = (kind, when, from, to) => out.push(`BEGIN:${kind}`, 'DTSTART:' + stamp(when), 'TZOFFSETFROM:' + text(from), 'TZOFFSETTO:' + text(to), `END:${kind}`);
  let cur = off(begin);
  const low = Math.min(...Array.from({ length: 12 }, (_, i) => off(begin + i * 30.5 * DAY)));
  part('STANDARD', begin, cur, cur);
  for (let ms = begin; ms < end; ms += DAY) {
    const next = off(ms + DAY);
    if (next === cur) continue;
    let a = ms, b = ms + DAY;
    while (b - a > 60e3) { const mid = Math.floor((a + b) / 2 / 60e3) * 60e3; if (off(mid) === cur) a = mid; else b = mid; }
    part(next > low ? 'DAYLIGHT' : 'STANDARD', b + cur, cur, next);
    cur = next;
  }
  return ['BEGIN:VTIMEZONE', 'TZID:' + name, ...out, 'END:VTIMEZONE'];
}

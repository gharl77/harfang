// Écrire de l'iCalendar : un événement JSCalendar devient des lignes VEVENT. Le serveur (CalDAV) s'en sert pour ranger, la page pour
// inviter. Rien ici ne dépend du navigateur.
import { durationMs, icsLine, icsParam, icsStamp, utcToWall, wall, wallToUtc, zoneOf } from './ical.js';
import { patched, ruleText, zoneLines } from './recur.js';

export const escIcs = (v) => String(v).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
export const stampIcs = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
export function foldIcs(line) {
  const out = [], enc = new TextEncoder();
  let cur = '', size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 73) { out.push(cur); cur = ' '; size = 1; }
    cur += ch; size += n;
  }
  return [...out, cur].join('\r\n');
}
export const calendarText = (lines, method = '') => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Harfang//FR', ...(method ? ['METHOD:' + method] : []), ...lines, 'END:VCALENDAR'].map(foldIcs).join('\r\n') + '\r\n';
export const PARTSTAT = { 'NEEDS-ACTION': 'needs-action', ACCEPTED: 'accepted', DECLINED: 'declined', TENTATIVE: 'tentative', DELEGATED: 'delegated' };
const keyOf = (l) => icsLine(l)?.key;
const alike = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
// Ce que Harfang écrit lui-même ; le reste (catégories, rappels par courriel…) est repris tel quel.
const MINE = ['UID', 'DTSTAMP', 'DTSTART', 'DTEND', 'DURATION', 'SUMMARY', 'DESCRIPTION', 'LOCATION', 'SEQUENCE', 'LAST-MODIFIED', 'RRULE', 'EXDATE', 'RDATE', 'RECURRENCE-ID', 'ATTENDEE', 'ORGANIZER'];
export const alarmLines = (alerts, title) => Object.values(alerts || {}).flatMap((a) => { const tr = a?.trigger || {}; return tr.offset || tr.when ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + escIcs(title || 'Harfang'), tr.when ? 'TRIGGER;VALUE=DATE-TIME:' + stampIcs(Date.parse(tr.when)) : `TRIGGER${tr.relativeTo === 'end' ? ';RELATED=END' : ''}:${tr.offset}`, 'END:VALARM'] : []; });
// Qui invite, et les invités. « quiet » : le serveur d'agenda n'a pas à leur écrire, Harfang s'en charge.
export function peopleLines(list, quiet = true) {
  const all = Object.values(list || {}).filter((p) => /^[^\s@<>",;:]+@[^\s@<>",;:]+$/.test(p?.email || '')), org = all.find((p) => p.roles?.owner), agent = quiet ? ';SCHEDULE-AGENT=CLIENT' : '';
  const cn = (p) => { const n = String(p.name || '').replace(/["\r\n]/g, ''); return n ? `;CN="${n}"` : ''; }, part = (p) => Object.entries(PARTSTAT).find(([, v]) => v === p.participationStatus)?.[0] || 'NEEDS-ACTION';
  return [...(org ? [`ORGANIZER${cn(org)}${agent}:mailto:${org.email}`] : []), ...all.filter((p) => p.roles?.attendee || !p.roles?.owner).map((p) => `ATTENDEE${cn(p)};ROLE=REQ-PARTICIPANT;PARTSTAT=${part(p)};RSVP=TRUE${agent}:mailto:${p.email}`)];
}
// Une date, écrite comme le début de l'événement l'est : journée, temps universel ou heure d'un fuseau.
function dateLike(key, stamps, start) {
  const s = icsStamp(start.value);
  if (s.date) return `${key};VALUE=DATE:${stamps.map((x) => x.slice(0, 10).replace(/-/g, '')).join(',')}`;
  const text = (x) => x.replace(/[-:]/g, '');
  const tz = icsParam(start.params, 'TZID');
  if (s.utc) return `${key}:${stamps.map((x) => text(x) + 'Z').join(',')}`;
  return `${key}${tz ? `;TZID=${/[:;,]/.test(tz) ? `"${tz}"` : tz}` : ''}:${stamps.map(text).join(',')}`;
}
export const otherAlarms = (list) => {
  const out = [];
  let bloc = null;
  for (const l of list) {
    if (!bloc && /^BEGIN:VALARM/i.test(l)) { bloc = [l]; continue; }
    if (!bloc) { out.push(l); continue; }
    bloc.push(l);
    if (/^END:VALARM/i.test(l)) { if (bloc.some((x) => /^ACTION[:;].*EMAIL/i.test(x))) out.push(...bloc); bloc = null; }
  }
  return out;
};
// Un VEVENT. « was » : ce qu'il disait ; « block » : ses lignes d'avant (« own », et « inner » : ses alarmes) ; « extra » : répétition
// et exceptions, déjà écrites ; « people » : comment écrire les invités ; « as » : pour une exception, le fuseau de sa série et son nom.
function eventLines(js, { uid, was = null, block = null, series = false, extra = null, keepTimes = true, people = peopleLines, alarms = true, now = Date.now(), as = null }) {
  const { own, inner } = block || { own: [], inner: [] }, of = (...keys) => own.filter((l) => keys.includes(keyOf(l)));
  const allDay = !!js.showWithoutTime, span = durationMs(js.duration) || (allDay ? 86400e3 : /^P(?:T?0+[A-Z])+$/.test(js.duration || '') ? 0 : 3600e3);
  // Les rappels changés sont réécrits ; ce qui n'en est pas (un envoi par courriel, par exemple) reste.
  const same = (x, y) => JSON.stringify(Object.values(x || {}).map((a) => a.trigger)) === JSON.stringify(Object.values(y || {}).map((a) => a.trigger));
  const place = (e) => Object.values(e?.locations || {})[0]?.name || '';
  const text = (key, value, before) => (was && value === before ? of(key) : value ? [key + ':' + escIcs(value)] : []);
  // Le numéro de version ne change qu'avec l'événement : pas pour une réponse notée, ni pour un rappel.
  const seq = Math.max(Number(of('SEQUENCE')[0]?.split(':').pop()) || 0, 0), quiet = was && ['title', 'description', 'start', 'duration', 'timeZone', 'showWithoutTime', 'locations', 'recurrenceRules', 'recurrenceOverrides'].every((k) => alike(js[k], was[k]));
  const next = Math.max(was && !quiet ? seq + 1 : seq, Number(js.sequence) || 0);
  const lines = ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stampIcs(now), ...(was || next ? ['SEQUENCE:' + next] : [])];
  const sameTime = keepTimes && was && was.start === js.start && was.duration === js.duration && !!was.showWithoutTime === allDay && (was.timeZone || null) === (js.timeZone || null);
  if (sameTime) lines.push(...of('DTSTART', 'DTEND', 'DURATION'));
  else if (allDay) {
    const a = wall(js.start);
    lines.push('DTSTART;VALUE=DATE:' + stampIcs(a).slice(0, 8), 'DTEND;VALUE=DATE:' + stampIcs(a + span).slice(0, 8));
  } else if (as?.tzid && (js.timeZone || null) === as.zone) {
    // Sous le nom que la série emploie : le fichier ne décrit peut-être que celui-là.
    const end = js.timeZone ? utcToWall((wallToUtc(js.start, zoneOf(js.timeZone)) ?? wall(js.start)) + span, js.timeZone) : new Date(wall(js.start) + span).toISOString().slice(0, 19);
    const start = { params: ';TZID="' + as.tzid + '"', value: js.start.replace(/[-:]/g, '') };
    lines.push(dateLike('DTSTART', [js.start], start), dateLike('DTEND', [end], start));
  } else if (series && js.timeZone && !/^(?:etc\/)?utc$/i.test(js.timeZone)) {
    // Une série reste à la même heure, été comme hiver : elle a besoin de son fuseau.
    const at = (local) => `;TZID=${js.timeZone}:${local.replace(/[-:]/g, '')}`, end = utcToWall((wallToUtc(js.start, zoneOf(js.timeZone)) ?? wall(js.start)) + span, js.timeZone);
    lines.push('DTSTART' + at(js.start), 'DTEND' + at(end));
  } else if (!js.timeZone) {
    // Sans fuseau : la même heure partout, écrite telle quelle.
    const at = (ms) => stampIcs(ms).replace('Z', ''), a = wall(js.start);
    lines.push('DTSTART:' + at(a), 'DTEND:' + at(a + span));
  } else {
    // L'heure est écrite en temps universel : aucun fuseau à décrire, tous les logiciels la lisent pareil.
    const a = wallToUtc(js.start, zoneOf(js.timeZone)) ?? wall(js.start);
    lines.push('DTSTART:' + stampIcs(a), 'DTEND:' + stampIcs(a + span));
  }
  const start = icsLine(lines.find((l) => /^DTSTART/i.test(l)));
  lines.push(...(extra ? extra(start, of, sameTime) : []),
    ...(was && (js.title || '') === (was.title || '') && of('SUMMARY').length ? of('SUMMARY') : ['SUMMARY:' + escIcs(js.title || '')]),
    ...text('DESCRIPTION', js.description || '', was?.description || ''), ...text('LOCATION', place(js), place(was)),
    ...(was && alike(js.participants, was.participants) ? of('ORGANIZER', 'ATTENDEE') : people(js.participants)),
    ...own.filter((l) => { const k = keyOf(l); return k && !MINE.includes(k); }), ...(!alarms ? [] : same(was?.alerts, js.alerts) ? inner : [...otherAlarms(inner), ...alarmLines(js.alerts, js.title)]));
  return [...lines, 'END:VEVENT'];
}
// Ce qu'une exception tient de sa série, quand elle ne dit rien d'autre.
const SHARED = ['title', 'description', 'locations', 'duration', 'timeZone', 'showWithoutTime', 'alerts'];
const gone = (o) => Object.entries(o || {}).filter(([, v]) => v?.excluded).map(([k]) => k).sort(), added = (o) => Object.entries(o || {}).filter(([, v]) => v && !v.excluded && !Object.keys(v).length).map(([k]) => k).sort();
// Un événement, ses exceptions, et le fuseau dont ils ont besoin. « exceptions » : les lignes d'avant de chacune, par date.
export function calendarLines(js, { uid, was = null, main = null, exceptions = new Map(), ...how }) {
  const rules = (js.recurrenceRules || []).filter((r) => r?.frequency), over = js.recurrenceOverrides || {}, before = was?.recurrenceOverrides || {}, series = rules.length > 0 || Object.keys(over).length > 0;
  let dtstart = null;
  // Une exception qui ne diffère que par ce que Harfang ne lit pas (« décliné ») n'est pas une date ajoutée : elle reste.
  const extras = (o) => added(o).filter((k) => !exceptions.has(k));
  const utc = (l) => wallToUtc(l, zoneOf(js.timeZone)) ?? wall(l);
  const events = eventLines(js, { uid, was, block: main, series, ...how, extra: (start, of, sameTime) => {
    dtstart = start;
    if (!series) return [];
    const out = [];
    if (rules.length) out.push(...(was && sameTime && alike(rules, was.recurrenceRules) && of('RRULE').length ? of('RRULE') : ['RRULE:' + ruleText(rules[0], js.timeZone && !js.showWithoutTime ? utc : null, !!js.showWithoutTime)]));
    for (const [key, list, had] of [['EXDATE', gone(over), gone(before)], ['RDATE', extras(over), extras(before)]]) {
      if (was && sameTime && alike(list, had)) out.push(...of(key)); else if (list.length) out.push(dateLike(key, list, start));
    }
    return out;
  } });
  const { recurrenceRules, recurrenceRule, recurrenceOverrides, ...plain } = js;
  if (series) for (const [key, patch] of Object.entries(over)) {
    const had = exceptions.get(key);
    if (!patch || patch.excluded || (!had && !Object.keys(patch).length)) continue;
    // La série a changé de nom ou de lieu : une date déplacée, qui les tenait d'elle, change aussi.
    if (had && alike(patch, before[key]) && SHARED.every((k) => k in patch || alike(js[k], was[k]))) { events.push('BEGIN:VEVENT', ...had.own, ...had.inner, 'END:VEVENT'); continue; }
    // Une exception neuve part des lignes de la série ; une ancienne, des siennes.
    const said = was && { ...patched(was, had ? before[key] : {}), start: (had && before[key]?.start) || key };
    // Ses heures inchangées gardent leurs lignes ; changées, le nom de fuseau que le fichier décrit.
    const one = { ...patched(plain, patch), start: patch.start || key }, own = had?.own.map(icsLine).find((l) => l?.key === 'DTSTART'), tz = own && (one.timeZone || null) === (said?.timeZone || null) && icsParam(own.params, 'TZID');
    events.push(...eventLines(one, { uid, was: said, series: true, keepTimes: !!had, ...how, as: tz ? { zone: one.timeZone || null, tzid: tz } : { zone: js.timeZone || null, tzid: icsParam(dtstart.params, 'TZID') },
      block: had || { own: (main?.own || []).filter((l) => !['RRULE', 'EXDATE', 'RDATE'].includes(keyOf(l))), inner: main?.inner || [] }, extra: () => [dateLike('RECURRENCE-ID', [key], dtstart)] }));
  }
  const tzid = series && dtstart && icsParam(dtstart.params, 'TZID');
  // Son nom peut n'être connu que d'Outlook (« Eastern Standard Time ») : décrit d'après le vrai, sous le nom que l'événement emploie.
  const real = tzid && (zoneOf(tzid)?.name || (js.timeZone && zoneOf(js.timeZone)?.name));
  return { tzid: tzid || '', zone: real ? zoneLines(real, wall(js.start)).map((l) => (/^TZID:/.test(l) ? 'TZID:' + tzid : l)) : [], events };
}

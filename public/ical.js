// iCalendar : ce que l'interface (invitations) et le serveur (CalDAV) lisent de la même façon — lignes, dates, fuseaux,
// répétitions. Rien ici ne dépend du navigateur.

export const unfold = (text) => String(text).replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(Boolean);
// « NOM;PARAM="a:b":valeur » : un deux-points entre guillemets n'annonce pas la valeur.
export function icsLine(line) {
  let at = -1, quoted = false;
  for (let i = 0; i < line.length && at < 0; i++) { if (line[i] === '"') quoted = !quoted; else if (line[i] === ':' && !quoted) at = i; }
  if (at < 0) at = line.indexOf(':');
  if (at < 1) return null;
  const head = line.slice(0, at), cut = head.indexOf(';');
  return { key: (cut < 0 ? head : head.slice(0, cut)).trim().toUpperCase(), params: cut < 0 ? '' : head.slice(cut), value: line.slice(at + 1) };
}
export const icsParam = (params, name) => { const m = new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;]*))`, 'i').exec(params || ''); return m ? (m[1] ?? m[2]).trim() : ''; };
// Les caractères échappés, en une seule passe : « \\n » est une barre suivie d'un n, pas un retour à la ligne.
export const unescText = (v) => String(v ?? '').replace(/\\([nN,;:\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
export const icsText = (v) => unescText(v).trim();
// Une date : « 20261201 », « 20261201T140000 », « 20261201T140000Z ».
export function icsStamp(v) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/i.exec(String(v).trim());
  return m ? { local: `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}`, date: !m[4], utc: !!m[7] } : null;
}
export function durationMs(iso) {
  const m = /^[+-]?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso || '').trim());
  return m ? ((((+m[1] || 0) * 7 + (+m[2] || 0)) * 24 + (+m[3] || 0)) * 60 + (+m[4] || 0)) * 60e3 + (+m[5] || 0) * 1000 : 0;
}
export const wall = (local) => { const [y, mo, d, h = 0, mi = 0, s = 0] = local.split(/[-T:]/).map(Number); return Date.UTC(y, mo - 1, d, h, mi, s); };

// ---------- fuseaux ----------
// Outlook et Exchange nomment les fuseaux à la façon de Windows (table CLDR).
const WINDOWS = new Map(`Dateline Standard Time=Etc/GMT+12|UTC-11=Etc/GMT+11|Aleutian Standard Time=America/Adak|Hawaiian Standard Time=Pacific/Honolulu|Marquesas Standard Time=Pacific/Marquesas|Alaskan Standard Time=America/Anchorage|UTC-09=Etc/GMT+9|Pacific Standard Time (Mexico)=America/Tijuana|UTC-08=Etc/GMT+8|Pacific Standard Time=America/Los_Angeles|US Mountain Standard Time=America/Phoenix|Mountain Standard Time (Mexico)=America/Mazatlan|Mountain Standard Time=America/Denver|Yukon Standard Time=America/Whitehorse|Central America Standard Time=America/Guatemala|Central Standard Time=America/Chicago|Easter Island Standard Time=Pacific/Easter|Central Standard Time (Mexico)=America/Mexico_City|Canada Central Standard Time=America/Regina|SA Pacific Standard Time=America/Bogota|Eastern Standard Time (Mexico)=America/Cancun|Eastern Standard Time=America/New_York|Haiti Standard Time=America/Port-au-Prince|Cuba Standard Time=America/Havana|US Eastern Standard Time=America/Indianapolis|Turks And Caicos Standard Time=America/Grand_Turk|Paraguay Standard Time=America/Asuncion|Atlantic Standard Time=America/Halifax|Venezuela Standard Time=America/Caracas|Central Brazilian Standard Time=America/Cuiaba|SA Western Standard Time=America/La_Paz|Pacific SA Standard Time=America/Santiago|Newfoundland Standard Time=America/St_Johns|Tocantins Standard Time=America/Araguaina|E. South America Standard Time=America/Sao_Paulo|SA Eastern Standard Time=America/Cayenne|Argentina Standard Time=America/Buenos_Aires|Greenland Standard Time=America/Godthab|Montevideo Standard Time=America/Montevideo|Magallanes Standard Time=America/Punta_Arenas|Saint Pierre Standard Time=America/Miquelon|Bahia Standard Time=America/Bahia|UTC-02=Etc/GMT+2|Mid-Atlantic Standard Time=Etc/GMT+2|Azores Standard Time=Atlantic/Azores|Cape Verde Standard Time=Atlantic/Cape_Verde|UTC=Etc/UTC|GMT Standard Time=Europe/London|Greenwich Standard Time=Atlantic/Reykjavik|Sao Tome Standard Time=Africa/Sao_Tome|Morocco Standard Time=Africa/Casablanca|W. Europe Standard Time=Europe/Berlin|Central Europe Standard Time=Europe/Budapest|Romance Standard Time=Europe/Paris|Central European Standard Time=Europe/Warsaw|W. Central Africa Standard Time=Africa/Lagos|Jordan Standard Time=Asia/Amman|GTB Standard Time=Europe/Bucharest|Middle East Standard Time=Asia/Beirut|Egypt Standard Time=Africa/Cairo|E. Europe Standard Time=Europe/Chisinau|Syria Standard Time=Asia/Damascus|West Bank Standard Time=Asia/Hebron|South Africa Standard Time=Africa/Johannesburg|FLE Standard Time=Europe/Kiev|Israel Standard Time=Asia/Jerusalem|South Sudan Standard Time=Africa/Juba|Kaliningrad Standard Time=Europe/Kaliningrad|Sudan Standard Time=Africa/Khartoum|Libya Standard Time=Africa/Tripoli|Namibia Standard Time=Africa/Windhoek|Arabic Standard Time=Asia/Baghdad|Turkey Standard Time=Europe/Istanbul|Arab Standard Time=Asia/Riyadh|Belarus Standard Time=Europe/Minsk|Russian Standard Time=Europe/Moscow|E. Africa Standard Time=Africa/Nairobi|Volgograd Standard Time=Europe/Volgograd|Iran Standard Time=Asia/Tehran|Arabian Standard Time=Asia/Dubai|Astrakhan Standard Time=Europe/Astrakhan|Azerbaijan Standard Time=Asia/Baku|Russia Time Zone 3=Europe/Samara|Mauritius Standard Time=Indian/Mauritius|Saratov Standard Time=Europe/Saratov|Georgian Standard Time=Asia/Tbilisi|Caucasus Standard Time=Asia/Yerevan|Afghanistan Standard Time=Asia/Kabul|West Asia Standard Time=Asia/Tashkent|Ekaterinburg Standard Time=Asia/Yekaterinburg|Pakistan Standard Time=Asia/Karachi|Qyzylorda Standard Time=Asia/Qyzylorda|India Standard Time=Asia/Calcutta|Sri Lanka Standard Time=Asia/Colombo|Nepal Standard Time=Asia/Katmandu|Central Asia Standard Time=Asia/Almaty|Bangladesh Standard Time=Asia/Dhaka|Omsk Standard Time=Asia/Omsk|Myanmar Standard Time=Asia/Rangoon|SE Asia Standard Time=Asia/Bangkok|Altai Standard Time=Asia/Barnaul|W. Mongolia Standard Time=Asia/Hovd|North Asia Standard Time=Asia/Krasnoyarsk|N. Central Asia Standard Time=Asia/Novosibirsk|Tomsk Standard Time=Asia/Tomsk|China Standard Time=Asia/Shanghai|North Asia East Standard Time=Asia/Irkutsk|Singapore Standard Time=Asia/Singapore|W. Australia Standard Time=Australia/Perth|Taipei Standard Time=Asia/Taipei|Ulaanbaatar Standard Time=Asia/Ulaanbaatar|Aus Central W. Standard Time=Australia/Eucla|Transbaikal Standard Time=Asia/Chita|Tokyo Standard Time=Asia/Tokyo|North Korea Standard Time=Asia/Pyongyang|Korea Standard Time=Asia/Seoul|Yakutsk Standard Time=Asia/Yakutsk|Cen. Australia Standard Time=Australia/Adelaide|AUS Central Standard Time=Australia/Darwin|E. Australia Standard Time=Australia/Brisbane|AUS Eastern Standard Time=Australia/Sydney|West Pacific Standard Time=Pacific/Port_Moresby|Tasmania Standard Time=Australia/Hobart|Vladivostok Standard Time=Asia/Vladivostok|Lord Howe Standard Time=Australia/Lord_Howe|Bougainville Standard Time=Pacific/Bougainville|Russia Time Zone 10=Asia/Srednekolymsk|Magadan Standard Time=Asia/Magadan|Norfolk Standard Time=Pacific/Norfolk|Sakhalin Standard Time=Asia/Sakhalin|Central Pacific Standard Time=Pacific/Guadalcanal|Russia Time Zone 11=Asia/Kamchatka|New Zealand Standard Time=Pacific/Auckland|UTC+12=Etc/GMT-12|Fiji Standard Time=Pacific/Fiji|Chatham Islands Standard Time=Pacific/Chatham|UTC+13=Etc/GMT-13|Tonga Standard Time=Pacific/Tongatapu|Samoa Standard Time=Pacific/Apia|Line Islands Standard Time=Pacific/Kiritimati`
  .split('|').map((x) => x.split('=')).map(([k, v]) => [k.toLowerCase(), v]));
const formats = new Map(), names = new Map();
function iana(name) {
  if (!name) return null;
  if (!names.has(name)) { let full = null; try { full = new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone; } catch {} if (names.size > 1000) names.clear(); names.set(name, full); }
  return names.get(name);
}
// Les fuseaux décrits dans le fichier lui-même (VTIMEZONE).
export function zonesIn(lines) {
  const zones = new Map();
  let zone = null, part = null;
  for (const line of lines) {
    const p = icsLine(line), v = p?.value.trim().toUpperCase();
    if (!p) continue;
    if (p.key === 'BEGIN' && v === 'VTIMEZONE') { zone = { id: '', location: '', parts: [] }; continue; }
    if (!zone) continue;
    if (p.key === 'BEGIN') { part = { kind: v, start: null, to: null, rule: '' }; continue; }
    if (p.key === 'END' && v === 'VTIMEZONE') { zones.set(zone.id, zone); zone = null; part = null; continue; }
    if (p.key === 'END') { if (part && part.start != null && part.to != null) zone.parts.push(part); part = null; continue; }
    if (!part) { if (p.key === 'TZID') zone.id = p.value.trim().replace(/^"|"$/g, ''); if (p.key === 'X-LIC-LOCATION') zone.location = p.value.trim(); continue; }
    if (p.key === 'DTSTART') part.start = wall(icsStamp(p.value)?.local || '1970-01-01T00:00:00');
    if (p.key === 'RRULE') part.rule = p.value;
    const o = p.key === 'TZOFFSETTO' && /^([+-])(\d\d)(\d\d)(\d\d)?/.exec(p.value.trim());
    if (o) part.to = (o[1] === '-' ? -1 : 1) * ((+o[2] * 60 + +o[3]) * 60 + (+o[4] || 0)) * 1000;
  }
  return zones;
}
// Le fuseau que désigne un nom : { name } s'il est connu partout, { parts } si seul le fichier le décrit.
export function zoneOf(tzid, zones = new Map()) {
  const id = String(tzid || '').trim().replace(/^"|"$/g, '');
  if (!id) return null;
  // « /mozilla.org/20071231_1/Europe/Paris » : le nom connu est à la fin, en deux parties ou en trois.
  const said = zones.get(id), tail = (n) => new RegExp(`[A-Za-z_]+(?:/[A-Za-z_+-]+){${n}}$`).exec(id)?.[0];
  const name = iana(WINDOWS.get(id.toLowerCase())) || (/\/|^(utc|gmt)$/i.test(id) && iana(id)) || iana(said?.location) || iana(tail(2)) || iana(tail(1));
  if (name) return { name };
  // Un nom court (« EST ») veut dire ce que le fichier en dit ; à défaut, ce qu'il veut dire d'ordinaire.
  if (said?.parts.length) { const same = twinOf(said.parts); return same ? { name: same } : { parts: said.parts }; }
  const short = iana(id) || (/(^|[^a-z])utc$/i.test(id) ? 'Etc/UTC' : null);
  return short ? { name: short } : null;
}
// Le fuseau connu qui change d'heure comme celui que le fichier décrit (« Customized Time Zone ») : une série peut alors s'y répéter,
// et s'y écrire. Rend null si aucun ne lui ressemble, ces deux années-ci.
const twins = new Map();
function twinOf(parts) {
  const k = JSON.stringify(parts);
  if (!twins.has(k)) {
    const first = Date.UTC(new Date().getUTCFullYear(), 0, 1, 12), stamp = (d) => new Date(first + d * 86400e3).toISOString().slice(0, 19);
    // Deux jours éloignés d'abord, qui écartent presque tout ; puis chaque jour.
    const days = [15, 196, ...Array.from({ length: 730 }, (_, i) => i)], want = new Map(), said = (d) => { if (!want.has(d)) want.set(d, wallToUtc(stamp(d), { parts })); return want.get(d); };
    // Un changement décrit pour un temps seulement : ces années-là comptent aussi.
    const past = new Set();
    for (const p of parts) {
      const from = new Date(p.start).getUTCFullYear(), to = /UNTIL=(\d{4})/.exec(p.rule)?.[1] || (p.rule ? 0 : from);
      for (let y = Math.max(1990, from); y <= Math.min(+to, new Date(first).getUTCFullYear()); y++) past.add(y);
    }
    for (const y of past) for (let d = 0; d < 366; d++) days.push(Math.round((Date.UTC(y, 0, 1, 12) - first) / 86400e3) + d);
    if (twins.size > 200) twins.clear();
    twins.set(k, [...new Set(WINDOWS.values())].find((name) => iana(name) && days.every((d) => wallToUtc(stamp(d), { name }) === said(d))) || null);
  }
  return twins.get(k);
}
// Quand commence, une année donnée, l'heure d'été ou d'hiver décrite par une règle (« le 2e dimanche de mars »).
function onset(part, year) {
  const first = new Date(part.start), rule = Object.fromEntries(part.rule.split(';').map((x) => x.split('=')));
  if (!part.rule) return first.getUTCFullYear() <= year ? part.start : null;
  if (year < first.getUTCFullYear() || year > (Number(rule.UNTIL?.slice(0, 4)) || 9999)) return null;
  const month = (Number(rule.BYMONTH) || first.getUTCMonth() + 1) - 1, time = part.start % 86400e3, day = /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(rule.BYDAY || '');
  if (!day) return Date.UTC(year, month, Number(rule.BYMONTHDAY) || first.getUTCDate()) + (time + 86400e3) % 86400e3;
  const want = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(day[2]), n = Number(day[1]) || 1, last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const from = new Date(Date.UTC(year, month, n < 0 ? last : 1)).getUTCDay();
  const d = n < 0 ? last - ((from - want + 7) % 7) + (n + 1) * 7 : 1 + ((want - from + 7) % 7) + (n - 1) * 7;
  return Date.UTC(year, month, d) + (time + 86400e3) % 86400e3;
}
// L'instant réel (en millisecondes) d'une heure locale dans un fuseau ; null si on ne connaît pas ce fuseau.
export function wallToUtc(local, zone) {
  const guess = wall(local);
  if (zone?.parts) {
    const year = new Date(guess).getUTCFullYear();
    let best = null;
    for (const p of zone.parts) for (const y of [year, year - 1]) { const at = onset(p, y); if (at != null && at <= guess && (!best || at > best.at)) best = { at, to: p.to }; }
    return guess - (best ? best.to : (zone.parts.find((p) => p.kind === 'STANDARD') || zone.parts[0]).to);
  }
  if (!zone?.name) return null;
  const off = (ms) => wall(utcToWall(ms, zone.name)) - ms;
  return guess - off(guess - off(guess));
}
// L'heure qu'il est, dans un fuseau connu, à un instant donné.
export function utcToWall(ms, name) {
  if (!formats.has(name)) formats.set(name, new Intl.DateTimeFormat('en-CA', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const p = Object.fromEntries(formats.get(name).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

// ---------- répétitions ----------
const DAYS = { MO: 'mo', TU: 'tu', WE: 'we', TH: 'th', FR: 'fr', SA: 'sa', SU: 'su' };
// « RRULE » → règle JSCalendar. null si elle sort de l'ordinaire (toutes les heures…).
// « start » : l'heure murale du début ; une règle qui la répète (« BYHOUR=9 » pour un cours de 9 h) ne dit rien de plus.
export function ruleOf(value, zoneName = null, start = '') {
  const p = Object.fromEntries(String(value).trim().split(';').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
  if (!/^(YEARLY|MONTHLY|WEEKLY|DAILY)$/.test(p.FREQ || '') || [['BYHOUR', 11], ['BYMINUTE', 14], ['BYSECOND', 17]].some(([k, i]) => p[k] && !(start && p[k].split(',').every((x) => /^\d+$/.test(x) && Number(x) === Number(start.slice(i, i + 2)))))) return null;
  const nums = (v) => v.split(',').map(Number).filter((n) => Number.isInteger(n) && n), rule = { '@type': 'RecurrenceRule', frequency: p.FREQ.toLowerCase() };
  if (Number(p.INTERVAL) > 1) rule.interval = Number(p.INTERVAL);
  if (Number(p.COUNT) > 0) rule.count = Number(p.COUNT);
  if (p.UNTIL) {
    const u = icsStamp(p.UNTIL);
    if (u) rule.until = u.utc && zoneName ? utcToWall(wall(u.local), zoneName) : u.date ? u.local.slice(0, 11) + '23:59:59' : u.local;
  }
  if (p.BYDAY) rule.byDay = p.BYDAY.split(',').map((x) => /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(x)).filter(Boolean).map((m) => ({ '@type': 'NDay', day: DAYS[m[2]], ...(m[1] ? { nthOfPeriod: Number(m[1]) } : {}) }));
  if (p.BYMONTHDAY) rule.byMonthDay = nums(p.BYMONTHDAY);
  if (p.BYMONTH) rule.byMonth = p.BYMONTH.split(',');
  if (p.BYSETPOS) rule.bySetPosition = nums(p.BYSETPOS);
  if (p.BYYEARDAY) rule.byYearDay = nums(p.BYYEARDAY);
  if (p.BYWEEKNO) rule.byWeekNo = nums(p.BYWEEKNO);
  // « Le 15, chaque année », sans mois : en iCalendar, le 15 de chaque mois ; en JSCalendar, du seul mois du début.
  if (p.FREQ === 'YEARLY' && p.BYMONTHDAY && !p.BYMONTH && !p.BYWEEKNO && !p.BYYEARDAY) rule.byMonth = Array.from({ length: 12 }, (_, i) => String(i + 1));
  if (DAYS[p.WKST]) rule.firstDayOfWeek = DAYS[p.WKST];
  return rule;
}

// Le premier événement d'une invitation : ses lignes, sans ses sous-éléments (alarmes), et ce qui l'entoure.
export function readInvite(text) {
  const lines = unfold(text), zones = zonesIn(lines), event = {}, skip = [];
  let method = '', depth = 0, seen = false, done = false;
  for (const line of lines) {
    const p = icsLine(line);
    if (!p) continue;
    const v = p.value.trim().toUpperCase();
    if (p.key === 'METHOD' && !seen) method = v;
    if (p.key === 'BEGIN') { if (v === 'VEVENT' && !seen) { seen = true; depth = 1; } else if (depth) depth++; continue; }
    if (p.key === 'END') { if (depth && !--depth) done = true; if (done) break; continue; }
    if (depth !== 1) continue;
    if (p.key === 'EXDATE') skip.push(p); else event[p.key] ||= p;
  }
  return { method, event, skip, zones };
}
// Le même fichier, prêt à être rangé dans un agenda : un seul événement (avec ses exceptions), sans méthode, sans invités
// ni alarmes de l'organisateur, pour que le serveur n'écrive à personne.
export function bareEvent(text) {
  const zones = [], events = [];
  let block = null, hide = 0, top = '';
  for (const line of unfold(text)) {
    const p = icsLine(line), v = p?.value.trim().toUpperCase();
    if (!p) continue;
    if (p.key === 'BEGIN') {
      if (hide) { hide++; continue; }
      if (!block && (v === 'VTIMEZONE' || v === 'VEVENT')) { block = { lines: [line], uid: '' }; top = v; } else if (block && top === 'VTIMEZONE') block.lines.push(line); else if (block || v !== 'VCALENDAR') hide = 1;
      continue;
    }
    if (p.key === 'END') {
      if (hide) { hide--; continue; }
      if (!block) continue;
      block.lines.push(line);
      if (v === top) { (top === 'VEVENT' ? events : zones).push(block); block = null; }
      continue;
    }
    if (hide || !block || (top === 'VEVENT' && ['ATTENDEE', 'ORGANIZER', 'REQUEST-STATUS'].includes(p.key))) continue;
    if (p.key === 'UID') block.uid = p.value.trim();
    block.lines.push(line);
  }
  const uid = events[0]?.uid || '';
  return { uid, lines: [...zones, ...events.filter((e, i) => !i || (uid && e.uid === uid))].flatMap((b) => b.lines) };
}
// L'adresse d'un agenda publié (un fichier .ics, ou la page d'un agenda Google), et non celle d'un serveur CalDAV : elle se lit comme un
// abonnement, sans identifiants.
export function publishedAt(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (/^webcals?:/i.test(s)) return true;
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s); } catch { return false; }
  const host = u.hostname.toLowerCase(), at = u.pathname;
  return /\.(?:ics|ical|ifb)$/i.test(at) || (/(^|\.)icloud\.com$/.test(host) && at.startsWith('/published/'))
    || (host === 'calendar.google.com' && (at.startsWith('/calendar/ical/') || (/^\/calendar\/(?:u\/\d+\/?)?(?:embed|r|render)?\/?$/.test(at) && (u.searchParams.has('src') || u.searchParams.has('cid')))));
}

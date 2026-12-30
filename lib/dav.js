// Contacts (CardDAV), agenda et tâches (CalDAV) pour les comptes de courriel classiques. L'interface parle JMAP :
// ce module répond aux mêmes demandes, en convertissant vCard ↔ fiche JSContact et iCalendar ↔ événement ou tâche
// JSCalendar, pour les champs dont Harfang se sert.
import crypto from 'node:crypto';
import { extra, photoMedia } from '../public/vcard.js';
import { bareEvent, durationMs, icsParam, icsStamp as parseStamp, ruleOf, unescText as unesc, unfold, utcToWall, wall as asUtcMs, wallToUtc, zoneOf, zonesIn } from '../public/ical.js';
import { follows } from './voisins.js';
import { PARTSTAT, alarmLines, calendarLines, calendarText, escIcs as esc, foldIcs as fold, otherAlarms, stampIcs } from '../public/icswrite.js';
import { patched, ruleText, zoneLines } from '../public/recur.js';

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
const xmlText = (s) => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
// Lecture tolérante du XML WebDAV : les préfixes d'espaces de noms varient d'un serveur à l'autre.
const tag = (xml, name) => { const m = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml); return m ? m[1] : null; };
const has = (xml, name) => new RegExp(`<(?:[\\w-]+:)?${name}[\\s/>]`, 'i').test(xml);
const responses = (xml) => [...xml.matchAll(/<(?:[\w-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi)].map((m) => m[1]);
// Un texte UTF-8 dont un caractère a été coupé en deux par le repli des lignes (des logiciels replient à l'octet) : recollé avant d'être
// lu. Après l'espace du repli, la suite d'un caractère ne peut être que cela.
export function textOf(bytes) {
  const buf = Buffer.from(bytes), text = new TextDecoder().decode(buf);
  if (!text.includes('\ufffd')) return text;
  return new TextDecoder().decode(Buffer.from(buf.toString('latin1').replace(/(?:\r|&#(?:13|x0?D);)?\n[ \t](?=[\x80-\xbf])/gi, ''), 'latin1'));
}
const hrefOf = (xml) => { const h = tag(xml, 'href'); return h ? xmlText(h).trim() : null; };

// ---------- texte vCard / iCalendar ----------
const parseLine = (line) => { const m = /^(?:[\w-]+\.)?([\w-]+)((?:;(?:"[^"]*"|[^":])*)?):([\s\S]*)$/.exec(line) || /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):([\s\S]*)$/.exec(line); return m ? { key: m[1].toUpperCase(), params: m[2].toUpperCase(), raw: m[2], value: m[3] } : null; };

export function cardToJs(text, id, bookId) {
  const c = { '@type': 'Card', version: '1.0', id, addressBookIds: { [bookId]: true }, kind: 'individual', name: { full: '' }, emails: {}, phones: {}, organizations: {}, notes: {} };
  let n = '';
  for (const line of unfold(text)) {
    const p = parseLine(line);
    if (!p || !p.value) continue;
    if (p.key === 'FN') c.name.full = unesc(p.value);
    else if (p.key === 'N') {
      const [family = '', given = '', more = '', before = '', after = ''] = p.value.split(/(?<!\\);/).map((x) => unesc(x).trim());
      n = `${given} ${family}`.trim();
      const components = [['title', before], ['given', given], ['given2', more], ['surname', family], ['credential', after]].filter(([, v]) => v).map(([kind, value]) => ({ kind, value }));
      if (components.length) c.name.components = components;
    }
    else if (p.key === 'EMAIL') c.emails['e' + (Object.keys(c.emails).length + 1)] = { address: unesc(p.value).trim() };
    else if (p.key === 'TEL') c.phones['p' + (Object.keys(c.phones).length + 1)] = { number: unesc(p.value).replace(/^tel:/i, '').trim() };
    else if (p.key === 'ORG') c.organizations['o' + (Object.keys(c.organizations).length + 1)] = { name: unesc(p.value.split(/(?<!\\);/)[0]) };
    else if (p.key === 'NOTE') c.notes['n' + (Object.keys(c.notes).length + 1)] = { note: unesc(p.value) };
    else if ((p.key === 'KIND' || p.key === 'X-ADDRESSBOOKSERVER-KIND') && /group/i.test(p.value)) c.kind = 'group';
    else if (p.key === 'MEMBER' || p.key === 'X-ADDRESSBOOKSERVER-MEMBER') (c.members ||= {})[p.value.trim()] = true;
    else if (p.key === 'UID') c.uid = unesc(p.value).trim();
    else if (p.key === 'PHOTO') { const m = !c.media && photoMedia(p.params, p.value); if (m) c.media = { p1: m }; }
    else Object.assign(c, extra(p.key, p.value, unesc(p.value), c)); // montré, jamais récrit
  }
  if (!c.name.full) c.name.full = n || Object.values(c.emails)[0]?.address || '';
  return c;
}
// Réécrit la fiche en gardant tout ce que Harfang ne gère pas (adresses postales, etc.). Une ligne dont
// la valeur n'a pas changé est reprise telle quelle, avec ses étiquettes et ses paramètres ; si elle a changé,
// seule sa valeur est remplacée. La photo et les membres d'un groupe ne s'écrivent que s'ils ont changé.
const photoUri = (o) => Object.values(o?.media || {}).find((m) => m && (m.kind || 'photo') === 'photo' && m.uri)?.uri || '';
const memberList = (o) => Object.keys(o?.members || {}).filter((k) => o.members[k]).sort();
export function jsToCard(js, previous = '') {
  const mine = new Set(['FN', 'N', 'EMAIL', 'TEL', 'ORG', 'NOTE', 'VERSION', 'UID', 'REV', 'PRODID', 'BEGIN', 'END']);
  const old = unfold(previous).map((l) => ({ l, p: parseLine(l) })).filter((x) => x.p), was = previous ? cardToJs(previous, '', '') : null;
  const kept = old.filter((x) => !mine.has(x.p.key)).map((x) => x.l);
  const of = (key) => old.filter((x) => x.p.key === key && x.p.value);
  const head = (x) => x.l.slice(0, x.l.length - x.p.value.length);
  const uid = (/^UID(?:;[^:]*)?:(.*)$/im.exec(previous.replace(/\r?\n[ \t]/g, '')) || [])[1]?.trim() || (typeof js.uid === 'string' && js.uid.trim().slice(0, 300)) || crypto.randomUUID();
  const version = of('VERSION')[0]?.p.value.trim() || '3.0';
  // À la maison, au travail, cellulaire… : ce qu'une fiche importée en disait.
  const kinds = (o) => [o.contexts?.private && 'HOME', o.contexts?.work && 'WORK', o.features?.mobile && 'CELL', o.features?.fax && 'FAX', o.features?.pager && 'PAGER'].filter(Boolean).map((x) => ';TYPE=' + x).join('');
  const list = (key, prop, prefix, field, fresh, write = (x, v) => head(x) + esc(v)) => Object.entries(js[prop] || {}).filter(([, o]) => o?.[field]).map(([k, o]) => {
    const n = new RegExp(`^${prefix}(\\d+)$`).exec(k), x = n && was?.[prop][k] ? of(key)[n[1] - 1] : null;
    return !x ? fresh + kinds(o) + ':' + esc(o[field]) : was[prop][k][field] === o[field] ? x.l : write(x, o[field]);
  });
  const sameName = was && JSON.stringify(was.name) === JSON.stringify({ full: js.name?.full, ...(js.name?.components ? { components: js.name.components } : {}) });
  const full = String(js.name?.full || '').trim();
  let names;
  if (sameName && of('FN').length) names = [...of('FN'), ...of('N')].map((x) => x.l);
  else {
    const said = (kind) => (js.name?.components || []).find((x) => x.kind === kind)?.value || '', words = full.split(/\s+/);
    const five = js.name?.components?.length ? ['surname', 'given', 'given2', 'title', 'credential'].map(said) : [words.length > 1 ? words.pop() : '', words.join(' '), '', '', ''];
    names = ['FN:' + esc(full), 'N:' + five.map(esc).join(';')];
  }
  // L'anniversaire, s'il a changé ; sinon, sa ligne reste telle quelle.
  const bornOf = (o) => Object.values(o?.anniversaries || {}).find((x) => x?.kind === 'birth')?.date, born = bornOf(js), two = (n) => String(n).padStart(2, '0'), sep = version === '4.0' ? '' : '-';
  const newBorn = JSON.stringify(born ?? null) !== JSON.stringify(bornOf(was) ?? null), bday = newBorn && born?.month && born.day ? [`BDAY:${born.year ? String(born.year).padStart(4, '0') + sep : '--'}${two(born.month)}${sep}${two(born.day)}`] : [];
  // Groupe : à la façon de la fiche d'avant ; une nouvelle, en vCard 4 si la fiche l'est, sinon à la façon d'Apple.
  const group = js.kind === 'group', newKind = group !== (was?.kind === 'group'), newMembers = memberList(js).join('\n') !== memberList(was).join('\n'), newPhoto = photoUri(js) !== photoUri(was);
  const apple = old.some((x) => /^X-ADDRESSBOOKSERVER-(?:KIND|MEMBER)$/.test(x.p.key)) || (version !== '4.0' && !old.some((x) => x.p.key === 'MEMBER'));
  const kindLines = newKind && group ? [apple ? 'X-ADDRESSBOOKSERVER-KIND:group' : 'KIND:group'] : [];
  const memberLines = newMembers && group ? memberList(js).map((k) => (apple ? 'X-ADDRESSBOOKSERVER-MEMBER:' : 'MEMBER:') + (/^[a-z][\w+.-]*:/i.test(k) ? k : 'urn:uuid:' + k)) : [];
  const pic = photoUri(js), inline = /^data:image\/([\w.+-]+);base64,(.+)$/i.exec(pic);
  const photoLines = !newPhoto || !pic ? [] : version === '4.0' ? ['PHOTO:' + pic] : inline ? [`PHOTO;ENCODING=b;TYPE=${inline[1].toUpperCase()}:${inline[2]}`] : /^https?:\/\//i.test(pic) ? ['PHOTO;VALUE=uri:' + pic] : [];
  const drop = new Set([...(newBorn ? ['BDAY'] : []), ...(newPhoto ? ['PHOTO'] : []), ...(newKind ? ['KIND', 'X-ADDRESSBOOKSERVER-KIND'] : []), ...(newMembers ? ['MEMBER', 'X-ADDRESSBOOKSERVER-MEMBER'] : [])]);
  const lines = ['BEGIN:VCARD', 'VERSION:' + version, 'PRODID:-//Harfang//FR', 'UID:' + uid, ...names, ...kindLines, ...memberLines, ...photoLines,
    ...list('EMAIL', 'emails', 'e', 'address', version === '4.0' ? 'EMAIL' : 'EMAIL;TYPE=INTERNET'),
    ...list('TEL', 'phones', 'p', 'number', 'TEL', (x, v) => head(x) + (/VALUE=URI/.test(x.p.params) ? 'tel:' : '') + esc(v)),
    ...list('ORG', 'organizations', 'o', 'name', 'ORG', (x, v) => head(x) + [esc(v), ...x.p.value.split(/(?<!\\);/).slice(1)].join(';')),
    ...list('NOTE', 'notes', 'n', 'note', 'NOTE'),
    ...bday, ...kept.filter((l) => !drop.has(parseLine(l)?.key)), 'REV:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'END:VCARD'];
  return { uid, text: lines.map(fold).join('\r\n') + '\r\n' };
}

// ---------- dates d'agenda ----------
function durationOf(ms, allDay) {
  if (allDay) return `P${Math.max(1, Math.round(ms / 86400e3))}D`;
  const min = Math.max(0, Math.round(ms / 60e3)), d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return 'P' + (d ? d + 'D' : '') + (h || m || !d ? 'T' + (h ? h + 'H' : '') + (m || !h ? m + 'M' : '') : '');
}
// Les rappels d'un événement. Ceux qui s'envoient par courriel ne sont pas les nôtres.
const ring = (a) => !/EMAIL/i.test(a.ACTION?.value || '');
function alertsOf(list) {
  const out = {};
  let made = 0;
  for (const a of list.filter(ring).slice(0, 20)) { // un fichier fabriqué en aurait des milliers
    const tr = a.TRIGGER, n = 'a' + (made + 1);
    if (!tr) continue;
    const at = /VALUE=DATE-TIME/i.test(tr.params) && parseStamp(tr.value), off = /^[+-]?P/i.test(tr.value.trim());
    if (at) out[n] = { '@type': 'Alert', action: 'display', trigger: { '@type': 'AbsoluteTrigger', when: new Date(asUtcMs(at.local)).toISOString() } };
    else if (off) out[n] = { '@type': 'Alert', action: 'display', trigger: { '@type': 'OffsetTrigger', offset: tr.value.trim().replace(/^\+/, '').toUpperCase(), relativeTo: /RELATED=END/i.test(tr.params) ? 'end' : 'start' } };
    if (out[n]) made++;
  }
  return made ? out : null;
}
// ----- événements -----
const LISTS = ['EXDATE', 'RDATE', 'ATTENDEE'];
const mailOf = (p) => String(p?.value || '').trim().replace(/^mailto:/i, '');
// Les VEVENT d'un fichier, lus : leurs propriétés, leurs listes, leurs rappels.
function eventsIn(text) {
  const out = [], lines = unfold(text), zones = zonesIn(lines);
  let cur = null, depth = 0, alarm = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) { cur = { alarms: [], lists: { EXDATE: [], RDATE: [], ATTENDEE: [] } }; depth = 0; alarm = null; continue; }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) { depth++; if (/^BEGIN:VALARM/i.test(line)) alarm = {}; continue; }
    if (/^END:VEVENT/i.test(line)) { out.push(cur); cur = null; continue; }
    if (/^END:/i.test(line)) { depth--; if (alarm && /^END:VALARM/i.test(line)) { cur.alarms.push(alarm); alarm = null; } continue; }
    if (alarm) { const p = parseLine(line); if (p) alarm[p.key] = p; }
    if (depth) continue; // le reste des sous-éléments
    const p = parseLine(line);
    if (p && LISTS.includes(p.key)) { if (cur.lists[p.key].length < 2000) cur.lists[p.key].push(p); } else if (p) cur[p.key] = p;
  }
  return { zones, list: out.filter((v) => v.DTSTART && parseStamp(v.DTSTART.value)) };
}
// Les invités, et qui invite.
function peopleIn(v) {
  const out = {}, org = mailOf(v.ORGANIZER), seen = org.toLowerCase();
  let n = 0, owner = false;
  for (const p of v.lists.ATTENDEE.slice(0, 300)) {
    const email = mailOf(p);
    if (!email.includes('@')) continue;
    const mine = email.toLowerCase() === seen;
    owner ||= mine;
    out['p' + ++n] = { '@type': 'Participant', name: icsParam(p.raw, 'CN'), email, roles: { attendee: true, ...(mine ? { owner: true } : {}) }, participationStatus: PARTSTAT[icsParam(p.raw, 'PARTSTAT').toUpperCase()] || 'needs-action' };
  }
  if (org.includes('@') && !owner) out.org = { '@type': 'Participant', name: icsParam(v.ORGANIZER.raw, 'CN'), email: org, roles: { owner: true } };
  return Object.keys(out).length ? out : null;
}
// Où se rejoindre en ligne, quand l'événement le dit à part.
const ONLINE = ['CONFERENCE', 'X-GOOGLE-CONFERENCE', 'X-MICROSOFT-SKYPETEAMSMEETINGURL', 'X-MICROSOFT-ONLINEMEETINGJOINURL'];
function oneEvent(v, zones, id, calId) {
  const s = parseStamp(v.DTSTART.value);
  // L'instant de chaque borne, dans son propre fuseau : un vol part d'ici et arrive ailleurs.
  const instant = (p, x) => (x.utc ? asUtcMs(x.local) : wallToUtc(x.local, zoneOf(icsParam(p.raw, 'TZID'), zones)));
  const own = s.utc ? null : zoneOf(icsParam(v.DTSTART.raw, 'TZID'), zones);
  let zone = s.utc ? 'Etc/UTC' : own?.name || null;
  const e = v.DTEND && parseStamp(v.DTEND.value), utc = s.date ? null : instant(v.DTSTART, s), until = e && utc != null ? instant(v.DTEND, e) : null;
  const span = e ? (until != null ? until - utc : asUtcMs(e.local) - asUtcMs(s.local)) : v.DURATION ? durationMs(v.DURATION.value.trim()) : s.date ? 86400e3 : 0;
  // Un fuseau que seul le fichier décrit, et qui ne ressemble à aucun autre : un événement simple se dit alors en temps universel.
  const alone = own?.parts && utc != null && !v.RRULE && !v['RECURRENCE-ID'] && !v.lists.RDATE.length;
  if (alone) zone = 'Etc/UTC';
  const alerts = alertsOf(v.alarms), people = peopleIn(v), online = ONLINE.map((k) => v[k]?.value.trim()).find((u) => /^https:\/\//i.test(u || '')), status = v.STATUS?.value.trim().toUpperCase();
  return {
    '@type': 'Event', id, uid: v.UID?.value.trim() || '', calendarIds: { [calId]: true },
    title: v.SUMMARY ? unesc(v.SUMMARY.value) : '', description: v.DESCRIPTION ? unesc(v.DESCRIPTION.value) : '',
    locations: v.LOCATION?.value ? { l1: { '@type': 'Location', name: unesc(v.LOCATION.value) } } : null,
    start: alone ? new Date(utc).toISOString().slice(0, 19) : s.local, timeZone: s.date ? null : zone, showWithoutTime: s.date, duration: durationOf(span, s.date), ...(utc != null ? { utcStart: new Date(utc).toISOString() } : {}),
    ...(alerts ? { alerts } : {}), ...(people ? { participants: people } : {}), ...(online ? { virtualLocations: { v1: { '@type': 'VirtualLocation', uri: online } } } : {}),
    ...(status === 'CANCELLED' ? { status: 'cancelled' } : status === 'TENTATIVE' ? { status: 'tentative' } : {}), ...(Number(v.SEQUENCE?.value) ? { sequence: Number(v.SEQUENCE.value) } : {}),
  };
}
// Une date d'une série, à l'heure murale de son premier événement : c'est ainsi que JSCalendar la nomme.
function keyIn(value, raw, base, zones) {
  const s = parseStamp(value);
  if (!s) return '';
  if (base.showWithoutTime || s.date) return s.local.slice(0, 11) + (base.showWithoutTime ? '00:00:00' : base.start.slice(11));
  const ms = s.utc ? asUtcMs(s.local) : wallToUtc(s.local, zoneOf(icsParam(raw, 'TZID'), zones));
  return ms != null && base.timeZone ? utcToWall(ms, base.timeZone) : s.local;
}
// Tous les événements d'un fichier : un seul d'ordinaire ; plusieurs quand le serveur a déplié une série. Une série qu'il n'a pas
// dépliée n'en fait qu'un, avec sa règle et ses exceptions.
export const icsToJs = (text, id, calId) => eventsFrom(eventsIn(text), id, calId);
// Un agenda entier, tel qu'on le télécharge : à chaque numéro son événement, ou sa série avec ses exceptions.
export function feedToJs(text, calId) {
  const { zones, list } = eventsIn(text), by = new Map(), seen = new Set();
  list.slice(0, 20000).forEach((v, i) => { const uid = v.UID?.value.trim() || 'sans-' + i; (by.get(uid) || by.set(uid, []).get(uid)).push(v); });
  return [...by].flatMap(([uid, vs]) => eventsFrom({ zones, list: vs }, `${calId}-${crypto.createHash('sha1').update(uid).digest('hex').slice(0, 16)}`, calId)).map((e) => {
    // Un fichier mal fait répète un numéro : chacun garde quand même le sien.
    let id = e.id;
    for (let n = 2; seen.has(id); n++) id = `${e.id}.${n}`;
    seen.add(id);
    return id === e.id ? e : { ...e, id };
  });
}
function eventsFrom({ zones, list }, id, calId) {
  const first = list.find((v) => !v['RECURRENCE-ID'] && (v.RRULE || v.lists.RDATE.length));
  if (!first) {
    return list.map((v) => { const rid = v['RECURRENCE-ID']?.value.trim() || ''; return { ...oneEvent(v, zones, rid ? `${id}~${rid}` : id, calId), ...(rid ? { recurrenceId: rid, baseEventId: id } : {}) }; });
  }
  const base = oneEvent(first, zones, id, calId), over = {}, rule = first.RRULE ? ruleOf(first.RRULE.value, base.timeZone, base.start) : null;
  if (first.RRULE) base.recurrenceRules = [rule || { '@type': 'RecurrenceRule', frequency: (/FREQ=(\w+)/i.exec(first.RRULE.value) || [])[1]?.toLowerCase() || 'daily', unreadable: true }];
  for (const p of first.lists.RDATE) for (const x of p.value.split(',')) { const k = keyIn(x, p.raw, base, zones); if (k) over[k] = {}; }
  for (const p of first.lists.EXDATE) for (const x of p.value.split(',')) { const k = keyIn(x, p.raw, base, zones); if (k) over[k] = { excluded: true }; }
  for (const v of list) {
    const rid = v['RECURRENCE-ID'], k = rid && v !== first ? keyIn(rid.value, rid.raw, base, zones) : '';
    if (!k) continue;
    const one = oneEvent(v, zones, id, calId), patch = {};
    for (const x of ['title', 'description', 'locations', 'timeZone', 'showWithoutTime', 'duration', 'status', 'alerts']) if (JSON.stringify(one[x] ?? null) !== JSON.stringify(base[x] ?? null)) patch[x] = one[x] ?? null;
    if (one.start !== k) patch.start = one.start;
    over[k] = patch;
  }
  if (Object.keys(over).length) base.recurrenceOverrides = over;
  return [base];
}
// Réécrit l'événement en gardant tout ce que Harfang ne gère pas : fuseaux, catégories, rappels par courriel… (voir icswrite.js)
export function jsToIcs(js, previous = '') {
  // Une invitation est rangée telle qu'elle est écrite : fuseaux, répétitions et exceptions compris.
  if (js.icalendar && !previous) {
    const { uid, lines } = bareEvent(js.icalendar), id = uid || crypto.randomUUID();
    if (!uid) lines.splice(lines.findIndex((l) => /^BEGIN:VEVENT/i.test(l)) + 1, 0, 'UID:' + id);
    if (!lines.some((l) => /^DTSTAMP[:;]/i.test(l))) lines.splice(lines.findIndex((l) => /^BEGIN:VEVENT/i.test(l)) + 1, 0, 'DTSTAMP:' + stampIcs(Date.now()));
    return { uid: id, text: calendarText(lines) };
  }
  const uid = (/^UID(?:;[^:]*)?:(.*)$/im.exec(previous.replace(/\r?\n[ \t]/g, '')) || [])[1]?.trim() || (/^[\w.@-]{1,200}$/.test(js.uid || '') ? js.uid : crypto.randomUUID());
  const was = previous ? icsToJs(previous, '', '')[0] : null, zones = zonesIn(unfold(previous));
  // Ce qui entoure l'événement (fuseaux), et chaque VEVENT : ses propriétés, et ses sous-éléments (alarmes).
  const around = [], blocks = [];
  let cur = null, depth = 0;
  for (const l of unfold(previous)) {
    if (/^BEGIN:VEVENT/i.test(l)) { cur = { own: [], inner: [] }; depth = 0; continue; }
    if (/^END:VEVENT/i.test(l)) { if (cur) blocks.push(cur); cur = null; continue; }
    if (!cur) { if (!/^(BEGIN|END):VCALENDAR|^(VERSION|PRODID|METHOD)[:;]/i.test(l)) around.push(l); continue; }
    if (/^BEGIN:/i.test(l)) depth++;
    (depth ? cur.inner : cur.own).push(l);
    if (/^END:/i.test(l)) depth--;
  }
  const ridOf = (b) => b.own.map(parseLine).find((q) => q?.key === 'RECURRENCE-ID'), main = blocks.find((b) => !ridOf(b)) || blocks[0] || null;
  const exceptions = new Map(was ? blocks.filter((b) => b !== main && ridOf(b)).map((b) => { const q = ridOf(b); return [keyIn(q.value, q.raw, was, zones), b]; }) : []);
  const { tzid, zone, events } = calendarLines(js, { uid, was, main, exceptions });
  // Le fuseau d'une série est décrit, s'il ne l'est pas déjà.
  const told = around.some((l) => /^TZID[:;]/i.test(l) && l.split(':').slice(1).join(':').trim() === tzid);
  return { uid, text: calendarText([...(told ? [] : zone), ...around, ...events]) };
}

// ----- tâches (VTODO ↔ tâche JSCalendar, comme JMAP Tasks les décrit) -----
const PROGRESS = { 'NEEDS-ACTION': 'needs-action', 'IN-PROCESS': 'in-process', COMPLETED: 'completed', CANCELLED: 'cancelled', FAILED: 'failed' };
const STATUS = { 'needs-action': 'NEEDS-ACTION', 'in-process': 'IN-PROCESS', completed: 'COMPLETED', cancelled: 'CANCELLED', failed: 'CANCELLED' };
// Les VTODO d'un fichier : leurs propriétés, leurs rappels, leurs liens (sous-tâche de…).
function todosIn(text) {
  const lines = unfold(text), zones = zonesIn(lines), out = [];
  let cur = null, depth = 0, alarm = null;
  for (const line of lines) {
    if (!cur) { if (/^BEGIN:VTODO\s*$/i.test(line)) { cur = { alarms: [], related: [] }; depth = 0; alarm = null; } continue; }
    if (/^BEGIN:/i.test(line)) { depth++; if (/^BEGIN:VALARM/i.test(line)) alarm = {}; continue; }
    if (!depth && /^END:VTODO/i.test(line)) { out.push(cur); cur = null; continue; }
    if (/^END:/i.test(line)) { depth = Math.max(0, depth - 1); if (alarm && /^END:VALARM/i.test(line)) { cur.alarms.push(alarm); alarm = null; } continue; }
    const p = parseLine(line);
    if (!p) continue;
    if (alarm) { alarm[p.key] = p; continue; }
    if (depth) continue;
    if (p.key === 'RELATED-TO') { if (cur.related.length < 50) cur.related.push(p); } else cur[p.key] = p;
  }
  return { zones, list: out };
}
// Une échéance ou un début : son heure murale, son fuseau (null : la même partout), et s'il ne dit qu'un jour.
function whenIn(p, zones) {
  const s = p && parseStamp(p.value);
  if (!s) return null;
  if (s.date) return { local: s.local, zone: null, date: true };
  if (s.utc) return { local: s.local, zone: 'Etc/UTC', date: false };
  const tzid = icsParam(p.raw, 'TZID'), z = tzid ? zoneOf(tzid, zones) : null;
  if (!z) return { local: s.local, zone: null, date: false };
  if (z.name) return { local: s.local, zone: z.name, date: false };
  // Un fuseau que seul le fichier décrit : ramené à l'heure universelle.
  const ms = wallToUtc(s.local, z);
  return ms == null ? { local: s.local, zone: null, date: false } : { local: new Date(ms).toISOString().slice(0, 19), zone: 'Etc/UTC', date: false };
}
const instantOf = (p) => { const s = p && parseStamp(p.value); return s ? new Date(asUtcMs(s.local)).toISOString() : null; };
export function todoToJs(text, id, listId) {
  const { zones, list } = todosIn(text), v = list.find((x) => !x['RECURRENCE-ID']) || list[0];
  if (!v) return null;
  let due = whenIn(v.DUE, zones);
  const start = whenIn(v.DTSTART, zones);
  // Un début et une durée : l'échéance s'en déduit.
  if (!due && start && v.DURATION) { const ms = durationMs(v.DURATION.value.trim()); if (ms > 0) due = { ...start, local: new Date(asUtcMs(start.local) + ms).toISOString().slice(0, 19) }; }
  // Le début et l'échéance se disent dans un seul fuseau : celui de l'échéance.
  const lead = due || start, dateOnly = !!lead?.date, zone = lead && !dateOnly ? lead.zone : null;
  const at = (w) => {
    if (dateOnly || w.date) return w.local.slice(0, 10) + 'T00:00:00';
    if (!zone || !w.zone || w.zone === zone) return w.local;
    const ms = wallToUtc(w.local, { name: w.zone });
    return ms == null ? w.local : utcToWall(ms, zone);
  };
  const status = String(v.STATUS?.value || '').trim().toUpperCase(), done = v.COMPLETED && parseStamp(v.COMPLETED.value);
  const progress = PROGRESS[status] || (done ? 'completed' : 'needs-action');
  const pct = v['PERCENT-COMPLETE'] ? Math.round(Number(v['PERCENT-COMPLETE'].value)) : NaN, prio = Number(v.PRIORITY?.value);
  const rule = v.RRULE ? ruleOf(v.RRULE.value, zone, (start || due)?.local) || { '@type': 'RecurrenceRule', frequency: (/FREQ=(\w+)/i.exec(v.RRULE.value) || [])[1]?.toLowerCase() || 'daily', unreadable: true } : null;
  const alerts = alertsOf(v.alarms), parents = v.related.filter((p) => /^(|PARENT)$/i.test(icsParam(p.raw, 'RELTYPE'))).map((p) => unesc(p.value).trim()).filter(Boolean);
  const created = instantOf(v.CREATED), updated = instantOf(v['LAST-MODIFIED']);
  return {
    '@type': 'Task', id, uid: v.UID?.value.trim() || '', taskListIds: { [listId]: true },
    title: v.SUMMARY ? unesc(v.SUMMARY.value) : '', description: v.DESCRIPTION ? unesc(v.DESCRIPTION.value) : '',
    ...(due ? { due: at(due) } : {}), ...(start ? { start: at(start) } : {}), timeZone: zone, showWithoutTime: dateOnly,
    progress, ...(progress === 'completed' && done ? { progressUpdated: instantOf(v.COMPLETED) } : {}),
    ...(pct >= 0 && pct <= 100 ? { percentComplete: pct } : {}), ...(prio >= 1 && prio <= 9 ? { priority: prio } : {}),
    ...(rule ? { recurrenceRules: [rule] } : {}), ...(alerts ? { alerts } : {}),
    ...(parents.length ? { relatedTo: Object.fromEntries(parents.map((u) => [u, { '@type': 'Relation', relation: { parent: true } }])) } : {}),
    ...(created ? { created } : {}), ...(updated ? { updated } : {}),
  };
}
// Réécrit la tâche en gardant ce que Harfang ne gère pas : rappels, répétition, sous-tâches, catégories, exceptions d'une série… Une
// ligne dont la valeur n'a pas changé est reprise telle quelle, avec ses paramètres (son fuseau, par exemple).
const MINE = new Set(['UID', 'DTSTAMP', 'LAST-MODIFIED', 'SUMMARY', 'DESCRIPTION', 'DUE', 'DTSTART', 'DURATION', 'STATUS', 'COMPLETED', 'PERCENT-COMPLETE', 'PRIORITY', 'RRULE']);
export function jsToTodo(js, previous = '') {
  const was = previous ? todoToJs(previous, '', '') : null, now = stampIcs(Date.now()), around = [], blocks = [];
  let cur = null, depth = 0;
  for (const l of unfold(previous)) {
    if (!cur) {
      if (/^BEGIN:VTODO\s*$/i.test(l)) { cur = { own: [], inner: [], all: [l] }; depth = 0; } else if (!/^(BEGIN|END):VCALENDAR|^(VERSION|PRODID|METHOD|CALSCALE)[:;]/i.test(l)) around.push(l);
      continue;
    }
    cur.all.push(l);
    if (!depth && /^END:VTODO/i.test(l)) { blocks.push(cur); cur = null; continue; }
    if (/^BEGIN:/i.test(l)) depth++;
    (depth ? cur.inner : cur.own).push(l);
    if (/^END:/i.test(l)) depth = Math.max(0, depth - 1);
  }
  const main = blocks.find((b) => !b.own.some((x) => /^RECURRENCE-ID[:;]/i.test(x))) || blocks[0] || null, others = blocks.filter((b) => b !== main).flatMap((b) => b.all);
  const own = main ? main.own : [], line = (key) => own.find((l) => parseLine(l)?.key === key) || null;
  const same = (k) => !!was && JSON.stringify(js[k] ?? null) === JSON.stringify(was[k] ?? null);
  const uid = was?.uid || (/^[\w.@:-]{1,200}$/.test(js.uid || '') ? js.uid : crypto.randomUUID());
  const out = [line('UID') || 'UID:' + uid, 'DTSTAMP:' + now, 'LAST-MODIFIED:' + now, ...(was ? [] : ['CREATED:' + now])];
  const text = (key, k) => (same(k) ? line(key) : js[k] ? `${key}:${esc(js[k])}` : null);
  out.push(text('SUMMARY', 'title'), text('DESCRIPTION', 'description'));
  // Le moment : inchangé, sa ligne reste ; sinon il s'écrit à neuf, dans le fuseau de la tâche.
  const timeSame = same('timeZone') && same('showWithoutTime'), utc = /^(?:etc\/)?utc$/i.test(js.timeZone || '');
  const point = (key, v) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
    const day = v.slice(0, 10).replace(/-/g, '');
    if (js.showWithoutTime) return `${key};VALUE=DATE:${day}`;
    const stamp = day + 'T' + (v.slice(11, 19) || '00:00:00').padEnd(8, ':00').replace(/:/g, '');
    return !js.timeZone ? `${key}:${stamp}` : utc ? `${key}:${stamp}Z` : `${key};TZID=${js.timeZone}:${stamp}`;
  };
  // Un début après l'échéance n'est pas permis : on ne le garde pas.
  const start = js.start && js.due && String(js.start).slice(0, 19) > String(js.due).slice(0, 19) ? null : js.start;
  const dueSame = timeSame && same('due'), startSame = timeSame && same('start') && start === js.start;
  out.push(...(dueSame ? [line('DUE'), line('DURATION')] : [point('DUE', js.due)]), startSame ? line('DTSTART') : point('DTSTART', start));
  // Fait ou non : son état, le moment où ce fut fait, et l'avancement.
  if (same('progress') && same('percentComplete')) out.push(line('STATUS'), line('COMPLETED'), line('PERCENT-COMPLETE'));
  else {
    const progress = js.progress || 'needs-action';
    out.push('STATUS:' + (STATUS[progress] || 'NEEDS-ACTION'));
    if (progress === 'completed') out.push('COMPLETED:' + stampIcs(Date.parse(js.progressUpdated) || Date.now()), 'PERCENT-COMPLETE:100');
    else if (js.percentComplete > 0 && js.percentComplete < 100) out.push('PERCENT-COMPLETE:' + Math.round(js.percentComplete));
  }
  out.push(same('priority') ? line('PRIORITY') : js.priority >= 1 && js.priority <= 9 ? 'PRIORITY:' + Math.round(js.priority) : null);
  // La répétition : inchangée, sa ligne reste (même illisible ici) ; sinon elle s'écrit à neuf, ou s'en va.
  const rules = (js.recurrenceRules || []).filter((r) => r?.frequency && !r.unreadable), toUtc = js.timeZone && !js.showWithoutTime ? (l) => wallToUtc(l, zoneOf(js.timeZone)) ?? asUtcMs(l) : null;
  // (Une règle qui dit aussi l'heure, « BYHOUR=9 », s'écrit à neuf quand l'heure change.)
  const hourly = /[;:]BY(?:HOUR|MINUTE|SECOND)=/i.test(line('RRULE') || '') && rules.length && !(dueSame && startSame);
  out.push(same('recurrenceRules') && !hourly ? line('RRULE') : rules.length ? 'RRULE:' + ruleText(rules[0], toUtc, !!js.showWithoutTime) : null);
  // Les rappels : inchangés, leurs lignes restent ; sinon ils s'écrivent à neuf, et ceux qui partent par courriel restent.
  const inner = main ? main.inner : [];
  out.push(...own.filter((l) => { const p = parseLine(l); return p && !MINE.has(p.key); }), ...(same('alerts') ? inner : [...otherAlarms(inner), ...alarmLines(js.alerts, js.title)]));
  // Le fuseau d'une heure écrite à neuf est décrit, s'il ne l'est pas déjà.
  const tz = !js.showWithoutTime && js.timeZone && !utc && (!dueSame || !startSame) ? js.timeZone : null;
  const told = !tz || around.some((l) => /^TZID[:;]/i.test(l) && l.slice(l.indexOf(':') + 1).trim() === tz);
  return { uid, text: calendarText([...(told ? [] : zoneLines(tz, Date.parse(js.due || js.start || '') || Date.now())), ...around, 'BEGIN:VTODO', ...out.filter(Boolean), 'END:VTODO', ...others]) };
}

// ---------- WebDAV ----------
class DavError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
// Même site, ou, en HTTPS, un serveur du même domaine (iCloud renvoie ainsi vers « pNN-contacts.icloud.com »).
const site = (h) => h.split('.').slice(-2).join('.');
const near = (from, next) => next.origin === from.origin || (next.protocol === 'https:' && site(next.hostname) === site(from.hostname));
export function createDav({ cardUrl, calUrl, user, pass, token = null, authorization = null, insecure }) {
  // « token » : de quoi lire le jeton OAuth du moment (Google), présenté à la place du mot de passe. « authorization » : l'en-tête
  // entier, celui que le serveur JMAP accepte déjà (les tâches d'un serveur JMAP qui ne les offre pas, voir lib/taches.js).
  const basic = 'Basic ' + Buffer.from(`${user}:${pass}`, 'utf8').toString('base64'), authz = () => (authorization ? authorization() : token ? 'Bearer ' + token() : basic);
  void insecure;
  // Où mènent les adresses que le serveur donne : jamais au réseau de la maison, s'il n'y est pas lui-même (voir voisins.js).
  const homes = [cardUrl, calUrl].filter(Boolean).map((u) => new URL(u).hostname), fine = new Set(homes);
  async function lawful(url) {
    const host = new URL(url).hostname;
    if (fine.has(host)) return;
    if (!(await Promise.all(homes.map((x) => follows(x, host)))).includes(true)) throw new DavError(502, 'Le serveur de contacts et d’agenda renvoie vers une adresse interne');
    fine.add(host);
  }
  async function req(method, url, { body, depth, type, etag, create } = {}, hops = 0) {
    let r;
    await lawful(url);
    try {
      r = await fetch(url, { method, body, redirect: 'manual', signal: AbortSignal.timeout(30000), headers: {
        Authorization: authz(), ...(depth != null ? { Depth: String(depth) } : {}), ...(body != null ? { 'Content-Type': type || 'application/xml; charset=utf-8' } : {}),
        ...(etag ? { 'If-Match': etag } : {}), ...(create ? { 'If-None-Match': '*' } : {}) } });
    } catch (e) { throw new DavError(502, 'Serveur de contacts et d’agenda injoignable : ' + (e.cause?.code || e.message)); }
    // Une redirection ferait perdre l'autorisation : on la suit nous-mêmes, mais les identifiants ne sont
    // présentés qu'au même site ou, en HTTPS, à un serveur du même domaine (iCloud renvoie ainsi vers
    // « pNN-contacts.icloud.com »). Jamais vers un domaine étranger.
    if (r.status >= 301 && r.status <= 308 && r.headers.get('location') && hops < 5) {
      const from = new URL(url), next = new URL(r.headers.get('location'), url);
      if (near(from, next)) return req(method, next.href, { body, depth, type, etag, create }, hops + 1);
      throw new DavError(502, 'Le serveur de contacts et d’agenda renvoie vers un autre domaine : indiquez son adresse définitive');
    }
    if (r.status === 403 && /^(?:PUT|DELETE)$/.test(method)) throw new DavError(403, 'Ce calendrier ou ce carnet est en lecture seule');
    // Google refuse d'ordinaire le mot de passe d'application à son agenda : son adresse secrète au format iCal, elle, se lit sans.
    // Avec un jeton : la personne n'a pas permis l'accès, ou l'a retiré depuis (ou l'API n'est pas offerte par le projet de l'administrateur).
    if ((r.status === 401 || r.status === 403) && token) throw new DavError(401, 'Le fournisseur refuse l’accès à cet agenda ou à ces contacts : reconnectez le compte (Régler le compte → Se reconnecter) en le permettant.');
    if (r.status === 401 || r.status === 403) throw new DavError(401, /(^|\.)google(usercontent|apis)?\.com$/i.test(new URL(url).hostname) ? 'Google refuse ces identifiants pour son agenda ou ses contacts. Pour voir votre Google Agenda ici, abonnez-vous plutôt à son « Adresse secrète au format iCal » (Agenda → Agendas abonnés).' : 'Le serveur de contacts et d’agenda refuse ces identifiants');
    return r;
  }
  const propfind = async (url, props, depth = 0) => {
    const r = await req('PROPFIND', url, { depth, body: `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="urn:ietf:params:xml:ns:carddav" xmlns:i="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>` });
    if (r.status !== 207) throw new DavError(502, 'Réponse inattendue du serveur de contacts et d’agenda (' + r.status + ')');
    return textOf(await r.arrayBuffer());
  };
  // Les adresses que le serveur donne dans ses réponses (la personne, son dossier, ses carnets) : les identifiants leur seront présentés,
  // elles restent donc chez lui, comme ses redirections. Une adresse étrangère n'est pas suivie.
  const abs = (base, href) => {
    const from = new URL(base), next = new URL(href, base);
    if (!near(from, next)) throw new DavError(502, 'Le serveur de contacts et d’agenda renvoie vers un autre domaine : indiquez son adresse définitive');
    return next.href;
  };
  // Du point d'entrée aux collections : la personne, son dossier d'origine, puis ses carnets ou calendriers.
  // La liste lue est gardée dix minutes ; qui la demande pour elle-même (un calendrier vient peut-être d'être créé ailleurs) ne s'en
  // contente pas si longtemps : le chemin étant connu, un seul appel suffit.
  const found = {}, KEPT = 10 * 60e3, LISTED = 60e3, WHAT = '<d:resourcetype/><d:displayname/><i:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/>';
  async function collections(kind, max = KEPT) {
    const had = found[kind], age = had ? Date.now() - had.at : Infinity;
    if (age < max) return had.list;
    // Les calendriers et les listes de tâches sont au même endroit : ce que l'un a trouvé sert à l'autre.
    const near = had || (kind !== 'card' && found[kind === 'task' ? 'cal' : 'task']);
    if (near) {
      const again = await propfind(near.home, WHAT, 1).catch(() => null), list = again && listed(kind, near.home, again);
      // Aucune liste de tâches, c'est possible (Google n'en a pas) : inutile de tout rechercher.
      if (list?.length || (list && kind === 'task')) return list;
      if (!again && had && age < KEPT) return had.list;
    }
    const base = kind === 'card' ? cardUrl : calUrl, homeProp = kind === 'card' ? 'addressbook-home-set' : 'calendar-home-set';
    let start = base;
    const wk = await req('PROPFIND', abs(base, `/.well-known/${kind === 'card' ? 'carddav' : 'caldav'}`), { depth: 0, body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>' }).catch(() => null);
    if (wk?.status === 207) start = wk.url || base;
    let xml = wk?.status === 207 ? await wk.text() : await propfind(base, '<d:current-user-principal/>');
    const principal = tag(xml, 'current-user-principal') && hrefOf(tag(xml, 'current-user-principal'));
    const pUrl = principal ? abs(start, principal) : start;
    xml = await propfind(pUrl, `<${kind === 'card' ? 'a' : 'c'}:${homeProp}/>`);
    const home = tag(xml, homeProp) && hrefOf(tag(xml, homeProp));
    const hUrl = home ? abs(pUrl, home) : pUrl;
    return listed(kind, hUrl, await propfind(hUrl, WHAT, 1));
  }
  function listed(kind, hUrl, xml) {
    const type = kind === 'card' ? 'addressbook' : 'calendar';
    // Ce qu'un calendrier accepte : rien de dit, il accepte tout.
    const comps = (r) => [...r.matchAll(/<(?:[\w-]+:)?comp\s[^>]*?\bname\s*=\s*"([^"]+)"/gi)].map((m) => m[1].toUpperCase());
    const fits = (r) => kind === 'card' || (kind === 'task' ? !comps(r).length || comps(r).includes('VTODO') : !/<[^>]*comp[^>]*name="VTODO"/i.test(r) || /name="VEVENT"/i.test(r));
    // Peut-on y écrire ? Un serveur qui ne le dit pas laisse faire.
    const locked = (r) => { const p = tag(r, 'current-user-privilege-set'); return !!p && !/<(?:[\w-]+:)?(?:all|write|write-content|bind)\s*\/?>/i.test(p); };
    const list = responses(xml).filter((r) => has(tag(r, 'resourcetype') || '', type) && fits(r) && (() => { try { return !!abs(hUrl, hrefOf(r)); } catch { return false; } })())
      .map((r) => { const url = abs(hUrl, hrefOf(r)); const name = tag(r, 'displayname'); const color = tag(r, 'calendar-color'); return { id: b64(new URL(url).pathname), url, name: name ? xmlText(name).trim() : decodeURIComponent(url.replace(/\/$/, '').split('/').pop()), color: color ? xmlText(color).trim().slice(0, 7) : null, locked: locked(r), only: kind === 'task' && comps(r).length > 0 && !comps(r).includes('VEVENT') }; });
    // Les listes qui ne gardent que des tâches (des rappels) passent avant les calendriers qui en acceptent aussi : une tâche nouvelle
    // va dans la première.
    if (kind === 'task') list.sort((a, b) => b.only - a.only);
    found[kind] = { at: Date.now(), home: hUrl, list };
    return list;
  }
  const origin = (kind) => new URL(kind === 'card' ? cardUrl : calUrl).origin;
  async function report(col, body) {
    const r = await req('REPORT', col.url, { depth: 1, body });
    if (r.status !== 207) throw new DavError(502, 'Réponse inattendue du serveur de contacts et d’agenda (' + r.status + ')');
    return responses(textOf(await r.arrayBuffer()));
  }
  const resource = (kind, id) => { const path = unb64(String(id).split('~')[0]); if (!path.startsWith('/')) throw new DavError(404, 'Élément introuvable'); return origin(kind) + path; };
  async function put(kind, cols, js, id, convert) {
    let url, previous = '', etag = null;
    if (id) {
      url = resource(kind, id);
      const r = await req('GET', url);
      if (r.status !== 200) throw new DavError(404, 'Élément introuvable');
      previous = textOf(await r.arrayBuffer()); etag = r.headers.get('etag');
    }
    const { uid, text } = convert(js, previous);
    if (!id) {
      const want = Object.keys(js[{ card: 'addressBookIds', cal: 'calendarIds', task: 'taskListIds' }[kind]] || {})[0];
      const col = cols.find((c) => c.id === want) || cols.find((c) => !c.locked) || cols[0];
      if (!col) throw new DavError(404, kind === 'card' ? 'Aucun carnet d’adresses sur le serveur' : kind === 'task' ? 'Aucune liste de tâches sur le serveur' : 'Aucun calendrier sur le serveur');
      url = col.url.replace(/\/?$/, '/') + encodeURIComponent(uid.replace(/^urn:uuid:/i, '')) + (kind === 'card' ? '.vcf' : '.ics');
    }
    const r = await req('PUT', url, { body: text, type: kind === 'card' ? 'text/vcard; charset=utf-8' : 'text/calendar; charset=utf-8', etag, create: !id });
    if (r.status === 412 && !id) throw new DavError(409, 'Cet élément existe déjà');
    if (r.status >= 300) throw new DavError(r.status === 412 ? 409 : 502, r.status === 412 ? 'Cet élément a été modifié ailleurs entre-temps : rechargez et recommencez' : 'Enregistrement refusé (' + r.status + ')');
    return b64(new URL(url).pathname);
  }
  // Une retouche JMAP arrive champ par champ ; on l'applique sur la fiche ou l'événement existant.
  async function setAll(kind, a, toJs, convert, accountId) {
    const out = { accountId, created: {}, updated: {}, destroyed: [], notCreated: {}, notUpdated: {}, notDestroyed: {} };
    const cols = await collections(kind);
    const fail = (e) => ({ type: e.status === 404 ? 'notFound' : 'serverFail', description: e.message });
    for (const [cid, o] of Object.entries(a.create || {})) { try { out.created[cid] = { id: await put(kind, cols, o, null, convert) }; } catch (e) { out.notCreated[cid] = fail(e); } }
    for (const [id, patch] of Object.entries(a.update || {})) {
      try {
        if (String(id).includes('~')) throw new DavError(409, 'Une occurrence d’un événement récurrent se modifie dans votre application d’agenda');
        const got = await req('GET', resource(kind, id));
        if (got.status !== 200) throw new DavError(404, 'Élément introuvable');
        const r = { body: textOf(await got.arrayBuffer()) }, cur = toJs(r.body, id, '')[0] || {};
        // Une répétition que Harfang ne sait pas lire ne se récrit pas : elle y perdrait.
        if (kind !== 'card' && cur.recurrenceRules?.some((x) => x.unreadable) && 'recurrenceRules' in patch) throw new DavError(409, 'Cette répétition se modifie dans votre application d’agenda');
        const next = patched(cur, patch);
        // D'un calendrier (ou d'une liste) à l'autre : rangé là-bas, puis ôté d'ici. Si la seconde partie échoue, il est aux deux
        // endroits plutôt que nulle part.
        const field = { cal: 'calendarIds', task: 'taskListIds' }[kind];
        const want = field && patch[field] && cols.find((c) => patch[field][c.id]), home = want && cols.find((c) => resource(kind, id).startsWith(c.url.replace(/\/?$/, '/')));
        if (want && home && want.id !== home.id) {
          const text = convert(next, r.body).text, to = want.url.replace(/\/?$/, '/') + resource(kind, id).split('/').pop();
          const p = await req('PUT', to, { body: text, type: 'text/calendar; charset=utf-8', create: true });
          if (p.status >= 300) throw new DavError(p.status === 412 ? 409 : 502, p.status === 412 ? 'Cet élément existe déjà' : 'Enregistrement refusé (' + p.status + ')');
          await req('DELETE', resource(kind, id));
        } else await put(kind, cols, next, id, convert);
        out.updated[id] = null;
      } catch (e) { out.notUpdated[id] = fail(e); }
    }
    for (const id of a.destroy || []) {
      try {
        if (String(id).includes('~')) throw new DavError(409, 'Une occurrence d’un événement récurrent se supprime dans votre application d’agenda');
        const r = await req('DELETE', resource(kind, id));
        if (r.status >= 300 && r.status !== 404) throw new DavError(502, 'Suppression refusée (' + r.status + ')');
        out.destroyed.push(id);
      } catch (e) { out.notDestroyed[id] = fail(e); }
    }
    return out;
  }
  // Les fiches et événements lus récemment, pour répondre à « …/get » juste après « …/query ».
  const cache = { card: new Map(), cal: new Map(), task: new Map(), at: 0 };
  return {
    hasCards: !!cardUrl, hasCalendars: !!calUrl,
    // Les listes de tâches du serveur d'agenda (aucune chez Google).
    taskLists: () => (calUrl ? collections('task') : Promise.resolve([])),
    async call(name, a, accountId) {
      const base = { accountId, state: '0', notFound: [] };
      switch (name) {
        case 'AddressBook/get': return { ...base, list: (await collections('card', LISTED)).map((c, i) => ({ id: c.id, name: c.name, isDefault: i === 0, isSubscribed: true })) };
        case 'ContactCard/query': {
          // Le carnet vient d'un coup ; ses pages suivantes sortent de ce qu'on vient de lire.
          const position = Math.max(0, Number(a.position) || 0), limit = Math.max(1, Number(a.limit) || 1e9), later = position && Date.now() - cache.at < 120e3;
          if (!later) { cache.card.clear(); cache.at = 0; }
          for (const col of later ? [] : await collections('card')) {
            for (const r of await report(col, '<?xml version="1.0" encoding="utf-8"?><a:addressbook-query xmlns:d="DAV:" xmlns:a="urn:ietf:params:xml:ns:carddav"><d:prop><d:getetag/><a:address-data/></d:prop></a:addressbook-query>')) {
              const data = tag(r, 'address-data'), href = hrefOf(r);
              if (!data || !href) continue;
              const id = b64(new URL(href, col.url).pathname);
              cache.card.set(id, cardToJs(xmlText(data), id, col.id));
            }
          }
          if (!later) cache.at = Date.now();
          const ids = [...cache.card.values()].sort((x, y) => x.name.full.localeCompare(y.name.full)).map((c) => c.id);
          return { accountId, queryState: '0', canCalculateChanges: false, position, ids: ids.slice(position, position + limit), total: ids.length };
        }
        case 'ContactCard/get': {
          const props = a.properties ? new Set(['id', ...a.properties]) : null, ids = a.ids || [...cache.card.keys()];
          // Une fiche demandée seule (sa photo, par exemple) qui n'est plus dans ce qu'on vient de lire : on va la chercher.
          for (const id of (a.ids || []).filter((x) => !cache.card.has(x)).slice(0, 100)) {
            try { const r = await req('GET', resource('card', id)); if (r.status === 200) cache.card.set(id, cardToJs(textOf(await r.arrayBuffer()), id, '')); } catch { /* introuvable */ }
          }
          const list = ids.map((id) => cache.card.get(id)).filter(Boolean).map((c) => (props ? Object.fromEntries(Object.entries(c).filter(([k]) => props.has(k))) : c));
          return { ...base, list, notFound: ids.filter((id) => !cache.card.has(id)) };
        }
        case 'ContactCard/set': return setAll('card', a, (t, id, col) => [cardToJs(t, id, col)], jsToCard, accountId);
        case 'Calendar/get': return { ...base, list: (await collections('cal', LISTED)).map((c, i, all) => ({ id: c.id, name: c.name, color: c.color, isDefault: c === (all.find((x) => !x.locked) || all[0]), isVisible: true, isSubscribed: true, ...(c.locked ? { myRights: { mayReadItems: true, mayWriteAll: false } } : {}) })) };
        case 'CalendarEvent/query': {
          // Un événement précis, par son numéro, dans tous les calendriers.
          if (a.filter?.uid) {
            const uid = String(a.filter.uid), xml = uid.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), hits = new Map();
            for (const col of await collections('cal')) {
              const rows = await report(col, `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:prop-filter name="UID"><c:text-match collation="i;octet">${xml}</c:text-match></c:prop-filter></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`).catch(() => null);
              // Ce serveur ne sait pas chercher ainsi : là où Harfang l'aurait rangé.
              if (!rows) { const u = col.url.replace(/\/?$/, '/') + encodeURIComponent(uid) + '.ics', r = await req('GET', u).catch(() => null); if (r?.status === 200) hits.set(b64(new URL(u).pathname), [textOf(await r.arrayBuffer()), col.id]); continue; }
              for (const r of rows) { const data = tag(r, 'calendar-data'), href = hrefOf(r); if (data && href) hits.set(b64(new URL(href, col.url).pathname), [xmlText(data), col.id]); }
            }
            const ids = [];
            for (const [id, [text, col]] of hits) { const e = icsToJs(text, id, col)[0]; if (e?.uid === uid) { cache.cal.set(id, { ...e, readAt: Date.now() }); ids.push(id); } }
            return { accountId, queryState: '0', canCalculateChanges: false, position: 0, ids, total: ids.length };
          }
          const stamp = (v, d) => stampIcs(Date.parse(v) || d), fresh = new Map();
          const range = `<c:time-range start="${stamp(a.filter?.after, Date.now() - 31 * 86400e3)}" end="${stamp(a.filter?.before, Date.now() + 62 * 86400e3)}"/>`;
          for (const col of await collections('cal')) {
            const ask = (expand) => report(col, `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data>${expand ? range.replace('<c:time-range', '<c:expand').replace('/>', '/>') : ''}</c:calendar-data></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">${range}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`);
            // On demande au serveur de déplier les séries ; s'il ne sait pas, on se contente des événements de base.
            let rows;
            if (a.expandRecurrences === false) rows = await ask(false); else try { rows = await ask(true); } catch { rows = await ask(false); }
            for (const r of rows) {
              const data = tag(r, 'calendar-data'), href = hrefOf(r);
              if (!data || !href) continue;
              const id = b64(new URL(href, col.url).pathname);
              for (const e of icsToJs(xmlText(data), id, col.id)) fresh.set(e.id, { ...e, readAt: Date.now() });
            }
          }
          // Deux lectures à la fois (la page et les rappels) ne s'effacent pas l'une l'autre.
          for (const [id, e] of cache.cal) if (Date.now() - e.readAt > 120e3) cache.cal.delete(id);
          for (const [id, e] of fresh) cache.cal.set(id, e);
          const ids = [...fresh.keys()].slice(0, Number(a.limit) || 500);
          return { accountId, queryState: '0', canCalculateChanges: false, position: 0, ids, total: ids.length };
        }
        case 'CalendarEvent/get': {
          const list = [], notFound = [];
          for (const id of a.ids || [...cache.cal.keys()]) {
            // Une série se modifie d'après ce qui est gardé à l'instant, non d'après une lecture passée.
            let e = a.ids?.length === 1 && !String(id).includes('~') ? null : cache.cal.get(id);
            // Une série, que la recherche n'a rendue que dépliée : on la lit telle qu'elle est gardée.
            if (!e && !String(id).includes('~')) { const r = await req('GET', resource('cal', id)).catch(() => null); e = r?.status === 200 ? icsToJs(textOf(await r.arrayBuffer()), id, (await collections('cal')).find((c) => resource('cal', id).startsWith(c.url))?.id || '')[0] : null; }
            if (e) { const { readAt, ...plain } = e; list.push(plain); } else notFound.push(id);
          }
          return { ...base, list, notFound };
        }
        case 'CalendarEvent/set': return setAll('cal', a, icsToJs, jsToIcs, accountId);
        // ----- tâches -----
        case 'TaskList/get': return { ...base, list: (await collections('task', LISTED)).filter((c) => !a.ids || a.ids.includes(c.id)).map((c, i, all) => ({ id: c.id, name: c.name, color: c.color, sortOrder: i, isDefault: c === (all.find((x) => !x.locked) || all[0]), isVisible: true, isSubscribed: true, myRights: { mayReadItems: true, mayWrite: !c.locked, mayUpdatePrivate: !c.locked, mayShare: false, mayDelete: false } })) };
        case 'Task/query': {
          const f = a.filter || {}, want = Array.isArray(f.progress) ? new Set(f.progress) : null, open = !!want && [...want].every((x) => x === 'needs-action' || x === 'in-process'), fresh = new Map();
          for (const col of (await collections('task')).filter((c) => !f.inTaskList || c.id === f.inTaskList)) {
            const ask = (only) => report(col, `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VTODO">${only ? '<c:prop-filter name="COMPLETED"><c:is-not-defined/></c:prop-filter>' : ''}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`);
            // Ce qui reste à faire, si le serveur sait le trouver ; sinon tout, trié ici.
            let rows;
            if (open) try { rows = await ask(true); } catch (e) { if (e.status === 401) throw e; rows = await ask(false); } else rows = await ask(false);
            for (const r of rows) {
              const data = tag(r, 'calendar-data'), href = hrefOf(r);
              if (!data || !href) continue;
              const id = b64(new URL(href, col.url).pathname), x = todoToJs(xmlText(data), id, col.id);
              if (x) fresh.set(id, { ...x, readAt: Date.now() });
            }
          }
          for (const [id, x] of cache.task) if (Date.now() - x.readAt > 120e3) cache.task.delete(id);
          for (const [id, x] of fresh) cache.task.set(id, x);
          const words = String(f.text || '').toLowerCase().trim(), by = a.sort?.[0]?.property === 'updated' ? 'updated' : 'due', up = a.sort?.[0]?.isAscending !== false;
          const list = [...fresh.values()].filter((x) => (!want || want.has(x.progress)) && (!f.uid || x.uid === f.uid) && (!words || `${x.title}\n${x.description}`.toLowerCase().includes(words)))
            .sort((x, y) => { const p = x[by] || (up ? '9999' : ''), q = y[by] || (up ? '9999' : ''); return (p < q ? -1 : p > q ? 1 : x.title.localeCompare(y.title)) * (up ? 1 : -1); });
          const position = Math.max(0, Number(a.position) || 0), limit = Math.max(1, Math.min(5000, Number(a.limit) || 5000)), ids = list.map((x) => x.id);
          return { accountId, queryState: '0', canCalculateChanges: false, position, ids: ids.slice(position, position + limit), total: ids.length };
        }
        case 'Task/get': {
          const list = [], notFound = [], cols = a.ids?.some((id) => !cache.task.has(id)) ? await collections('task') : [];
          for (const id of a.ids || [...cache.task.keys()]) {
            let x = cache.task.get(id);
            if (!x) {
              try { const url = resource('task', id), r = await req('GET', url); x = r.status === 200 ? todoToJs(textOf(await r.arrayBuffer()), id, cols.find((c) => url.startsWith(c.url.replace(/\/?$/, '/')))?.id || '') : null; } catch (e) { if (e.status === 401) throw e; x = null; }
            }
            if (x) { const { readAt, ...plain } = x; list.push(plain); } else notFound.push(id);
          }
          return { ...base, list, notFound };
        }
        case 'Task/set': return setAll('task', a, (t, id, col) => [todoToJs(t, id, col)].filter(Boolean), jsToTodo, accountId);
        default: return null;
      }
    },
  };
}

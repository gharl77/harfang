// Contacts (CardDAV) et agenda (CalDAV) pour les comptes de courriel classiques. L'interface parle JMAP :
// ce module répond aux mêmes demandes, en convertissant vCard ↔ fiche JSContact et iCalendar ↔ événement
// JSCalendar, pour les champs dont Harfang se sert.
import crypto from 'node:crypto';
import { extra } from '../public/vcard.js';
import { bareEvent, durationMs, icsParam, icsStamp as parseStamp, unescText as unesc, unfold, wall as asUtcMs, wallToUtc, zoneOf, zonesIn } from '../public/ical.js';

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
const xmlText = (s) => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
// Lecture tolérante du XML WebDAV : les préfixes d'espaces de noms varient d'un serveur à l'autre.
const tag = (xml, name) => { const m = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml); return m ? m[1] : null; };
const has = (xml, name) => new RegExp(`<(?:[\\w-]+:)?${name}[\\s/>]`, 'i').test(xml);
const responses = (xml) => [...xml.matchAll(/<(?:[\w-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi)].map((m) => m[1]);
const hrefOf = (xml) => { const h = tag(xml, 'href'); return h ? xmlText(h).trim() : null; };

// ---------- texte vCard / iCalendar ----------
const esc = (v) => String(v).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function fold(line) {
  const out = [];
  let rest = Buffer.from(line, 'utf8');
  while (rest.length > 73) { let n = 73; while ((rest[n] & 0xc0) === 0x80) n--; out.push(rest.subarray(0, n).toString('utf8')); rest = rest.subarray(n); }
  out.push(rest.toString('utf8'));
  return out.join('\r\n ');
}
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
    else if (p.key === 'KIND' && /group/i.test(p.value)) c.kind = 'group';
    else Object.assign(c, extra(p.key, p.value, unesc(p.value), c)); // montré, jamais récrit
  }
  if (!c.name.full) c.name.full = n || Object.values(c.emails)[0]?.address || '';
  return c;
}
// Réécrit la fiche en gardant tout ce que Harfang ne gère pas (photo, adresses postales, etc.). Une ligne dont
// la valeur n'a pas changé est reprise telle quelle, avec ses étiquettes et ses paramètres ; si elle a changé,
// seule sa valeur est remplacée.
export function jsToCard(js, previous = '') {
  const mine = new Set(['FN', 'N', 'EMAIL', 'TEL', 'ORG', 'NOTE', 'VERSION', 'UID', 'REV', 'PRODID', 'BEGIN', 'END']);
  const old = unfold(previous).map((l) => ({ l, p: parseLine(l) })).filter((x) => x.p), was = previous ? cardToJs(previous, '', '') : null;
  const kept = old.filter((x) => !mine.has(x.p.key)).map((x) => x.l);
  const of = (key) => old.filter((x) => x.p.key === key && x.p.value);
  const head = (x) => x.l.slice(0, x.l.length - x.p.value.length);
  const uid = (/^UID(?:;[^:]*)?:(.*)$/im.exec(previous.replace(/\r?\n[ \t]/g, '')) || [])[1]?.trim() || crypto.randomUUID();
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
  const lines = ['BEGIN:VCARD', 'VERSION:' + version, 'PRODID:-//Harfang//FR', 'UID:' + uid, ...names,
    ...list('EMAIL', 'emails', 'e', 'address', version === '4.0' ? 'EMAIL' : 'EMAIL;TYPE=INTERNET'),
    ...list('TEL', 'phones', 'p', 'number', 'TEL', (x, v) => head(x) + (/VALUE=URI/.test(x.p.params) ? 'tel:' : '') + esc(v)),
    ...list('ORG', 'organizations', 'o', 'name', 'ORG', (x, v) => head(x) + [esc(v), ...x.p.value.split(/(?<!\\);/).slice(1)].join(';')),
    ...list('NOTE', 'notes', 'n', 'note', 'NOTE'),
    ...kept, 'REV:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'END:VCARD'];
  return { uid, text: lines.map(fold).join('\r\n') + '\r\n' };
}

// ---------- dates d'agenda ----------
const icsStamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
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
const alarmLines = (alerts, title) => Object.values(alerts || {}).flatMap((a) => { const tr = a?.trigger || {}; return tr.offset || tr.when ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title || 'Harfang'), tr.when ? 'TRIGGER;VALUE=DATE-TIME:' + icsStamp(Date.parse(tr.when)) : `TRIGGER${tr.relativeTo === 'end' ? ';RELATED=END' : ''}:${tr.offset}`, 'END:VALARM'] : []; });
// Tous les événements (VEVENT) d'un fichier : un seul d'ordinaire, plusieurs quand le serveur a déplié une série.
export function icsToJs(text, id, calId) {
  const out = [], lines = unfold(text), zones = zonesIn(lines);
  let cur = null, depth = 0, alarm = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) { cur = { alarms: [] }; depth = 0; alarm = null; continue; }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) { depth++; if (/^BEGIN:VALARM/i.test(line)) alarm = {}; continue; }
    if (/^END:VEVENT/i.test(line)) { out.push(cur); cur = null; continue; }
    if (/^END:/i.test(line)) { depth--; if (alarm && /^END:VALARM/i.test(line)) { cur.alarms.push(alarm); alarm = null; } continue; }
    if (alarm) { const p = parseLine(line); if (p) alarm[p.key] = p; }
    if (depth) continue; // le reste des sous-éléments
    const p = parseLine(line);
    if (p) cur[p.key] = p;
  }
  return out.map((v) => {
    const s = v.DTSTART && parseStamp(v.DTSTART.value);
    if (!s) return null;
    // L'instant de chaque borne, dans son propre fuseau : un vol part d'ici et arrive ailleurs.
    const instant = (p, x) => (x.utc ? asUtcMs(x.local) : wallToUtc(x.local, zoneOf(icsParam(p.raw, 'TZID'), zones)));
    const zone = s.utc ? 'Etc/UTC' : zoneOf(icsParam(v.DTSTART.raw, 'TZID'), zones)?.name || null;
    const e = v.DTEND && parseStamp(v.DTEND.value), utc = s.date ? null : instant(v.DTSTART, s), until = e && utc != null ? instant(v.DTEND, e) : null;
    const span = e ? (until != null ? until - utc : asUtcMs(e.local) - asUtcMs(s.local)) : v.DURATION ? durationMs(v.DURATION.value.trim()) : s.date ? 86400e3 : 0;
    const rid = v['RECURRENCE-ID']?.value.trim() || '', alerts = alertsOf(v.alarms);
    return {
      '@type': 'Event', id: rid ? `${id}~${rid}` : id, uid: v.UID?.value.trim() || '', calendarIds: { [calId]: true },
      title: v.SUMMARY ? unesc(v.SUMMARY.value) : '', description: v.DESCRIPTION ? unesc(v.DESCRIPTION.value) : '',
      locations: v.LOCATION?.value ? { l1: { '@type': 'Location', name: unesc(v.LOCATION.value) } } : null,
      start: s.local, timeZone: s.date ? null : zone, showWithoutTime: s.date, duration: durationOf(span, s.date), ...(utc != null ? { utcStart: new Date(utc).toISOString() } : {}),
      ...(v.RRULE ? { recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: (/FREQ=(\w+)/i.exec(v.RRULE.value) || [])[1]?.toLowerCase() || 'daily' }] } : {}), ...(rid ? { recurrenceId: rid } : {}), ...(alerts ? { alerts } : {}),
    };
  }).filter(Boolean);
}
// Réécrit l'événement en gardant tout ce que Harfang ne gère pas : invités, alarmes, fuseaux, catégories…
export function jsToIcs(js, previous = '') {
  // Une invitation est rangée telle qu'elle est écrite : fuseaux, répétitions et exceptions compris.
  if (js.icalendar && !previous) {
    const { uid, lines } = bareEvent(js.icalendar), id = uid || crypto.randomUUID();
    if (!uid) lines.splice(lines.findIndex((l) => /^BEGIN:VEVENT/i.test(l)) + 1, 0, 'UID:' + id);
    if (!lines.some((l) => /^DTSTAMP[:;]/i.test(l))) lines.splice(lines.findIndex((l) => /^BEGIN:VEVENT/i.test(l)) + 1, 0, 'DTSTAMP:' + icsStamp(Date.now()));
    return { uid: id, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Harfang//FR', ...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n' };
  }
  const uid = (/^UID(?:;[^:]*)?:(.*)$/im.exec(previous.replace(/\r?\n[ \t]/g, '')) || [])[1]?.trim() || crypto.randomUUID();
  const allDay = !!js.showWithoutTime, span = durationMs(js.duration) || (allDay ? 86400e3 : 3600e3);
  const was = previous ? icsToJs(previous, '', '')[0] : null;
  // Ce qui entoure l'événement (fuseaux), ses propriétés, et ses sous-éléments (alarmes).
  const around = [], own = [], inner = [];
  let inside = false, depth = 0;
  for (const l of unfold(previous)) {
    if (/^BEGIN:VEVENT/i.test(l)) { inside = true; continue; }
    if (/^END:VEVENT/i.test(l)) { inside = false; continue; }
    if (!inside) { if (!/^(BEGIN|END):VCALENDAR|^(VERSION|PRODID|METHOD)[:;]/i.test(l)) around.push(l); continue; }
    if (/^BEGIN:/i.test(l)) depth++;
    (depth ? inner : own).push(l);
    if (/^END:/i.test(l)) depth--;
  }
  const of = (...keys) => own.filter((l) => keys.includes(parseLine(l)?.key));
  // Les rappels changés sont réécrits ; ce qui n'en est pas (un envoi par courriel, par exemple) reste.
  const same = (x, y) => JSON.stringify(Object.values(x || {}).map((a) => a.trigger)) === JSON.stringify(Object.values(y || {}).map((a) => a.trigger));
  const others = (list) => {
    const out = [];
    let block = null;
    for (const l of list) {
      if (!block && /^BEGIN:VALARM/i.test(l)) { block = [l]; continue; }
      if (!block) { out.push(l); continue; }
      block.push(l);
      if (/^END:VALARM/i.test(l)) { if (block.some((x) => /^ACTION[:;].*EMAIL/i.test(x))) out.push(...block); block = null; }
    }
    return out;
  };
  const mine = ['UID', 'DTSTAMP', 'DTSTART', 'DTEND', 'DURATION', 'SUMMARY', 'DESCRIPTION', 'LOCATION', 'SEQUENCE', 'LAST-MODIFIED'];
  const place = (e) => Object.values(e?.locations || {})[0]?.name || '';
  const text = (key, value, before) => (was && value === before ? of(key) : value ? [key + ':' + esc(value)] : []);
  const seq = Number(of('SEQUENCE')[0]?.split(':').pop()) || 0;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Harfang//FR', ...around, 'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + icsStamp(Date.now()), ...(was ? ['SEQUENCE:' + (seq + 1)] : [])];
  const sameTime = was && was.start === js.start && was.duration === js.duration && was.showWithoutTime === allDay && (was.timeZone || null) === (js.timeZone || null);
  if (sameTime) lines.push(...of('DTSTART', 'DTEND', 'DURATION'));
  else if (allDay) {
    const a = asUtcMs(js.start);
    lines.push('DTSTART;VALUE=DATE:' + icsStamp(a).slice(0, 8), 'DTEND;VALUE=DATE:' + icsStamp(a + span).slice(0, 8));
  } else {
    // L'heure est écrite en temps universel : aucun fuseau à décrire, tous les logiciels la lisent pareil.
    const a = (js.timeZone && wallToUtc(js.start, zoneOf(js.timeZone))) ?? asUtcMs(js.start);
    lines.push('DTSTART:' + icsStamp(a), 'DTEND:' + icsStamp(a + span));
  }
  lines.push(...(was && (js.title || '') === was.title && of('SUMMARY').length ? of('SUMMARY') : ['SUMMARY:' + esc(js.title || '')]),
    ...text('DESCRIPTION', js.description || '', was?.description), ...text('LOCATION', place(js), place(was)),
    ...own.filter((l) => { const p = parseLine(l); return p && !mine.includes(p.key); }), ...(same(was?.alerts, js.alerts) ? inner : [...inner.length ? others(inner) : [], ...alarmLines(js.alerts, js.title)]));
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return { uid, text: lines.map(fold).join('\r\n') + '\r\n' };
}

// ---------- WebDAV ----------
class DavError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function createDav({ cardUrl, calUrl, user, pass, insecure }) {
  const authz = 'Basic ' + Buffer.from(`${user}:${pass}`, 'utf8').toString('base64');
  void insecure;
  async function req(method, url, { body, depth, type, etag, create } = {}, hops = 0) {
    let r;
    try {
      r = await fetch(url, { method, body, redirect: 'manual', signal: AbortSignal.timeout(30000), headers: {
        Authorization: authz, ...(depth != null ? { Depth: String(depth) } : {}), ...(body != null ? { 'Content-Type': type || 'application/xml; charset=utf-8' } : {}),
        ...(etag ? { 'If-Match': etag } : {}), ...(create ? { 'If-None-Match': '*' } : {}) } });
    } catch (e) { throw new DavError(502, 'Serveur de contacts et d’agenda injoignable : ' + (e.cause?.code || e.message)); }
    // Une redirection ferait perdre l'autorisation : on la suit nous-mêmes, mais les identifiants ne sont
    // présentés qu'au même site ou, en HTTPS, à un serveur du même domaine (iCloud renvoie ainsi vers
    // « pNN-contacts.icloud.com »). Jamais vers un domaine étranger.
    if (r.status >= 301 && r.status <= 308 && r.headers.get('location') && hops < 5) {
      const from = new URL(url), next = new URL(r.headers.get('location'), url);
      const site = (h) => h.split('.').slice(-2).join('.');
      if (next.origin === from.origin || (next.protocol === 'https:' && site(next.hostname) === site(from.hostname))) return req(method, next.href, { body, depth, type, etag, create }, hops + 1);
      throw new DavError(502, 'Le serveur de contacts et d’agenda renvoie vers un autre domaine : indiquez son adresse définitive');
    }
    if (r.status === 401 || r.status === 403) throw new DavError(401, 'Le serveur de contacts et d’agenda refuse ces identifiants');
    return r;
  }
  const propfind = async (url, props, depth = 0) => {
    const r = await req('PROPFIND', url, { depth, body: `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="urn:ietf:params:xml:ns:carddav" xmlns:i="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>` });
    if (r.status !== 207) throw new DavError(502, 'Réponse inattendue du serveur de contacts et d’agenda (' + r.status + ')');
    return r.text();
  };
  const abs = (base, href) => new URL(href, base).href;
  // Du point d'entrée aux collections : la personne, son dossier d'origine, puis ses carnets ou calendriers.
  const found = {};
  async function collections(kind) {
    if (found[kind] && Date.now() - found[kind].at < 10 * 60e3) return found[kind].list;
    const base = kind === 'card' ? cardUrl : calUrl, homeProp = kind === 'card' ? 'addressbook-home-set' : 'calendar-home-set', type = kind === 'card' ? 'addressbook' : 'calendar';
    let start = base;
    const wk = await req('PROPFIND', abs(base, `/.well-known/${kind === 'card' ? 'carddav' : 'caldav'}`), { depth: 0, body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>' }).catch(() => null);
    if (wk?.status === 207) start = wk.url || base;
    let xml = wk?.status === 207 ? await wk.text() : await propfind(base, '<d:current-user-principal/>');
    const principal = tag(xml, 'current-user-principal') && hrefOf(tag(xml, 'current-user-principal'));
    const pUrl = principal ? abs(start, principal) : start;
    xml = await propfind(pUrl, `<${kind === 'card' ? 'a' : 'c'}:${homeProp}/>`);
    const home = tag(xml, homeProp) && hrefOf(tag(xml, homeProp));
    const hUrl = home ? abs(pUrl, home) : pUrl;
    xml = await propfind(hUrl, '<d:resourcetype/><d:displayname/><i:calendar-color/><c:supported-calendar-component-set/>', 1);
    const list = responses(xml).filter((r) => has(tag(r, 'resourcetype') || '', type) && (kind === 'card' || !/<[^>]*comp[^>]*name="VTODO"/i.test(r) || /name="VEVENT"/i.test(r)))
      .map((r) => { const url = abs(hUrl, hrefOf(r)); const name = tag(r, 'displayname'); const color = tag(r, 'calendar-color'); return { id: b64(new URL(url).pathname), url, name: name ? xmlText(name).trim() : decodeURIComponent(url.replace(/\/$/, '').split('/').pop()), color: color ? xmlText(color).trim().slice(0, 7) : null }; });
    found[kind] = { at: Date.now(), list };
    return list;
  }
  const origin = (kind) => new URL(kind === 'card' ? cardUrl : calUrl).origin;
  async function report(col, body) {
    const r = await req('REPORT', col.url, { depth: 1, body });
    if (r.status !== 207) throw new DavError(502, 'Réponse inattendue du serveur de contacts et d’agenda (' + r.status + ')');
    return responses(await r.text());
  }
  const resource = (kind, id) => origin(kind) + unb64(String(id).split('~')[0]);
  async function put(kind, cols, js, id, convert) {
    let url, previous = '', etag = null;
    if (id) {
      url = resource(kind, id);
      const r = await req('GET', url);
      if (r.status !== 200) throw new DavError(404, 'Élément introuvable');
      previous = await r.text(); etag = r.headers.get('etag');
    }
    const { uid, text } = convert(js, previous);
    if (!id) {
      const want = Object.keys(js[kind === 'card' ? 'addressBookIds' : 'calendarIds'] || {})[0];
      const col = cols.find((c) => c.id === want) || cols[0];
      if (!col) throw new DavError(404, kind === 'card' ? 'Aucun carnet d’adresses sur le serveur' : 'Aucun calendrier sur le serveur');
      url = col.url.replace(/\/?$/, '/') + encodeURIComponent(uid) + (kind === 'card' ? '.vcf' : '.ics');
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
        const r = await req('GET', resource(kind, id));
        if (r.status !== 200) throw new DavError(404, 'Élément introuvable');
        const all = toJs(await r.text(), id, ''), cur = all[0] || {};
        // Une série a ses exceptions et ses règles : la retoucher ici les perdrait.
        if (kind === 'cal' && (all.length > 1 || cur.recurrenceRules)) throw new DavError(409, 'Une série d’événements se modifie dans votre application d’agenda');
        const next = { ...cur };
        for (const [k, v] of Object.entries(patch)) { if (v === null) delete next[k]; else next[k] = v; }
        await put(kind, cols, next, id, convert);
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
  const cache = { card: new Map(), cal: new Map(), at: 0 };
  return {
    hasCards: !!cardUrl, hasCalendars: !!calUrl,
    async call(name, a, accountId) {
      const base = { accountId, state: '0', notFound: [] };
      switch (name) {
        case 'AddressBook/get': return { ...base, list: (await collections('card')).map((c, i) => ({ id: c.id, name: c.name, isDefault: i === 0, isSubscribed: true })) };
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
          const props = a.properties ? new Set(['id', ...a.properties]) : null;
          const list = (a.ids || [...cache.card.keys()]).map((id) => cache.card.get(id)).filter(Boolean).map((c) => (props ? Object.fromEntries(Object.entries(c).filter(([k]) => props.has(k))) : c));
          return { ...base, list };
        }
        case 'ContactCard/set': return setAll('card', a, (t, id, col) => [cardToJs(t, id, col)], jsToCard, accountId);
        case 'Calendar/get': return { ...base, list: (await collections('cal')).map((c, i) => ({ id: c.id, name: c.name, color: c.color, isDefault: i === 0, isVisible: true, isSubscribed: true })) };
        case 'CalendarEvent/query': {
          cache.cal.clear();
          const stamp = (v, d) => icsStamp(Date.parse(v) || d);
          const range = `<c:time-range start="${stamp(a.filter?.after, Date.now() - 31 * 86400e3)}" end="${stamp(a.filter?.before, Date.now() + 62 * 86400e3)}"/>`;
          for (const col of await collections('cal')) {
            const ask = (expand) => report(col, `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data>${expand ? range.replace('<c:time-range', '<c:expand').replace('/>', '/>') : ''}</c:calendar-data></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">${range}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`);
            // On demande au serveur de déplier les séries ; s'il ne sait pas, on se contente des événements de base.
            let rows;
            try { rows = await ask(true); } catch { rows = await ask(false); }
            for (const r of rows) {
              const data = tag(r, 'calendar-data'), href = hrefOf(r);
              if (!data || !href) continue;
              const id = b64(new URL(href, col.url).pathname);
              for (const e of icsToJs(xmlText(data), id, col.id)) cache.cal.set(e.id, e);
            }
          }
          const ids = [...cache.cal.keys()].slice(0, Number(a.limit) || 500);
          return { accountId, queryState: '0', canCalculateChanges: false, position: 0, ids, total: ids.length };
        }
        case 'CalendarEvent/get': return { ...base, list: (a.ids || [...cache.cal.keys()]).map((id) => cache.cal.get(id)).filter(Boolean) };
        case 'CalendarEvent/set': return setAll('cal', a, icsToJs, jsToIcs, accountId);
        default: return null;
      }
    },
  };
}

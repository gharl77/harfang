// Contacts (CardDAV) et agenda (CalDAV) pour les comptes de courriel classiques. L'interface parle JMAP :
// ce module répond aux mêmes demandes, en convertissant vCard ↔ fiche JSContact et iCalendar ↔ événement
// JSCalendar, pour les champs dont Harfang se sert.
import crypto from 'node:crypto';

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
const xmlText = (s) => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
// Lecture tolérante du XML WebDAV : les préfixes d'espaces de noms varient d'un serveur à l'autre.
const tag = (xml, name) => { const m = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml); return m ? m[1] : null; };
const has = (xml, name) => new RegExp(`<(?:[\\w-]+:)?${name}[\\s/>]`, 'i').test(xml);
const responses = (xml) => [...xml.matchAll(/<(?:[\w-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi)].map((m) => m[1]);
const hrefOf = (xml) => { const h = tag(xml, 'href'); return h ? xmlText(h).trim() : null; };

// ---------- texte vCard / iCalendar ----------
const unfold = (text) => String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(Boolean);
const unesc = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const esc = (v) => String(v).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function fold(line) {
  const out = [];
  let rest = Buffer.from(line, 'utf8');
  while (rest.length > 73) { let n = 73; while ((rest[n] & 0xc0) === 0x80) n--; out.push(rest.subarray(0, n).toString('utf8')); rest = rest.subarray(n); }
  out.push(rest.toString('utf8'));
  return out.join('\r\n ');
}
const parseLine = (line) => { const m = /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):([\s\S]*)$/.exec(line); return m ? { key: m[1].toUpperCase(), params: m[2].toUpperCase(), value: m[3] } : null; };

export function cardToJs(text, id, bookId) {
  const c = { '@type': 'Card', version: '1.0', id, addressBookIds: { [bookId]: true }, kind: 'individual', name: { full: '' }, emails: {}, phones: {}, organizations: {}, notes: {} };
  let n = '';
  for (const line of unfold(text)) {
    const p = parseLine(line);
    if (!p || !p.value) continue;
    if (p.key === 'FN') c.name.full = unesc(p.value);
    else if (p.key === 'N') n = p.value.split(';').slice(0, 2).map(unesc).reverse().join(' ').trim();
    else if (p.key === 'EMAIL') c.emails['e' + (Object.keys(c.emails).length + 1)] = { address: unesc(p.value).trim() };
    else if (p.key === 'TEL') c.phones['p' + (Object.keys(c.phones).length + 1)] = { number: unesc(p.value).replace(/^tel:/i, '').trim() };
    else if (p.key === 'ORG') c.organizations.o1 = { name: unesc(p.value.split(/(?<!\\);/)[0]) };
    else if (p.key === 'NOTE') c.notes.n1 = { note: unesc(p.value) };
    else if (p.key === 'KIND' && /group/i.test(p.value)) c.kind = 'group';
  }
  if (!c.name.full) c.name.full = n || Object.values(c.emails)[0]?.address || '';
  return c;
}
// Réécrit la fiche en gardant tout ce que Harfang ne gère pas (photo, adresses postales, etc.).
export function jsToCard(js, previous = '') {
  const mine = new Set(['FN', 'N', 'EMAIL', 'TEL', 'ORG', 'NOTE', 'VERSION', 'UID', 'REV', 'PRODID', 'BEGIN', 'END']);
  const kept = unfold(previous).filter((l) => { const p = parseLine(l); return p && !mine.has(p.key); });
  const uid = (/^UID:(.*)$/im.exec(previous.replace(/\r?\n[ \t]/g, '')) || [])[1]?.trim() || crypto.randomUUID();
  const full = String(js.name?.full || '').trim(), parts = full.split(/\s+/);
  const family = parts.length > 1 ? parts.pop() : '', given = parts.join(' ');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'PRODID:-//Harfang//FR', 'UID:' + uid, 'FN:' + esc(full), `N:${esc(family)};${esc(given)};;;`,
    ...Object.values(js.emails || {}).filter((e) => e?.address).map((e) => 'EMAIL;TYPE=INTERNET:' + esc(e.address)),
    ...Object.values(js.phones || {}).filter((p) => p?.number).map((p) => 'TEL:' + esc(p.number)),
    ...Object.values(js.organizations || {}).filter((o) => o?.name).slice(0, 1).map((o) => 'ORG:' + esc(o.name)),
    ...Object.values(js.notes || {}).filter((x) => x?.note).slice(0, 1).map((x) => 'NOTE:' + esc(x.note)),
    ...kept, 'REV:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'END:VCARD'];
  return { uid, text: lines.map(fold).join('\r\n') + '\r\n' };
}

// ---------- dates d'agenda ----------
const pad = (n, l = 2) => String(n).padStart(l, '0');
const fmtLocal = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
const asUtcMs = (local) => { const [y, mo, d, h = 0, mi = 0, s = 0] = local.split(/[-T:]/).map(Number); return Date.UTC(y, mo - 1, d, h, mi, s); };
// L'instant réel d'une heure locale dans un fuseau donné.
function zonedToUtc(local, tz) {
  const guess = asUtcMs(local);
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const shown = (ms) => { const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second); };
    let ms = guess - (shown(guess) - guess);
    ms = guess - (shown(ms) - ms);
    return ms;
  } catch { return null; }
}
const icsStamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
const parseStamp = (v) => { const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(v.trim()); return m ? { local: `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}`, date: !m[4], utc: !!m[7] } : null; };
function durationOf(ms, allDay) {
  if (allDay) return `P${Math.max(1, Math.round(ms / 86400e3))}D`;
  const min = Math.max(0, Math.round(ms / 60e3)), d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return 'P' + (d ? d + 'D' : '') + (h || m || !d ? 'T' + (h ? h + 'H' : '') + (m || !h ? m + 'M' : '') : '');
}
export function durationMs(iso) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || '');
  return m ? ((((+m[1] || 0) * 7 + (+m[2] || 0)) * 24 + (+m[3] || 0)) * 60 + (+m[4] || 0)) * 60e3 + (+m[5] || 0) * 1000 : 0;
}

// Tous les événements (VEVENT) d'un fichier : un seul d'ordinaire, plusieurs quand le serveur a déplié une série.
export function icsToJs(text, id, calId) {
  const out = [];
  let cur = null, depth = 0;
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT/i.test(line)) { cur = {}; depth = 0; continue; }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) { depth++; continue; }
    if (/^END:VEVENT/i.test(line)) { out.push(cur); cur = null; continue; }
    if (/^END:/i.test(line)) { depth--; continue; }
    if (depth) continue; // alarmes et autres sous-éléments
    const p = parseLine(line);
    if (p) cur[p.key] = p;
  }
  return out.map((v) => {
    const s = v.DTSTART && parseStamp(v.DTSTART.value);
    if (!s) return null;
    const tz = s.utc ? 'Etc/UTC' : (/TZID=([^;:]+)/i.exec(v.DTSTART.params) || [])[1]?.replace(/^"|"$/g, '') || null;
    const zone = tz && tz !== 'ETC/UTC' ? [...Intl.supportedValuesOf('timeZone'), 'Etc/UTC', 'UTC'].find((z) => z.toUpperCase() === tz.toUpperCase()) || null : tz ? 'Etc/UTC' : null;
    const e = v.DTEND && parseStamp(v.DTEND.value);
    const span = e ? asUtcMs(e.local) - asUtcMs(s.local) : v.DURATION ? durationMs(v.DURATION.value.trim()) : s.date ? 86400e3 : 0;
    const utc = s.date ? null : s.utc ? asUtcMs(s.local) : zone ? zonedToUtc(s.local, zone) : null;
    const rid = v['RECURRENCE-ID']?.value.trim() || '';
    return {
      '@type': 'Event', id: rid ? `${id}~${rid}` : id, uid: v.UID?.value.trim() || '', calendarIds: { [calId]: true },
      title: v.SUMMARY ? unesc(v.SUMMARY.value) : '', description: v.DESCRIPTION ? unesc(v.DESCRIPTION.value) : '',
      locations: v.LOCATION?.value ? { l1: { '@type': 'Location', name: unesc(v.LOCATION.value) } } : null,
      start: s.local, timeZone: s.date ? null : zone, showWithoutTime: s.date, duration: durationOf(span, s.date), ...(utc != null ? { utcStart: new Date(utc).toISOString() } : {}),
      ...(v.RRULE ? { recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: (/FREQ=(\w+)/i.exec(v.RRULE.value) || [])[1]?.toLowerCase() || 'daily' }] } : {}), ...(rid ? { recurrenceId: rid } : {}),
    };
  }).filter(Boolean);
}
export function jsToIcs(js, previous = '') {
  const uid = (/^UID:(.*)$/im.exec(previous.replace(/\r?\n[ \t]/g, '')) || [])[1]?.trim() || crypto.randomUUID();
  const allDay = !!js.showWithoutTime, span = durationMs(js.duration) || (allDay ? 86400e3 : 3600e3);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Harfang//FR', 'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + icsStamp(Date.now())];
  if (allDay) {
    const a = asUtcMs(js.start);
    lines.push('DTSTART;VALUE=DATE:' + icsStamp(a).slice(0, 8), 'DTEND;VALUE=DATE:' + icsStamp(a + span).slice(0, 8));
  } else {
    // L'heure est écrite en temps universel : aucun fuseau à décrire, tous les logiciels la lisent pareil.
    const a = (js.timeZone && zonedToUtc(js.start, js.timeZone)) ?? asUtcMs(js.start);
    lines.push('DTSTART:' + icsStamp(a), 'DTEND:' + icsStamp(a + span));
  }
  lines.push('SUMMARY:' + esc(js.title || ''));
  if (js.description) lines.push('DESCRIPTION:' + esc(js.description));
  const place = Object.values(js.locations || {})[0]?.name;
  if (place) lines.push('LOCATION:' + esc(place));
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
        const cur = toJs(await r.text(), id, '')[0] || {};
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
  const cache = { card: new Map(), cal: new Map() };
  return {
    hasCards: !!cardUrl, hasCalendars: !!calUrl,
    async call(name, a, accountId) {
      const base = { accountId, state: '0', notFound: [] };
      switch (name) {
        case 'AddressBook/get': return { ...base, list: (await collections('card')).map((c, i) => ({ id: c.id, name: c.name, isDefault: i === 0, isSubscribed: true })) };
        case 'ContactCard/query': {
          cache.card.clear();
          for (const col of await collections('card')) {
            for (const r of await report(col, '<?xml version="1.0" encoding="utf-8"?><a:addressbook-query xmlns:d="DAV:" xmlns:a="urn:ietf:params:xml:ns:carddav"><d:prop><d:getetag/><a:address-data/></d:prop></a:addressbook-query>')) {
              const data = tag(r, 'address-data'), href = hrefOf(r);
              if (!data || !href) continue;
              const id = b64(new URL(href, col.url).pathname);
              cache.card.set(id, cardToJs(xmlText(data), id, col.id));
            }
          }
          const ids = [...cache.card.values()].sort((x, y) => x.name.full.localeCompare(y.name.full)).map((c) => c.id);
          return { accountId, queryState: '0', canCalculateChanges: false, position: 0, ids, total: ids.length };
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

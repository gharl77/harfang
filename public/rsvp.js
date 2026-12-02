// Répondre à une invitation : le fichier de réponse (iTIP, « METHOD:REPLY ») et le courriel qui le porte. L'organisateur le reçoit
// comme de n'importe quel agenda, qui note alors la réponse de lui-même.
import { icsLine, icsParam, icsText, unfold } from './ical.js';
import { calendarLines, calendarText, foldIcs as fold, peopleLines } from './icswrite.js';
import { REACTION } from './reaction.js';

export const ANSWERS = { accepted: 'ACCEPTED', tentative: 'TENTATIVE', declined: 'DECLINED' };
const addrOf = (p) => String(p?.value || '').trim().replace(/^mailto:/i, '');
// Ce qu'il faut savoir d'une invitation pour y répondre, ou pour lire la réponse de quelqu'un.
export function inviteOf(text) {
  const zones = [], event = [], out = { method: '', uid: '', organizer: null, attendees: [], zones, event };
  let block = '', depth = 0, done = false;
  for (const line of unfold(text)) {
    const p = icsLine(line), v = p?.value.trim().toUpperCase();
    if (!p) continue;
    if (p.key === 'METHOD' && !block) out.method = v;
    if (p.key === 'BEGIN' && !block && (v === 'VTIMEZONE' || (v === 'VEVENT' && !done))) { block = v; depth = 1; if (v === 'VTIMEZONE') zones.push(line); continue; }
    if (!block) continue;
    if (p.key === 'BEGIN') depth++;
    if (p.key === 'END') depth--;
    if (block === 'VTIMEZONE') zones.push(line);
    if (!depth) { if (block === 'VEVENT') done = true; block = ''; continue; }
    if (block !== 'VEVENT' || depth > 1 || p.key === 'END') continue;
    event.push({ ...p, line });
    if (p.key === 'UID') out.uid = p.value.trim();
    // Une seule adresse, et bien formée : une invitation fabriquée y glisserait d'autres destinataires. Elle s'écrit telle quelle : celle
    // qu'iCloud donne à l'organisateur ne supporte pas les minuscules.
    if (p.key === 'ORGANIZER' && /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(addrOf(p))) out.organizer = { email: addrOf(p), name: icsParam(p.params, 'CN') };
    if (p.key === 'ATTENDEE') out.attendees.push({ email: addrOf(p).toLowerCase(), name: icsParam(p.params, 'CN'), status: icsParam(p.params, 'PARTSTAT').toUpperCase() });
  }
  out.title = icsText(event.find((x) => x.key === 'SUMMARY')?.value);
  return out;
}
const KEEP = ['UID', 'SEQUENCE', 'RECURRENCE-ID', 'DTSTART', 'DTEND', 'DURATION', 'SUMMARY', 'LOCATION', 'ORGANIZER'];
export function replyIcs(text, { email, name = '', answer, now = new Date() }) {
  const inv = inviteOf(text), mine = inv.attendees.find((a) => a.email === email.toLowerCase()), cn = (name || mine?.name || '').replace(/["\r\n]/g, '');
  const lines = ['BEGIN:VCALENDAR', 'PRODID:-//Harfang//FR', 'VERSION:2.0', 'METHOD:REPLY', ...inv.zones, 'BEGIN:VEVENT',
    ...inv.event.filter((x) => KEEP.includes(x.key)).map((x) => x.line), 'DTSTAMP:' + now.toISOString().replace(/[-:]|\.\d+/g, ''),
    `ATTENDEE${cn ? `;CN="${cn}"` : ''};PARTSTAT=${ANSWERS[answer]}:mailto:${email}`, 'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
// ----- inviter -----
// Une invitation, ou son annulation : tout l'événement, ses exceptions comprises. Les rappels de la personne n'y sont pas.
export function inviteIcs(e, { method = 'REQUEST', people, now = Date.now() }) {
  const online = Object.values(e.virtualLocations || {}).map((v) => v?.uri).find((u) => /^https:/i.test(u || '')), where = Object.values(e.locations || {})[0]?.name || '', said = `${where}\n${e.description || ''}`;
  const full = { ...e, participants: people, description: online && !said.includes(online) ? [e.description, online].filter(Boolean).join('\n\n') : e.description };
  const { zone, events } = calendarLines(full, { uid: e.uid, people: (list) => [...peopleLines(list, false), 'STATUS:' + (method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED')], alarms: false, now });
  return calendarText([...zone, ...events], method);
}
// ----- le courriel -----
const bytes = (s) => new TextEncoder().encode(s);
const b64 = (s) => { let bin = ''; for (const b of bytes(s)) bin += String.fromCharCode(b); return btoa(bin); };
const lines76 = (s) => b64(s).replace(/(.{76})/g, '$1\r\n');
// Un en-tête qui n'est pas en ASCII s'écrit en morceaux encodés (RFC 2047), sans couper une lettre en deux.
function word(text) {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const out = [];
  let cur = '';
  for (const ch of text) { if (bytes(cur + ch).length > 42) { out.push(cur); cur = ''; } cur += ch; }
  return [...out, cur].map((x) => `=?UTF-8?B?${b64(x)}?=`).join('\r\n ');
}
const person = (a) => (a.name ? (/^[\x20-\x7e]*$/.test(a.name) ? `"${a.name.replace(/["\\\r\n]/g, '')}"` : word(a.name.replace(/[\r\n]/g, ' '))) + ` <${a.email}>` : a.email);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], two = (n) => String(n).padStart(2, '0');
const dateLine = (d) => `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} +0000`;
// Un courriel en texte simple. « headers » : lignes d'en-tête à ajouter, en ASCII.
export function plainMime({ from, to, subject, text, inReplyTo = [], headers = [], now = new Date() }) {
  const mark = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''), house = from.email.split('@').pop().replace(/[^\w.-]/g, '') || 'harfang.invalid';
  const refs = inReplyTo.filter((x) => /^[^\s<>]+$/.test(x)).map((x) => `<${x}>`).join(' ');
  return [`From: ${person(from)}`, `To: ${person(to)}`, `Subject: ${word(subject.replace(/[\r\n]+/g, ' '))}`, `Date: ${dateLine(now)}`, `Message-ID: <${mark}@${house}>`,
    ...(refs ? [`In-Reply-To: ${refs}`, `References: ${refs}`] : []), ...headers, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', lines76(text), ''].join('\r\n');
}
// Un accusé de lecture (RFC 8098), envoyé à la main : une partie lisible (« text »), et celle des logiciels, qui dit quel message
// a été affiché (« messageId », sans ses chevrons) et par quelle adresse (« from »).
export function mdnMime({ from, to, subject, text, messageId = '', now = new Date() }) {
  const mark = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''), cut = 'harfang-' + mark, house = from.email.split('@').pop().replace(/[^\w.-]/g, '') || 'harfang.invalid';
  const id = /^[^\s<>]+$/.test(messageId) ? `<${messageId}>` : '';
  const report = [`Reporting-UA: ${house}; Harfang`, `Final-Recipient: rfc822; ${from.email}`, ...(id ? [`Original-Message-ID: ${id}`] : []), 'Disposition: manual-action/MDN-sent-manually; displayed'];
  return [`From: ${person(from)}`, `To: ${person(to)}`, `Subject: ${word(subject.replace(/[\r\n]+/g, ' '))}`, `Date: ${dateLine(now)}`, `Message-ID: <${mark}@${house}>`,
    ...(id ? [`In-Reply-To: ${id}`, `References: ${id}`] : []), 'MIME-Version: 1.0', `Content-Type: multipart/report; report-type=disposition-notification; boundary="${cut}"`, '',
    `--${cut}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', lines76(text), '',
    `--${cut}`, 'Content-Type: message/disposition-notification', '', ...report, '', `--${cut}--`, ''].join('\r\n');
}
// Une réaction d'un emoji (le format de Gmail, voir reaction.js) : un texte, la partie que lisent les logiciels qui la
// comprennent, puis une version HTML — l'ordre que recommande Gmail, certains logiciels ne montrant que la première partie,
// d'autres la dernière. « inReplyTo » : le message auquel elle réagit, un seul.
export function reactionMime({ from, to, cc = [], subject, emoji, text, html, inReplyTo, references = [], now = new Date() }) {
  const mark = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''), cut = 'harfang-' + mark, house = from.email.split('@').pop().replace(/[^\w.-]/g, '') || 'harfang.invalid';
  const ok = (x) => /^[^\s<>]+$/.test(x || ''), refs = [...new Set([...references, inReplyTo].filter(ok))].slice(-20).map((x) => `<${x}>`).join('\r\n ');
  const part = (type, body) => [`--${cut}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', lines76(body), ''];
  return [`From: ${person(from)}`, `To: ${[].concat(to).map(person).join(',\r\n ')}`, ...(cc.length ? [`Cc: ${cc.map(person).join(',\r\n ')}`] : []), `Subject: ${word(subject.replace(/[\r\n]+/g, ' '))}`,
    `Date: ${dateLine(now)}`, `Message-ID: <${mark}@${house}>`, ...(ok(inReplyTo) ? [`In-Reply-To: <${inReplyTo}>`] : []), ...(refs ? [`References: ${refs}`] : []), 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${cut}"`, '', ...part('text/plain', text), ...part(REACTION, JSON.stringify({ version: 1, emoji })), ...part('text/html', html), `--${cut}--`, ''].join('\r\n');
}
// « to » : une personne, ou plusieurs.
export function replyMime({ from, to, subject, text, ics, method = 'REPLY', inReplyTo = [], now = new Date() }) {
  const mark = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''), cut = 'harfang-' + mark, house = from.email.split('@').pop().replace(/[^\w.-]/g, '') || 'harfang.invalid';
  const refs = inReplyTo.filter((x) => /^[^\s<>]+$/.test(x)).map((x) => `<${x}>`).join(' ');
  return [`From: ${person(from)}`, `To: ${[].concat(to).map(person).join(',\r\n ')}`, `Subject: ${word(subject.replace(/[\r\n]+/g, ' '))}`, `Date: ${dateLine(now)}`, `Message-ID: <${mark}@${house}>`,
    ...(refs ? [`In-Reply-To: ${refs}`, `References: ${refs}`] : []), 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${cut}"`, '',
    `--${cut}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', lines76(text), '',
    `--${cut}`, `Content-Type: text/calendar; charset=utf-8; method=${method}`, 'Content-Transfer-Encoding: base64', '', lines76(ics), '', `--${cut}--`, ''].join('\r\n');
}

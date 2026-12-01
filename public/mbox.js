// Fichiers de courrier : « .mbox » (tout un dossier, l'un après l'autre) et « .eml » (un message). Le serveur en écrit, la page en lit.
// Tout se fait octet par octet : un message n'est jamais relu dans un alphabet. Rien ici ne dépend du navigateur.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const two = (n) => String(n).padStart(2, '0');
const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const chars = (u) => { let out = ''; for (let i = 0; i < u.length; i += 8192) out += String.fromCharCode(...u.subarray(i, i + 8192)); return out; };
const LF = 10, CR = 13, GT = 62, FROM = [70, 114, 111, 109, 32]; // « From »
const isFrom = (u, i) => FROM.every((c, k) => u[i + k] === c);

// ---------- écrire ----------
const asctime = (d) => `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
// Un message, tel qu'un « .mbox » le garde : la ligne qui le sépare, ce qu'on savait de lui (lu, répondu, étiquettes), puis lui-même.
export function mboxEntry(raw, { from = '', receivedAt = '', keywords = {} } = {}) {
  const d = new Date(receivedAt), kw = Object.keys(keywords).filter((k) => /^[\x21-\x7e]+$/.test(k)), has = (k) => kw.includes(k), rest = kw.filter((k) => !['$seen', '$answered', '$flagged', '$draft', '$recent'].includes(k));
  const head = [`From ${/^[^\s<>]+@[^\s<>]+$/.test(from) ? from.replace(/[^\x21-\x7e]/g, '?') : 'MAILER-DAEMON'} ${asctime(Number.isNaN(d.getTime()) ? new Date(0) : d)}`, `Status: ${has('$seen') ? 'RO' : 'O'}`,
    ...(has('$answered') || has('$flagged') || has('$draft') ? [`X-Status: ${has('$answered') ? 'A' : ''}${has('$flagged') ? 'F' : ''}${has('$draft') ? 'T' : ''}`] : []), ...(rest.length ? [`X-Keywords: ${rest.join(' ')}`] : [])].join('\n') + '\n';
  // Les fins de ligne d'Unix ; une ligne qui commence par « From » est mise à l'abri.
  const out = new Uint8Array(raw.length * 1 + 64);
  let buf = out, n = 0, fresh = true;
  const room = (k) => { if (n + k > buf.length) { const next = new Uint8Array(Math.max(buf.length * 2, n + k)); next.set(buf.subarray(0, n)); buf = next; } };
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === CR && raw[i + 1] === LF) continue;
    if (fresh) { let k = i; while (raw[k] === GT) k++; if (isFrom(raw, k)) { room(1); buf[n++] = GT; } fresh = false; }
    room(1); buf[n++] = raw[i];
    if (raw[i] === LF) fresh = true;
  }
  if (n && buf[n - 1] !== LF) { room(1); buf[n++] = LF; }
  const top = bytes(head), all = new Uint8Array(top.length + n + 1);
  all.set(top); all.set(buf.subarray(0, n), top.length); all[top.length + n] = LF;
  return all;
}

// ---------- lire ----------
const LINE = /^From +\S.*?(?:\b|-) *(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\w*,? +\w{3} +\d{1,2} +\d{1,2}:\d{2}/;
function dateIn(line) {
  const m = /(\w{3}) +(\d{1,2}) +(\d{1,2}):(\d{2})(?::(\d{2}))?(?: +([+-]\d{4}|[A-Z]{2,5}))? +(\d{4})/.exec(line), mo = m ? MONTHS.indexOf(m[1]) : -1;
  if (mo < 0) return '';
  const off = /^[+-]/.test(m[6] || '') ? (m[6][0] === '-' ? -1 : 1) * (Number(m[6].slice(1, 3)) * 60 + Number(m[6].slice(3))) : 0, d = new Date(Date.UTC(+m[7], mo, +m[2], +m[3], +m[4], +(m[5] || 0)) - off * 60e3);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1971 ? '' : d.toISOString().replace(/\.\d+/, '');
}
// Ce qu'un logiciel de courriel a noté en tête du message : lu, répondu, indicateur, étiquettes.
const NOTES = /^(status|x-status|x-keywords|x-mozilla-status2?|x-mozilla-keys|x-gmail-labels|x-gm-thrid|content-length|lines):/i;
function notesOf(head) {
  const kw = {}, get = (n) => (new RegExp(`^${n}:[ \\t]*(.*)$`, 'im').exec(head) || [])[1]?.trim(), status = get('Status'), x = get('X-Status') || '', moz = parseInt(get('X-Mozilla-Status') || '', 16), gmail = get('X-Gmail-Labels');
  if (status !== undefined ? /R/i.test(status) : Number.isFinite(moz) ? moz & 1 : gmail !== undefined ? !/unread|non lu/i.test(gmail) : true) kw.$seen = true;
  if (/A/i.test(x) || moz & 2) kw.$answered = true;
  if (/F/i.test(x) || moz & 4 || /\bstarred\b|\bsuivis\b/i.test(gmail || '')) kw.$flagged = true;
  if (/T/i.test(x)) kw.$draft = true;
  if (moz & 0x1000) kw.$forwarded = true;
  for (const k of (get('X-Keywords') || '').split(/[\s,]+/)) if (/^[\w$.-]{1,60}$/.test(k) && !/^(?:nonjunk|junk|\$recent)$/i.test(k)) kw[k.toLowerCase()] = true;
  return { keywords: kw, gone: !!(moz & 8) };
}
// Un message prêt à être déposé : ses fins de ligne, et ce qu'on en sait. « line » : la ligne « From » qui le précédait.
export function tidyMessage(u, line = '') {
  let end = u.length;
  if (line) while (end > 1 && u[end - 1] === LF && (u[end - 2] === LF || (u[end - 2] === CR && u[end - 3] === LF))) end -= u[end - 2] === CR ? 2 : 1; // la ligne vide qui sépare
  let cut = 0, at = 0;
  // La fin des en-têtes.
  for (let i = 0; i < Math.min(end, 400000); i++) if (u[i] === LF && (u[i + 1] === LF || (u[i + 1] === CR && u[i + 2] === LF))) { cut = i + 1; break; }
  const head = chars(u.subarray(0, cut || Math.min(end, 60000))), { keywords, gone } = notesOf(head);
  // Les notes placées tout en haut ne font pas partie du message.
  if (line) for (;;) { const nl = u.indexOf(LF, at); if (nl < 0 || nl >= cut || !NOTES.test(chars(u.subarray(at, Math.min(nl, at + 40))))) break; at = nl + 1; while (u[at] === 32 || u[at] === 9) at = u.indexOf(LF, at) + 1; }
  const out = [];
  let buf = new Uint8Array((end - at) + Math.ceil((end - at) / 30) + 64), n = 0, fresh = true;
  const put = (c) => { if (n === buf.length) { const next = new Uint8Array(buf.length * 2); next.set(buf); buf = next; } buf[n++] = c; };
  for (let i = at; i < end; i++) {
    const c = u[i];
    if (fresh && line && c === GT) { let k = i; while (u[k] === GT) k++; if (isFrom(u, k)) { fresh = false; continue; } }
    fresh = false;
    if (c === LF && u[i - 1] !== CR) put(CR);
    put(c);
    if (c === LF) fresh = true;
  }
  if (n && buf[n - 1] !== LF) { put(CR); put(LF); }
  out.push(buf.subarray(0, n));
  const flat = head.replace(/\r?\n[ \t]+/g, ' '), one = (name) => (new RegExp(`^${name}:[ \\t]*(.*)$`, 'im').exec(flat) || [])[1]?.trim() || '';
  const said = one('Received').split(';').pop().trim(), date = (s) => { const d = new Date(s.replace(/\([^)]*\)/g, '')); return s && !Number.isNaN(d.getTime()) ? d.toISOString().replace(/\.\d+/, '') : ''; };
  return { data: out[0], keywords, gone, messageId: (/<([^<>\s]+)>/.exec(one('Message-ID')) || [])[1] || '', receivedAt: dateIn(line) || date(said) || date(one('Date')), looks: /^[!-9;-~]+[ \t]*:/m.test(head) };
}
// Découpe un fichier, morceau par morceau. « push(octets) » et « end() » rendent les messages entiers : { data, line }.
export function splitter() {
  let rest = new Uint8Array(0), parts = [], line = '', blank = true, seen = false, plain = null;
  const close = () => { const n = parts.reduce((k, p) => k + p.length, 0), all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } parts = []; return all; };
  function* scan(buf, last) {
    let start = 0, i = 0;
    for (;;) {
      let nl = buf.indexOf(LF, i);
      if (nl < 0) { if (!last || i >= buf.length) break; nl = buf.length - 1; }
      // Un fichier qui ne commence pas par « From » est un seul message.
      if (plain === null && nl - i > 1) plain = !isFrom(buf, i);
      if (!plain && blank && isFrom(buf, i)) {
        const text = chars(buf.subarray(i, Math.min(nl, i + 300))).replace(/\r$/, '');
        if (LINE.test(text) || (!seen && /^From /.test(text))) {
          if (i > start) parts.push(buf.slice(start, i));
          if (seen) yield { data: close(), line };
          parts = []; line = text; seen = true; start = nl + 1;
        }
      }
      blank = nl === i || (nl === i + 1 && buf[i] === CR);
      i = nl + 1;
    }
    if (i > start) parts.push(buf.slice(start, i));
    rest = buf.slice(Math.max(i, start));
  }
  return {
    *push(chunk) { const buf = new Uint8Array(rest.length + chunk.length); buf.set(rest); buf.set(chunk, rest.length); yield* scan(buf, false); },
    *end() { const buf = rest; rest = new Uint8Array(0); yield* scan(buf, true); const all = close(); if (all.length && (seen || plain !== null)) yield { data: all, line }; },
  };
}

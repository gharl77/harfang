// Fichiers vCard (.vcf) : les fiches d'un carnet venu d'un autre logiciel, rendues en fiches JSContact. Trois versions
// se côtoient : 2.1 (Outlook, vieux téléphones), 3.0 et 4.0.
import { icsText as unesc } from './ical.js';
import { textOf } from './parts.js';

// Sans accents ni majuscules, pour comparer et chercher.
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const QP = /^[^:]*;(?:ENCODING=)?QUOTED-PRINTABLE[;:]/i;
function unfoldCards(text) {
  const out = [];
  for (const raw of String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const last = out.length - 1;
    // Quoted-printable (2.1) : une ligne qui finit par « = » continue sur la suivante.
    if (last >= 0 && out[last].endsWith('=') && QP.test(out[last])) out[last] = out[last].slice(0, -1) + raw;
    else if (last >= 0 && /^[ \t]/.test(raw)) out[last] += raw.slice(1);
    else out.push(raw);
  }
  return out;
}
function decodeQp(value, charset) {
  const bytes = [];
  for (let i = 0; i < value.length; i++) {
    const hex = value[i] === '=' && /^[0-9a-f]{2}$/i.test(value.slice(i + 1, i + 3));
    if (hex) { bytes.push(parseInt(value.slice(i + 1, i + 3), 16)); i += 2; } else bytes.push(...new TextEncoder().encode(value[i]));
  }
  const buf = new Uint8Array(bytes);
  if (charset && !/^utf-?8$/i.test(charset)) { try { return new TextDecoder(charset).decode(buf); } catch {} }
  return textOf(buf);
}
// « CLÉ;PARAMÈTRES:valeur » ; une valeur de paramètre entre guillemets peut contenir des deux-points.
function readLine(line) {
  const m = /^(?:[\w-]+\.)?([\w-]+)((?:;(?:"[^"]*"|[^":])*)?):([\s\S]*)$/.exec(line) || /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):([\s\S]*)$/.exec(line);
  if (!m) return null;
  const params = (m[2].match(/;(?:"[^"]*"|[^;"])*/g) || []).map((x) => { const i = x.indexOf('='); return i < 0 ? ['', x.slice(1)] : [x.slice(1, i).toUpperCase(), x.slice(i + 1).replace(/^"|"$/g, '')]; });
  const types = params.filter(([k]) => !k || k === 'TYPE').flatMap(([, v]) => v.toUpperCase().split(','));
  const charset = params.find(([k]) => k === 'CHARSET')?.[1] || '';
  const coded = params.some(([k, v]) => (!k || k === 'ENCODING') && /^quoted-printable$/i.test(v));
  return { key: m[1].toUpperCase(), types, value: coded ? decodeQp(m[3], charset) : m[3] };
}
const fields = (v) => v.split(/(?<!\\);/).map(unesc);
const contexts = (types) => { const c = { ...(types.includes('HOME') ? { private: true } : {}), ...(types.includes('WORK') ? { work: true } : {}) }; return Object.keys(c).length ? { contexts: c } : {}; };
const features = (types) => { const f = {}; for (const [k, v] of [['CELL', 'mobile'], ['MOBILE', 'mobile'], ['IPHONE', 'mobile'], ['FAX', 'fax'], ['PAGER', 'pager']]) if (types.includes(k)) f[v] = true; return Object.keys(f).length ? { features: f } : {}; };
const keyed = (list, prefix) => Object.fromEntries(list.map((o, i) => [prefix + (i + 1), o]));

// Le reste d'une fiche, que Harfang garde et montre : adresse, anniversaire, site, fonction, surnom.
export function extra(key, raw, value, have = {}) {
  const next = (map, prefix, o) => ({ ...map, [prefix + (Object.keys(map || {}).length + 1)]: o });
  if (key === 'ADR') {
    const [box, more, street, city, region, code, land] = fields(raw).map((x) => x.trim()), full = [[box, more, street].filter(Boolean).join(' '), [city, region, code].filter(Boolean).join(' '), land].filter(Boolean).join('\n');
    return full ? { addresses: next(have.addresses, 'a', { '@type': 'Address', full }) } : {};
  }
  if (key === 'BDAY') {
    const m = /^(\d{4}|--)-?(\d{2})-?(\d{2})/.exec(value.trim());
    return m ? { anniversaries: next(have.anniversaries, 'b', { '@type': 'Anniversary', kind: 'birth', date: { '@type': 'PartialDate', ...(m[1] === '--' ? {} : { year: Number(m[1]) }), month: Number(m[2]), day: Number(m[3]) } }) } : {};
  }
  if (key === 'URL' && /^https?:\/\//i.test(value.trim())) return { links: next(have.links, 'l', { '@type': 'Link', uri: value.trim() }) };
  if (key === 'TITLE') return { titles: next(have.titles, 't', { '@type': 'Title', name: value }) };
  if (key === 'NICKNAME') return { nicknames: next(have.nicknames, 'k', { '@type': 'Nickname', name: value.split(',')[0].trim() }) };
  return {};
}
// Les personnes d'un fichier. Les groupes d'adresses n'en sont pas.
export function readCards(text) {
  const out = [];
  let c = null, depth = 0;
  for (const line of unfoldCards(text)) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) { if (c) { depth++; continue; } c = { full: '', name: null, emails: [], phones: [], org: '', note: '', more: {}, group: false }; depth = 0; continue; }
    if (!c) continue;
    if (/^END:VCARD\s*$/i.test(line)) {
      if (depth) { depth--; continue; }
      const full = c.full || (c.name?.components || []).map((x) => x.value).join(' ') || c.org || c.emails[0]?.address || c.phones[0]?.number;
      if (full && !c.group) out.push({ '@type': 'Card', version: '1.0', kind: 'individual', name: { full, ...(c.name || {}) },
        ...(c.emails.length ? { emails: keyed(c.emails, 'e') } : {}), ...(c.phones.length ? { phones: keyed(c.phones, 'p') } : {}),
        ...(c.org ? { organizations: { o1: { name: c.org } } } : {}), ...(c.note ? { notes: { n1: { note: c.note } } } : {}), ...c.more });
      c = null;
      continue;
    }
    if (depth) continue; // une fiche dans la fiche (agent, en 2.1)
    const p = readLine(line);
    if (!p || !p.value.trim()) continue;
    const value = unesc(p.value).replace(/\r\n?/g, '\n');
    if (p.key === 'FN') c.full ||= value;
    else if (p.key === 'N') {
      const [family = '', given = '', more = '', before = '', after = ''] = fields(p.value);
      const components = [['title', before], ['given', given], ['given2', more], ['surname', family], ['credential', after]].filter(([, v]) => v).map(([kind, v]) => ({ kind, value: v }));
      if (components.length) c.name = { components };
    } else if (p.key === 'EMAIL') { const address = value.replace(/^mailto:/i, ''); if (address) c.emails.push({ address, ...contexts(p.types) }); }
    else if (p.key === 'TEL') { const number = value.replace(/^tel:/i, '').replace(/;ext=/i, ' poste ').trim(); if (number) c.phones.push({ number, ...contexts(p.types), ...features(p.types) }); }
    else if (p.key === 'ORG') c.org ||= fields(p.value)[0];
    else if (p.key === 'NOTE') c.note = c.note ? c.note + '\n' + value : value;
    else if ((p.key === 'KIND' || p.key === 'X-ADDRESSBOOKSERVER-KIND') && /^group$/i.test(value)) c.group = true;
    else Object.assign(c.more, extra(p.key, p.value, value, c.more));
  }
  return out;
}
// Deux fiches au même nom, aux mêmes adresses et aux mêmes numéros n'en font qu'une.
export const cardKey = (c) => JSON.stringify([plain(c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ')).trim(),
  Object.values(c.emails || {}).map((e) => String(e.address || '').toLowerCase()).sort(), Object.values(c.phones || {}).map((p) => String(p.number || '').replace(/\D/g, '')).sort()]);
// Des fiches en un fichier que tout logiciel sait lire (vCard 3.0).
const esc = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function fold(line) {
  const out = [], enc = new TextEncoder();
  let cur = '', size = 0;
  for (const ch of line) { const n = enc.encode(ch).length; if (size + n > 73) { out.push(cur); cur = ' '; size = 1; } cur += ch; size += n; }
  return [...out, cur].join('\r\n');
}
export function writeCards(cards) {
  const vals = (o) => Object.values(o || {}), two = (n) => String(n).padStart(2, '0');
  const kinds = (o, more = []) => [...(o.contexts?.private ? ['HOME'] : []), ...(o.contexts?.work ? ['WORK'] : []), ...(o.features?.mobile ? ['CELL'] : []), ...(o.features?.fax ? ['FAX'] : []), ...more].map((x) => ';TYPE=' + x).join('');
  return cards.map((c) => {
    const part = (kind) => (c.name?.components || []).find((x) => x.kind === kind)?.value || '', full = c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ') || vals(c.emails)[0]?.address || '';
    const five = c.name?.components?.length ? ['surname', 'given', 'given2', 'title', 'credential'].map(part) : [full, '', '', '', ''], birth = vals(c.anniversaries).find((x) => x.kind === 'birth')?.date;
    return ['BEGIN:VCARD', 'VERSION:3.0', 'PRODID:-//Harfang//FR', ...(c.uid ? ['UID:' + esc(c.uid)] : []), 'FN:' + esc(full), 'N:' + five.map(esc).join(';'),
      ...vals(c.nicknames).filter((x) => x.name).map((x) => 'NICKNAME:' + esc(x.name)),
      ...vals(c.emails).filter((x) => x.address).map((x) => 'EMAIL' + kinds(x, ['INTERNET']) + ':' + esc(x.address)), ...vals(c.phones).filter((x) => x.number).map((x) => 'TEL' + kinds(x) + ':' + esc(x.number)),
      ...vals(c.organizations).filter((x) => x.name).slice(0, 1).map((x) => 'ORG:' + esc(x.name)), ...vals(c.titles).filter((x) => x.name).slice(0, 1).map((x) => 'TITLE:' + esc(x.name)),
      ...vals(c.addresses).map((a) => a.full || (a.components || []).map((x) => x.value).join(' ')).filter(Boolean).map((a) => `ADR:;;${esc(a)};;;;`),
      ...(birth?.month && birth.day ? [`BDAY:${birth.year ? `${birth.year}-` : '--'}${two(birth.month)}-${two(birth.day)}`] : []),
      ...vals(c.links).filter((x) => x.uri).map((x) => 'URL:' + esc(x.uri)), ...vals(c.notes).filter((x) => x.note).map((x) => 'NOTE:' + esc(x.note)), 'END:VCARD'].map(fold).join('\r\n') + '\r\n';
  }).join('');
}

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

// Les personnes d'un fichier. Les groupes d'adresses n'en sont pas.
export function readCards(text) {
  const out = [];
  let c = null, depth = 0;
  for (const line of unfoldCards(text)) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) { if (c) { depth++; continue; } c = { full: '', name: null, emails: [], phones: [], org: '', note: '', group: false }; depth = 0; continue; }
    if (!c) continue;
    if (/^END:VCARD\s*$/i.test(line)) {
      if (depth) { depth--; continue; }
      const full = c.full || (c.name?.components || []).map((x) => x.value).join(' ') || c.org || c.emails[0]?.address || c.phones[0]?.number;
      if (full && !c.group) out.push({ '@type': 'Card', version: '1.0', kind: 'individual', name: { full, ...(c.name || {}) },
        ...(c.emails.length ? { emails: keyed(c.emails, 'e') } : {}), ...(c.phones.length ? { phones: keyed(c.phones, 'p') } : {}),
        ...(c.org ? { organizations: { o1: { name: c.org } } } : {}), ...(c.note ? { notes: { n1: { note: c.note } } } : {}) });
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
  }
  return out;
}
// Deux fiches au même nom, aux mêmes adresses et aux mêmes numéros n'en font qu'une.
export const cardKey = (c) => JSON.stringify([plain(c.name?.full || (c.name?.components || []).map((x) => x.value).join(' ')).trim(),
  Object.values(c.emails || {}).map((e) => String(e.address || '').toLowerCase()).sort(), Object.values(c.phones || {}).map((p) => String(p.number || '').replace(/\D/g, '')).sort()]);

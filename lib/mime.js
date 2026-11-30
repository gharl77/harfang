// Petits outils pour lire un message IMAP : décodage des parties, structure façon JMAP, aperçu.
import { createRequire } from 'node:module';
import { tidyName } from '../public/parts.js';

const require = createRequire(import.meta.url);
let iconv = null;
try { iconv = require('iconv-lite'); } catch {}

export function decodeTransfer(buf, encoding) {
  const enc = String(encoding || '').toLowerCase();
  if (enc === 'base64') return Buffer.from(buf.toString('latin1').replace(/[^A-Za-z0-9+/]/g, ''), 'base64');
  if (enc === 'quoted-printable') {
    const s = buf.toString('latin1').replace(/[ \t]+(\r?\n)/g, '$1').replace(/=\r?\n/g, '');
    const out = Buffer.alloc(s.length);
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 61 && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { out[n++] = parseInt(s.substr(i + 1, 2), 16); i += 2; } else out[n++] = c;
    }
    return out.subarray(0, n);
  }
  return buf;
}

// Le jeu de caractères annoncé ; rien, quand ce qui est annoncé ne dit rien des lettres accentuées.
const VAGUE = new Set(['us-ascii', 'ascii', 'ansi_x3.4-1968', 'unknown', 'x-unknown', 'unknown-8bit', '8bit', '7bit', 'binary', 'default', 'none']);
const labelOf = (charset) => { const cs = String(charset || '').trim().toLowerCase().replace(/^["']+|["']+$/g, ''); return VAGUE.has(cs) ? '' : cs === 'utf8' ? 'utf-8' : cs; };
function decodeAs(buf, label) {
  try { return new TextDecoder(label).decode(buf); } catch {}
  try { if (iconv?.encodingExists(label)) return iconv.decode(buf, label); } catch {}
  return null;
}
const MULTI = /[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf4][\x80-\xbf]{3}/;
// Le texte d'une partie. Le jeu annoncé est parfois absent, inconnu ou faux : on s'en remet alors aux octets (de l'UTF-8,
// s'ils en ont la forme), puis à ce que dit la page elle-même, et enfin à l'alphabet des vieux logiciels d'ici.
// « cut » : on n'en a lu que le début, peut-être jusqu'au milieu d'un caractère.
export function decodeCharset(buf, charset, { html = false, cut = false } = {}) {
  const said = labelOf(charset);
  if (said && said !== 'utf-8') { const text = decodeAs(buf, said); if (text != null) return text; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf, { stream: cut }); } catch {}
  const bytes = buf.toString('latin1');
  if (said && MULTI.test(bytes)) return new TextDecoder().decode(buf); // de l'UTF-8, un peu abîmé
  const page = html ? labelOf((/<meta\b[^>]*?\bcharset\s*=\s*["']?\s*([\w.:-]+)/i.exec(bytes.slice(0, 4096)) || [])[1]) : '';
  return (page && page !== 'utf-8' && decodeAs(buf, page)) || decodeAs(buf, 'windows-1252') || bytes;
}
// Des octets bruts dans un en-tête, d'un alphabet qui n'est pas dit ; des mots encodés (RFC 2047) s'il y en a aussi.
export const garbled = (s) => !!s && s.includes('\uFFFD');
export function rawHeader(bytes) {
  return decodeCharset(Buffer.from(bytes, 'latin1'))
    .replace(/(=\?[^?\s]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1')
    .replace(/=\?([^?*\s]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (_, cs, how, s) => decodeCharset(/b/i.test(how) ? Buffer.from(s, 'base64') : decodeTransfer(Buffer.from(s.replace(/_/g, ' '), 'latin1'), 'quoted-printable'), cs))
    .replace(/\s+/g, ' ').trim();
}
const unquote = (quoted, bare) => rawHeader(quoted != null ? quoted.replace(/\\(.)/g, '$1') : bare || '');
export const rawLine = (head, name) => (new RegExp(`^${name}:(.*)$`, 'im').exec(head) || [])[1] || '';
export const rawParam = (head, name) => { const m = new RegExp(`;\\s*${name}\\s*=\\s*(?:"((?:\\\\.|[^"\\\\])*)"|([^;\\s]+))`, 'i').exec(head); return m ? unquote(m[1], m[2]) : ''; };
// Le nom qui précède chaque adresse.
export const rawNames = (line) => new Map([...line.matchAll(/(?:"((?:\\.|[^"\\])*)"|([^",<>;:]*))\s*<([^<>\s]+)>/g)].map((m) => [m[3].toLowerCase(), unquote(m[1], m[2])]));

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ecirc: 'ê', rsquo: '’', lsquo: '‘', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»' };
export function htmlToText(html) {
  return String(html)
    .replace(/<!--[\s\S]*?(-->|$)/g, ' ')
    .replace(/<(style|script|head|title)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' ')
    .replace(/<[^>]*(>|$)/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return ' '; } }
      return ENT[e.toLowerCase()] ?? m;
    });
}
export const previewOf = (text, isHtml) => (isHtml ? htmlToText(text) : String(text))
  .replace(/[​‌‍﻿­͏]/g, '').replace(/\s+/g, ' ').trim().slice(0, 256);

const INLINE_MEDIA = /^(image|audio|video)\//;
// Un courriel joint n'a souvent pas de nom : son objet en tient lieu.
const nameOf = (p) => tidyName(p.dispositionParameters?.filename || p.parameters?.name || (p.type === 'message/rfc822' && p.envelope?.subject ? p.envelope.subject.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 120) + '.eml' : '')) || null;

// Transforme la structure IMAP d'un message en listes JMAP (RFC 8621, § 4.1.4) :
// corps texte, corps HTML et pièces jointes.
export function flatten(root, blobOf) {
  const conv = (p) => ({
    partId: p.part || '1', blobId: blobOf(p.part || '1'), size: p.size || 0, type: p.type,
    name: nameOf(p), charset: p.parameters?.charset || null, disposition: p.disposition || null,
    cid: p.id ? p.id.replace(/^<|>$/g, '') : null, encoding: p.encoding || '7bit',
    ...(/^flowed$/i.test(p.parameters?.format || '') ? { flowed: { delsp: /^yes$/i.test(p.parameters.delsp || '') } } : {}),
  });
  let text = [], html = [];
  const atts = [];
  const walk = (parts, multipartType, inAlternative) => {
    const tl = text ? text.length : -1, hl = html ? html.length : -1;
    parts.forEach((part, i) => {
      const type = String(part.type || '').toLowerCase();
      if (type.startsWith('multipart/')) {
        const sub = type.slice(10);
        return walk(part.childNodes || [], sub, inAlternative || sub === 'alternative');
      }
      const p = conv({ ...part, type });
      const isInline = part.disposition !== 'attachment'
        && (type === 'text/plain' || type === 'text/html' || INLINE_MEDIA.test(type))
        && (i === 0 || (multipartType !== 'related' && (INLINE_MEDIA.test(type) || !p.name)));
      if (!isInline) return atts.push(p);
      if (multipartType === 'alternative') {
        if (type === 'text/plain') text?.push(p); else if (type === 'text/html') html?.push(p); else atts.push(p);
        return undefined;
      }
      if (inAlternative) {
        if (type === 'text/plain') html = null;
        if (type === 'text/html') text = null;
      }
      text?.push(p); html?.push(p);
      if ((!text || !html) && INLINE_MEDIA.test(type)) atts.push(p);
      return undefined;
    });
    if (multipartType === 'alternative' && text && html) {
      if (tl === text.length && hl !== html.length) text.push(...html.slice(hl));
      if (hl === html.length && tl !== text.length) html.push(...text.slice(tl));
    }
  };
  walk([root], 'mixed', false);
  return { textBody: text || [], htmlBody: html || [], attachments: atts };
}

// Compresse une liste d'UID en jeux IMAP (« 1:4,7,9:12 »), découpés pour rester sous la longueur
// de ligne que les serveurs acceptent.
export function uidSets(uids, maxLen = 3000) {
  const sorted = [...new Set(uids)].sort((a, b) => a - b);
  const sets = [];
  let cur = '';
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    const piece = i === j ? String(sorted[i]) : `${sorted[i]}:${sorted[j]}`;
    if (cur && cur.length + piece.length + 1 > maxLen) { sets.push(cur); cur = ''; }
    cur += (cur ? ',' : '') + piece;
    i = j;
  }
  if (cur) sets.push(cur);
  return sets;
}

// Retire l'en-tête Bcc de la copie transmise ; remplace la date par celle de l'envoi.
export function prepareForSending(raw, date) {
  const text = raw.toString('latin1');
  const m = /\r?\n\r?\n/.exec(text);
  const end = m ? m.index : text.length;
  const lines = text.slice(0, end).split(/\r?\n/);
  const keep = [], noBcc = [];
  let skipping = false, dropBcc = false, sawDate = false;
  for (const line of lines) {
    if (/^[ \t]/.test(line)) { if (!skipping) keep.push(line); if (!skipping && !dropBcc) noBcc.push(line); continue; }
    skipping = false; dropBcc = false;
    if (/^date:/i.test(line)) { sawDate = true; keep.push('Date: ' + date); noBcc.push('Date: ' + date); skipping = true; continue; }
    if (/^bcc:/i.test(line)) { keep.push(line); dropBcc = true; continue; }
    keep.push(line); noBcc.push(line);
  }
  if (!sawDate) { keep.push('Date: ' + date); noBcc.push('Date: ' + date); }
  const rest = Buffer.from(text.slice(end), 'latin1');
  return { stored: Buffer.concat([Buffer.from(keep.join('\r\n'), 'latin1'), rest]), wire: Buffer.concat([Buffer.from(noBcc.join('\r\n'), 'latin1'), rest]) };
}

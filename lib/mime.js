// Petits outils pour lire un message IMAP : décodage des parties, structure façon JMAP, aperçu.
import { createRequire } from 'node:module';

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

export function decodeCharset(buf, charset) {
  const cs = String(charset || 'utf-8').trim().toLowerCase().replace(/^"|"$/g, '');
  const label = cs === 'us-ascii' || cs === 'ascii' || cs === 'utf8' ? 'utf-8' : cs;
  try { return new TextDecoder(label).decode(buf); } catch {}
  try { if (iconv?.encodingExists(label)) return iconv.decode(buf, label); } catch {}
  return buf.toString('latin1');
}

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
const nameOf = (p) => p.dispositionParameters?.filename || p.parameters?.name || null;

// Transforme la structure IMAP d'un message en listes JMAP (RFC 8621, § 4.1.4) :
// corps texte, corps HTML et pièces jointes.
export function flatten(root, blobOf) {
  const conv = (p) => ({
    partId: p.part || '1', blobId: blobOf(p.part || '1'), size: p.size || 0, type: p.type,
    name: nameOf(p), charset: p.parameters?.charset || null, disposition: p.disposition || null,
    cid: p.id ? p.id.replace(/^<|>$/g, '') : null, encoding: p.encoding || '7bit',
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

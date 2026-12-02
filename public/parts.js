// Ce que contient un courriel reçu : le texte de ses parties, et le nom sous lequel les montrer.
// Le serveur s'en sert aussi (lib/mime.js).

// « format=flowed » (RFC 3676) : une ligne qui finit par un espace continue sur la suivante. Sans cela, le texte reste
// coupé aux soixante-dix caractères de qui l'a écrit.
export const flowedOf = (type) => (/;\s*format\s*=\s*"?flowed\b/i.test(type || '') ? { delsp: /;\s*delsp\s*=\s*"?yes\b/i.test(type) } : null);
export function unflow(text, delsp = false) {
  const out = [];
  let open = -1; // profondeur de citation du paragraphe qui attend sa suite
  for (const raw of String(text).split(/\r?\n/)) {
    const depth = /^>*/.exec(raw)[0].length, line = raw.slice(depth).replace(/^ /, '');
    const sign = line === '-- ', more = !sign && line.endsWith(' '), body = more && delsp ? line.slice(0, -1) : line;
    if (open === depth && line && !sign) out[out.length - 1] += body;
    else out.push((depth ? '>'.repeat(depth) + (line ? ' ' : '') : '') + body);
    open = more ? depth : -1;
  }
  return out.join('\n');
}

// Un fichier de texte : UTF-8 s'il en a la forme, sinon l'alphabet des vieux logiciels d'ici.
export function textOf(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

// Les pièces qui ne servent qu'aux logiciels : une autre version du même texte (AMP, montre), une réaction (voir reaction.js),
// une signature, une annonce de chiffrement.
export const isAside = (a) => /^(?:text\/(?:x-amp-html|watch-html|vnd\.google\.email-reaction\+json)|application\/(?:pgp-signature|(?:x-)?pkcs7-signature|pgp-encrypted))$/i.test(a?.type || '');
// Un courriel dont tout le texte est d'un autre genre (« text/markdown », « text/enriched »…) : il se lit tel quel.
export function aloneOf({ textBody, htmlBody, attachments }) {
  if (textBody?.length || htmlBody?.length) return null;
  const a = attachments?.find((x) => !isAside(x));
  return a && /^text\//i.test(a.type) && !/^text\/(?:calendar|(?:x-)?vcard|directory|rtf|html|rfc822-headers)$/i.test(a.type) && a.disposition !== 'attachment' && (a.size || 0) < 5e5 ? a : null;
}
// Ce qu'il y a à dire d'un message que Harfang ne montre pas en entier : sa signature, ce qui l'a chiffré et où est son contenu.
export function shapeOf(e) {
  const find = (re) => (e.attachments || []).find((a) => re.test(a.type || '')), texts = [...(e.htmlBody || []), ...(e.textBody || [])].filter((p) => /^text\//i.test(p.type || ''));
  const signed = find(/^application\/pgp-signature$/i) ? 'PGP' : find(/^application\/(?:x-)?pkcs7-signature$/i) ? 'S/MIME' : '';
  const smime = find(/^application\/(?:x-)?pkcs7-mime$/i), pgp = find(/^application\/pgp-encrypted$/i);
  const inline = Object.values(e.bodyValues || {}).some((v) => /(?:^|[\n>])-----BEGIN PGP MESSAGE-----/.test(v?.value || ''));
  if (pgp || inline) return { signed, sealed: 'PGP', part: pgp ? find(/^application\/octet-stream$/i) || null : null };
  if (smime && (!texts.length || /^smime\.p7m$/i.test(smime.name || ''))) return { signed, sealed: 'S/MIME', part: smime };
  return { signed, sealed: '', part: null };
}

// Un nom de fichier ne contient ni caractère de commande, ni caractère qui en retourne l'ordre : sans cela, un
// programme « .exe » peut se lire « .pdf ».
export const tidyLine = (s) => String(s ?? '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ');
export const tidyName = (name) => tidyLine(name).replace(/ {2,}/g, ' ').trim();
// De même pour l'objet et les noms d'un courriel reçu : un caractère invisible y ferait lire autre chose que ce qui est écrit.
export function tidyMail(e) {
  for (const k of ['subject', 'preview']) if (typeof e?.[k] === 'string') e[k] = tidyLine(e[k]);
  for (const k of ['from', 'sender', 'to', 'cc', 'bcc', 'replyTo']) {
    for (const a of Array.isArray(e?.[k]) ? e[k] : []) { if (a?.name) a.name = tidyName(a.name); if (a?.email) a.email = tidyName(a.email); }
  }
  return e;
}
// Dans un document, une image qui a pour nom celui d'une fonction (« body », « createElement »…) en prend la place. On retire
// ces noms d'un texte venu d'ailleurs, avant de s'en servir. (À la page et à ses cadres seulement.)
const NAMED = 'img[name], form[name], embed[name], object[name], object[id], iframe[name]';
export function unnamed(doc) {
  for (const n of Document.prototype.querySelectorAll.call(doc, NAMED)) { n.removeAttribute('name'); if (n.tagName === 'OBJECT') n.removeAttribute('id'); }
  return doc;
}
// Le nom d'une personne. Un nom qui est lui-même une adresse, et pas la sienne, trompe : on montre alors la vraie.
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function personName(a) {
  const name = a?.name?.trim() || '', email = a?.email || '', bare = name.length < 320 ? name.replace(/^["'<( ]+/, '').replace(/["'>) ]+$/, '') : '';
  return !name || (email && ADDRESS.test(bare) && bare.toLowerCase() !== email.toLowerCase()) ? email : name;
}
const EXT = { 'message/rfc822': 'eml', 'text/calendar': 'ics', 'text/vcard': 'vcf', 'text/x-vcard': 'vcf', 'text/plain': 'txt', 'text/html': 'html', 'text/csv': 'csv', 'text/rfc822-headers': 'txt', 'message/delivery-status': 'txt', 'message/disposition-notification': 'txt',
  'application/pdf': 'pdf', 'application/zip': 'zip', 'application/pgp-signature': 'asc', 'application/pgp-keys': 'asc', 'application/pkcs7-signature': 'p7s', 'application/pkcs7-mime': 'p7m', 'application/json': 'json', 'application/msword': 'doc', 'application/rtf': 'rtf', 'text/rtf': 'rtf', 'text/markdown': 'md',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/heic': 'heic', 'image/tiff': 'tif', 'image/bmp': 'bmp', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/amr': 'amr', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'video/3gpp': '3gp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };
// Une pièce sans nom en reçoit un, avec l'extension de son type : sans elle, l'appareil ne saurait pas l'ouvrir.
// « label » : le mot à employer (« Pièce jointe », « Message joint »…).
export function partName(name, type, label) {
  const clean = tidyName(name);
  if (clean) return clean;
  const ext = EXT[String(type || '').toLowerCase()];
  return label + (ext ? '.' + ext : '');
}

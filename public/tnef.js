// winmail.dat : ce qu'Outlook envoie quand il garde pour lui la mise en forme d'un message (le format TNEF de Microsoft,
// MS-OXTNEF). Les pièces jointes y sont enfermées ; on les en sort pour les ouvrir comme les autres. S'il n'y en a aucune, le
// texte mis en forme (RTF, MS-OXRTFCP), quand il y est, devient « message.rtf ». Le fichier reçu n'est jamais modifié.
// Lu par le serveur (server.js), qui sert chaque pièce avec les mêmes précautions que les autres pièces jointes.

const SIGNATURE = 0x223e9f78;
const MESSAGE = 1, ATTACHMENT = 2;
// Les attributs lus ; les autres sont sautés.
const OEM_CODEPAGE = 0x00069007, MSG_PROPS = 0x00069003, REND_DATA = 0x00069002, ATTACH_TITLE = 0x00018010, ATTACH_DATA = 0x0006800f, ATTACH_PROPS = 0x00069005;
// Les propriétés MAPI lues.
const RTF_COMPRESSED = 0x1009, ATTACH_DATA_OBJ = 0x3701, ATTACH_FILENAME = 0x3704, ATTACH_METHOD = 0x3705, ATTACH_LONG_FILENAME = 0x3707, ATTACH_MIME_TAG = 0x370e, DISPLAY_NAME = 0x3001;
const BY_VALUE = 1;
// Les types MAPI de longueur fixe (en octets, avant le bourrage à 4) et ceux de longueur variable.
const FIXED = { 0x0002: 2, 0x0003: 4, 0x0004: 4, 0x0005: 8, 0x0006: 8, 0x0007: 8, 0x000a: 4, 0x000b: 2, 0x0014: 8, 0x0040: 8, 0x0048: 16 };
const STRING8 = 0x001e, UNICODE = 0x001f, BINARY = 0x0102, OBJECT = 0x000d;
const VARIABLE = new Set([STRING8, UNICODE, BINARY, OBJECT]);
const MULTI = 0x1000;
const pad = (n) => (n + 3) & ~3;

// L'alphabet d'Outlook (sa « page de code ») pour les noms écrits sur un octet.
const LABELS = { 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 866: 'ibm866', 20866: 'koi8-r', 21866: 'koi8-u', 65001: 'utf-8' };
function decoder(cp) {
  const label = LABELS[cp] || (cp >= 1250 && cp <= 1258 ? `windows-${cp}` : cp >= 28591 && cp <= 28606 ? `iso-8859-${cp - 28590}` : 'windows-1252');
  try { return new TextDecoder(label); } catch { return new TextDecoder('windows-1252'); }
}
const upTo0 = (s) => s.split('\0')[0];
const narrow = (b, cp) => upTo0(decoder(cp).decode(b));
const wide = (b) => upTo0(new TextDecoder('utf-16le').decode(b));

// Une liste de propriétés MAPI : id → { type, values }. Ce qui ne se lit plus (fichier tronqué, type inconnu) arrête la
// lecture ; ce qui a été lu reste.
function mapi(d, cp) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), out = new Map();
  let p = 0;
  const need = (n) => { if (n < 0 || p + n > d.length) throw new RangeError('tronqué'); };
  const u32 = () => { need(4); const x = v.getUint32(p, true); p += 4; return x; };
  try {
    const count = u32();
    for (let i = 0; i < count; i++) {
      need(4);
      const type = v.getUint16(p, true), id = v.getUint16(p + 2, true);
      p += 4;
      if (id >= 0x8000) { need(16); p += 16; if (u32() === 0) u32(); else { const n = u32(); need(n); p += pad(n); } } // propriété nommée
      const base = type & ~MULTI, values = [];
      if (VARIABLE.has(base)) {
        const n = u32();
        if (n > 1024) break;
        for (let k = 0; k < n; k++) {
          const size = u32();
          need(size);
          const b = d.subarray(p, p + size);
          p += pad(size);
          values.push(base === UNICODE ? wide(b) : base === STRING8 ? narrow(b, cp) : base === OBJECT ? b.subarray(16) : b);
        }
      } else if (FIXED[base] != null) {
        const n = type & MULTI ? u32() : 1, size = FIXED[base];
        if (n > 4096) break;
        for (let k = 0; k < n; k++) {
          need(pad(size));
          values.push(size === 4 ? v.getUint32(p, true) : size === 2 ? v.getUint16(p, true) : d.subarray(p, p + size));
          p += pad(size);
        }
      } else break;
      out.set(id, { type: base, values });
    }
  } catch { /* tronqué */ }
  return out;
}

// Le texte RTF compressé d'Outlook (« LZFu »), ou laissé tel quel (« MELA »).
const PREBUF = '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx';
export function rtfOf(b) {
  if (!b || b.length < 16) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const comp = v.getUint32(0, true), kind = v.getUint32(8, true), end = Math.min(b.length, comp + 4);
  // Jamais plus que ce que le fichier peut donner (une référence de 2 octets donne au plus 17 octets).
  const raw = Math.min(v.getUint32(4, true), (end - 16) * 9);
  if (kind === 0x414c454d) return b.slice(16, 16 + raw);
  if (kind !== 0x75465a4c || raw <= 0) return null;
  const dict = new Uint8Array(4096), out = new Uint8Array(raw);
  for (let i = 0; i < PREBUF.length; i++) dict[i] = PREBUF.charCodeAt(i);
  let w = PREBUF.length, o = 0, p = 16;
  const put = (c) => { out[o++] = c; dict[w] = c; w = (w + 1) & 4095; };
  while (p < end && o < raw) {
    const flags = b[p++];
    for (let bit = 0; bit < 8 && p < end && o < raw; bit++) {
      if (!(flags & (1 << bit))) { put(b[p++]); continue; }
      if (p + 1 >= end) return out.slice(0, o);
      const ref = (b[p] << 8) | b[p + 1];
      p += 2;
      let at = ref >> 4;
      if (at === w) return out.slice(0, o); // la fin
      for (let k = (ref & 15) + 2; k > 0 && o < raw; k--) { put(dict[at]); at = (at + 1) & 4095; }
    }
  }
  return out.slice(0, o);
}

const TYPES = {
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', rtf: 'application/rtf', htm: 'text/html', html: 'text/html', xml: 'application/xml',
  json: 'application/json', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', svg: 'image/svg+xml', doc: 'application/msword', dot: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation', zip: 'application/zip',
  '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar', ics: 'text/calendar', vcf: 'text/vcard', eml: 'message/rfc822',
  msg: 'application/vnd.ms-outlook', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime',
};
export const typeOfName = (name) => TYPES[(/\.([a-z0-9]{1,5})$/i.exec(name || '') || [])[1]?.toLowerCase()] || 'application/octet-stream';
const tidy = (s) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').split(/[\\/]/).pop().trim().slice(0, 200);

// Rend { files: [{ name, type, data, body? }], skipped } — « skipped » : les pièces qu'on ne sait pas sortir (un message joint,
// un objet OLE, un lien vers un fichier) —, ou null si ce n'est pas un winmail.dat.
export function unpackTnef(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (b.length < 6) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.getUint32(0, true) !== SIGNATURE) return null;
  let p = 6, cp = 1252, at = null, rtf = null;
  const all = [];
  while (p + 9 <= b.length) {
    const level = b[p], id = v.getUint32(p + 1, true), len = v.getUint32(p + 5, true), start = p + 9, end = start + len;
    if ((level !== MESSAGE && level !== ATTACHMENT) || end > b.length) break;
    const data = b.subarray(start, end);
    p = end + 2;
    if (id === OEM_CODEPAGE && len >= 4) cp = v.getUint32(start, true);
    else if (level === MESSAGE && id === MSG_PROPS) { const x = mapi(data, cp).get(RTF_COMPRESSED); if (x?.type === BINARY && x.values[0]) rtf = x.values[0]; }
    else if (level === ATTACHMENT) {
      if (id === REND_DATA) all.push(at = { props: new Map() });
      else if (!at) continue;
      else if (id === ATTACH_TITLE) at.title = narrow(data, cp);
      else if (id === ATTACH_DATA) at.data = data;
      else if (id === ATTACH_PROPS) at.props = mapi(data, cp);
    }
  }
  const files = [];
  let skipped = 0;
  for (const a of all) {
    const one = (k) => a.props.get(k)?.values[0], method = typeof one(ATTACH_METHOD) === 'number' ? one(ATTACH_METHOD) : BY_VALUE;
    const obj = a.props.get(ATTACH_DATA_OBJ), data = a.data || (obj?.type === BINARY ? obj.values[0] : null);
    if (method !== BY_VALUE || !data) { skipped++; continue; }
    const text = (k) => (typeof one(k) === 'string' ? one(k) : '');
    const name = tidy(text(ATTACH_LONG_FILENAME) || a.title || text(ATTACH_FILENAME) || text(DISPLAY_NAME)) || `fichier-${files.length + 1}`;
    const tag = text(ATTACH_MIME_TAG).trim().toLowerCase();
    files.push({ name, type: /^[\w.+-]+\/[\w.+-]+$/.test(tag) ? tag : typeOfName(name), data });
  }
  if (!files.length && rtf) {
    const body = rtfOf(rtf);
    if (body?.length) files.push({ name: 'message.rtf', type: 'application/rtf', data: body, body: true });
  }
  return { files, skipped };
}

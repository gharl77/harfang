// Fabrique un winmail.dat (TNEF) pour les essais, comme Outlook l'écrit (MS-OXTNEF) : des pièces par valeur, d'autres qu'on ne
// sait pas sortir (un objet OLE), et le texte du message en RTF. Quelques propriétés de plus (nommée, date, booléen) obligent la
// lecture à les sauter comme il faut.
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const pad4 = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
function attr(level, id, data) {
  let sum = 0;
  for (const x of data) sum = (sum + x) & 0xffff;
  return Buffer.concat([Buffer.from([level]), u32(id), u32(data.length), data, u16(sum)]);
}
// [type, id, valeur] ; un id ≥ 0x8000 est une propriété nommée (par son nom).
function prop([type, id, value]) {
  const head = [u16(type), u16(id)];
  if (id >= 0x8000) { const name = Buffer.from('Harfang\0', 'utf16le'); head.push(Buffer.alloc(16, 7), u32(1), u32(name.length), pad4(name)); }
  if (type === 0x0003) return Buffer.concat([...head, u32(value)]);
  if (type === 0x000b) return Buffer.concat([...head, u16(value ? 1 : 0), Buffer.alloc(2)]);
  if (type === 0x0040) return Buffer.concat([...head, Buffer.alloc(8, 1)]);
  const data = type === 0x001f ? Buffer.from(value + '\0', 'utf16le') : type === 0x001e ? Buffer.from(value + '\0', 'latin1') : Buffer.from(value);
  return Buffer.concat([...head, u32(1), u32(data.length), pad4(data)]);
}
const props = (list) => Buffer.concat([u32(list.length), ...list.map(prop)]);

// files : [{ name, title?, titleBytes?, data, type?, method?, long? }] ; rtf : les octets de PR_RTF_COMPRESSED.
export function tnef({ files = [], rtf = null, codepage = 1252 } = {}) {
  const parts = [u32(0x223e9f78), u16(0x0001)];
  parts.push(attr(1, 0x00089006, u32(0x00010000)));
  parts.push(attr(1, 0x00069007, Buffer.concat([u32(codepage), u32(0)])));
  parts.push(attr(1, 0x00078008, Buffer.from('IPM.Microsoft Mail.Note\0', 'latin1')));
  parts.push(attr(1, 0x00018004, Buffer.from('Rapport\0', 'latin1')));
  parts.push(attr(1, 0x00069003, props([[0x0003, 0x8001, 42], [0x0040, 0x0039, 0], [0x000b, 0x0057, true], [0x001e, 0x0037, 'Rapport'], ...(rtf ? [[0x0102, 0x1009, rtf]] : [])])));
  for (const f of files) {
    parts.push(attr(2, 0x00069002, Buffer.concat([u16(f.method === 6 ? 2 : 1), u32(0xffffffff), u16(0), u16(0), u32(0)])));
    parts.push(attr(2, 0x00018010, f.titleBytes ? Buffer.concat([f.titleBytes, Buffer.from([0])]) : Buffer.from((f.title ?? f.name) + '\0', 'latin1')));
    if (f.data != null) parts.push(attr(2, 0x0006800f, Buffer.from(f.data)));
    parts.push(attr(2, 0x00069005, props([[0x0003, 0x3705, f.method ?? 1], ...(f.long === false ? [] : [[0x001f, 0x3707, f.name]]), ...(f.type ? [[0x001e, 0x370e, f.type]] : []), [0x000b, 0x7ffe, false]])));
  }
  return Buffer.concat(parts);
}
// L'exemple de MS-OXRTFCP (3.1.1) : « {\rtf1\ansi\ansicpg1252\pard hello world}\r\n », compressé.
export const RTF_SAMPLE = Buffer.from('2d0000002b0000004c5a4675f1c5c7a703000a0072637067313235423' + '20af32068656c0900206277' + '05b06c647d0a800fa0', 'hex');
export const RTF_PLAIN = '{\\rtf1\\ansi\\ansicpg1252\\pard hello world}\r\n';

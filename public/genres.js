// Le genre d'une pièce jointe (image, PDF, document…), et ce qui compte comme un fichier : ni une signature, ni une
// invitation, ni un logo glissé dans le texte du message. Partagé avec les essais (scripts/tenue-test.mjs).
import { isAside } from './parts.js';

const ext = (name) => (/\.([a-z0-9]{1,8})$/i.exec(String(name || '').trim())?.[1] || '').toLowerCase();
const IMAGE = /^(?:jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/;
const DOC_TYPE = /^(?:application\/(?:msword|rtf|vnd\.openxmlformats-officedocument\.|vnd\.ms-(?:excel|powerpoint|word)|vnd\.oasis\.opendocument\.|vnd\.apple\.(?:pages|numbers|keynote)|x-iwork)|text\/(?:plain|csv|rtf|markdown|tab-separated-values))/;
const DOC_EXT = /^(?:docx?|docm|xlsx?|xlsm|pptx?|odt|ods|odp|rtf|txt|csv|tsv|md|pages|numbers|key)$/;

// « image », « pdf », « doc » (traitement de texte, tableur, présentation, texte) ou « other ». Un fichier envoyé sans
// genre précis (application/octet-stream) se reconnaît à son extension.
export function kindOf(a) {
  const type = String(a?.type || '').toLowerCase().split(';')[0].trim(), x = ext(a?.name);
  const vague = !type || type === 'application/octet-stream';
  if (type.startsWith('image/') ? type !== 'image/svg+xml' : vague && IMAGE.test(x)) return 'image';
  if (type === 'application/pdf' || (vague && x === 'pdf')) return 'pdf';
  if (DOC_TYPE.test(type) || (vague && DOC_EXT.test(x))) return 'doc';
  return 'other';
}

// Ce qui ne se range pas avec les fichiers : signatures et chiffrement, invitations, avis de remise, et les petites images
// qu'un message affiche dans son texte (logos, signatures). Une photo glissée dans le texte, elle, compte.
const NOT_FILE = /^(?:text\/calendar|application\/ics|message\/(?:delivery-status|disposition-notification|global-delivery-status)|text\/rfc822-headers)$/i;
export const isFile = (a) => !!a && !isAside(a) && !NOT_FILE.test(String(a.type || '').split(';')[0].trim())
  && !(a.cid && a.disposition !== 'attachment' && /^image\//i.test(a.type || '') && (a.size || 0) < 100e3);

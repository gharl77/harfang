// Avis de nouvelle connexion. Quand Harfang s'ouvre au nom d'une personne sur un appareil, ou dans un navigateur, où elle ne
// s'était encore jamais connectée, elle en est avertie : un message dans sa boîte de réception (ses notifications de nouveau
// courrier l'annoncent, et ses autres logiciels de courriel le montrent aussi), et, avec les comptes locaux, une notification sur
// ses autres appareils. Rien la toute première fois qu'une personne entre (il n'y aurait rien à comparer), ni si elle a coupé
// l'avis (réglage « signinAlert »). Le lien du message vient seulement de PUBLIC_URL, jamais de l'adresse que la demande dit
// viser : celle-là, qui se connecte la choisit.
import net from 'node:net';
import { plainMime } from '../public/rsvp.js';
import { deviceOf } from './appareils.js';

const W = {
  fr: {
    subject: 'Nouvelle connexion à Harfang : {0}', title: 'Nouvelle connexion à Harfang', unknown: 'appareil inconnu',
    push: '{0}, {1}.\nCe n’est pas vous ? Touchez pour voir vos appareils.',
    intro: 'Harfang vient de s’ouvrir à votre nom sur un appareil, ou dans un navigateur, où vous ne vous étiez pas encore connecté.',
    device: 'Appareil : {0}', when: 'Quand : {0}', ip: 'Adresse IP : {0}',
    yes: 'Si c’était vous, il n’y a rien à faire.',
    no: 'Sinon, ouvrez Harfang, puis {0} : déconnectez cet appareil, puis changez {1}.',
    whereLocal: 'Paramètres → Profil et sécurité → Appareils connectés', whereFixed: 'Paramètres → Compte → Appareils connectés',
    pwLocal: 'votre mot de passe Harfang', pwFixed: 'le mot de passe de votre compte de courriel',
    off: 'Ces avis se coupent au même endroit.',
  },
  en: {
    subject: 'New sign-in to Harfang: {0}', title: 'New sign-in to Harfang', unknown: 'unknown device',
    push: '{0}, {1}.\nWasn’t you? Tap to see your devices.',
    intro: 'Harfang was just opened in your name on a device, or in a browser, where you had never signed in before.',
    device: 'Device: {0}', when: 'When: {0}', ip: 'IP address: {0}',
    yes: 'If it was you, there’s nothing to do.',
    no: 'If not, open Harfang, then {0}: sign that device out, then change {1}.',
    whereLocal: 'Settings → Profile and security → Signed-in devices', whereFixed: 'Settings → Account → Signed-in devices',
    pwLocal: 'your Harfang password', pwFixed: 'your mail account password',
    off: 'These notices can be turned off in the same place.',
  },
};
const fill = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[+i]);
export const langOf = (accept) => (/^\s*fr\b/i.test(String(accept || '')) ? 'fr' : /^\s*[a-z]/i.test(String(accept || '')) ? 'en' : 'fr');

// Ce qu'on dit, dans la langue de la personne et à son heure.
export function signInWords({ lang = 'fr', ua = '', when = new Date(), zone = '', ip = '', local = false, link = '' }) {
  const w = W[lang] || W.fr, label = deviceOf(ua) || w.unknown;
  let date;
  try { date = new Intl.DateTimeFormat(lang === 'en' ? 'en-CA' : 'fr-CA', { dateStyle: 'full', timeStyle: 'short', ...(zone ? { timeZone: zone } : {}) }).format(when); } catch { date = when.toISOString(); }
  const text = [w.intro, '', fill(w.device, label), fill(w.when, date), ...(ip ? [fill(w.ip, ip)] : []), '', w.yes, '',
    fill(w.no, local ? w.whereLocal : w.whereFixed, local ? w.pwLocal : w.pwFixed), ...(link ? [link] : []), w.off, '', '— Harfang'].join('\n');
  return { label, subject: fill(w.subject, label), title: w.title, body: fill(w.push, label, date), text };
}

// Le message, déposé dans la boîte de réception du compte (« tools » : voir toolsOf dans server.js). « seen » : déjà lu, quand
// une notification l'a déjà dit.
export async function putInInbox(tools, { address, subject, text, seen = false }) {
  const r = await tools.call([['Mailbox/get', { accountId: tools.accountId, properties: ['role'] }, 'm']]);
  const inbox = r[0]?.[1]?.list?.find((b) => b.role === 'inbox');
  if (!inbox) throw new Error('boîte de réception introuvable');
  const email = /^[^\s@<>]+@[^\s@<>]+$/.test(address || '') ? address : 'harfang@harfang.invalid';
  const raw = plainMime({ from: { name: 'Harfang', email }, to: { email }, subject, text, headers: ['Auto-Submitted: auto-generated', 'X-Harfang: nouvelle-connexion'] });
  const { blobId } = await tools.upload(Buffer.from(raw, 'utf8'));
  const made = (await tools.call([['Email/import', { accountId: tools.accountId, emails: { n: { blobId, mailboxIds: { [inbox.id]: true }, keywords: seen ? { $seen: true } : {} } } }, 'i']]))[0]?.[1];
  if (!made?.created?.n) throw new Error(made?.notCreated?.n?.description || 'message refusé');
}

// L'adresse IP que l'avis montre. L'en-tête X-Forwarded-For, celui qui se connecte l'écrit comme il veut : il ne compte que si la
// demande arrive d'un mandataire du réseau local (Caddy, nginx… devant Harfang), et c'est alors l'adresse que ce mandataire y a
// ajoutée, la dernière qui n'est pas locale, qui est la bonne. Ce qui n'est pas une adresse IP ne s'écrit jamais dans l'avis.
const LOCAL_V4 = /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/;
const bare = (s) => String(s || '').trim().replace(/^\[([^\]]+)\](?::\d+)?$/, '$1').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1').replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, '$1');
const isLocal = (ip) => (net.isIPv4(ip) ? LOCAL_V4.test(ip) : ip === '::1' || /^f[cd][0-9a-f]{2}:|^fe[89ab][0-9a-f]:/i.test(ip));
export function seenIp(req) {
  const peer = bare(req.socket?.remoteAddress);
  const chain = String(req.headers?.['x-forwarded-for'] || '').split(',').map(bare).filter((s) => net.isIP(s));
  if (!chain.length || !isLocal(peer)) return net.isIP(peer) ? peer : '';
  return chain.reverse().find((ip) => !isLocal(ip)) || chain[0];
}

// L'adresse d'où vient une demande, pour les journaux, le journal des connexions et les limites d'essais : la même règle que
// pour l'avis. Avant, la première valeur de X-Forwarded-For comptait d'où qu'elle vienne : en changer à chaque essai suffisait
// pour ne jamais atteindre la limite par adresse, et n'importe quel texte s'écrivait dans les journaux.
export const clientIp = (req) => seenIp(req) || '?';
// La demande vient-elle du réseau de la maison (ou de ce serveur) ? Même règle que ci-dessus pour un mandataire.
export const fromNearby = (req) => { const ip = seenIp(req); return !!ip && isLocal(ip); };

// La clé des limites d'essais pour une adresse. Une adresse IPv6 se change à volonté dans le réseau /64 que reçoit chaque
// abonné (un appareil en change même de lui-même, pour la vie privée) : c'est ce réseau qui compte, comme une adresse IPv4.
export function ipKey(ip) {
  const s = String(ip || '').replace(/%.*$/, '');
  if (!net.isIPv6(s)) return s || '?';
  // Une adresse IPv4 écrite à la fin (::ffff:1.2.3.4, 64:ff9b::1.2.3.4) tient la place de deux mots, toujours après le /64.
  const words = (x) => (x ? x.split(':') : []).flatMap((w) => (w.includes('.') ? ['0', '0'] : [w]));
  const [head, tail] = s.split('::'), left = words(head), right = words(tail);
  const all = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return all.slice(0, 4).map((w) => parseInt(w, 16).toString(16)).join(':') + '::/64';
}

// Au plus cinq avis par personne et par heure : quelqu'un qui connaît le mot de passe ne remplit pas sa boîte.
const recent = new Map();
export function room(who, now = Date.now()) {
  const list = (recent.get(who) || []).filter((t) => now - t < 3600e3);
  if (list.length >= 5) { recent.set(who, list); return false; }
  list.push(now); recent.set(who, list);
  if (recent.size > 5000) recent.clear();
  return true;
}

// Le réseau de la maison, gardé au moment même de la connexion. Le serveur d'un compte se vérifie quand on l'ajoute (voir « hostsOk »
// dans local.js) ; mais un nom peut changer de réponse ensuite, et mener chez soi. Toutes les connexions de Harfang (fetch, IMAP,
// Sieve) demandent leur adresse à « dns.lookup » : on y refuse une adresse privée aux noms surveillés, ceux que donnent des personnes
// autres que l'administrateur. Un nom que l'administrateur utilise ou permet n'est jamais refusé.
import dns from 'node:dns';
import net from 'node:net';
import { inside, privateHost } from './agendas.js';

const plain = (h) => String(h || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
const watched = new Set();
let trusted = new Set(), tell = () => {}, laid = false;
const REFUSED = () => Object.assign(new Error('adresse du réseau local refusée'), { code: 'EPRIVATE' });

function lay() {
  if (laid) return;
  laid = true;
  const real = dns.lookup;
  dns.lookup = function lookup(host, opts, cb) {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    if (!guarded(host)) return real(host, opts, cb);
    const o = typeof opts === 'number' ? { family: opts } : opts || {};
    return real(host, { ...o, all: true }, (err, list) => {
      if (err) return cb(err);
      if (list.some((x) => inside(x.address))) { tell(plain(host)); return cb(REFUSED()); }
      return o.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
    });
  };
}
export const guarded = (host) => { const h = plain(host); return watched.has(h) && !trusted.has(h); };
// Les noms à surveiller, et ceux auxquels on se fie ; « note(nom) » : une connexion vient d'être refusée.
export function guardHosts(names, ok, note = tell) { for (const n of names) watched.add(plain(n)); trusted = new Set(ok.map(plain)); tell = note; lay(); }
export function guardHost(host) { watched.add(plain(host)); lay(); }
// Une adresse qu'un serveur donne lui-même (une redirection, un dossier) : elle ne mène pas au réseau de la maison, à moins qu'il y
// soit déjà. Le nom est surveillé comme le sien. (Même un serveur de l'administrateur : cette personne ne pourrait pas l'ajouter.)
export async function follows(from, next) {
  if (plain(from) === plain(next)) return true;
  if (guarded(from)) { if (net.isIP(plain(next)) ? inside(plain(next)) : await privateHost(next)) return false; guardHost(next); return true; }
  return !(await privateHost(next)) || privateHost(from);
}
// Un serveur que l'administrateur est en train d'ajouter.
export function trustHost(host) { trusted.add(plain(host)); }
// Pour ce qui cherche les adresses autrement (l'envoi, par nodemailer) : l'adresse vérifiée, à laquelle se connecter ; rien, si ce nom
// n'est pas surveillé.
export async function checkedAddress(host) {
  if (!guarded(host)) return null;
  const list = await dns.promises.lookup(plain(host), { all: true });
  if (list.some((x) => inside(x.address))) { tell(plain(host)); throw REFUSED(); }
  return (list.find((x) => x.family === 4) || list[0]).address;
}

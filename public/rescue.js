// Copie de secours de ce qu'on écrit. Tant que le serveur n'a pas le texte (hors ligne, panne), il n'est que dans la page ; un
// téléphone peut la fermer sans prévenir. On en garde donc une copie sur l'appareil, effacée dès que le brouillon est enregistré,
// et à la déconnexion. Elle n'est proposée qu'à la personne, et dans le compte, où elle a été écrite.
import { prefs } from './ui.js';

const PREFIX = 'harfang.secours.', ROOM = 1.2e6;
const keyOf = (id) => PREFIX + id;
// Un texte peut être ouvert dans un autre onglet : on le demande avant de le proposer ici.
const line = globalThis.BroadcastChannel ? new BroadcastChannel('harfang-secours') : null;
const open = new Set();
line?.addEventListener('message', ({ data }) => { if (data?.who && open.has(data.who)) line.postMessage({ here: data.who }); });
const elsewhere = (id) => new Promise((resolve) => {
  if (!line) return resolve(false);
  const hear = ({ data }) => { if (data?.here === id) done(true); };
  const timer = setTimeout(() => done(false), 500);
  function done(v) { clearTimeout(timer); line.removeEventListener('message', hear); resolve(v); }
  line.addEventListener('message', hear);
  line.postMessage({ who: id });
});

export const rescueId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('');
// « data.html » peut citer un très long message : s'il ne tient pas, on garde ce que la personne a écrit, sans la citation.
export function keepRescue(id, data) {
  open.add(id);
  const pack = (d) => JSON.stringify({ owner: prefs.owner, at: Date.now(), ...d });
  let text = pack(data);
  if (text.length > ROOM) {
    const doc = new DOMParser().parseFromString(data.html, 'text/html');
    for (const q of doc.querySelectorAll('.harfang-cite, img')) q.remove();
    text = pack({ ...data, html: doc.body.innerHTML, cut: true });
  }
  try { if (text.length <= 2 * ROOM) localStorage.setItem(keyOf(id), text); } catch { /* plus de place sur l'appareil */ }
}
export function dropRescue(id, closed = false) {
  if (closed) open.delete(id);
  try { localStorage.removeItem(keyOf(id)); } catch { /* rien à faire */ }
}
export async function findRescue(base) {
  let keys = [];
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)); } catch { return []; }
  const list = [];
  for (const k of keys) {
    const id = k.slice(PREFIX.length);
    let d = null;
    try { d = JSON.parse(localStorage.getItem(k)); } catch { /* abîmée */ }
    // D'une autre personne, ou illisible : on n'en garde rien. Vieille de deux mois : elle n'intéresse plus personne.
    if (!d || d.owner !== prefs.owner || Date.now() - d.at > 60 * 86400e3) { dropRescue(id); continue; }
    if (d.base !== base || open.has(id) || await elsewhere(id)) continue;
    list.push({ id, ...d });
  }
  return list.sort((x, y) => y.at - x.at);
}

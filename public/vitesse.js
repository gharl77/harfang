// Ce que la personne attend : l'ouverture de Harfang, une liste, un courriel, une recherche. Mesuré ici, réseau compris, puis envoyé
// par petits lots au serveur, qui en tient le compte par serveur de courriel (voir lib/vitesse.js) : une sorte et un temps, rien du
// contenu. Une attente pendant laquelle la page a été cachée ne compte pas : le navigateur la ralentit alors.
import { headersOf, mailPath } from './jmap.js';

const LOT = 40, WAIT = 30e3;
const waiting = new Map(); // compte (son chemin d'API) → [[sorte, ms]…]
let timer = 0, hiddenAt = document.visibilityState === 'visible' ? -1 : 0, typed = false;
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') hiddenAt = performance.now(); });

export function timed(kind, ms, base = mailPath('')) {
  if (!Number.isFinite(ms) || ms < 0 || ms > 600e3) return;
  const list = waiting.get(base) || [];
  list.push([kind, Math.round(ms)]);
  if (list.length > LOT) list.shift();
  waiting.set(base, list);
  clearTimeout(timer);
  timer = setTimeout(flush, WAIT);
}
function flush() {
  clearTimeout(timer);
  for (const [base, s] of waiting) fetch(base + '/vitesse', { method: 'POST', keepalive: true, headers: { ...headersOf(), 'Content-Type': 'application/json' }, body: JSON.stringify({ s }) }).catch(() => {});
  waiting.clear();
}
addEventListener('pagehide', flush);

// Un chronomètre : l'appeler mesure l'attente depuis sa création, sauf si la page a été cachée entre-temps, ou si « ok » est faux.
export function stopwatch(kind, base = mailPath('')) {
  const t0 = performance.now(), seen = document.visibilityState === 'visible';
  return (ok = true) => { if (ok && seen && hiddenAt < t0 && document.visibilityState === 'visible') timed(kind, performance.now() - t0, base); };
}
// L'ouverture de Harfang, depuis le moment où l'adresse a été demandée : une seule fois par page, et seulement si personne n'a eu à
// se connecter entre-temps (le temps de taper un mot de passe n'est pas une attente).
let opened = false;
export function openedNow() {
  if (opened || typed) return;
  opened = true;
  const nav = performance.getEntriesByType?.('navigation')?.[0];
  if (nav && !['navigate', 'reload'].includes(nav.type)) return;
  if (hiddenAt < 0 && document.visibilityState === 'visible') timed('demarrage', performance.now());
}
// La page de connexion s'est montrée : l'ouverture ne se mesure pas.
export const untimed = () => { typed = true; };

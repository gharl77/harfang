// Le lien avec le serveur Harfang : tient-il ? Coupé (avion, métro, serveur arrêté), la page le dit et réessaie d'elle-même ;
// revenu, ce qui attendait repart.
const listeners = new Set();
let down = false, timer = 0, wait = 0, leaving = false;
export const netDown = () => down;
// « fn(coupé) » : appelée quand le lien se coupe, et quand il revient.
export const onNet = (fn) => { listeners.add(fn); };
const tell = () => { for (const fn of listeners) fn(down); };

// Une réponse est arrivée…
export function reached() {
  if (!down) return;
  down = false;
  clearTimeout(timer);
  tell();
}
// … ou une demande n'a trouvé personne.
export function missed() {
  if (down || leaving) return;
  down = true; wait = 2000;
  tell();
  probe();
}
function probe(ms = wait) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!down) return;
    if (!document.hidden) {
      const ac = new AbortController(), late = setTimeout(() => ac.abort(), 8000);
      try { if ((await fetch('/healthz', { cache: 'no-store', signal: ac.signal })).ok) return reached(); } catch { /* toujours rien */ } finally { clearTimeout(late); }
    }
    wait = Math.min(15000, wait * 1.5);
    probe();
  }, ms);
}
// La personne demande d'actualiser : on réessaie maintenant, sans attendre le prochain essai prévu.
export const retryNow = () => { if (down) probe(0); };
// La page s'en va : ses demandes interrompues ne disent rien du réseau.
addEventListener('pagehide', () => { leaving = true; });
addEventListener('pageshow', () => { leaving = false; });
addEventListener('beforeunload', () => { leaving = true; setTimeout(() => { leaving = false; }, 3000); });
addEventListener('offline', missed);

// De retour : le réseau est revenu, l'appareil sort de veille, la page redevient visible après une longue absence. Ce qui était
// en route s'est peut-être perdu sans que rien ne le dise.
const wakers = new Set();
export const onWake = (fn) => { wakers.add(fn); };
const wake = (why) => { if (down) probe(200); for (const fn of wakers) fn(why); };
let tick = Date.now(), hiddenAt = 0;
setInterval(() => { const now = Date.now(), gap = now - tick; tick = now; if (gap > 45e3 && !document.hidden) wake('veille'); }, 10e3);
addEventListener('online', () => wake('réseau'));
addEventListener('pageshow', (e) => { if (e.persisted) wake('retour'); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  tick = Date.now();
  if (down || (hiddenAt && Date.now() - hiddenAt > 30e3)) wake('retour');
});

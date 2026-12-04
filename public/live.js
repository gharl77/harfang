// Le flux en direct : le serveur y signale ce qui change. Un seul par compte et par navigateur, quel que soit le nombre d'onglets :
// sans HTTP/2, un navigateur n'ouvre que six connexions par site, et six onglets les prendraient toutes. Ce fichier est à la fois
// un module de la page et le travailleur partagé (« SharedWorker ») que tous les onglets interrogent.
const DEAD = 50e3, CHECK = 10e3; // le serveur bat toutes les vingt secondes : au-delà, le flux n'est plus bon
const ASK = 20e3, ANSWER = 5e3;  // la page demande au travailleur partagé s'il est là ; il répond aussitôt

// Ce que dit un avis : « boxes » quand seuls des dossiers ont changé (JMAP : « Mailbox » sans « Email »), le plus souvent leurs
// nombres ; la page relit alors ses dossiers, pas sa liste. Sinon « state ».
const kindOf = (data) => {
  try {
    const all = Object.values(JSON.parse(data)?.changed || {}).map((x) => Object.keys(x || {}));
    return all.length && all.every((k) => k.length && k.every((x) => x === 'Mailbox')) ? 'boxes' : 'state';
  } catch { return 'state'; }
};

// Un flux, et de quoi le reprendre. « say » reçoit « state » (quelque chose a changé), « boxes » (des dossiers seulement, voir
// « kindOf ») ou « back » (repris après une coupure : on ne sait pas ce qui s'est passé entre-temps).
export class Stream {
  constructor(path, say) {
    this.path = path; this.say = say; this.es = null; this.at = Date.now(); this.was = false;
    this.open();
    this.timer = setInterval(() => this.check(), CHECK);
  }
  open() {
    clearTimeout(this.later);
    this.es?.close();
    const es = this.es = new EventSource(this.path), alive = () => { this.at = Date.now(); };
    this.at = Date.now();
    es.onopen = () => { alive(); if (this.was) this.say('back'); this.was = true; };
    es.addEventListener('harfang', alive);
    es.addEventListener('ping', alive);
    es.addEventListener('state', (ev) => { alive(); this.say(kindOf(ev.data)); });
    // Le navigateur reprend de lui-même, sauf si le serveur a refusé (session expirée, compte en panne).
    es.onerror = () => { if (this.es === es && es.readyState === EventSource.CLOSED) this.later = setTimeout(() => { if (this.es === es) this.open(); }, 30e3); };
  }
  check(now = false) {
    if (!this.es || (this.es.readyState === EventSource.CLOSED && !now)) return;
    if (now || Date.now() - this.at > DEAD) this.open();
  }
  close() { clearInterval(this.timer); clearTimeout(this.later); this.es?.close(); this.es = null; }
}

// ----- dans la page -----
// Rend { check, close }. Sans travailleur partagé (Chrome pour Android), la page tient son propre flux ; sur une adresse http,
// elle le rend quand on ne la regarde plus.
export function follow(path, say) {
  let port = null, own = null, over = false, heard = false, waiting = 0, tries = 0;
  const direct = () => { if (!over && !own) { own = new Stream(path, say); own.was = heard; } };
  const hide = () => {
    if (over || port) return;
    if (document.hidden && !isSecureContext) { own?.close(); own = null; heard = true; } else if (!document.hidden) direct();
  };
  const join = () => {
    const worker = new SharedWorker(import.meta.url, { type: 'module', name: 'harfang-direct' }), mine = port = worker.port;
    // Le travailleur n'a pas pu démarrer : on s'en passe.
    worker.onerror = () => { if (port === mine) { tries = 9; lost(); } };
    port.onmessage = ({ data }) => {
      if (over || port !== mine) return;
      if (data?.alive) { clearTimeout(waiting); waiting = 0; tries = 0; } else if (data?.say) say(data.say);
    };
    port.start();
    port.postMessage({ path });
    ask();
  };
  // Un navigateur peut fermer le travailleur sans le dire (un téléphone, page gardée en arrière-plan). Sans réponse, on en
  // rouvre un ; s'il ne répond pas davantage, la page tient son propre flux.
  const ask = () => {
    if (!port || over || waiting) return;
    port.postMessage({ ping: true });
    waiting = setTimeout(() => { waiting = 0; lost(); }, ANSWER);
  };
  function lost() {
    clearTimeout(waiting); waiting = 0;
    try { bye(); port?.close(); } catch { /* il n'est plus là */ }
    port = null;
    if (over) return;
    heard = true;
    if (++tries > 2) direct(); else { try { join(); } catch { port = null; direct(); } }
    say('back'); // ce qui s'est passé entre-temps, on ne le sait pas
  }
  const beat = setInterval(() => { if (!document.hidden) ask(); }, ASK);
  const bye = () => port?.postMessage({ path: '' });
  const again = (e) => { if (e.persisted && !over) { port?.postMessage({ path }); ask(); say('back'); } };
  try { if (globalThis.SharedWorker) join(); else direct(); } catch { port = null; direct(); }
  addEventListener('pagehide', bye);
  addEventListener('pageshow', again);
  document.addEventListener('visibilitychange', hide);
  return {
    // L'appareil sort de veille, ou le réseau a changé : le flux d'avant ne vaut sans doute plus rien.
    check(now = false) { if (port) { port.postMessage({ check: path, now }); ask(); } else own?.check(now); },
    close() {
      over = true;
      clearInterval(beat); clearTimeout(waiting);
      bye(); port?.close(); own?.close();
      removeEventListener('pagehide', bye); removeEventListener('pageshow', again); document.removeEventListener('visibilitychange', hide);
    },
  };
}

// ----- dans le travailleur partagé -----
if (typeof SharedWorkerGlobalScope !== 'undefined' && self instanceof SharedWorkerGlobalScope) {
  const streams = new Map(); // adresse → { stream, ports }
  const leave = (port) => {
    for (const [path, s] of streams) if (s.ports.delete(port) && !s.ports.size) { s.stream.close(); streams.delete(path); }
  };
  const enter = (port, path) => {
    let s = streams.get(path);
    if (!s) {
      s = { ports: new Set() };
      streams.set(path, s);
      s.stream = new Stream(path, (say) => { for (const p of s.ports) p.postMessage({ say }); });
    } else if (s.stream.es?.readyState === EventSource.CLOSED) s.stream.open(); // on s'est reconnecté
    s.ports.add(port);
  };
  self.onconnect = (e) => {
    const port = e.ports[0];
    port.onmessage = ({ data }) => {
      if (data?.ping) port.postMessage({ alive: true });
      else if (typeof data?.path === 'string') { leave(port); if (data.path) enter(port, data.path); }
      else if (data?.check) streams.get(data.check)?.stream.check(!!data.now);
    };
    port.start();
  };
}

// La vitesse telle que les personnes la vivent : combien de temps elles attendent l'ouverture de Harfang, une liste, un courriel, une
// recherche, un envoi. Mesurée dans la page (ce qu'on attend vraiment, réseau compris) et par Harfang (la part du serveur de courriel),
// par serveur de courriel, sur les dernières 24 heures. Rien du contenu, ni des adresses : un nom de serveur, une sorte de demande,
// un temps. Gardée dans le dossier de données (vitesse.json), pour qu'une mise à jour ne l'efface pas ; résumée dans le journal
// toutes les six heures (« vitesse.jour »).
import fs from 'node:fs';
import path from 'node:path';

export const KINDS = ['demarrage', 'liste', 'ouverture', 'recherche', 'envoi'];
const DAY = 24 * 3600e3;
const MOST = 600;        // mesures gardées, par série
const HOSTS = 50;        // serveurs suivis, au plus
const LONGEST = 10 * 60e3; // au-delà, ce n'est plus une attente mais un oubli (onglet en veille…)
const SAVE_EVERY = 10 * 60e3, TELL_EVERY = 6 * 3600e3;

// Le temps habituel (la médiane) et le temps des mauvais jours (neuf fois sur dix, on attend moins), en millisecondes.
export function statsOf(list, since = 0) {
  const ms = list.filter(([at]) => at >= since).map(([, v]) => v).sort((x, y) => x - y);
  if (!ms.length) return null;
  const rank = (q) => ms[Math.min(ms.length - 1, Math.max(0, Math.ceil(q * ms.length) - 1))];
  return { n: ms.length, med: rank(0.5), p90: rank(0.9) };
}

export function createSpeed({ log = () => {}, dataDir = '', now = () => Date.now(), timers = true } = {}) {
  const file = dataDir ? path.join(dataDir, 'vitesse.json') : '';
  // serveur → { page: { sorte: [[quand, ms]…] }, server: { … }, cold: { at, ms } }
  const hosts = new Map();
  const firsts = new Set(); // comptes dont la première liste depuis le démarrage est déjà mesurée
  let changed = false;
  try {
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
    const since = now() - DAY, clean = (l) => (Array.isArray(l) ? l.filter((x) => Array.isArray(x) && x[0] >= since && x[1] >= 0 && x[1] <= LONGEST).slice(-MOST) : []);
    for (const [host, h] of Object.entries(kept?.hosts || {}).slice(0, HOSTS)) {
      const side = (o) => Object.fromEntries(KINDS.map((k) => [k, clean(o?.[k])]).filter(([, l]) => l.length));
      hosts.set(host, { page: side(h.page), server: side(h.server), cold: h.cold?.at >= since && h.cold.ms >= 0 ? { at: h.cold.at, ms: h.cold.ms } : null });
    }
  } catch { /* rien de gardé, ou illisible : on repart de zéro */ }

  const hostOf = (host) => {
    const k = String(host || '').trim().toLowerCase().slice(0, 120);
    if (!k) return null;
    let h = hosts.get(k);
    if (!h) { if (hosts.size >= HOSTS) return null; h = { page: {}, server: {}, cold: null }; hosts.set(k, h); }
    return h;
  };
  // Une mesure. « who » : le compte (en mémoire seulement), pour reconnaître sa première liste depuis le démarrage, celle qui
  // part de rien.
  function note(host, kind, ms, { side = 'server', who = '' } = {}) {
    if (!KINDS.includes(kind) || !Number.isFinite(ms) || ms < 0 || ms > LONGEST || (side !== 'server' && side !== 'page')) return;
    const h = hostOf(host);
    if (!h) return;
    const list = (h[side][kind] ||= []), at = now();
    list.push([at, Math.round(ms)]);
    if (list.length > MOST) list.splice(0, list.length - MOST);
    if (side === 'server' && kind === 'liste' && who && !firsts.has(who)) {
      if (firsts.size > 5000) firsts.clear();
      firsts.add(who);
      h.cold = { at, ms: Math.round(ms) };
    }
    changed = true;
  }
  // Ce que l'administrateur voit : par serveur, chaque sorte de demande, dans la page et chez Harfang.
  function report() {
    const since = now() - DAY;
    return [...hosts].map(([host, h]) => ({
      host,
      cold: h.cold && h.cold.at >= since ? h.cold : null,
      kinds: KINDS.map((kind) => ({ kind, page: statsOf(h.page[kind] || [], since), server: statsOf(h.server[kind] || [], since) })).filter((k) => k.page || k.server),
    })).filter((x) => x.kinds.length || x.cold).sort((a, b) => count(b) - count(a));
  }
  const count = (x) => x.kinds.reduce((n, k) => n + (k.page?.n || 0) + (k.server?.n || 0), 0);
  // Une ligne par serveur dans le journal : « habituel/lent » dans la page, et entre parenthèses la part du serveur de courriel.
  function tell() {
    for (const x of report()) {
      const fields = { serveur: x.host };
      for (const k of x.kinds) fields[k.kind] = (k.page ? `${k.page.med}/${k.page.p90}` : '') + (k.server ? `(${k.server.med}/${k.server.p90})` : '') + ` n=${(k.page || k.server).n}`;
      if (x.cold) fields.froid = x.cold.ms;
      log('info', 'vitesse.jour', fields);
    }
  }
  function save() {
    if (!file || !changed) return;
    changed = false;
    const out = { hosts: Object.fromEntries([...hosts].map(([k, h]) => [k, h])) };
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify(out), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { changed = true; log('debug', 'vitesse.ecriture', { raison: e.code || e.message }); }
  }
  if (timers) {
    setInterval(save, SAVE_EVERY).unref();
    setInterval(tell, TELL_EVERY).unref();
  }
  return { note, report, tell, save };
}

// La sorte d'une demande que la page dit mesurer (en-tête X-Harfang-Mesure), parmi celles qu'on suit.
export const measuredKind = (v) => (['liste', 'ouverture', 'recherche'].includes(String(v || '')) ? String(v) : '');

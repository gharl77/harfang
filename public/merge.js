// Réglages tenus sur plusieurs appareils : chacun n'envoie que ce qu'il a changé, et le serveur l'ajoute à ce qu'il
// a. Un ordinateur resté ouvert n'efface donc pas ce que le téléphone a corrigé entre-temps.
// Partagé par l'interface et par le serveur ; rien ici ne dépend du navigateur.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const idOf = (x) => (x && typeof x === 'object' ? String(x.name) : String(x));
const KEY = /^[A-Za-z]{1,40}$/;
const safe = (id) => typeof id === 'string' && id.length <= 300 && id !== '__proto__';
// Une liste dont chaque élément se retouche à part (modèles, favoris), ou qui vaut en entier (boutons rapides).
const BY_ITEM = new Set(['templates', 'favs']);

// Ce qui sépare « next » de « base » : une suite de petites retouches.
//   ['set', clé, valeur]   ['put', clé, élément, valeur, 'map' | 'list']   ['del', clé, élément, null, 'map' | 'list']
export function diffPrefs(base, next, keys) {
  const ops = [];
  for (const k of keys) {
    const a = base?.[k], b = next[k];
    if (b === undefined || same(a, b)) continue;
    const list = Array.isArray(b), map = !list && b && typeof b === 'object';
    if ((list && BY_ITEM.has(k) && (a === undefined || Array.isArray(a))) || (map && (a === undefined || (a && typeof a === 'object' && !Array.isArray(a))))) {
      const kind = list ? 'list' : 'map';
      const of = (v) => new Map(list ? (v || []).map((x) => [idOf(x), x]) : Object.entries(v || {}));
      const A = of(a), B = of(b);
      for (const [id, v] of B) if (!same(A.get(id), v)) ops.push(['put', k, id, v, kind]);
      for (const id of A.keys()) if (!B.has(id)) ops.push(['del', k, id, null, kind]);
    } else ops.push(['set', k, b]);
  }
  return ops;
}

// Applique ces retouches à « data », sans y toucher : renvoie le résultat.
export function applyOps(data, ops) {
  const out = { ...data };
  for (const op of Array.isArray(ops) ? ops : []) {
    const [what, k, id, v, kind] = Array.isArray(op) ? op : [];
    if (typeof k !== 'string' || !KEY.test(k)) continue;
    if (what === 'set') { out[k] = id; continue; }
    if ((what !== 'put' && what !== 'del') || !safe(id)) continue;
    if (kind === 'list') {
      const list = Array.isArray(out[k]) ? [...out[k]] : [], at = list.findIndex((x) => idOf(x) === id);
      if (what === 'del') { if (at >= 0) list.splice(at, 1); } else if (at >= 0) list[at] = v; else list.push(v);
      out[k] = list;
    } else {
      const map = out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? { ...out[k] } : {};
      if (what === 'del') delete map[id]; else map[id] = v;
      out[k] = map;
    }
  }
  return out;
}

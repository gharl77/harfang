// Un annuaire (DNS) factice, pour les essais : les noms de NOMS (JSON : { nom: adresse }) y répondent. « public » : une adresse publique
// quand on la demande pour vérifier, et la machine elle-même (::1) quand on s'y connecte. À charger avant Harfang (node --import).
import dns from 'node:dns';
import fs from 'node:fs';
const said = (h) => { try { return JSON.parse(fs.readFileSync(process.env.NOMS, 'utf8'))[h]; } catch { return undefined; } };
const { lookup } = dns, ask = dns.promises.lookup;
dns.promises.lookup = async (h, o) => { const m = said(h); if (!m) return ask(h, o); const a = { address: m === 'public' ? FAR : m, family: 4 }; return o?.all ? [a] : a; };
const FAR = '93.184.216.34';
const base = (h, o, cb) => {
  if (typeof o === 'function') { cb = o; o = {}; }
  const m = said(h);
  if (!m) return lookup(h, o, cb);
  const a = { address: m === 'public' ? FAR : m, family: 4 };
  return process.nextTick(() => (o?.all ? cb(null, [a]) : cb(null, a.address, a.family)));
};
// Harfang pose sa garde par-dessus (voir lib/voisins.js) : elle voit l'adresse publique, et la connexion, la machine elle-même.
let over = null, within = false;
const outer = (h, o, cb) => {
  if (typeof o === 'function') { cb = o; o = {}; }
  if (within) return base(h, o, cb);
  const through = (...a) => { within = true; try { return (over || base)(...a); } finally { within = false; } };
  return through(h, { ...(typeof o === 'object' ? o : {}), all: true }, (e, list) => {
    if (e) return cb(e);
    const to = list.map((x) => (x.address === FAR ? { address: '::1', family: 6 } : x));
    return o?.all ? cb(null, to) : cb(null, to[0].address, to[0].family);
  });
};
Object.defineProperty(dns, 'lookup', { configurable: true, get: () => outer, set: (f) => { over = f; } });

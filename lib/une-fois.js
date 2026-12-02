// Une demande qui envoie ou qui crée porte un numéro. Si elle revient, elle n'est pas faite une seconde fois : un navigateur la refait de
// lui-même quand la connexion se ferme avant la réponse (passage du Wi-Fi au cellulaire, mandataire qui redémarre). Elle reçoit alors la
// réponse de la première, même si celle-ci n'est pas encore arrivée.
const KEPT = 10 * 60e3, MOST = 1000;
export const numbered = (key) => typeof key === 'string' && /^[\w-]{16,64}$/.test(key);

// « once(qui, numéro, faire, garder) » : « garder(réponse) » dit si elle vaut pour la suite. Un refus qui n'a rien fait (session finie,
// demande mal formée, trop de demandes) ne vaut rien ; une panne en cours de route, elle, a pu tout faire.
export function createOnce({ kept = KEPT, most = MOST } = {}) {
  const all = new Map();
  return (who, key, make, keep = () => true) => {
    if (!numbered(key)) return make();
    const k = who + '\0' + key, now = Date.now();
    for (const [x, o] of all) { if (now - o.at < kept && all.size <= most) break; all.delete(x); }
    const had = all.get(k);
    if (had) return had.out;
    const out = (async () => make())();
    all.set(k, { at: now, out });
    out.then((r) => { if (!keep(r)) all.delete(k); }, (e) => { if (e?.status && e.status < 500) all.delete(k); });
    return out;
  };
}

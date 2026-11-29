// Accès au serveur : appels d'API, JMAP, pièces jointes.
const hooks = { unauthorized: null };
export const onUnauthorized = (fn) => { hooks.unauthorized = fn; };

export async function api(path, opts = {}) {
  const headers = { 'X-Harfang': '1', ...(typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...opts.headers };
  let r;
  try { r = await fetch(path, { ...opts, headers }); } catch { throw new Error('Connexion au serveur impossible'); }
  const data = await r.json().catch(() => null);
  if (r.status === 401) {
    hooks.unauthorized?.();
    const e = new Error(data?.error || 'Session expirée');
    e.auth = true;
    throw e;
  }
  if (!r.ok) throw new Error(data?.error || data?.detail || 'Erreur ' + r.status);
  return data;
}

// Note de diagnostic envoyée au journal du serveur (état technique seulement).
export const diag = (event, detail = '') => { fetch('/api/log', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ event, detail: String(detail) }) }).catch(() => {}); };
const P = 'urn:ietf:params:jmap:';
export const CAP = { sieve: P + 'sieve', vacation: P + 'vacationresponse', quota: P + 'quota', contacts: P + 'contacts', calendars: P + 'calendars' };
let serverCaps = new Set();
export const setCaps = (list) => { serverCaps = new Set(list || []); };
export const has = (cap) => serverCaps.has(cap);
// Renvoie les réponses indexées par identifiant d'appel ; lève une erreur au premier échec.
// « extra » : capacités supplémentaires à déclarer pour cet appel (carnet, agenda, règles…).
export async function jmap(calls, extra = []) {
  const using = [P + 'core', P + 'mail', ...(serverCaps.size === 0 || serverCaps.has(P + 'submission') ? [P + 'submission'] : []), ...extra];
  const out = await api('/api/jmap', { method: 'POST', body: JSON.stringify({ using, methodCalls: calls }) });
  const map = {};
  for (const [name, args, id] of out.methodResponses || []) {
    if (name === 'error') throw new Error(args.description || args.type || 'Erreur JMAP');
    for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) {
      const bad = args[k] && Object.values(args[k])[0];
      if (!bad) continue;
      // Le serveur nomme souvent la propriété fautive : on la montre, avec la méthode concernée.
      const props = Array.isArray(bad.properties) && bad.properties.length ? ` (${bad.properties.join(', ')})` : '';
      const err = new Error(`${bad.description || bad.type || 'Opération refusée'}${props} — ${name}`);
      err.jmap = { method: name, type: bad.type, properties: bad.properties || [] };
      throw err;
    }
    if (!(id in map)) map[id] = args;
  }
  return map;
}
export const ref = (resultOf, name, path) => ({ resultOf, name, path });

export function blobUrl(blobId, name = 'fichier', type = '', download = false) {
  return `/api/blob/${encodeURIComponent(blobId)}/${encodeURIComponent(name || 'fichier')}?type=${encodeURIComponent(type || '')}${download ? '&dl=1' : ''}`;
}
export async function upload(file) {
  return api('/api/upload', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
}
export async function blobText(blobId) {
  const r = await fetch(blobUrl(blobId, 'texte.txt', 'text/plain'));
  if (!r.ok) throw new Error('Pièce introuvable');
  return r.text();
}

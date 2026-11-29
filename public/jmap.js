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

const USING = ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail', 'urn:ietf:params:jmap:submission'];
// Renvoie les réponses indexées par identifiant d'appel ; lève une erreur au premier échec.
export async function jmap(calls) {
  const out = await api('/api/jmap', { method: 'POST', body: JSON.stringify({ using: USING, methodCalls: calls }) });
  const map = {};
  for (const [name, args, id] of out.methodResponses || []) {
    if (name === 'error') throw new Error(args.description || args.type || 'Erreur JMAP');
    for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) {
      const bad = args[k] && Object.values(args[k])[0];
      if (bad) throw new Error(bad.description || bad.type || 'Opération refusée');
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

// Accès au serveur : appels d'API, JMAP, pièces jointes.
const hooks = { unauthorized: null };
export const onUnauthorized = (fn) => { hooks.unauthorized = fn; };

// ---------- traces ----------
// Console du navigateur : les erreurs y sont toujours écrites ; le détail de chaque appel n'apparaît
// qu'en mode débogage (Réglages → Apparence, ou localStorage « harfang.debug » = 1).
export const debugOn = () => { try { return localStorage.getItem('harfang.debug') === '1'; } catch { return false; } };
export const setDebug = (on) => { try { if (on) localStorage.setItem('harfang.debug', '1'); else localStorage.removeItem('harfang.debug'); } catch {} };
export const trace = {
  debug: (...a) => { if (debugOn()) console.debug('%c[harfang]', 'color:#2f5a9e;font-weight:bold', ...a); },
  info: (...a) => console.info('[harfang]', ...a),
  warn: (...a) => console.warn('[harfang]', ...a),
  error: (...a) => console.error('[harfang]', ...a),
};

export async function api(path, opts = {}) {
  const headers = { 'X-Harfang': '1', ...(typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...opts.headers };
  const started = performance.now();
  let r;
  try { r = await fetch(path, { ...opts, headers }); } catch (e) { trace.warn(`${opts.method || 'GET'} ${path} : réseau indisponible`, e.message); throw new Error('Connexion au serveur impossible'); }
  const data = await r.json().catch(() => null);
  trace.debug(`${opts.method || 'GET'} ${path} → ${r.status} (${Math.round(performance.now() - started)} ms)`);
  if (r.status === 401) {
    hooks.unauthorized?.();
    const e = new Error(data?.error || 'Session expirée');
    e.auth = true; e.data = data;
    throw e;
  }
  if (!r.ok) { trace.warn(`${opts.method || 'GET'} ${path} → ${r.status}`, data?.error || ''); throw new Error(data?.error || data?.detail || 'Erreur ' + r.status); }
  return data;
}

// Note envoyée au journal du serveur (état technique seulement, jamais de contenu de courriel).
export const diag = (event, detail = '', level = 'info') => {
  trace.debug(`journal du serveur : ${event}`, detail);
  fetch('/api/log', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ event, detail: String(detail), level }) }).catch(() => {});
};
// En mode comptes locaux, les appels de courriel visent le compte ouvert : /api/a/<compte>/…
let mailBase = '/api';
export const setAccount = (id) => { mailBase = id ? `/api/a/${encodeURIComponent(id)}` : '/api'; };
export const mailPath = (sub) => mailBase + sub;
export const BLOB_PATH = /^\/api\/(?:a\/[\w-]+\/)?blob\//;
const P = 'urn:ietf:params:jmap:';
export const CAP = { sieve: P + 'sieve', vacation: P + 'vacationresponse', quota: P + 'quota', contacts: P + 'contacts', calendars: P + 'calendars' };
let serverCaps = new Set();
export const setCaps = (list) => { serverCaps = new Set(list || []); };
export const has = (cap) => serverCaps.has(cap);
// Renvoie les réponses indexées par identifiant d'appel ; lève une erreur au premier échec.
// « extra » : capacités supplémentaires à déclarer pour cet appel (carnet, agenda, règles…).
export async function jmap(calls, extra = []) {
  const using = [P + 'core', P + 'mail', ...(serverCaps.size === 0 || serverCaps.has(P + 'submission') ? [P + 'submission'] : []), ...extra];
  trace.debug('JMAP →', calls.map((c) => c[0]).join(', '));
  const out = await api(mailBase + '/jmap', { method: 'POST', body: JSON.stringify({ using, methodCalls: calls }) });
  const map = {};
  for (const [name, args, id] of out.methodResponses || []) {
    if (name === 'error') { trace.warn('JMAP : erreur', args.type, args.description || ''); throw new Error(args.description || args.type || 'Erreur JMAP'); }
    for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) {
      const bad = args[k] && Object.values(args[k])[0];
      if (!bad) continue;
      // Le serveur nomme souvent la propriété fautive : on la montre, avec la méthode concernée.
      const props = Array.isArray(bad.properties) && bad.properties.length ? ` (${bad.properties.join(', ')})` : '';
      const err = new Error(`${bad.description || bad.type || 'Opération refusée'}${props} — ${name}`);
      err.jmap = { method: name, type: bad.type, properties: bad.properties || [] };
      trace.warn(`JMAP : ${name} refusé`, bad.type, bad.description || '', bad.properties || '');
      throw err;
    }
    if (!(id in map)) map[id] = args;
  }
  return map;
}
export const ref = (resultOf, name, path) => ({ resultOf, name, path });

export function blobUrl(blobId, name = 'fichier', type = '', download = false) {
  return `${mailBase}/blob/${encodeURIComponent(blobId)}/${encodeURIComponent(name || 'fichier')}?type=${encodeURIComponent(type || '')}${download ? '&dl=1' : ''}`;
}
export async function upload(file) {
  return api(mailBase + '/upload', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
}
export async function blobText(blobId) {
  const r = await fetch(blobUrl(blobId, 'texte.txt', 'text/plain'));
  if (!r.ok) throw new Error('Pièce introuvable');
  return r.text();
}

// Vérifier l'orthographe et la grammaire de ce qu'on écrit, par un LanguageTool que l'administrateur installe (SPELLCHECK_URL ; et
// SPELLCHECK_USER avec SPELLCHECK_KEY pour un LanguageTool qui demande un compte). Harfang ne fait que passer : la page envoie le
// texte qu'on est en train d'écrire (jamais le message cité, ni les adresses), LanguageTool rend ce qu'il y trouve, et rien n'est
// gardé ni écrit au journal. Sans SPELLCHECK_URL, rien de tout cela.
// L'API : POST /v2/check (https://languagetool.org/http-api/).

const MOST_CHARS = 20000;     // ce qu'une demande peut contenir (la page s'y tient)
const WAIT = 20e3;            // LanguageTool répond vite ; au premier appel, il charge sa langue
const EACH = 2, ALL = 6;      // vérifications à la fois, par personne et en tout
const FIXES = 6;              // remplacements proposés, au plus
const LANG = /^(?:auto|[a-z]{2,3}(?:-[A-Za-z]{2,4})?)$/;
const VARIANT = /^[a-z]{2}-[A-Z]{2}$/;
// Ce que LanguageTool dit d'une faute, en trois sortes : l'orthographe, la grammaire, le reste (style, typographie).
const kindOf = (t) => (t === 'misspelling' ? 'spell' : t === 'grammar' ? 'grammar' : 'style');

export function createSpellcheck({ env = process.env, log = () => {}, HttpError, get = (...a) => fetch(...a), wait = WAIT, now = Date.now } = {}) {
  const raw = String(env.SPELLCHECK_URL || '').trim().replace(/\/+$/, '').replace(/\/v2(?:\/check)?$/, '');
  const user = String(env.SPELLCHECK_USER || '').trim(), key = String(env.SPELLCHECK_KEY || '').trim();
  let url = null;
  try { url = raw ? new URL(raw) : null; } catch { /* plus bas */ }
  if (raw && (!url || !/^https?:$/.test(url.protocol))) { log('warn', 'correcteur.adresse', { raison: 'SPELLCHECK_URL n’est pas une adresse http(s) : le correcteur reste fermé' }); url = null; }
  const off = !url, root = url ? raw : '';
  const busy = new Map();
  let all = 0, known = null, knownAt = -Infinity;

  // Une demande à LanguageTool ; ses refus deviennent des phrases qu'on peut montrer.
  async function call(params) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), wait);
    const body = new URLSearchParams({ ...params, ...(user && key ? { username: user, apiKey: key } : {}) });
    let r, data;
    try {
      r = await get(root + '/v2/check', { method: 'POST', signal: ac.signal, headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
      data = await r.json().catch(() => null);
    } catch (e) {
      if (ac.signal.aborted) throw new HttpError(504, 'Le correcteur ne répond pas');
      log('warn', 'correcteur.injoignable', { raison: e.cause?.code || e.message });
      throw new HttpError(502, 'Le correcteur est injoignable');
    } finally { clearTimeout(timer); }
    if (r.ok && data) return data;
    log('warn', 'correcteur.refus', { statut: r.status });
    if (r.status === 413) throw new HttpError(413, 'Ce texte est trop long pour le correcteur');
    if (r.status === 401 || r.status === 403) throw new HttpError(502, 'Le correcteur refuse le compte de Harfang (SPELLCHECK_USER, SPELLCHECK_KEY)');
    if (r.status === 429) throw new HttpError(503, 'Le correcteur est occupé : réessayez dans un moment');
    throw Object.assign(new HttpError(502, 'Le correcteur a répondu ' + r.status), { refused: r.status === 400 });
  }

  // Les langues que ce LanguageTool connaît (« fr-CA », « en-GB »…), relues toutes les six heures : une variante qu'il ne
  // connaît pas lui ferait refuser la demande. Sans réponse, on fait sans (et on redemande dans dix minutes).
  async function languages() {
    if (now() - knownAt < (known ? 6 * 3600e3 : 600e3)) return known;
    knownAt = now();
    try {
      const r = await get(root + '/v2/languages', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(Math.min(wait, 5000)) });
      const list = r.ok ? await r.json() : null;
      if (Array.isArray(list)) known = new Set(list.map((l) => String(l?.longCode || '')).filter(Boolean));
    } catch { /* on fera sans */ }
    return known;
  }

  // Ce que LanguageTool a trouvé, réduit à ce que la page montre : où, quoi, et par quoi le remplacer.
  function tidy(data, text) {
    const out = [];
    for (const m of Array.isArray(data?.matches) ? data.matches : []) {
      const at = Number(m?.offset), n = Number(m?.length);
      if (!Number.isInteger(at) || !Number.isInteger(n) || at < 0 || n <= 0 || at + n > text.length) continue;
      const fix = (Array.isArray(m.replacements) ? m.replacements : []).map((x) => String(x?.value ?? '')).filter((x) => x && x.length <= 200).slice(0, FIXES);
      out.push({ at, n, say: String(m.message || '').slice(0, 400), short: String(m.shortMessage || '').slice(0, 120), fix, kind: kindOf(m.rule?.issueType), rule: String(m.rule?.id || '').slice(0, 80) });
      if (out.length >= 500) break;
    }
    const d = data?.language?.detectedLanguage || data?.language || {};
    return { found: out, lang: LANG.test(String(d.code || '')) ? String(d.code) : '' };
  }

  // Vérifie « text » ; « lang » : « auto » ou une langue (« fr », « en-CA ») ; « mother » : la langue de la personne (pour les faux
  // amis) ; « variant » : les variantes préférées quand la langue est reconnue d'elle-même (« fr-CA,en-CA,de-DE »), une par
  // langue, et seulement celles que ce LanguageTool connaît (sans elles, il ne vérifie pas l'orthographe de l'anglais).
  async function check({ text, lang = 'auto', mother = '', variant = '' }) {
    const params = { text, language: LANG.test(lang) ? lang : 'auto', ...(LANG.test(mother) && mother !== 'auto' ? { motherTongue: mother } : {}) };
    const has = params.language === 'auto' ? await languages() : null, picked = [];
    for (const v of String(variant).split(',').map((x) => x.trim()).filter((x) => VARIANT.test(x)).slice(0, 8)) {
      if (!picked.some((p) => p.slice(0, 2) === v.slice(0, 2)) && (!has || has.has(v))) picked.push(v);
    }
    const wish = params.language === 'auto' && picked.length ? { preferredVariants: picked.join(',') } : {};
    try { return tidy(await call({ ...params, ...wish }), text); } catch (e) {
      // Une variante ou une langue maternelle que ce LanguageTool ne connaît pas : sans elles.
      if (!e.refused || (!wish.preferredVariants && !params.motherTongue)) throw e;
      return tidy(await call({ text: params.text, language: params.language }), text);
    }
  }

  // L'adresse de la page : POST /api/orthographe.
  async function serve(req, res, p, who, { readJson, json }) {
    if (off) throw new HttpError(404, 'Aucun correcteur n’est configuré');
    if (p !== '/api/orthographe' || req.method !== 'POST') throw new HttpError(404, 'Introuvable');
    const b = await readJson(req, 4 * MOST_CHARS + 2000);
    if (typeof b?.text !== 'string' || !b.text.trim()) throw new HttpError(400, 'Requête invalide');
    if (b.text.length > MOST_CHARS) throw new HttpError(413, 'Ce texte est trop long pour le correcteur');
    const mine = busy.get(who) || 0;
    if (mine >= EACH) throw new HttpError(429, 'Une vérification est déjà en cours');
    if (all >= ALL) throw new HttpError(503, 'Le correcteur est occupé : réessayez dans un moment');
    busy.set(who, mine + 1); all++;
    const started = now();
    try {
      const out = await check({ text: b.text, lang: String(b.lang || 'auto'), mother: String(b.mother || ''), variant: String(b.variant || '') });
      log('debug', 'correcteur', { caracteres: b.text.length, trouvees: out.found.length, langue: out.lang || '?', ms: now() - started });
      return json(res, 200, out);
    } finally {
      all--;
      if (busy.get(who) > 1) busy.set(who, busy.get(who) - 1); else busy.delete(who);
    }
  }
  return { off, serve, check };
}

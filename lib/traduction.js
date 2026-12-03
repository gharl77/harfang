// Traduire un courriel par un LibreTranslate que l'administrateur installe (TRANSLATE_URL, et TRANSLATE_KEY si ce traducteur
// demande une clé). Harfang ne fait que passer : la page envoie les morceaux de texte du message qu'on lui demande de traduire
// (voir public/traduction.js), le traducteur les rend traduits, et rien n'est gardé. Sans TRANSLATE_URL, rien de tout cela.
// L'API : POST /translate et /detect, GET /languages (https://docs.libretranslate.com/guides/api_usage/).

const MOST_ITEMS = 600, MOST_CHARS = 60000;  // ce qu'une demande peut contenir (la page s'y tient)
const CHUNK = 40, CHUNK_CHARS = 20000;       // ce que Harfang envoie au traducteur à la fois
const SAMPLE = 2000;                         // de quoi reconnaître la langue du message
const WAIT = 120e3;                          // un traducteur sans carte graphique prend son temps
const LANGS_FOR = 3600e3, LANGS_MISS = 60e3; // la liste des langues est gardée une heure (une minute si elle manque)
const EACH = 2, ALL = 4;                     // traductions à la fois, par personne et en tout
const CODE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;

// « pt-BR » → « pt » ; LibreTranslate dit « pb » pour le portugais du Brésil.
const base = (code) => { const c = String(code || '').toLowerCase().split(/[-_]/)[0]; return c === 'pb' ? 'pt' : c; };
// Le texte seul d'un morceau de HTML, pour reconnaître la langue.
const bare = (s, html) => (html ? String(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#?\w+;/g, ' ') : String(s)).replace(/\s+/g, ' ').trim();

export function createTranslator({ env = process.env, log = () => {}, HttpError, get = (...a) => fetch(...a), wait = WAIT, now = Date.now } = {}) {
  const raw = String(env.TRANSLATE_URL || '').trim().replace(/\/+$/, ''), key = String(env.TRANSLATE_KEY || '').trim();
  let url = null;
  try { url = raw ? new URL(raw) : null; } catch { /* plus bas */ }
  if (raw && (!url || !/^https?:$/.test(url.protocol))) { log('warn', 'traduction.adresse', { raison: 'TRANSLATE_URL n’est pas une adresse http(s) : la traduction reste fermée' }); url = null; }
  const off = !url, root = url ? raw : '';
  const busy = new Map();
  let all = 0, langs = null, langsAt = 0;

  // Une demande au traducteur ; ses refus deviennent des phrases qu'on peut montrer.
  async function call(path, body) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), wait);
    let r, data;
    try {
      r = await get(root + path, { method: body ? 'POST' : 'GET', signal: ac.signal, headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(key ? { ...body, api_key: key } : body) } : {}) });
      data = await r.json().catch(() => null);
    } catch (e) {
      if (ac.signal.aborted) throw new HttpError(504, 'Le traducteur ne répond pas');
      log('warn', 'traduction.injoignable', { raison: e.cause?.code || e.message });
      throw new HttpError(502, 'Le traducteur est injoignable');
    } finally { clearTimeout(timer); }
    if (r.ok && data) return data;
    const why = typeof data?.error === 'string' ? data.error.slice(0, 200) : '';
    log('warn', 'traduction.refus', { statut: r.status, raison: why });
    if (r.status === 400 && /exceeds/i.test(why)) throw Object.assign(new HttpError(413, 'Ce message est trop long pour le traducteur'), { tooBig: true });
    if (r.status === 403 || (r.status === 400 && /api key/i.test(why))) throw new HttpError(502, 'Le traducteur refuse la clé de Harfang (TRANSLATE_KEY)');
    if (r.status === 429) throw new HttpError(503, 'Le traducteur est occupé : réessayez dans un moment');
    if (r.status === 400) throw new HttpError(502, 'Le traducteur a refusé ce texte'); // sa raison est au journal
    throw new HttpError(502, 'Le traducteur a répondu ' + r.status);
  }

  // Les langues du traducteur : [{ code, name, targets }], ou null s'il ne les dit pas.
  async function languages() {
    if (langs && now() - langsAt < LANGS_FOR) return langs;
    if (langs === null && langsAt && now() - langsAt < LANGS_MISS) return null;
    try {
      const list = await call('/languages');
      langs = Array.isArray(list) ? list.filter((l) => l && CODE.test(String(l.code))).map((l) => ({ code: String(l.code), name: String(l.name || l.code).slice(0, 60), targets: (Array.isArray(l.targets) ? l.targets : []).map(String).filter((c) => CODE.test(c)) })) : null;
    } catch { langs = null; }
    langsAt = now();
    return langs;
  }
  const knows = (list, from, to) => !list || list.some((l) => base(l.code) === base(from) && l.targets.some((x) => base(x) === base(to)));
  const near = (list, code) => list?.find((l) => l.code === code)?.code || list?.find((l) => base(l.code) === base(code))?.code || code;

  // La langue du message, d'après un échantillon de tout son texte : chaque morceau, pris seul, serait trop court.
  async function detect(q, html) {
    let sample = '';
    for (const s of q) { if (sample.length >= SAMPLE) break; sample += bare(s, html) + '\n'; }
    try {
      const found = await call('/detect', { q: sample.slice(0, SAMPLE) });
      const top = (Array.isArray(found) ? found : []).filter((x) => x && CODE.test(String(x.language))).sort((x, y) => (y.confidence || 0) - (x.confidence || 0))[0];
      return top ? String(top.language) : '';
    } catch (e) {
      if (e.status === 502 && /clé/.test(e.message)) throw e;
      return '';
    }
  }

  // Traduit q (des morceaux de texte ou de HTML) vers « target ». Rend { text, from, partial } ; un morceau que le traducteur
  // n'accepte pas (trop long pour lui) reste null. { same } : le message est déjà dans cette langue ; { unknown } : le
  // traducteur ne sait pas faire.
  async function translate({ q, target, format, source }) {
    const html = format === 'html', list = await languages();
    let from = CODE.test(String(source || '')) ? String(source) : await detect(q, html);
    if (from && base(from) === base(target)) return { same: true, from };
    if (from && !knows(list, from, target)) return { unknown: true, from };
    const to = near(list, target);
    from = from ? near(list, from) : 'auto';
    // Sans langue reconnue d'avance, le traducteur la cherche morceau par morceau : on retient celle de la plus grande part du texte.
    const out = new Array(q.length).fill(null), seen = new Map();
    let size = CHUNK, partial = false;
    for (let i = 0; i < q.length;) {
      const take = [];
      let n = 0;
      while (i + take.length < q.length && take.length < size) {
        const next = q[i + take.length];
        if (take.length && n + next.length > CHUNK_CHARS) break;
        take.push(next); n += next.length;
      }
      try {
        const got = await call('/translate', { q: take, source: from, target: to, format: html ? 'html' : 'text' });
        const texts = Array.isArray(got.translatedText) ? got.translatedText : [got.translatedText];
        if (texts.length !== take.length) throw new HttpError(502, 'Le traducteur a rendu une réponse incomplète');
        texts.forEach((x, k) => { out[i + k] = typeof x === 'string' ? x : null; });
        if (from === 'auto') [].concat(got.detectedLanguage || []).forEach((d, k) => { if (CODE.test(String(d?.language))) seen.set(d.language, (seen.get(d.language) || 0) + (take[k]?.length || 0)); });
        i += take.length;
      } catch (e) {
        if (!e.tooBig) throw e;
        // Trop à la fois pour ce traducteur (LT_BATCH_LIMIT, LT_CHAR_LIMIT) : par moitiés, jusqu'à un morceau seul, qu'on laisse.
        if (take.length > 1) { size = Math.max(1, Math.floor(take.length / 2)); continue; }
        partial = true; i += 1;
      }
    }
    if (from === 'auto') from = [...seen].sort((x, y) => y[1] - x[1])[0]?.[0] || '';
    return { text: out, from, ...(partial || out.some((x) => x === null) ? { partial: true } : {}) };
  }

  // Les adresses de la page : GET /api/traduire/langues, POST /api/traduire.
  async function serve(req, res, p, who, { readJson, json }) {
    if (off) throw new HttpError(404, 'Aucun traducteur n’est configuré');
    if (p === '/api/traduire/langues' && req.method === 'GET') return json(res, 200, { languages: (await languages()) || [] });
    if (p !== '/api/traduire' || req.method !== 'POST') throw new HttpError(404, 'Introuvable');
    const b = await readJson(req, 6 * MOST_CHARS);
    const q = Array.isArray(b.q) ? b.q : null, target = String(b.target || '');
    if (!q?.length || q.length > MOST_ITEMS || !q.every((x) => typeof x === 'string') || !CODE.test(target) || !['text', 'html'].includes(b.format)) throw new HttpError(400, 'Requête invalide');
    if (q.reduce((n, x) => n + x.length, 0) > MOST_CHARS) throw new HttpError(413, 'Ce message est trop long pour être traduit');
    const mine = busy.get(who) || 0;
    if (mine >= EACH) throw new HttpError(429, 'Une traduction est déjà en cours');
    if (all >= ALL) throw new HttpError(503, 'Le traducteur est occupé : réessayez dans un moment');
    busy.set(who, mine + 1); all++;
    const started = now();
    try {
      const out = await translate({ q, target, format: b.format, source: b.source });
      log('info', 'traduction', { morceaux: q.length, de: out.from || '?', vers: target, ms: now() - started, ...(out.partial ? { partielle: true } : {}) });
      return json(res, 200, out);
    } finally {
      all--;
      if (busy.get(who) > 1) busy.set(who, busy.get(who) - 1); else busy.delete(who);
    }
  }
  return { off, serve, translate, languages };
}

// Une nouvelle version de Harfang est-elle publiée ? Le serveur le demande à GitHub une fois par jour, sans rien envoyer d'autre
// que la version en marche (dans l'en-tête User-Agent) ; la page le dit, une fois par version. Seulement en production (l'image
// Docker) ; UPDATE_CHECK=off s'en passe, UPDATE_CHECK=on le fait aussi ailleurs.
const SOURCE = 'https://api.github.com/repos/gharl77/harfang/releases/latest';
const RELEASES = 'https://github.com/gharl77/harfang/releases/tag/';

const parts = (v) => String(v || '').replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10));
// « a » vient-elle après « b » ? (Année.mois.numéro.)
export function newerThan(a, b) {
  const x = parts(a), y = parts(b);
  if (x.length < 3 || y.length < 3 || [...x, ...y].some(Number.isNaN)) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export function createVersions({ version, log = () => {}, env = process.env }) {
  // Comme les autres réglages : 0, non, no, off ou false l'éteignent.
  const asked = String(env.UPDATE_CHECK || '').trim(), on = asked ? !/^(0|non|no|off|false)$/i.test(asked) : env.NODE_ENV === 'production';
  const url = env.UPDATE_CHECK_URL || SOURCE;
  let found = null, told = '';
  async function check() {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': `Harfang/${version}` }, signal: AbortSignal.timeout(15e3) });
      if (!r.ok) throw new Error('statut ' + r.status);
      const o = await r.json();
      const tag = String(o?.tag_name || '').replace(/^v/i, '');
      if (o.draft || o.prerelease || !/^\d{4}\.\d{1,2}\.\d{1,4}$/.test(tag)) return;
      found = newerThan(tag, version) ? { version: tag, url: RELEASES + tag } : null;
      if (found && told !== tag) { told = tag; log('info', 'version.nouvelle', { en_marche: version, publiee: tag }); }
    } catch (e) { log('debug', 'version.verification', { raison: e.message }); }
  }
  return {
    on,
    start() {
      if (!on) return;
      setTimeout(check, Number(env.UPDATE_CHECK_DELAY_MS) || 30e3).unref();
      setInterval(check, 24 * 3600e3).unref();
    },
    // { version, url } quand une version plus récente est publiée ; sinon null.
    newer: () => found,
  };
}

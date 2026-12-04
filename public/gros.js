// Les gros fichiers, envoyés en lien (voir lib/liens.js). Le fichier part sur le serveur Harfang par morceaux, et le message porte
// un lien pour le télécharger, qui expire. Le lien s'écrit dans le texte du message : on le voit, on le déplace, on l'efface.
import { api, sendPart } from './jmap.js';
import { dialog, escapeHtml, fmtSize, h, locale, t } from './ui.js';

// Une adresse que seuls les appareils de la maison peuvent ouvrir : le lien ne servirait à personne d'autre.
const HOME = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|[^.]+$)|\.(local|lan|home|internal|home\.arpa)$/i;
export const linkBase = (info) => String(info?.base || location.origin).replace(/\/+$/, '');
export function homeOnly(base) { try { return HOME.test(new URL(base).hostname); } catch { return true; } }
export const linkUrl = (info, token) => `${linkBase(info)}/f/${token}`;
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const dayWords = (d) => (d === 1 ? t('1 jour') : t('{0} jours', d));

// Envoyer en lien ? « big » : les fichiers sont trop gros pour le courriel ; sinon, la personne l'a demandé. « limit » : la taille
// que permet le serveur de courriel. Rend le nombre de jours choisi, ou 0.
export async function askLink(files, info, { big = true, limit = 0 } = {}) {
  const days = h('select.field', { 'aria-label': t('Le lien reste valable') }, (info.days || [1, 7, 30]).map((d) => h('option', { value: String(d), selected: d === 7 }, dayWords(d))));
  const base = linkBase(info), names = files.map((f) => `« ${f.name} » (${fmtSize(f.size)})`).join(', ');
  const ok = await dialog({
    title: t('Envoyer en lien'),
    body: h('div.stackgap.link-ask',
      big && h('p', files.length > 1 ? t('{0} dépassent la taille que permet votre serveur de courriel ({1}).', names, fmtSize(limit)) : t('{0} dépasse la taille que permet votre serveur de courriel ({1}).', names, fmtSize(limit))),
      !big && h('p', names),
      h('p', t('Harfang garde le fichier et met dans le message un lien pour le télécharger. Qui a le lien a le fichier, jusqu’à ce qu’il expire.')),
      h('label.inline', h('span', t('Le lien reste valable')), days),
      homeOnly(base) && h('p.warn', t('Ce lien commence par {0} : seuls les appareils de votre réseau pourront l’ouvrir. L’administrateur de Harfang peut donner son adresse publique (PUBLIC_URL).', base))),
    ok: t('Envoyer en lien'),
  });
  return ok ? Number(days.value) : 0;
}

// Dépose le fichier, par morceaux. « a » : la pièce que tient la rédaction ({ file, name, type, size, days }) ; elle garde son
// jeton et ce qui est arrivé (« token », « got ») : après une coupure, l'envoi reprend où il en était. Rend la fiche du lien.
export async function sendLinked(a, info, { signal = null, onProgress = null } = {}) {
  const chunk = info.chunk || 8 * 2 ** 20;
  if (!a.token) {
    const r = await api('/api/liens', { method: 'POST', body: JSON.stringify({ name: a.name, type: a.type, size: a.size, days: a.days, zone: ZONE }), ...(signal ? { signal } : {}) });
    Object.assign(a, { token: r.token, got: 0 });
  } else {
    const r = await api('/api/liens/' + a.token, { method: 'GET', ...(signal ? { signal } : {}) });
    a.got = r.got;
    if (r.done) return r;
  }
  let last = null;
  for (let tries = 0; a.got < a.size;) {
    const at = a.got, end = Math.min(a.size, at + chunk);
    try {
      last = await sendPart(`/api/liens/${a.token}?at=${at}`, a.file.slice(at, end), { signal, onProgress: (n) => onProgress?.((at + Math.min(n, end - at)) / a.size) });
      a.got = last.got; tries = 0;
    } catch (e) {
      // Un morceau d'avant la coupure arrive encore, ou n'est pas où on le croyait : on demande où en est le serveur.
      if (e.status !== 409 || ++tries > 4) throw e;
      await new Promise((r) => setTimeout(r, 1500));
      a.got = (await api('/api/liens/' + a.token, { method: 'GET', ...(signal ? { signal } : {}) })).got;
    }
  }
  return last;
}
// Le lien, tel qu'il s'écrit dans le message.
export function linkHtml(a, url, until) {
  const when = new Intl.DateTimeFormat(locale(), { dateStyle: 'long' }).format(new Date(until));
  return `<p>${escapeHtml(t('Fichier :'))} <a href="${escapeHtml(url)}">${escapeHtml(a.name)}</a> (${escapeHtml(fmtSize(a.size))}), ${escapeHtml(t('à télécharger d’ici le {0}.', when))}</p>`;
}
// Retirer un lien : le fichier quitte le serveur, et le lien ne mène plus à rien.
export const dropLink = (token) => api('/api/liens/' + token, { method: 'DELETE' });
export const readLinks = () => api('/api/liens', { method: 'GET' });

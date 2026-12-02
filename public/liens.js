// Les liens qu'on ouvre depuis un message : sans leurs paramètres de suivi (utm_source, fbclid…), et sans le détour d'un
// service qui note le clic avant d'y mener (Google, Facebook, YouTube…), quand l'adresse visée est écrite dans le lien. Le
// message, lui, garde les siens. Les détours de sécurité (Safe Links d'Outlook, Proofpoint, Mimecast) restent : c'est votre
// organisation qui les a voulus.

// Les noms de paramètres qui ne servent qu'à suivre : outils d'envoi en nombre, régies publicitaires, réseaux sociaux. Ce qui sert
// au site (une page, une recherche, une langue, un jeton de connexion) reste.
const TRACKING = new RegExp('^(?:utm_[\\w-]+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|li_fat_id|igshid|igsh|'
  + 'mc_cid|mc_eid|mkt_tok|_hsenc|_hsmi|__hssc|__hstc|__hsfp|hsctatracking|oly_anon_id|oly_enc_id|rb_clickid|s_cid|vero_conv|vero_id|'
  + 'wickedid|_openstat|ml_subscriber|ml_subscriber_hash|ck_subscriber_id|ss_email_id|elqtrackid|elqtrack|elqaid|elqat|_kx|__s|_gl|'
  + 'sc_cid|trk_contact|trk_msg|trk_module|trk_sid|epik|sr_share|_branch_match_id|irclickid|srsltid)$', 'i');
// Les détours connus : l'hôte, le chemin (n'importe lequel si nul) et le paramètre qui porte l'adresse visée.
const DETOURS = [
  [/^(?:www\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/, '/url', ['q', 'url']],
  [/^(?:l|lm)\.facebook\.com$/, '/l.php', ['u']],
  [/^l\.instagram\.com$/, '/', ['u']],
  [/^(?:www\.|m\.)?youtube\.com$/, '/redirect', ['q']],
  [/^(?:www\.)?linkedin\.com$/, '/redir/redirect', ['url']],
  [/^out\.reddit\.com$/, null, ['url']],
  [/^slack-redir\.net$/, '/link', ['url']],
  [/^steamcommunity\.com$/, '/linkfilter/', ['url', 'u']],
];
const web = (v) => /^https?:\/\/[^\s]+$/i.test(v || '');
function detour(u) {
  for (const [host, path, keys] of DETOURS) {
    if (!host.test(u.hostname) || (path && u.pathname !== path)) continue;
    for (const k of keys) { const v = u.searchParams.get(k); if (web(v)) return v; }
  }
  return '';
}
// Le nom d'un paramètre, tel qu'écrit (« utm%5Fsource » compte aussi).
const nameOf = (pair) => { const k = pair.split('=')[0].replace(/\+/g, ' '); try { return decodeURIComponent(k); } catch { return k; } };

// Rend l'adresse à ouvrir. Le reste de l'adresse est gardé tel qu'il est écrit : rien n'est réencodé.
export function cleanLink(href) {
  let at = String(href || '').trim();
  for (let i = 0; i < 3; i++) {
    let u;
    try { u = new URL(at); } catch { return href; }
    if (!/^https?:$/.test(u.protocol)) return href;
    const inner = detour(u);
    if (inner) { at = inner; continue; }
    const q = at.indexOf('?');
    if (q < 0) return at;
    const end = at.indexOf('#', q), hash = end < 0 ? '' : at.slice(end), query = at.slice(q + 1, end < 0 ? undefined : end);
    const pairs = query.split('&'), kept = pairs.filter((pair) => !pair || !TRACKING.test(nameOf(pair)));
    if (kept.length === pairs.length) return at;
    const rest = kept.filter(Boolean);
    return at.slice(0, q) + (rest.length ? '?' + rest.join('&') : '') + hash;
  }
  return at;
}

// Briques d'interface : préférences, traduction, éléments, icônes, menus, dialogues, formats.
import { EN, EN_PREFIX } from './i18n.js';
import { api, noteKept } from './jmap.js';
import { wipe } from './reserve.js';
import { applyOps, diffPrefs } from './merge.js';
import { USUAL } from './notice.js';
import { personName } from './parts.js';
import { applyAccess, px } from './acces.js';

// ---------- préférences ----------
const DEFAULTS = {
  theme: 'dark', density: 'cozy', pane: 'right', lang: '', images: 'known', signature: '', notify: false, listWidth: 400, navOpen: true, closed: [],
  skin: 'planche', // la disposition (voir SKINS) : « planche », « fil » ou « kiosque »
  preview: '1', avatars: 'on', threads: 'on', sort: 'date', convOrder: 'newest', markRead: 'now', afterDelete: 'next',
  signatures: {}, font: 'system', fontSize: '11', undoSend: '0', replyAll: 'off', quick: ['archive', 'trash', 'read', 'flag'],
  swipeRight: 'archive', swipeLeft: 'trash', // balayer une ligne au doigt (voir gestures.js) : l'action de chaque sens, ou « none »
  signinAlert: 'on', // avis de nouvelle connexion (voir lib/connexions.js) : « on » ou « off »
  sendArchive: 'on', // le bouton « Envoyer et archiver » des réponses (voir compose.js)
  availLength: '60', availSpan: '7', availFrom: '540', availTo: '1020', // « Partager mes disponibilités » (voir dispos.js) : durée, jours, heures (en minutes)
  favs: [], catNames: {}, templates: [], quotes: 'off', keys: 'on', snoozeBox: '', notifDetail: USUAL, notifBadge: true, attachCheck: 'on', trusted: {},
  imagesFrom: [], imagesV: 0, // expéditeurs (ou « @domaine ») dont les images s'affichent ; version du choix des images
  receipts: 'ask', // accusés de lecture demandés : « ask » (le proposer) ou « never »
  cleanLinks: 'on', // un lien ouvert perd ses paramètres de suivi : « on » ou « off » (voir liens.js)
  bimi: 'on', // le logo d'un expéditeur vérifié (BIMI) remplace ses initiales : « on » ou « off » (voir lib/bimi.js)
  // Traduire un message (voir traduction.js) : le proposer ou non, vers quelle langue (« » : celle de Harfang), les langues
  // pour lesquelles on ne le propose plus.
  translateOffer: 'on', translateTo: '', translateNever: [],
  assistant: 'on', // l'assistant (voir assistant.js), si l'administrateur en a installé un : le proposer (« on ») ou non (« off »)
  // Le correcteur (voir correcteur.js), si l'administrateur en a installé un : « on » ou « off » ; les mots qu'il ne souligne plus.
  spell: 'on', spellWords: [],
  taskList: '', tasksDone: 'off', // tâches (voir taches.js) : la liste montrée (« » : toutes) ; montrer celles qui sont faites
  // Nouveaux expéditeurs à trier (voir trier.js) : « on » ou « off », depuis quand, le dossier, les adresses acceptées et refusées.
  screen: 'off', screenSince: '', screenBox: '', screenOk: [], screenNo: [],
  searches: [], // recherches enregistrées, montrées comme des dossiers : { id, name, q, all, box }
  steps: [], // étapes rapides (voir etapes.js) : { id, name, acts: [{ do, box?, cat?, to? }], key }
  ignored: [], // conversations ignorées (voir ignore.js)
  dayPanel: 'off', // « Ma journée » à droite de la boîte de réception (voir journee.js) : « on » ou « off », sur cet appareil
  morning: 'off', // le résumé du matin (voir public/matin.js, lib/watch.js) : « off » ou l'heure, « 07:00 »
  haBase: '', // Home Assistant : l'adresse de Harfang qu'il joint, si ce n'est pas celle de la page (voir maison.js)
  haSenders: '', // Home Assistant (voir maison.js) : les expéditeurs suivis, des adresses ou des domaines
  notifQuiet: false, notifFrom: '22:00', notifTo: '07:00', notifPeople: 'all', notifList: [], notifBoxes: {}, remind: 'own', zone: '', weekStart: 'auto', hiddenCals: [], agendasOff: [], todoOn: false, calMode: 'month',
  offline: '', // ce que cet appareil garde pour s'ouvrir sans réseau : rien, « mail » ou « all » (voir horsligne.js)
  // Accessibilité (voir acces.js) : taille du texte en %, police (« style », « legible », « dyslexia »), mouvement (« auto »,
  // « reduce »), contraste (« auto », « more »), annonces du lecteur d'écran (« on », « off »).
  textSize: '100', uiFont: 'style', motion: 'auto', contrast: 'auto', announce: 'on',
};
// Ceux-ci tiennent à l'appareil, quelle que soit la personne ; le reste est à elle.
const DEVICE = ['dayPanel', 'theme', 'skin', 'density', 'pane', 'lang', 'listWidth', 'navOpen', 'keys', 'look', 'notifDetail', 'notifBadge', 'notifQuiet', 'notifFrom', 'notifTo', 'calMode', 'textSize'];
export const prefs = (() => {
  try { return { ...structuredClone(DEFAULTS), ...JSON.parse(localStorage.getItem('harfang.prefs') || '{}') }; } catch { return structuredClone(DEFAULTS); }
})();
const store = () => { try { localStorage.setItem('harfang.prefs', JSON.stringify(prefs)); } catch {} };
// Les trois dispositions : la planche (liste et lecture côte à côte), le fil (une colonne de bulles), le kiosque (des cartes).
// Elles ne changent que l'allure : chaque fonction reste là où on la cherche.
export const SKINS = ['planche', 'fil', 'kiosque'];
export const skinNow = () => (SKINS.includes(prefs.skin) ? prefs.skin : 'planche');
// Passage au look BD : le style nocturne devient le choix de départ, une seule fois.
if (prefs.look !== 'bd') { prefs.look = 'bd'; prefs.theme = 'dark'; store(); }

// Ce que ce navigateur garde est à la personne connectée (reconnue à une empreinte de son nom). Si une autre s'y
// connecte, elle repart des valeurs de départ. Rend vrai dans ce cas.
const mark = (id) => { let x = 0x811c9dc5, y = 0x1000193; for (const c of 'harfang:' + String(id).toLowerCase()) { x = Math.imul(x ^ c.codePointAt(0), 0x01000193); y = Math.imul(y ^ x, 0x5bd1e995) ^ (y >>> 13); } return (x >>> 0).toString(36) + (y >>> 0).toString(36); };
function blankPerson(keep = []) {
  for (const k of Object.keys(prefs)) {
    if (DEVICE.includes(k) || keep.includes(k)) continue;
    if (k in DEFAULTS) prefs[k] = structuredClone(DEFAULTS[k]); else delete prefs[k];
  }
}
export function ownPrefs(id) {
  const me = mark(id), other = !!prefs.owner && prefs.owner !== me;
  if (other) blankPerson();
  prefs.owner = me;
  store();
  return other;
}
// Se déconnecter n'en laisse rien de personnel ici. On retient seulement si cette personne voulait des notifications,
// pour qu'elles reprennent si c'est elle qui revient.
export function forgetPerson() {
  blankPerson(['owner', 'notify']);
  store();
  for (const k of ['harfang.contacts', 'harfang.account', 'harfang.boite', 'harfang.calme', 'harfang.pushUrl', 'harfang.pushAccount']) { try { localStorage.removeItem(k); } catch {} }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('harfang.secours.')) localStorage.removeItem(k); } catch {}
  try { sessionStorage.clear(); } catch {}
  globalThis.caches?.delete('harfang-etat').catch(() => {});
  globalThis.caches?.delete('harfang-partage').catch(() => {});
  wipe().catch(() => {});
  navigator.clearAppBadge?.().catch(() => {});
}

// Ces réglages sont aussi gardés sur le serveur, pour suivre la personne d'un appareil à l'autre. Chaque appareil
// n'envoie que ce qu'il a changé (voir merge.js) : il n'efface pas ce qu'un autre a changé entre-temps.
const SYNCED = ['morning', 'haBase', 'haSenders', 'cleanLinks', 'bimi', 'translateOffer', 'translateTo', 'translateNever', 'assistant', 'spell', 'spellWords', 'uiFont', 'motion', 'contrast', 'announce', 'screen', 'screenSince', 'screenBox', 'screenOk', 'screenNo', 'signatures', 'templates', 'favs', 'catNames', 'quick', 'swipeRight', 'swipeLeft', 'signinAlert', 'sendArchive', 'availLength', 'availSpan', 'availFrom', 'availTo', 'sort', 'threads', 'gmailCats', 'newsSeen', 'convOrder', 'markRead', 'afterDelete', 'images', 'imagesFrom', 'imagesV', 'quotes', 'font', 'fontSize', 'undoSend', 'replyAll', 'preview', 'avatars', 'snoozeBox', 'attachCheck', 'remind', 'zone', 'trusted', 'weekStart', 'hiddenCals', 'agendasOff', 'todoOn', 'receipts', 'searches', 'ignored', 'steps'];
// Un réglage qui n'est pas dans cette liste reste sur cet appareil : la fenêtre Paramètres le dit.
export const deviceOnly = (key) => !SYNCED.includes(key);
// Où en est l'enregistrement sur le serveur : « saving », « saved », ou « waiting » (il réessaiera, au retour du réseau).
let syncState = 'saved', syncSeen = () => {};
const setSync = (s) => { if (s !== syncState) { syncState = s; syncSeen(s); } };
export const onPrefsSync = (fn) => { syncSeen = fn || (() => {}); return syncState; };
// Avec plusieurs comptes de courriel, ceux-ci sont propres à chaque compte ; le reste suit la personne.
const PER_ACCOUNT = ['screen', 'screenSince', 'screenBox', 'screenOk', 'screenNo', 'signatures', 'favs', 'snoozeBox', 'hiddenCals', 'todoOn', 'searches', 'ignored', 'steps'];
// Un lieu où des réglages sont gardés : son adresse, lesquels, ce que le serveur en a (« base »), et les retouches
// qui restent à envoyer. Rien n'y est écrit tant qu'il n'a pas été lu.
// « tag » : l'empreinte de ce que le serveur a, pour ne pas tout retélécharger quand rien n'a changé.
const place = (path, keys) => ({ path, keys, base: {}, unsent: [], ready: false, sending: null, tag: '' });
const shared = place('/api/prefs', SYNCED);
let mine = null, pushTimer = 0, pulledAt = 0, changed = () => {};
const pick = (o, keys) => structuredClone(Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]])));
const places = () => [shared, mine].filter((x) => x?.ready);
// Appelée quand un autre appareil a changé quelque chose : l'interface se met à jour.
export const onPrefs = (fn) => { changed = fn; };
// Avant de passer à un autre compte, ce qui attend d'être enregistré part tout de suite, à sa place.
export const scopePrefs = (path) => {
  if (pushTimer) flushPrefs();
  mine = path ? place(path, PER_ACCOUNT) : null;
  shared.keys = path ? SYNCED.filter((k) => !PER_ACCOUNT.includes(k)) : SYNCED;
};
// Les retouches sont relevées aussitôt (le compte ouvert peut changer juste après) ; elles partent l'une après l'autre.
export function flushPrefs(keep = false) {
  clearTimeout(pushTimer); pushTimer = 0;
  const all = Promise.all(places().map((s) => {
    s.unsent.push(...diffPrefs(s.base, prefs, s.keys));
    s.base = pick(prefs, s.keys);
    return (s.sending ||= deliver(s, keep).finally(() => { s.sending = null; }));
  }));
  all.then(() => setSync(pushTimer ? 'saving' : places().some((s) => s.unsent.length) ? 'waiting' : 'saved'));
  return all;
}
let tooBig = false;
async function deliver(s, keep) {
  while (s.unsent.length) {
    const ops = s.unsent, body = JSON.stringify({ ops });
    s.unsent = [];
    try {
      const r = await api(s.path + '?tag=' + s.tag, { method: 'PATCH', body, ...(keep && body.length < 20000 ? { keepalive: true } : {}) });
      s.tag = r.tag;
      adopt(s, r.prefs); // rien à reprendre si personne d'autre n'y a touché
      if (!s.unsent.length) noteKept(s.path, { prefs: s.base, tag: s.tag });
    } catch (e) {
      s.unsent = [...ops, ...s.unsent]; // pas parties : on réessaiera
      if (e.status === 413 && !tooBig) { tooBig = true; toast(t('Vos signatures et vos modèles prennent trop de place : le serveur ne peut pas les garder. Retirez une image ou un modèle.'), { error: true, timeout: 15 * 60e3 }); }
      if (!e.auth) setTimeout(() => { if (s === shared || s === mine) flushPrefs(); }, 30000);
      return;
    }
  }
}
// Reprend ce que le serveur a, sans perdre ce qui a changé ici et n'y est pas encore.
function adopt(s, remote) {
  if (!remote || (s !== shared && s !== mine)) return; // on est passé à un autre compte entre-temps
  const here = diffPrefs(s.base, prefs, s.keys);
  s.base = pick(applyOps(pick(remote, s.keys), s.unsent), s.keys);
  const next = pick(applyOps(s.base, here), s.keys);
  let news = false;
  for (const k of s.keys) if (next[k] !== undefined && JSON.stringify(next[k]) !== JSON.stringify(prefs[k])) { prefs[k] = next[k]; news = true; }
  if (!news) return;
  store();
  changed();
}
function pushPrefs() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(flushPrefs, 1200);
  setSync('saving');
}
export async function pullPrefs() {
  const own = mine;
  try {
    const [{ prefs: remote, tag }, theirs] = await Promise.all([api(shared.path), own ? api(own.path) : null]);
    if (own !== mine) return; // on est passé à un autre compte entre-temps
    pulledAt = Date.now();
    shared.tag = tag;
    if (own) own.tag = theirs.tag;
    const take = (s, data) => {
      if (s.ready) return adopt(s, data);
      s.ready = true; s.base = pick(data, s.keys);
      Object.assign(prefs, pick(data, s.keys));
    };
    // Ce que l'appareil a gardé vient peut-être d'un autre compte : on repart des valeurs de celui-ci.
    if (own && !own.ready) for (const k of PER_ACCOUNT) prefs[k] = structuredClone(DEFAULTS[k]);
    if (own) take(own, theirs.prefs);
    take(shared, remote);
    // « Demander » était le seul choix prudent ; « des personnes connues, sinon demander » le remplace, une fois pour toutes.
    if (prefs.imagesV !== 2) { if (prefs.images === 'ask') prefs.images = 'known'; prefs.imagesV = 2; }
    // Ancienne signature en texte simple : elle rejoint les autres, qui suivent la personne.
    if (prefs.signature.trim()) { if (!Object.keys(prefs.signatures).length) prefs.signatures['*'] = signatureFor(null); prefs.signature = ''; }
    store();
    pushPrefs(); // premier appareil : il sert de point de départ ; sinon, rien à envoyer
  } catch {}
}
// De retour sur la page, ou de temps en temps : ce qu'un autre appareil a changé.
export async function refreshPrefs() {
  if (Date.now() - pulledAt < 20000) return;
  pulledAt = Date.now();
  for (const s of places()) {
    if (s.sending || s.unsent.length) continue;
    try { const r = await api(s.path + '?tag=' + s.tag); if (!s.sending && !s.unsent.length) { s.tag = r.tag; adopt(s, r.prefs); if (r.prefs) noteKept(s.path, { prefs: s.base, tag: s.tag }); } } catch { return; }
  }
}
// Deux onglets de la même personne : ce qui tient à l'appareil (style, largeurs…) et qu'on change dans l'un vaut dans
// l'autre, au lieu d'y revenir en arrière à son prochain réglage.
export function adoptDevice(theirs) {
  let news = false;
  for (const k of DEVICE) if (theirs[k] !== undefined && JSON.stringify(theirs[k]) !== JSON.stringify(prefs[k])) { prefs[k] = theirs[k]; news = true; }
  if (news) { applyPrefs(); changed(); }
}
// Le serveur garde jusqu'à cette taille, par endroit : ce qu'il reste pour une image ou un modèle de plus.
const PREFS_MAX = 600e3;
export const prefsRoom = () => PREFS_MAX - Math.max(0, ...places().map((s) => JSON.stringify(pick(prefs, s.keys)).length));
export function savePrefs() {
  store();
  if (shared.ready) pushPrefs();
}
// La page passe à l'arrière-plan : elle peut ne pas revenir.
document.addEventListener('visibilitychange', () => { if (document.hidden && pushTimer) flushPrefs(true); });
addEventListener('online', () => { if (places().some((s) => s.unsent.length)) flushPrefs(); });
export const lang = () => prefs.lang || ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en');
export const locale = () => (lang() === 'fr' ? 'fr-CA' : 'en-CA');
// Les chaînes françaises servent de clés ; i18n.js contient l'anglais.
export function t(s, ...args) {
  let out = s;
  if (lang() !== 'fr') {
    out = EN[s];
    // Messages du serveur qui se terminent par un détail variable : on traduit le début, et le détail s'il est connu.
    if (out === undefined) { const p = EN_PREFIX.find(([fr]) => String(s).startsWith(fr)); out = p ? p[1] + t(String(s).slice(p[0].length)) : s; }
  }
  return args.length ? out.replace(/\{(\d)\}/g, (_, i) => args[i]) : out;
}
// Signature (HTML) d'une identité ; reprend l'ancienne signature en texte simple si elle existe.
export function signatureFor(identityId) {
  const s = prefs.signatures[identityId || '*'] ?? prefs.signatures['*'];
  if (s != null) return s;
  return prefs.signature.trim() ? String(prefs.signature).trim().replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\n/g, '<br>') : '';
}
const FONTS = { system: 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif', arial: 'Arial,Helvetica,sans-serif', georgia: 'Georgia,serif', verdana: 'Verdana,Geneva,sans-serif', times: '"Times New Roman",Times,serif', courier: '"Courier New",Courier,monospace' };
// « screen » : dans la fenêtre de rédaction, à la taille du texte choisie (voir acces.js) ; le message envoyé garde la sienne.
export const fontCss = (screen = false) => {
  const pt = (Number(prefs.fontSize) || 11) + 'pt';
  return `font-family:${FONTS[prefs.font] || FONTS.system};font-size:${screen ? `calc(${pt} * var(--z, 1))` : pt}`;
};
// « Annuler » a deux sens : renoncer (Cancel) et défaire une action (Undo).
export const undoLabel = () => (lang() === 'fr' ? 'Annuler' : 'Undo');
export function applyPrefs() {
  const r = document.documentElement;
  r.lang = lang();
  r.dataset.theme = prefs.theme;
  r.dataset.skin = skinNow();
  r.dataset.density = prefs.density;
  r.dataset.preview = prefs.preview;
  r.dataset.avatars = prefs.avatars;
  applyAccess(prefs);
  const skip = document.querySelector('.skip');
  if (skip) skip.textContent = t('Aller à la liste des messages');
}

// ---------- éléments ----------
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = null; }
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = (el.className + ' ' + v).trim();
    else if (k === 'html') el.innerHTML = v;
    else if (typeof v !== 'string' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== ''));
  return el;
}

const P = (d) => `<path d="${d}"/>`;
const ICONS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/>' + P('m3 7 9 6 9-6'),
  mailOpen: P('M3 10.5 12 4l9 6.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z') + P('m3 10.5 9 5.5 9-5.5'),
  inbox: P('M3 13h5l1.5 3h5L16 13h5') + P('M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z'),
  send: P('M21 3 10 14') + P('m21 3-7 18-4-7-7-4z'),
  draft: P('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z') + P('M14 3v5h5'),
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/>' + P('M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9') + P('M10 13h4'),
  trash: P('M4 7h16') + P('M9 7V4h6v3') + P('m6 7 1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12') + P('M10 11v6M14 11v6'),
  junk: '<circle cx="12" cy="12" r="9"/>' + P('m5.6 5.6 12.8 12.8'),
  folder: P('M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'),
  folderPlus: P('M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z') + P('M12 11v5M9.5 13.5h5'),
  move: P('M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z') + P('M9 13.5h6m-2.5-2.5 2.5 2.5-2.5 2.5'),
  flag: P('M5 21V4') + P('M5 4h12l-2.5 4 2.5 4H5'),
  search: '<circle cx="11" cy="11" r="7"/>' + P('m20 20-3.5-3.5'),
  settings: P('M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12') + '<circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  compose: P('M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6') + P('M18.4 2.6a2 2 0 0 1 3 3L12 15l-4 1 1-4z'),
  reply: P('M9 14 4 9l5-5') + P('M4 9h9a7 7 0 0 1 7 7v3'),
  replyAll: P('m7 14-5-5 5-5') + P('M12 14 7 9l5-5') + P('M7 9h7a7 7 0 0 1 7 7v3'),
  forward: P('m15 14 5-5-5-5') + P('M20 9h-9a7 7 0 0 0-7 7v3'),
  clip: P('m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7'),
  x: P('M6 6l12 12M18 6 6 18'),
  chevDown: P('m6 9 6 6 6-6'),
  chevRight: P('m9 6 6 6-6 6'),
  check: P('m5 12 5 5 9-10'),
  more: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  menu: P('M4 6h16M4 12h16M4 18h16'),
  back: P('M19 12H5') + P('m11 6-6 6 6 6'),
  download: P('M12 4v11') + P('m7 11 5 5 5-5') + P('M5 20h14'),
  refresh: P('M20 11a8 8 0 0 0-14.9-3M4 4v4h4') + P('M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4'),
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/>' + P('m4 18 5-5 4 4 3-3 4 4'),
  list: P('M9 6h11M9 12h11M9 18h11') + '<circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  link: P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1') + P('M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  logout: P('M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4') + P('m15 8 4 4-4 4M19 12H9'),
  info: '<circle cx="12" cy="12" r="9"/>' + P('M12 11v5M12 8v.01'),
  pin: P('M9 4h6l-1 6 3 3v2H7v-2l3-3z') + P('M12 15v6'),
  tag: P('M3 12V4h8l10 10-8 8z') + '<circle cx="7.5" cy="8.5" r="1.3" fill="currentColor"/>',
  star: P('m12 3 2.7 5.6 6.1.8-4.5 4.300 1.100 6.100L12 16.900 6.600 19.800l1.100-6.100L3.200 9.400l6.100-.800z'),
  sort: P('M4 7h12M4 12h9M4 17h6') + P('m17 14 3 3 3-3M20 7v10'),
  play: '<circle cx="12" cy="12" r="9"/>' + P('M10 8.500v7l5.500-3.500z'),
  upload: P('M12 16V4') + P('m7 9 5-5 5 5') + P('M5 20h14'),
  video: '<rect x="3" y="6" width="12" height="12" rx="2"/>' + P('m15 11 6-4v10l-6-4z'),
  place: P('M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z') + '<circle cx="12" cy="10" r="2.500"/>',
  userPlus: '<circle cx="9" cy="8" r="4"/>' + P('M2 20c.6-3.600 3.400-6 7-6s6.400 2.400 7 6') + P('M19 8v6M16 11h6'),
  users: '<circle cx="9" cy="8" r="3.500"/>' + P('M2.500 20c.500-4 3-6 6.500-6s6 2 6.500 6') + P('M16 4.700a3.500 3.500 0 0 1 0 6.600M18.500 14.500c1.800.900 2.800 2.700 3 5.500'),
  translate: P('M3 6h10M8 3.5V6M11 6c-.9 3.6-3.4 6.6-7 8.5M6.2 9.5c1.3 2 3 3.5 5 4.5') + P('M12.5 21l4-9.5 4 9.5M13.9 17.8h5.2'),
  sparkle: P('M11 3c.6 4.3 2.7 6.4 7 7-4.3.6-6.4 2.7-7 7-.6-4.3-2.7-6.4-7-7 4.3-.6 6.4-2.7 7-7z') + P('M19 15c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5z'),
  access: '<circle cx="12" cy="12" r="9.500"/><circle cx="12" cy="7.200" r="1.400"/>' + P('M7.500 10.300 12 11l4.500-.700M12 11v3.300l-2.400 4.200M12 14.300l2.400 4.200'),
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/>' + P('M3 10h18M8 3v4M16 3v4'),
  sun: '<circle cx="12" cy="12" r="4"/>' + P('M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'),
  cake: P('M4 21v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7M3 21h18') + P('M4 16.500c2 1.500 3.300 1.500 5.300 0s3.400-1.500 5.400 0 3.300 1.500 5.300 0') + P('M12 12V8M12 5.500c-.900-.800-.900-1.700 0-2.800.900 1.100.900 2 0 2.800z'),
  plus: P('M12 5v14M5 12h14'),
  todo: '<circle cx="12" cy="12" r="9"/>' + P('m8 12.500 3 3 5.500-6.500'),
  circle: '<circle cx="12" cy="12" r="9"/>',
  tasks: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/>' + P('m8 12.500 3 3 5-6.500'),
  note: P('M6 3h8l4 4v14H6z') + P('M14 3v4h4') + P('M9 12h6M9 16h4'),
  cloudOff: P('M7.200 18.500h9.600a4.100 4.100 0 0 0 .900-8.100A6 6 0 0 0 6.300 10.500a4.050 4.050 0 0 0 .900 8z') + P('m4 3.500 16 17'),
  bell: P('M6 9a6 6 0 0 1 12 0c0 5 2 6.500 2 6.500H4S6 14 6 9') + P('M10 19a2 2 0 0 0 4 0'),
  up: P('m6 14 6-6 6 6'), down: P('m6 10 6 6 6-6'),
  shield: P('M12 3 5 6v5c0 4.500 3 8 7 10 4-2 7-5.500 7-10V6z'),
  plane: P('M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z'),
  bed: P('M2 4v16') + P('M2 8h18a2 2 0 0 1 2 2v10') + P('M2 17h20') + P('M6 8v9'),
  utensils: P('M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2') + P('M7 2v20') + P('M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7'),
  ticket: P('M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z') + P('M13 5v2') + P('M13 17v2') + P('M13 11v2'),
  car: P('M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2') + '<circle cx="7" cy="17" r="2"/>' + P('M9 17h6') + '<circle cx="17" cy="17" r="2"/>',
  train: '<rect x="4" y="3" width="16" height="16" rx="2"/>' + P('M4 11h16') + P('M12 3v8') + P('m8 19-2 3') + P('m18 22-2-3') + P('M8 15h.01') + P('M16 15h.01'),
  parcel: P('M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z') + P('M12 22V12') + P('m3.3 7 7.7 4.7a2 2 0 0 0 2 0L20.7 7') + P('m7.5 4.27 9 5.15'),
  at: '<circle cx="12" cy="12" r="4"/>' + P('M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8'),
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/>' + P('M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'),
  key: '<circle cx="7.500" cy="15.500" r="4.500"/>' + P('m10.700 12.300 9.800-9.800') + P('m15.500 7.500 3 3') + P('m18 5 2 2'),
  hook: P('M12 3v10a4 4 0 0 1-8 0v-1') + P('m2 14 2-2 2 2') + '<circle cx="12" cy="3" r="1" fill="currentColor"/>',
  template: '<rect x="4" y="3" width="16" height="18" rx="2"/>' + P('M8 8h8M8 12h8M8 16h5'),
  laptop: P('M5 5h14a1 1 0 0 1 1 1v10H4V6a1 1 0 0 1 1-1z') + P('M2 19h20'),
  phone: P('M6 3h3l1.500 5-2 1.500a12 12 0 0 0 6 6l1.500-2 5 1.500v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z'),
  clock: '<circle cx="12" cy="12" r="9"/>' + P('M12 7v5l3 2'),
  smile: '<circle cx="12" cy="12" r="9"/>' + P('M8.5 14.5a4.5 4.5 0 0 0 7 0') + P('M9 9.5h.01M15 9.5h.01'),
  pin2: P('M12 21s-6-5.500-6-10a6 6 0 0 1 12 0c0 4.500-6 10-6 10z') + '<circle cx="12" cy="11" r="2"/>',
  chevLeft: P('m15 6-6 6 6 6'),
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/>' + P('M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10'),
  expand: P('M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7'),
  popout: P('M14 4h6v6M20 4l-8 8') + P('M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4'),
  print: P('M7 9V4h10v5') + '<rect x="4" y="9" width="16" height="8" rx="2"/>' + P('M7 15h10v5H7z'),
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/>' + P('M3 10h18M3 15h18M9 10v10M15 10v10'),
  bolt: P('M13 3 5 13.5h6.5L10.5 21 19 10.5h-6.5z'),
  merge: P('M6 3v4c0 3 6 4 6 8v6M18 3v4c0 3-6 4-6 8') + P('m8 17 4 4 4-4'),
  broom: P('m20 4-7.5 7.5') + P('m10.5 9.5 4 4-4 6-6-6z') + P('m7.5 12.5 4 4'),
  org: P('M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16') + P('M15 9h3a2 2 0 0 1 2 2v10M2 21h20M8 7h3M8 11h3M8 15h3'),
};
export function icon(name, size = 18) {
  const span = document.createElement('span');
  span.className = 'ico';
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return span;
}
// Bouton à icône : toujours un nom accessible et une infobulle.
export function ibtn(name, label, onclick, extra = {}) {
  return h('button.ibtn', { type: 'button', title: label, 'aria-label': label, onclick, ...extra }, icon(name));
}

// ---------- messages éphémères ----------
let toastHost;
const waiting = []; // les avis qui doivent rester, mis de côté faute de place : ils reviennent dès qu'une place se libère
const toRoom = () => { while (waiting.length && toastHost.children.length < 3) toastHost.append(waiting.shift()); };
// Une fenêtre ouverte passe devant toute la page, et la rend inerte : les avis s'y placent, pour se lire et se cliquer.
export function placeToasts(except = null) {
  const top = [...document.querySelectorAll('dialog[open]')].filter((d) => d !== except).pop() || document.body;
  if (toastHost && toastHost.parentElement !== top) top.append(toastHost);
}
// « action » : un bouton ({ label, fn }), ou plusieurs.
export function toast(msg, { action, timeout = 6000, error = false, onClose = null } = {}) {
  toastHost ||= h('div.toasts', { role: 'status', 'aria-live': 'polite' });
  placeToasts();
  const close = () => { el.remove(); const i = waiting.indexOf(el); if (i >= 0) waiting.splice(i, 1); toRoom(); };
  const el = h('div.toast', { class: error ? 'is-error' : '', role: error ? 'alert' : null }, h('span', msg),
    [action].flat().filter(Boolean).map((a) => h('button.linkbtn', { type: 'button', onclick: () => { close(); onClose?.(); a.fn(); } }, a.label)),
    ibtn('x', t('Fermer'), () => { close(); onClose?.(); }));
  if (timeout > 60e3) el.dataset.stay = '1';
  toastHost.append(el);
  // Trois à la fois : les plus anciens laissent la place, ceux qui doivent rester en dernier. Ceux-là (un rappel, un envoi
  // refusé) ne se perdent pas : ils attendent à l'écart, et reviennent quand un autre se ferme.
  while (toastHost.children.length > 3) {
    const old = toastHost.querySelector('.toast:not([data-stay])') || toastHost.firstChild;
    old.remove();
    if (old.dataset.stay) waiting.push(old);
  }
  setTimeout(close, error ? Math.max(9000, timeout) : timeout);
}

// ---------- menu contextuel ----------
let openMenu;
// Mouvement réduit : celui du système, ou celui choisi dans Harfang (Paramètres → Accessibilité).
const calm = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
export function closeMenu() { const was = !!openMenu; openMenu?.(); return was; }
export function menu(anchor, items, head = null) {
  closeMenu();
  const prevFocus = document.activeElement;
  const el = h('div.menu', { role: 'menu', tabIndex: -1 }, head, items.filter(Boolean).map((it) => (it === '-'
    ? h('div.menu-sep', { role: 'separator' }) : it.title ? h('div.menu-title', it.title)
    : h('button.menu-item', { type: 'button', role: it.checked != null ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': it.checked != null ? String(!!it.checked) : null, disabled: !!it.disabled, class: it.danger ? 'is-danger' : '',
        style: it.depth ? `padding-inline-start:${px(12 + it.depth * 16)}px` : null,
        onclick: () => { done(); it.fn?.(); } },
      it.swatch ? h('i.dot', { style: `--c:${it.swatch}`, class: it.checked === false ? 'is-off' : '' }) : it.checked != null ? h('span.menu-check', it.checked ? icon('check', 16) : null) : (it.icon ? icon(it.icon, 16) : null),
      h('span.menu-label', it.label), it.hint && h('kbd', it.hint)))));
  // Dans un dialogue modal, le menu doit vivre dans le dialogue, sinon il passe derrière.
  ((anchor instanceof Element && anchor.closest('dialog')) || document.body).append(el);
  // Le menu a toute la hauteur de la fenêtre. S'il n'y tient pas, ses lignes se resserrent (écran large) ; s'il n'y tient toujours
  // pas, une flèche en haut ou en bas dit qu'il reste des choix, comme dans les menus du Mac, et un clic dessus fait défiler.
  const over = () => el.scrollHeight > el.clientHeight + 1;
  if (over()) el.classList.add('tight');
  if (over()) {
    const more = (dir) => h('div.menu-more', { class: dir, 'aria-hidden': 'true',
      onclick: () => el.scrollBy({ top: (dir === 'down' ? 1 : -1) * Math.max(60, el.clientHeight - 80), behavior: calm() ? 'auto' : 'smooth' }) }, icon(dir, 16));
    const up = more('up'), down = more('down');
    el.classList.add('scrolls');
    el.prepend(up); el.append(down);
    const edges = () => { up.classList.toggle('on', el.scrollTop > 2); down.classList.toggle('on', el.scrollTop + el.clientHeight < el.scrollHeight - 2); };
    el.addEventListener('scroll', edges, { passive: true });
    edges();
  }
  const r = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const { offsetWidth: w, offsetHeight: ht } = el;
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  el.style.top = (r.bottom + ht + 8 > innerHeight && r.top - ht > 8 ? r.top - ht - 4 : Math.min(r.bottom + 4, Math.max(8, innerHeight - ht - 8))) + 'px';
  const btns = () => [...el.querySelectorAll('.menu-item:not(:disabled)')];
  const onKey = (e) => {
    if (!el.isConnected) { done(); return; } // retiré de la page sans être fermé : il ne garde plus le clavier
    const list = btns();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else return;
    e.stopPropagation();
  };
  const onDown = (e) => { if (!el.contains(e.target)) done(); };
  function done(refocus) {
    el.remove();
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('blur', done);
    if (openMenu === done) openMenu = null;
    if (refocus && prevFocus?.isConnected) prevFocus.focus();
  }
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  addEventListener('blur', done);
  openMenu = done;
  (btns()[0] || el).focus();
}

// ---------- dialogues ----------
// « save » : l'enregistrement lui-même. La fenêtre reste ouverte tant qu'il n'a pas abouti (il rend faux), avec ce qu'on y a écrit.
// « close » : un bouton Fermer (×) dans l'en-tête, et rien en bas si ni « ok » ni « cancel » ; Entrée ne ferme plus la fenêtre.
// « head » : ce qui s'ajoute à l'en-tête. « beforeClose » : rend faux pour garder la fenêtre ouverte, qu'on la ferme par Échap,
// par ×, d'un clic à côté ou par le bouton Retour (voir back.js).
let dlgSeq = 0;
export function dialog({ title, body, ok = t('OK'), cancel = t('Annuler'), danger = false, wide = false, onOpen, save = null, close = false, head = null, beforeClose = null, className = '' }) {
  return new Promise((resolve) => {
    let result = null, busy = false, asking = false;
    const okBtn = ok && h('button.btn.primary', { type: 'submit', class: danger ? 'danger' : '' }, ok);
    const submit = async () => {
      if (!save) { result = true; return dlg.close(); }
      if (busy) return undefined;
      busy = true; okBtn.disabled = true; form.setAttribute('aria-busy', 'true');
      let done = false;
      try { done = (await save()) !== false; } finally { busy = false; okBtn.disabled = false; form.removeAttribute('aria-busy'); }
      if (done && dlg.open) { result = true; dlg.close(); }
      return undefined;
    };
    // Fermer, après avoir demandé à « beforeClose » : une seule question à la fois.
    // « why » : « x », « escape », « outside » (clic à côté) ou « back » (bouton Retour).
    const leave = async (why) => {
      if (asking || !dlg.open) return;
      if (beforeClose) {
        asking = true;
        let go = false;
        try { go = (await beforeClose(why)) !== false; } finally { asking = false; }
        if (!go) return;
      }
      if (dlg.open) dlg.close();
    };
    const heading = h('h2', { id: `dlg-t${++dlgSeq}` }, title);
    const form = h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); if (okBtn || !close) submit(); } },
      close ? h('div.dlg-head', heading, head, ibtn('x', t('Fermer'), () => leave('x'), { class: 'dlg-x' })) : heading, h('div.dlg-body', body),
      (okBtn || cancel) && h('div.dlg-actions',
        cancel && h('button.btn', { type: 'button', onclick: () => dlg.close() }, cancel),
        okBtn));
    const dlg = h('dialog.dlg', { class: [wide ? 'wide' : '', className].join(' ').trim(), 'aria-label': typeof title === 'string' ? title : null, 'aria-labelledby': typeof title === 'string' ? null : heading.id, onclose: () => { placeToasts(dlg); dlg.remove(); resolve(result); } }, form);
    // Le bouton Retour passe par la même garde.
    dlg.tryClose = () => leave('back');
    if (beforeClose) {
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); leave('escape'); });
      // Échap d'abord : sans cela, un deuxième Échap sans clic entre les deux fermerait la fenêtre sans demander.
      dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) { e.preventDefault(); leave('escape'); } });
    }
    // Un clic à côté ferme la fenêtre, s'il a vraiment commencé et fini à côté (sélectionner le texte d'un champ
    // en débordant n'est pas un clic à côté) et si rien n'a été saisi dans un formulaire.
    let outside = false, typed = false;
    dlg.addEventListener('pointerdown', (e) => { outside = e.target === dlg; });
    if (ok && cancel) dlg.addEventListener('input', () => { typed = true; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg && outside && !typed) leave('outside'); });
    document.body.append(dlg);
    dlg.showModal();
    placeToasts();
    onOpen?.(dlg);
  });
}
export const confirmDialog = (title, text, ok, danger = true) => dialog({ title, body: h('p', text), ok, danger });
// Ce qui charge quelque chose (du serveur, de l'appareil) n'a lieu qu'une fois l'élément affiché : la recherche des
// paramètres construit les sections pour y chercher, sans les montrer et sans rien demander au serveur.
export const whenShown = (el, fn) => queueMicrotask(() => { if (el.isConnected) fn(); });
// Un bloc à bouton Enregistrer (« data-save ») : ce qui y est écrit l'est maintenant. La fenêtre Paramètres demande avant de
// laisser perdre ce qui ne l'est pas.
export const markSaved = (el) => el?.closest?.('[data-save]')?.dispatchEvent(new Event('set-saved', { bubbles: true }));
export async function promptDialog(title, label, value = '') {
  const input = h('input.field', { type: 'text', value, required: true, maxlength: '120', autocomplete: 'off' });
  const okd = await dialog({ title, body: h('label.stack', h('span', label), input), onOpen: () => input.select() });
  return okd ? input.value.trim() : null;
}

// Copier un texte. Sans HTTPS, les navigateurs ferment l'accès direct au presse-papiers : on passe alors par une
// sélection (dans la fenêtre ouverte, s'il y en a une : le reste de la page n'y a pas droit au curseur).
export async function copyText(text, done, quiet = false) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const back = document.activeElement, box = h('textarea', { readOnly: true, 'aria-hidden': 'true', style: 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0' });
    box.value = text;
    ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(box);
    box.focus(); box.setSelectionRange(0, text.length);
    try { ok = document.execCommand('copy'); } catch {}
    box.remove(); back?.focus?.({ preventScroll: true });
  }
  if (ok || !quiet) toast(ok ? done : t('Copie impossible dans ce navigateur.'), { error: !ok });
  return ok;
}

// ---------- formats ----------
const fmt = (opts) => new Intl.DateTimeFormat(locale(), opts);
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function shortDate(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400e3);
  if (days <= 0) return fmt({ hour: '2-digit', minute: '2-digit' }).format(d);
  if (days < 7) return fmt({ weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  if (d.getFullYear() === now.getFullYear()) return fmt({ day: 'numeric', month: 'short' }).format(d);
  return fmt({ year: 'numeric', month: 'short', day: 'numeric' }).format(d);
}
export const fullDate = (iso) => fmt({ weekday: 'short', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export function dateGroup(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400e3);
  if (days <= 0) return t('Aujourd’hui');
  if (days === 1) return t('Hier');
  const dow = (now.getDay() + 6) % 7; // lundi = 0
  if (days <= dow) return t('Cette semaine');
  if (days <= dow + 7) return t('La semaine dernière');
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return t('Ce mois-ci');
  const m = fmt({ month: 'long', year: 'numeric' }).format(d);
  return m.charAt(0).toUpperCase() + m.slice(1);
}
export function fmtSize(n) {
  const [b, kb, mb, gb] = lang() === 'fr' ? ['o', 'ko', 'Mo', 'Go'] : ['B', 'KB', 'MB', 'GB'];
  if (n < 1024) return n + ' ' + b;
  if (n < 1048576) return Math.round(n / 1024) + ' ' + kb;
  const dec = (v) => v.toFixed(1).replace('.', lang() === 'fr' ? ',' : '.');
  return n < 1073741824 ? dec(n / 1048576) + ' ' + mb : dec(n / 1073741824) + ' ' + gb;
}
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const who = personName;
export function initials(a) {
  const s = who(a).replace(/[^\p{L}\p{N} .@_-]/gu, '').trim();
  const parts = s.split(/[\s._@-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}
// La teinte d'une personne : la même pour ses initiales et, dans le kiosque, pour le haut de sa carte.
export function hueOf(a) {
  let hue = 0;
  for (const c of (a?.email || who(a) || '?').toLowerCase()) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return hue;
}
export function avatar(a, size = '') {
  const el = h('span.avatar', { class: size, style: `--hue:${hueOf(a)}`, 'aria-hidden': 'true' }, initials(a));
  if (a?.photo) putPhoto(el, a.photo);
  return el;
}
// La photo d'une fiche par-dessus les initiales ; si elle ne se charge pas, les initiales restent.
export function putPhoto(el, url) {
  if (!el || !url) return;
  el.querySelector(':scope > img')?.remove();
  const img = h('img', { src: url, alt: '', decoding: 'async', draggable: 'false' });
  img.addEventListener('error', () => { img.remove(); el.classList.remove('has-photo'); });
  el.classList.add('has-photo');
  el.append(img);
}
// Un groupe de personnes.
export const groupAvatar = (size = '') => h('span.avatar.is-group', { class: size, 'aria-hidden': 'true' }, icon('users', size === 'xl' ? 30 : 18));
// Une date saisie (« 2026-11-29 ») commence à minuit, heure locale ; le serveur veut un instant universel.
export const dayToUtc = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toISOString().slice(0, 19) + 'Z'; };
// Redessine un panneau sans faire perdre sa place au clavier : l'élément équivalent retrouve le curseur.
// Chaque élément se reconnaît à « data-f », sinon à son nom et à son texte.
const marks = (el) => [el.dataset.f || el.dataset.id || el.dataset.key || '', el.tagName, el.getAttribute('aria-label') || '', el.dataset.f ? '' : el.textContent.slice(0, 60)].join('|');
export function keepFocus(root, draw) {
  const el = document.activeElement;
  if (!root || !el || el === document.body || !root.contains(el)) return draw();
  const host = el.closest('[data-f], [data-id], [data-key]'), own = marks(el), around = host && root.contains(host) ? host.dataset.f || host.dataset.id || host.dataset.key : '';
  draw();
  if (document.activeElement && document.activeElement !== document.body && root.contains(document.activeElement)) return;
  const all = [...root.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')].filter((x) => !x.disabled);
  const next = all.find((x) => marks(x) === own) || (around && all.find((x) => [x.dataset.f, x.dataset.id, x.dataset.key].includes(around))) || all.find((x) => x.tabIndex === 0);
  next?.focus({ preventScroll: true });
}
export const debounce = (fn, ms) => { let tm; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; };

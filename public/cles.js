// Les clés d'accès : entrer dans Harfang avec Face ID, Touch ID ou Windows Hello, sur un appareil où on l'a voulu. Le visage ou
// l'empreinte ne quittent jamais l'appareil : Harfang ne reçoit qu'une signature, et un secret que l'appareil refait chaque fois
// (l'extension « PRF » ; voir lib/cles.js). Le mot de passe reste toujours possible.
import { api } from './jmap.js';
import { confirmDialog, fullDate, h, icon, t, toast, whenShown } from './ui.js';

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bin = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
const NO_PRF = 'Cet appareil ne sait pas encore ouvrir Harfang avec une clé d’accès (pour Face ID et Touch ID : iOS 18 ou macOS 15, au moins). Continuez avec votre mot de passe.';
const UNKNOWN = /n’est pas connue de Harfang/;

// Les clés que cet appareil a déjà servies ici : le bouton de connexion se montre alors en premier. (Rien de personnel : leurs
// numéros seulement, qui restent après la déconnexion.)
const MEM = 'harfang.cles';
const known = () => { try { const l = JSON.parse(localStorage.getItem(MEM) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const remember = (id, on = true) => { try { const l = known().filter((x) => x !== id); if (on) l.push(id); localStorage.setItem(MEM, JSON.stringify(l.slice(-10))); } catch { /* sans mémoire */ } };
export const keyOnDevice = () => known().length > 0;

// L'appareil oublie lui aussi une clé que Harfang ne connaît plus (navigateurs qui le permettent).
const signal = (what, o) => { try { PublicKeyCredential[what]?.(o)?.catch?.(() => {}); } catch { /* pas pris en charge */ } };

const ip = () => /^[\d.]+$|^\[/.test(location.hostname);
// Les clés d'accès sont-elles possibles ici ? Il faut un navigateur qui les connaît, une page sûre (HTTPS) et une adresse par nom.
export const keysHere = () => !!(globalThis.PublicKeyCredential && navigator.credentials?.create && isSecureContext && !ip());
export function whyNoKeys() {
  if (!globalThis.PublicKeyCredential || !navigator.credentials?.create) return t('Ce navigateur ne connaît pas les clés d’accès.');
  if (ip()) return t('Les clés d’accès demandent une adresse par nom (pas une adresse IP), en HTTPS.');
  if (!isSecureContext) return t('Les clés d’accès demandent une adresse en HTTPS.');
  return '';
}
// Le nom que la personne connaît.
export function keyName() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return t('Face ID ou Touch ID');
  if (/Macintosh/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  return t('une clé d’accès');
}
// Le nom de cet appareil dans la liste des clés : « iPhone · Safari ».
export function deviceLabel() {
  const ua = navigator.userAgent;
  const dev = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Macintosh/.test(ua) ? 'Mac'
    : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : t('Appareil');
  const app = /Edg\//.test(ua) ? 'Edge' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /OPR\//.test(ua) ? 'Opera' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return app ? dev + ' · ' + app : dev;
}

// Les refus de l'appareil, en clair. Rend null quand la personne a renoncé (ou que le navigateur demande un nouveau geste).
async function ask(fn) {
  try { return await fn(); } catch (e) {
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') return null;
    if (e.name === 'InvalidStateError') return { already: true };
    if (e.name === 'SecurityError') throw new Error(t('Les clés d’accès demandent une adresse par nom (pas une adresse IP), en HTTPS.'));
    if (e.name === 'NotSupportedError') throw new Error(t('Cet appareil ne connaît pas ce genre de clé d’accès.'));
    throw e;
  }
}
const prfOf = (cred) => { const r = cred.getClientExtensionResults?.()?.prf?.results?.first; return r ? b64(r) : ''; };
const signedBy = (cred) => ({ id: cred.id, clientDataJSON: b64(cred.response.clientDataJSON), authenticatorData: b64(cred.response.authenticatorData), signature: b64(cred.response.signature),
  userHandle: cred.response.userHandle ? b64(cred.response.userHandle) : '', prf: prfOf(cred) });
const salted = (salt) => ({ prf: { eval: { first: bin(salt) } } });

// Safari n'ouvre Face ID que dans la foulée d'un clic : entre le clic et la demande à l'appareil, rien ne doit attendre le
// réseau. Les défis sont donc demandés d'avance et gardés frais tant que leur bouton est là (le serveur les garde 3 minutes,
// le temps de les utiliser compris) ; chacun ne sert qu'une fois. Sans défi prêt, on le demande au clic, ce que les autres
// navigateurs permettent.
const FRESH_MS = 90e3;
function ahead(load) {
  let ready = null, at = 0, going = null, gen = 0;
  const fresh = () => !!ready && Date.now() - at < FRESH_MS;
  const fetchIt = () => {
    if (going) return;
    const g = gen, t0 = Date.now();
    const p = load().then((r) => { if (g === gen) { ready = r; at = t0; } }, () => {}).finally(() => { if (going === p) going = null; });
    going = p;
  };
  return {
    warm() { if (!fresh()) fetchIt(); },
    // Le défi prêt, s'il est frais (il ne sert qu'une fois) ; sinon null.
    take() { const r = fresh() ? ready : null; ready = null; return r; },
    // Ce qu'il contient a changé (la liste des clés, par exemple) : on en redemande un.
    reset() { gen++; ready = null; going = null; },
  };
}
// Garder le défi d'« a » frais tant que le bouton « el » est dans la page : chaque demi-minute, et au retour sur la page.
function keepWarm(el, a) {
  const born = Date.now();
  const tick = () => {
    if (!el.isConnected) { if (Date.now() - born > 5000) stop(); return; }
    if (document.visibilityState !== 'hidden') a.warm();
  };
  const iv = setInterval(tick, 30e3);
  const stop = () => { clearInterval(iv); document.removeEventListener('visibilitychange', tick); removeEventListener('pageshow', tick); removeEventListener('focus', tick); };
  document.addEventListener('visibilitychange', tick); addEventListener('pageshow', tick); addEventListener('focus', tick);
  a.warm();
  return el;
}

// Le défi de connexion, demandé d'avance dès que le bouton de la clé se montre.
const early = ahead(() => api('/api/cles/defi', { method: 'POST', body: '{}' }));
export const keyButton = (el) => keepWarm(el, early);

// Se connecter avec une clé d'accès. Rend ce que le serveur répond (la session, en mode à serveur fixe), ou null si la personne a
// renoncé.
export async function signInWithKey(remember30) {
  let done = false;
  try {
    const r = early.take() || await api('/api/cles/defi', { method: 'POST', body: '{}' });
    const cred = await ask(() => navigator.credentials.get({ publicKey: { challenge: bin(r.challenge), rpId: r.rpId, userVerification: 'required', timeout: 180e3, extensions: salted(r.salt) } }));
    if (!cred || cred.already) return null;
    const sent = signedBy(cred);
    if (!sent.prf) throw new Error(t(NO_PRF));
    try {
      const out = await api('/api/cles/connexion', { method: 'POST', body: JSON.stringify({ ...sent, remember: !!remember30 }) });
      remember(cred.id);
      done = true;
      return out;
    } catch (e) {
      // Une clé retirée de Harfang, que l'appareil garde encore : il l'oublie.
      if (UNKNOWN.test(e.message)) { remember(cred.id, false); signal('signalUnknownCredential', { rpId: r.rpId, credentialId: cred.id }); }
      throw e;
    }
  } finally {
    // Un autre essai suivra peut-être : son défi est prêt.
    if (!done) early.warm();
  }
}

// Une clé que l'appareil vient de créer, sans son secret : il le donne à la signature suivante. Sans « id », l'une de celles que
// l'appareil a déjà pour la personne, qu'on remet à jour. Rend la clé, ou null si la personne a renoncé. « ready » : le défi, s'il
// a été demandé d'avance.
async function finish(id = '', ready = null) {
  const r = ready || await api('/api/cles/suite', { method: 'POST', body: JSON.stringify(id ? { id } : {}) });
  const cred = await ask(() => navigator.credentials.get({ publicKey: { challenge: bin(r.challenge), allowCredentials: r.allow.map((x) => ({ type: 'public-key', id: bin(x) })), userVerification: 'required', timeout: 180e3, extensions: salted(r.salt) } }));
  if (!cred || cred.already) return null;
  const sent = signedBy(cred);
  if (!sent.prf) {
    if (id) await drop(id);
    throw new Error(t(NO_PRF));
  }
  const { key } = await api('/api/cles/terminer', { method: 'POST', body: JSON.stringify(sent) });
  remember(cred.id);
  return key;
}
// Une clé que Harfang ne gardera pas : ni lui, ni l'appareil.
async function drop(id) {
  await api('/api/cles/retirer', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
  remember(id, false);
  signal('signalUnknownCredential', { rpId: location.hostname, credentialId: id });
}

// Activer une clé sur cet appareil. Rend { key } (prête), { pending: id } (il faut confirmer une seconde fois), { already: true } (cet
// appareil a déjà une clé de la personne : on peut la remettre à jour), ou null si la personne a renoncé. « ready » : le défi, s'il
// a été demandé d'avance. « password » : le mot de passe, quand Harfang le redemande (session ouverte depuis un moment).
async function addKey(ready = null, password = '') {
  const r = ready || await api('/api/cles/creer', { method: 'POST', body: '{}' });
  const cred = await ask(() => navigator.credentials.create({ publicKey: {
    challenge: bin(r.challenge), rp: r.rp, user: { id: bin(r.user.id), name: r.user.name, displayName: r.user.displayName },
    pubKeyCredParams: [-7, -8, -257].map((alg) => ({ type: 'public-key', alg })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    excludeCredentials: r.exclude.map((id) => ({ type: 'public-key', id: bin(id) })),
    hints: ['client-device'], timeout: 180e3, attestation: 'none', extensions: salted(r.salt) } }));
  if (!cred || cred.already) return cred;
  const res = cred.response, x = cred.getClientExtensionResults?.() || {}, prf = prfOf(cred);
  // Un appareil sans ce secret ne servirait à rien : il oublie la clé qu'il vient de faire.
  if (!prf && !x.prf?.enabled) { signal('signalUnknownCredential', { rpId: r.rp.id, credentialId: cred.id }); throw new Error(t(NO_PRF)); }
  const pk = res.getPublicKey?.();
  if (!pk) { signal('signalUnknownCredential', { rpId: r.rp.id, credentialId: cred.id }); throw new Error(t('Cet appareil ne connaît pas ce genre de clé d’accès.')); }
  let out;
  try {
    out = await api('/api/cles/enregistrer', { method: 'POST', body: JSON.stringify({ id: cred.id, clientDataJSON: b64(res.clientDataJSON), authenticatorData: b64(res.getAuthenticatorData()),
      publicKey: b64(pk), publicKeyAlgorithm: res.getPublicKeyAlgorithm(), prf, label: deviceLabel(), ...(password ? { password } : {}) }) });
  } catch (e) { signal('signalUnknownCredential', { rpId: r.rp.id, credentialId: cred.id }); throw e; }
  remember(cred.id);
  return out.key ? { key: out.key } : { pending: out.id };
}

// Le réglage : les clés de la personne, et celle de cet appareil.
export function keysSetting() {
  const box = h('div.setting.col', { id: 'cles' });
  const head = h('span.setting-label', t('Clés d’accès'), h('small', t('Entrez dans Harfang sans mot de passe : {0} suffit, sur les appareils où vous l’activez. Votre visage ou votre empreinte ne quittent pas l’appareil, et le mot de passe reste toujours possible.', keyName())));
  let keys = [], busy = false, needPw = false;
  // Sur une session ouverte depuis un moment, Harfang redemande le mot de passe avant de garder une nouvelle clé.
  const pw = h('input.field', { type: 'password', autocomplete: 'current-password', placeholder: t('Mot de passe actuel'), 'aria-label': t('Mot de passe actuel') });
  // Le défi d'une nouvelle clé, demandé d'avance (voir « ahead »).
  const make = ahead(() => api('/api/cles/creer', { method: 'POST', body: '{}' }));
  // Un bouton qui attend la fin de son action ; une erreur se dit.
  const act = (label, fn, cls = 'button.btn') => h(cls, { type: 'button', onclick: async (e) => {
    if (busy) return;
    busy = true; e.currentTarget.disabled = true;
    try { await fn(); } catch (ex) { toast(t(ex.message), { error: true, timeout: 12000 }); paint(); }
    busy = false;
  } }, label);
  const when = (ms) => fullDate(new Date(ms).toISOString());
  const list = () => (keys.length ? h('div.acct-list', keys.map((k) => h('div.acct-row',
    h('span.pastille', { style: '--pc:#b4b2a9', 'aria-hidden': 'true' }, icon('key', 16)),
    h('span.acct-row-text', h('b', k.label, known().includes(k.id) ? h('span.muted', ' · ' + t('cet appareil')) : null),
      h('small', [t('ajoutée le {0}', when(k.created)), k.pending ? t('en attente de confirmation') : k.used ? t('dernière connexion le {0}', when(k.used)) : t('jamais utilisée'),
        k.site && k.site !== location.hostname ? t('pour {0}', k.site) : null].filter(Boolean).join(' · '))),
    act(t('Retirer'), async () => {
      if (!(await confirmDialog(t('Retirer la clé « {0} » ?', k.label), t('Cet appareil ne pourra plus ouvrir Harfang sans votre mot de passe.'), t('Retirer')))) return;
      await drop(k.id);
      toast(t('Clé d’accès retirée'));
      await load();
    }))))
    : h('p.muted', t('Aucune clé d’accès pour le moment.')));
  // « next » : ce qu'il reste à faire sur cet appareil (confirmer une seconde fois), s'il y a lieu, avec son défi demandé d'avance.
  let next = null;
  const paint = () => {
    const why = whyNoKeys();
    let here;
    if (why) here = h('p.muted', why);
    else if (next) {
      here = h('div.stackgap', h('p', next.pending ? t('Encore une fois : l’appareil donne alors à Harfang le secret de cette clé.') : t('Cet appareil a déjà une clé d’accès pour vous. Confirmez pour la remettre à jour.')),
        h('div.btn-row', keepWarm(act([icon('key', 16), h('span', t('Confirmer avec {0}', keyName()))], confirm, 'button.btn.primary'), next.early),
          act(t('Annuler'), async () => { if (next.pending) await drop(next.pending); next = null; await load(); })));
    } else {
      here = h('div.stackgap', needPw ? pw : null, keepWarm(act([icon('key', 16), h('span', t('Activer sur cet appareil'))], async () => {
        if (needPw && !pw.value) { pw.focus(); throw new Error('Saisissez votre mot de passe actuel.'); }
        const r = await addKey(make.take(), needPw ? pw.value : '');
        pw.value = '';
        if (!r) return paint();
        if (r.key) { toast(t('Clé d’accès activée : {0} suffit désormais pour entrer sur cet appareil.', keyName()), { timeout: 8000 }); return load(); }
        next = { ...r, early: ahead(() => api('/api/cles/suite', { method: 'POST', body: JSON.stringify(r.pending ? { id: r.pending } : {}) })) };
        await load();
        // Bien des navigateurs permettent la seconde fois sans nouveau geste ; Safari demande un clic.
        if (r.pending) await confirm(true);
      }), make));
    }
    box.replaceChildren(head, list(), here);
  };
  const confirm = async (quiet = false) => {
    const key = await finish(next?.pending || '', next?.early?.take());
    if (!key) { if (!quiet) toast(t('Rien n’a changé.')); return paint(); }
    toast(next?.pending ? t('Clé d’accès activée : {0} suffit désormais pour entrer sur cet appareil.', keyName()) : t('Clé d’accès remise à jour.'), { timeout: 8000 });
    next = null;
    await load();
  };
  const load = async () => {
    try {
      const r = await api('/api/cles');
      keys = r.keys; needPw = !!r.password;
      // Le défi d'une nouvelle clé dit les clés que l'appareil a déjà : la liste a pu changer.
      make.reset();
      // L'appareil oublie les clés de la personne que Harfang ne connaît plus.
      if (r.user && keysHere()) signal('signalAllAcceptedCredentials', { rpId: location.hostname, userId: r.user, allAcceptedCredentialIds: keys.filter((k) => !k.site || k.site === location.hostname).map((k) => k.id) });
      paint();
    } catch (e) { box.replaceChildren(head, h('p.form-error', t(e.message))); }
  };
  box.replaceChildren(head, h('p.muted', t('Chargement…')));
  whenShown(box, load);
  return box;
}

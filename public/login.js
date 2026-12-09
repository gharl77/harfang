// Écrans de connexion et de premier lancement ; démarrage en mode comptes locaux.
import { LOGO, S, app, start } from './app.js';
import { api, early, hurried, mailPath, setAccount, setWho, trace } from './jmap.js';
import { sessionOver, setLasting } from './horsligne.js';
import { wipe } from './reserve.js';
import { L, finishOauth, renderInvite, renderWelcome, setLocal, setupFields } from './local.js';
import { disablePush, setPushLocal } from './push.js';
import { confirmDialog, flushPrefs, forgetPerson, h, icon, scopePrefs, t, toast } from './ui.js';
import { keyButton, keyName, keyOnDevice, keysHere, signInWithKey } from './cles.js';
import { untimed } from './vitesse.js';

// Se déconnecter : les derniers réglages partent, cet appareil n'annonce plus rien (même fermé) et n'en garde rien de
// personnel. Un service qui tarde à répondre ne retient pas la personne.
export async function signOut() {
  await Promise.race([Promise.allSettled([flushPrefs(), disablePush()]), new Promise((r) => setTimeout(r, 4000))]);
  S.leaving = true;
  try { await api('/api/logout', { method: 'POST', patience: 10e3 }); } catch (e) { if (e.net) try { localStorage.setItem(LEFT, '1'); } catch {} }
  forgetPerson();
  await Promise.race([wipe().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]); // avant de recharger : il n'en reste rien
  try { localStorage.setItem('harfang.sortie', String(Date.now())); } catch {} // les autres onglets le voient
  location.reload();
}
// La page s'est déconnectée sans que le serveur l'apprenne : elle n'ouvre plus rien tant qu'il ne le sait pas. Rend faux dans ce cas.
const LEFT = 'harfang.sortir';
export async function signedOut() {
  try { if (!localStorage.getItem(LEFT)) return true; } catch { return true; }
  try { await api('/api/logout', { method: 'POST', patience: 10e3 }); } catch (e) { if (e.net) return false; }
  delete globalThis.harfangTot; // demandé avant d'en sortir
  try { localStorage.removeItem(LEFT); } catch {}
  return true;
}
// Une panne au démarrage : le message, un bouton, et un nouvel essai tout seul dès que c'est possible.
export function renderProblem(message, retry, { logout = false, signed = true } = {}) {
  untimed();
  document.title = 'Harfang';
  let timer = 0;
  const again = () => { clearInterval(timer); removeEventListener('online', again); btn.disabled = true; return retry(); };
  const btn = h('button.btn.primary.block', { type: 'button', onclick: again }, t('Réessayer'));
  app.replaceChildren(h('main.login', h('div.login-card',
    h('img', { src: LOGO, alt: '', width: '96', height: '96' }), h('h1', 'Harfang'),
    h('p.form-error', { role: 'alert' }, message), h('p.muted', signed && t('Vous êtes toujours connecté.') + ' ', t('Harfang réessaie de lui-même toutes les quinze secondes.')), btn,
    logout && h('button.linkbtn', { type: 'button', onclick: () => { clearInterval(timer); signOut(); } }, t('Se déconnecter')))));
  app.removeAttribute('aria-busy');
  btn.focus();
  timer = setInterval(() => { if (!btn.isConnected) clearInterval(timer); else if (!document.hidden) again(); }, 15000);
  addEventListener('online', again);
}
export function renderLogin(about, message = '') {
  untimed();
  document.title = 'Harfang';
  const err = h('p.form-error', { role: 'alert' }, message);
  const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false', inputmode: 'email' });
  const pass = h('input.field', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const remember30 = h('input.check', { type: 'checkbox', checked: true });
  const code = h('input.field', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12' });
  const codeRow = h('label.stack', { hidden: true }, h('span', t('Code de validation (ou code de secours)')), code);
  const local = about.mode === 'local', setup = local && about.setup;
  const first = setup ? setupFields(!!about.setupCode) : null;
  const btn = h('button.btn.primary.block', { type: 'submit' }, setup ? t('Créer le compte administrateur') : t('Se connecter'));
  // Une clé d'accès (Face ID, Touch ID…) : en évidence sur un appareil qui s'en est déjà servi ici, discrète ailleurs.
  const withKey = async () => {
    err.textContent = ''; btn.disabled = keyBtn.disabled = true;
    try {
      const out = await signInWithKey(remember30.checked);
      if (out && local) return location.reload();
      if (out) { S.session = out; return await start(); }
    } catch (ex) { err.textContent = t(ex.message); }
    btn.disabled = keyBtn.disabled = false;
  };
  const keyBtn = !setup && about.configured && keysHere() ? keyButton(keyOnDevice() ? h('button.btn.block.key-btn', { type: 'button', onclick: withKey }, icon('key', 16), h('span', t('Se connecter avec {0}', keyName())))
    : h('button.linkbtn.key-link', { type: 'button', onclick: withKey }, t('Utiliser une clé d’accès'))) : null;
  const form = h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; err.textContent = '';
    try {
      if (setup) {
        if (first.pass.value !== first.again.value) throw new Error('Les deux mots de passe ne sont pas identiques');
        await api('/api/setup', { method: 'POST', body: JSON.stringify({ username: first.user.value, display: first.display.value, password: first.pass.value, remember: remember30.checked, ...(first.code ? { code: first.code.value } : {}) }) });
        return location.reload();
      }
      if (local) { await api('/api/login', { method: 'POST', body: JSON.stringify({ username: user.value, password: pass.value, remember: remember30.checked, ...(code.value ? { code: code.value.trim() } : {}) }) }); return location.reload(); }
      S.session = await api('/api/login', { method: 'POST', body: JSON.stringify({ username: user.value, password: pass.value, remember: remember30.checked }) });
      await start();
    } catch (ex) {
      // Validation en deux étapes : le serveur demande le code ; le champ apparaît alors.
      if (ex.data?.totp) { const first2 = codeRow.hidden; codeRow.hidden = false; err.textContent = first2 ? '' : t(ex.message); btn.disabled = false; code.focus(); code.select(); return; }
      err.textContent = t(ex.message);
      btn.disabled = false; pass.select();
    }
  } },
  h('img', { src: LOGO, alt: '', width: '96', height: '96' }),
  h('h1', 'Harfang'), h('p.muted', setup ? t('Premier lancement : créez le compte administrateur de Harfang. Il pourra ensuite créer d’autres personnes.') : local ? t('Connectez-vous à Harfang') : t('Connectez-vous à votre boîte de courriel')),
  about.configured ? [
    setup ? first.els : [h('label.stack', h('span', local ? t('Nom d’utilisateur') : t('Adresse courriel ou nom d’utilisateur')), user),
      h('label.stack', h('span', t('Mot de passe')), pass), codeRow],
    h('label.inline', remember30, h('span', t('Rester connecté sur cet appareil'))),
    err, btn, keyBtn,
  ] : h('p.form-error', { role: 'alert' }, t('Le serveur n’est pas configuré : définissez JMAP_URL (serveur JMAP) ou IMAP_HOST (serveur IMAP) avec l’adresse de votre serveur de courriel.')));
  app.replaceChildren(h('main.login', form));
  app.removeAttribute('aria-busy');
  if (about.configured) (setup ? first.user : user).focus();
}
// Session expirée pendant une rédaction (ou une autre saisie) : on redemande le mot de passe par-dessus la page. Rien
// n'en est perdu, et rien ne s'en voit tant que la même personne ne s'est pas reconnectée. Rend vrai quand c'est
// fait : les appels qui attendaient repartent. « resume » : ce qu'il faut relancer, une fois.
let asking = null;
export function signInAgain(resume) {
  asking ||= new Promise((resolve) => {
    // Le curseur retrouvera sa place dans le texte : sans cela, la suite s'écrirait au début.
    const place = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null, typing = document.activeElement;
    const err = h('p.form-error', { role: 'alert' });
    const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', value: L.on ? L.user.name : S.session.username, readOnly: true });
    const pass = h('input.field', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
    const code = h('input.field', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12' });
    const codeRow = h('label.stack', { hidden: true }, h('span', t('Code de validation (ou code de secours)')), code);
    const remember30 = h('input.check', { type: 'checkbox', checked: true });
    const btn = h('button.btn.primary', { type: 'submit' }, t('Se reconnecter'));
    const keyBtn = keysHere() && keyOnDevice() ? keyButton(h('button.btn', { type: 'button', onclick: async () => {
      err.textContent = ''; btn.disabled = keyBtn.disabled = true;
      try {
        if ((await signInWithKey(remember30.checked)) && !(await check()) && !S.leaving) throw new Error('Connexion au serveur impossible');
      } catch (ex) { err.textContent = t(ex.message); }
      btn.disabled = keyBtn.disabled = false;
    } }, icon('key', 16), h('span', keyName()))) : null;
    let signed = false;
    // La session est-elle rouverte, et par la même personne ? Sinon, la page n'est plus à elle : on recharge.
    const check = async () => {
      const r = await fetch('/api/session', { cache: 'no-store' }).catch(() => null);
      if (!r?.ok) return false;
      const s = await r.json();
      const same = L.on ? s.user?.id === L.user.id && (!L.active || s.accounts.some((a) => a.id === L.active.id)) : s.accountId === (S.session.home?.accountId || S.acc) && s.username === S.session.username;
      if (!same) { S.leaving = true; location.reload(); return false; }
      // La page redevient visible avant que la fenêtre ne se ferme : le navigateur peut ainsi rendre la main à ce qu'on tapait.
      signed = true; document.body.classList.remove('locked'); dlg.close();
      return true;
    };
    // Une autre fenêtre de Harfang a pu rouvrir la session entre-temps.
    const back = () => { if (!document.hidden) check().catch(() => {}); };
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true; err.textContent = '';
      try {
        await api('/api/login', { method: 'POST', body: JSON.stringify({ username: user.value, password: pass.value, remember: remember30.checked, ...(code.value ? { code: code.value.trim() } : {}) }) });
        if (!(await check()) && !S.leaving) throw new Error('Connexion au serveur impossible');
      } catch (ex) {
        btn.disabled = false;
        if (ex.data?.totp) { err.textContent = codeRow.hidden ? '' : t(ex.message); codeRow.hidden = false; code.focus(); code.select(); return; }
        err.textContent = t(ex.message); pass.select();
      }
    } },
    h('h2', t('Votre session a expiré')),
    h('div.dlg-body.stackgap', h('p', t('Reconnectez-vous pour continuer : ce que vous écriviez est toujours là.')),
      h('label.stack', h('span', L.on ? t('Nom d’utilisateur') : t('Adresse courriel ou nom d’utilisateur')), user),
      h('label.stack', h('span', t('Mot de passe')), pass), codeRow,
      h('label.inline', remember30, h('span', t('Rester connecté sur cet appareil'))), err),
    h('div.dlg-actions', h('button.linkbtn', { type: 'button', onclick: async () => {
      if (await confirmDialog(t('Quitter sans enregistrer ?'), t('Ce que vous avez écrit depuis le dernier enregistrement sera perdu.'), t('Quitter'))) { S.leaving = true; location.reload(); }
    } }, t('Quitter sans enregistrer')), keyBtn, btn));
    const dlg = h('dialog.dlg.relogin', { 'aria-label': t('Votre session a expiré'), oncancel: (e) => e.preventDefault(), onclose: () => {
      if (!signed) return dlg.showModal(); // certains navigateurs ferment malgré tout au second Échap
      removeEventListener('focus', back); document.removeEventListener('visibilitychange', back);
      document.body.classList.remove('locked'); dlg.remove(); asking = null;
      // Le curseur revient où il était. Safari peut encore tenir la page pour inerte un moment après la fermeture de la
      // fenêtre, plus longtemps sur un appareil lent, ou le perdre un peu après : pendant dix secondes, tant que la personne
      // n'a ni cliqué ni tapé ailleurs, on l'y remet, à intervalles. Si elle se remet à écrire alors qu'il n'est nulle part,
      // sa première touche le ramène, et va dans le texte (pas à un raccourci).
      let acted = false;
      const nowhere = () => !document.activeElement || document.activeElement === document.body;
      const mark = (e) => {
        if (e.type === 'keydown') {
          if (/^(Shift|Control|Alt|Meta|CapsLock|Fn)$/.test(e.key)) return;
          if (!acted && nowhere() && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || /^(Enter|Backspace|Delete)$/.test(e.key))) {
            refocus(true);
            if (document.activeElement === typing) return e.stopPropagation();
          }
        }
        acted = true;
      }, marks = ['pointerdown', 'keydown', 'input'];
      const refocus = (first) => {
        if (acted || !typing?.isConnected || document.querySelector('dialog[open]')) return;
        const sel = getSelection(), lost = document.activeElement !== typing;
        if (first === true || lost) typing.focus({ preventScroll: true });
        if (place && typing.isContentEditable && typing.contains(place.startContainer) && (first === true || lost || !sel.rangeCount || !typing.contains(sel.anchorNode))) { sel.removeAllRanges(); sel.addRange(place); }
      };
      const soon = () => setTimeout(refocus);
      for (const k of marks) addEventListener(k, mark, true);
      typing?.addEventListener('blur', soon);
      refocus(true);
      requestAnimationFrame(soon);
      for (const ms of [50, 150, 300, 600, 1000, 1500, 2500, 4000, 6500]) setTimeout(refocus, ms);
      setTimeout(() => { refocus(); for (const k of marks) removeEventListener(k, mark, true); typing?.removeEventListener('blur', soon); }, 10000);
      trace.info('session rouverte sur place');
      resolve(true); resume();
      toast(t('Vous êtes de nouveau connecté.'), { timeout: 4000 });
    } }, form);
    addEventListener('focus', back); document.addEventListener('visibilitychange', back);
    document.title = 'Harfang';
    document.body.classList.add('locked');
    document.body.append(dlg);
    dlg.showModal();
    pass.focus();
  });
  return asking;
}
// Mode comptes locaux : la personne est connectée à Harfang ; on ouvre son compte de courriel choisi.
export async function bootLocal(about) {
  const invitation = new URLSearchParams(location.search).get('invitation');
  if (invitation) return renderInvite(app, LOGO, invitation);
  if (about.setup) return renderLogin(about);
  // Retour d'une connexion chez Microsoft ou Google : on termine l'ajout du compte avant d'ouvrir la boîte.
  const oauthError = await finishOauth().catch(() => null);
  if (oauthError) setTimeout(() => toast(oauthError, { error: true, timeout: 15000 }), 1500);
  let sess;
  try { sess = await api('/api/session', { send: early('session'), patience: hurried(150e3) }); } catch (e) { if (e.auth) { sessionOver().catch(() => {}); return renderLogin(about); } return renderProblem(t(e.message), () => bootLocal(about)); }
  const acc = setLocal(sess);
  setWho(sess.user.id);
  setLasting(sess.lasting);
  if (!acc) return renderWelcome(app, LOGO, signOut);
  setAccount(acc.id);
  try {
    scopePrefs(mailPath('/prefs')); setPushLocal(true);
    const there = globalThis.harfangTot?.compte === acc.id; // demandée d'avance, pour ce compte-là
    S.session = { ...(await api(mailPath('/session'), { patience: hurried(150e3), ...(there ? { send: early('mail') } : {}) })), vapidKey: sess.pushKey };
    await start();
  } catch (e) {
    if (e.auth) return renderLogin(about);
    S.started = false;
    renderWelcome(app, LOGO, signOut, { account: acc, message: t(e.message), status: e.status, retry: () => bootLocal(about) });
  }
}

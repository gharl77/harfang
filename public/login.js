// Écrans de connexion et de premier lancement ; démarrage en mode comptes locaux.
import { LOGO, S, app, start, switchAccount } from './app.js';
import { api, mailPath, setAccount } from './jmap.js';
import { L, finishOauth, renderInvite, renderWelcome, setLocal, setupFields } from './local.js';
import { setPushLocal } from './push.js';
import { h, scopePrefs, t, toast } from './ui.js';

// Une panne au démarrage : le message, un bouton, et un nouvel essai tout seul dès que c'est possible.
export function renderProblem(message, retry, { logout = false } = {}) {
  document.title = 'Harfang';
  let timer = 0;
  const again = () => { clearInterval(timer); removeEventListener('online', again); btn.disabled = true; return retry(); };
  const btn = h('button.btn.primary.block', { type: 'button', onclick: again }, t('Réessayer'));
  app.replaceChildren(h('main.login', h('div.login-card',
    h('img', { src: LOGO, alt: '', width: '96', height: '96' }), h('h1', 'Harfang'),
    h('p.form-error', { role: 'alert' }, message), h('p.muted', t('Vous êtes toujours connecté. Harfang réessaie de lui-même toutes les quinze secondes.')), btn,
    logout && h('button.linkbtn', { type: 'button', onclick: async () => { clearInterval(timer); try { await api('/api/logout', { method: 'POST' }); } catch {} location.reload(); } }, t('Se déconnecter')))));
  app.removeAttribute('aria-busy');
  btn.focus();
  timer = setInterval(() => { if (!btn.isConnected) clearInterval(timer); else if (!document.hidden) again(); }, 15000);
  addEventListener('online', again);
}
export function renderLogin(about, message = '') {
  document.title = 'Harfang';
  const err = h('p.form-error', { role: 'alert' }, message);
  const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false', inputmode: 'email' });
  const pass = h('input.field', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const remember30 = h('input.check', { type: 'checkbox', checked: true });
  const code = h('input.field', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12' });
  const codeRow = h('label.stack', { hidden: true }, h('span', t('Code de validation (ou code de secours)')), code);
  const local = about.mode === 'local', setup = local && about.setup;
  const first = setup ? setupFields() : null;
  const btn = h('button.btn.primary.block', { type: 'submit' }, setup ? t('Créer le compte administrateur') : t('Se connecter'));
  const form = h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; err.textContent = '';
    try {
      if (setup) {
        if (first.pass.value !== first.again.value) throw new Error('Les deux mots de passe ne sont pas identiques');
        await api('/api/setup', { method: 'POST', body: JSON.stringify({ username: first.user.value, display: first.display.value, password: first.pass.value, remember: remember30.checked }) });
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
    err, btn,
  ] : h('p.form-error', { role: 'alert' }, t('Le serveur n’est pas configuré : définissez JMAP_URL (serveur JMAP) ou IMAP_HOST (serveur IMAP) avec l’adresse de votre serveur de courriel.')));
  app.replaceChildren(h('main.login', form));
  app.removeAttribute('aria-busy');
  if (about.configured) (setup ? first.user : user).focus();
}
// Mode comptes locaux : la personne est connectée à Harfang ; on ouvre son compte de courriel choisi.
let wired = false;
export async function bootLocal(about) {
  const invitation = new URLSearchParams(location.search).get('invitation');
  if (invitation) return renderInvite(app, LOGO, invitation);
  if (about.setup) return renderLogin(about);
  // Retour d'une connexion chez Microsoft ou Google : on termine l'ajout du compte avant d'ouvrir la boîte.
  const oauthError = await finishOauth().catch(() => null);
  if (oauthError) setTimeout(() => toast(oauthError, { error: true, timeout: 15000 }), 1500);
  let sess;
  try { sess = await api('/api/session'); } catch (e) { return e.auth ? renderLogin(about) : renderProblem(t(e.message), () => bootLocal(about)); }
  const acc = setLocal(sess);
  const bye = async () => { try { await api('/api/logout', { method: 'POST' }); } catch {} location.reload(); };
  if (!acc) return renderWelcome(app, LOGO, bye);
  setAccount(acc.id);
  try {
    scopePrefs(mailPath('/prefs')); setPushLocal(true);
    S.session = { ...(await api(mailPath('/session'))), vapidKey: sess.pushKey };
    // Une notification cliquée demande d'ouvrir un compte précis.
    if (!wired) { wired = true; navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.compte && e.data.compte !== L.active?.id) switchAccount(e.data.compte); }); }
    await start();
  } catch (e) {
    if (e.auth) return renderLogin(about);
    S.started = false;
    renderWelcome(app, LOGO, bye, { account: acc, message: t(e.message), status: e.status, retry: () => bootLocal(about) });
  }
}

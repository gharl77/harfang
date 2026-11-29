// Mode comptes locaux : la personne se connecte à Harfang, puis passe d'un compte de courriel à l'autre.
// Barre de comptes (pastilles), ajout et réglage d'un compte, profil, administration.
import { h, t, icon, ibtn, toast, confirmDialog, fullDate } from './ui.js';
import { api } from './jmap.js';

export const COLORS = { gold: '#f0b840', coral: '#f0997b', teal: '#5dcaa5', purple: '#afa9ec', green: '#97c459', blue: '#85b7eb', pink: '#ed93b1', gray: '#b4b2a9' };
export const L = { on: false, user: null, accounts: [], active: null, unread: new Map() };
const KEY = 'harfang.account';

export function setLocal(sess) {
  L.on = true; L.user = sess.user; L.accounts = sess.accounts;
  let want = null;
  try { want = localStorage.getItem(KEY); } catch {}
  L.active = L.accounts.find((a) => a.id === want) || L.accounts[0] || null;
  return L.active;
}
export function switchTo(id) {
  try { localStorage.setItem(KEY, id); } catch {}
  location.reload();
}
const fail = (e) => toast(t(e.message), { error: true });
const initial = (a) => (a.title || a.username || '?').trim().charAt(0).toUpperCase();

// La pastille d'un compte : sa couleur, l'initiale de son titre, et le nombre de non lus s'il y en a.
export function pastille(a, { size = '', count = true } = {}) {
  const n = count ? L.unread.get(a.id) || 0 : 0;
  return h('span.pastille', { class: size, style: `--pc:${COLORS[a.color] || COLORS.gray}`, 'aria-hidden': 'true' }, initial(a),
    n > 0 && h('span.pastille-n', n > 99 ? '99+' : String(n)));
}
function accountButton(a) {
  const on = L.active?.id === a.id;
  const n = L.unread.get(a.id) || 0;
  const label = n ? t('{0} — {1} non lus', a.title, n) : a.title;
  return h('button.acct', { type: 'button', title: label, 'aria-label': label, 'aria-current': on ? 'true' : null,
    onclick: () => { if (!on) switchTo(a.id); } }, pastille(a), h('span.acct-name', a.title));
}
// Barre verticale (grand écran) et rangée dans le tiroir des dossiers (téléphone) : même contenu.
export function accountBar(kind) {
  const el = h(kind === 'rail' ? 'nav.rail' : 'div.acct-strip', { 'aria-label': t('Comptes de courriel') });
  const paint = () => el.replaceChildren(...L.accounts.map(accountButton),
    h('button.acct.add', { type: 'button', title: t('Ajouter un compte de courriel'), 'aria-label': t('Ajouter un compte de courriel'), onclick: () => accountDialog() }, h('span.pastille.plus', icon('plus', 16)), h('span.acct-name', t('Ajouter'))));
  paint();
  bars.add(paint);
  return el;
}
const bars = new Set();
export const repaintBars = () => bars.forEach((fn) => fn());
// En-tête du volet des dossiers : pastille, titre et adresse du compte ouvert.
export function navHead(openSettings) {
  const a = L.active;
  if (!a) return null;
  return h('button.acct-head', { type: 'button', title: t('Régler ce compte'), onclick: () => openSettings('accounts') },
    pastille(a, { count: false }), h('span.acct-head-text', h('b', a.title), h('small', a.email || a.username)));
}
// Non lus des autres comptes, pour leur pastille. Le compte ouvert fournit le sien lui-même.
export async function refreshUnread(activeCount) {
  if (L.active && activeCount != null) L.unread.set(L.active.id, activeCount);
  await Promise.all(L.accounts.filter((a) => a.id !== L.active?.id && !a.needsPassword).map(async (a) => {
    try {
      const s = await api(`/api/a/${a.id}/session`);
      const r = await api(`/api/a/${a.id}/jmap`, { method: 'POST', body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls: [['Mailbox/get', { accountId: s.accountId, properties: ['role', 'unreadEmails'] }, 'm']] }) });
      L.unread.set(a.id, r.methodResponses?.[0]?.[1]?.list?.find((b) => b.role === 'inbox')?.unreadEmails || 0);
    } catch {}
  }));
  repaintBars();
}

// ---------- ajout et réglage d'un compte de courriel ----------
const PRESETS = [
  ['jmap', 'Stalwart ou autre serveur JMAP', { kind: 'jmap' }, ''],
  ['gmail', 'Gmail', { kind: 'imap', imapHost: 'imap.gmail.com', smtpHost: 'smtp.gmail.com' }, 'Gmail demande un mot de passe d’application, créé dans votre compte Google (validation en deux étapes requise).'],
  ['icloud', 'iCloud Mail', { kind: 'imap', imapHost: 'imap.mail.me.com', smtpHost: 'smtp.mail.me.com' }, 'iCloud demande un mot de passe pour application, créé sur account.apple.com.'],
  ['fastmail', 'Fastmail', { kind: 'jmap', url: 'https://api.fastmail.com/jmap/session' }, 'Fastmail demande un jeton d’API à la place du mot de passe (Privacy & Security → API tokens).'],
  ['imap', 'Autre serveur IMAP', { kind: 'imap' }, ''],
];
function swatches(value) {
  const box = h('div.swatches', { role: 'radiogroup', 'aria-label': t('Couleur de la pastille') });
  let cur = value;
  const paint = () => box.replaceChildren(...Object.entries(COLORS).map(([k, c]) => h('button.swatch-btn', { type: 'button', role: 'radio', 'aria-checked': String(k === cur), 'aria-label': t(k), style: `--pc:${c}`, onclick: () => { cur = k; paint(); } })));
  paint();
  return { el: box, get value() { return cur; } };
}
function modal(title, body, okLabel, onOk, extra = []) {
  const err = h('p.form-error', { role: 'alert' });
  const ok = h('button.btn.primary', { type: 'submit' }, okLabel);
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    ok.disabled = true; err.textContent = '';
    try { await onOk(); dlg.close(); } catch (ex) { err.textContent = t(ex.message); ok.disabled = false; }
  } }, h('h2', title), h('div.dlg-body', body, err),
  h('div.dlg-actions', extra, h('button.btn', { type: 'button', onclick: () => dlg.close() }, t('Annuler')), ok));
  const dlg = h('dialog.dlg', { 'aria-label': title, onclose: () => dlg.remove() }, form);
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
export function accountDialog(existing = null, after = () => location.reload()) {
  const f = (attrs) => h('input.field', attrs);
  const title = f({ type: 'text', maxlength: '60', value: existing?.title || '', placeholder: t('Maison, Travail, Gmail…'), required: true });
  const color = swatches(existing?.color || Object.keys(COLORS)[L.accounts.length % 8]);
  const user = f({ type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', value: existing?.username || '', required: true, disabled: !!existing });
  const pass = f({ type: 'password', autocomplete: 'new-password', required: !existing, placeholder: existing ? t('Inchangé') : '' });
  const name = f({ type: 'text', maxlength: '200', value: existing?.name || '', placeholder: t('Prénom Nom') });
  const email = f({ type: 'email', maxlength: '320', value: existing?.email || '' });
  const url = f({ type: 'url', placeholder: 'https://mail.example.com' });
  const imapHost = f({ type: 'text', placeholder: 'imap.example.com', autocapitalize: 'none' }), imapPort = f({ type: 'number', value: '993', min: '1', max: '65535' });
  const smtpHost = f({ type: 'text', placeholder: 'smtp.example.com', autocapitalize: 'none' }), smtpPort = f({ type: 'number', value: '587', min: '1', max: '65535' });
  const hint = h('p.muted');
  const server = h('div.stackgap');
  const preset = h('select.field', PRESETS.map(([k, label]) => h('option', { value: k }, t(label))));
  const paint = () => {
    const [, , p, note] = PRESETS.find((x) => x[0] === preset.value);
    hint.textContent = note ? t(note) : '';
    hint.hidden = !note;
    if (p.url) url.value = p.url;
    if (p.imapHost) { imapHost.value = p.imapHost; smtpHost.value = p.smtpHost; }
    const fixed = !!(p.url || p.imapHost);
    server.replaceChildren(...(fixed ? [] : p.kind === 'jmap'
      ? [h('label.stack', h('span', t('Adresse du serveur')), url)]
      : [h('div.two', h('label.stack', h('span', t('Serveur de réception (IMAP)')), imapHost), h('label.stack', h('span', t('Port')), imapPort)),
        h('div.two', h('label.stack', h('span', t('Serveur d’envoi (SMTP)')), smtpHost), h('label.stack', h('span', t('Port')), smtpPort))]));
    url.required = !fixed && p.kind === 'jmap'; imapHost.required = !fixed && p.kind === 'imap';
  };
  preset.onchange = paint;
  if (!existing) paint();
  const body = [
    !existing && h('label.stack', h('span', t('Fournisseur')), preset),
    h('div.two', h('label.stack', h('span', t('Titre du compte')), title), h('div.stack', h('span', t('Pastille')), color.el)),
    !existing && hint, !existing && server,
    h('label.stack', h('span', t('Adresse courriel ou nom d’utilisateur')), user),
    h('label.stack', h('span', existing ? t('Nouveau mot de passe du compte de courriel') : t('Mot de passe du compte de courriel')), pass),
    (!existing || existing.kind === 'imap') && h('div.two', h('label.stack', h('span', t('Nom affiché')), name), h('label.stack', h('span', t('Adresse d’envoi')), email)),
    h('p.muted', t('Le mot de passe est enregistré chiffré ; seul votre mot de passe Harfang permet de le relire.')),
  ];
  const remove = existing && h('button.btn.danger.left', { type: 'button', onclick: async () => {
    if (!(await confirmDialog(t('Retirer « {0} » de Harfang ?', existing.title), t('Les courriels restent sur le serveur de courriel ; seul le lien avec Harfang est retiré.'), t('Retirer')))) return;
    try { await api(`/api/accounts/${existing.id}`, { method: 'DELETE' }); location.reload(); } catch (e) { fail(e); }
  } }, t('Retirer ce compte'));
  modal(existing ? t('Régler le compte') : t('Ajouter un compte de courriel'), body, existing ? t('Enregistrer') : t('Ajouter'), async () => {
    if (existing) {
      const b = { title: title.value, color: color.value, ...(pass.value ? { password: pass.value } : {}), ...(existing.kind === 'imap' ? { name: name.value, email: email.value } : {}) };
      await api(`/api/accounts/${existing.id}`, { method: 'PATCH', body: JSON.stringify(b) });
      return after();
    }
    const p = PRESETS.find((x) => x[0] === preset.value)[2];
    const b = { kind: p.kind, title: title.value, color: color.value, username: user.value, password: pass.value, name: name.value, email: email.value,
      ...(p.kind === 'jmap' ? { url: url.value } : { imapHost: imapHost.value, imapPort: Number(imapPort.value), smtpHost: smtpHost.value, smtpPort: Number(smtpPort.value) }) };
    const r = await api('/api/accounts', { method: 'POST', body: JSON.stringify(b) });
    switchTo(r.account.id);
  }, remove ? [remove] : []);
}

// ---------- écrans hors boîte : installation, bienvenue, compte en panne ----------
export function setupFields() {
  const user = h('input.field', { type: 'text', name: 'username', autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false', minlength: '2', maxlength: '64' });
  const display = h('input.field', { type: 'text', autocomplete: 'name', maxlength: '120' });
  const pass = h('input.field', { type: 'password', autocomplete: 'new-password', required: true, minlength: '10' });
  const again = h('input.field', { type: 'password', autocomplete: 'new-password', required: true, minlength: '10' });
  return { user, display, pass, again, els: [
    h('label.stack', h('span', t('Nom d’utilisateur')), user), h('label.stack', h('span', t('Votre nom')), display),
    h('label.stack', h('span', t('Mot de passe (10 caractères ou plus)')), pass), h('label.stack', h('span', t('Confirmez le mot de passe')), again)] };
}
export function renderWelcome(app, logo, logout, problem = null) {
  const a = problem?.account;
  const pass = h('input.field', { type: 'password', autocomplete: 'off', required: true });
  const err = h('p.form-error', { role: 'alert' }, problem?.message || '');
  app.replaceChildren(h('main.login', h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    if (!a) return accountDialog();
    try { await api(`/api/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ password: pass.value }) }); location.reload(); } catch (ex) { err.textContent = t(ex.message); }
  } },
  h('img', { src: logo, alt: '', width: '96', height: '96' }),
  a ? [h('h1', a.title), err, h('label.stack', h('span', t('Mot de passe du compte de courriel')), pass), h('button.btn.primary.block', { type: 'submit' }, t('Enregistrer et ouvrir'))]
    : [h('h1', t('Bienvenue, {0}', L.user.display || L.user.name)), h('p.muted', t('Ajoutez un premier compte de courriel pour commencer. Vous pourrez en ajouter d’autres ensuite.')),
      h('button.btn.primary.block', { type: 'submit' }, t('Ajouter un compte de courriel'))],
  L.accounts.length > (a ? 1 : 0) && h('div.acct-strip.always', L.accounts.filter((x) => x.id !== a?.id).map(accountButton)),
  h('button.linkbtn', { type: 'button', onclick: logout }, t('Se déconnecter')))));
  app.removeAttribute('aria-busy');
}

// ---------- sections de réglages : comptes de courriel, profil, administration ----------
export function localSections() {
  const out = {
    accounts: [t('Comptes de courriel'), 'mail', () => [
      h('p.muted', t('Chaque compte a un titre et une pastille de couleur, que vous choisissez.')),
      h('div.acct-list', L.accounts.map((a) => h('div.acct-row', pastille(a, { count: false }),
        h('span.acct-row-text', h('b', a.title), h('small', `${a.email || a.username} · ${a.kind === 'imap' ? 'IMAP' : 'JMAP'} · ${a.server || ''}`),
          a.needsPassword && h('small.warn', t('Mot de passe à saisir de nouveau'))),
        h('button.btn', { type: 'button', onclick: () => accountDialog(a) }, t('Régler'))))),
      h('div', h('button.btn.primary', { type: 'button', onclick: () => accountDialog() }, icon('plus', 16), t('Ajouter un compte de courriel'))),
    ]],
    profile: [t('Profil Harfang'), 'users', () => {
      const display = h('input.field', { type: 'text', maxlength: '120', value: L.user.display || '' });
      const cur = h('input.field', { type: 'password', autocomplete: 'current-password' }), next = h('input.field', { type: 'password', autocomplete: 'new-password', minlength: '10' });
      return [
        h('p.muted.about', t('Connecté à Harfang en tant que {0}', L.user.name) + (L.user.role === 'admin' ? ' · ' + t('administrateur') : '')),
        h('div.setting.col', h('span.setting-label', t('Votre nom')), display, h('div', h('button.btn', { type: 'button', onclick: async () => {
          try { L.user = (await api('/api/me', { method: 'PATCH', body: JSON.stringify({ display: display.value }) })).user; toast(t('Nom enregistré')); } catch (e) { fail(e); }
        } }, t('Enregistrer')))),
        h('div.setting.col', h('span.setting-label', t('Mot de passe Harfang'), h('small', t('Il protège aussi les mots de passe de vos comptes de courriel. Ne l’oubliez pas : s’il doit être réinitialisé, ceux-ci devront être saisis de nouveau.'))),
          h('div.two', h('label.stack', h('span', t('Mot de passe actuel')), cur), h('label.stack', h('span', t('Nouveau mot de passe')), next)),
          h('div', h('button.btn', { type: 'button', onclick: async () => {
            try { await api('/api/me/password', { method: 'POST', body: JSON.stringify({ current: cur.value, next: next.value }) }); cur.value = next.value = ''; toast(t('Mot de passe changé')); } catch (e) { fail(e); }
          } }, t('Changer le mot de passe')))),
      ];
    }],
  };
  if (L.user.role === 'admin') out.admin = [t('Administration'), 'shield', adminSection];
  return out;
}
function adminSection() {
  const list = h('div.acct-list', h('p.muted', t('Chargement…')));
  const load = async () => {
    try {
      const { users } = await api('/api/admin/users');
      list.replaceChildren(...users.map((u) => h('div.acct-row', { class: u.disabled ? 'is-off' : '' },
        h('span.pastille', { style: '--pc:#b4b2a9', 'aria-hidden': 'true' }, (u.display || u.name).charAt(0).toUpperCase()),
        h('span.acct-row-text', h('b', u.display ? `${u.display} (${u.name})` : u.name),
          h('small', [u.role === 'admin' ? t('Administrateur') : t('Personne'), u.disabled ? t('désactivé') : null, t('{0} compte(s) de courriel', u.accounts), u.seen ? t('vu le {0}', fullDate(new Date(u.seen).toISOString())) : t('jamais connecté')].filter(Boolean).join(' · '))),
        h('button.btn', { type: 'button', onclick: () => userDialog(u, load) }, t('Régler')))));
    } catch (e) { list.replaceChildren(h('p.form-error', t(e.message))); }
  };
  load();
  return [
    h('p.muted', t('Vous créez les personnes qui peuvent se connecter à Harfang. Chacune ajoute ensuite ses propres comptes de courriel, que vous ne pouvez pas lire.')),
    list,
    h('div', h('button.btn.primary', { type: 'button', onclick: () => userDialog(null, load) }, icon('plus', 16), t('Créer une personne'))),
  ];
}
function userDialog(u, done) {
  const self = u?.id === L.user.id;
  const name = h('input.field', { type: 'text', value: u?.name || '', required: true, disabled: !!u, autocapitalize: 'none', spellcheck: 'false', minlength: '2', maxlength: '64' });
  const display = h('input.field', { type: 'text', value: u?.display || '', maxlength: '120' });
  const pass = h('input.field', { type: 'password', autocomplete: 'new-password', minlength: '10', required: !u, placeholder: u ? t('Inchangé') : '' });
  const role = h('select.field', { disabled: self }, h('option', { value: 'user' }, t('Personne')), h('option', { value: 'admin' }, t('Administrateur')));
  role.value = u?.role || 'user';
  const off = h('input.check', { type: 'checkbox', checked: !!u?.disabled, disabled: self });
  const remove = u && !self && h('button.btn.danger.left', { type: 'button', onclick: async () => {
    if (!(await confirmDialog(t('Supprimer {0} ?', u.name), t('Son accès à Harfang et ses comptes de courriel enregistrés ici sont supprimés. Ses courriels restent sur leurs serveurs.'), t('Supprimer')))) return;
    try { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); dlg.close(); done(); } catch (e) { fail(e); }
  } }, t('Supprimer'));
  const dlg = modal(u ? t('Régler la personne') : t('Créer une personne'), [
    h('div.two', h('label.stack', h('span', t('Nom d’utilisateur')), name), h('label.stack', h('span', t('Nom')), display)),
    h('label.stack', h('span', u ? t('Nouveau mot de passe (réinitialisation)') : t('Mot de passe (10 caractères ou plus)')), pass),
    u && !self && h('p.muted', t('Réinitialiser le mot de passe efface les mots de passe de courriel de cette personne : elle devra les saisir de nouveau.')),
    h('div.two', h('label.stack', h('span', t('Rôle')), role), u && h('label.inline', off, h('span', t('Compte désactivé')))),
  ], u ? t('Enregistrer') : t('Créer'), async () => {
    if (u) await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ display: display.value, ...(self ? {} : { role: role.value, disabled: off.checked }), ...(pass.value && !self ? { password: pass.value } : {}) }) });
    else await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ username: name.value, display: display.value, password: pass.value, role: role.value }) });
    done();
  }, remove ? [remove] : []);
  if (self) pass.disabled = true;
}

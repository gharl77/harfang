// Les clés d'accès (Face ID, Touch ID…) dans un vrai navigateur, avec un appareil imité par Chrome : en activer une, entrer avec
// elle, la retirer ; un appareil qui ne sait pas faire le secret demandé ; en mode comptes locaux, les comptes de courriel qui
// s'ouvrent avec elle. Une clé d'accès demande une adresse par nom : les pages sont ouvertes à « localhost ».
// Usage : npm run test:ui   (VERBOSE=1 pour le détail)
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, stepThenReload, crash, finish } = await pilot(9351);
const MORE = HELP + `
  const settings = async (tab) => { $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', tab).click(); await wait(300); };
  const lines = () => $$('#cles .acct-row').map((x) => x.textContent);
  // Activer la clé de cet appareil ; si le navigateur veut un second geste pour son secret, on le lui donne. (Le temps que la page
  // demande son défi d'avance, avant chaque clic.)
  const turnOn = async () => {
    await until(() => byText('#cles button', 'Activer sur cet appareil')); clearToasts(); await wait(700);
    byText('#cles button', 'Activer sur cet appareil').click();
    await until(() => toasts().includes('Clé d’accès activée') || toasts().includes('ne sait pas') || byText('#cles button', 'Confirmer avec'), 15000);
    const second = !toasts() && !!byText('#cles button', 'Confirmer avec');
    if (second) { await wait(700); byText('#cles button', 'Confirmer avec').click(); await until(() => toasts(), 15000); }
    await wait(400);
    return second;
  };
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  // Les demandes faites à l'appareil, et d'où elles partent : « click » quand c'est dans le clic même, sans attendre le réseau
  // (ce que Safari exige).
  const watch = () => { const seen = []; for (const k of ['get', 'create']) { const f = navigator.credentials[k].bind(navigator.credentials);
    navigator.credentials[k] = (o) => { seen.push(k + ':' + (window.event?.type || '')); return f(o); }; } return seen; };
`;
const step = (label, body) => raw(label, body, MORE);
const leave = (label) => stepThenReload(label, `(await module('login.js')).signOut(); await wait(5000); return 1;`, 3000, MORE);
// L'appareil imité : une clé gardée sur lui, Touch ID qui reconnaît toujours la personne ; « prf » : il sait faire le secret.
const device = async (prf) => (await browser.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true,
  hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: prf } })).authenticatorId;
const kept = async (id) => (await browser.send('WebAuthn.getCredentials', { authenticatorId: id })).credentials;
let r;
const sync = {};
try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18950', MOCK_LANG: 'fr' }); await up(18950);
  start('server.js', { PORT: '18951', JMAP_URL: 'http://127.0.0.1:18950', IMAP_HOST: '', DATA_DIR: tmp('harfang-cles-'), LOG_LEVEL: 'off' }); await up(18951);
  await browser.send('WebAuthn.enable', { enableUI: false });
  await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  let dev = await device(true);
  const A = 'http://localhost:18951/';
  await browser.viewport(1360, 860); await browser.open(A, 900);
  await browser.run(PREFS); await browser.open(A, 1200);

  // ----- serveur fixe -----
  r = await step('connexion : rien encore', `await until(() => $('.login-card')); return { lien: $('.key-link')?.textContent || '', bouton: !!$('.key-btn') };`);
  ok(r?.lien === 'Utiliser une clé d’accès' && !r.bouton, 'à la connexion, sur un appareil qui ne s’en est jamais servi ici, la clé d’accès reste discrète', r);
  r = await step('mot de passe', `type($('input[name=username]'), 'demo@exemple.test'); type($('input[name=password]'), 'demo'); $('.login-card button[type=submit]').click(); return !!(await until(() => rows() > 3, 12000));`);
  r = await step('activer', `const seen = watch(); await settings('Compte'); const second = await turnOn(); await until(() => lines().length === 1, 4000);
    return { second, avis: toasts(), lignes: lines(), memoire: JSON.parse(localStorage.getItem('harfang.cles') || '[]').length, seen };`);
  sync.activer = r?.seen;
  let held = await kept(dev);
  ok(r?.avis.includes('Clé d’accès activée') && r.lignes.length === 1 && /cet appareil/.test(r.lignes[0]) && /jamais utilisée/.test(r.lignes[0]) && r.memoire === 1 && held.length === 1 && held[0].isResidentCredential,
    'les réglages activent une clé d’accès sur cet appareil, qui la garde' + (r?.second ? ' (son secret à la seconde signature)' : ''), [r, held.length]);
  await leave('sortir');
  r = await step('connexion : la clé en premier', `await until(() => $('.login-card')); return { bouton: $('.key-btn')?.textContent || '', lien: !!$('.key-link') };`);
  ok(/^Se connecter avec /.test(r?.bouton || '') && !r.lien, '… à la connexion suivante, elle est offerte en premier', r);
  r = await step('par la clé', `const seen = watch(); await wait(700); $('.key-btn').click(); const dedans = await until(() => rows() > 3, 12000); return { dedans: !!dedans, err: $('.form-error')?.textContent || '', seen };`);
  ok(r?.dedans, '… et un clic suffit pour entrer', r);
  sync.entrer = r?.seen;
  r = await step('la liste', `await settings('Compte'); await until(() => lines().length === 1 && /dernière connexion/.test(lines()[0])); return lines();`);
  ok(/dernière connexion le/.test(r?.[0] || ''), '… la liste dit quand elle a servi', r);
  r = await step('retirer', `clearToasts(); byText('#cles button', 'Retirer').click(); await until(() => $$('dialog[open]').length > 1); byText('button', 'Retirer', dlg()).click();
    await until(() => toasts().includes('Clé d’accès retirée'), 6000); await until(() => !lines().length, 4000);
    return { vide: $('#cles').textContent.includes('Aucune clé d’accès'), memoire: localStorage.getItem('harfang.cles'), serveur: (await api('/api/cles', null, 'GET')).keys.length };`);
  ok(r?.vide && r.memoire === '[]' && r.serveur === 0, 'une clé se retire : Harfang l’oublie, et la page de cet appareil aussi', r);

  // Un appareil qui ne sait pas faire le secret : refusé, rien n'est gardé.
  await browser.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: dev });
  dev = await device(false);
  r = await step('sans le secret', `await turnOn(); return { avis: toasts(), lignes: lines().length, serveur: (await api('/api/cles', null, 'GET')).keys.length };`);
  ok(/ne sait pas encore ouvrir Harfang avec une clé d’accès/.test(r?.avis || '') && r.lignes === 0 && r.serveur === 0, 'un appareil qui ne sait pas faire le secret demandé est refusé, avec une explication ; Harfang ne garde rien', r);

  // Comme Safari : le secret vient à la signature suivante, qui demande un nouveau geste de la personne.
  await browser.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: dev });
  dev = await device(true);
  r = await step('comme Safari', `
    const seen = watch();
    const real = PublicKeyCredential.prototype.getClientExtensionResults, get = navigator.credentials.get.bind(navigator.credentials);
    PublicKeyCredential.prototype.getClientExtensionResults = function () { const x = real.call(this); return this.response instanceof AuthenticatorAttestationResponse ? { ...x, prf: { enabled: true } } : x; };
    let first = true;
    navigator.credentials.get = (o) => { if (first) { first = false; return Promise.reject(new DOMException('Un geste, d’abord', 'NotAllowedError')); } return get(o); };
    const second = await turnOn(); await until(() => lines().length === 1 && !/en attente/.test(lines()[0]), 4000);
    PublicKeyCredential.prototype.getClientExtensionResults = real; navigator.credentials.get = get;
    return { second, avis: toasts(), lignes: lines(), seen };`);
  ok(r?.second && r.avis.includes('Clé d’accès activée') && r.lignes.length === 1 && !/en attente/.test(r.lignes[0]), 'comme sur Safari, où le secret vient à la signature suivante et demande un second clic : « Confirmer avec… » termine', r);
  sync.confirmer = r?.seen;
  ok(sync.activer?.join() === 'create:click' && sync.entrer?.join() === 'get:click' && sync.confirmer?.join() === 'create:click,get:click',
    'comme Safari l’exige, la demande à l’appareil part dans le clic même, sans attendre le réseau : activer, entrer, confirmer (le défi est demandé d’avance)', sync);
  r = await step('déjà là', `clearToasts(); byText('#cles button', 'Activer sur cet appareil').click(); await until(() => byText('#cles button', 'Confirmer avec'), 10000); const dit = $('#cles').textContent;
    byText('#cles button', 'Confirmer avec').click(); await until(() => toasts(), 10000); await wait(300); return { dit: dit.includes('a déjà une clé d’accès pour vous'), avis: toasts(), lignes: lines().length };`);
  ok(r?.dit && r.avis.includes('Clé d’accès remise à jour') && r.lignes === 1, 'un appareil qui a déjà une clé pour la personne le dit, et la remet à jour (après un mot de passe changé, par exemple)', r);

  // ----- comptes locaux : la clé ouvre la clé de données de la personne, donc ses comptes de courriel -----
  start('server.js', { PORT: '18952', JMAP_URL: '', IMAP_HOST: '', DATA_DIR: tmp('harfang-cles-locaux-'), LOG_LEVEL: 'off' }); await up(18952);
  await browser.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: dev });
  dev = await device(true);
  const B = 'http://localhost:18952/';
  await browser.open(B, 900);
  await step('installation', PREFS + `await api('/api/setup', { username: 'camille', display: 'Camille', password: 'essais-interface-1', remember: true });
    await api('/api/accounts', { kind: 'jmap', title: 'Maison', color: 'coral', username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:18950' }); return 1;`);
  await browser.open(B, 3500);
  r = await step('activer (comptes locaux)', `await until(() => rows() > 3, 12000); await settings('Profil et sécurité'); await turnOn(); await until(() => lines().length === 1, 4000); return { avis: toasts(), lignes: lines() };`);
  ok(r?.avis.includes('Clé d’accès activée') && r.lignes.length === 1, 'comptes locaux : la clé s’active dans « Profil et sécurité »', r);
  await leave('sortir (comptes locaux)');
  await stepThenReload('par la clé (comptes locaux)', `await until(() => $('.key-btn')); $('.key-btn').click(); await wait(6000); return 1;`, 3500, MORE);
  r = await step('dedans', `const n = await until(() => rows() > 3, 12000); return { lignes: n ? rows() : 0, err: $('.form-error')?.textContent || '', titre: $('.acct-head b')?.textContent || '' };`);
  ok(r?.lignes > 3, '… on entre avec elle, et le compte de courriel s’ouvre sans qu’on redonne son mot de passe', r);
} catch (e) { crash(e); }

await finish();

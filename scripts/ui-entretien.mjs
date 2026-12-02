// L'entretien, dans un vrai navigateur. L'avis de nouvelle version (un faux « GitHub » répond) : dit une fois, puis dans « À
// propos ». Les appareils connectés : la liste dit celui-ci et les autres, un autre se déconnecte d'ici, puis « Déconnecter mes
// autres appareils » ; en mode comptes locaux, la liste est dans « Profil et sécurité ».
// Usage : npm run test:ui   (VERBOSE=1 pour le détail)
import http from 'node:http';
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9352);
const MORE = HELP + `
  const settings = async (tab) => { $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', tab).click(); await wait(300); };
  const lines = () => $$('#appareils .acct-row').map((x) => x.textContent);
  const confirmIt = async (label) => { await until(() => $$('dialog[open]').length > 1); byText('button', label, dlg()).click(); };
`;
const step = (label, body) => raw(label, body, MORE);
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
// Une session ouverte ailleurs, sur un « iPhone » : son témoin.
const elsewhere = async (port, body) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', 'User-Agent': IPHONE }, body: JSON.stringify(body) });
  const jar = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const open = async () => (await fetch(`http://127.0.0.1:${port}/api/session`, { headers: { 'X-Harfang': '1', 'User-Agent': IPHONE, Cookie: jar } })).status;
  await open();
  return open;
};
let r;
try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18960', MOCK_LANG: 'fr' }); await up(18960);
  const gh = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ tag_name: '2099.1.1', draft: false, prerelease: false })); }).listen(18963, '127.0.0.1');
  start('server.js', { PORT: '18961', JMAP_URL: 'http://127.0.0.1:18960', IMAP_HOST: '', DATA_DIR: tmp('harfang-appareils-'), LOG_LEVEL: 'off',
    UPDATE_CHECK: 'on', UPDATE_CHECK_URL: 'http://127.0.0.1:18963/latest', UPDATE_CHECK_DELAY_MS: '100' }); await up(18961);
  const A = 'http://127.0.0.1:18961/';
  await browser.viewport(1360, 860); await browser.open(A, 900);
  await browser.run(PREFS); await browser.open(A, 1200);
  r = await step('mot de passe', `await until(() => $('.login-card')); type($('input[name=username]'), 'demo@exemple.test'); type($('input[name=password]'), 'demo'); $('.login-card button[type=submit]').click(); await until(() => rows() > 3, 12000);
    await until(() => toasts().includes('2099.1.1'), 8000); return { avis: toasts(), bouton: !!byText('.toast button', 'Voir les nouveautés') };`);
  ok(r?.avis.includes('Harfang 2099.1.1 est publié.') && r.bouton, 'une nouvelle version publiée : Harfang le dit, avec ses nouveautés', r);
  await browser.open(A, 1500);
  r = await step('une fois', `await until(() => rows() > 3, 12000); await wait(3500); const avis = toasts(); await settings('À propos');
    const ligne = $('.notice-line'); return { avis, ligne: ligne?.textContent || '', liens: ligne ? $$('a', ligne).map((a) => a.href) : [] };`);
  ok(r && !r.avis.includes('2099.1.1') && /Une nouvelle version est publiée : 2099\.1\.1\./.test(r.ligne) && r.liens[0] === 'https://github.com/gharl77/harfang/releases/tag/2099.1.1' && /administration\.md#/.test(r.liens[1] || ''),
    '… une fois seulement ; « À propos » le redit, avec la façon de mettre à jour', r);
  await step('fermer', `dlg()?.close(); await wait(300); return 1;`);
  const phone = await elsewhere(18961, { username: 'demo@exemple.test', password: 'demo', remember: true }), other = await elsewhere(18961, { username: 'demo@exemple.test', password: 'demo', remember: true });

  r = await step('la liste', `await settings('Compte'); await until(() => lines().length === 3, 6000); return lines();`);
  ok(r?.length === 3 && /cet appareil/.test(r[0]) && /en ce moment/.test(r[0]) && r.slice(1).every((x) => /iPhone · Safari/.test(x) && /dernière activité : /.test(x) && /Déconnecter/.test(x)),
    'les réglages disent chaque appareil connecté, celui-ci en premier', r);
  r = await step('en déconnecter un', `clearToasts(); byText('#appareils .acct-row:nth-child(2) button', 'Déconnecter').click(); await confirmIt('Déconnecter');
    await until(() => toasts().includes('Appareil déconnecté'), 6000); await until(() => lines().length === 2, 4000); return { avis: toasts(), lignes: lines().length };`);
  const after = [await phone(), await other()].sort().join();
  ok(r?.avis.includes('Appareil déconnecté') && r.lignes === 2 && after === '200,401', 'un autre appareil se déconnecte d’ici : sa session ne vaut plus rien', [r, after]);
  r = await step('tous les autres', `clearToasts(); byText('#appareils button', 'Déconnecter mes autres appareils').click(); await confirmIt('Déconnecter');
    await until(() => toasts().includes('Vos autres appareils sont déconnectés'), 6000); await until(() => lines().length === 1, 4000);
    return { avis: toasts(), lignes: lines(), dedans: (await fetch('/api/session', { headers: { 'X-Harfang': '1' } })).status };`);
  ok(r?.lignes.length === 1 && /cet appareil/.test(r.lignes[0]) && r.dedans === 200 && await phone() === 401 && await other() === 401,
    '« Déconnecter mes autres appareils » : il ne reste que celui-ci, toujours ouvert', r);

  // ----- comptes locaux -----
  start('server.js', { PORT: '18962', JMAP_URL: '', IMAP_HOST: '', DATA_DIR: tmp('harfang-appareils-locaux-'), LOG_LEVEL: 'off' }); await up(18962);
  const B = 'http://127.0.0.1:18962/';
  await browser.open(B, 900);
  await step('installation', PREFS + `await api('/api/setup', { username: 'camille', display: 'Camille', password: 'essais-interface-1', remember: true });
    await api('/api/accounts', { kind: 'jmap', title: 'Maison', color: 'coral', username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:18960' }); return 1;`);
  await browser.open(B, 3500);
  const laptop = await elsewhere(18962, { username: 'camille', password: 'essais-interface-1', remember: true });
  r = await step('la liste (comptes locaux)', `await until(() => rows() > 3, 12000); await settings('Profil et sécurité'); await until(() => lines().length === 2, 6000); return lines();`);
  ok(r?.length === 2 && /cet appareil/.test(r[0]) && /iPhone · Safari/.test(r[1]), 'comptes locaux : la liste est dans « Profil et sécurité »', r);
  r = await step('en déconnecter un (comptes locaux)', `clearToasts(); byText('#appareils .acct-row:nth-child(2) button', 'Déconnecter').click(); await confirmIt('Déconnecter');
    await until(() => toasts().includes('Appareil déconnecté'), 6000); await until(() => lines().length === 1, 4000); return lines().length;`);
  ok(r === 1 && await laptop() === 401, '… un autre appareil s’y déconnecte de même', r);
  gh.close();
} catch (e) { crash(e); }

await finish();

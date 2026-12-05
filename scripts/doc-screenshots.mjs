#!/usr/bin/env node
// Produit les captures d'écran de la documentation (docs/images/<langue>/) et, au passage, parcourt
// l'application en vérifiant qu'aucune erreur JavaScript n'apparaît. Aucune dépendance : le script lance
// lui-même le faux serveur JMAP et Harfang, puis pilote Chrome par son protocole de débogage.
//
// Usage :  node scripts/doc-screenshots.mjs          (CHROME=/chemin/vers/chrome pour un autre navigateur)
//          ONLY=agenda,reglages node scripts/doc-screenshots.mjs          (seulement ces captures)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, problems, sleep } from './dev/chrome.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));


// Morceaux de script exécutés dans la page.
const WAIT = (ms) => `await new Promise((r) => setTimeout(r, ${ms}));`;
const ROW = (text) => `[...document.querySelectorAll('.row')].find((r) => r.textContent.includes(${JSON.stringify(text)}))?.click(); ${WAIT(1300)}`;
const CLOSE = `document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ${WAIT(300)}`;
const TAB = (key) => `document.querySelector('.set-tab[data-key="${key}"]').click(); ${WAIT(900)}`;
// Un appel au serveur de démonstration ; et une entrée du menu du compte.
const CALL = (calls) => `await fetch('/api/jmap', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify({ using: [], methodCalls: ${calls} }) });`;
const ACCOUNT = (label) => `document.querySelector('.account').click(); ${WAIT(300)} [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes(${JSON.stringify(label)})).click(); ${WAIT(1500)}`;
const PREFS = (lang, theme) => `localStorage.setItem('harfang.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('harfang.prefs') || '{}'), lang: ${JSON.stringify(lang)}, theme: ${JSON.stringify(theme)}, look: 'bd', newsSeen: '9999.12.1' }));`; // sans l'avis « Du nouveau » sur les captures

// Mode comptes locaux : compte administrateur, deux comptes de courriel, barre de pastilles.
async function captureLocal(lang, browser) {
  const out = path.join(ROOT, 'docs', 'images', lang);
  const file = (name) => path.join(out, `${name}.jpg`);
  const en = lang === 'en';
  const port = en ? 18784 : 18783, mockA = en ? 18794 : 18793, mockB = en ? 18796 : 18795;
  const base = `http://127.0.0.1:${port}`;
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-doc-local-'));
  const env = { ...process.env, JMAP_URL: '', IMAP_HOST: '', PORT: String(port), DATA_DIR: data, LOG_LEVEL: 'warn' };
  const kids = [
    spawn(process.execPath, ['scripts/mock-jmap.mjs'], { cwd: ROOT, env: { ...process.env, MOCK_LANG: lang, MOCK_PORT: String(mockA) }, stdio: 'ignore' }),
    spawn(process.execPath, ['scripts/mock-jmap.mjs'], { cwd: ROOT, env: { ...process.env, MOCK_LANG: en ? 'fr' : 'en', MOCK_PORT: String(mockB) }, stdio: 'ignore' }),
    spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'inherit' })];
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch {} await sleep(100); }
  console.log(`\nCaptures, comptes locaux — ${lang}`);
  const post = (p, body) => `await fetch(${JSON.stringify(p)}, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify(${JSON.stringify(body)}) });`;
  try {
    await browser.viewport(1360, 860);
    browser.at(`${lang} premier lancement`);
    await browser.open(base + '/', 1200);
    await browser.run(PREFS(lang, 'dark'));
    await browser.open(base + '/', 1500);
    await browser.run(`const f = document.querySelectorAll('.login-card input.field'); f[0].value = 'camille'; f[1].value = 'Camille Tremblay'; f[2].value = f[3].value = '••••••••••••';`);
    await browser.shot(file('premier-lancement'));

    browser.at(`${lang} comptes`);
    await browser.run(post('/api/setup', { username: 'camille', display: 'Camille Tremblay', password: 'documentation-harfang', remember: true })
      + post('/api/accounts', { kind: 'jmap', title: en ? 'Home' : 'Maison', color: 'gold', url: `http://127.0.0.1:${mockA}`, username: 'demo@exemple.test', password: 'demo' })
      + post('/api/accounts', { kind: 'jmap', title: en ? 'Work' : 'Travail', color: 'coral', url: `http://127.0.0.1:${mockB}`, username: 'demo@exemple.test', password: 'demo' }));
    await browser.open(base + '/', 3200);
    await browser.run(`${ROW('Hydro')} ${WAIT(1200)}`);
    await browser.shot(file('comptes'));

    browser.at(`${lang} toutes les boîtes`);
    await browser.run(`document.querySelector('.rail .acct').click(); ${WAIT(2500)}`);
    await browser.shot(file('toutes-les-boites'));
    await browser.run(`document.querySelectorAll('.rail .acct')[1].click(); ${WAIT(1500)}`);

    // « À faire » : une échéance demain, une aujourd'hui, une passée.
    browser.at(`${lang} à faire`);
    await browser.run(`const s = await (await fetch('/api/session')).json(), id = s.accounts[0].id, call = (methodCalls) => fetch('/api/a/' + id + '/jmap', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify({ using: [], methodCalls }) }).then((r) => r.json());
      const pad = (n) => String(n).padStart(2, '0'), day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); };
      const ids = (await call([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox' }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 8 }, 'q']])).methodResponses[0][1].ids;
      await call([['Email/set', { accountId: 'a1', update: { [ids[0]]: { 'keywords/harfang-afaire': true, ['keywords/harfang-afaire-' + day(1)]: true }, [ids[2]]: { 'keywords/harfang-afaire': true, ['keywords/harfang-afaire-' + day(0) + 't1400']: true }, [ids[5]]: { 'keywords/harfang-afaire': true, ['keywords/harfang-afaire-' + day(-2)]: true }, [ids[7]]: { 'keywords/harfang-afaire': true } } }, 's']]);
      document.querySelector('.top-actions .ibtn').click(); ${WAIT(1500)} document.querySelector('.folder.is-todo').click(); ${WAIT(1800)} document.querySelector('.rows .row')?.click(); ${WAIT(1300)}`);
    await browser.shot(file('a-faire'));

    // D'un compte à l'autre.
    browser.at(`${lang} d’un compte à l’autre`);
    await browser.run(`document.querySelector('.cmdbar .cmd[data-k="move"]').click(); ${WAIT(500)} [...document.querySelectorAll('.menu .menu-item')].find((x) => /${en ? 'another account' : 'autre compte'}/.test(x.textContent)).click(); ${WAIT(1500)}`);
    await browser.shot(file('passage'));
    await browser.run(CLOSE);

    // Hors ligne : des messages gardés sur l'appareil, et un message qui attend le réseau.
    browser.at(`${lang} hors ligne`);
    await browser.run(`const u = document.querySelector('script[type=module]').src, m = await import(u.replace('app.js', 'horsligne.js')); await m.setOffline('mail'); document.querySelector('.nav [role=treeitem][data-f^="box:"]').click(); ${WAIT(1500)}`);
    await browser.send('Network.enable');
    await browser.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await browser.run(`dispatchEvent(new Event('offline')); ${WAIT(1800)} document.querySelector('.compose-btn').click(); ${WAIT(600)} const i = document.querySelector('[data-row=to] input'); i.focus(); i.value = 'lea@exemple.test'; i.dispatchEvent(new Event('input', { bubbles: true })); ${WAIT(100)} const s = document.querySelector('.comp-subject'); s.value = ${JSON.stringify(en ? 'From the plane' : 'Depuis l’avion')}; s.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.comp-editor').focus(); document.execCommand('insertText', false, ${JSON.stringify(en ? 'See you tomorrow!' : 'À demain !')}); document.querySelector('.comp-bar .btn.primary').click(); ${WAIT(1500)} document.querySelectorAll('.rows .row')[1]?.click(); ${WAIT(1500)}`);
    await browser.shot(file('hors-ligne'));
    await browser.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await browser.run(`${WAIT(6000)}`);

    browser.at(`${lang} ajout d’un compte`);
    await browser.run(`document.querySelector('.rail .acct.add').click(); ${WAIT(600)} const d = [...document.querySelectorAll('dialog[open]')].pop(); const s = d.querySelector('select'); s.value = 'gmail'; s.onchange(); d.querySelector('input.field').value = 'Gmail'; ${WAIT(300)}`);
    await browser.shot(file('ajout-compte'));
    await browser.run(CLOSE);

    browser.at(`${lang} notifications`);
    await browser.send('Browser.grantPermissions', { permissions: ['notifications'], origin: base });
    await browser.run(`const u = document.querySelector('script[type=module]').src, p = await import(u.replace('app.js', 'ui.js')); p.prefs.notify = true; p.prefs.notifDetail = 'start'; p.savePrefs(); document.querySelector('.top-actions .ibtn:nth-child(2)').click(); ${WAIT(600)}`);
    await browser.run(TAB('notif'));
    await browser.shot(file('reglages-notifications'));
    await browser.run(CLOSE);

    browser.at(`${lang} administration`);
    await browser.run(`document.querySelector('.top-actions .ibtn:nth-child(2)').click(); ${WAIT(600)} document.querySelector('.set-tab[data-key="accounts"]').click(); ${WAIT(700)}`);
    await browser.shot(file('comptes-de-courriel'));
    await browser.run(TAB('profile'));
    await browser.shot(file('profil'));
    await browser.run(TAB('admin'));
    await browser.shot(file('administration'));
    await browser.run(CLOSE);

    browser.at(`${lang} téléphone, comptes`);
    await browser.viewport(390, 844, true);
    await browser.open(base + '/', 3000);
    await browser.run(`document.querySelector('.top .ibtn').click(); ${WAIT(600)}`);
    await browser.shot(file('telephone-comptes'));
    await browser.viewport(1360, 860);
    await browser.run(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } });`);
  } finally {
    await stop(kids, data);
    await sleep(400);
  }
}

async function capture(lang, browser) {
  const out = path.join(ROOT, 'docs', 'images', lang);
  fs.mkdirSync(out, { recursive: true });
  const file = (name) => path.join(out, `${name}.jpg`);
  const en = lang === 'en';
  const port = en ? 18782 : 18781, mockPort = en ? 18792 : 18791;
  const base = `http://127.0.0.1:${port}`;
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-doc-'));
  const env = { ...process.env, MOCK_LANG: lang, MOCK_PORT: String(mockPort), PORT: String(port), JMAP_URL: `http://127.0.0.1:${mockPort}`, DATA_DIR: data, LOG_LEVEL: 'warn',
    SPELLCHECK_URL: `http://127.0.0.1:${mockPort}/gr` };
  const kids = [spawn(process.execPath, ['scripts/mock-jmap.mjs'], { cwd: ROOT, env, stdio: 'ignore' }), spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'inherit' })];
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch {} await sleep(100); }
  console.log(`\nCaptures — ${lang}`);
  try {
    await browser.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', acceptLanguage: en ? 'en-CA,en' : 'fr-CA,fr' });
    await browser.send('Emulation.setLocaleOverride', { locale: en ? 'en-CA' : 'fr-CA' }).catch(() => {});
    await browser.viewport(1360, 860);

    browser.at(`${lang} connexion`);
    await browser.open(base + '/', 1200);
    await browser.run(PREFS(lang, 'dark'));
    await browser.open(base + '/', 1500);
    await browser.run(`const f = document.querySelectorAll('.login-card input'); f[0].value = 'demo@exemple.test'; f[1].value = '••••••••';`);
    await browser.shot(file('connexion'));

    browser.at(`${lang} boîte de réception`);
    await browser.run(`await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
    await browser.open(base + '/', 2500);
    await browser.run(ROW(en ? 'cottage' : 'chalet'));
    await browser.shot(file('boite-de-reception'));

    // Les deux autres dispositions (voir SKINS dans ui.js), tant que les nouveaux messages portent leur étoile ; la planche revient ensuite.
    browser.at(`${lang} dispositions`);
    const SKIN = (skin) => `localStorage.setItem('harfang.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('harfang.prefs') || '{}'), skin: ${JSON.stringify(skin)} }));`;
    await browser.run(SKIN('fil'));
    await browser.open(base + '/', 2500);
    await browser.shot(file('disposition-fil'));
    await browser.run(SKIN('kiosque'));
    await browser.open(base + '/', 2500);
    await browser.run(ROW(en ? 'cottage' : 'chalet'));
    await browser.shot(file('disposition-kiosque'));
    await browser.run(SKIN('planche'));
    await browser.open(base + '/', 2500);

    browser.at(`${lang} message`);
    await browser.run(ROW('Hydro'));
    await browser.shot(file('message'));
    await browser.run(ROW(en ? 'deck plan' : 'terrasse'));
    await browser.run(`document.querySelector('.msg-from .msg-name').click(); ${WAIT(400)}`);
    await browser.shot(file('fiche'));
    await browser.run(CLOSE);
    await browser.run(ROW('Invitation'));
    await browser.shot(file('invitation'));

    browser.at(`${lang} menus et actions`);
    await browser.run(`document.querySelector('.msg-actions .ibtn:last-child').click(); ${WAIT(400)}`);
    await browser.shot(file('menu-message'));
    await browser.run(CLOSE);
    await browser.run(`document.querySelector('.lh-sort').click(); ${WAIT(300)} ${CLOSE}`);
    await browser.run(`document.querySelector('.search-adv').click(); ${WAIT(400)}`);
    await browser.shot(file('recherche-avancee'));
    await browser.run(CLOSE);
    await browser.run(`const s = document.querySelector('.search input'); s.value = ${JSON.stringify(en ? 'bill' : 'facture')}; s.form.requestSubmit(); ${WAIT(1200)} s.value = ''; s.dispatchEvent(new Event('search')); ${WAIT(900)}`);

    browser.at(`${lang} rédaction`);
    await browser.run(ROW(en ? 'cottage' : 'chalet'));
    await browser.run(`document.querySelector('.msg-actions .ibtn').click(); ${WAIT(900)} document.querySelector('.comp-editor').focus(); document.execCommand('insertText', false, ${JSON.stringify(en ? 'Perfect, see you Saturday!' : 'Parfait, à samedi !')}); ${WAIT(3200)}`);
    await browser.shot(file('redaction'));
    // Ses disponibilités, dans la réponse : les moments libres de l'agenda, à cocher (fermé sans rien insérer).
    await browser.run(`document.querySelector('.comp-avail').click(); ${WAIT(1800)}`);
    await browser.shot(file('disponibilites'));
    await browser.run(`[...document.querySelectorAll('dialog[open]')].pop().close(); ${WAIT(500)}`);
    // Le correcteur (le faux LanguageTool du serveur de démonstration) : les fautes soulignées, et la carte de l'une d'elles.
    browser.at(`${lang} correcteur`);
    await browser.run(`const ed = document.querySelector('.comp-editor'), find = (word) => { const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(word); if (i >= 0) return [n, i]; } return null; };
      const caret = (n, i) => { const r = document.createRange(); r.setStart(n, i); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); };
      const [n0, i0] = find(${JSON.stringify(en ? 'Saturday!' : 'samedi !')}); ed.focus(); caret(n0, i0 + ${en ? 9 : 8});
      document.execCommand('insertText', false, ${JSON.stringify(en ? ' I’ll bring the the dessert , and I did recieve Lise’s note.' : ' J’apporte le le dessert , et le mesage de Lise.')}); ${WAIT(2800)}
      const [n1, i1] = find(${JSON.stringify(en ? 'recieve' : 'mesage')}); caret(n1, i1 + 3); ed.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); ${WAIT(600)}`);
    await browser.shot(file('correcteur'));
    await browser.run(`document.querySelector('.comp-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); ${WAIT(300)}`);
    await browser.run(`document.querySelector('.comp-bar .btn.primary').click(); ${WAIT(2200)}`);

    browser.at(`${lang} lire en écrivant`);
    await browser.run(`document.querySelector('.compose-btn').click(); ${WAIT(700)} const i = document.querySelector('[data-row=to] input'); i.focus(); i.value = 'Maude Gagnon <maude@exemple.test>;'; i.dispatchEvent(new Event('input', { bubbles: true })); const s = document.querySelector('.comp-subject'); s.value = ${JSON.stringify(en ? 'November bill' : 'Facture de novembre')}; s.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.comp-editor').focus(); document.execCommand('insertText', false, ${JSON.stringify(en ? 'Hi Maude, the bill has arrived: ' : 'Salut Maude, la facture est arrivée : ')}); ${WAIT(400)}`);
    await browser.run(ROW('Hydro'));
    await browser.run(`document.querySelectorAll('.toast').forEach((x) => x.remove());`);
    await browser.shot(file('lire-en-ecrivant'));
    await browser.run(`document.querySelectorAll('.dock-bar .ibtn')[2].click(); ${WAIT(1500)}`);

    browser.at(`${lang} relances et infolettres`);
    await browser.run(`const day = (n) => new Date(Date.now() - n * 864e5).toISOString(), at = (n) => Math.floor((Date.now() + n * 864e5) / 1000), mail = (subject, name, email, sent, words) => ({ mailboxIds: { 'm-sent': true }, keywords: { $seen: true, 'harfang-relance': true, ...words }, from: [{ name: 'Camille Tremblay', email: 'demo@exemple.test' }], to: [{ name, email }], subject, receivedAt: day(sent), bodyValues: { t: { value: 'Bonjour' } }, textBody: [{ partId: 't', type: 'text/plain' }] });
      const list = (name, email, n, seen, subject) => Array.from({ length: n }, (_, i) => ({ mailboxIds: { 'm-inbox': true }, keywords: i < seen ? { $seen: true } : {}, from: [{ name, email }], to: [{ email: 'demo@exemple.test' }], subject, receivedAt: day(8 + i * 4), 'header:List-Unsubscribe:asURLs': ['https://x'], bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] }));
      const all = [mail(${JSON.stringify(en ? 'Quote for the roof' : 'Devis pour la toiture')}, 'Olivier Roy', 'olivier@exemple.test', 6, { 'harfang-relance-due': true }), mail(${JSON.stringify(en ? 'Date of the next meeting' : 'Date de la prochaine réunion')}, 'Léa Fortin', 'lea@exemple.test', 1, { ['harfang-relance-' + at(4)]: true }), ...list(${JSON.stringify(en ? 'Northern Shop' : 'Boutique du Nord')}, 'info@boutique.test', 14, 1, ${JSON.stringify(en ? 'This week’s sale' : 'Les soldes de la semaine')}), ...list(${JSON.stringify(en ? 'Tech Letter' : 'La lettre techno')}, 'lettre@techno.test', 9, 6, ${JSON.stringify(en ? 'News of the month' : 'Les nouvelles du mois')})];
      ${CALL("[['Email/set', { accountId: 'a1', create: Object.fromEntries(all.map((x, i) => ['n' + i, x])) }, 's']]")} document.querySelector('.top-actions .ibtn').click(); ${WAIT(1500)} (await import(document.querySelector('script[type=module]').src.replace('app.js', 'nudge.js'))).checkNudges(true); ${WAIT(1200)} document.querySelectorAll('.toast').forEach((x) => x.remove());`);
    await browser.run(ACCOUNT(en ? 'Follow-ups' : 'Relances'));
    await browser.shot(file('relances'));
    await browser.run(CLOSE);
    await browser.run(ACCOUNT(en ? 'Newsletters' : 'Infolettres'));
    await browser.run(WAIT(1200));
    await browser.shot(file('infolettres'));
    await browser.run(CLOSE);
    // Faire le ménage : la boutique qui écrit chaque semaine, dont on ne garde que le plus récent (fermé sans rien faire).
    browser.at(`${lang} ménage`);
    await browser.run(`${CALL(`[['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: {}, from: [{ name: ${JSON.stringify(en ? 'Northern Shop' : 'Boutique du Nord')}, email: 'info@boutique.test' }], to: [{ email: 'demo@exemple.test' }], subject: ${JSON.stringify(en ? 'This week’s sale' : 'Les soldes de la semaine')}, receivedAt: new Date().toISOString(), 'header:List-Unsubscribe:asURLs': ['https://x'], bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']]`)}
      document.querySelector('.top-actions .ibtn').click(); ${WAIT(1500)}
      const r = [...document.querySelectorAll('.rows .row')].find((x) => x.textContent.includes(${JSON.stringify(en ? 'This week’s sale' : 'Les soldes de la semaine')}));
      r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 360, clientY: 260 })); ${WAIT(400)}
      [...document.querySelectorAll('.menu-item')].find((x) => x.textContent.includes(${JSON.stringify(en ? 'Sweep…' : 'Faire le ménage…')})).click(); ${WAIT(700)}
      [...document.querySelectorAll('dialog[open]')].pop().querySelector('input[value=latest]').click(); ${WAIT(300)}`);
    await browser.shot(file('menage'));
    await browser.run(CLOSE);
    await browser.run(`const ids = (await (await fetch('/api/jmap', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify({ using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { operator: 'OR', conditions: [{ from: 'boutique.test' }, { from: 'techno.test' }, { hasKeyword: 'harfang-relance' }] }, limit: 60 }, 'q']] }) })).json()).methodResponses[0][1].ids; ${CALL("[['Email/set', { accountId: 'a1', destroy: ids }, 's']]")} document.querySelector('.top-actions .ibtn').click(); ${WAIT(1200)} (await import(document.querySelector('script[type=module]').src.replace('app.js', 'nudge.js'))).checkNudges(true); ${WAIT(900)}`);

    browser.at(`${lang} prudence`);
    const odd = en ? 'Your account will be closed' : 'Votre compte sera fermé';
    await browser.run(`const set = (args) => fetch('/api/jmap', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify({ using: [], methodCalls: [['Email/set', { accountId: 'a1', ...args }, 's']] }) }).then((r) => r.json()).then((r) => r.methodResponses[0][1]); window.__odd = (await set({ create: { n: { mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: [{ name: 'Maude Gagnon', email: 'maude.gagnon@ailleurs.example' }], to: [{ email: 'demo@exemple.test' }], subject: ${JSON.stringify(odd)}, bodyValues: { h: { value: ${JSON.stringify(en ? '<p>Hello,</p><p>Your account will be closed tonight. Confirm your password here: <a href="https://connexion.ailleurs.example/">https://www.banque.example/account</a></p>' : '<p>Bonjour,</p><p>Votre compte sera fermé ce soir. Confirmez votre mot de passe ici : <a href="https://connexion.ailleurs.example/">https://www.banque.example/compte</a></p>')} } }, htmlBody: [{ partId: 'h', type: 'text/html' }] } } })).created.n.id; document.querySelector('.top-actions .ibtn').click(); ${WAIT(1500)}`);
    await browser.run(ROW(odd));
    await browser.shot(file('prudence'));
    await browser.run(`await fetch('/api/jmap', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Harfang': '1' }, body: JSON.stringify({ using: [], methodCalls: [['Email/set', { accountId: 'a1', destroy: [window.__odd] }, 's']] }) }); document.querySelector('.top-actions .ibtn').click(); ${WAIT(1200)}`);

    browser.at(`${lang} réglages`);
    await browser.run(`document.querySelector('.top-actions .ibtn:nth-child(2)').click(); ${WAIT(600)}`);
    await browser.shot(file('reglages'));
    for (const k of ['list', 'read', 'notif']) await browser.run(TAB(k));
    await browser.run(TAB('write'));
    await browser.run(`const e = document.querySelector('.sig-edit'); e.focus(); document.execCommand('insertHTML', false, '<b>Camille Tremblay</b><br><span style="color:#2f5a9e">418 555-0100</span>'); ${WAIT(300)}
      for (let i = 0; i < 50 && document.querySelector('.set-state')?.dataset.state !== 'saved'; i++) ${WAIT(100)}
      const p = document.querySelector('.set-pane'), base = p.getBoundingClientRect().top - p.scrollTop, boxes = [], walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (n.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(n); for (const b of r.getClientRects()) boxes.push([b.top - base, b.bottom - base]); }
      for (const c of p.querySelectorAll('input, select, textarea, button, [contenteditable]')) { const b = c.getBoundingClientRect(); boxes.push([b.top - base, b.bottom - base]); }
      const view = p.clientHeight, end = p.scrollHeight - view, clear = (y) => boxes.every(([a, b]) => y <= a || y >= b), sig = e.closest('.setting').getBoundingClientRect();
      let s = 0; while (s <= end && !(clear(s) && clear(s + view) && sig.top - base >= s && sig.bottom - base <= s + view)) s++;
      p.scrollTop = s <= end ? s : sig.top - base - 1; ${WAIT(300)}`);
    await browser.shot(file('reglages-redaction'));
    await browser.run(TAB('junk'));
    await browser.run(TAB('rules'));
    await browser.run(`document.querySelector('.rules-head .btn').click(); ${WAIT(500)} const d = [...document.querySelectorAll('dialog[open]')].pop(); const i = d.querySelectorAll('input.field'); i[0].value = ${JSON.stringify(en ? 'Bills' : 'Factures')}; i[0].dispatchEvent(new Event('input')); i[1].value = 'hydro.exemple.test'; i[1].dispatchEvent(new Event('input')); const s = d.querySelectorAll('select'); s[3].value = 'm-fact'; s[3].dispatchEvent(new Event('change')); ${WAIT(200)}`);
    await browser.shot(file('regle'));
    await browser.run(`[...document.querySelectorAll('dialog[open]')].pop().querySelector('.btn.primary').click(); ${WAIT(1500)}`);
    await browser.run(`document.querySelectorAll('.toast').forEach((x) => x.remove());`);
    await browser.shot(file('regles'));
    for (const k of ['cats', 'account']) await browser.run(TAB(k));
    await browser.shot(file('reglages-compte'));
    await browser.run(TAB('about'));
    await browser.shot(file('a-propos'));
    await browser.run(CLOSE);

    browser.at(`${lang} contacts et agenda`);
    await browser.run(`document.querySelectorAll('.module')[1].click(); ${WAIT(1200)} document.querySelector('.c-row')?.click(); ${WAIT(400)}`);
    await browser.shot(file('contacts'));
    // Une semaine bien remplie : le dimanche d'abord, quel que soit le jour où l'on fait ces images.
    await browser.run(`const pad = (n) => String(n).padStart(2, '0'), day = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - d.getDay() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }, zone = Intl.DateTimeFormat().resolvedOptions().timeZone, ev = (title, d, h, duration, o = {}) => ({ '@type': 'Event', title, start: day(d) + 'T' + h + ':00', timeZone: zone, duration, calendarIds: { cal1: true }, ...o }), guest = (name, email, participationStatus, roles = { attendee: true }) => ({ '@type': 'Participant', name, email, roles, participationStatus });
      const list = [ev(${JSON.stringify(en ? 'Piano lesson' : 'Cours de piano')}, 1, '16:30', 'PT1H', { calendarIds: { cal2: true }, recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly' }] }), ev(${JSON.stringify(en ? 'Project meeting' : 'Réunion de projet')}, 2, '09:30', 'PT1H30M', { locations: { l1: { '@type': 'Location', name: 'https://meet.jit.si/Projet' } }, recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'weekly', byDay: [{ '@type': 'NDay', day: 'tu' }, { '@type': 'NDay', day: 'th' }] }], replyTo: { imip: 'mailto:demo@exemple.test' }, participants: { o: guest('Camille Tremblay', 'demo@exemple.test', 'accepted', { owner: true, attendee: true }), a: guest('Léa Fortin', 'lea@exemple.test', 'accepted'), b: guest('Olivier Roy', 'olivier@exemple.test', 'tentative') } }), ev(${JSON.stringify(en ? 'Call with Olivier' : 'Appel avec Olivier')}, 2, '10:15', 'PT45M'), ev(${JSON.stringify(en ? 'Lunch with Maude' : 'Dîner avec Maude')}, 4, '12:00', 'PT1H30M', { calendarIds: { cal2: true } }), ev(${JSON.stringify(en ? 'Report due' : 'Remise du rapport')}, 5, '00:00', 'P1D', { showWithoutTime: true, timeZone: null })];
      ${CALL("[['CalendarEvent/set', { accountId: 'a1', create: Object.fromEntries(list.map((x, i) => ['e' + i, x])) }, 's']]")} document.querySelectorAll('.module')[2].click(); ${WAIT(1400)} document.querySelectorAll('.cal-modes .chipbtn')[1].click(); ${WAIT(1200)}
      // La journée depuis 7 h, quelle que soit l'heure où l'on fait ces images.
      const grid = document.querySelector('.cal-time'), body = grid.querySelector('.cal-time-body'); if (body) grid.scrollTop = 7 * body.offsetHeight / 24 - 8; ${WAIT(300)}`);
    await browser.shot(file('agenda'));
    await browser.run(`[...document.querySelectorAll('.cal-ev')].find((x) => /${en ? 'Project meeting' : 'Réunion de projet'}/.test(x.textContent)).click(); ${WAIT(900)} [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.includes(${JSON.stringify(en ? 'Edit the series' : 'Modifier la série')})).click(); ${WAIT(900)} const b = document.querySelector('dialog[open] .dlg-body'); b.scrollTop = 300; ${WAIT(300)}`);
    await browser.shot(file('evenement'));
    await browser.run(`${CLOSE} document.querySelectorAll('.cal-modes .chipbtn')[2].click(); ${WAIT(700)} document.querySelectorAll('.cal-modes .chipbtn')[0].click(); ${WAIT(900)} document.querySelectorAll('.module')[0].click(); ${WAIT(900)}`);
    // Les tâches : celles du faux serveur, rangées par échéance.
    await browser.run(`document.querySelectorAll('.module')[3].click(); ${WAIT(1500)}`);
    await browser.shot(file('taches'));
    // La fiche d'une tâche : se répéter, être prévenu (fermée sans rien enregistrer).
    await browser.run(`[...document.querySelectorAll('.tk-item')].find((x) => x.textContent.includes(${JSON.stringify(en ? 'plumber' : 'plombier')})).querySelector('.tk-main').click(); ${WAIT(900)}
      const d = [...document.querySelectorAll('dialog[open]')].pop(), set = (label, v) => { const s = d.querySelector('select[aria-label="' + label + '"]'); s.value = v; for (const k of ['input', 'change']) s.dispatchEvent(new Event(k, { bubbles: true })); };
      set(${JSON.stringify(en ? 'Repeat' : 'Répéter')}, 'weekly'); set(${JSON.stringify(en ? 'Reminder' : 'Rappel')}, '-PT15M'); ${WAIT(400)}`);
    await browser.shot(file('tache-fiche'));
    await browser.run(`[...document.querySelectorAll('dialog[open]')].pop().close(); ${WAIT(400)}`);
    await browser.run(`document.querySelectorAll('.module')[0].click(); ${WAIT(900)}`);

    browser.at(`${lang} style clair`);
    await browser.run(PREFS(lang, 'light'));
    await browser.open(base + '/', 2500);
    await browser.run(ROW('Hydro'));
    await browser.shot(file('ligne-claire'));

    browser.at(`${lang} téléphone`);
    await browser.run(PREFS(lang, 'dark'));
    await browser.viewport(390, 844, true);
    await browser.open(base + '/', 2500);
    await browser.shot(file('telephone-liste'));
    // Un balayage en cours : sous la ligne, l'action choisie, à sa couleur ; le geste est ensuite interrompu, sans rien faire.
    await browser.run(`const row = document.querySelectorAll('.rows .row')[1], b = row.getBoundingClientRect(), x = b.left + b.width * 0.3, y = b.top + b.height / 2;
      const ev = (type, cx) => { const t = new Touch({ identifier: 1, target: row, clientX: cx, clientY: y }); row.dispatchEvent(new TouchEvent(type, { touches: type === 'touchcancel' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
      ev('touchstart', x); for (let i = 1; i <= 8; i++) { ev('touchmove', x + 170 * i / 8); ${WAIT(16)} } window.__swipe = () => ev('touchcancel', x + 170); ${WAIT(300)}`);
    await browser.shot(file('balayage'));
    await browser.run(`window.__swipe(); ${WAIT(400)}`);
    await browser.run(ROW('Hydro'));
    await browser.shot(file('telephone-message'));
    await browser.run(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } });`);
  } finally {
    await stop(kids, data);
  }
}

// Les serveurs finissent d'écrire avant qu'on efface leur dossier ; un dossier qui résiste ne fait pas échouer les images.
async function stop(kids, data) {
  await Promise.all(kids.map((k) => (k.exitCode !== null || k.signalCode ? null : new Promise((done) => { k.once('exit', done); k.kill(); setTimeout(done, 3000); }))));
  try { fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}

const browser = await launchChrome();
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), shoot = browser.shot;
browser.shot = (f) => (ONLY.length && !ONLY.includes(path.basename(f, '.jpg')) ? null : shoot(f));
try {
  for (const lang of ['fr', 'en']) { await capture(lang, browser); await captureLocal(lang, browser); }
} finally {
  await browser.close();
}
if (problems.length) { console.error(`\n${problems.length} anomalie(s) :\n- ` + [...new Set(problems)].join('\n- ')); process.exit(1); }
console.log('\nAucune erreur JavaScript rencontrée pendant le parcours.');

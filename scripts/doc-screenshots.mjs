#!/usr/bin/env node
// Produit les captures d'écran de la documentation (docs/images/<langue>/) et, au passage, parcourt
// l'application en vérifiant qu'aucune erreur JavaScript n'apparaît. Aucune dépendance : le script lance
// lui-même le faux serveur JMAP et Harfang, puis pilote Chrome par son protocole de débogage.
//
// Usage :  node scripts/doc-screenshots.mjs          (CHROME=/chemin/vers/chrome pour un autre navigateur)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const problems = [];

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-captures-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run',
    '--disable-extensions', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await (await fetch('http://127.0.0.1:9334/json/version')).json(); break; } catch { await sleep(200); }
  }
  const target = await (await fetch('http://127.0.0.1:9334/json/new?about:blank', { method: 'PUT' })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let next = 0, where = '';
  const waiting = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    // Toute exception ou tout « console.error » de la page est une anomalie à corriger.
    if (message.method === 'Runtime.exceptionThrown') problems.push(`${where} : exception — ${message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text}`);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') problems.push(`${where} : console.error — ${message.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (!message.id) return;
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { waiting.set(++next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  return {
    send,
    at: (label) => { where = label; },
    close: async () => { socket.close(); chrome.kill(); await sleep(1200); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { /* le système videra son dossier temporaire */ } },
    viewport: (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1.5, mobile }),
    async open(url, wait = 1800) { await send('Page.navigate', { url }); await sleep(wait); },
    async run(expression) {
      const result = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) { problems.push(`${where} : script — ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`); return undefined; }
      return result.result.value;
    },
    async shot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      console.log('  ', path.relative(ROOT, file), `${Math.round(fs.statSync(file).size / 1024)} Ko`);
    },
  };
}

// Morceaux de script exécutés dans la page.
const WAIT = (ms) => `await new Promise((r) => setTimeout(r, ${ms}));`;
const ROW = (text) => `[...document.querySelectorAll('.row')].find((r) => r.textContent.includes(${JSON.stringify(text)}))?.click(); ${WAIT(1300)}`;
const CLOSE = `document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ${WAIT(300)}`;
const TAB = (i) => `document.querySelectorAll('.set-tab')[${i}].click(); ${WAIT(900)}`;
const PREFS = (lang, theme) => `localStorage.setItem('harfang.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('harfang.prefs') || '{}'), lang: ${JSON.stringify(lang)}, theme: ${JSON.stringify(theme)}, look: 'bd' }));`;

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
    await browser.run(post('/api/setup', { username: 'camille', display: 'Camille Tremblay', password: 'documentation-harfang' })
      + post('/api/accounts', { kind: 'jmap', title: en ? 'Home' : 'Maison', color: 'gold', url: `http://127.0.0.1:${mockA}`, username: 'demo@exemple.test', password: 'demo' })
      + post('/api/accounts', { kind: 'jmap', title: en ? 'Work' : 'Travail', color: 'coral', url: `http://127.0.0.1:${mockB}`, username: 'demo@exemple.test', password: 'demo' }));
    await browser.open(base + '/', 3200);
    await browser.run(`${ROW('Hydro')} ${WAIT(1200)}`);
    await browser.shot(file('comptes'));

    browser.at(`${lang} toutes les boîtes`);
    await browser.run(`document.querySelector('.rail .acct').click(); ${WAIT(2500)}`);
    await browser.shot(file('toutes-les-boites'));
    await browser.run(`document.querySelectorAll('.rail .acct')[1].click(); ${WAIT(1500)}`);

    browser.at(`${lang} ajout d’un compte`);
    await browser.run(`document.querySelector('.rail .acct.add').click(); ${WAIT(600)} const d = [...document.querySelectorAll('dialog[open]')].pop(); const s = d.querySelector('select'); s.value = 'gmail'; s.onchange(); d.querySelector('input.field').value = 'Gmail'; ${WAIT(300)}`);
    await browser.shot(file('ajout-compte'));
    await browser.run(CLOSE);

    browser.at(`${lang} administration`);
    await browser.run(`document.querySelector('.top-actions .ibtn:nth-child(2)').click(); ${WAIT(600)} [...document.querySelectorAll('.set-tab')].at(-3).click(); ${WAIT(700)}`);
    await browser.shot(file('comptes-de-courriel'));
    await browser.run(`[...document.querySelectorAll('.set-tab')].at(-2).click(); ${WAIT(700)}`);
    await browser.shot(file('profil'));
    await browser.run(`[...document.querySelectorAll('.set-tab')].at(-1).click(); ${WAIT(1200)}`);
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
    for (const k of kids) k.kill();
    try { fs.rmSync(data, { recursive: true, force: true }); } catch {}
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
  const env = { ...process.env, MOCK_LANG: lang, MOCK_PORT: String(mockPort), PORT: String(port), JMAP_URL: `http://127.0.0.1:${mockPort}`, DATA_DIR: data, LOG_LEVEL: 'warn' };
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

    browser.at(`${lang} message`);
    await browser.run(ROW('Hydro'));
    await browser.shot(file('message'));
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
    await browser.run(`document.querySelector('.comp-bar .btn.primary').click(); ${WAIT(2200)}`);

    browser.at(`${lang} réglages`);
    await browser.run(`document.querySelector('.top-actions .ibtn:nth-child(2)').click(); ${WAIT(600)}`);
    await browser.shot(file('reglages'));
    for (const i of [1, 2]) await browser.run(TAB(i));
    await browser.run(TAB(3));
    await browser.run(`const e = document.querySelector('.sig-edit'); e.focus(); document.execCommand('insertHTML', false, '<b>Camille Tremblay</b><br><span style="color:#2f5a9e">418 555-0100</span>'); ${WAIT(300)} e.scrollIntoView({ block: 'center' }); ${WAIT(300)}`);
    await browser.shot(file('reglages-redaction'));
    await browser.run(TAB(4));
    await browser.run(TAB(5));
    await browser.run(`document.querySelector('.rules-head .btn').click(); ${WAIT(500)} const d = [...document.querySelectorAll('dialog[open]')].pop(); const i = d.querySelectorAll('input.field'); i[0].value = ${JSON.stringify(en ? 'Bills' : 'Factures')}; i[0].dispatchEvent(new Event('input')); i[1].value = 'hydro.exemple.test'; i[1].dispatchEvent(new Event('input')); const s = d.querySelectorAll('select'); s[3].value = 'm-fact'; s[3].dispatchEvent(new Event('change')); ${WAIT(200)}`);
    await browser.shot(file('regle'));
    await browser.run(`[...document.querySelectorAll('dialog[open]')].pop().querySelector('.btn.primary').click(); ${WAIT(1500)}`);
    await browser.shot(file('regles'));
    for (const i of [6, 7]) await browser.run(TAB(i));
    await browser.shot(file('reglages-compte'));
    await browser.run(CLOSE);

    browser.at(`${lang} contacts et agenda`);
    await browser.run(`document.querySelectorAll('.module')[1].click(); ${WAIT(1200)} document.querySelector('.c-row')?.click(); ${WAIT(400)}`);
    await browser.shot(file('contacts'));
    await browser.run(`document.querySelectorAll('.module')[2].click(); ${WAIT(1400)}`);
    await browser.shot(file('agenda'));
    await browser.run(`document.querySelectorAll('.cal-modes .chipbtn')[1].click(); ${WAIT(900)} document.querySelector('.cal-ev')?.click(); ${WAIT(500)} ${CLOSE} document.querySelectorAll('.module')[0].click(); ${WAIT(900)}`);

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
    await browser.run(ROW('Hydro'));
    await browser.shot(file('telephone-message'));
    await browser.run(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } });`);
  } finally {
    for (const k of kids) k.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
}

const browser = await launchChrome();
try {
  for (const lang of ['fr', 'en']) { await capture(lang, browser); await captureLocal(lang, browser); }
} finally {
  await browser.close();
}
if (problems.length) { console.error(`\n${problems.length} anomalie(s) :\n- ` + [...new Set(problems)].join('\n- ')); process.exit(1); }
console.log('\nAucune erreur JavaScript rencontrée pendant le parcours.');

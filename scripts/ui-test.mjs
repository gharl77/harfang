// Essais de l'interface dans un vrai navigateur (Chrome sans fenêtre) : on clique, on tape, on vérifie ce
// qui s'affiche et ce que le serveur a reçu. Complète les essais du serveur, qui ne voient pas l'écran.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, CHROME=/chemin/vers/chrome au besoin)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const VERSION = JSON.parse((await import('node:fs')).readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
import { launchChrome, problems, sleep, CHROME } from './dev/chrome.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
if (!CHROME) { console.error('Chrome introuvable : indiquez son chemin dans la variable CHROME.'); process.exit(2); }

const kids = [];
const start = (file, env) => { const k = spawn(process.execPath, [path.join(ROOT, file)], { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] }); kids.push(k); return k; };
const up = async (port) => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).status) return; } catch {} await sleep(100); } };
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));
process.on('exit', () => kids.forEach((k) => k.kill()));

let passed = 0, failed = 0;
const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };

// Petits outils disponibles dans la page pour chaque étape.
const HELP = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 7000) => { const t = Date.now(); for (;;) { let v; try { v = fn(); } catch { v = null; } if (v) return v; if (Date.now() - t > ms) return null; await wait(60); } };
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const byText = (sel, text, r = document) => $$(sel, r).find((e) => e.textContent.includes(text));
  const type = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const key = (k, o = {}) => (document.activeElement && document.activeElement !== document.body ? document.activeElement : document).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  const toasts = () => $$('.toast').map((t) => t.textContent).join(' | ');
  const clearToasts = () => $$('.toast').forEach((t) => t.remove());
  const item = (text) => until(() => $$('.menu button, .menu [role=menuitem]').find((x) => x.textContent.includes(text)), 2500);
  const dlg = () => $$('dialog[open]').pop();
  const rows = () => $$('.rows .row').length;
  const row = (text) => byText('.rows .row', text);
  const closeAll = async () => { $$('dialog[open]').forEach((d) => d.close()); $$('.menu').forEach((m) => m.remove()); await wait(150); };
  const api = (p, body, method = 'POST') => fetch(p, { method, headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then((r) => r.json());
`;
const PREFS = `localStorage.setItem('harfang.prefs', JSON.stringify({ lang: 'fr', theme: 'dark', look: 'bd' }));`;

const browser = await launchChrome(9336);
const step = async (label, body) => { browser.at(label); return browser.run(HELP + body); };
// Pour une action qui recharge la page : on la déclenche, puis on laisse la nouvelle page s'installer.
const stepThenReload = async (label, body, ms = 2500) => { browser.at(label); await browser.run(HELP + body).catch(() => {}); await sleep(ms); };

try {
  // =====================================================================================================
  // Mode à serveur fixé (JMAP), sur le faux serveur
  // =====================================================================================================
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18871', MOCK_LANG: 'fr', MOCK_TESTS: '1' });
  start('server.js', { PORT: '18870', JMAP_URL: 'http://127.0.0.1:18871', IMAP_HOST: '', DATA_DIR: tmp('harfang-ui-'), LOG_LEVEL: 'error' });
  await up(18870); await up(18871);
  const A = 'http://127.0.0.1:18870';
  await browser.viewport(1360, 860);
  await browser.open(A + '/', 800);
  await browser.run(PREFS);
  await browser.open(A + '/', 1200);

  let r = await step('connexion refusée', `
    const f = $$('.login-card input.field'); type(f[0], 'demo@exemple.test'); type(f[1], 'mauvais');
    $('.login-card button[type=submit]').click();
    return await until(() => $('.form-error')?.textContent.trim());`);
  ok(r === 'Identifiants refusés', 'connexion : mauvais mot de passe expliqué', r);

  r = await step('connexion', `
    const f = $$('.login-card input.field'); type(f[1], 'demo');
    $('.login-card button[type=submit]').click();
    await until(() => rows() > 3);
    const subject = await until(() => row('Hydro')?.querySelector('.row-subj')?.textContent);
    return { rows: rows(), title: document.title, subject };`);
  ok(r?.rows > 3 && /Boîte de réception/.test(r.title), 'connexion par le formulaire, liste affichée', r);
  ok(r?.subject === 'Votre facture de novembre est disponible', 'liste : l’objet s’affiche seul, sans caractère en trop', r?.subject);

  r = await step('lecture', `
    (await until(() => row('Hydro'))).click();
    const body = await until(() => $('.reader .msg, .reader iframe'));
    await wait(600);
    return { opened: !!body, subject: $('.reader h1, .reader h2, .reader .rd-title')?.textContent || $('.reader').textContent.slice(0, 80), banner: !!byText('.reader *', 'images externes') };`);
  ok(r?.opened && /facture/i.test(r.subject), 'ouverture d’un message', r);
  ok(r?.banner, 'images externes bloquées, avec le bandeau');

  r = await step('rédaction et envoi', `
    $('.compose-btn').click();
    await until(() => $('.comp-editor'));
    type($('.comp-fields input[type=text], .comp-fields input:not([type])'), 'essai@exemple.test');
    type($('input[placeholder="Ajouter un objet"]'), 'Essai interface 1');
    $('.comp-editor').focus(); document.execCommand('insertText', false, 'Bonjour depuis les essais.');
    clearToasts();
    $('.comp-bar .btn.primary').click();
    const t = await until(() => /envoy/i.test(toasts()) && toasts(), 8000);
    const boxes = (await api('/api/jmap', { using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-sent', text: 'Essai interface 1' } }, 'q']] })).methodResponses[0][1].ids.length;
    return { toast: t, sent: boxes, closed: !$('.comp-editor') };`);
  ok(/Message envoyé/.test(r?.toast || '') && r.sent === 1 && r.closed, 'nouveau message envoyé par le bouton', r);

  r = await step('envoi au clavier', `
    $('.compose-btn').click();
    await until(() => $('.comp-editor'));
    type($('.comp-fields input[type=text], .comp-fields input:not([type])'), 'essai@exemple.test');
    type($('input[placeholder="Ajouter un objet"]'), 'Essai interface 2');
    $('.comp-editor').focus(); clearToasts();
    $('.comp-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
    return await until(() => /Message envoyé/.test(toasts()), 8000);`);
  ok(r === true, 'envoi par Ctrl + Entrée');

  r = await step('réponse', `
    (await until(() => row('Hydro'))).click(); await until(() => $('.msg-actions .ibtn')); await wait(300);
    $('.msg-actions .ibtn').click();
    await until(() => $('.comp-editor'));
    const subject = $('input[placeholder="Ajouter un objet"]').value, quoted = /Hydro/.test($('.comp-editor').textContent);
    const to = $('.comp-fields').textContent;
    $('.comp-bar .ibtn[aria-label="Supprimer le brouillon"]').click(); await wait(300);
    dlg()?.querySelector('.btn.primary')?.click(); await wait(400);
    return { subject, quoted, to, closed: !$('.comp-editor') };`);
  ok(/^re\s*:/i.test(r?.subject || '') && r.quoted && /hydro/i.test(r.to) && r.closed, 'réponse : objet, destinataire, message cité', r);

  r = await step('suppression et annulation', `
    const before = rows();
    (await until(() => row('Bibliothèque'))).click(); await wait(500); clearToasts();
    $('.cmdbar button[aria-label="Supprimer"]').click();
    await until(() => rows() === before - 1);
    const gone = !row('Bibliothèque');
    const undo = await until(() => byText('.toast button', 'Annuler'));
    undo?.click();
    await until(() => !!row('Bibliothèque'));
    return { gone, back: !!row('Bibliothèque'), n: [before, rows()] };`);
  ok(r?.gone && r.back, 'supprimer puis « Annuler »', r);

  r = await step('indicateur et lu/non lu', `
    const el = row('Bibliothèque'); el.click(); await wait(500);
    $('.cmdbar button[aria-label="Ajouter un indicateur"]').click();
    const flagged = await until(() => !!$('.cmdbar button[aria-label="Retirer l’indicateur"]'));
    $('.cmdbar button[aria-label="Retirer l’indicateur"]')?.click(); await wait(400);
    return { flagged: !!flagged, unflagged: !!$('.cmdbar button[aria-label="Ajouter un indicateur"]') };`);
  ok(r?.flagged && r.unflagged, 'ajouter et retirer un indicateur', r);

  r = await step('recherche', `
    const s = $('.search input'); type(s, 'facture'); s.form.requestSubmit();
    await until(() => /Résultats/.test($('.list-head').textContent));
    const found = rows(), title = $('.list-head').textContent;
    s.value = ''; s.dispatchEvent(new Event('search')); await until(() => !/Résultats/.test($('.list-head').textContent) && rows() > found);
    return { found, title, restored: rows() };`);
  ok(r?.found >= 1 && r.restored > r.found, 'recherche puis retour à la boîte', r);

  r = await step('déplacement', `
    (await until(() => row('Bibliothèque'))).click(); await wait(400); clearToasts();
    $('.cmdbar button[aria-label="Déplacer"]').click();
    (await item('Archives')).click();
    await until(() => !row('Bibliothèque'));
    const t = await until(() => /Archives/.test(toasts()) && toasts());
    byText('.toast button', 'Annuler')?.click();
    await until(() => !!row('Bibliothèque'));
    return { toast: t, back: !!row('Bibliothèque') };`);
  ok(/Archives/.test(r?.toast || '') && r.back, 'déplacer vers un dossier puis « Annuler »', r);

  r = await step('envoi différé', `
    $('.compose-btn').click();
    await until(() => $('.comp-editor'));
    type($('.comp-fields input[type=text], .comp-fields input:not([type])'), 'essai@exemple.test');
    type($('input[placeholder="Ajouter un objet"]'), 'Essai différé');
    clearToasts();
    $('.comp-bar button[aria-label="Envoyer plus tard"]').click();
    (await item('Dans une heure')).click();
    const t = await until(() => /programm/i.test(toasts()) && toasts(), 8000);
    $('.account').click(); (await item('Envois programmés')).click();
    const line = await until(() => byText('dialog[open] .acct-row', 'Essai différé'));
    clearToasts();
    line?.querySelector('button').click();
    const cancelled = await until(() => /annulé/i.test(toasts()));
    await wait(400);
    const left = $$('dialog[open] .acct-row').length;
    await closeAll();
    return { toast: t, listed: !!line, cancelled, left };`);
  ok(/Envoi programmé/.test(r?.toast || '') && r.listed && r.cancelled && r.left === 0, 'envoyer plus tard, voir l’envoi en attente, l’annuler', r);

  r = await step('report', `
    const el = row('Marc Pelletier') || $$('.rows .row').pop();
    const subject = el.querySelector('.row-subj span').textContent;
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 400 }));
    (await item('Reporter')).click();
    clearToasts();
    (await item('Demain matin')).click();
    const t = await until(() => /Reporté/.test(toasts()) && toasts());
    await until(() => byText('.nav [role=treeitem]', 'Reportés'));
    byText('.nav [role=treeitem]', 'Reportés').click();
    await until(() => /Reportés/.test($('.list-head').textContent) && rows() === 1);
    const chip = !!$('.rows .row .cat.snooze');
    byText('.nav [role=treeitem]', 'Boîte de réception').click(); await until(() => rows() > 3);
    return { toast: t, chip, subject };`);
  ok(/Reporté/.test(r?.toast || '') && r.chip, 'reporter un message : dossier « Reportés », heure de retour affichée', r);

  r = await step('réglages', `
    $('.top-actions .ibtn[aria-label="Paramètres"]').click();
    await until(() => $('.set-tab'));
    const out = {};
    for (const tab of $$('.set-tab')) { const k = tab.dataset.key; $('.set-tab[data-key="' + k + '"]').click(); await wait(350); out[k] = $('.settings2 > :last-child').textContent.length; }
    const groups = $$('.set-group').map((g) => g.textContent);
    $('.set-tab[data-key="about"]').click(); await wait(200);
    const about = { text: $('.about-list').textContent, links: $$('.about-links a').map((x) => x.href), logo: $('.about-head img').naturalWidth > 0 };
    // navigation au clavier entre les sections
    $('.set-tab[data-key="look"]').click(); $('.set-tab[data-key="look"]').focus(); key('ArrowDown'); await wait(200);
    const next = $('.set-tab[aria-selected="true"]').dataset.key;
    await closeAll();
    return { out, groups, next, about };`);
  ok(r && Object.values(r.out).every((n) => n > 40) && r.out.notif && r.out.rules && !r.out.accounts, 'réglages : chaque section s’affiche', r);
  ok(r?.next === 'list', 'réglages : flèches du clavier entre les sections', r?.next);
  ok(r?.about?.text.includes(VERSION) && /JMAP/.test(r.about.text) && r.about.links.length === 4 && r.about.links.every((u) => u.startsWith('https://github.com/')) && r.about.logo, 'réglages : « À propos » montre la version, le mode et les liens', r?.about);

  r = await step('raccourcis', `
    document.body.focus(); $('.rows .row').click(); await wait(500);
    const first = $('.rows .row.is-open')?.dataset.id;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true })); await wait(600);
    const second = $('.rows .row.is-open')?.dataset.id;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); await wait(300);
    const help = !!dlg(); await closeAll();
    return { moved: !!first && !!second && first !== second, help };`);
  ok(r?.moved && r.help, 'raccourcis clavier : message suivant, aide', r);

  await browser.viewport(390, 700, true);
  await browser.open(A + '/', 2200);
  r = await step('téléphone', `
    const list = rows();
    (await until(() => row('Hydro'))).click(); await until(() => document.body.classList.contains('reading')); await wait(500);
    const reading = getComputedStyle($('.reader')).display !== 'none';
    const overflow = document.documentElement.scrollWidth > innerWidth + 1;
    return { list, reading, overflow, fab: !!$('.fab') };`);
  ok(r?.list > 3 && r.reading && !r.overflow, 'téléphone : liste, lecture plein écran, pas de défilement horizontal', r);
  // Un message ne doit jamais être coupé : on ouvre des gabarits fautifs et on compare la page du message à son cadre.
  const whole = (label, name, before = '') => step(label, `
    $('.rd-head .ibtn').click(); await wait(300);
    (await until(() => row('${name}'))).click();
    await until(() => $('.reader iframe.mailframe')?.contentDocument?.getElementById('fin')); await wait(300);
    ${before}
    const f = await until(() => $('.reader iframe.mailframe')); await wait(900);
    const d = f.contentDocument, p = d.documentElement, first = f.clientHeight;
    await wait(700);
    return { frame: f.clientHeight, grows: f.clientHeight - first, over: p.scrollHeight - p.clientHeight, zoom: d.body.style.zoom, state: d.readyState };`);
  r = await whole('téléphone, hauteur imposée', 'Caisse Boréale');
  ok(r && r.zoom && r.frame > 400 && r.over <= 2 && Math.abs(r.grows) <= 2, 'téléphone : un message qui impose sa hauteur, plus large que l’écran, s’affiche en entier', r);
  r = await whole('téléphone, image muette', 'Caisse Muette', "byText('.reader .banner button', 'Afficher les images').click(); await wait(200); await until(() => $('.reader iframe.mailframe')?.contentDocument?.getElementById('fin'));");
  ok(r && r.state !== 'complete' && r.zoom && r.frame > 400 && r.over <= 2, 'téléphone : un message s’affiche en entier sans attendre une image qui ne répond pas', r);
  r = await whole('téléphone, hauteur élastique', 'Caisse Élastique');
  ok(r && r.frame > 400 && r.frame < 4000 && Math.abs(r.grows) <= 2, 'téléphone : un message qui suit la hauteur de l’écran ne s’allonge pas sans fin', r);
  await browser.run(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } });`);

  // =====================================================================================================
  // Mode comptes locaux, avec deux comptes de courriel
  // =====================================================================================================
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18873', MOCK_LANG: 'en' });
  start('server.js', { PORT: '18872', JMAP_URL: '', IMAP_HOST: '', DATA_DIR: tmp('harfang-ui-local-'), LOG_LEVEL: 'error' });
  await up(18872); await up(18873);
  const B = 'http://127.0.0.1:18872';
  await browser.viewport(1360, 860);
  await browser.open(B + '/', 800);
  await browser.run(PREFS);
  await browser.open(B + '/', 1200);

  r = await step('installation', `
    const f = $$('.login-card input.field');
    type(f[0], 'camille'); type(f[1], 'Camille Tremblay'); type(f[2], 'essais-interface-1'); type(f[3], 'autre-chose-ici');
    $('.login-card button[type=submit]').click();
    const mismatch = await until(() => $('.form-error')?.textContent.trim());
    type(f[3], 'essais-interface-1');
    return { mismatch };`);
  ok(/identiques/.test(r?.mismatch || ''), 'premier lancement : mots de passe différents signalés', r);
  await stepThenReload('installation', `$('.login-card button[type=submit]').click(); await wait(1500);`, 2500);
  r = await step('bienvenue', `return (await until(() => byText('.login-card h1', 'Bienvenue'), 9000))?.textContent;`);
  ok(/Camille/.test(r || ''), 'premier lancement : compte administrateur créé par le formulaire', r);

  const addAccount = (title, port, color) => `
    const d = await until(() => dlg());
    const sel = d.querySelector('select'); sel.value = 'jmap'; sel.onchange();
    const inputs = () => $$('input.field', d);
    type(inputs()[0], '${title}');
    $$('.swatch-btn', d).find((b) => b.getAttribute('aria-label') === '${color}')?.click();
    type(d.querySelector('input[type=url]'), 'http://127.0.0.1:${port}');
    type(d.querySelector('input[autocapitalize=none]:not([type=url])') || inputs()[2], 'demo@exemple.test');
    type(d.querySelector('input[type=password]'), 'demo');
    d.querySelector('form').requestSubmit();`;
  await stepThenReload('premier compte', `
    $('.login-card button[type=submit]').click();
    ${addAccount('Maison', 18871, 'Coral')}
    await wait(2500);`, 3500);
  r = await step('premier compte ouvert', `
    await until(() => rows() > 3, 12000);
    return { rows: rows(), head: $('.acct-head b')?.textContent, rail: $$('.rail .acct').length };`);
  ok(r?.rows > 3 && r.head === 'Maison', 'ajout d’un compte de courriel par la fenêtre, boîte ouverte', r);

  await stepThenReload('second compte', `
    $('.rail .acct.add').click();
    ${addAccount('Travail', 18873, 'Teal')}
    await wait(2500);`, 3500);
  r = await step('second compte ouvert', `
    await until(() => $('.acct-head b')?.textContent === 'Travail' && rows() > 3, 12000);
    return { head: $('.acct-head b')?.textContent, rail: $$('.rail .acct').map((a) => a.textContent.trim()), color: getComputedStyle(document.documentElement).getPropertyValue('--acct').trim() };`);
  ok(r?.head === 'Travail' && r.rail.length === 4 && r.rail[0].includes('Toutes'), 'second compte : barre de comptes avec « Toutes »', r);
  ok(/^#/.test(r?.color || ''), 'filet à la couleur du compte ouvert', r?.color);

  r = await step('changement de compte', `
    window.__marque = 1;
    byText('.rail .acct', 'Maison').click();
    await until(() => $('.acct-head b')?.textContent === 'Maison' && rows() > 3, 9000);
    const fr = !!row('Hydro');
    return { stayed: window.__marque === 1, head: $('.acct-head b').textContent, fr, current: $('.rail .acct[aria-current="true"]')?.textContent.trim() };`);
  ok(r?.stayed && r.head === 'Maison' && r.fr && /Maison/.test(r.current), 'changement de compte sans recharger la page', r);

  r = await step('toutes les boîtes', `
    $('.rail .acct').click();
    await until(() => $$('.all-row').length > 6, 9000);
    const titles = new Set($$('.all-row .all-top small').map((s) => s.textContent));
    const before = $$('.all-row').length; clearToasts();
    const first = $('.all-row'); const subject = first.querySelector('.all-subject').textContent;
    first.querySelector('.all-actions button[aria-label="Archiver"]').click();
    await until(() => $$('.all-row').length === before - 1);
    const undo = await until(() => byText('.toast button', 'Annuler'));
    undo?.click();
    await until(() => byText('.all-row .all-subject', subject), 9000);
    // recherche avec un opérateur
    const s = $('.all-search'); type(s, 'objet:facture'); s.form.requestSubmit();
    await until(() => /Résultats/.test($('.all-head h2').textContent) && $$('.all-row').length > 0 && $$('.all-row').length < before, 9000);
    const found = $$('.all-row .all-subject').map((x) => x.textContent);
    return { accounts: [...titles], undone: !!byText('.all-row .all-subject', subject) || found.length > 0, found };`);
  ok(r?.accounts.length === 2, 'toutes les boîtes : les deux comptes mêlés', r?.accounts);
  ok(r?.undone, 'toutes les boîtes : archiver puis « Annuler »');
  ok(r?.found.length >= 1 && r.found.every((x) => /facture/i.test(x)), 'toutes les boîtes : recherche avec « objet: »', r?.found);

  r = await step('compte d’envoi', `
    byText('.rail .acct', 'Maison').click(); await until(() => $('.acct-head b')?.textContent === 'Maison' && rows() > 3, 9000);
    $('.compose-btn').click(); await until(() => $('.comp-editor'));
    type($('input[placeholder="Ajouter un objet"]'), 'Je change de compte');
    $('.comp-editor').focus(); document.execCommand('insertText', false, 'Texte à garder.');
    const from = $('.comp-from'); from.value = [...from.options].find((o) => o.textContent.startsWith('Travail')).value;
    from.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => $('.acct-head b')?.textContent === 'Travail' && $('.comp-editor'), 12000);
    await wait(400);
    const kept = { subject: $('input[placeholder="Ajouter un objet"]').value, body: $('.comp-editor').textContent };
    $('.comp-bar .ibtn[aria-label="Supprimer le brouillon"]').click(); await wait(300); dlg()?.querySelector('.btn.primary')?.click(); await wait(400);
    return kept;`);
  ok(r?.subject === 'Je change de compte' && /Texte à garder/.test(r.body), 'changer de compte d’envoi : le texte suit', r);

  r = await step('réglages des comptes locaux', `
    $('.top-actions .ibtn[aria-label="Paramètres"]').click(); await until(() => $('.set-tab'));
    const out = { groups: $$('.set-group').map((g) => g.textContent) };
    $('.set-tab[data-key="accounts"]').click(); await wait(400);
    out.accounts = $$('.acct-list .acct-row b').map((b) => b.textContent);
    // réordonner avec les flèches
    $('.acct-order button[aria-label="Descendre"]').click(); await wait(700);
    out.reordered = $$('.acct-list .acct-row b').map((b) => b.textContent);
    out.rail = $$('.rail .acct .acct-name').map((x) => x.textContent);
    $('.set-tab[data-key="profile"]').click(); await wait(400);
    byText('.settings2 button', 'deux étapes').click();
    out.qr = !!(await until(() => $('.qr svg path')));
    out.key = $('.totp-key')?.textContent.replace(/\\s/g, '').length;
    $('.set-tab[data-key="admin"]').click();
    out.stats = (await until(() => $$('.stat').length >= 6)) ? $$('.stat').length : 0;
    byText('.settings2 button', 'Créer une personne').click();
    const d = await until(() => $$('dialog[open]').length > 1 && dlg());
    const f = $$('input.field', d); type(f[0], 'anna'); type(f[1], 'Anna'); type(f[2], 'mot-de-passe-anna');
    d.querySelector('form').requestSubmit();
    out.people = (await until(() => $$('.settings2 .acct-list')[0] && byText('.settings2 .acct-row b', 'anna'))) ? $$('.settings2 .acct-list')[0].children.length : 0;
    byText('.settings2 button', 'lien d’invitation').click();
    out.invite = await until(() => /invitation=/.test($$('.totp-key').map((x) => x.textContent).join(' ')));
    await closeAll();
    return out;`);
  ok(r?.groups.includes('Harfang') && r.accounts.length === 2, 'réglages : groupe Harfang, liste des comptes', r);
  ok(r?.reordered[0] === r?.accounts[1] && r.rail[1] === r.reordered[0], 'ordre des comptes changé, barre mise à jour', r);
  ok(r?.qr && r.key === 32, 'validation en deux étapes : code QR et clé affichés', r);
  ok(r?.stats >= 6 && r.people === 2 && r.invite, 'administration : état du service, création d’une personne, lien d’invitation', r);

  await browser.viewport(390, 480, true);
  await browser.open(B + '/', 2600);
  r = await step('téléphone, comptes', `
    $('.top .ibtn').click(); await wait(500);
    const s = $('.nav .acct-strip'), n = $('.nav');
    const h = Math.round(s.getBoundingClientRect().height);
    n.scrollTop = 300; await wait(250);
    const top = Math.round(s.getBoundingClientRect().top);
    return { height: h, content: s.scrollHeight, visibleAfterScroll: top >= -1 && top < 20, buttons: $$('.acct', s).length };`);
  ok(r?.height >= 60 && r.visibleAfterScroll && r.buttons === 4, 'téléphone : la rangée des comptes garde sa hauteur et reste en haut', r);
} catch (e) { failed++; console.error('ERREUR', e); }

ok(problems.length === 0, 'aucune erreur JavaScript pendant le parcours', problems.slice(0, 6).join('\n'));
await browser.close();
console.log(`${passed} réussis, ${failed} échoués`);
kids.forEach((k) => k.kill());
process.exit(failed ? 1 : 0);

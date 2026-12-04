// Réseau, envois et rédaction : ce qui se passe quand le lien se coupe, quand la page se ferme au mauvais moment, quand plusieurs
// onglets sont ouverts ; les pièces jointes en route ; lire en écrivant. Suite de scripts/ui-gestes.mjs.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import net from 'node:net';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';

const PORT = 9344;
const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(PORT);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const make = async (o, box = 'm-inbox', keywords = {}) => (await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { [box]: true }, keywords, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [{ email: 'demo@exemple.test' }], bodyValues: { t: { value: o.text || 'Bonjour' } }, textBody: [{ partId: 't', type: 'text/plain' }], ...o } } }, 's']]))[0][1].created.n.id;
  const refresh = () => $('.top-actions .ibtn').click();
  const show = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && $('.msg-actions .ibtn')); await wait(300); };
  const receive = async (subject, o = {}) => { await make({ subject, ...o }); refresh(); await show(subject); };
  const write = async () => { await until(() => rows() > 3); ($('.compose-btn')?.offsetParent ? $('.compose-btn') : $('.fab')).click(); return until(() => $('.comp-editor')); };
  const to = async (v, name = 'to') => { const i = $('[data-row=' + name + '] input'); i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); };
  const words = (v) => { $('.comp-editor').focus(); document.execCommand('insertText', false, v); };
  const post = () => $('.comp-bar .btn.primary').click();
  const saved = () => until(() => /enregistré/.test($('.comp-status')?.textContent || ''), 9000);
  const shut = async () => { $$('[data-close]').find((b) => b.offsetParent)?.click(); await until(() => !$('.comp-editor')); };
  const option = async (key, value) => { const ui = await module('ui.js'); ui.prefs[key] = value; ui.savePrefs(); };
  const where = async (subject) => (await jm([['Email/query', { accountId: 'a1', filter: { subject } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['mailboxIds'] }, 'e']]))[1][1].list.map((e) => Object.keys(e.mailboxIds).join()).sort().join(' ');
  const seen = (el) => { const r = el?.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; };
`;
const step = (label, body) => raw(label, body, MORE);
// Un passage vers Harfang, qu'on coupe pour de bon : le navigateur, lui, se croit toujours en ligne.
const way = { server: null, socks: new Set(), cut(on) {
  if (on) { this.server.close(); for (const s of this.socks) s.destroy(); this.socks.clear(); return undefined; }
  this.server = net.createServer((a) => { const b = net.connect(18895, '127.0.0.1'); for (const s of [a, b]) { this.socks.add(s); s.on('error', () => {}); s.on('close', () => { a.destroy(); b.destroy(); this.socks.delete(s); }); } a.pipe(b); b.pipe(a); });
  return new Promise((r) => this.server.listen(18894, '127.0.0.1', r));
} };
const line = (offline, page = browser) => page.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

// Un autre onglet, piloté comme le premier.
async function tab(url, wait = 2500) {
  const { targetId } = await browser.send('Target.createTarget', { url });
  const info = (await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json())).find((t) => t.id === targetId);
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0;
  const waiting = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (waiting.has(d.id)) { waiting.get(d.id)(d.result || { error: d.error }); waiting.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Network.enable');
  if (Number(process.env.UI_SLOW) > 1) await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.UI_SLOW) });
  await sleep(wait);
  return { send, run: async (body) => (await send('Runtime.evaluate', { expression: `(async () => { ${MORE} ${body} })()`, awaitPromise: true, returnByValue: true })).result?.value, kill: async () => { await browser.send('Target.closeTarget', { targetId }); ws.close(); await sleep(400); } };
}

try {
  const mock = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18896', MOCK_LANG: 'fr', MOCK_CONTROL: '1' });
  start('server.js', { PORT: '18895', JMAP_URL: 'http://127.0.0.1:18896', IMAP_HOST: '', DATA_DIR: tmp('harfang-reseau-'), LOG_LEVEL: 'off' });
  await up(18896); await up(18895);
  await way.cut(false);
  const A = 'http://127.0.0.1:18894', B = 'http://127.0.0.1:18895';
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.send('Network.enable');
  await browser.open(A + '/', 2500);
  const cookie = (await browser.send('Network.getCookies', { urls: [A] })).cookies.map((c) => c.name + '=' + c.value).join('; ');
  // Le serveur, interrogé d'ailleurs que de la page.
  const direct = (methodCalls) => fetch(B + '/api/jmap', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ using: [], methodCalls }) }).then((r) => r.json()).then((r) => r.methodResponses);
  const boxesOf = async (subject) => (await direct([['Email/query', { accountId: 'a1', filter: { subject } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['mailboxIds'] }, 'e']]))[1][1].list.map((e) => Object.keys(e.mailboxIds).join()).sort().join(' ');
  const deliver = (subject, from = { name: 'Z', email: 'z@x.test' }) => direct([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: {}, from: [from], to: [], subject, bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']]);
  const until = async (fn, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) { const v = await fn(); if (v) return v; } return null; };
  let r;
  await step('début', `await until(() => rows() > 3);`);

  // =====================================================================================================
  // Le délai d'annulation : c'est Harfang qui attend
  // =====================================================================================================
  let t = await tab(A + '/');
  r = await t.run(`await option('undoSend', '5'); await write(); await to('a@x.test;'); type($('.comp-subject'), 'Parti sans la page'); words('Bonjour.'); await wait(300); post(); await until(() => /Envoi dans/.test(toasts()), 9000); return toasts();`);
  const t0 = Date.now();
  await t.kill();
  ok(/Envoi dans 5/.test(r || '') && await boxesOf('Parti sans la page') === 'm-drafts', 'envoi avec délai : le message attend', r);
  ok(await until(async () => await boxesOf('Parti sans la page') === 'm-sent', 14000) && Date.now() - t0 > 2500, 'page fermée avant la fin du délai : il part quand même, à l’heure dite', [await boxesOf('Parti sans la page'), Date.now() - t0]);
  r = await step('annuler', `await option('undoSend', '10'); await write(); await to('a@x.test;'); type($('.comp-subject'), 'Rattrapé'); words('Oups.'); await wait(300); post(); const b = await until(() => $$('.toast').find((x) => /Envoi dans/.test(x.textContent))?.querySelector('.linkbtn'), 9000); b.click(); await until(() => $('.comp-editor') && /Oups/.test($('.comp-editor').textContent)); return { texte: $('.comp-editor')?.textContent.includes('Oups'), avis: toasts() };`);
  await sleep(10500);
  ok(r?.texte && await boxesOf('Rattrapé') === 'm-drafts', '« Annuler » : le message revient, et ne part pas', [r, await boxesOf('Rattrapé')]);
  // Refusé par le serveur pendant que la page était fermée : on le dit à l'ouverture suivante.
  await step('ranger', `await shut(); clearToasts(); await option('undoSend', '5');`);
  t = await tab(A + '/');
  await t.run(`await write(); await to('a@x.test;'); type($('.comp-subject'), 'Refusé en mon absence'); words('Bonjour.'); await wait(300); post(); await until(() => /Envoi dans/.test(toasts()), 9000);`);
  await t.kill();
  const lost = (await direct([['Email/query', { accountId: 'a1', filter: { subject: 'Refusé en mon absence' } }, 'q']]))[0][1].ids;
  await direct([['Email/set', { accountId: 'a1', destroy: lost }, 's']]); // le brouillon disparaît : l'envoi échouera
  await sleep(9500);
  await browser.open(A + '/', 2500);
  r = await step('échec connu', `await until(() => rows() > 3); await until(() => /n’est pas parti/.test(toasts()), 5000); return toasts();`);
  ok(/Un message n’est pas parti/.test(r || ''), 'envoi raté pendant que la page était fermée : on l’apprend en rouvrant', r);
  await browser.open(A + '/', 2500);
  r = await step('… une fois', `await until(() => rows() > 3); await wait(1200); return toasts();`);
  ok(!/n’est pas parti/.test(r || ''), '… une seule fois', r);
  // Une réponse peut se perdre si la page se ferme pendant l'envoi lui-même : c'est elle qui dit l'avoir lue.
  const plain = (path, body = {}) => fetch(B + path, { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) }).then(async (x) => [x.status, JSON.stringify(await x.json())]);
  const unseen = async () => (await fetch(B + '/api/session', { headers: { 'X-Harfang': '1', Cookie: cookie } }).then((x) => x.json())).unsent?.length || 0;
  const H1 = 'd'.repeat(24);
  await plain('/api/hold/' + H1, { seconds: 1, using: [], methodCalls: [['EmailSubmission/set', { accountId: 'a1', create: { sub: { emailId: 'perdu' } } }, 'x']] });
  const said = await plain(`/api/hold/${H1}/result`);
  await sleep(3300);
  const still = await unseen();
  await plain(`/api/hold/${H1}/seen`);
  ok(said[0] === 200 && /notCreated/.test(said[1]) && still === 1 && await unseen() === 0, 'un refus reste à dire tant que la page n’a pas dit l’avoir lu', [said, still]);
  // Refusé sous les yeux de la personne : dit une fois, et pas de nouveau à l'ouverture suivante.
  r = await step('échec vu', `await option('undoSend', '5'); clearToasts(); await write(); await to('a@x.test;'); type($('.comp-subject'), 'Refusé devant moi'); words('Bonjour.'); await wait(300); post(); await until(() => /Envoi dans/.test(toasts()), 9000); const id = (await jm([['Email/query', { accountId: 'a1', filter: { subject: 'Refusé devant moi' } }, 'q']]))[0][1].ids; await jm([['Email/set', { accountId: 'a1', destroy: id }, 's']]); await until(() => /introuvable|n’est pas parti|non envoyé|impossible/i.test(toasts()), 12000); await wait(600); return toasts();`);
  const seenHere = await unseen();
  await sleep(3300);
  ok(/introuvable|n’est pas parti|non envoyé|impossible/i.test(r || '') && seenHere === 0 && await unseen() === 0, '… et lu tout de suite, il n’est plus à dire', [r, seenHere]);
  await step('ranger', `await closeAll(); clearToasts(); if ($('.comp-editor')) { $$('[data-close]').find((b) => b.offsetParent)?.click(); await wait(800); }`);
  await step('délai retiré', `await option('undoSend', '0'); await wait(1500);`);

  // =====================================================================================================
  // Hors ligne, puis de retour
  // =====================================================================================================
  r = await step('déjà lu', `await show('Plan de la terrasse'); return $('.reader iframe.mailframe')?.contentDocument?.body?.innerText.length;`);
  await line(true);
  r = await step('hors ligne', `const bar = await until(() => document.body.classList.contains('net-down') || (dispatchEvent(new Event('focus')), null), 9000); refresh(); const dit = await until(() => $('.netbar')?.offsetHeight > 10 && $('.netbar').textContent, 9000);
    const other = $$('.rows .row').find((x) => !x.classList.contains('is-open')); clearToasts();
    const s = other.querySelector('.row-subj').textContent; other.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); (await item('Archiver')).click(); await wait(2500);
    const back = !!row(s), n = rows(), avis = toasts(); clearToasts();
    const u = $('.rows .row.is-unread'), id = u.dataset.id; u.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); (await item('Marquer comme lu')).click(); await wait(2500);
    return { dit, back, n, avis, unread: $('.rows .row[data-id="' + id + '"]').classList.contains('is-unread') };`);
  ok(/Hors ligne|ne répond pas/.test(r?.dit || ''), 'réseau coupé : un bandeau le dit', r);
  ok(r?.back && /impossible/.test(r.avis || '') && r.unread, '… un classement ou une lecture qui n’a pas pu se faire n’a pas l’air fait', r);
  r = await step('relire hors ligne', `const open = $('.row.is-open'); const other = $$('.rows .row').find((x) => x !== open); other?.click(); await wait(1500); clearToasts(); row('Plan de la terrasse').click(); await until(() => ($('.rd-head h2')?.textContent || '').includes('Plan de la terrasse') && $('.msg-actions'), 5000); await wait(400); return ($('.reader iframe.mailframe')?.contentDocument?.body?.innerText || '').slice(0, 30);`);
  ok(r?.length > 5, '… et un message déjà lu se relit', r);
  await deliver('Arrivé pendant la coupure');
  await sleep(2500); await line(false);
  r = await step('de retour', `const t = Date.now(); const vu = await until(() => row('Arrivé pendant la coupure'), 15000); return { vu: !!vu, ms: Date.now() - t, bandeau: document.body.classList.contains('net-down') };`);
  ok(r?.vu && r.ms < 15000 && !r.bandeau, 'réseau revenu : le courrier reçu entre-temps paraît de lui-même, et le bandeau s’en va', r);

  // Écrit hors ligne, application fermée par le système : le texte n'est pas perdu.
  t = await tab(A + '/');
  await t.run(`await until(() => rows() > 3);`);
  way.cut(true);
  r = await t.run(`await write(); await to('ami@x.test;'); type($('.comp-subject'), 'Écrit dans le métro'); words('Un long message écrit hors ligne.'); await wait(5000); return $('.comp-status')?.textContent;`);
  await t.kill(); await way.cut(false);
  ok(/non enregistré/.test(r || '') && await boxesOf('Écrit dans le métro') === '', 'écrit hors ligne : pas encore sur le serveur', [r, await boxesOf('Écrit dans le métro')]);
  await browser.open(A + '/', 2500);
  r = await step('reprise', `await until(() => rows() > 3); const d = await until(() => dlg() && /Reprendre votre message/.test(dlg().textContent) && dlg(), 6000); const dit = d?.textContent || ''; d?.querySelector('.btn.primary')?.click(); await until(() => $('.comp-editor') && /hors ligne/.test($('.comp-editor').textContent)); const texte = $('.comp-editor')?.textContent, objet = $('.comp-subject')?.value, a = $$('[data-row=to] .chip').map((c) => c.title).join(); await saved(); await wait(600); const reste = Object.keys(localStorage).filter((k) => k.startsWith('harfang.secours.')).length; return { dit, texte, objet, a, reste, ou: await where('Écrit dans le métro') };`);
  ok(/Écrit dans le métro/.test(r?.dit || '') && /Un long message écrit hors ligne/.test(r.texte || '') && r.objet === 'Écrit dans le métro' && r.a === 'ami@x.test', 'application fermée pendant qu’on écrivait hors ligne : le texte est proposé, entier, à l’ouverture', r);
  ok(r?.ou === 'm-drafts' && r.reste === 0, '… enregistré dès que possible, la copie gardée ici s’efface', r);
  await step('ranger2', `await shut(); await closeAll();`);
  await browser.open(A + '/', 2000);
  r = await step('plus rien', `await until(() => rows() > 3); await wait(1500); return !!dlg();`);
  ok(r === false, '… et n’est plus proposée', r);

  // =====================================================================================================
  // Huit onglets, sans HTTP/2
  // =====================================================================================================
  const tabs = [];
  for (let i = 0; i < 8; i++) tabs.push(await tab(A + '/', 1500));
  r = await Promise.race([tabs[7].run(`await until(() => rows() > 3, 9000); const t = performance.now(); const x = await fetch('/api/about').then((y) => y.ok); return { lignes: rows(), x, ms: Math.round(performance.now() - t) };`), sleep(15000).then(() => 'pas de réponse')]);
  ok(r?.lignes > 3 && r.x && r.ms < 3000, 'neuf onglets ouverts en http : tous répondent', r);
  await deliver('Vu de tous les onglets');
  r = await Promise.all(tabs.slice(0, 3).concat(tabs[7]).map((x) => x.run(`return !!(await until(() => row('Vu de tous les onglets'), 9000));`)));
  ok(r.every(Boolean), '… et tous apprennent ce qui arrive', r);
  for (const x of tabs) await x.kill();

  // =====================================================================================================
  // Adresses : imposteurs, réponse détournée, colonne collée
  // =====================================================================================================
  await browser.open(A + '/', 2500);
  r = await step('imposteur', `await make({ subject: 'Urgent imposteur', from: [{ name: 'Maude Gagnon', email: 'maude.gagnon@pirate.test' }] }, 'm-junk'); $$('.folder').find((f) => /indésirable/i.test(f.textContent)).click(); await show('Urgent imposteur'); await wait(500); await write(); const i = $('[data-row=to] input'); type(i, 'Maude'); await wait(400); const propose = $$('#harfang-contacts option').map((o) => o.value); await shut(); $$('.folder').find((f) => /réception/i.test(f.textContent)).click(); await until(() => rows() > 3); return propose;`);
  ok(r?.some((x) => /maude@exemple\.test/.test(x)) && !r.some((x) => /pirate/.test(x)), 'un imposteur du nom d’un proche n’entre pas dans les suggestions', r);
  r = await step('appris', `await write(); await to('nouvelle.personne@x.test;'); type($('.comp-subject'), 'Pour apprendre'); words('x'); post(); await until(() => /Message envoyé/.test(toasts()), 9000); await write(); type($('[data-row=to] input'), 'nouvelle.p'); await wait(400); const p = $$('#harfang-contacts option').map((o) => o.value); await shut(); return p;`);
  ok(r?.some((x) => /nouvelle\.personne@x\.test/.test(x)), '… mais quelqu’un à qui l’on a écrit, oui', r);
  r = await step('réponse détournée', `await receive('Virement urgent', { from: [{ name: 'Marie Roy', email: 'marie.roy@societe.test' }], replyTo: [{ name: 'Marie Roy', email: 'mroy@pirate.test' }] }); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(300); const note = $('.composer .banner.is-warn'), dit = note?.textContent, puce = $('[data-row=to] .chip')?.textContent; note?.querySelector('.linkbtn').click(); await wait(200); const apres = $$('[data-row=to] .chip').map((c) => c.title).join(); await shut(); return { dit, puce, apres, reste: !!$('.composer .banner.is-warn') };`);
  ok(/marie\.roy@societe\.test/.test(r?.dit || '') && /mroy@pirate\.test/.test(r.dit) && /mroy@pirate\.test/.test(r.puce || '') && r.apres === 'marie.roy@societe.test' && !r.reste, 'une réponse qui irait ailleurs que chez l’expéditeur : on le dit, l’adresse se lit, et on peut lui répondre à lui', r);
  r = await step('colonne', `const { parseAddrs } = await module('compose.js'); const p = (s) => { const x = parseAddrs(s); return x.ok.map((a) => a.name + '<' + a.email + '>').join(' ') + (x.bad.length ? ' !' + x.bad.join('|') : ''); };
    const out = [p('a@x.test\\nb@y.test\\r\\nc@z.test'), p('a@x.test b@y.test  c@z.test'), p('Marie Roy\\tmarie@x.test\\nPaul\\tCôté\\tpaul@y.test'), p('mailto:a@x.test, mailto:b@y.test'), p('Marie Roy marie@x.test; <paul@y.test>'), p('Tremblay, Marie <m@x.test>, seul@x.test'), p('un mot')];
    await write(); const i = $('[data-row=to] input'); i.focus(); const dt = new DataTransfer(); dt.setData('text/plain', 'a@x.test\\nb@y.test\\nc@z.test'); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); await wait(300); out.push($$('[data-row=to] .chip').map((c) => c.title).join()); await shut(); await closeAll(); return out;`);
  ok(r?.[0] === '<a@x.test> <b@y.test> <c@z.test>' && r[1] === r[0] && r[2] === 'Marie Roy<marie@x.test> Paul Côté<paul@y.test>' && r[3] === '<a@x.test> <b@y.test>' && r[4] === 'Marie Roy<marie@x.test> <paul@y.test>' && r[5] === 'Tremblay, Marie<m@x.test> <seul@x.test>' && r[6] === ' !un mot', 'adresses en colonne, en tableau, séparées par des espaces, « mailto: » : toutes reconnues', r);
  ok(r?.[7] === 'a@x.test,b@y.test,c@z.test', '… collées dans le champ aussi', r?.[7]);

  // =====================================================================================================
  // Pièces jointes en route
  // =====================================================================================================
  await step('avant les pièces', `await write(); await to('ami@x.test;'); type($('.comp-subject'), 'Pièces en route'); words('Bonjour.');`);
  await browser.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: 120e3 });
  r = await step('progression', `const { S } = await module('app.js'); const give = (name, n) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(n)], name, { type: 'application/pdf' })); const i = $('.composer input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change')); }; give('gros.pdf', 900000); const pct = await until(() => { const m = /(\\d+) %/.exec($('.comp-atts')?.textContent || ''); return m && +m[1] > 3 && +m[1] < 100 && m[1]; }, 9000); const bar = $('.comp-atts progress')?.value; post(); await wait(300); const dit = toasts(); clearToasts(); $('.comp-atts .ibtn').click(); await wait(300); return { pct, bar, dit, reste: $$('.comp-atts .att').length };`);
  ok(Number(r?.pct) > 3 && r.bar > 0 && r.bar < 1 && /Attendez/.test(r.dit || ''), 'une pièce qui monte montre où elle en est', r);
  ok(r?.reste === 0, '… et s’annule', r);
  r = await step('fermer en route', `const give = (name, n) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(n)], name, { type: 'application/pdf' })); const i = $('.composer input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change')); }; give('autre.pdf', 900000); await until(() => $('.comp-atts .is-pending')); $$('[data-close]').find((b) => b.offsetParent).click(); const d = await until(() => dlg() && /Fermer sans attendre/.test(dlg().textContent) && dlg(), 4000); d?.querySelector('.btn:not(.primary)').click(); await wait(300); return { demande: !!d, ouvert: !!$('.comp-editor') };`);
  ok(r?.demande && r.ouvert, 'fermer pendant l’envoi d’une pièce : Harfang demande d’abord', r);
  way.cut(true);
  r = await step('pièce coupée', `await until(() => $('.comp-atts .is-gone'), 9000); return { texte: $('.comp-atts')?.textContent, bouton: !!$('.comp-atts .linkbtn') };`);
  ok(/non envoyée/.test(r?.texte || '') && r.bouton, 'réseau coupé en route : la pièce reste, à renvoyer', r);
  await line(false); await way.cut(false);
  r = await step('pièce repartie', `await until(() => $$('.comp-atts .att').length && !$('.comp-atts .is-gone, .comp-atts .is-pending'), 25000); const texte = $('.comp-atts')?.textContent; await saved(); clearToasts(); return texte;`);
  ok(/879 ko/.test(r || ''), '… et repart d’elle-même quand il revient', r);
  await step('ranger3', `await shut(); await closeAll();`);

  // =====================================================================================================
  // Lire en écrivant
  // =====================================================================================================
  r = await step('ranger la rédaction', `await write(); await to('ami@x.test;'); type($('.comp-subject'), 'Écrit en lisant'); words('Première phrase.'); await wait(200); await show('Hydro'); await wait(300); const a = { flotte: document.body.classList.contains('comp-float'), texte: $('.comp-editor')?.textContent, lu: $('.rd-head h2')?.textContent, visible: seen($('.compose-host')), boutons: $$('.msg-actions .ibtn').length };
    words(' Deuxième.'); document.execCommand('undo'); await wait(100); a.annule = $('.comp-editor').textContent; words(' Deuxième.'); document.activeElement.blur(); const n = rows(); $$('.rows .row')[4].click(); await wait(900); a.suite = [$('.comp-editor').textContent, document.body.classList.contains('comp-float')]; $$('.dock-bar .ibtn')[0].click(); await wait(200); a.mini = [document.body.classList.contains('comp-mini'), $('.compose-host').offsetHeight]; $('.dock-bar').click(); await wait(200); a.agrandi = document.body.classList.contains('comp-float'); $$('.dock-bar .ibtn')[1].click(); await wait(300); a.volet = [document.body.classList.contains('composing'), $('.comp-editor').textContent, document.body.classList.contains('comp-float')]; return a;`);
  ok(r?.flotte && /Première phrase/.test(r.texte || '') && r.visible && r.boutons > 0 && /facture/i.test(r.lu || ''), 'ouvrir un message pendant qu’on écrit : la rédaction se range en petite fenêtre, et l’on lit', r);
  ok(/Première phrase\.$/.test((r?.annule || '').trim().replace(/\s+/g, ' ')) && /Deuxième/.test(r?.suite?.[0] || '') && r.suite[1], '… on y écrit toujours, annulations comprises', r);
  ok(r?.mini?.[0] && r.mini[1] < 60 && r.agrandi && r.volet?.[0] && /Deuxième/.test(r.volet[1]) && !r.volet[2], '… elle se réduit, s’agrandit et reprend sa place', r);
  r = await step('envoyer', `post(); await until(() => /Message envoyé/.test(toasts()), 9000); return [await where('Écrit en lisant'), !!$('.comp-editor'), document.body.className];`);
  ok(r?.[0] === 'm-sent' && !r[1] && !/comp-|composing/.test(r[2]), '… et s’envoie', r);
  r = await step('vide', `await write(); await wait(200); await show('Hydro'); return { reste: !!$('.comp-editor'), brouillons: document.body.className };`);
  ok(r && !r.reste && !/comp-float/.test(r.brouillons), 'rien d’écrit : la rédaction se ferme, simplement', r);
  // Pièce jointe oubliée.
  r = await step('pièce oubliée', `clearToasts(); await write(); await to('ami@x.test;'); type($('.comp-subject'), 'Devis'); words('Bonjour, vous trouverez ci-joint le devis.'); await wait(200); post(); const d = await until(() => dlg() && /Pièce jointe oubliée/.test(dlg().textContent) && dlg(), 4000); d?.querySelector('.btn:not(.primary)').click(); await wait(400); const ouvert = !!$('.comp-editor'); post(); const e = await until(() => dlg(), 4000); e.querySelector('.btn.primary').click(); await until(() => /Message envoyé/.test(toasts()), 9000); clearToasts(); return { demande: !!d, ouvert, ou: await where('Devis') };`);
  ok(r?.demande && r.ouvert && /m-sent/.test(r.ou || ''), 'un message qui annonce une pièce jointe sans en avoir : Harfang demande avant d’envoyer', r);
  r = await step('pas oubliée', `await receive('Objet cité', { text: 'Vous trouverez ci-joint mon devis.' }); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor .harfang-cite')); words('Merci pour la pièce jointe, je n’arrive pas à ouvrir le document joint.'); await wait(200); post(); await until(() => dlg() || /Message envoyé/.test(toasts()), 9000); const dit = dlg()?.textContent || ''; await closeAll(); clearToasts(); return dit;`);
  ok(r === '', '… mais pas si c’est le message cité qui en parle, ni pour celle qu’on a reçue', r);
  // Ailleurs que dans le courriel : la rédaction suit, rangée.
  r = await step('ailleurs', `await write(); await to('ami@x.test;'); type($('.comp-subject'), 'Écrit ailleurs'); words('Un.'); await wait(200); $$('.module')[2].click(); await until(() => $('.cal-grid')); await wait(300); const a = { agenda: [seen($('.compose-host')), !!$('.comp-editor')?.offsetParent, document.body.dataset.view] }; words(' Deux.'); $$('.module')[1].click(); await until(() => document.body.dataset.view === 'contacts'); await wait(400); a.contacts = [seen($('.compose-host')), $('.comp-editor').textContent]; $$('.dock-bar .ibtn').find((x) => /Reprendre/.test(x.title)).click(); await until(() => document.body.classList.contains('composing')); await wait(400); a.volet = [document.body.dataset.view, $('.comp-editor').textContent, rows() > 3, seen($('.comp-bar .btn.primary'))]; post(); await until(() => /Message envoyé/.test(toasts()), 9000); clearToasts(); a.ou = await where('Écrit ailleurs'); return a;`);
  ok(r?.agenda[0] && r.agenda[1] && r.agenda[2] === 'calendar' && r.contacts[0] && /Un\. ?Deux\./.test(r.contacts[1].replace(/\s+/g, ' ')) && r.volet[0] === 'mail' && /Deux/.test(r.volet[1]) && r.volet[2] && r.volet[3] && r.ou === 'm-sent', 'passer à l’agenda ou aux contacts en écrivant : la rédaction y suit, rangée, et reprend sa place', r);
  r = await step('ailleurs, vide', `await write(); await wait(200); $$('.module')[1].click(); await until(() => document.body.dataset.view === 'contacts'); await wait(300); const reste = !!$('.comp-editor'); $$('.module')[0].click(); await until(() => rows() > 3); return reste;`);
  ok(r === false, '… rien d’écrit : elle se ferme', r);

  // =====================================================================================================
  // La moitié d'un écran, et le téléphone
  // =====================================================================================================
  for (const w of [870, 960, 1040]) {
    await browser.viewport(w, 800); await browser.open(A + '/', 2000);
    r = await step('écran ' + w, `await until(() => rows() > 3); const out = { compose: seen($('.fab')) || seen($('.body > .compose-btn')) }; await show('Plan de la terrasse'); out.lecture = Math.round($('.reader').getBoundingClientRect().width); const d = $('.msg-meta time').getBoundingClientRect(), n = $('.msg-from').getBoundingClientRect(); out.chevauche = !(d.left >= n.right || d.top >= n.bottom || d.right <= n.left || d.bottom <= n.top); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(300); out.caches = $$('.comp-bar button').filter((b) => b.offsetParent && !seen(b)).map((b) => b.title || b.textContent); await shut(); [$('.top-menu'), $('.ftab-all')].find(seen).click(); await wait(400); out.tiroir = seen($('.nav .folder')); document.body.classList.remove('nav-open'); return out;`);
    ok(r?.lecture > 420 && !r.chevauche && !r.caches?.length && r.compose && r.tiroir, `fenêtre de ${w} px : la lecture a sa place, aucun bouton ne sort de l’écran, les dossiers sont à portée`, r);
  }
  await browser.viewport(390, 844, true); await browser.open(A + '/', 2500);
  r = await step('téléphone', `await until(() => rows() > 3); await write(); await to('ami@x.test;'); type($('.comp-subject'), 'Au téléphone'); words('Phrase.'); await wait(200); $('.comp-fold').click(); await wait(400); const a = { mini: document.body.classList.contains('comp-mini'), liste: $('.list').offsetHeight > 200, barre: seen($('.dock-bar')), fab: seen($('.fab')) }; await show('Plan de la terrasse'); a.lu = seen($('.rd-head h2')); a.barre2 = seen($('.dock-bar')); $('.dock-bar').click(); await until(() => document.body.classList.contains('composing')); await wait(300); a.texte = $('.comp-editor').textContent; a.envoyer = seen($('.comp-bar .btn.primary')); await shut(); a.retour = seen($('.rd-head h2')); return a;`);
  ok(r?.mini && r.liste && r.barre && r.lu && r.barre2 && /Phrase/.test(r.texte || '') && r.envoyer && r.retour, 'au téléphone : la rédaction se réduit à une barre, on lit, on y revient', r);

  // =====================================================================================================
  // Le flux en direct, quand l'appareil en tue le travailleur
  // =====================================================================================================
  await browser.viewport(1360, 860); await browser.open(A + '/', 2500);
  const shared = (await browser.send('Target.getTargets')).targetInfos.find((x) => x.type === 'shared_worker');
  await step('en direct', `await until(() => rows() > 3); await make({ subject: 'Reçu en direct' }); await until(() => row('Reçu en direct'), 9000);`);
  if (shared) await browser.send('Target.closeTarget', { targetId: shared.targetId });
  await sleep(500);
  r = await step('sans travailleur', `await make({ subject: 'Reçu sans lui' }); const a = !!(await until(() => row('Reçu sans lui'), 45000)); await make({ subject: 'Reçu ensuite' }); return [!!row('Reçu en direct'), a, !!(await until(() => row('Reçu ensuite'), 9000))];`);
  ok(shared && r?.every(Boolean), 'le travailleur du flux en direct est tué, page gardée : le courrier arrive quand même', [!!shared, r]);

  // =====================================================================================================
  // Harfang arrêté, ou l'appareil sans réseau, à l'ouverture
  // =====================================================================================================
  await browser.viewport(390, 844, true); await browser.open(A + '/', 2500);
  r = await step('travailleur', `await until(() => rows() > 3); const reg = await navigator.serviceWorker.ready; for (let i = 0; i < 40 && !(await caches.match('/hors-ligne.html')); i++) await wait(150); return { actif: !!reg.active, page: !!(await caches.match('/hors-ligne.html')), courriel: (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((q) => new URL(q.url).pathname)))).flat() };`);
  ok(r?.actif && r.page && r.courriel.every((x) => ['/hors-ligne.html', '/harfang-180.png', '/reglages', '/annonces'].includes(x)), 'la page d’attente est gardée sur l’appareil, et aucun courriel', r);
  way.cut(true);
  await browser.open(A + '/', 1500);
  r = await browser.run(`return { titre: document.querySelector('h1')?.textContent, bouton: document.querySelector('button')?.textContent, style: document.documentElement.dataset.theme };`);
  ok(/ne répond pas|Hors ligne/.test(r?.titre || '') && r.bouton === 'Réessayer' && r.style === 'dark', 'Harfang ne répond pas à l’ouverture : une page le dit, au lieu de l’erreur du navigateur', r);
  await way.cut(false);
  r = await step('rouvert', `return !!(await until(() => rows() > 3, 14000));`).catch(() => null);
  if (!r) { await sleep(6000); r = await step('rouvert 2', `return !!(await until(() => rows() > 3, 9000));`); }
  ok(r, '… et Harfang s’ouvre de lui-même dès qu’il répond', r);
  // Le serveur de courriel, lui, s'arrête : une pièce jointe qu'on ouvre dit ce qui se passe ; Harfang, qui répond, n'a rien à attendre.
  mock.kill(); await sleep(400);
  await browser.open(A + '/api/blob/piece/piece.pdf?type=application%2Fpdf', 1500);
  r = await browser.run(`return { texte: document.body.textContent, attente: !!document.getElementById('essai') };`);
  ok(r && !r.attente && /injoignable|répond/.test(r.texte), 'une pièce jointe que le serveur de courriel ne rend pas dit pourquoi, sans page d’attente', r);
} catch (e) { crash(e); }
await finish();

// Sans réseau, dans un vrai navigateur : ce que l'appareil garde, Harfang qui s'ouvre quand même, lire, chercher, ranger, écrire ; puis le
// retour, où tout se fait une seule fois, même si une réponse se perd ; la session finie, la déconnexion, une autre personne.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import net from 'node:net';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, chromeOnly, step: raw, crash, finish } = await pilot(9349);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const show = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && $('.msg-actions .ibtn')); await wait(400); };
  const said = () => $$('.toast').map((x) => x.textContent);
  const frame = () => $$('.mailframe').map((f) => f.contentDocument?.body?.innerText || '').join(' ');
  const pics = () => $$('.mailframe').flatMap((f) => [...(f.contentDocument?.images || [])].filter((i) => /blob/.test(i.src)).map((i) => i.naturalWidth));
  const post = () => $('.comp-bar .btn.primary').click();
  const gone = () => until(() => !$('.comp-editor'), 9000);
  const words = (v) => { $('.comp-editor').focus(); document.execCommand('insertText', false, v); };
  const folder = (name) => byText('.nav [role=treeitem]', name);
  const goto = async (name) => { folder(name).click(); await until(() => $('h1#liste')?.textContent === name && !$('.rows .row.skel')); await wait(400); };
  const note = () => $$('.lh-note').map((x) => x.textContent).join(' | ');
  const down = () => getComputedStyle($('.netbar')).display !== 'none';
  const write = async (to, subject, text) => { ($('.compose-btn')?.offsetParent ? $('.compose-btn') : $('.fab')).click(); await until(() => $('.comp-editor')); const i = $('[data-row=to] input'); i.focus(); i.value = to; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(100); type($('.comp-subject'), subject); words(text); await wait(150); };
  const shut = async () => { $$('[data-close]').find((b) => b.offsetParent).click(); await gone(); };
  const attach = (name, text) => { const d = new DataTransfer(); d.items.add(new File([text], name, { type: 'text/plain' })); const i = $('.composer input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); };
  const box = async (role, n = 8) => { const b = (await jm([['Mailbox/get', { accountId: 'a1' }, 'm']]))[0][1].list.find((x) => x.role === role); return (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: b.id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: n }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'keywords', 'attachments'] }, 'e']]))[1][1].list; };
  const subjects = async (role, n) => (await box(role, n)).map((e) => e.subject);
  const kept = async () => { const db = await module('reserve.js'), l = await db.allLights(), out = await db.outbox(); return { mails: l.length, out: out.length, why: out.map((x) => x.why).join(), todo: (await db.todos()).length }; };
  const empty = async (ms = 40000) => { const db = await module('reserve.js'); const t = Date.now(); while (Date.now() - t < ms && ((await db.outbox()).length || (await db.todos()).length)) await wait(300); await wait(500); };
`;
const step = (label, body) => raw(label, body, MORE);
// Un passage vers Harfang, qu'on coupe pour de bon ; « dead » : il prend la demande et ne répond jamais ; « swallow » : il fait passer la
// demande, et perd la réponse.
const way = { server: null, socks: new Set(), dead: false, swallow: '', hit: 0,
  open() {
    this.server = net.createServer((a) => {
      this.socks.add(a); a.on('error', () => {});
      if (this.dead) return;
      const b = net.connect(18932, '127.0.0.1');
      let lost = false;
      for (const s of [a, b]) { this.socks.add(s); s.on('error', () => {}); s.on('close', () => { a.destroy(); b.destroy(); this.socks.delete(s); }); }
      a.on('data', (d) => { if (this.swallow && d.includes(this.swallow)) { lost = true; this.hit++; } b.write(d); });
      b.on('data', (d) => { if (!lost) a.write(d); });
    });
    return new Promise((r) => this.server.listen(18933, '127.0.0.1', r));
  },
  shake() { for (const s of this.socks) s.destroy(); this.socks.clear(); },
  cut() { this.server.close(); this.shake(); } };
const A = 'http://127.0.0.1:18933/';
// La page est en route : on attend qu'elle montre des messages.
const opened = async (ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end;) { const n = await browser.run(`return document.querySelectorAll('.rows .row:not(.skel)').length`).catch(() => 0); if (n > 3) return true; await sleep(300); } return false; };
const load = async () => { await browser.open(A, 600); return opened(); };
const away = async () => { way.cut(); await step('coupure', `fetch('/healthz').catch(() => {}); dispatchEvent(new Event('offline')); await until(down, 6000); return 1;`); };
const back = async () => { await way.open(); return step('retour', `await until(() => !down(), 30000); return 1;`); };
const enter = async (more = '') => { await browser.run(more + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) }); return 1;`); };
const log = async () => (await fetch('http://127.0.0.1:18931/essai?envois')).json();
let r, server;
try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18931', MOCK_LANG: 'fr', MOCK_CONTROL: '1' }); await up(18931);
  const data = tmp('harfang-horsligne-'), launch = (env = {}) => start('server.js', { PORT: '18932', JMAP_URL: 'http://127.0.0.1:18931', IMAP_HOST: '', DATA_DIR: data, LOG_LEVEL: 'off', ...env });
  server = launch(); await up(18932); await way.open();
  await browser.viewport(1360, 860); await browser.open(A, 900);
  await enter(PREFS);
  await load();

  // ----- rien n'est gardé sans qu'on le demande -----
  await sleep(6500);
  r = await step('sans rien demander', `return { bases: (await indexedDB.databases()).map((d) => d.name), caches: (await caches.keys()).filter((k) => /app|pieces/.test(k)), pref: (await module('ui.js')).prefs.offline };`);
  ok(r && !r.bases.length && !r.caches.length && r.pref === '', 'rien n’est gardé sur l’appareil tant qu’on ne l’a pas demandé', r);
  r = await step('activer', `const btn = $$('.top-actions .ibtn')[1]; btn.click(); await until(() => $('.set-tab[data-key=offline]')); $('.set-tab[data-key=offline]').click(); await wait(300); const s = $('.set-pane select'), avant = s.value; s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); await until(() => /messages/.test($('.push-state')?.textContent || '') && !$('.push-state .spin') && !s.disabled, 60000); await wait(300); const t = $('.push-state').textContent; await closeAll(); const db = await module('reserve.js'); return { avant, t, ...(await kept()), app: (await caches.keys()).filter((k) => /app/.test(k)).length, pieces: (await (await caches.open('harfang-pieces')).keys()).length };`);
  ok(r?.avant === '' && /\d+ messages/.test(r.t) && r.mails > 60 && r.app === 1 && r.pieces >= 3, 'on le choisit dans les réglages : messages, interface et pièces jointes sont gardés, et l’on voit combien', r);

  // ----- le serveur tarde : ce que l'appareil garde se montre aussitôt, puis la réponse du serveur prend sa place -----
  await fetch('http://127.0.0.1:18931/essai?lent=5000');
  await browser.open(A, 300);
  r = await step('ouverture instantanée', `await until(() => rows() > 20, 9000); const tot = { rows: rows(), note: note(), ms: Math.round(performance.now()) }; await until(() => !/mise à jour/.test(note()), 30000); await wait(300); return { tot, apres: { rows: rows(), note: note(), ms: Math.round(performance.now()) } };`);
  await fetch('http://127.0.0.1:18931/essai?lent=0');
  ok(r?.tot?.rows > 20 && /Ce que garde cet appareil ; mise à jour/.test(r.tot.note) && r.apres.rows > 20 && !/mise à jour/.test(r.apres.note) && r.apres.ms - r.tot.ms > 1500,
    'le serveur tarde : Harfang s’ouvre aussitôt sur ce que garde l’appareil, et le dit ; la réponse du serveur prend ensuite sa place', r);

  // ----- Harfang ne répond plus -----
  way.cut(); await sleep(300);
  r = await load() && await step('ouvrir', `await wait(1800); return { rows: rows(), titre: document.title, bandeau: $('.netbar').textContent, visible: down(), non: folder('Boîte de réception').textContent };`);
  ok(r?.rows > 20 && r.visible && /messages gardés sur cet appareil/.test(r.bandeau) && /Boîte de réception/.test(r.titre), 'sans réseau, Harfang s’ouvre avec les derniers messages, et le dit', r);
  r = await step('lire', `await show('chalet'); await until(() => /photo du quai/.test(frame()) && pics()[0] > 0, 8000); return { t: frame().slice(0, 80), n: $$('.msg').length, im: pics() };`);
  ok(/photo du quai/.test(r?.t || '') && r.n === 3 && r.im[0] > 0, '… on lit toute une conversation, image comprise', r);
  r = await step('pièce', `await show('facture'); const a = $('.att-open'); const x = await fetch(a.href), y = await fetch(a.href + '&dl=1'); return { st: x.status, n: (await x.arrayBuffer()).byteLength, type: x.headers.get('content-type'), dl: y.headers.get('content-disposition') };`);
  ok(r?.st === 200 && r.n > 50 && /pdf/.test(r.type) && /attachment; filename\*=UTF-8''facture/.test(r.dl), '… et une pièce jointe', r);
  r = await step('ailleurs', `await goto('Éléments envoyés'); const e = rows(); await goto('Courrier indésirable'); const t = $('.rows .empty')?.textContent; await goto('Boîte de réception'); const s = $('.search input'); type(s, 'chalet'); $('.search').requestSubmit(); await until(() => rows() === 1, 4000); const n = rows(), m = note(); type(s, ''); $('.search').requestSubmit(); await until(() => rows() > 5, 4000); return { e, t, n, m };`);
  ok(r?.e > 0 && /rien de ce dossier n’est gardé/.test(r.t || '') && r.n === 1 && /recherche parmi les messages gardés/.test(r.m), '… les autres dossiers, et la recherche, dans ce qui est gardé', r);
  r = await step('ce qui demande le réseau', `clearToasts(); folder('Boîte de réception').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 200 })); (await item('Marquer tout comme lu')).click(); await wait(500); const a = said().join(); clearToasts(); $('.top-actions .ibtn').click(); await wait(300); return { a, b: said().join() };`);
  ok(/demande le réseau/.test(r?.a || '') && !/Courrier actualisé/.test(r.b), '… ce qui vise tout un dossier demande le réseau ; « Actualiser » ne prétend rien', r);

  // ----- agir -----
  r = await step('marquer', `clearToasts(); const x = $$('.rows .row').find((e) => !e.querySelector('.flagged')), id = x.dataset.id; window.__id = id; x.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 320, clientY: 320 })); (await item('indicateur')).click(); await wait(500); return { flag: !!$('.row[data-id="' + id + '"] .flagged'), todo: (await kept()).todo };`);
  ok(r?.flag && r.todo === 1, 'un indicateur se pose, et attend', r);
  r = await step('archiver', `clearToasts(); const at = (id) => $('.rows .row[data-id="' + id + '"]'), l = $$('.rows .row'), x = l[4].dataset.id, y = l[6].dataset.id, s = l[4].querySelector('.row-subj').textContent; at(x).querySelector('.row-actions .ibtn').click(); await until(() => !at(x)); at(y).querySelector('.row-actions .ibtn').click(); await until(() => !at(y)); const u = await until(() => said().filter((m) => /Déplacé/.test(m)).length > 1 && byText('.linkbtn', 'Annuler', $$('.toast').at(-1)), 5000); if (!u) return { avis: said() }; u.click(); const rev = await until(() => at(y), 4000); await goto('Archives'); const la = !!at(x); await goto('Boîte de réception'); return { s, rev: !!rev, la, encore: !!at(x) };`);
  ok(r?.rev && r.la && !r.encore, '… on archive, on annule ; l’autre dossier le montre', r);
  r = await step('brouillon', `clearToasts(); await write('zoe@x.test', 'Brouillon d’avion', 'Un début de texte.'); await until(() => /Gardé sur cet appareil/.test($('.comp-status').textContent), 8000); const st = $('.comp-status').textContent; await shut(); await wait(300); return { st, t: said().join(), n: note() };`);
  ok(/Gardé sur cet appareil/.test(r?.st || '') && /Brouillon gardé sur cet appareil/.test(r.t) && /Un message attend le réseau/.test(r.n), 'un brouillon se ferme : il est gardé ici', r);
  r = await step('répondre', `clearToasts(); await show('chalet'); $('.msg-actions .ibtn').click(); await until(() => $('.comp-editor')); words('Réponse écrite sans réseau. '); attach('note.txt', 'contenu'); await until(() => /gardée ici/.test($('.comp-atts').textContent), 4000); const a = $('.comp-atts').textContent; post(); await gone(); await wait(300); return { a, t: said().join(), n: note() };`);
  ok(/note\.txt.*gardée ici/.test(r?.a || '') && /votre message partira au retour du réseau/.test(r.t) && /2 messages attendent/.test(r.n), 'une réponse et sa pièce jointe attendent le réseau', r);
  r = await step('image', `clearToasts(); await write('zoe@x.test', 'Une image', 'Voici : '); const c = document.createElement('canvas'); c.width = c.height = 30; c.getContext('2d').fillRect(0, 0, 20, 20); const b = await new Promise((k) => c.toBlob(k)), d = new DataTransfer(); d.items.add(new File([b], 'carre.png', { type: 'image/png' })); $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); await until(() => $('.comp-editor img'), 4000); await wait(300); post(); await gone(); byText('.lh-note .linkbtn', 'Voir').click(); await until(() => dlg()); await wait(300); const l = $$('.acct-row', dlg()).map((x) => x.querySelector('b').textContent); byText('.acct-row', 'Une image', dlg()).querySelector('.btn').click(); await until(() => $('.comp-editor img')?.naturalWidth === 30, 9000); await until(() => /2 messages/.test(note()), 5000); const m = { o: $('.comp-subject').value, t: $('.comp-editor').innerText.trim().slice(0, 7), im: $('.comp-editor img')?.naturalWidth, a: $$('[data-row=to] .chip').length, n: note() }; type($('.comp-subject'), 'Une image, reprise'); post(); await gone(); await wait(300); return { l, m, n: note() };`);
  ok(r?.l?.length === 3 && r.m.o === 'Une image' && r.m.im === 30 && r.m.a === 1 && /2 messages/.test(r.m.n) && /3 messages/.test(r.n), '… on reprend ce qui attend, tel quel, image comprise', r);
  r = await load() && await step('rouvrir', `await wait(1200); $('.account').click(); const l = $$('.menu .menu-item').map((x) => x.textContent).join('|'); document.body.click(); await wait(200); return { n: note(), l };`);
  ok(/3 messages attendent/.test(r?.n || '') && /En attente du réseau \(3\)/.test(r.l), 'la page fermée et rouverte, toujours sans réseau : tout attend encore', r);

  // ----- le retour -----
  await way.open();
  r = await step('retour', `await empty(); await until(() => !down(), 20000); const e = await box('sent', 4), d = await box('drafts'), a = await subjects('archive', 3), f = (await jm([['Email/query', { accountId: 'a1', filter: { hasKeyword: '$flagged' } }, 'q']]))[0][1].ids.length; return { ...(await kept()), n: note(), e: e.map((x) => [x.subject, (x.attachments || []).map((y) => y.name).join()]), d: d.map((x) => x.subject), a, f, t: said().join() };`);
  ok(r && !r.out && !r.todo && !r.n && r.e.filter((x) => /chalet/.test(x[0]) && /note\.txt/.test(x[1])).length === 1 && r.e.some((x) => x[0] === 'Une image, reprise' && /png/.test(x[1])) && r.d.includes('Brouillon d’avion'), 'le réseau revient : tout part, et le brouillon rejoint les autres', r);
  r = await step('rangé', `const d = await subjects('archive', 4); return { d, m: (await jm([['Email/query', { accountId: 'a1', filter: { hasKeyword: '$answered' } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject'] }, 'e']]))[1][1].list.map((x) => x.subject) };`);
  ok(r?.d.length >= 4 && r.m.some((x) => /chalet/.test(x)) && (await log()).length === 2, '… ce qui était rangé l’est sur le serveur, l’original porte « répondu », et chaque message n’est parti qu’une fois', [r, await log()]);

  // ----- une réponse se perd -----
  await away();
  await step('écrire', `clearToasts(); await write('zoe@x.test', 'Une seule fois', 'Texte unique'); post(); await gone(); return 1;`);
  way.swallow = 'EmailSubmission/set'; way.hit = 0;
  await way.open();
  for (let i = 0; i < 60 && !way.hit; i++) await sleep(500);
  await sleep(1500);
  way.swallow = ''; way.shake(); // la connexion se ferme avant la réponse : le navigateur refait de lui-même sa demande, ou Harfang vérifie
  r = await step('une seule fois', `await empty(130000); return { ...(await kept()), e: (await subjects('sent')).filter((x) => x === 'Une seule fois').length, d: (await subjects('drafts')).filter((x) => x === 'Une seule fois').length, t: said().join() };`);
  ok(way.hit >= 1 && r && !r.out && r.e === 1 && r.d === 0 && (await log()).filter((x) => x === 'Une seule fois').length === 1 && !/n’est pas parti/.test(r.t), 'la réponse à l’envoi se perd : il n’est pas fait deux fois, et Harfang ne dit pas qu’il a échoué', [r, way.hit, await log()]);
  // Même chose en ligne, sans mode hors ligne : c'est le serveur qui reconnaît la demande refaite.
  await step('en ligne', `await until(() => !down(), 20000); clearToasts(); await write('zoe@x.test', 'En ligne une fois', 'x'); return 1;`);
  way.swallow = 'EmailSubmission/set'; way.hit = 0;
  await step('envoyer', `post(); return 1;`);
  for (let i = 0; i < 60 && !way.hit; i++) await sleep(300);
  await sleep(1200);
  way.swallow = ''; way.shake();
  r = await step('en ligne', `await until(() => /Message envoyé/.test(toasts()), 60000); return { t: said().join(), e: (await subjects('sent')).filter((x) => x === 'En ligne une fois').length };`);
  ok(way.hit >= 1 && r?.e === 1 && (await log()).filter((x) => x === 'En ligne une fois').length === 1, 'en ligne aussi, une connexion coupée avant la réponse n’envoie pas deux fois', [r, await log()]);

  // ----- refus, envoi programmé, suppression définitive -----
  await away();
  await step('refus', `clearToasts(); await write('refus@exemple.test', 'Sera refusé', 'x'); post(); await gone(); await write('zoe@x.test', 'Pour demain', 'x'); $('.comp-clock').click(); (await item('Demain matin')).click(); await gone(); await goto('Éléments supprimés'); return 1;`);
  await back();
  r = await step('refus', `await empty(); await until(() => /programmé :/.test(toasts()), 8000); return { ...(await kept()), t: said().join(' | '), d: (await subjects('drafts')).includes('Sera refusé'), p: (await jm([['EmailSubmission/query', { accountId: 'a1', filter: { undoStatus: 'pending' } }, 'q']]))[0][1].ids.length };`);
  ok(/Un message n’est pas parti/.test(r?.t || '') && r.d && !r.out, 'refusé par le serveur d’envoi : on le dit, il reste dans les brouillons', r);
  ok(r?.p === 1 && /Envoi programmé/.test(r.t), '… un envoi programmé hors ligne l’est au retour', r);

  // ----- un réseau à moitié mort -----
  // C'est le travailleur de service qui sert la page quand le réseau ne répond pas ; WebKit, tel que l'essai le pilote, n'en a pas.
  if (chromeOnly('un réseau qui prend les demandes et n’y répond jamais', 2)) {
    way.cut(); way.dead = true; await way.open();
    const t0 = Date.now(), alive = await load(), took = Date.now() - t0;
    ok(alive && took < 20000 * (Number(process.env.UI_SLOW) > 1 ? 2 : 1), 'un réseau qui prend les demandes et n’y répond jamais : Harfang s’ouvre quand même, en quelques secondes', took);
    way.cut(); way.dead = false; await way.open();
    r = await step('revenu', `await until(() => !down(), 30000); return { rows: rows(), d: down() };`);
    ok(r?.rows > 5 && !r.d, '… et il se remet en ligne de lui-même', r);
  } else await load(); // la suite part, comme avec Chrome, d'une page rechargée

  // ----- la session finit -----
  await step('écrire', `dispatchEvent(new Event('offline')); return 1;`);
  await away();
  await step('en attente', `clearToasts(); await write('zoe@x.test', 'Après la session', 'x'); post(); await gone(); return 1;`);
  await way.open();
  // (Le message qui attend ne doit pas partir avant : la session finit pendant l'absence.)
  await browser.run(`document.cookie; await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } }); return 1;`).catch(() => {});
  await browser.open(A, 4000);
  r = await step('session finie', `await until(() => $('input[name=password]'), 9000); return { login: !!$('input[name=password]'), ...(await kept()) };`);
  ok(r?.login && r.mails === 0, 'session finie : plus de courrier sur l’appareil', r);
  await enter(); await load();
  r = await step('revenir', `await empty(); const m = await module('horsligne.js'); await m.stock({ force: true }); return { ...(await kept()), e: (await subjects('sent')).filter((x) => x === 'Après la session').length };`);
  ok(r && r.e === 1 && !r.out && r.mails > 20, '… la personne revient : ce qui attendait part, et la réserve se regarnit', r);

  // ----- se déconnecter sans réseau -----
  await away();
  await step('attente', `clearToasts(); await write('zoe@x.test', 'Jamais parti', 'x'); post(); await gone(); return 1;`);
  r = await step('sortir', `$('.account').click(); (await item('Se déconnecter')).click(); await until(() => dlg(), 4000); const t = dlg().innerText; byText('button', 'Se déconnecter', dlg()).click(); return t;`);
  ok(/Un message attend le réseau sur cet appareil : il sera perdu/.test(r || ''), 'se déconnecter avec un message en attente : on le demande d’abord', r);
  await sleep(6500);
  r = await step('parti', `await until(() => $('.login-card') || $('#titre'), 12000); return { t: document.body.innerText, bases: (await indexedDB.databases()).map((d) => d.name), caches: (await caches.keys()).filter((k) => /app|pieces/.test(k)) };`);
  ok(/Connexion au serveur impossible|ne répond pas|plus de réseau/.test(r?.t || '') && !/toujours connecté/.test(r.t) && !r.bases.length && !r.caches.length, '… rien ne reste sur l’appareil', r);
  await way.open();
  for (let i = 0; i < 60; i++) { r = await browser.run(`return document.querySelector('input[name=password]') ? (await fetch('/api/session')).status : 0`).catch(() => 0); if (r) break; await sleep(500); }
  ok(r === 401, '… et dès que le réseau revient, la session est fermée pour de bon', r);

  // ----- une autre personne, l'administrateur -----
  await enter(); await load();
  await step('activer', `const m = await module('horsligne.js'); await m.setOffline('mail'); return 1;`);
  r = await step('une autre', `const { prefs, savePrefs } = await module('ui.js'); const a = await kept(); const p = JSON.parse(localStorage.getItem('harfang.prefs')); localStorage.setItem('harfang.prefs', JSON.stringify({ ...p, owner: 'quelqu-un-d-autre' })); return a.mails;`);
  await browser.open(A, 600); await opened();
  r = [r, await step('une autre', `await wait(1500); return { bases: (await indexedDB.databases()).map((d) => d.name), pref: JSON.parse(localStorage.getItem('harfang.prefs')).offline };`)];
  ok(r[0] > 20 && !r[1]?.bases.length && r[1].pref === '', 'une autre personne se connecte : la réserve de la première disparaît', r);
  await step('activer', `const m = await module('horsligne.js'); await m.setOffline('mail'); return 1;`);
  server.kill(); await sleep(500); server = launch({ OFFLINE: 'off' }); await up(18932);
  await load();
  r = await step('interdit', `await wait(1500); const s = await api('/api/session', null, 'GET'); $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); const tab = !!$('.set-tab[data-key=offline]'); await closeAll(); return { o: s.offline, tab, bases: (await indexedDB.databases()).map((d) => d.name) };`);
  ok(r && !r.o && !r.tab && !r.bases.length, 'OFFLINE=off : le choix disparaît, et ce qui était gardé aussi', r);

  // ----- sans « Rester connecté » : l'appareil n'est pas dit à soi -----
  server.kill(); await sleep(500); server = launch(); await up(18932);
  await browser.run(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } }); await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: false }) }); return 1;`);
  await load();
  r = await step('sans rester connecté', `await wait(1200); $$('.top-actions .ibtn')[1].click(); await until(() => $('.set-tab[data-key=offline]')); $('.set-tab[data-key=offline]').click(); await wait(300); const t = $('.set-pane').innerText, s = !!$('.set-pane select'); await closeAll(); const m = await module('horsligne.js'); return { t, s, on: m.offline(), bases: (await indexedDB.databases()).map((d) => d.name) };`);
  ok(/Rester connecté/.test(r?.t || '') && !r.s && !r.on && !r.bases.length, 'sans « Rester connecté », l’appareil ne garde rien : la session finie, une autre personne n’y lirait pas le courrier', r);

  // ----- au téléphone -----
  await enter();
  await browser.viewport(390, 844, true); await load();
  await step('activer', `const m = await module('horsligne.js'); await m.setOffline('mail'); return 1;`);
  await away();
  r = await step('téléphone', `await write('zoe@x.test', 'Un message au titre assez long pour déborder d’un petit écran', 'Bonjour'); post(); await gone(); byText('.lh-note .linkbtn', 'Voir').click(); await until(() => dlg()); await wait(300); const w = document.documentElement.scrollWidth, d = dlg().getBoundingClientRect(), b = $$('.acct-row .btn', dlg()).every((x) => { const q = x.getBoundingClientRect(); return q.right <= innerWidth && q.width > 40; }); await closeAll(); return { w, d: Math.round(d.width), b };`);
  ok(r && r.w <= 390 && r.d <= 390 && r.b, 'téléphone : ce qui attend se voit en entier, rien ne déborde', r);
} catch (e) { crash(e); }

await finish();

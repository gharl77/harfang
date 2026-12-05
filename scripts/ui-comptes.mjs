// Plusieurs comptes ensemble, dans un vrai navigateur : « À faire » ; un message qui passe d'un compte à l'autre ; un dossier exporté, puis
// importé ailleurs ; l'agenda de tous les comptes, ceux auxquels on s'abonne, les anniversaires, glisser, chercher, un événement depuis un
// message ; tous ces comptes sans réseau ; l'adresse d'un agenda publié mise dans le champ CalDAV d'un compte ; un compte Gmail.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import http from 'node:http';
import net from 'node:net';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';
import { fauxImap } from './dev/faux-imap.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9348);
const MORE = HELP + `
  const acc = async (title) => (await api('/api/session', null, 'GET')).accounts.find((a) => a.title === title).id;
  const jm = async (title, calls) => { const id = await acc(title), s = await api('/api/a/' + id + '/session', null, 'GET'); return (await api('/api/a/' + id + '/jmap', { using: ['urn:ietf:params:jmap:calendars', 'urn:ietf:params:jmap:contacts'], methodCalls: calls.map(([n, a, t]) => [n, { accountId: s.accountId, ...a }, t]) })).methodResponses; };
  const boxOf = async (title, name) => (await jm(title, [['Mailbox/get', { ids: null }, 'm']]))[0][1].list.find((b) => b.role === name || b.name === name);
  const list = async (title, name) => { const b = await boxOf(title, name), r = await jm(title, [['Email/query', { filter: { inMailbox: b.id }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 500 }, 'q'], ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'receivedAt', 'keywords', 'messageId'] }, 'e']]); return r[1][1].list; };
  const events = async (title) => (await jm(title, [['CalendarEvent/get', { ids: null }, 'e']]))[0][1].list;
  const mk = async (title, o) => jm(title, [['CalendarEvent/set', { create: { n: { '@type': 'Event', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, duration: 'PT1H', calendarIds: { cal1: true }, ...o } } }, 's']]);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const pad = (n) => String(n).padStart(2, '0');
  const day = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const said = () => $$('.toast').map((x) => x.textContent);
  const menuItem = (re) => until(() => $$('.menu .menu-item').find((x) => re.test(x.textContent)), 4000);
  const cmd = (k) => $('.cmdbar .cmd[data-k="' + k + '"]');
  const goto = async (title) => { const at = () => $('.acct-head b')?.textContent === title && rows() > 0 && !$('.rows .row.skel'); if (!at()) byText('.rail .acct', title).click(); const v = await until(at, 15000); await wait(500); return !!v; };
  const folder = (name) => byText('.nav [role=treeitem]', name);
  const open = async (name) => { folder(name).click(); await until(() => $('h1#liste')?.textContent === name && !$('.rows .row.skel'), 8000); await wait(300); };
  const folderMenu = async (name) => { folder(name).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 200 })); await until(() => $('.menu')); };
  const words = async (re) => { const ids = (await jm('Maison', [['Email/query', { filter: { hasKeyword: 'harfang-afaire' }, limit: 100 }, 'q']]))[0][1].ids, l = (await jm('Maison', [['Email/get', { ids, properties: ['subject', 'keywords'] }, 'e']]))[0][1].list; return l.filter((e) => re.test(e.subject)).map((e) => Object.keys(e.keywords).filter((k) => /afaire/.test(k)).join(' ')).join(); };
  const choose = async (title, name, copy = false) => { await until(() => dlg()?.querySelector('select')); const s = dlg().querySelectorAll('select'); s[0].selectedIndex = [...s[0].options].findIndex((o) => o.textContent.startsWith(title)); s[0].dispatchEvent(new Event('change', { bubbles: true })); await until(() => !s[1].disabled, 8000); if (name) s[1].selectedIndex = [...s[1].options].findIndex((o) => o.textContent.trim() === name); dlg().querySelectorAll('input[type=radio]')[copy ? 1 : 0].checked = true; };
  const go = async () => { dlg().querySelector('form').requestSubmit(); await until(() => !dlg(), 6000); };
  const importFile = async (files) => { await until(() => dlg()?.querySelector('input[type=file]')); const i = dlg().querySelector('input[type=file]'), d = new DataTransfer(); for (const f of files) d.items.add(f); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); dlg().querySelector('form').requestSubmit(); await until(() => !dlg(), 4000); };
  const seen = (re) => $$('.cal-ev').filter((x) => x.offsetParent && re.test(x.textContent));
  const modes = async (n) => { $$('.cal-modes .chipbtn')[n].click(); await wait(600); };
  const agenda = async () => { byText('.modules .module', 'Agenda').click(); await until(() => $('.cal'), 8000); await wait(400); };
  const options = async (re) => { $$('.cal-nav .ibtn').pop().click(); await until(() => $('.menu')); return re ? (await menuItem(re)).click() : undefined; };
  const place = (el) => { el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(12, r.height / 2), b: r.bottom - 3, px: $('.cal-time-col').offsetHeight / 24 }; };
`;
const step = (label, body) => raw(label, body, MORE);
const mouse = (type, x, y, buttons = 1) => browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
async function drag(a, b, n = 8) { await mouse('mouseMoved', a.x, a.y, 0); await mouse('mousePressed', a.x, a.y); for (let i = 1; i <= n; i++) { await mouse('mouseMoved', a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n); await sleep(30); } await mouse('mouseReleased', b.x, b.y, 0); await sleep(900); }
// Un agenda à une adresse, qu'on peut mettre en panne.
const two = (n) => String(n).padStart(2, '0'), stamp = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`; };
let broken = false;
const feed = http.createServer((q, s) => {
  // Un rendez-vous dans deux minutes, dont le rappel est maintenant.
  if (q.url === '/rappel.ics') { const soon = new Date(Date.now() + 120e3).toISOString().replace(/[-:]|\.\d+/g, ''); s.writeHead(200, { 'Content-Type': 'text/calendar' }); return s.end(['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Visites', 'BEGIN:VEVENT', 'UID:visite', 'SUMMARY:Visite de l’école', `DTSTART:${soon}`, 'DURATION:PT1H', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT2M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')); }
  if (broken) { s.writeHead(500); s.end(); return; }
  s.writeHead(200, { 'Content-Type': 'text/calendar' });
  s.end(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:x', 'X-WR-CALNAME:École du quartier', 'BEGIN:VEVENT', 'UID:conge', 'DTSTAMP:20261201T000000Z', 'SUMMARY:Journée pédagogique', `DTSTART;VALUE=DATE:${stamp(0)}`, 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:soccer', 'DTSTAMP:20261201T000000Z', 'SUMMARY:Soccer', `DTSTART:${stamp(-1)}T170000`, `DTEND:${stamp(-1)}T180000`, 'RRULE:FREQ=DAILY;COUNT=5', 'LOCATION:Aréna', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
});
await new Promise((go) => feed.listen(18929, '127.0.0.1', go));
// Un passage vers Harfang, qu'on peut couper.
const way = { server: null, socks: new Set(),
  open() { this.server = net.createServer((a) => { const b = net.connect(18922, '127.0.0.1'); for (const s of [a, b]) { this.socks.add(s); s.on('error', () => {}); s.on('close', () => { a.destroy(); b.destroy(); this.socks.delete(s); }); } a.pipe(b); b.pipe(a); }); return new Promise((go) => this.server.listen(18923, '127.0.0.1', go)); },
  cut() { this.server.close(); for (const s of this.socks) s.destroy(); this.socks.clear(); } };
const A = 'http://127.0.0.1:18923/';
let r;
try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18921', MOCK_LANG: 'fr' }); const second = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18924', MOCK_LANG: 'en' }); await up(18921); await up(18924);
  start('server.js', { PORT: '18922', JMAP_URL: '', IMAP_HOST: '', DATA_DIR: tmp('harfang-comptes-'), LOG_LEVEL: 'off', FEEDS_PRIVATE: 'on' }); await up(18922); await way.open();
  await browser.viewport(1360, 860); await browser.open(A, 900);
  await step('comptes', PREFS + `await api('/api/setup', { username: 'camille', display: 'Camille', password: 'essais-interface-1', remember: true }); for (const [title, port, color] of [['Maison', 18921, 'coral'], ['Travail', 18924, 'teal']]) await api('/api/accounts', { kind: 'jmap', title, color, username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:' + port }); return 1;`);
  await browser.open(A, 3500);
  await step('maison', `await goto('Maison'); return 1;`);

  // ----- à faire -----
  r = await step('à faire', `row('Hydro').click(); await until(() => $('.msg-actions .ibtn')); cmd('todo').click(); const m = (await until(() => $('.menu'))) && $$('.menu > *').map((x) => x.textContent).join('|'); (await menuItem(/^Demain/)).click(); await until(() => row('Hydro').querySelector('.due')); await wait(500); return { m, mots: await words(/facture/i), ligne: row('Hydro').querySelector('.due').textContent, tete: $('.rd-due')?.innerText, avis: said().at(-1) };`);
  ok(/Aujourd’hui.*Demain.*Choisir la date/.test(r?.m || '') && /^harfang-afaire harfang-afaire-\d{8}$/.test(r.mots) && /Demain/.test(r.ligne) && /Demain/.test(r.tete || '') && /À faire/.test(r.avis), 'une échéance se donne à un message : elle est notée sur lui, et se voit', r);
  r = await step('annuler', `$$('.toast').at(-1).querySelector('.linkbtn').click(); await until(() => !row('Hydro').querySelector('.due'), 4000); await wait(500); const sans = await words(/facture/i); document.activeElement.blur(); key('t'); (await menuItem(/^Aujourd/)).click(); await until(() => row('Hydro').querySelector('.due')); await wait(900); return { sans, n: folder('À faire').querySelector('.badge')?.textContent, bandeau: $('.lh-note.is-due')?.innerText };`);
  ok(r?.sans === '' && r.n === '1' && /aujourd’hui/i.test(r.bandeau || ''), '… s’annule ; la touche T ; le dossier « À faire » compte ce qui presse, et la boîte le dit', r);
  r = await step('liste', `const ids = (await jm('Maison', [['Email/query', { filter: { subject: 'terrasse' }, limit: 1 }, 'q']]))[0][1].ids, old = (await jm('Maison', [['Email/query', { filter: { inMailbox: (await boxOf('Maison', 'archive')).id }, limit: 1 }, 'q']]))[0][1].ids; await jm('Maison', [['Email/set', { update: { [ids[0]]: { 'keywords/harfang-afaire': true, ['keywords/harfang-afaire-' + day(-2).replace(/-/g, '')]: true }, [old[0]]: { 'keywords/harfang-afaire': true } } }, 's']]); $('.top-actions .ibtn').click(); await wait(1500); await open('À faire'); await until(() => folder('À faire').querySelector('.badge.is-late'), 6000); return { g: $$('.rows .group').map((x) => x.textContent).join('|'), n: rows(), rouge: !!folder('À faire').querySelector('.badge.is-late') };`);
  ok(r?.g === 'En retard|Aujourd’hui|Sans échéance' && r.n === 3 && r.rouge, 'la liste réunit tous les dossiers, le plus pressé d’abord', r);
  r = await step('terminé', `row('Hydro').click(); await until(() => $('.rd-due')); $('.rd-due .ibtn').click(); await until(() => rows() === 2, 5000); await wait(400); const sans = await words(/facture/i); $$('.toast').at(-1).querySelector('.linkbtn').click(); await until(() => rows() === 3, 5000); await wait(400); return { sans, avec: await words(/facture/i) };`);
  ok(r?.sans === '' && /^harfang-afaire/.test(r.avec), '… terminé : il s’en va ; annulé, il revient avec son échéance', r);
  r = await step('agenda', `await agenda(); await until(() => seen(/facture de novembre/i).length, 6000); const n = seen(/facture de novembre/i).length; seen(/facture de novembre/i)[0].click(); await until(() => /facture/i.test($('.rd-head h2')?.textContent || ''), 6000); return { n, t: $('.rd-head h2')?.textContent };`);
  ok(r?.n >= 1 && /facture/i.test(r.t || ''), '… l’agenda montre les échéances, un clic ouvre le message', r);

  // ----- d'un compte à l'autre -----
  r = await step('déplacer', `clearToasts(); await open('Boîte de réception'); row('Hydro').click(); await until(() => $('.msg-actions .ibtn')); const avant = (await list('Maison', 'inbox')).find((x) => /facture de nov/.test(x.subject)); cmd('move').click(); (await menuItem(/autre compte/)).click(); await choose('Travail', 'Archives'); await go(); await until(() => said().some((x) => /Déplacé vers/.test(x)), 10000); await wait(800); const e = (await list('Travail', 'archive')).find((x) => /facture/.test(x.subject)); return { date: e?.receivedAt === avant.receivedAt, mots: Object.keys(e?.keywords || {}).sort().join(), avant: Object.keys(avant.keywords).sort().join(), ici: (await list('Maison', 'inbox')).some((x) => /facture de nov/.test(x.subject)), corbeille: (await list('Maison', 'trash')).some((x) => /facture de nov/.test(x.subject)), vu: !!row('facture de nov'), avis: said().at(-1) };`);
  ok(r?.date && r.mots === r.avant && !r.ici && r.corbeille && !r.vu && /« Travail/.test(r.avis), 'un message passe dans un autre compte : même date, mêmes marques ; l’original va à la corbeille', r);
  r = await step('annuler', `$$('.toast').at(-1).querySelector('.linkbtn').click(); await until(() => said().some((x) => /annulé/.test(x)), 8000); await until(() => row('facture de nov'), 6000); return { la: (await list('Travail', 'archive')).some((x) => /facture/.test(x.subject)), ici: (await list('Maison', 'inbox')).some((x) => /facture de nov/.test(x.subject)), vu: !!row('facture de nov') };`);
  ok(r && !r.la && r.ici && r.vu, '… et revient si on annule', r);
  r = await step('copier', `clearToasts(); row('Hydro').click(); await wait(600); $$('.msg-actions .ibtn').pop().click(); (await menuItem(/Déplacer vers/)).click(); (await menuItem(/autre compte/)).click(); await choose('Travail', 'Archives', true); await go(); await until(() => said().some((x) => /Copié vers/.test(x)), 10000); await wait(500); return { la: (await list('Travail', 'archive')).filter((x) => /facture/.test(x.subject)).length, ici: (await list('Maison', 'inbox')).filter((x) => /facture de nov/.test(x.subject)).length };`);
  ok(r?.la === 1 && r.ici === 1, '… une copie laisse l’original en place', r);
  r = await step('plusieurs', `clearToasts(); $$('.rows .row-check').slice(2, 14).forEach((c) => c.click()); await wait(300); const n = $$('.rows .row.is-checked').length, avant = (await list('Travail', 'Archives').catch(() => list('Travail', 'archive'))).length; cmd('move').click(); (await menuItem(/autre compte/)).click(); await choose('Travail', 'Archives'); await go(); await until(() => said().some((x) => /messages déplacés/.test(x)), 60000); await wait(1200); const la = await list('Travail', 'archive'), cb = new Map((await list('Maison', 'trash')).map((x) => [x.messageId?.[0], x])), same = la.filter((x) => cb.has(x.messageId?.[0])).every((x) => { const y = cb.get(x.messageId[0]); return x.receivedAt === y.receivedAt && !!x.keywords.$seen === !!y.keywords.$seen && !!x.keywords.$flagged === !!y.keywords.$flagged; }); const r = { n, plus: la.length - avant, same, travail: !!$('p.lh-note .spin') }; $$('.toast').at(-1).querySelector('.linkbtn').click(); await until(() => said().some((x) => /annulé/.test(x)), 30000); await wait(800); return { ...r, apres: (await list('Travail', 'archive')).length - avant };`);
  ok(r?.n >= 12 && r.plus === r.n && r.same && !r.travail && r.apres === 0, 'douze conversations d’un coup, dates et marques gardées ; tout se défait', r);
  r = await step('pastille', `const el = row('Maude'), d = new DataTransfer(); el.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: d })); const p = byText('.rail .acct', 'Travail'); p.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: d })); const drop = p.classList.contains('is-drop'); p.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); el.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: d })); await until(() => dlg()); const t = dlg().innerText + [...dlg().querySelectorAll("select")].map((s) => s.selectedOptions[0]?.textContent || "").join(); await closeAll(); return { drop, t };`);
  ok(r?.drop && /Travail/.test(r.t || ''), 'déposé sur la pastille d’un compte, il propose d’y aller', r);

  // ----- exporter, importer -----
  r = await step('exporter', `HTMLAnchorElement.prototype.click = function () { window.__lien = this.href; }; clearToasts(); await folderMenu('Boîte de réception'); (await menuItem(/Exporter/)).click(); await until(() => window.__lien); const q = await fetch(window.__lien), b = new Uint8Array(await q.arrayBuffer()), n = (await list('Maison', 'inbox')).length; window.__mbox = new File([b], 'Boîte.mbox'); return { st: q.status, type: q.headers.get('content-type'), nom: q.headers.get('content-disposition'), from: new TextDecoder('latin1').decode(b).match(/^From \\S+ \\w{3} \\w{3}/gm)?.length, n };`);
  ok(r?.st === 200 && r.type === 'application/mbox' && /\.mbox/.test(r.nom) && r.from === r.n && r.n > 40, 'un dossier s’exporte en un fichier .mbox', r);
  r = await step('importer', `clearToasts(); await goto('Travail'); await folderMenu('Archives'); (await menuItem(/Importer/)).click(); const avant = new Map((await list('Travail', 'archive')).map((x) => [x.messageId?.[0], 1])); await importFile([window.__mbox]); await until(() => said().some((x) => /importés? dans/.test(x)), 90000); await wait(1200); const la = await list('Travail', 'archive'), src = new Map((await list('Maison', 'inbox')).map((x) => [x.messageId?.[0], x])); return { la: la.length, avant: avant.size, src: src.size, memes: la.filter((x) => src.has(x.messageId?.[0])).every((x) => Math.abs(Date.parse(x.receivedAt) - Date.parse(src.get(x.messageId[0]).receivedAt)) < 1500 && !!x.keywords.$seen === !!src.get(x.messageId[0]).keywords.$seen), avis: said().at(-1) };`);
  ok(r && r.la >= r.src && r.memes && /messages importés dans « Archives/.test(r.avis), '… et s’importe dans un autre compte, dates et « lu » compris', r);
  r = await step('encore', `clearToasts(); const n = (await list('Travail', 'archive')).length; await folderMenu('Archives'); (await menuItem(/Importer/)).click(); await importFile([window.__mbox, new File(['ceci n’est pas un message'], 'x.eml')]); await until(() => said().some((x) => /Aucun message/.test(x)), 60000); return { plus: (await list('Travail', 'archive')).length - n, avis: said().at(-1) };`);
  ok(r?.plus === 0 && /étaient déjà là/.test(r.avis) && /illisibles/.test(r.avis), '… une seconde fois, rien n’est répété', r);

  // ----- l'agenda -----
  await step('prépare', `await mk('Maison', { title: 'Réunion maison', start: day(0) + 'T10:00:00' }); await mk('Travail', { title: 'Réunion bureau', start: day(0) + 'T13:00:00' }); const n = new Date(); await jm('Maison', [['ContactCard/set', { create: { b: { '@type': 'Card', version: '1.0', name: { full: 'Zoé Naissance' }, emails: { e1: { address: 'zoe@x.test' } }, anniversaries: { b1: { '@type': 'Anniversary', kind: 'birth', date: { '@type': 'PartialDate', year: 1990, month: n.getMonth() + 1, day: n.getDate() } } }, addressBookIds: { book1: true } } } }, 's']]); return 1;`);
  await browser.open(A, 3500); // les anniversaires sont lus une fois, à la première ouverture de l'agenda
  await step('maison', `await goto('Maison'); return 1;`);
  r = await step('réunis', `await agenda(); await modes(1); await until(() => seen(/Réunion bureau/).length && seen(/Zoé/).length, 9000); const r = { maison: seen(/Réunion maison/).length, bureau: seen(/Réunion bureau/).length, zoe: seen(/Zoé/).map((x) => x.textContent).join() }; await options(); r.menu = $$('.menu > *').map((x) => x.textContent).join('|'); document.body.click(); await wait(300); return r;`);
  ok(r?.maison === 1 && r.bureau === 1 && /Zoé/.test(r.zoe) && /Travail/.test(r.menu) && /Anniversaires/.test(r.menu) && /S’abonner/.test(r.menu), 'l’agenda réunit les comptes, et les anniversaires des contacts', r);
  r = await step('cacher', `await options(); const i = $$('.menu .menu-item, .menu .menu-title'), at = i.findIndex((x) => x.classList.contains('menu-title') && /Travail/.test(x.textContent)); const it = i.slice(at + 1).find((x) => x.querySelector('.dot')); it.click(); await until(() => !seen(/Réunion bureau/).length, 12000); const cache = seen(/Réunion bureau/).length + seen(/Réunion maison/).length; await options(); $$('.menu .menu-item').find((x) => x.querySelector('.dot.is-off')).click(); await until(() => seen(/Réunion bureau/).length, 5000); return { cache, remis: seen(/Réunion bureau/).length };`);
  ok(r?.cache === 1 && r.remis === 1, '… un agenda d’un autre compte se cache et revient', r);
  r = await step('abonner', `clearToasts(); await options(/S’abonner/); await until(() => dlg()); type(dlg().querySelector('input'), 'http://127.0.0.1:18929/x.ics'); dlg().querySelector('form').requestSubmit(); await until(() => !dlg() && seen(/Soccer/).length, 9000); const n = seen(/Soccer/).length, c = seen(/Journée péd/).length; seen(/Soccer/)[0].click(); await until(() => dlg()); const t = dlg().innerText, mod = !!byText('button', 'Modifier', dlg()); await closeAll(); return { n, c, t, mod };`);
  ok(r?.n >= 2 && r.c === 1 && /Aréna/.test(r.t || '') && /École du quartier/.test(r.t) && !r.mod, 'on s’abonne à un agenda par son adresse : il paraît, sans pouvoir être changé', r);
  broken = true;
  r = await step('panne', `await options(/Agendas abonnés…/); await until(() => dlg()?.querySelector('.acct-row'), 5000); dlg().querySelector('.acct-row .ibtn').click(); await until(() => /500/.test(dlg().innerText), 6000); const t = dlg().innerText; await closeAll(); return { t, n: seen(/Soccer/).length };`);
  ok(/500/.test(r?.t || '') && r.n >= 2, '… sa source en panne : on le dit, et ce qu’on en a reste', r);
  broken = false;
  let a = await step('où', `return place(seen(/Réunion maison/)[0]);`);
  await drag({ x: a.x, y: a.y }, { x: a.x, y: a.y + a.px * 2 });
  r = await step('glisser', `const e = (await events('Maison')).find((x) => x.title === 'Réunion maison'), avis = said().at(-1); $$('.toast').at(-1).querySelector('.linkbtn').click(); await wait(1000); return { s: e.start, avis, apres: (await events('Maison')).find((x) => x.title === 'Réunion maison').start };`);
  ok(/T12:00:00$/.test(r?.s || '') && /T10:00:00$/.test(r.apres || ''), 'glissé de deux heures, un événement change d’heure ; on peut annuler', r);
  a = await step('où', `return place(seen(/Réunion maison/)[0]);`);
  await drag({ x: a.x, y: a.b }, { x: a.x, y: a.b + a.px });
  r = await step('allonger', `const e = (await events('Maison')).find((x) => x.title === 'Réunion maison'); return [e.start.slice(11), e.duration];`);
  ok(r?.[0] === '10:00:00' && r[1] === 'PT2H', '… tiré par le bas, il s’allonge', r);
  a = await step('où', `return place(seen(/Réunion bureau/)[0]);`);
  await drag({ x: a.x, y: a.y }, { x: a.x, y: a.y + a.px });
  r = await step('autre compte', `return [(await events('Travail')).find((x) => x.title === 'Réunion bureau').start.slice(11), (await events('Maison')).some((x) => x.title === 'Réunion bureau')];`);
  ok(r?.[0] === '14:00:00' && !r[1], '… celui d’un autre compte change là où il est', r);
  a = await step('où', `return place(seen(/Soccer/)[0]);`);
  await drag({ x: a.x, y: a.y }, { x: a.x, y: a.y + a.px });
  r = await step('abonné', `await wait(300); const t = !!dlg(); await closeAll(); return { n: seen(/Soccer/).length };`);
  ok(r?.n >= 2, '… celui d’un abonnement ne bouge pas', r);
  r = await step('chercher', `const b = $$('.cal-nav .ibtn, .mod-bar .ibtn, .cal-head .ibtn').find((x) => /Chercher/.test(x.title + (x.getAttribute('aria-label') || ''))); b.click(); await until(() => dlg()?.querySelector('input')); type(dlg().querySelector('input'), 'bureau'); await until(() => /Réunion bureau/.test(dlg().innerText), 9000); const t = dlg().innerText; await closeAll(); return t;`);
  ok(/Réunion bureau/.test(r || ''), 'la recherche dans l’agenda trouve celui d’un autre compte', r);
  r = await step('depuis un message', `byText('.modules .module', 'Courriel').click(); await until(() => rows() > 3); const d = new Date(); d.setDate(d.getDate() + 6); const dit = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }).format(d); await jm('Maison', [['Email/set', { create: { n: { mailboxIds: { [(await boxOf('Maison', 'inbox')).id]: true }, keywords: {}, from: [{ name: 'Léa Fortin', email: 'lea@exemple.test' }], to: [{ email: 'demo@exemple.test' }], subject: 'RE: Rencontre de suivi', bodyValues: { t: { value: 'Bonjour,\\n\\nOn se voit ' + dit + ' de 13 h 30 à 15 h ?\\n\\nLéa' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']]); $('.top-actions .ibtn').click(); (await until(() => row('Rencontre de suivi'), 8000)).click(); await until(() => /suivi/.test($('.rd-head h2')?.textContent || '')); await wait(300); $$('.msg-actions .ibtn').pop().click(); (await menuItem(/Créer un événement/)).click(); await until(() => dlg()?.querySelector('input[type=time]'), 6000); await wait(300); dlg().querySelector('form').requestSubmit(); await until(() => !dlg(), 6000); await wait(500); const e = (await events('Maison')).find((x) => /suivi/.test(x.title)); return [e?.title, e?.start, e?.duration, day(6)];`);
  ok(r?.[0] === 'Rencontre de suivi' && r[1] === r[3] + 'T13:30:00' && r[2] === 'PT1H30M', 'un événement se crée depuis un message, à la date qu’il annonce', r);

  // ----- « Toutes les boîtes », au doigt : ce qu'on a choisi, quand ça a un sens d'une boîte à l'autre -----
  r = await step('balayer partout', `clearToasts(); byText('.rail .acct', 'Toutes').click(); await until(() => $$('.all-rows .all-row').length > 5, 9000);
    if (typeof TouchEvent === 'undefined' || typeof Touch === 'undefined') { await goto('Maison'); return { skip: true }; }
    const ui = await module('ui.js'), out = {}, at = (f) => $('.all-rows .all-row[data-id="' + f + '"]');
    const swipe = async (row, dx, peek) => { const b = row.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      const ev = (type, cx) => { const t = new Touch({ identifier: 1, target: row, clientX: cx, clientY: y }); row.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
      ev('touchstart', x); for (let i = 1; i <= 8; i++) { ev('touchmove', x + dx * i / 8); await wait(16); }
      const seen = peek?.(); ev('touchend', x + dx); return seen; };
    // D'usine, vers la droite : archiver, et « Annuler » le défait.
    const one = $$('.all-rows .all-row')[0], f = one.dataset.id, box = $('.all-rows');
    out.arch = await swipe(one, 160, () => [one.querySelector('.swipe-bg')?.textContent, getComputedStyle(box).overflowX].join('|')); await wait(900); out.gone = !at(f);
    const tt = $$('.toast').find((x) => /archivé/.test(x.textContent)); out.toast = tt?.textContent; tt?.querySelector('.linkbtn')?.click(); await until(() => at(f), 9000); out.back = !!at(f);
    // Lu ou non lu ; « Épingler » n'a pas de sens ici : la ligne ne bouge pas.
    ui.prefs.swipeRight = 'read'; ui.prefs.swipeLeft = 'pin';
    const u = at(f), was = u.classList.contains('is-unread'); out.read = await swipe(u, 160, () => u.querySelector('.swipe-bg')?.textContent); await wait(700); out.flipped = at(f)?.classList.contains('is-unread') !== was;
    const v = at(f); out.none = await swipe(v, -160, () => [!!v.querySelector('.swipe-bg'), v.style.transform].join('|')); await wait(400); out.stays = !!at(f);
    await swipe(at(f), 160); await wait(700); out.again = at(f)?.classList.contains('is-unread') === was;
    ui.prefs.swipeRight = 'archive'; ui.prefs.swipeLeft = 'trash'; clearToasts(); await goto('Maison'); return out;`);
  if (r?.skip) ok(true, '« Toutes les boîtes » : (le geste lui-même ne s’imite pas dans ce navigateur)');
  else ok(r?.arch === 'Archiver|hidden' && r.gone && /archivé/.test(r.toast || '') && r.back && /^Marquer comme (non )?lu$/.test(r.read || '') && r.flipped && r.none === 'false|' && r.stays && r.again,
    '« Toutes les boîtes » : un balayage archive (et « Annuler » le défait), marque lu ou non lu, sans faire déborder la liste ; une action qui n’a pas de sens ici ne fait rien', r);

  // ----- tous ces comptes, sans réseau -----
  await step('garder', `const m = await module('horsligne.js'); await m.setOffline('mail'); return 1;`);
  way.cut(); await sleep(300);
  await browser.open(A, 3000);
  r = await step('sans réseau', `await until(() => rows() > 3, 15000); const a = $('.acct-head b').textContent; const ok = await goto('Travail'); const n = rows(); byText('.rail .acct', 'Toutes').click(); await until(() => $$('.all-rows [role=listitem]').length > 5, 9000); return { a, ok, n, toutes: $$('.all-rows [role=listitem]').length, net: getComputedStyle($('.netbar')).display };`);
  ok(r?.a === 'Maison' && r.ok && r.n > 3 && r.toutes > 10 && r.net === 'flex', 'sans réseau : on passe d’un compte à l’autre, et « Toutes les boîtes » les réunit', r);
  r = await step('signature', `await goto('Travail'); $('.compose-btn').click(); await until(() => $('.comp-editor')); const i = $('[data-row=to] input'); i.focus(); i.value = 'zoe@x.test'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(100); type($('.comp-subject'), 'Depuis Travail'); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Bonjour'); await goto('Maison'); await wait(500); const p = !!$('.comp-editor'), n = $$('.lh-note').map((x) => x.textContent).join(); return { p, n, avis: said().join(' | ') };`);
  ok(r && !r.p && /Un message attend le réseau/.test(r.n), '… un texte commencé dans un compte y attend quand on passe à un autre', r);
  await way.open();
  r = await step('retour', `await until(() => getComputedStyle($('.netbar')).display === 'none', 20000); await until(() => !$$('.lh-note').some((x) => /attend le réseau/.test(x.textContent)), 30000); await wait(800); return { t: (await list('Travail', 'drafts')).map((x) => x.subject), m: (await list('Maison', 'drafts')).map((x) => x.subject) };`);
  ok(r?.t.includes('Depuis Travail') && !r.m.includes('Depuis Travail'), '… au retour, c’est dans les brouillons de ce compte-là', r);

  // ----- un compte en panne -----
  second.kill(); await sleep(400);
  r = await step('panne', `clearToasts(); await goto('Maison'); row('Bibliothèque').click(); await wait(600); cmd('move').click(); (await menuItem(/autre compte/)).click(); await until(() => dlg()); const s = dlg().querySelectorAll('select'); s[0].selectedIndex = [...s[0].options].findIndex((o) => o.textContent.startsWith('Travail')); s[0].dispatchEvent(new Event('change', { bubbles: true })); await wait(1500); if (!dlg().querySelector('.form-error')?.textContent) dlg().querySelector('form').requestSubmit(); await until(() => dlg()?.querySelector('.form-error')?.textContent || said().some((x) => /Travail|injoignable|répond/.test(x)), 30000); const t = dlg()?.querySelector('.form-error')?.textContent || said().join(' | '); await closeAll(); await agenda(); await until(() => seen(/Réunion maison/).length, 9000); return { t, m: seen(/Réunion maison/).length };`);
  ok(r?.t && r.m === 1, 'un compte en panne : on le dit, et l’agenda montre les autres', r);

  // ----- l'adresse d'un agenda publié (Google Agenda…) collée dans le champ CalDAV d'un compte IMAP -----
  const imap = await fauxImap({ boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash']] });
  r = await step('agenda publié', `clearToasts(); await api('/api/accounts', { kind: 'imap', title: 'Gmail', color: 'purple', imapHost: '127.0.0.1', imapPort: ${imap.port}, imapSecurity: 'none', smtpHost: '127.0.0.1', smtpPort: 9, smtpSecurity: 'none', username: 'demo@exemple.test', password: 'demo' });
    const a = (await api('/api/session', null, 'GET')).accounts.find((x) => x.title === 'Gmail'); let back = 0; (await module('local.js')).accountDialog(a, () => { back++; });
    await until(() => dlg()); const f = [...dlg().querySelectorAll('label.stack')].find((l) => /Agenda \\(CalDAV\\)/.test(l.textContent))?.querySelector('input');
    f.value = 'http://127.0.0.1:18929/agenda-google.ics'; f.dispatchEvent(new Event('input', { bubbles: true })); dlg().querySelector('form').requestSubmit();
    const info = await until(() => dlg()?.getAttribute('aria-label') === 'Agendas abonnés' && dlg(), 8000); const t = info?.textContent, early = back; info?.querySelector('form').requestSubmit();
    await until(() => !dlg(), 8000); await wait(200);
    const s = (await api('/api/session', null, 'GET')).accounts.find((x) => x.title === 'Gmail'), l = (await api('/api/feeds', null, 'GET')).feeds;
    return { back, early, t, cal: s.calUrl, feed: l.find((x) => /agenda-google/.test(x.url))?.name };`);
  ok(r?.back === 1 && r.early === 0 && /s’y est abonné/.test(r.t) && !r.cal && r.feed === 'École du quartier', 'l’adresse d’un agenda publié, mise dans le champ CalDAV d’un compte, en fait un agenda abonné, et c’est dit avant que la page se recharge', r);
  r = await step('message gardé', `clearToasts(); const a = (await api('/api/session', null, 'GET')).accounts.find((x) => x.title === 'Gmail'); (await module('local.js')).accountDialog(a, () => {}); await until(() => dlg());
    (await module('ui.js')).toast('Un message passager'); const inside = !!dlg().querySelector('.toast'); [...dlg().querySelectorAll('button')].find((b) => b.textContent === 'Annuler').click(); await until(() => !dlg()); await wait(100);
    return { inside, after: said().join() };`);
  ok(r?.inside && /Un message passager/.test(r.after), 'un message montré pendant la fenêtre d’un compte lui survit', r);
  // ----- un compte Gmail à mot de passe : pas de champs CalDAV ni CardDAV, qui ne peuvent pas marcher, mais son Google Agenda -----
  r = await step('compte Gmail', `clearToasts(); const a = (await api('/api/session', null, 'GET')).accounts.find((x) => x.title === 'Gmail');
    (await module('local.js')).accountDialog({ ...a, imapHost: 'imap.gmail.com', calUrl: '', cardUrl: '' }, () => {}); await until(() => dlg());
    const fields = [...dlg().querySelectorAll('label.stack')].some((l) => /CalDAV|CardDAV/.test(l.textContent)), text = dlg().textContent, btn = [...dlg().querySelectorAll('button')].find((b) => /Ajouter mon Google Agenda/.test(b.textContent));
    btn?.click(); const sub = await until(() => dlg()?.getAttribute('aria-label') === 'S’abonner à un agenda', 6000), shown = document.querySelectorAll('dialog[open]').length;
    await closeAll(); return { fields, note: /mot de passe d’application/.test(text) && /Intégrer l’agenda/.test(text), btn: !!btn, sub: !!sub, shown };`);
  ok(r && !r.fields && r.note && r.btn && r.sub && r.shown === 2, 'un compte Gmail à mot de passe : pas de champs CalDAV ni CardDAV, mais un bouton qui l’abonne à son Google Agenda', r);
  r = await step('rappel abonné', `clearToasts(); await api('/api/feeds', { url: 'http://127.0.0.1:18929/rappel.ics' }); await agenda(); await options(/Agendas abonnés…/);
    const rowOf = () => [...(dlg()?.querySelectorAll('.acct-row') || [])].find((x) => /Visites/.test(x.textContent)); await until(rowOf, 6000); rowOf().querySelector('[aria-label^="Régler"]').click();
    await until(() => dlg()?.getAttribute('aria-label') === 'Visites'); [...dlg().querySelectorAll('label.inline')].find((l) => /Me rappeler/.test(l.textContent)).querySelector('input').click(); dlg().querySelector('form').requestSubmit();
    await until(() => dlg()?.getAttribute('aria-label') === 'Agendas abonnés' && /Rappels/.test(rowOf()?.textContent || ''), 6000); const listed = /Rappels/.test(rowOf()?.textContent || ''); await closeAll();
    await (await module('reminders.js')).readAlarms(); const told = await until(() => said().find((x) => /Rappel.*Visite de l’école/.test(x)), 25000);
    return { listed, told };`);
  ok(r?.listed && r.told, 'un agenda abonné dont on demande les rappels les donne, Harfang ouvert', r);

  // ----- Home Assistant : l'adresse qu'il joint, et la configuration pour un fichier à part -----
  r = await step('home assistant', `clearToasts(); await closeAll(); window.copied = ''; navigator.clipboard.writeText = async (s) => { window.copied = s; };
    $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); (await until(() => byText('.set-tab', 'Home Assistant'), 4000)).click();
    const base = await until(() => $('#set-home-base', dlg()), 4000), where = $('#set-home-file', dlg()), yaml = () => $('.home-yaml', dlg()).textContent;
    const first = yaml().split('\\n').slice(0, 2), way = !!$('.home-way a[href*="domain=harfang"]', dlg()) && /harfang-homeassistant/.test($('.home-way', dlg()).textContent), yamlClosed = !$('.home-yaml-way', dlg()).open;
    type(base, 'http://192.0.2.20:8780/'); const kept = await until(() => base.value === 'http://192.0.2.20:8780' && base.value, 2000);
    type(base, 'http://192.0.2.20:8780/chemin'); const refused = !base.validity.valid; type(base, 'http://192.0.2.20:8780');
    where.value = 'include'; where.dispatchEvent(new Event('change', { bubbles: true })); const hole = yaml().split('\\n').slice(0, 3);
    (await until(() => byText('.home-set .btn', 'Créer un jeton'), 6000)).click(); const token = (await until(() => $('.home-code', dlg()), 6000)).textContent;
    byText('.home-token .btn', 'Copier la configuration').click(); const copied = await until(() => window.copied, 3000);
    const prefs = (await module('ui.js')).prefs.haBase; await closeAll();
    return { first, way, yamlClosed, kept, refused, hole, token, copied: copied.split('\\n').slice(0, 3), prefs };`);
  ok(r?.way && r.yamlClosed && r.first?.[0] === 'rest:' && /^  - resource: https?:\/\/[^/]+\/api\/maison$/.test(r.first[1]), 'Home Assistant : l’intégration d’abord (où la prendre, de quoi l’ajouter) ; le YAML, replié, va d’ordinaire dans configuration.yaml, à l’adresse de la page', r);
  ok(r?.kept === 'http://192.0.2.20:8780' && r.refused && r.prefs === 'http://192.0.2.20:8780'
    && r.hole[0] === '- resource: http://192.0.2.20:8780/api/maison' && /Bearer COLLEZ_ICI_LE_JETON/.test(r.hole[2]),
    '… une autre adresse se choisit (sans chemin), et la version pour rest.yaml commence tout à gauche, avec une place pour le jeton', r);
  ok(/^hf_[\w-]{43}$/.test(r?.token) && r.copied[0] === '- resource: http://192.0.2.20:8780/api/maison' && r.copied[2] === `    Authorization: "Bearer ${r.token}"`,
    '… le jeton créé est dans la configuration copiée, à cette adresse', r);
  imap.close();
} catch (e) { crash(e); }
feed.close(); feed.closeAllConnections?.();

await finish();

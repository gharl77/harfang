// Essais de la recherche dans tous les dossiers d'un compte IMAP : elle ne bloque pas le reste, se complète au fur et
// à mesure, ne lit que ce qui correspond, suit ce qu'on déplace, et sait trouver les messages archivés chez Gmail.
// Puis la tenue devant un serveur capricieux : annonces au milieu d'une réponse, coupures, refus d'envoi ou de copie ;
// et devant un service qui ne sait pas compter ses dossiers d'un coup (Outlook), ou dont les contacts sont lents.
// Le serveur IMAP est factice (scripts/dev/faux-imap.mjs) : on en règle la lenteur, les coupures et les refus.
// Usage : npm run test:search   (VERBOSE=1 pour le détail)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fauxImap } from './dev/faux-imap.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
process.on('exit', () => kids.forEach((k) => k.kill()));
let passed = 0, failed = 0;
const ok = (cond, label, extra = '') => { if (cond) { passed++; if (process.env.VERBOSE) console.log('  ok  ' + label); } else { failed++; console.error('ÉCHEC ' + label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };

// Harfang, branché sur un serveur IMAP, avec ce que l'interface lui demande.
async function harfang(port, imap, more = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harfang-recherche-'));
  kids.push(spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data, JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(imap.port), IMAP_SECURITY: 'none', SMTP_SECURITY: 'none', SIEVE_HOST: 'off', LOG_LEVEL: process.env.VERBOSE ? 'debug' : 'error', ...more }, stdio: ['ignore', process.env.VERBOSE ? 'inherit' : 'ignore', 'inherit'] }));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) { try { await fetch(base + '/healthz'); break; } catch { await sleep(100); } }
  let cookie = '';
  const H = () => ({ 'X-Harfang': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) });
  const r = await fetch(base + '/api/login', { method: 'POST', headers: H(), body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo' }) });
  cookie = r.headers.get('set-cookie')?.split(';')[0] || '';
  const jmap = async (...calls) => {
    const out = {};
    for (const [name, args, tag] of (await (await fetch(base + '/api/jmap', { method: 'POST', headers: H(), body: JSON.stringify({ methodCalls: calls }) })).json()).methodResponses) if (!(tag in out)) out[tag] = name === 'error' ? { error: args } : args;
    return out;
  };
  const raw = async (...calls) => { const x = await fetch(base + '/api/jmap', { method: 'POST', headers: H(), body: JSON.stringify({ methodCalls: calls }) }); return { status: x.status, ...(await x.json()) }; };
  const ref = (resultOf, name, p) => ({ resultOf, name, path: p });
  // Une page de la liste, en une demande, comme dans l'interface.
  const page = (filter, { position = 0, limit = 50, sort = [{ property: 'receivedAt', isAscending: false }], collapse = true } = {}) => jmap(
    ['Email/query', { filter, sort, collapseThreads: collapse, position, limit, calculateTotal: true }, 'q'],
    ['Email/get', { '#ids': ref('q', 'Email/query', '/ids'), properties: ['threadId', 'mailboxIds', 'keywords', 'from', 'subject', 'receivedAt', 'preview', 'hasAttachment'] }, 'e'],
    ['Thread/get', { '#ids': ref('e', 'Email/get', '/list/*/threadId') }, 't'],
    ['Email/get', { '#ids': ref('t', 'Thread/get', '/list/*/emailIds'), properties: ['threadId', 'mailboxIds', 'keywords'] }, 'm']);
  // … jusqu'à la fin de la recherche. « steps » : ce que l'interface aurait montré en route.
  const search = async (filter, opts) => { const steps = []; for (;;) { const p = await page(filter, opts); steps.push(p); if (p.q.error || !p.q.searching) return { ...p, steps, subjects: (p.e.list || []).map((e) => e.subject) }; await sleep(100); } };
  const boxes = (await jmap(['Mailbox/get', {}, 'm'])).m.list;
  const box = (name) => boxes.find((b) => b.role === name || b.name === name);
  const skip = ['trash', 'junk'].map((n) => box(n)?.id).filter(Boolean);
  const wide = (...conditions) => ({ operator: 'AND', conditions: [{ inMailboxOtherThan: skip }, ...conditions] });
  const read = async (id) => { const t = Date.now(); const r2 = await jmap(['Email/get', { ids: [id], properties: ['subject', 'bodyValues', 'textBody', 'htmlBody'], fetchTextBodyValues: true }, 'e']); return { ms: Date.now() - t, text: Object.values(r2.e.list[0]?.bodyValues || {})[0]?.value }; };
  const move = (id, name) => jmap(['Email/set', { update: { [id]: { mailboxIds: { [box(name).id]: true } } } }, 's']);
  // Annonces du flux en direct.
  const listen = () => { const ac = new AbortController(), heard = { n: 0, close: () => ac.abort() }; (async () => { const x = await fetch(base + '/api/events', { headers: H(), signal: ac.signal }); for await (const b of x.body) if (/event: state/.test(Buffer.from(b).toString())) heard.n++; })().catch(() => {}); return heard; };
  const session = async () => (await fetch(base + '/api/session', { headers: H() })).json();
  return { jmap, raw, page, search, wide, box, read, move, listen, session };
}
const hours = (n) => new Date(Date.now() - n * 3600e3);

try {
  // ===================================================================================================
  // Serveur ordinaire
  // ===================================================================================================
  const imap = await fauxImap({ boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash'], ['Junk', '\\Junk'], ['Archive', '\\Archive'], ...Array.from({ length: 8 }, (_, i) => ['Dossier ' + (i + 1)]), ['Interdit'], ['Lent'], ['Gros']] });
  for (let i = 0; i < 40; i++) imap.add('INBOX', { subject: 'Reçu ' + i, from: `r${i}@exemple.test`, text: i % 10 === 0 ? 'Une aubergine.' : 'Rien.', date: hours(i + 1), flags: i % 2 ? ['\\Seen'] : [] });
  for (let i = 1; i <= 8; i++) for (let k = 0; k < 30; k++) imap.add('Dossier ' + i, { subject: `D${i}-${k}`, from: 'd@exemple.test', text: i <= 3 && k === 20 ? 'Encore une aubergine, à Montréal.' : 'Rien.', date: hours(100 * i + k), flags: ['\\Seen'] });
  imap.add('Lent', { subject: 'Le lent', text: 'Une aubergine lente.', date: hours(0.5), flags: ['\\Seen'] });
  imap.add('Interdit', { subject: 'Secret', text: 'aubergine' }); imap.refuse.add('Interdit');
  imap.add('Trash', { subject: 'Jeté', text: 'aubergine' });
  // Une conversation rangée dans un dossier jamais ouvert : seul le deuxième message contient le mot cherché.
  imap.add('Archive', { subject: 'Plan', id: '<c1@x>', text: 'Premier.', date: hours(50), flags: ['\\Seen'] });
  imap.add('Archive', { subject: 'Re: Plan', id: '<c2@x>', reply: '<c1@x>', text: 'Une aubergine au plan.', date: hours(49), flags: ['\\Seen'] });
  imap.add('Archive', { subject: 'Re: Plan', id: '<c3@x>', reply: '<c2@x>', text: 'Troisième.', date: hours(48), flags: ['\\Seen'] });
  for (let i = 0; i < 2600; i++) imap.add('Gros', { subject: 'Gros ' + i, from: 'masse@exemple.test', text: 'Pareil.', date: hours(9000 - i), flags: ['\\Seen'] });
  for (let i = 0; i < 1600; i++) imap.add('Gros', { subject: 'Plus ' + i, from: 'lot@exemple.test', text: i === 5 ? 'La perle rare.' : 'Pareil.', date: hours(6000 - i), flags: ['\\Seen'] });
  imap.slow = { Lent: 2500 };
  const h = await harfang(18911, imap);
  const inbox = (await h.page({ inMailbox: h.box('inbox').id })).e.list;
  imap.log.length = 0;

  let t0 = Date.now();
  const going = h.search(h.wide({ text: 'aubergine' }));
  await sleep(400);
  const during = await h.read(inbox[3].id);
  let r = await going;
  ok(during.ms < 1300 && during.text, 'pendant la recherche, un message s’ouvre sans attendre', during);
  ok(r.steps[0].q.searching && r.steps[0].e.list.length >= 4 && Date.now() - t0 > 2400, 'les premiers résultats s’affichent sans attendre le dossier lent', r.steps.map((s) => [s.e.list.length, s.q.searching]));
  ok(r.subjects.join() === 'Le lent,Reçu 0,Reçu 10,Reçu 20,Reçu 30,Re: Plan,D1-20,D2-20,D3-20', 'tous les résultats, du plus récent au plus ancien', r.subjects.join());
  ok(r.e.list.every((e) => /aubergine/i.test(e.preview)), 'chaque ligne a son aperçu', r.e.list.map((e) => e.preview));
  ok(r.q.skipped === 1 && !r.subjects.includes('Secret') && !r.subjects.includes('Jeté'), 'un dossier refusé est signalé, la corbeille n’est pas fouillée', r.q);
  ok(imap.count('UID SEARCH', 'Trash') === 0 && imap.count('UID FETCH', 'Dossier 7') === 0 && imap.log.filter((l) => / ALL$/.test(l.text)).length === 0, 'rien n’est lu ni indexé là où rien ne correspond');
  ok(imap.peak <= 4, 'pas plus de deux connexions de plus', String(imap.peak));

  imap.log.length = 0; t0 = Date.now();
  r = await h.search(h.wide({ text: 'aubergine' }));
  ok(Date.now() - t0 < 900 && imap.log.length === 0 && r.subjects.length === 9, 'la même recherche, ou sa page suivante, ne refait rien', `${Date.now() - t0} ms, ${imap.log.length} commandes`);
  r = await h.search(h.wide({ text: 'Montréal' }));
  ok(r.subjects.join() === 'D1-20,D2-20,D3-20', 'recherche avec accent', r.subjects.join());
  r = await h.search(h.wide({ text: 'aubergine' }, { notKeyword: '$seen' }));
  ok(r.subjects.join() === 'Reçu 0,Reçu 10,Reçu 20,Reçu 30', 'recherche et filtre « non lus »', r.subjects.join());
  r = await h.search(h.wide({ text: 'aubergine' }, { after: hours(60).toISOString() }, { before: hours(15).toISOString() }));
  ok(r.subjects.join() === 'Reçu 20,Reçu 30,Re: Plan', 'recherche entre deux instants', r.subjects.join());
  r = await h.search(h.wide({ text: 'aubergine' }), { sort: [{ property: 'subject', isAscending: true }] });
  ok(r.subjects.join() === 'D1-20,D2-20,D3-20,Le lent,Re: Plan,Reçu 0,Reçu 10,Reçu 20,Reçu 30', 'résultats triés par objet', r.subjects.join());

  // ----- agir sur les résultats -----
  const all = h.wide({ text: 'aubergine' });
  r = await h.search(all);
  const pick = (s) => r.e.list.find((e) => e.subject === s);
  const d1 = pick('D1-20'), plan = pick('Re: Plan');
  await h.jmap(['Email/set', { update: { [d1.id]: { 'keywords/$flagged': true } } }, 's']);
  r = await h.search(all);
  ok(pick('D1-20').keywords.$flagged && imap.box('Dossier 1').rows.find((x) => x.msg.subject === 'D1-20').msg.flags.has('\\Flagged'), 'indicateur posé sur un résultat');
  await h.move(d1.id, 'Dossier 8');
  r = await h.search(all);
  ok(Object.keys(pick('D1-20')?.mailboxIds || {})[0] === h.box('Dossier 8').id && r.subjects.length === 9, 'un résultat déplacé est retrouvé dans son nouveau dossier', r.subjects);
  await h.move(d1.id, 'Dossier 1');
  r = await h.search(all);
  ok(Object.keys(pick('D1-20')?.mailboxIds || {})[0] === h.box('Dossier 1').id && r.subjects.length === 9, '« Annuler » le remet à sa place, avec l’ancien identifiant', r.subjects);
  await h.move(pick('D2-20').id, 'trash');
  r = await h.search(all);
  ok(!pick('D2-20') && r.subjects.length === 8, 'un résultat supprimé disparaît', r.subjects);
  imap.add('INBOX', { subject: 'Tout neuf', text: 'Une aubergine fraîche.', date: new Date() });
  await h.page({ inMailbox: h.box('inbox').id });
  ok((await h.page({ operator: 'AND', conditions: [{ inMailbox: h.box('inbox').id }, { gmailCategory: 'promotions' }] })).q.error?.type === 'unsupportedFilter' && !(await h.session()).gmail, 'les catégories de Gmail : refusées ailleurs que chez Gmail');
  r = await h.jmap(['Thread/get', { ids: [plan.threadId] }, 't'], ['Email/get', { ids: [plan.id], properties: ['threadId'] }, 'e'], ['Thread/get', { '#ids': { resultOf: 'e', name: 'Email/get', path: '/list/*/threadId' } }, 'u']);
  ok(r.u.list[0].emailIds.length === 3, 'ouvrir un résultat montre le reste de sa conversation', r.u);

  // ----- le dossier d'un résultat, ouvert ensuite -----
  imap.box('Dossier 3').rows.find((x) => x.msg.subject === 'D3-20').msg.flags.add('\\Flagged');
  r = await h.page({ inMailbox: h.box('Dossier 3').id });
  ok(r.q.total === 30 && r.e.list.length === 30 && r.e.list.find((e) => e.subject === 'D3-20').keywords.$flagged, 'ouvrir ce dossier ensuite le montre en entier, à jour', [r.q.total, r.e.list.length]);

  // ----- connexion coupée en pleine recherche -----
  imap.cut = 'Dossier 3';
  r = await h.search(h.wide({ text: 'MONTRÉAL' }));
  ok(r.subjects.includes('D3-20') && r.q.skipped === 1 && !imap.cut, 'connexion coupée pendant la recherche : le dossier est repris, rien ne manque', [r.subjects, r.q.skipped]);

  // ----- beaucoup de résultats -----
  const seen = [];
  for (let position = 0; position < 3000; position += 250) { const p = await h.search(h.wide({ from: 'masse' }), { position, limit: 250 }); if (!p.subjects.length) break; seen.push(...p.subjects); }
  ok(seen.length === 2600 && new Set(seen).size === 2600 && seen[0] === 'Gros 2599' && seen.at(-1) === 'Gros 0', 'des milliers de résultats, page après page, sans trou ni doublon', [seen.length, new Set(seen).size, seen[0], seen.at(-1)]);

  // ----- une recherche chasse l'autre -----
  imap.slow = { Lent: 9000, 'Dossier 1': 9000 };
  h.page(h.wide({ text: 'abandonnée' })).catch(() => {});
  await sleep(5600);
  imap.slow = {}; t0 = Date.now();
  r = await h.search(h.wide({ text: 'fraîche' }));
  ok(Date.now() - t0 < 2500 && r.subjects.join() === 'Tout neuf', 'une nouvelle recherche n’attend pas celle qu’on a abandonnée', `${Date.now() - t0} ms ${r.subjects}`);

  // ----- un seul très gros dossier -----
  imap.slow = { Gros: 2500 };
  const single = h.search({ operator: 'AND', conditions: [{ inMailbox: h.box('Gros').id }, { text: 'perle' }] });
  await sleep(400);
  const meanwhile = await h.read(inbox[5].id);
  r = await single;
  ok(meanwhile.ms < 1300 && r.subjects.join() === 'Plus 5', 'fouiller un très gros dossier ne bloque pas non plus', { ms: meanwhile.ms, found: r.subjects });
  imap.slow = {};

  // ===================================================================================================
  // Serveur qui ne permet qu'une connexion
  // ===================================================================================================
  const one = await fauxImap({ maxConn: 1, boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash'], ['A'], ['B'], ['C']] });
  for (const b of ['INBOX', 'A', 'B', 'C']) for (let i = 0; i < 5; i++) one.add(b, { subject: b + i, text: i === 2 ? 'courgette' : '', date: hours(i + b.charCodeAt(0)) });
  one.slow = { A: 600, B: 600, C: 600 };
  const g = await harfang(18912, one);
  const first = (await g.page({ inMailbox: g.box('inbox').id })).e.list;
  const slowly = g.search(g.wide({ text: 'courgette' }));
  await sleep(300);
  const between = await g.read(first[0].id);
  r = await slowly;
  ok(r.subjects.length === 4 && between.ms < 1500, 'une seule connexion permise : la recherche aboutit, et laisse passer le reste entre deux dossiers', { found: r.subjects, ms: between.ms });
  await g.jmap(['Email/set', { update: { [r.e.list[0].id]: { 'keywords/$flagged': true } } }, 's']);
  ok(one.box('INBOX').rows.some((x) => x.msg.flags.has('\\Flagged')) || one.box('A').rows.some((x) => x.msg.flags.has('\\Flagged')) || one.box('B').rows.concat(one.box('C').rows).some((x) => x.msg.flags.has('\\Flagged')), '… et les dossiers restent modifiables ensuite');

  // ===================================================================================================
  // Gmail : étiquettes et « Tous les messages »
  // ===================================================================================================
  const gm = await fauxImap({ gmail: true, boxes: [['INBOX'], ['[Gmail]/Messages envoyés', '\\Sent'], ['[Gmail]/Brouillons', '\\Drafts'], ['[Gmail]/Corbeille', '\\Trash'], ['[Gmail]/Spam', '\\Junk'], ['[Gmail]/Tous les messages', '\\All'], ['[Gmail]/Suivis', '\\Flagged'], ['Travail'], ['Voyages'], ...Array.from({ length: 10 }, (_, i) => ['Étiquette ' + i])] });
  for (let i = 0; i < 20; i++) gm.add('INBOX', { subject: 'Boîte ' + i, text: 'Rien.', date: hours(i + 1) });
  for (let i = 0; i < 10; i++) gm.add('Étiquette ' + i, { subject: 'E' + i, text: 'Rien.', date: hours(300 + i) });
  gm.add(['INBOX', 'Travail'], { subject: 'Boîte et travail', text: 'Un artichaut.', date: hours(2) });
  gm.add('Voyages', { subject: 'Voyage', text: 'Un artichaut à Rome.', date: hours(30) });
  gm.add('[Gmail]/Messages envoyés', { subject: 'Envoyé', text: 'Mon artichaut.', date: hours(40) });
  gm.add('[Gmail]/Tous les messages', { subject: 'Archivé', text: 'Vieil artichaut.', date: hours(500) });
  gm.add('[Gmail]/Corbeille', { subject: 'Corbeille', text: 'artichaut jeté', date: hours(3) });
  const gh = await harfang(18913, gm);
  await gh.page({ inMailbox: gh.box('inbox').id });
  gm.log.length = 0;
  const art = gh.wide({ text: 'artichaut' });
  r = await gh.search(art);
  ok(r.subjects.join() === 'Boîte et travail,Voyage,Envoyé,Archivé', 'Gmail : chaque message une seule fois, messages archivés compris', r.subjects.join());
  const where = (s) => Object.keys(r.e.list.find((e) => e.subject === s)?.mailboxIds || {})[0];
  ok(where('Boîte et travail') === gh.box('inbox').id && where('Voyage') === gh.box('Voyages').id && where('Envoyé') === gh.box('sent').id && where('Archivé') === gh.box('all').id, 'Gmail : chacun dans le dossier où l’on peut agir dessus');
  ok(!gm.log.some((l) => /^(SELECT|EXAMINE)$/.test(l.cmd) && /^Étiquette/.test(l.box)), 'Gmail : seuls les dossiers qui contiennent des résultats sont ouverts', gm.log.filter((l) => /SELECT|EXAMINE/.test(l.cmd)).map((l) => l.box));
  ok(r.m.list.length === 4, 'Gmail : une conversation ne compte pas deux fois le même message', String(r.m.list.length));
  const boite = r.e.list[0];
  await gh.move(boite.id, 'all');
  r = await gh.search(art);
  ok(r.subjects.length === 4 && where('Boîte et travail') === gh.box('Travail').id, 'Gmail : archivé, il reste trouvé, par son autre étiquette', [r.subjects, where('Boîte et travail')]);
  await gh.move(r.e.list.find((e) => e.subject === 'Voyage').id, 'trash');
  r = await gh.search(art);
  ok(r.subjects.join() === 'Boîte et travail,Envoyé,Archivé', 'Gmail : supprimé, il disparaît des résultats', r.subjects.join());
  await gh.move(r.e.list.find((e) => e.subject === 'Archivé').id, 'trash');
  r = await gh.search(art);
  ok(r.subjects.join() === 'Boîte et travail,Envoyé', 'Gmail : un message archivé peut être supprimé depuis les résultats', r.subjects.join());
  for (let i = 0; i < 2300; i++) gm.add(i % 2 ? 'INBOX' : ['INBOX', 'Travail'], { subject: 'Série ' + i, from: 'serie@exemple.test', text: 'x', date: hours(9000 - i) });
  const many = [];
  for (let position = 0; position < 3500; position += 250) { const p = await gh.search(gh.wide({ from: 'serie' }), { position, limit: 250 }); if (!p.subjects.length) break; many.push(...p.subjects); }
  ok(many.length === 2300 && new Set(many).size === 2300, 'Gmail : des milliers de résultats, chacun une seule fois', [many.length, new Set(many).size]);
  // Les catégories de Gmail (Principale, Promotions…) : la boîte de réception, triée par le serveur.
  gm.add('INBOX', { subject: 'Soldes', text: 'x', date: hours(0.5), category: 'promotions' });
  gm.add('INBOX', { subject: 'Ami ajouté', text: 'x', date: hours(0.6), category: 'social' });
  const cat = (c) => gh.page({ operator: 'AND', conditions: [{ inMailbox: gh.box('inbox').id }, { gmailCategory: c }] }, { collapse: false, limit: 300 });
  const subj = (p) => (p.e?.list || []).map((e) => e.subject);
  const [promo, social, primary] = [await cat('promotions'), await cat('social'), await cat('primary')], again = await cat('promotions');
  ok((await gh.session()).gmail === true && subj(promo).join() === 'Soldes' && subj(social).join() === 'Ami ajouté' && subj(primary).length > 10 && !subj(primary).some((s) => ['Soldes', 'Ami ajouté'].includes(s)) && subj(again).join() === 'Soldes',
    'Gmail : les catégories de la boîte de réception (Promotions, Réseaux sociaux, Principale)', [subj(promo), subj(social), subj(primary).length]);
  gm.add('INBOX', { subject: 'Nouvelle promo', text: 'x', date: hours(0.1), category: 'promotions' });
  ok(subj(await cat('promotions')).join() === 'Nouvelle promo,Soldes' && (await cat('inconnue')).q.error?.type === 'unsupportedFilter', '… un nouveau message y paraît ; une catégorie inconnue est refusée');

  // ===================================================================================================
  // Serveur capricieux : annonces au milieu d'une réponse, coupures, refus
  // ===================================================================================================
  const odd = await fauxImap({ boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash'], ['Junk', '\\Junk'], ['Autre']] });
  for (let i = 0; i < 12; i++) odd.add('INBOX', { subject: 'M' + i, text: 'Texte ' + i, date: hours(i + 1), flags: ['\\Seen'] });
  kids.push(spawn(process.execPath, [path.join(ROOT, 'scripts/dev/smtp-sink.mjs')], { env: { ...process.env, SINK_PORT: '18919', IMAP_TEST_PORT: String(odd.port) }, stdio: 'ignore' }));
  const o = await harfang(18914, odd, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '18919' }), home = { inMailbox: o.box('inbox').id };
  odd.noise = (b, send, what) => { if (what === 'FETCH') send('* 3 FETCH (FLAGS (\\Seen \\Flagged))\r\n'); };
  const calm = [await o.page(home), await o.page(home)];
  odd.noise = null;
  odd.add('INBOX', { subject: 'Nouveau', date: hours(0) });
  calm.push(await o.page(home));
  ok(calm.map((x) => x.e?.list?.length).join() === '12,12,13' && calm[2].e.list[0].subject === 'Nouveau', 'changement annoncé sans numéro au milieu d’une réponse : la liste n’en est pas troublée', calm.map((x) => x.q.error || x.e?.list?.length));
  let cut = true;
  odd.noise = (b, send, what, sock) => { if (what === 'FETCH' && cut) { cut = false; sock.destroy(); return false; } return true; };
  r = await o.jmap(['Email/get', { ids: [calm[0].e.list[4].id], properties: ['subject', 'bodyValues', 'textBody', 'htmlBody'], fetchTextBodyValues: true }, 'e']);
  odd.noise = null;
  ok(!cut && Object.values(r.e?.list?.[0]?.bodyValues || {})[0]?.value === 'Texte 4', 'connexion coupée au milieu d’une lecture : la même demande repart, sans erreur', r.e);
  // Le serveur ne répond plus : ses messages ne sont pas pour autant « introuvables ».
  odd.add('Autre', { subject: 'Bien là', date: hours(1) });
  odd.noise = (b, send, what, sock) => { sock.destroy(); return false; };
  odd.maxConn = 0;
  r = await o.raw(['Email/get', { ids: [`${o.box('Autre').id}.${odd.box('Autre').uv}.1`], properties: ['subject'] }, 'e']);
  odd.noise = null; odd.maxConn = 99;
  ok(r.status === 502 || r.methodResponses?.[0]?.[0] === 'error', 'serveur injoignable : c’est dit, au lieu de « message introuvable »', r);
  const draft = async (subject, ...list) => (await o.jmap(['Email/set', { create: { d: { mailboxIds: { [o.box('drafts').id]: true }, keywords: { $draft: true, $seen: true }, from: [{ email: 'demo@exemple.test' }], to: list.map((email) => ({ email })), subject, bodyValues: { t: { value: 'Texte' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's'])).s.created.d.id;
  const submit = async (id) => (await o.raw(['EmailSubmission/set', { create: { sub: { identityId: 'principale', emailId: id } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [o.box('sent').id]: true }, keywords: { $seen: true } } } }, 'x'])).methodResponses.map((x) => x[1]);
  const there = (box, subject) => odd.box(box).rows.filter((x) => x.msg.subject === subject);
  let [sub] = await submit(await draft('Refus partiel', 'ami@exemple.test', 'refuse@exemple.test'));
  const status = sub.created?.sub?.deliveryStatus || {};
  ok(Object.keys(status).join() === 'refuse@exemple.test' && status['refuse@exemple.test'].delivered === 'no' && /^550 5\.1\.1/.test(status['refuse@exemple.test'].smtpReply) && there('Sent', 'Refus partiel').length === 1 && there('INBOX', 'Refus partiel').length === 1, 'destinataire refusé parmi d’autres : l’envoi se fait, et le refus est rapporté', sub);
  [sub] = await submit(await draft('Refus total', 'refuse@exemple.test'));
  ok(sub.notCreated?.sub && there('Drafts', 'Refus total').length === 1 && !there('Sent', 'Refus total').length, 'tous refusés : rien n’est envoyé, le brouillon reste', sub);
  odd.refuse.add('+Sent');
  let follow;
  [sub, follow] = await submit(await draft('Sans copie', 'ami@exemple.test'));
  const kept = there('Sent', 'Sans copie');
  ok(sub.created?.sub && !follow.notUpdated && kept.length === 1 && !kept[0].msg.flags.has('\\Draft') && !there('Drafts', 'Sans copie').length, 'copie refusée : le brouillon lui-même rejoint les messages envoyés', { follow, kept: kept.map((x) => [...x.msg.flags]) });
  odd.refuse.add('>Sent');
  const stuck = await draft('Ni copie ni déplacement', 'ami@exemple.test');
  [sub, follow] = await submit(stuck);
  ok(sub.created?.sub && follow.notUpdated?.[stuck], 'ni copie ni déplacement : le message est parti, et l’absence de copie est dite', { sub, follow });
  odd.refuse.clear();
  r = await o.jmap(['Email/set', { create: { d: { mailboxIds: { [o.box('drafts').id]: true }, keywords: { $draft: true }, from: [{ email: 'demo@exemple.test' }], subject: 'Pièce', bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }], attachments: [{ blobId: 'udisparu', name: 'a.txt', type: 'text/plain' }] } } }, 's']);
  ok(r.s.notCreated?.d?.type === 'blobNotFound' && r.s.notCreated.d.notFound?.join() === 'udisparu', 'pièce qui n’existe plus : refus nommé, avec la pièce en cause', r.s);

  // ===================================================================================================
  // Service sans LIST-STATUS ni CONDSTORE (Outlook, Microsoft 365) : chaque dossier se compte à part
  // ===================================================================================================
  const slow = await fauxImap({ boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash'], ['Junk', '\\Junk'], ['Vrac'], ...Array.from({ length: 90 }, (_, i) => ['Classeur ' + i])] });
  for (let i = 0; i < 20; i++) slow.add('INBOX', { subject: 'M' + i, text: 'Texte ' + i, date: hours(i + 1) });
  for (let i = 0; i < 2600; i++) slow.add('Vrac', { subject: 'V' + i, text: 'x', date: hours(3000 - i) });
  slow.add('Classeur 89', { subject: 'Perle', text: 'Une aiguille.', date: hours(2) });
  slow.lag = 60;
  const contacts = http.createServer(async (req, res) => { await sleep(2500); res.writeHead(207, { 'Content-Type': 'application/xml' }); res.end('<d:multistatus xmlns:d="DAV:"></d:multistatus>'); });
  await new Promise((r) => contacts.listen(0, '127.0.0.1', r));
  const davUrl = `http://127.0.0.1:${contacts.address().port}/`;
  const ms = await harfang(18916, slow, { CARDDAV_URL: davUrl, CALDAV_URL: davUrl });
  const boxes = async () => { const t = Date.now(), l = (await ms.jmap(['Mailbox/get', {}, 'm'])).m.list; return { ms: Date.now() - t, of: (n) => l.find((b) => b.name === n) }; };
  const heard = ms.listen();
  let l = await boxes();
  ok(l.ms < 1500 && l.of('INBOX').totalEmails === 20, 'cent dossiers à compter un à un : la liste n’attend que la boîte de réception', l.ms + ' ms');
  const opened = Date.now();
  await ms.page({ inMailbox: ms.box('Vrac').id });
  r = await ms.search(ms.wide({ text: 'aiguille' }));
  ok(r.subjects.join() === 'Perle', 'une recherche n’oublie pas un dossier qu’on n’a pas encore compté', r.subjects);
  for (let i = 0; i < 60 && !(await boxes()).of('Classeur 89').totalEmails; i++) await sleep(300);
  l = await boxes();
  ok(l.of('Classeur 89').totalEmails === 1 && l.of('Classeur 89').unreadEmails === 1 && l.of('Vrac').unreadEmails === 2600 && l.ms < 1500, 'les comptes arrivent peu à peu', [l.of('Classeur 89'), l.of('Vrac')].map((b) => [b.totalEmails, b.unreadEmails]));
  ok(heard.n >= 1, '… et l’interface l’apprend par le flux en direct', String(heard.n));
  await sleep(600);
  const asked = slow.count('STATUS');
  await boxes(); await boxes();
  ok(slow.count('STATUS') - asked <= 8, 'une actualisation ne recompte pas tout', String(slow.count('STATUS') - asked));
  await ms.jmap(['Email/set', { update: { [r.e.list[0].id]: { 'keywords/$seen': true } } }, 'u']);
  ok((await boxes()).of('Classeur 89').unreadEmails === 0, 'un dossier où l’on vient d’agir est recompté tout de suite');
  slow.add('Classeur 7', { subject: 'Arrivé entre-temps', date: new Date() });
  const gone = (await ms.jmap(['Mailbox/set', { destroy: [l.of('Classeur 7').id] }, 'd'])).d;
  ok(gone.notDestroyed?.[l.of('Classeur 7').id]?.type === 'mailboxHasEmail', 'un dossier qui vient de recevoir un message n’est pas supprimé comme s’il était vide', gone);

  // ----- contacts lents -----
  const card = ms.jmap(['ContactCard/query', {}, 'q']);
  await sleep(200);
  t0 = Date.now();
  const during2 = await ms.page({ inMailbox: ms.box('inbox').id });
  ok(Date.now() - t0 < 1200 && during2.e.list.length === 20, 'des contacts lents à venir ne retiennent pas le courriel', `${Date.now() - t0} ms`);
  r = await card;
  ok(!r.q.error && r.q.total === 0, '… et finissent par arriver', r.q);

  // ----- drapeaux changés ailleurs, dans un gros dossier -----
  await sleep(Math.max(0, 21500 - (Date.now() - opened)));
  const vrac = slow.box('Vrac').rows;
  vrac.at(-3).msg.flags.add('\\Seen');
  slow.log.length = 0;
  r = await ms.page({ inMailbox: ms.box('Vrac').id });
  const reread = slow.log.filter((x) => x.cmd === 'FETCH').map((x) => x.text.split(' ')[2]);
  ok(reread.join() === '1:*' && r.e.list.find((e) => e.subject === 'V2597').keywords.$seen, 'sans CONDSTORE : drapeaux changés ailleurs, relus', reread);
  await sleep(20500);
  vrac.at(-4).msg.flags.add('\\Seen'); slow.box('Vrac').rows = vrac.filter((x) => x !== vrac.at(-5));
  slow.log.length = 0;
  r = await ms.page({ inMailbox: ms.box('Vrac').id });
  const near = slow.log.filter((x) => x.cmd === 'FETCH').map((x) => x.text.split(' ')[2]);
  ok(near.join() === '601:*' && r.e.list.find((e) => e.subject === 'V2596').keywords.$seen && !r.e.list.some((e) => e.subject === 'V2595') && r.q.total === 2599, '… puis seulement ceux des messages récents, sans en perdre', [near, r.q.total]);
  heard.close();
  contacts.close();

  {
    // ===================================================================================================
    // Boîtes partagées : les dossiers d'autres personnes (« info@… ») et les dossiers publics
    // ===================================================================================================
    const sh = await fauxImap({ other: 'Autres/', shared: 'Partage/', boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash'],
      ['Autres/info@exemple.test/INBOX'], ['Autres/info@exemple.test/Sent'], ['Autres/info@exemple.test/Trash'], ['Autres/info@exemple.test/Clients'], ['Autres/info@exemple.test/Clients/Québec'], ['Partage/Factures'], ['Partage/Factures/2026']] });
    sh.add('Autres/info@exemple.test/INBOX', { subject: 'Demande de soumission', from: 'client@ailleurs.test', to: 'info@exemple.test', date: hours(2) });
    kids.push(spawn(process.execPath, [path.join(ROOT, 'scripts/dev/smtp-sink.mjs')], { env: { ...process.env, SINK_PORT: '18923', IMAP_TEST_PORT: String(sh.port) }, stdio: 'ignore' }));
    const ps = await harfang(18922, sh, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '18923' });
    r = await ps.jmap(['Mailbox/get', {}, 'm'], ['Identity/get', {}, 'i']);
    const every = r.m.list, byId = Object.fromEntries(every.map((b) => [b.id, b])), theirs = every.filter((b) => b.shared), ours = every.filter((b) => !b.shared), ids = r.i.list;
    const shape = theirs.map((b) => `${b.shared}|${b.name}|${b.sharedRole || ''}|${byId[b.parentId]?.name || ''}`).sort();
    ok(ours.map((b) => b.role).sort().join() === 'drafts,inbox,sent,trash' && !theirs.some((b) => b.role)
      && JSON.stringify(shape) === JSON.stringify(['Partage|2026||Factures', 'Partage|Factures||', 'info@exemple.test|Clients||', 'info@exemple.test|INBOX|inbox|', 'info@exemple.test|Québec||Clients', 'info@exemple.test|Sent|sent|', 'info@exemple.test|Trash|trash|']),
      'boîtes partagées : leurs dossiers à part, chacune avec sa boîte de réception, ses envoyés et sa corbeille ; les vôtres gardent leurs rôles', shape);
    ok(ids.map((x) => x.email + (x.shared ? ' (partagée)' : '')).join() === 'demo@exemple.test,info@exemple.test (partagée)' && theirs.find((b) => b.sharedRole === 'inbox')?.myRights?.mayDelete === false,
      '… une boîte partagée qui porte une adresse devient une identité d’envoi (un dossier public, non) ; sa boîte de réception ne se supprime pas', ids);
    const theirBox = (role) => theirs.find((b) => b.shared === 'info@exemple.test' && b.sharedRole === role);
    const found = await ps.page({ inMailbox: theirBox('inbox').id }), first = found.e?.list?.[0];
    await ps.jmap(['Email/set', { update: { [first.id]: { mailboxIds: { [theirBox('trash').id]: true } } } }, 's']);
    ok(first?.subject === 'Demande de soumission' && sh.box('Autres/info@exemple.test/Trash').rows.length === 1 && !sh.box('Autres/info@exemple.test/INBOX').rows.length && !sh.box('Trash').rows.length,
      '… on y lit et on y range comme ailleurs : ce qu’on y supprime va à sa corbeille, pas à la vôtre', first);
    const made = (await ps.jmap(['Email/set', { create: { d: { mailboxIds: { [ours.find((b) => b.role === 'drafts').id]: true }, keywords: { $draft: true, $seen: true }, from: [{ email: 'info@exemple.test' }], to: [{ email: 'client@ailleurs.test' }], subject: 'Votre soumission', bodyValues: { t: { value: 'Bonjour' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's'])).s?.created?.d?.id;
    r = await ps.raw(['EmailSubmission/set', { create: { sub: { identityId: ids.find((x) => x.shared)?.id, emailId: made } }, onSuccessUpdateEmail: { '#sub': { mailboxIds: { [theirBox('sent').id]: true }, keywords: { $seen: true } } } }, 'x']);
    ok(!!made && !!r.methodResponses?.[0]?.[1]?.created?.sub && sh.box('Autres/info@exemple.test/Sent').rows.length === 1 && !sh.box('Sent').rows.length && !sh.box('Drafts').rows.length,
      '… et l’on écrit en son nom : la copie va à ses éléments envoyés', r.methodResponses);
    r = await ps.raw(['Identity/set', { update: { [ids.find((x) => x.shared).id]: { name: 'Pirate' } } }, 'x']);
    ok(r.methodResponses?.[0]?.[1]?.notUpdated && (await ps.jmap(['Identity/get', {}, 'i'])).i.list[0].email === 'demo@exemple.test', '… son identité ne se modifie pas, et ne remplace jamais la vôtre', r.methodResponses);
  }
} catch (e) { failed++; console.error('ERREUR', e); }
console.log(`${passed} réussis, ${failed} échoués`);
kids.forEach((k) => k.kill());
process.exit(failed ? 1 : 0);

// Lire, chercher, trier : avertissements, réponses aux invitations, mots surlignés, sélection de tout un dossier, lecteur d'écran,
// textes clairs, rappels d'agenda. Suite de scripts/ui-reseau.mjs.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import fs from 'node:fs';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, chromeOnly, step: raw, crash, finish } = await pilot(9346);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const make = async (o, box = 'm-inbox', keywords = {}) => (await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { [box]: true }, keywords, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [{ email: 'demo@exemple.test' }], ...o } } }, 's']]))[0][1].created.n.id;
  const html = (h) => ({ bodyValues: { h: { value: h } }, htmlBody: [{ partId: 'h', type: 'text/html' }] });
  const text = (t) => ({ bodyValues: { t: { value: t } }, textBody: [{ partId: 't', type: 'text/plain' }] });
  const refresh = () => $('.top-actions .ibtn').click();
  const show = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && $('.msg-actions .ibtn')); await wait(400); };
  const receive = async (subject, o) => { await make({ subject, ...o }); refresh(); await show(subject); };
  const alert1 = () => ($('.banner.is-alert')?.textContent || '').replace(/\u00a0/g, ' ');
  const search = async (q) => { const i = $('.search input'); i.value = q; i.form.requestSubmit(); await wait(700); await until(() => $('.rows')?.getAttribute('aria-busy') === 'false'); };
  const option = async (key, value) => { const ui = await module('ui.js'); ui.prefs[key] = value; ui.savePrefs(); };
  const folder = (re) => $$('.folder').find((f) => re.test(f.querySelector('.folder-name').textContent));
  const open = async (re) => { folder(re).click(); await until(() => re.test($('.lh-top h1').textContent) && $('.rows').getAttribute('aria-busy') === 'false' && (rows() > 0 || $('.rows .empty'))); await wait(200); };
  const ics = async (data, type = 'text/calendar') => (await fetch('/api/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': type }, body: data }).then((r) => r.json())).blobId;
  const invite = async (subject, lines, o = {}) => { const blobId = await ics(['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\\r\\n')); await receive(subject, { ...text('Invitation'), attachments: [{ blobId, name: 'invite.ics', type: 'text/calendar', size: 300, disposition: 'attachment' }], ...o }); await until(() => $('.invite-main')); await wait(300); };
`;
const step = (label, body) => raw(label, body, MORE);
const J = JSON.stringify;

try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18898', MOCK_LANG: 'fr', MOCK_CONTROL: '1', MOCK_MANY: '1' });
  start('server.js', { PORT: '18897', JMAP_URL: 'http://127.0.0.1:18898', IMAP_HOST: '', DATA_DIR: tmp('harfang-lecture-'), LOG_LEVEL: 'off' });
  await up(18898); await up(18897);
  const A = 'http://127.0.0.1:18897';
  await browser.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Toronto' });
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.open(A + '/', 2500);
  let r;
  await step('début', `await until(() => rows() > 3);`);

  // =====================================================================================================
  // Avertissements
  // =====================================================================================================
  const { authOf, houseOf, oddLinks } = await import('../public/alerts.js');
  ok(houseOf('courriel.banque.qc.ca') === 'banque.qc.ca' && houseOf('a.b.exemple.com') === 'exemple.com' && houseOf('x.co.uk') === 'x.co.uk' && houseOf('203.0.113.9') === '203.0.113.9', 'domaine d’une maison');
  const AR = (x) => authOf([` mx.exemple.test; ${x}`, ' ailleurs.test; dmarc=pass']);
  ok(AR('dmarc=pass (p=none) header.from=x.test') === 'pass' && AR('spf=pass; dkim=none (no signature; none); dmarc=fail (p=reject dis=none) header.from=x.test') === 'fail' && AR('spf=softfail; dkim=fail') === 'fail' && AR('spf=fail; dkim=pass') === '' && AR('arc=pass; dmarc=fail') === '' && AR('spf=pass smtp.mailfrom=x') === '' && authOf([]) === '' && authOf(null) === '' && authOf(['spf=fail (sender IP is 1.2.3.4) smtp.mailfrom=x.test; dkim=none (message not signed) header.d=none;dmarc=fail action=none header.from=x.test;compauth=fail reason=000']) === 'fail', 'authentification : ce que le serveur en dit, et rien de plus');
  ok(authOf([' mx.exemple.test; none', ' mx.exemple.test; dmarc=fail', ' pirate.test; dmarc=pass']) === 'fail', '… seules les notes du serveur qui a reçu le message comptent');
  r = await step('alertes', `
    await receive('Votre compte', html('<p>Bonjour</p><a href="https://connexion.pirate.test/banque">https://www.banque.test/compte</a> <a href="https://www.banque.test@pirate.test/">ici</a> <a href="https://exemple.test/x">lisez ceci</a> <a href="https://c.exemple.test/r">www.exemple.test</a>')); const a = alert1();
    await wait(200); const b = $$('.banner.is-alert .linkbtn').map((x) => x.textContent); byText('.banner.is-alert .linkbtn', 'Masquer').click(); await wait(400); const cache = !!$('.banner.is-alert');
    await receive('Infolettre', { from: [{ name: 'Boutique', email: 'nouvelles@boutique.test' }], ...html('<a href="https://clic.compteur.test/1">www.boutique.test</a> <a href="https://u1.ct.sendgrid.net/ls">www.partenaire.test</a> <a href="https://x.test/facture.pdf">facture.pdf</a> <a href="mailto:a@b.test">a@b.test</a>') }); const c = alert1();
    await receive('De Maude, vraiment ?', { from: [{ name: 'Maude Gagnon', email: 'maude.gagnon@pirate.test' }], ...text('Bonjour') }); const d = alert1();
    await receive('Maude ordinaire', { from: [{ name: 'Maude Gagnon', email: 'maude@exemple.test' }], ...text('Bonjour') }); const e = alert1();
    return { a, b, cache, c, d, e };`);
  ok(/« www\.banque\.test », mais mène à « connexion\.pirate\.test »/.test(r?.a || '') && /mène à « pirate\.test »/.test(r.a) && !/exemple\.test/.test(r.a), 'un lien qui mène ailleurs qu’il ne le dit : on le dit', r?.a);
  ok(r?.b.some((x) => /hameçonnage/.test(x)) && !r.cache, '… avec de quoi le signaler, ou masquer l’avertissement', r);
  ok(r?.c === '', '… mais pas pour une infolettre ordinaire', r?.c);
  ok(/Maude Gagnon » vous écrit d’ordinaire depuis maude@exemple\.test/.test(r?.d || '') && r.e === '', 'un proche qui écrit d’une autre adresse : on le dit', [r?.d, r?.e]);
  r = await step('authentification', `await make({ subject: 'Non authentifié', from: [{ name: 'Banque', email: 'info@banque.test' }], ...text('Bonjour'), 'header:Authentication-Results': 'mx.exemple.test; spf=fail; dmarc=fail (p=reject)' }); await make({ subject: 'Authentifié', from: [{ name: 'Banque', email: 'info@banque.test' }], ...text('Bonjour'), 'header:Authentication-Results': 'mx.exemple.test; dmarc=pass' }); refresh(); await show('Non authentifié'); const a = alert1(); await show('Authentifié'); return [a, alert1()];`);
  ok(/n’a pas pu confirmer que ce message vient bien de « banque\.test »/.test(r?.[0] || '') && r[1] === '', 'expéditeur non authentifié : on le dit ; authentifié : rien', r);
  r = await step('fausses alertes', `await receive('Rien d’étonnant', { from: [{ name: 'Boutique', email: 'info@boutique.test' }], ...html('<a href="https://docs.autre.test/a">Jean D. Tremblay</a> <a href="https://docs.autre.test/b">package.json</a> <a href="https://docs.autre.test/c">Voir p.ex. ceci</a> <a href="https://www.google.com/url?q=https%3A%2F%2Fwww.partenaire.test%2Fx&sa=D">www.partenaire.test</a> <a href="https://docs.autre.test/d">St.Laurent</a>') }); const a = alert1();
    await make({ subject: 'Petite liste', from: [{ name: 'Liste', email: 'liste@petite.test' }], ...text('x'), 'header:Authentication-Results': 'mx.exemple.test; dkim=pass header.d=liste.test; spf=fail; dmarc=fail (p=none dis=none) header.from=petite.test' }); refresh(); await show('Petite liste'); const b = alert1();
    const app = await module('app.js'); app.remember([{ name: 'Service à la clientèle', email: 'service@connue.test' }, { name: 'Jeanne Côté', email: 'jeanne@connue.test' }]); await receive('D’un service', { from: [{ name: 'Service à la clientèle', email: 'aide@autre.test' }], ...text('x') }); const c = alert1(); await receive('De Jeanne, vraiment ?', { from: [{ name: 'Jeanne Côté', email: 'jeanne@pirate.test' }], ...text('x') }); return [a, b, c, alert1()];`);
  ok(r && r[0] === '' && r[1] === '' && r[2] === '' && /Jeanne Côté » vous écrit d’ordinaire/.test(r[3]), 'rien à dire d’un nom propre, d’un fichier, d’une redirection connue, d’une liste de diffusion, du nom d’un service', r);
  r = await step('ne plus avertir', `await show('De Maude, vraiment ?'); $$('.banner.is-alert .linkbtn').find((x) => x.textContent === 'Ne plus avertir pour maude.gagnon@pirate.test').click(); await wait(400); const a = [alert1(), toasts()]; clearToasts(); await receive('Maude encore', { from: [{ name: 'Maude Gagnon', email: 'Maude.Gagnon@pirate.test' }], ...text('x') }); a.push(alert1()); await receive('Maude usurpée', { from: [{ name: 'Maude Gagnon', email: 'maude.gagnon@pirate.test' }], ...text('x'), 'header:Authentication-Results': 'mx.exemple.test; dmarc=fail (p=reject)' }); a.push(alert1());
    $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Lecture').click(); await wait(300); const bloc = byText('.setting.col', 'Expéditeurs sans avertissement'), l = [...bloc.querySelectorAll('.item-name')].map((x) => x.textContent); bloc.querySelector('.item .ibtn').click(); await wait(300); const vide = bloc.textContent; await closeAll(); await wait(300); await show('Maude ordinaire'); await show('Maude encore'); return { a, l, vide, revient: alert1() };`);
  ok(r?.a[0] === '' && /Plus d’avertissement pour maude/.test(r.a[1]) && r.a[2] === '' && /n’a pas pu confirmer/.test(r.a[3]) && r.l.join() === 'maude.gagnon@pirate.test' && /Liste vide/.test(r.vide) && /vous écrit d’ordinaire/.test(r.revient), '« Ne plus avertir » vaut pour l’expéditeur, sauf s’il n’est plus authentifié, et se change dans les réglages', r);
  await browser.open(A + '/', 2500);
  r = await step('masqué', `await until(() => rows() > 3); await show('Votre compte'); const a = alert1(); await show('De Jeanne, vraiment ?'); return [a, alert1()];`);
  ok(r?.[0] === '' && r[1], '« Masquer » : masqué pour de bon, sur cet appareil', r);

  // =====================================================================================================
  // Messages qu'on ne peut pas montrer en entier
  // =====================================================================================================
  r = await step('formes', `const blob = await ics('x', 'application/octet-stream'), part = (type, name, o = {}) => ({ blobId: blob, name, type, size: 1, disposition: 'attachment', ...o });
    const lu = async (subject, o) => { await receive(subject, o); await wait(250); return [$$('.msg-note').map((x) => x.textContent).join('|'), ($('.reader .banner')?.textContent || '').replace(/\\u00a0/g, ' '), $$('.atts .att-name').map((x) => x.textContent).join()]; };
    const a = await lu('Message signé', { ...text('Bonjour'), attachments: [part('application/pkcs7-signature', 'smime.p7s')] });
    const b = await lu('Message chiffré PGP', { ...html('<p></p>'), attachments: [part('application/pgp-encrypted', 'version.txt'), part('application/octet-stream', 'encrypted.asc')] });
    const c = await lu('Message chiffré SMIME', { ...html('<p></p>'), attachments: [part('application/pkcs7-mime', 'smime.p7m')] });
    const d = await lu('Message vide', { ...html('<html><head><style>p{margin:0}</style></head><body><p>&nbsp;</p></body></html>'), attachments: [part('application/pdf', 'seul.pdf')] });
    const e = await lu('Message AMP', { ...html('<p>Version ordinaire</p>'), attachments: [part('text/x-amp-html', null, { disposition: null })] });
    const f = await lu('Image seule', html('<img src="https://images.exemple.test/x.png">')); return { a, b, c, d, e, f };`);
  ok(/^Message signé \(S\/MIME\)/.test(r?.a[0] || '') && r.a[2] === '' && r.e.join('') === '' && r.f[0] === '', 'message signé : dit en un mot, sans pièce jointe ; version AMP : ignorée', r);
  ok(/chiffré \(PGP\).*« encrypted\.asc »/.test(r?.b[1] || '') && r.b[2] === 'encrypted.asc' && /S\/MIME.*« smime\.p7m »/.test(r.c[1]) && r.c[2] === 'smime.p7m' && r.d[0] === 'Ce message n’a pas de texte.' && r.d[2] === 'seul.pdf', 'message chiffré, message sans texte : on le dit, et où est le contenu', r);
  r = await step('texte d’un autre genre', `const blobId = await ics('# Titre été', 'text/plain'), id = await make({ subject: 'En markdown', ...text('x') }), real = window.fetch; window.fetch = async (u, o) => { const r = await real(u, o); if (!/Email.get/.test(o?.body || '') || !/bodyValues/.test(o.body)) return r; const j = await r.json(); for (const m of j.methodResponses) for (const x of m[1].list || []) if (x.id === id) Object.assign(x, { textBody: [], htmlBody: [], bodyValues: {}, attachments: [{ partId: '1', blobId, type: 'text/markdown', name: null, size: 12, disposition: null, charset: 'utf-8' }] }); return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
    refresh(); await show('En markdown'); await until(() => /Titre été/.test($('.reader iframe')?.contentDocument?.body?.textContent || ''), 6000); const out = [$('.reader iframe').contentDocument.body.textContent.trim(), $$('.atts .att').length, $$('.msg-note').length]; window.fetch = real; return out;`);
  ok(r?.[0] === '# Titre été' && r[1] === 0 && r[2] === 0, 'un texte d’un autre genre (Markdown…) se lit tel quel', r);

  // =====================================================================================================
  // Invitations
  // =====================================================================================================
  const EV = (method, more = []) => ['METHOD:' + method, 'BEGIN:VTIMEZONE', 'TZID:Est', 'BEGIN:STANDARD', 'DTSTART:19701101T020000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'END:STANDARD', 'END:VTIMEZONE', 'BEGIN:VEVENT', 'UID:atelier-7@x.test', 'SEQUENCE:2', 'SUMMARY:Atelier d’été\\, 2e partie', 'DTSTART;TZID=Est:20261210T140000', 'DTEND;TZID=Est:20261210T150000', 'LOCATION:Salle B', 'ORGANIZER;CN="Léa Fortin":mailto:lea@exemple.test', 'ATTENDEE;CN=Camille;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:demo@exemple.test', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:autre@x.test', 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'END:VALARM', ...more, 'END:VEVENT'];
  r = await step('invitation', `clearToasts(); await invite('Invitation à répondre', ${J(EV('REQUEST'))}, { messageId: ['inv7@x.test'], from: [{ name: 'Léa Fortin', email: 'lea@exemple.test' }] }); const boutons = $$('.invite-acts .btn').map((b) => b.textContent);
    $('.invite-acts [data-k=accepted]').click(); await until(() => /Réponse envoyée/.test(toasts()), 9000); await wait(900); const dit = $('.invite-said').textContent, presse = $('.invite-acts [data-k=accepted]').getAttribute('aria-pressed');
    const sent = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-sent', subject: 'Accepté' } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'to', 'from', 'attachments', 'inReplyTo'] }, 'e']]))[1][1].list[0];
    const cal = await fetch('/api/blob/' + sent.attachments[0].blobId + '/r.ics?type=text/plain').then((x) => x.text());
    const ev = (await jm([['CalendarEvent/query', { accountId: 'a1', filter: {} }, 'q'], ['CalendarEvent/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'CalendarEvent/query', path: '/ids' } }, 'e']]))[1][1].list.filter((x) => /Atelier/.test(x.title)).length;
    const drafts = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts', subject: 'Accepté' } }, 'q']]))[0][1].ids.length;
    return { boutons, dit, presse, objet: sent.subject, a: sent.to[0].email, type: sent.attachments[0].name, refs: sent.inReplyTo, cal, ev, drafts };`);
  ok(r?.boutons.join() === 'Accepter,Peut-être,Refuser,Ajouter à l’agenda' && /Vous avez accepté/.test(r.dit) && r.presse === 'true', 'une invitation : accepter, peut-être, refuser', r);
  ok(/^Accepté : Atelier d’été, 2e partie$/.test(r?.objet || '') && r.a === 'lea@exemple.test' && /method=REPLY/.test(r.type) && r.refs?.[0] === 'inv7@x.test' && r.drafts === 0, '… la réponse part à l’organisateur, comme réponse d’agenda', r);
  const cal = (r?.cal || '').replace(/\r\n[ \t]/g, '');
  ok(/METHOD:REPLY/.test(cal) && /UID:atelier-7@x\.test/.test(cal) && /SEQUENCE:2/.test(cal) && /ATTENDEE;CN="[^"]*";PARTSTAT=ACCEPTED:mailto:demo@exemple\.test/.test(cal) && !/autre@x\.test/.test(cal) && /ORGANIZER;CN="Léa Fortin":mailto:lea@exemple\.test/.test(cal) && /TZID:Est/.test(cal) && !/VALARM/.test(cal) && /DTSTAMP:\d{8}T\d{6}Z/.test(cal), '… avec ce que la norme demande, et rien d’autre', cal);
  ok(r?.ev === 1, '… et l’événement entre dans l’agenda', r?.ev);
  r = await step('changer d’avis', `clearToasts(); $('.invite-acts [data-k=declined]').click(); await until(() => /Réponse envoyée/.test(toasts()), 9000); await wait(900); const ev = (await jm([['CalendarEvent/query', { accountId: 'a1', filter: {} }, 'q'], ['CalendarEvent/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'CalendarEvent/query', path: '/ids' } }, 'e']]))[1][1].list.filter((x) => /Atelier/.test(x.title)).length; await show('Maude ordinaire'); await show('Invitation à répondre'); await until(() => $('.invite-said')?.textContent); return { ev, dit: $('.invite-said').textContent };`);
  const { inviteOf } = await import('../public/rsvp.js');
  ok(['a@x.test, b@y.test', 'a@x.test> , <b@y.test', 'a@x', 'a b@x.test', ''].every((x) => inviteOf(`BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:1\r\nORGANIZER:mailto:${x}\r\nEND:VEVENT\r\nEND:VCALENDAR`).organizer === null), '… une invitation fabriquée ne fait pas écrire à plusieurs');
  ok(r?.ev === 0 && /décliné/.test(r.dit || ''), '… changer d’avis le retire ; la réponse donnée se retrouve en rouvrant', r);
  r = await step('réponses reçues', `await invite('Accepté : Atelier', ${J(['METHOD:REPLY', 'BEGIN:VEVENT', 'UID:y@x.test', 'SUMMARY:Atelier', 'DTSTART:20261210T140000Z', 'DTEND:20261210T150000Z', 'ORGANIZER:mailto:demo@exemple.test', 'ATTENDEE;CN=Olivier Roy;PARTSTAT=DECLINED:mailto:olivier@exemple.test', 'END:VEVENT'])}); const a = [$('.invite-main').textContent, $$('.invite-acts .btn').length];
    await invite('Annulé : Atelier', ${J(EV('CANCEL'))}); return { a, b: [$('.invite-main strong').textContent, $$('.invite-acts .btn').map((x) => x.textContent).join()] };`);
  ok(/Olivier Roy a décliné/.test(r?.a[0] || '') && r.a[1] === 0 && /^Annulé/.test(r.b[0]) && /Retirer de l’agenda/.test(r.b[1]), 'réponse reçue, annulation : lues comme telles', r);

  // =====================================================================================================
  // Mots cherchés
  // =====================================================================================================
  const { pieces, termsOf } = await import('../public/find.js');
  const hit = (t, q) => pieces(t, termsOf([q])).map(([x, h]) => (h ? `[${x}]` : x)).join('');
  ok(hit('Réunion à l’ÉTÉ, œuvre', 'ete oeuvre') === 'Réunion à l’[ÉTÉ], [œuvre]' && hit('un "deux mots" ici', '"deux mots"') === 'un "[deux mots]" ici' && hit('abc', 'z') === 'abc' && hit('aaa', 'aa') === '[aa]a', 'mots retrouvés sans égard aux accents ni aux majuscules', [hit('Réunion à l’ÉTÉ, œuvre', 'ete oeuvre'), hit('aaa', 'aa')]);
  r = await step('surlignage', `await make({ subject: 'Rendez-vous d’été', ...html('<p>Voici le calendrier d’<b>ÉTÉ</b> de la coopérative.</p>') }); refresh(); await until(() => row('Rendez-vous d’été')); await search('été'); const marks = $$('.rows mark').map((m) => m.textContent); await show('Rendez-vous d’été'); await wait(400); const w = $('.reader iframe.mailframe').contentWindow, doc = w.document; const out = { marks, n: w.CSS.highlights.get('harfang-cherche')?.size || 0, corps: doc.body.innerHTML }; await search(''); await until(() => rows() > 5); out.reste = w.CSS.highlights.get('harfang-cherche')?.size || 0; await show('Rendez-vous d’été'); out.sans = $('.reader iframe.mailframe').contentWindow.CSS.highlights.get('harfang-cherche')?.size || 0; out.marks2 = $$('.rows mark').length; return out;`);
  ok(r?.marks.some((x) => x === 'été') && r.n >= 1 && r.corps.includes('d’<b>ÉTÉ</b> de la coopérative') && !/<mark/.test(r.corps), 'mots cherchés : surlignés dans la liste et dans le message, dont rien n’est changé', r);
  ok(r?.sans === 0 && r.reste === 0 && r.marks2 === 0, '… la recherche finie, plus rien n’est surligné', r);

  // =====================================================================================================
  // Tout un dossier
  // =====================================================================================================
  r = await step('tout sélectionner', `await open(/Projets/); for (let i = 0; i < 70; i += 10) await jm([['Email/set', { accountId: 'a1', create: Object.fromEntries(Array.from({ length: 10 }, (_, k) => ['n' + k, { mailboxIds: { 'm-proj': true }, keywords: {}, from: [{ name: 'Série', email: 's@x.test' }], to: [], subject: 'Série ' + (i + k), ...text('x') }])) }, 's']]); refresh(); await until(() => Number($('.lh-count')?.textContent) >= 70); const total = Number($('.lh-count').textContent); $('.lh-top .check').click(); await wait(300); const dit = $('.lh-note.is-whole')?.textContent, n = $$('.row.is-checked').length; $('.lh-note.is-whole .linkbtn').click(); await wait(300); const dit2 = $('.lh-note.is-whole')?.textContent, panneau = $('.reader .big')?.textContent, epingler = $('.cmd[data-k=pin]')?.disabled;
    await make({ subject: 'Arrivé après', ...text('x') }, 'm-proj'); refresh(); await until(() => row('Arrivé après')); await wait(400); const apres = { coche: row('Arrivé après').classList.contains('is-checked'), dit: $('.lh-note.is-whole')?.textContent, n: $$('.row.is-checked').length, panneau: $('.reader .big')?.textContent };
    $('.cmd[data-k=archive]').click(); const d = await until(() => dlg(), 4000), titre = d?.textContent; d.querySelector('.btn.primary').click(); await until(() => /déplacés vers/.test(toasts()), 15000); await wait(800); const vide = rows() === 1 && !!row('Arrivé après'), avis = toasts();
    const archive = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-archive', subject: 'Série' } }, 'q']]))[0][1].total; $$('.toast').find((x) => /déplacés/.test(x.textContent)).querySelector('.linkbtn').click(); await until(() => Number($('.lh-count')?.textContent) >= total, 15000); const revenus = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-proj', subject: 'Série' } }, 'q']]))[0][1].total; return { total, dit, n, dit2, panneau, epingler, titre, vide, avis, archive, revenus, apres };`);
  ok(r?.n < r?.total && /Sélectionner les 7/.test(r.dit || '') && /y compris ceux qui ne sont pas affichés/.test(r.dit2 || '') && r.panneau?.startsWith(String(r.total)) && r.epingler, '« Tout sélectionner » : d’abord ce qui est affiché, puis tout le dossier, si on le veut', r);
  ok(new RegExp(`Déplacer ${r?.total} éléments`).test(r?.titre || '') && r.vide && r.archive === 70 && r.revenus === 70, '… l’action porte sur tous, après confirmation, et s’annule', r);
  ok(r?.apres && !r.apres.coche && r.apres.dit === r.dit2 && r.apres.n >= r.n - 1 && r.apres.panneau === r.panneau, '… un message arrivé après la sélection n’en fait pas partie', r);
  r = await step('tout marquer, supprimer', `clearToasts(); $('.lh-top .check').click(); await wait(250); $('.lh-note.is-whole .linkbtn').click(); await wait(250); $('.cmd[data-f="cmd:read"]').click(); (await until(() => dlg(), 4000)).querySelector('.btn.primary').click(); await until(() => /messages modifiés/.test(toasts()), 15000); const nonLus = (await jm([['Email/query', { accountId: 'a1', filter: { operator: 'AND', conditions: [{ inMailbox: 'm-proj' }, { notKeyword: '$seen' }] } }, 'q']]))[0][1].total; await wait(600); $('.lh-top .check').click(); await wait(250); $$('.rows .row-check')[0].click(); await wait(250); return { nonLus, entier: !!$('.lh-note.is-whole'), n: $$('.row.is-checked').length };`);
  ok(r?.nonLus === 0 && !r.entier && r.n > 10, '… et toucher une ligne revient à la sélection affichée', r);
  await step('fin sélection', `$('.reader .empty-actions .btn:last-child')?.click(); await open(/réception/); clearToasts();`);

  // =====================================================================================================
  // Avis de non-remise : dits en clair ; « Corriger et renvoyer » reprend le message parti
  // =====================================================================================================
  const DSN = (lines) => `await ics([${lines.map((l) => J(l)).join(', ')}, ''].join('\\r\\n'), 'message/delivery-status')`;
  r = await step('avis de non-remise', `
    await make({ subject: 'Souper vendredi', from: [{ email: 'demo@exemple.test' }], to: [{ name: 'Marie', email: 'marie.tremblay@exemple.ca' }, { email: 'luc@exemple.ca' }], messageId: ['souper-1@exemple.test'], ...text('On se voit à 18 h ?') }, 'm-sent', { $seen: true });
    const ds = ${DSN(['Reporting-MTA: dns; mx.exemple.test', '', 'Final-Recipient: rfc822; marie.tremblay@exemple.ca', 'Action: failed', 'Status: 5.1.1', 'Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does not exist. Please try', ' 550-5.1.1 double-checking the address.'])};
    const hd = await ics(['From: demo@exemple.test', 'To: marie.tremblay@exemple.ca, luc@exemple.ca', 'Subject: Souper vendredi', 'Message-ID: <souper-1@exemple.test>', '', ''].join('\\r\\n'), 'text/rfc822-headers');
    await receive('Undelivered Mail Returned to Sender', { from: [{ name: 'Mail Delivery System', email: 'MAILER-DAEMON@mx.exemple.test' }], ...text('Your message could not be delivered.'), attachments: [{ blobId: ds, type: 'message/delivery-status', name: '' }, { blobId: hd, type: 'text/rfc822-headers', name: '' }] });
    const b = await until(() => $('.banner.is-bounce .bounce-list') && $('.banner.is-bounce'), 6000), said = (b?.textContent || '').replace(/ /g, ' '), calm = b?.classList.contains('is-calm');
    b.querySelector('[data-f=renvoyer]').click(); await until(() => $('.composer') && $('.comp-subject')?.value, 6000); await wait(300);
    const chips = $$('.composer .recips .chip').map((c) => ({ t: c.textContent, bad: c.classList.contains('is-refused'), title: c.title }));
    const out = { said, calm, chips, subj: $('.comp-subject').value, body: $('.comp-editor').innerText, focus: document.activeElement === $('.recips input') };
    await closeAll(); return out;`);
  ok(/n’a pas pu être remis/.test(r?.said || '') && /marie\.tremblay@exemple\.ca/.test(r.said) && /n’existe pas chez son fournisseur/.test(r.said) && /double-checking the address/.test(r.said) && !r.calm,
    'avis de non-remise : à qui, pourquoi en clair, et la réponse du serveur', r);
  ok(r?.subj === 'Souper vendredi' && /18 h/.test(r.body) && r.chips.find((c) => /Marie/.test(c.t))?.bad && /n’existe pas/.test(r.chips.find((c) => /Marie/.test(c.t))?.title || '') && r.chips.some((c) => /luc@/.test(c.t) && !c.bad) && r.focus,
    '« Corriger et renvoyer » reprend le message parti, l’adresse refusée marquée', r);
  r = await step('avis : message joint', `
    const ds = ${DSN(['Reporting-MTA: dns; mx.exemple.test', '', 'Final-Recipient: rfc822; jean@boite-pleine.test', 'Action: failed', 'Status: 5.2.2', 'Diagnostic-Code: smtp; 552 5.2.2 Mailbox full'])};
    const eml = await ics(['From: demo@exemple.test', 'To: jean@boite-pleine.test', 'Subject: Photos du chalet', 'Message-ID: <photos-1@ailleurs.test>', 'Content-Type: text/plain; charset=utf-8', '', 'Voici les photos.', ''].join('\\r\\n'), 'message/rfc822');
    await receive('Delivery Status Notification (Failure)', { from: [{ email: 'mailer-daemon@exemple.test' }], ...text('Delivery failed.'), attachments: [{ blobId: ds, type: 'message/delivery-status', name: '' }, { blobId: eml, type: 'message/rfc822', name: '' }] });
    const b = await until(() => $('.banner.is-bounce .bounce-list') && $('.banner.is-bounce'), 6000), said = (b?.textContent || '').replace(/ /g, ' ');
    clearToasts(); b.querySelector('[data-f=renvoyer]').click(); await until(() => $('.composer') && $('.comp-subject')?.value, 8000); await wait(300);
    const out = { said, subj: $('.comp-subject').value, chips: $$('.composer .recips .chip').map((c) => [c.textContent, c.classList.contains('is-refused')]), toasts: toasts() };
    await closeAll(); return out;`);
  ok(/pleine/.test(r?.said || '') && r.subj === 'Photos du chalet' && r.chips.some(([x, bad]) => /jean@/.test(x) && bad) && /repris comme brouillon/.test(r.toasts),
    'avis de non-remise : le message joint, absent des envoyés, est repris comme brouillon', r);
  r = await step('avis : pas encore remis', `
    const ds = ${DSN(['Reporting-MTA: dns; mx.exemple.test', '', 'Final-Recipient: rfc822; paul@lent.test', 'Action: delayed', 'Status: 4.4.1', 'Will-Retry-Until: Fri, 04 Dec 2026 10:00:00 +0000', 'Diagnostic-Code: smtp; 421 4.4.1 Connection timed out'])};
    await receive('Delivery Status Notification (Delay)', { from: [{ email: 'mailer-daemon@exemple.test' }], ...text('Delayed.'), attachments: [{ blobId: ds, type: 'message/delivery-status', name: '' }] });
    const b = await until(() => $('.banner.is-bounce .bounce-list') && $('.banner.is-bounce'), 6000);
    return { said: (b?.textContent || '').replace(/ /g, ' '), calm: b?.classList.contains('is-calm'), btn: !!b?.querySelector('[data-f=renvoyer]') };`);
  ok(/pas encore remis/.test(r?.said || '') && /réessaie jusqu’au/.test(r.said) && /2026/.test(r.said) && r.calm && !r.btn, 'avis de retard : sans alarme ni bouton, avec la date jusqu’où le serveur réessaie', r);

  // =====================================================================================================
  // Importance, accusés de lecture : rien ne part sans qu'on le demande
  // =====================================================================================================
  const sentLog = async () => (await fetch('http://127.0.0.1:18898/essai?envois')).json();
  r = await step('accusé demandé', `
    await receive('Réunion de lundi', { from: [{ name: 'Marie Tremblay', email: 'marie@exemple.ca' }], ...text('On se voit lundi ?'), 'header:Disposition-Notification-To:asText': '"Marie Tremblay" <marie@exemple.ca>', 'header:Importance:asText': 'high' });
    const b = await until(() => $('.banner.is-receipt'), 6000), said = (b?.textContent || '').replace(/ /g, ' '), imp = $('.msg.is-open .imp')?.getAttribute('aria-label') || '';
    clearToasts(); b.querySelector('[data-f=accuse]').click(); await until(() => !$('.banner.is-receipt'), 6000); await until(() => toasts(), 4000);
    const id = $('.msg.is-open')?.dataset.id, kw = (await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['keywords'] }, 'g']]))[0][1].list[0].keywords;
    const drafts = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts' }, limit: 100 }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject'] }, 'g']]))[1][1].list.filter((m) => /^Lu : Réunion/.test(m.subject || '')).length;
    return { said, imp, kw, drafts, toasts: toasts() };`);
  const log = await sentLog();
  ok(/Marie Tremblay demande un accusé de lecture/.test(r?.said || '') && !/irait/.test(r.said) && r.imp === 'Importance haute' && r.kw?.$mdnsent && /Accusé de lecture envoyé/.test(r.toasts) && log.includes('Lu : Réunion de lundi') && r.drafts === 0,
    'accusé de lecture demandé : la question ; envoyé à la demande, sans rester dans les brouillons ; noté pour ne plus être redemandé', [r, log.slice(-3)]);
  r = await step('accusé refusé', `
    await receive('Offre spéciale', { from: [{ name: 'Boutique', email: 'info@boutique.test' }], ...text('Promo'), 'header:Disposition-Notification-To:asText': 'suivi@ailleurs.test', 'header:X-Priority:asText': '5 (Lowest)' });
    const b = await until(() => $('.banner.is-receipt'), 6000), said = (b?.textContent || '').replace(/ /g, ' '), imp = $('.msg.is-open .imp')?.getAttribute('aria-label') || '';
    b.querySelector('[data-f=sans-accuse]').click(); await until(() => !$('.banner.is-receipt'), 6000);
    await show('Réunion de lundi'); await show('Offre spéciale'); await wait(300);
    return { said, imp, again: !!$('.banner.is-receipt') };`);
  ok(/L’accusé irait à suivi@ailleurs\.test/.test(r?.said || '') && r.imp === 'Importance basse' && !r.again && (await sentLog()).length === log.length,
    'accusé refusé : rien ne part, et la question ne revient pas ; l’adresse où il irait est dite quand ce n’est pas l’expéditeur', r);
  r = await step('accusé reçu', `
    const part = await ics(['Reporting-UA: mx.exemple.ca; Outlook', 'Final-Recipient: rfc822; luc@exemple.ca', 'Original-Message-ID: <souper-1@exemple.test>', 'Disposition: manual-action/MDN-sent-manually; displayed', ''].join('\\r\\n'), 'message/disposition-notification');
    await receive('Lu : Souper vendredi', { from: [{ email: 'luc@exemple.ca' }], ...text('Votre message a été lu.'), attachments: [{ blobId: part, type: 'message/disposition-notification', name: '' }] });
    const b = await until(() => $('.banner.is-receipt strong') && $('.banner.is-receipt'), 6000);
    return { said: (b?.textContent || '').replace(/ /g, ' ') };`);
  ok(/luc@exemple\.ca a ouvert votre message/.test(r?.said || ''), 'accusé reçu : qui a ouvert le message, dit en clair', r);

  // =====================================================================================================
  // Transférer en pièce jointe ; renvoyer un message envoyé
  // =====================================================================================================
  const MENU = `const menuItem = async (re) => { $('.msg.is-open .msg-actions .ibtn[aria-label="Autres actions"]').click(); const items = await until(() => $$('.menu .menu-item').length && $$('.menu .menu-item')); const all = items.map((b) => b.textContent); const it = items.find((b) => re.test(b.textContent)); if (it) it.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return all; };`;
  r = await step('transférer en pièce jointe', MENU + `
    await show('Réunion de lundi');
    const items = await menuItem(/Transférer en pièce jointe/);
    await until(() => $('.composer') && $('.comp-subject')?.value, 6000); await wait(300);
    const out = { items, subj: $('.comp-subject').value, atts: $$('.composer .att .att-name').map((a) => a.textContent), quote: !!$('.comp-editor .harfang-cite'), chips: $$('.composer .recips .chip').length };
    $('.comp-status').textContent = ''; $('.comp-editor').focus(); document.execCommand('insertText', false, 'Voir ci-joint. ');
    await until(() => /enregistré/.test($('.comp-status').textContent), 9000);
    const q = await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts' }, limit: 100 }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'attachments'] }, 'g']]);
    out.saved = (q[1][1].list.find((m) => m.subject === out.subj)?.attachments || []).map((a) => [a.name, a.type]);
    await closeAll(); return out;`);
  ok(/^TR ?: Réunion de lundi$/.test(r?.subj || '') && r.atts.join() === 'Réunion de lundi.eml' && !r.quote && r.chips === 0 && r.saved?.some(([n, ty]) => n === 'Réunion de lundi.eml' && ty === 'message/rfc822') && !r.items.some((x) => /Renvoyer ce message/.test(x)),
    'transférer en pièce jointe : le message entier part en .eml, sans citation ; « Renvoyer » n’est offert que pour ses propres messages', r);
  r = await step('renvoyer ce message', MENU + `
    await make({ subject: 'Compte rendu', from: [{ email: 'demo@exemple.test' }], to: [{ name: 'Paul Roy', email: 'paul@exemple.ca' }], ...text('Voici le compte rendu.'), 'header:Importance:asText': 'high' }, 'm-sent', { $seen: true });
    await open(/Éléments envoyés/); await show('Compte rendu');
    await menuItem(/Renvoyer ce message/);
    await until(() => $('.composer') && $('.comp-subject')?.value, 6000); await wait(300);
    const out = { subj: $('.comp-subject').value, chips: $$('.composer .recips .chip').map((c) => c.textContent), body: $('.comp-editor').innerText, flags: $$('.comp-flags .comp-flag').map((c) => c.textContent) };
    await closeAll(); await open(/Boîte de réception/); return out;`);
  ok(r?.subj === 'Compte rendu' && r.chips.some((c) => /Paul Roy/.test(c)) && /Voici le compte rendu/.test(r.body) && r.flags.join() === 'Importance haute',
    'renvoyer un message envoyé : ses destinataires, son objet, son texte et son importance, dans un nouveau message', r);

  // =====================================================================================================
  // Le menu « ⋯ » tient dans la fenêtre : entier quand il y a la place ; sinon ses lignes se resserrent, et une flèche dit ce qui
  // reste à voir (un clic dessus fait défiler), sans que le clavier perde la ligne choisie.
  // =====================================================================================================
  const MORE = `const more = async () => { $('.msg.is-open .msg-actions .ibtn[aria-label="Autres actions"]').click(); const m = await until(() => $('.menu .menu-item') && $('.menu'), 3000); await wait(250); return m; };
    const esc = async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(150); };`;
  r = await step('menu entier', MORE + `
    await show('Réunion de lundi'); const m = await more(), rect = m.getBoundingClientRect(), items = $$('.menu-item', m), last = items.at(-1).getBoundingClientRect();
    const out = { n: items.length, fits: m.scrollHeight <= m.clientHeight + 1, inside: rect.top >= 0 && rect.bottom <= innerHeight, lastSeen: last.bottom <= rect.bottom, arrows: $$('.menu-more', m).length, label: items.at(-1).textContent };
    await esc(); return out;`);
  ok(r?.n >= 12 && r.fits && r.inside && r.lastSeen && r.arrows === 0 && /Télécharger le message/.test(r.label), 'le menu « ⋯ » d’un message s’ouvre en entier quand la fenêtre a la place', r);
  await browser.viewport(1360, 470);
  r = await step('menu trop long', MORE + `
    const m = await more(), rect = m.getBoundingClientRect(), up = $('.menu-more.up', m), down = $('.menu-more.down', m);
    const out = { inside: rect.top >= 0 && rect.bottom <= innerHeight + 1, row: Math.round($('.menu-item', m).getBoundingClientRect().height), up: up?.classList.contains('on'), down: down?.classList.contains('on'), hidden: up?.getAttribute('aria-hidden') };
    down.click(); await until(() => up.classList.contains('on') && !down.classList.contains('on'), 3000); out.after = { up: up.classList.contains('on'), down: down.classList.contains('on'), end: Math.abs(m.scrollTop + m.clientHeight - m.scrollHeight) <= 2 };
    m.scrollTop = 0; await wait(200); out.top = { up: up.classList.contains('on'), down: down.classList.contains('on') };
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); await wait(400);
    const f = document.activeElement, fr = f.getBoundingClientRect(), mr = m.getBoundingClientRect();
    out.key = { label: f.textContent, seen: fr.top >= mr.top && fr.bottom <= mr.bottom, open: !!$('.menu') };
    await esc(); return out;`);
  ok(r?.inside && r.row === 30 && r.down === true && r.up === false && r.hidden === 'true' && r.after.up && !r.after.down && r.after.end && !r.top.up && r.top.down,
    '… dans une fenêtre trop basse, il la remplit sans en sortir, ses lignes se resserrent, et une flèche dit ce qui reste ; un clic dessus fait défiler', r);
  ok(r?.key && /Télécharger le message/.test(r.key.label) && r.key.seen && r.key.open, '… et au clavier, la ligne choisie se voit toujours', r);
  await browser.viewport(1360, 860); await sleep(300);

  // =====================================================================================================
  // Suggestions d'adresses
  // =====================================================================================================
  await step('longs envois', `for (let i = 0; i < 230; i += 46) await jm([['Email/set', { accountId: 'a1', create: Object.fromEntries(Array.from({ length: 46 }, (_, k) => ['n' + k, { mailboxIds: { 'm-sent': true }, keywords: { $seen: true }, from: [{ email: 'demo@exemple.test' }], to: [{ name: 'Personne ' + (i + k), email: 'p' + (i + k) + '@loin.test' }], subject: 'Envoi ' + (i + k), receivedAt: new Date(Date.now() - (i + k + 1) * 3600e3).toISOString(), ...text('x') }])) }, 's']]); localStorage.setItem('harfang.contacts', JSON.stringify({ ...JSON.parse(localStorage.getItem('harfang.contacts') || '{}'), learned: { a1: Date.now() }, list: [] }));`);
  await browser.open(A + '/', 2500);
  r = await step('suggestions', `await until(() => rows() > 3); const kept = () => JSON.parse(localStorage.getItem('harfang.contacts') || '{}'); await until(() => kept().learned?.a1?.deep && (kept().list || []).length > 200, 25000); const l = kept().list || []; $('.compose-btn').click(); await until(() => $('.comp-editor')); const i = $('[data-row=to] input'); i.focus(); i.value = 'p229'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(250); const options = $$('#harfang-contacts option').map((o) => o.value); $$('[data-close]').find((b) => b.offsetParent)?.click(); await wait(500); await closeAll(); clearToasts(); return { n: l.filter((x) => /@loin\\.test$/.test(x[0])).length, options };`);
  ok(r?.n === 230 && r.options.some((x) => /p229@loin\.test/.test(x)), 'suggestions : apprises bien au-delà des derniers messages envoyés', r);

  // =====================================================================================================
  // Lecteur d'écran, textes clairs
  // =====================================================================================================
  if (browser.engine === 'chrome') await browser.send('Accessibility.enable');
  r = await step('noms', `await make({ subject: 'Un nom clair', ...text('x') }); refresh(); await until(() => row('Un nom clair')); const e = row('Un nom clair'), lu = $('.rows .row:not(.is-unread)'); return { nom: e.getAttribute('aria-label'), lu: lu.getAttribute('aria-label'), case1: e.querySelector('.row-check').getAttribute('aria-label'), badges: $$('.nav .badge').map((b) => b.getAttribute('aria-label')) };`);
  ok(/^Non lu, Collègue, Un nom clair, /.test(r?.nom || '') && !/^Non lu/.test(r.lu || '') && /« Un nom clair », de Collègue/.test(r.case1 || '') && !r.badges.some((b) => /^1 .*s$/.test(b)), 'lecteur d’écran : chaque ligne dit si elle est lue, de qui et de quoi ; chaque case, ce qu’elle coche', r);
  // Ce que le navigateur transmet au lecteur d'écran : seul Chrome le laisse lire.
  if (chromeOnly('… et le navigateur le lui transmet')) {
    const { nodes } = await browser.send('Accessibility.getFullAXTree');
    const items = nodes.filter((n) => n.role?.value === 'listitem' && !n.ignored).map((n) => n.name?.value || '');
    ok(items.length > 5 && items.every((x) => x.length > 8), '… et le navigateur le lui transmet', items.slice(0, 2));
  }
  r = await step('textes clairs', `const real = window.fetch; window.fetch = async (u, o) => (/Email.set/.test(o?.body || '') ? new Response(JSON.stringify({ methodResponses: [['Email/set', { accountId: 'a1', notUpdated: { x: { type: 'invalidProperties', properties: ['keywords/x'] } } }, 'u0']] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) : real(u, o)); clearToasts(); const e = row('Un nom clair'); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); (await item('Ajouter un indicateur')).click(); await until(() => toasts()); const a = toasts(); window.fetch = real; clearToasts(); return a;`);
  ok(/n’accepte pas cette modification/.test(r || '') && !/Email|\/set|keywords/.test(r), 'un refus du serveur se dit en clair, sans nom de méthode', r);

  // =====================================================================================================
  // Rappels d'agenda
  // =====================================================================================================
  r = await step('rappel', `const start = new Date(Date.now() + 4 * 60e3), p = (n) => String(n).padStart(2, '0'), local = start.getFullYear() + '-' + p(start.getMonth() + 1) + '-' + p(start.getDate()) + 'T' + p(start.getHours()) + ':' + p(start.getMinutes()) + ':00'; await jm([['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', uid: 'rappel-1', title: 'Dentiste de rappel', calendarIds: { cal1: true }, start: local, timeZone: 'America/Toronto', duration: 'PT1H', alerts: { a: { trigger: { offset: '-PT4M', relativeTo: 'start' } } } } } }, 's']]);
    const at = (ms) => new Date(Date.now() + ms).toISOString().slice(0, 19), add = (uid, title, start, offset) => jm([['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', uid, title, calendarIds: { cal1: true }, start, timeZone: 'Etc/UTC', duration: 'PT1H', alerts: { a: { trigger: { offset, relativeTo: 'start' } } } } } }, 's']]);
    await add('rappel-2', 'Rappel qu’on ferme', at(5 * 60e3), '-PT5M'); await add('rappel-3', 'Voyage lointain', at(14 * 86400e3 - 30e3), '-P14D');
    await jm([['Task/set', { accountId: 'a1', create: { t: { '@type': 'Task', title: 'Rappeler le garage', due: at(3 * 60e3), timeZone: 'Etc/UTC', showWithoutTime: false, taskListIds: { tl1: true }, alerts: { a: { '@type': 'Alert', trigger: { '@type': 'OffsetTrigger', offset: '-PT3M', relativeTo: 'end' } } } } } }, 's']]);`);
  await browser.open(A + '/', 2500);
  // Quatre rappels à la fois : trois se voient ; le quatrième (le plus ancien) attend qu'on en ferme un.
  r = await step('rappel paru', `await until(() => rows() > 3); const said = (re) => until(() => $$('.toast').find((x) => re.test(x.textContent)), 60000), g = await said(/Rappeler le garage/), d = await said(/Voyage lointain/); await wait(800); const most = $$('.toast').length, loin = d?.textContent, tache = g?.textContent, bouton = g?.querySelector('.linkbtn')?.textContent; g?.querySelector('.ibtn').click(); const b = await said(/Dentiste de rappel/), c = await said(/Rappel qu’on ferme/), back = $$('.toast').length, dit = b?.textContent; c?.querySelector('.ibtn').click(); b?.querySelector('.linkbtn').click(); await until(() => $('.cal-grid')); return { dit, loin, tache, bouton, most, back, agenda: !!$('.cal-grid') };`);
  ok(/^Rappel : Dentiste de rappel — \d\d(?: h |:)\d\d/.test(r?.dit || '') && r.agenda, 'un événement qui approche : un mot le rappelle, et mène à l’agenda', r);
  ok(/Voyage lointain/.test(r?.loin || ''), '… un rappel demandé deux semaines avant aussi', r);
  ok(/^Rappel : Rappeler le garage — Échéance : (aujourd’hui|demain), \d\d(?: h |:)\d\d/.test(r?.tache || '') && r.bouton === 'Tâches', '… une tâche à faire aussi, comptée de son échéance : le mot mène aux tâches', r);
  ok(r?.most === 3 && r.back === 3 && !!r.dit, '… quatre à la fois : trois se voient, et le quatrième paraît quand on en ferme un', r);
  r = await step('choisir un rappel', `await until(() => byText('.cal-ev', 'Dentiste de rappel')); byText('.cal-ev', 'Dentiste de rappel').click(); const d = await until(() => dlg(), 4000); const s = d.querySelector('select[aria-label="Rappel"]'), avant = [s.value, [...s.options].length]; s.value = '-PT30M'; d.querySelector('form').requestSubmit(); await until(() => !dlg()); await wait(600); const get = async () => (await jm([['CalendarEvent/query', { accountId: 'a1', filter: { uid: 'rappel-1' } }, 'q'], ['CalendarEvent/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'CalendarEvent/query', path: '/ids' } }, 'e']]))[1][1].list[0]; const a = (await get()).alerts; byText('.cal-ev', 'Dentiste de rappel').click(); const e = await until(() => dlg(), 4000), t2 = e.querySelector('select[aria-label="Rappel"]'), apres = t2.value; e.querySelector('input[type=checkbox]').click(); await wait(100); const entier = [...t2.options].map((o) => o.value).join(); await closeAll(); return { avant, a, apres, entier };`);
  ok(r?.avant[0] === 'keep' && r.a.a1?.trigger.offset === '-PT30M' && r.apres === '-PT30M' && /PT9H/.test(r.entier) && !/PT5M/.test(r.entier), 'un événement a son rappel, qu’on choisit ; un rappel particulier est gardé tant qu’on n’y touche pas', r);
  await step('fin agenda', `$$('.module')[0].click(); await until(() => rows() > 3);`);
  await browser.open(A + '/', 2500);
  r = await step('rappel fermé', `await until(() => rows() > 3); await until(() => /Voyage lointain/.test(toasts()), 9000); await wait(600); return toasts();`);
  ok(/Voyage lointain/.test(r || '') && !/Rappel qu’on ferme|Dentiste/.test(r), 'un rappel fermé ne revient pas après un rechargement ; un autre, si', r);
  await step('fin rappels', `clearToasts();`);

  // =====================================================================================================
  // Réglages des notifications, sauvegardes
  // =====================================================================================================
  // Les notifications permises : seul Chrome sait les accorder sans qu'on clique.
  if (chromeOnly('notifications : heures calmes, personnes et dossiers', 2)) {
    await browser.send('Browser.grantPermissions', { permissions: ['notifications'], origin: A });
    await step('voulues', `await option('notify', true);`);
    await browser.open(A + '/', 2500);
    r = await step('réglages', `await until(() => rows() > 3); $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Notifications').click(); await wait(400); const sw = $$('.set-pane .setting').find((x) => /Heures calmes/.test(x.textContent)).querySelector('input'); sw.click(); await wait(150); const heures = $$('.quiet-hours input').map((x) => [x.value, x.offsetHeight > 0]); const people = $$('.set-pane .setting').find((x) => /^De qui/.test(x.textContent)).querySelector('select'); people.value = 'list'; people.dispatchEvent(new Event('change')); await wait(150); const area = $('.set-pane textarea[aria-label="Adresses"]'), vis = area.offsetHeight > 0; area.value = 'Paul@X.test, mailto:a@y.test\\n@ecole.test\\nn’importe'; area.dispatchEvent(new Event('change')); const texte = area.value; $('details.setting').open = true; const boxes = $$('.box-checks label').map((x) => [x.textContent.trim(), x.querySelector('input').checked]); $$('.box-checks label').find((x) => /Projets/.test(x.textContent)).querySelector('input').click(); await wait(500); const garde = await (await (await caches.open('harfang-etat')).match('/reglages')).json(); await closeAll(); return { heures, vis, texte, boxes, garde };`);
    ok(r?.heures.join() === '22:00,true,07:00,true' && r.vis && r.texte === 'paul@x.test\na@y.test\n@ecole.test' && r.boxes.find((x) => /réception/.test(x[0]))?.[1] === true && !r.boxes.some((x) => /indésirable|supprimés/i.test(x[0])), 'notifications : heures calmes, personnes et dossiers se choisissent', r);
    ok(r?.garde.rules.quiet.from === '22:00' && r.garde.rules.zone === 'America/Toronto' && r.garde.rules.people === 'list' && r.garde.rules.list.length === 3 && r.garde.rules.boxes[''].length === 2, '… et le travailleur de service le sait', r?.garde);
  }

  start('server.js', { PORT: '18899', JMAP_URL: '', IMAP_HOST: '', DATA_DIR: tmp('harfang-sauve-'), LOG_LEVEL: 'off' });
  await up(18899);
  const B = 'http://127.0.0.1:18899';
  await browser.open(B + '/', 1200);
  await browser.run(PREFS + `const api = (p, body) => fetch(p, { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); await api('/api/setup', { username: 'camille', display: 'Camille', password: 'essais-interface-1', remember: true }); await api('/api/accounts', { kind: 'jmap', title: 'Maison', color: 'coral', username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:18898' });`);
  await browser.open(B + '/', 3000);
  r = await step('sauvegardes', `await until(() => rows() > 3); $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Administration').click(); await until(() => byText('.setting', 'Sauvegardes automatiques')); await wait(400); const bloc = byText('.setting.col', 'Sauvegardes automatiques'); const avant = bloc.textContent; $$('button', bloc).find((b) => /maintenant/.test(b.textContent)).click(); await until(() => bloc.querySelector('.acct-row'), 6000); const rang = bloc.querySelector('.acct-row').textContent, lien = bloc.querySelector('.acct-row a').getAttribute('href'); byText('button', 'Y revenir…', bloc).click(); await wait(400); const d = dlg(), champ = d.querySelector('input[type=password]'); champ.value = 'mauvais-mot-de-passe'; d.querySelector('form').requestSubmit(); await until(() => /incorrect/.test(d.textContent + toasts()), 8000); const refus = d.textContent + toasts(); await closeAll(); return { avant, rang, lien, refus };`);
  ok(/cette nuit/.test(r?.avant || '') && /20\d\d/.test(r.rang || '') && /^\/api\/admin\/backups\/harfang-/.test(r.lien || '') && /incorrect/.test(r.refus || ''), 'administration : sauvegardes automatiques, une tout de suite, et y revenir demande le mot de passe', r);
  // La copie ailleurs : un dossier (ici, un dossier temporaire), le mot de passe Harfang pour confirmer ; elle se fait aussitôt.
  const ailleurs = tmp('harfang-ailleurs-');
  r = await step('copie ailleurs', `$$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Administration').click();
    const bloc = await until(() => $$('.setting.col').find((x) => x.querySelector('.setting-label')?.firstChild?.textContent === 'Copie ailleurs' && x.querySelector('input')), 8000);
    const [to] = bloc.querySelectorAll('input.field'), dav = bloc.querySelector('.two'), out = { cache: dav.hidden };
    type(to, 'https://nas.exemple.test/dav'); out.webdav = !dav.hidden; to.value = ''; type(to, ${JSON.stringify(ailleurs)}); out.recache = dav.hidden;
    type(bloc.querySelector('input[autocomplete=current-password]'), 'essais-interface-1');
    byText('button', 'Enregistrer', bloc).click();
    await until(() => /Dernière copie/.test(bloc.textContent), 12000);
    out.etat = bloc.querySelector('p.muted')?.textContent || ''; out.boutons = $$('button', bloc).map((b) => b.textContent).join();
    await closeAll(); return out;`);
  const copies = fs.readdirSync(ailleurs);
  ok(r?.cache && r.webdav && r.recache && /Dernière copie/.test(r.etat) && /Copier maintenant/.test(r.boutons) && /Ne plus copier/.test(r.boutons) && copies.some((f) => /^harfang-\d{4}-\d\d-\d\d\.tar\.gz$/.test(f)),
    'administration : la copie ailleurs se règle, et se fait tout de suite', { r, copies });
} catch (e) { crash(e); }
await finish();

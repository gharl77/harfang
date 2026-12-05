// Garde-fous de l'interface : chaque étape rejoue, dans un vrai navigateur, une situation qui a déjà fait perdre
// des données, mêlé deux comptes ou laissé une fonction sans effet. Suite de scripts/ui-test.mjs.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import { fauxImap } from './dev/faux-imap.mjs';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, chromeOnly, step: raw, stepThenReload: rawReload, crash, finish } = await pilot(9337);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const idsIn = async (box, text) => (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: box, text }, limit: 1000 }, 'q']]))[0][1].ids;
  const saved = () => until(() => /enregistré/.test($('.comp-status')?.textContent || ''), 9000);
  const write = async (subject, text) => { $('.compose-btn').click(); await until(() => $('.comp-editor')); type($('.comp-subject'), subject); $('.comp-editor').focus(); document.execCommand('insertText', false, text); };
  const open = async (text) => { (await until(() => row(text))).click(); await until(() => $('.msg-actions .ibtn')); await wait(400); };
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const script = async () => { const s = (await jm([['SieveScript/get', { accountId: 'a1' }, 's']]))[0][1].list.find((x) => x.name === 'harfang'); return fetch('/api/blob/' + s.blobId + '/x.txt?type=text/plain').then((x) => x.text()); };
  const folder = (name) => byText('.nav [role=treeitem]', name);
  const folderAct = async (name, label) => { folder(name).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 200 })); (await item(label)).click(); return until(() => dlg()); };
  // Réseau capricieux : la demande arrive et sa réponse se perd (lose), ou la demande elle-même n'arrive pas (block).
  const net = window.__net ||= { real: window.fetch.bind(window) };
  const lose = (re, times = 1) => { let n = times; window.fetch = async (u, o) => { const r = await net.real(u, o); if (n > 0 && re.test(o?.body || '')) { n--; throw new TypeError('Failed to fetch'); } return r; }; };
  const block = (re, times = 1) => { let n = times; window.fetch = (u, o) => { if (n > 0 && re.test(o?.body || '')) { n--; return Promise.reject(new TypeError('Failed to fetch')); } return net.real(u, o); }; };
  const heal = () => { window.fetch = net.real; slowUpload(0); };
  // Les dépôts passent par XMLHttpRequest.
  const slowUpload = (ms) => { const X = XMLHttpRequest.prototype; net.send ||= X.send; X.send = ms ? function (b) { setTimeout(() => net.send.call(this, b), ms); } : net.send; };
  const to = async (v) => { const i = $('.comp-fields .recips input'); i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); };
  const more = async (text) => { $('.comp-status').textContent = ''; $('.comp-editor').focus(); getSelection().selectAllChildren($('.comp-editor')); getSelection().collapseToEnd(); document.execCommand('insertText', false, text); };
  const drop = (name, text) => { const d = new DataTransfer(); d.items.add(new File([text], name, { type: 'text/plain' })); $('.composer').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); return until(() => byText('.comp-atts .att:not(.is-pending)', name)); };
  const picture = (w, h) => new Promise((yes) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); for (let i = 0; i < w; i += 2) for (let k = 0; k < h; k += 8) { x.fillStyle = 'hsl(' + ((i * 37 + k * 91) % 360) + ' 70% ' + (30 + (i * k) % 40) + '%)'; x.fillRect(i, k, 2, 8); } c.toBlob((b) => yes(new File([b], 'photo.png', { type: 'image/png' }))); });
  const photograph = (w, h) => new Promise((yes) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), d = x.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 60; d.data[i] = 90 + v + (i / 4 % w) / w * 90; d.data[i + 1] = 80 + v; d.data[i + 2] = 60 + v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); c.toBlob((b) => yes(new File([b], 'photo.png', { type: 'image/png' }))); });
  const bring = (...files) => { const d = new DataTransfer(); for (const f of files) d.items.add(f); return d; };
  const send = () => { clearToasts(); $('.comp-bar .btn.primary').click(); };
  const outcome = () => until(() => $$('.toast > span:first-child').map((x) => x.textContent).find((x) => !/vérifie si/.test(x)), 20000);
  const shut = async () => { $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); };
  // Le brouillon (ou le message) tel que le serveur l'a, avec le contenu de ses pièces.
  const stored = async (box, text) => { const ids = await idsIn(box, text), e = (await jm([['Email/get', { accountId: 'a1', ids, properties: ['attachments', 'bodyValues', 'htmlBody', 'keywords'], fetchHTMLBodyValues: true }, 'e']]))[0][1].list[0]; if (!e) return null;
    return { n: ids.length, id: e.id, html: Object.values(e.bodyValues).map((v) => v.value).join(''), parts: e.attachments, atts: (await Promise.all(e.attachments.map(async (a) => a.name + '=' + (await net.real('/api/blob/' + a.blobId + '/x?type=text/plain').then((x) => (x.ok ? x.text() : '?')))))).join() }; };
  // Session expirée pendant un travail : la fenêtre qui redemande le mot de passe, et la réponse à y donner.
  const locked = (ms = 9000) => until(() => dlg()?.matches('.relogin') && dlg(), ms);
  const answer = async (d, password) => { d.querySelector('input[name=password]').value = password; d.querySelector('form').requestSubmit(); };
`;
// Comptes locaux : appels d'un compte précis, et réponses ralenties ou refusées pour imiter un serveur lent ou en panne.
const LOCAL = HELP + `
  const jm = (acc, calls) => api('/api/a/' + acc + '/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const acc = async (title) => (await api('/api/session', null, 'GET')).accounts.find((a) => a.title === title).id;
  const prefsOf = async (id) => (await api('/api/a/' + id + '/prefs', null, 'GET')).prefs;
  const at = (title) => $('.acct-head b')?.textContent === title && rows() > 3 && !$('.rows .row.skel');
  const goto = async (title) => { if (!at(title)) byText('.rail .acct', title).click(); await until(() => at(title), 15000); await wait(400); };
  const slow = (id, ms, status = 0) => { const real = window.__real ||= window.fetch; window.fetch = async (u, o) => { if (String(u).includes('/api/a/' + id + '/session')) { await wait(ms); if (status) return new Response(JSON.stringify({ error: 'Serveur de courriel injoignable : essai' }), { status, headers: { 'Content-Type': 'application/json' } }); } return real(u, o); }; };
  const fast = () => { if (window.__real) window.fetch = window.__real; };
  const write = async (subject, text) => { $('.compose-btn').click(); await until(() => $('.comp-editor')); type($('.comp-subject'), subject); $('.comp-editor').focus(); document.execCommand('insertText', false, text); };
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
`;
const step = (label, body) => raw(label, body, MORE);
const lstep = (label, body) => raw(label, body, LOCAL);
const login = async (url) => {
  await browser.open(url + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.open(url + '/', 2200);
};

try {
  // =====================================================================================================
  // Rédaction, lecture, contacts : un seul serveur
  // =====================================================================================================
  let mock = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18861', MOCK_LANG: 'fr', MOCK_CONTROL: '1' });
  start('server.js', { PORT: '18860', JMAP_URL: 'http://127.0.0.1:18861', IMAP_HOST: '', DATA_DIR: tmp('harfang-garde-'), LOG_LEVEL: 'off' });
  await up(18861); await up(18860);
  const A = 'http://127.0.0.1:18860';
  await browser.viewport(1360, 860);
  await browser.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Toronto' });
  await login(A);

  let r = await step('corbeille du brouillon', `
    await write('Garde corbeille', 'Un long message à ne pas perdre.'); await saved();
    const trash = () => $('.comp-bar .ibtn[aria-label="Supprimer le brouillon"]').click();
    trash(); const asked = await until(() => dlg()); byText('.dlg-actions button', 'Annuler', asked)?.click(); await wait(250);
    const still = $('.comp-editor')?.textContent.includes('ne pas perdre');
    trash(); (await until(() => dlg())).querySelector('.btn.primary').click(); await until(() => !$('.comp-editor')); await wait(700);
    return { asked: !!asked, still, drafts: (await idsIn('m-drafts', 'Garde corbeille')).length, trash: (await idsIn('m-trash', 'Garde corbeille')).length };`);
  ok(r?.asked && r.still && r.drafts === 0 && r.trash === 1, 'supprimer un brouillon : confirmé, puis retrouvable dans la corbeille', r);

  r = await step('brouillon impossible à enregistrer', `
    await write('Garde réseau', 'Texte précieux.');
    const real = window.fetch; window.fetch = (u, o) => (/"create"/.test(o?.body || '') ? Promise.reject(new TypeError('hors ligne')) : real(u, o));
    clearToasts(); row('Bibliothèque').click(); await until(() => /non enregistré/.test(toasts())); await wait(300);
    const kept = $('.comp-editor')?.textContent.includes('précieux');
    window.fetch = real; $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); await wait(600);
    return { kept, drafts: (await idsIn('m-drafts', 'Garde réseau')).length };`);
  ok(r?.kept && r.drafts === 1, 'réseau coupé : ouvrir un autre message ne fait pas disparaître celui qu’on écrit', r);

  r = await step('touches pendant une réponse', `
    await open('Hydro'); const id = row('Hydro').dataset.id;
    $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(250);
    document.activeElement.blur(); clearToasts();
    for (const k of ['Backspace', 'Delete', 'e', 'u', 's']) { key(k); await wait(250); }
    const e = (await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['mailboxIds'] }, 'e']]))[0][1].list[0];
    const open2 = !!$('.comp-editor'); $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor'));
    return { box: Object.keys(e.mailboxIds), open: open2, toasts: toasts() };`);
  ok(r?.box[0] === 'm-inbox' && r.open, 'les raccourcis n’agissent pas sur les messages pendant une rédaction', r);

  r = await step('original disparu', `
    await open('Bibliothèque'); const id = row('Bibliothèque').dataset.id;
    $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(200);
    $('.comp-editor').focus(); document.execCommand('insertText', false, 'Réponse envoyée une fois.');
    await jm([['Email/set', { accountId: 'a1', destroy: [id] }, 'd']]); clearToasts();
    $('.comp-bar .btn.primary').click(); await until(() => /envoy|impossible/i.test(toasts()));
    return { toast: toasts(), sent: (await idsIn('m-sent', 'envoyée une fois')).length, closed: !!(await until(() => !$('.comp-editor'))) };`);
  ok(/Message envoyé/.test(r?.toast || '') && r.sent === 1 && r.closed, 'réponse partie : succès, même si l’original a disparu entre-temps', r);

  r = await step('brouillon supprimé ailleurs', `
    await write('Garde doublon', 'un '); await saved();
    await jm([['Email/set', { accountId: 'a1', destroy: await idsIn('m-drafts', 'Garde doublon') }, 'd']]);
    const counts = [];
    for (let i = 0; i < 2; i++) { $('.comp-status').textContent = ''; $('.comp-editor').focus(); document.execCommand('insertText', false, 'mot '); await saved(); await wait(300); counts.push((await idsIn('m-drafts', 'Garde doublon')).length); }
    const status = $('.comp-status').textContent; $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor'));
    return { counts, status };`);
  ok(r?.counts.join() === '1,1' && /enregistré à/.test(r.status), 'brouillon supprimé ailleurs : pas de doublon à chaque enregistrement', r);

  r = await step('Nom, Prénom', `
    $('.compose-btn').click(); await until(() => $('.comp-editor')); const i = $('.comp-fields .recips input');
    const enter = async (v) => { i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(120); };
    await enter('Tremblay, Marie <marie@exemple.test>'); await enter('"Côté, Zoé" <zoe@exemple.test>, seul@exemple.test;'); i.blur(); await wait(150);
    const out = { chips: $$('.comp-fields .chip').map((c) => c.firstChild.textContent.trim() + ' ' + c.title), left: i.value, bad: i.classList.contains('is-bad') };
    const m = await module('compose.js'); out.parse = ['Jean, paul@x.test', 'Tremblay, Marie, ing. <m@x.test>; "Côté; Zoé" <z@x.test>', 'Marie <m@x.test>, seul@x.test', 'Tremblay, Marie'].map((s) => { const p = m.parseAddrs(s); return p.ok.map((a) => a.name + '<' + a.email + '>').join('+') + '!' + p.bad.join('+'); });
    out.mailto = m.parseMailto('mailto:a@x.test,b@x.test?subject=Bonjour%20%C3%A0&cc=c@x.test&body=Ligne%201%0ALigne%202');
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return out;`);
  ok(r?.chips.join('|') === 'Tremblay, Marie marie@exemple.test|Côté, Zoé zoe@exemple.test|seul@exemple.test seul@exemple.test' && !r.left && !r.bad, 'destinataires « Nom, Prénom » reconnus', r);
  ok(r?.parse?.join('|') === '<paul@x.test>!Jean|Tremblay, Marie, ing.<m@x.test>+Côté; Zoé<z@x.test>!|Marie<m@x.test>+<seul@x.test>!|!Tremblay, Marie', 'listes d’adresses : virgules, guillemets, noms incomplets', r?.parse);
  ok(r?.mailto.to.length === 2 && r.mailto.subject === 'Bonjour à' && r.mailto.cc[0]?.email === 'c@x.test' && r.mailto.body === 'Ligne 1<br>Ligne 2', 'lien « mailto: » complet : copies, objet, texte', r?.mailto);

  r = await step('imprimer', `
    await open('Hydro'); const f = $('.reader iframe.mailframe'); let n = 0; f.contentWindow.print = () => { n++; };
    $$('.msg-actions .ibtn').pop().click(); (await item('Imprimer')).click(); await wait(200);
    const head = f.contentDocument.querySelector('.harfang-impression');
    return { n, modals: f.sandbox.contains('allow-modals'), scripts: f.sandbox.contains('allow-scripts'), csp: f.contentDocument.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '', head: head?.textContent || '', hidden: head && f.contentWindow.getComputedStyle(head).display === 'none' };`);
  // Safari n'écoute pas un cadre isolé sans « allow-scripts » : il l'a, et la règle CSP du cadre interdit alors tout script.
  const noScript = !r?.scripts || (browser.engine !== 'chrome' && /default-src 'none'/.test(r.csp) && !/script-src/.test(r.csp));
  ok(r?.n === 1 && r.modals && noScript && /facture/.test(r.head) && /Hydro/.test(r.head) && r.hidden, 'imprimer : permis par le cadre, en-tête à l’impression seulement', r);

  r = await step('liens d’un message', `
    const long = '<p>Ligne</p>'.repeat(80);
    await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: [{ name: 'Table Matières', email: 'table@exemple.test' }], to: [], subject: 'Garde liens', htmlBody: [{ partId: 'h', type: 'text/html' }],
      bodyValues: { h: { value: '<p><a id="a" href="#bas">Aller en bas</a> <a id="t" href="tel:+15145550100">514 555-0100</a> <a id="m" href="mailto:aide@exemple.test?subject=Question&cc=copie@exemple.test">Écrire</a></p>' + long + '<p id="bas">Bas</p>' } } } } }, 's']]);
    await open('Garde liens'); const d = () => $('.reader iframe.mailframe').contentDocument, sc = $('.rd-scroll'); await wait(500);
    const top = sc.scrollTop; d().getElementById('a').click(); await wait(700); const moved = sc.scrollTop - top;
    // L'appel est intercepté : l'essai ne doit ouvrir aucune application du poste.
    let called = ''; navigation.addEventListener('navigate', (e) => { called = e.destination.url; e.preventDefault(); }, { once: true }); d().getElementById('t').click(); await wait(300);
    d().getElementById('m').click(); await until(() => $('.comp-editor'));
    const out = { moved, called, subject: $('.comp-subject').value, chips: $$('.comp-fields .chip').map((c) => c.title) };
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return out;`);
  ok(r?.moved > 300, 'lien interne d’un message : la lecture s’y rend', r);
  ok(r?.called === 'tel:+15145550100', 'numéro de téléphone d’un message : confié à l’appareil', r);
  ok(r?.subject === 'Question' && r.chips.join() === 'aide@exemple.test,copie@exemple.test', 'lien d’écriture d’un message : objet et copie repris', r);

  r = await step('transfert avec images', `
    await open('Hydro'); $('.msg-actions .ibtn[aria-label="Transférer"]').click(); await until(() => $('.comp-editor')); await wait(300);
    const img = $('.comp-editor img[data-harfang-src]'), shown = img?.src.startsWith('data:'), named = /\\[Bannière\\]/.test($('.comp-editor').textContent);
    $('.comp-editor').focus(); document.execCommand('insertText', false, 'Pour info. '); await saved();
    const [id] = await idsIn('m-drafts', 'Pour info.');
    const e = (await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['bodyValues', 'htmlBody'], fetchHTMLBodyValues: true }, 'e']]))[0][1].list[0];
    const html = Object.values(e.bodyValues).map((v) => v.value).join('');
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor'));
    return { shown, named, kept: /src="https:\\/\\/picsum\\.photos/.test(html), clean: !/data-harfang-src/.test(html) };`);
  ok(r?.shown && !r.named && r.kept && r.clean, 'transférer : les images externes suivent, sans être chargées à l’écran', r);

  r = await step('images intégrées', `
    const png = (w) => new Promise((yes) => { const c = document.createElement('canvas'); c.width = w; c.height = 4; c.getContext('2d').fillRect(0, 0, w, 4); c.toBlob(yes, 'image/png'); });
    const put = async (w) => (await fetch('/api/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'image/png' }, body: await png(w) }).then((x) => x.json())).blobId;
    const attachments = [];
    for (const [cid, w] of [['image1', 11], ['image10', 22], ['image100@x', 33], ['image2', 44], ['ph&oto(1)', 55], ['a%20b@x', 66]]) attachments.push({ blobId: await put(w), name: 'n' + w + '.png', type: 'image/png', cid, disposition: 'inline' });
    await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: [{ name: 'Images Numérotées', email: 'images@exemple.test' }], to: [], subject: 'Garde images', htmlBody: [{ partId: 'h', type: 'text/html' }], attachments,
      bodyValues: { h: { value: '<img id="a" src="cid:image10"><img id="b" src=\\'cid:image1\\'><img id="c" src=cid:image100@x><img id="d" src="cid:image22"><img id="e" src="CID:ph&amp;oto(1)"><img id="f" src="cid:a%20b@x"><div id="g" style="background:url(cid:image1)">Texte : cid:image1</div>' } } } } }, 's']]);
    await open('Garde images'); const d = () => $('.reader iframe.mailframe').contentDocument; await until(() => d().getElementById('c')?.naturalWidth); await wait(400);
    return { w: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => d().getElementById(id)?.naturalWidth).join(), bg: /blob/.test(d().getElementById('g').style.background), text: d().getElementById('g').textContent, listed: $$('.msg .att-name').map((x) => x.textContent).join() };`);
  ok(r?.w === '22,11,33,0,55,66' && r.bg && r.text === 'Texte : cid:image1', 'images intégrées : « image1 » n’est pas prise pour « image10 »', r);
  ok(r?.listed === 'n44.png', 'une image que le texte ne montre pas reste parmi les pièces jointes', r);

  // ----- réseau capricieux, serveur qui refuse, pièces qui disparaissent -----
  const control = (q) => fetch('http://127.0.0.1:18861/essai?' + q);
  r = await step('envoi, réponse perdue', `
    await write('Garde réponse', 'Bonjour.'); await to('ami@exemple.test;'); lose(/EmailSubmission/); send(); const says = await outcome(); heal(); await wait(500);
    return { says, sent: (await idsIn('m-sent', 'Garde réponse')).length, drafts: (await idsIn('m-drafts', 'Garde réponse')).length, open: !!$('.comp-editor') };`);
  ok(r?.says === 'Message envoyé' && r.sent === 1 && r.drafts === 0 && !r.open, 'réponse à l’envoi perdue : Harfang vérifie, et n’annonce pas un échec', r);
  r = await step('envoi, demande perdue', `
    await write('Garde demande', 'Bonjour.'); await to('ami@exemple.test;'); block(/EmailSubmission/); send(); const says = await outcome(); heal();
    const out = { says, sent: (await idsIn('m-sent', 'Garde demande')).length, drafts: (await idsIn('m-drafts', 'Garde demande')).length, free: !$('.comp-editor').inert && !$('.comp-bar .btn.primary').disabled };
    await more(' Encore.'); send(); out.again = await outcome(); await wait(500); out.sentAfter = (await idsIn('m-sent', 'Garde demande')).length; return out;`);
  ok(/Envoi impossible/.test(r?.says || '') && r.sent === 0 && r.drafts === 1 && r.free && r.again === 'Message envoyé' && r.sentAfter === 1, 'demande d’envoi perdue : échec annoncé, le texte reste modifiable et repart', r);
  r = await step('envoi incertain', `
    const st = window.setTimeout, fast = { 1200: 40, 2800: 40, 5500: 40, 12000: 40, 20000: 40 }; window.setTimeout = (f, ms, ...a) => st(f, fast[ms] || ms, ...a);
    const cutAfterSend = () => { let down = false; window.fetch = async (u, o) => { if (!/api.jmap/.test(u)) return net.real(u, o); if (down) throw new TypeError('Failed to fetch'); const x = await net.real(u, o); if (/EmailSubmission/.test(o.body)) { down = true; throw new TypeError('Failed to fetch'); } return x; }; };
    await write('Garde incertain', 'Bonjour.'); await to('ami@exemple.test;'); cutAfterSend(); send(); const says = await outcome(); heal();
    const out = { says, status: $('.comp-status').textContent, sent: (await idsIn('m-sent', 'Garde incertain')).length };
    send(); out.again = await outcome(); await wait(500); out.closed = !$('.comp-editor'); out.sentAfter = (await idsIn('m-sent', 'Garde incertain')).length;
    await write('Garde retouché', 'Bonjour.'); await to('ami@exemple.test;'); cutAfterSend(); send(); await outcome(); heal(); await more(' Une retouche.'); send(); const d = await until(() => dlg(), 9000); out.asks = d?.querySelector('h2').textContent; out.kept = (await idsIn('m-sent', 'Garde retouché')).length;
    byText('.dlg-actions button', 'Envoyer encore', d)?.click(); await until(() => !$('.comp-editor'), 9000); await wait(500); out.both = (await idsIn('m-sent', 'Garde retouché')).length; window.setTimeout = st; return out;`);
  ok(/ne sait pas si le message est parti/.test(r?.says || '') && r.status === 'Envoi à vérifier' && r.again === 'Message envoyé' && r.closed && r.sent === 1 && r.sentAfter === 1, 'réseau coupé pendant l’envoi : le doute est dit, et renvoyer ne double pas le message', r);
  ok(/déjà parti/.test(r?.asks || '') && r.kept === 1 && r.both === 2, '… s’il a été retouché depuis, on demande ; la première copie n’est jamais retirée', r);
  r = await step('brouillon, réponse perdue', `
    await write('Garde brouillon', 'Un. '); lose(/"create":/); await until(() => /non enregistré/.test($('.comp-status').textContent), 9000); heal(); await more('Deux.'); await saved(); await wait(500);
    const out = { drafts: (await idsIn('m-drafts', 'Garde brouillon')).length, html: (await stored('m-drafts', 'Garde brouillon')).html }; await shut(); return out;`);
  ok(r?.drafts === 1 && /Un\. Deux\./.test(r.html), 'réponse à l’enregistrement perdue : pas de brouillon en double', r);
  await step('boîte pleine', `await write('Garde pleine', 'Première version. '); await saved(); await wait(300);`);
  await control('plein');
  r = await step('boîte pleine', `await more('Suite.'); await until(() => /non enregistré/.test($('.comp-status').textContent), 9000); await wait(300); return { n: (await idsIn('m-drafts', 'Garde pleine')).length, html: (await stored('m-drafts', 'Garde pleine'))?.html };`);
  await control('');
  const room = await step('boîte pleine', `await more(' Fin.'); await saved(); await wait(400); const x = await stored('m-drafts', 'Garde pleine'); await shut(); return x;`);
  ok(r?.n === 1 && /Première version/.test(r.html) && room?.n === 1 && /Première version\. Suite\. Fin\./.test(room.html), 'enregistrement refusé par le serveur : la version précédente du brouillon n’est pas retirée', { r, room });
  await step('longue rédaction', `await write('Garde longue', 'Début. '); await drop('rapport.txt', 'contenu important'); await saved(); await wait(400);`);
  await control('expire');
  r = await step('longue rédaction', `await more('Milieu. '); await saved(); await wait(400); await more('Fin.'); await saved(); await wait(400); const x = await stored('m-drafts', 'Garde longue'); await shut(); return x;`);
  ok(r?.n === 1 && r.atts === 'rapport.txt=contenu important' && /Fin\./.test(r.html), 'longue rédaction : la pièce jointe survit à l’expiration de son dépôt', r);
  r = await step('brouillon rouvert', `
    folder('Brouillons').click(); (await until(() => row('Garde longue'))).click(); await until(() => $('.comp-editor')); await more('Un de plus. '); await saved(); await wait(400); await more('Et un autre.'); await saved(); await wait(400);
    const x = await stored('m-drafts', 'Garde longue'); return { ...x, shown: $$('.comp-atts .att-name').map((e) => e.textContent).join() };`);
  ok(r?.n === 1 && r.atts === 'rapport.txt=contenu important' && /Et un autre/.test(r.html) && r.shown === 'rapport.txt', 'brouillon rouvert puis retouché deux fois : la pièce jointe suit', r);
  await control('oublie=' + r?.parts?.[0]?.blobId);
  r = await step('pièce perdue', `
    clearToasts(); await more(' Toujours là.'); await saved(); const out = { says: toasts(), mark: $('.comp-atts .att.is-gone')?.textContent, html: (await stored('m-drafts', 'Garde longue')).html };
    await to('ami@exemple.test;'); send(); out.refused = await until(() => toasts(), 9000); out.open = !!$('.comp-editor') && !$('.comp-editor').inert; $('.comp-atts .att .ibtn').click(); send(); out.sent = await until(() => /Message envoyé/.test(toasts()), 9000); await until(() => !$('.comp-editor'));
    folder('Boîte de réception').click(); await until(() => row('Hydro')); return out;`);
  ok(/« rapport\.txt » n’existe plus/.test(r?.says || '') && /introuvable/.test(r.mark || '') && /Toujours là/.test(r.html) && /n’existe plus/.test(r.refused || '') && r.open && r.sent, 'pièce jointe perdue : le texte est enregistré, la pièce est signalée, rien ne part sans elle', r);
  r = await step('courriel piégé', `
    const secret = (await net.real('/api/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/pdf' }, body: 'SECRET' }).then((x) => x.json())).blobId;
    const html = '<p>Bonjour</p><img src="/api/blob/' + secret + '/secret.pdf?type=application%2Fpdf" width="300"><img src="' + location.origin + '/api/blob/' + secret + '/autre.pdf" width="300">';
    await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: [{ name: 'Piège', email: 'piege@ailleurs.test' }], to: [], subject: 'Garde piège', htmlBody: [{ partId: 'h', type: 'text/html' }], bodyValues: { h: { value: html } } } } }, 's']]);
    await open('Garde piège'); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(200); await more('Réponse.'); send(); await until(() => /Message envoyé/.test(toasts()), 9000); await wait(500);
    const x = await stored('m-sent', 'Garde piège'); return { atts: x?.parts.length, leak: x?.html.includes(secret) };`);
  ok(r?.atts === 0 && !r.leak, 'un courriel piégé ne fait pas joindre à la réponse une pièce d’un autre message', r);
  r = await step('image collée puis déplacée', `
    await write('Garde image', 'Avant '); const png = await picture(30, 30); $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: bring(png), bubbles: true, cancelable: true }));
    const img = await until(() => $('.comp-editor img')), shown = img.getAttribute('src'); await saved(); await wait(300); const first = await stored('m-drafts', 'Garde image');
    img.remove(); await more('Après '); document.execCommand('insertHTML', false, '<img src="' + shown + '">'); await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await wait(400); await shut();
    folder('Brouillons').click(); (await until(() => row('Garde image'))).click(); const again = await until(() => $('.comp-editor img')); await wait(300); const src = again.getAttribute('src'); again.remove();
    await more('Fin '); document.execCommand('insertHTML', false, '<img src="' + location.origin + src + '">'); await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await wait(400); await more('.'); await saved(); await wait(400);
    const x = await stored('m-drafts', 'Garde image'); await shut(); folder('Boîte de réception').click(); await until(() => row('Hydro'));
    return { first: first.parts.map((p) => p.disposition + ' ' + p.size).join(), path: src.startsWith('/api/'), parts: x.parts.map((p) => p.disposition + ' ' + p.size).join(), cid: /src="cid:/.test(x.html), link: /api.blob|blob:|data:/.test(x.html), size: png.size };`);
  ok(r?.first === 'inline ' + r?.size && r.path && r.parts === r.first && r.cid && !r.link, 'image coupée puis collée ailleurs dans le texte, aussitôt ou dans un brouillon rouvert : elle part avec le message', r);
  r = await step('envoyé d’un autre appareil', `
    const now = Date.now, later = (ms) => { Date.now = () => now() + ms; };
    const elsewhere = async (subject) => { await write(subject, 'Début. '); await saved(); await wait(300); const [id] = await idsIn('m-drafts', subject); await jm([['Email/set', { accountId: 'a1', update: { [id]: { mailboxIds: { 'm-sent': true }, keywords: { $seen: true } } } }, 's']]); };
    await elsewhere('Garde ailleurs'); later(60000); clearToasts(); await more('Suite.'); await saved(); await wait(300); const out = { says: toasts(), sent: (await idsIn('m-sent', 'Garde ailleurs')).length, drafts: (await idsIn('m-drafts', 'Garde ailleurs')).length };
    await to('ami@exemple.test;'); send(); const d = await until(() => dlg(), 9000); out.asks = d?.querySelector('h2').textContent; byText('.dlg-actions button', 'Annuler', d)?.click(); await wait(300); out.stays = !!$('.comp-editor') && !$('.comp-editor').inert; await shut(); Date.now = now;
    await elsewhere('Garde corbeille ailleurs'); $('.comp-bar .ibtn[aria-label="Supprimer le brouillon"]').click(); (await until(() => dlg())).querySelector('.btn.primary').click(); await until(() => !$('.comp-editor')); await wait(700);
    out.safe = (await idsIn('m-sent', 'Garde corbeille ailleurs')).length; out.trash = (await idsIn('m-trash', 'Garde corbeille ailleurs')).length; return out;`);
  ok(/déjà été envoyé/.test(r?.says || '') && r.sent === 1 && r.drafts === 1 && /déjà parti/.test(r.asks || '') && r.stays, 'brouillon envoyé d’un autre appareil : la copie envoyée reste, et on est prévenu', r);
  ok(r?.safe === 1 && r.trash === 0, '… et supprimer le brouillon resté ouvert ici n’y touche pas', r);
  r = await step('courriel à cadres', `
    await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: [{ name: 'Cadres', email: 'cadres@exemple.test' }], to: [], subject: 'Garde cadres', htmlBody: [{ partId: 'h', type: 'text/html' }], bodyValues: { h: { value: '<html><head><title>x</title></head><frameset cols="50%,50%"><frame src="a.html"><frame src="b.html"></frameset></html>' } } } } }, 's']]);
    await open('Garde cadres'); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); const opened = !!(await until(() => $('.comp-editor'))); if (opened) await shut(); return opened;`);
  ok(r, 'répondre à un courriel à cadres', r);
  r = await step('copier sans HTTPS', `
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); const real = document.execCommand.bind(document); let got = ''; document.execCommand = (c, ...a) => { if (c !== 'copy') return real(c, ...a); const e = document.activeElement; got = e.value?.slice(e.selectionStart, e.selectionEnd) || ''; return true; };
    $('.top-actions .ibtn[aria-label="Paramètres"]').click(); const d = await until(() => dlg()); byText('.set-tab', 'À propos', d).click(); const b = await until(() => byText('button', 'Copier ces informations', d)); clearToasts(); b.focus(); b.click(); const says = await until(() => toasts(), 3000);
    const out = { says, got: got.split('\\n')[0], place: document.activeElement === b, left: $$('textarea', d).length }; delete document.execCommand; delete navigator.clipboard; await closeAll(); return out;`);
  ok(r?.says === 'Informations copiées' && /^Harfang \d/.test(r.got) && r.place && !r.left, '« Copier ces informations » fonctionne aussi sans HTTPS', r);

  // ----- images des modèles et des signatures -----
  await step('modèle avec image', `
    await write('Garde modèle source', 'Texte du modèle '); $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: bring(await picture(1600, 400)), bubbles: true, cancelable: true })); await until(() => $('.comp-editor img')); await saved();
    byText('.comp-tools button', 'Modèles').click(); (await item('Enregistrer comme modèle')).click(); const d = await until(() => dlg()); type(d.querySelector('input'), 'Avec image'); d.querySelector('form').requestSubmit(); await until(() => /enregistré/.test(toasts())); await wait(1800); await shut();`);
  await control('expire');
  if (browser.engine === 'chrome') { await browser.send('Network.enable'); await browser.send('Network.clearBrowserCache'); }
  await browser.run(`const lang = localStorage.getItem('harfang.prefs'); localStorage.clear(); ${PREFS}`); // un autre appareil
  await browser.open(A + '/', 2500);
  r = await step('modèle avec image', `
    await until(() => rows() > 3); await write('Garde modèle', ''); byText('.comp-tools button', 'Modèles').click(); clearToasts(); (await item('Avec image')).click(); const img = await until(() => $('.comp-editor img')?.naturalWidth && $('.comp-editor img'));
    const shown = img?.naturalWidth, says = toasts(); await more(' Suite.'); await saved(); await wait(500); const x = await stored('m-drafts', 'Garde modèle'); await shut();
    return { shown, says, n: x.n, part: x.parts.map((p) => p.disposition + ' ' + p.type + ' ' + (p.size < 80000)).join(), cid: /src="cid:/.test(x.html), raw: /data:image|api.blob/.test(x.html), text: /Texte du modèle/.test(x.html) };`);
  ok(r?.shown > 100 && r.shown <= 1000 && !r.says && /^inline image\/(png|jpeg) true$/.test(r.part) && r.cid && !r.raw && r.text, 'modèle avec une image : utilisable sur un autre appareil, longtemps après ; l’image part comme une pièce', r);
  r = await step('ancien modèle', `
    const ui = await module('ui.js'), up = await net.real('/api/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'image/png' }, body: await picture(40, 40) }).then((x) => x.json());
    ui.prefs.templates = [...ui.prefs.templates, { name: 'Ancien', html: 'Ancien <img src="/api/blob/' + up.blobId + '/logo.png?type=image%2Fpng">' }]; ui.savePrefs(); await wait(1600);
    await write('Garde ancien', ''); byText('.comp-tools button', 'Modèles').click(); (await item('Ancien')).click(); await until(() => $('.comp-editor img')); await wait(1800); await shut(); const html = (await api('/api/prefs', null, 'GET')).prefs.templates.find((x) => x.name === 'Ancien').html;
    ui.prefs.templates = ui.prefs.templates.filter((x) => !/Ancien|Avec image/.test(x.name)); ui.savePrefs(); await wait(1600); return { whole: /src="data:image\\/png/.test(html), link: /api.blob/.test(html) };`);
  ok(r?.whole && !r.link, 'ancien modèle, dont l’image n’était qu’un lien : elle y est écrite dès qu’on s’en sert', r);
  r = await step('signature avec image', `
    const section = async () => { $('.top-actions .ibtn[aria-label="Paramètres"]').click(); const d = await until(() => dlg()); byText('.set-tab', 'Rédaction', d).click(); return until(() => $('.sig-edit', d)); };
    let ed = await section(); ed.focus(); ed.innerHTML = '<b>Camille</b>'; getSelection().selectAllChildren(ed); getSelection().collapseToEnd(); const photo = await photograph(1400, 600);
    const e = new ClipboardEvent('paste', { clipboardData: bring(photo), bubbles: true, cancelable: true }); ed.dispatchEvent(e); const img = await until(() => ed.querySelector('img'), 15000); await wait(1800);
    const out = { heavy: photo.size > 200000, took: e.defaultPrevented, width: img.getAttribute('width'), size: Math.round(img.getAttribute('src').length / 1000) };
    document.execCommand('insertHTML', false, '<img src="https://exemple.test/logo.png" alt="Logo du site">'); ed.dispatchEvent(new Event('input', { bubbles: true })); await wait(1800); await closeAll();
    out.kept = (await api('/api/prefs', null, 'GET')).prefs.signatures.i1; out.site = /https:\\/\\/exemple\\.test\\/logo\\.png/.test(out.kept); out.name = /<b>Camille<\\/b>/.test(out.kept); out.kept = out.kept.length; return out;`);
  ok(r?.heavy && r.took && r.width === '320' && r.size < 112 && r.kept < 115000 && r.name, 'photo collée dans la signature : allégée, et gardée sur le serveur', r);
  ok(r?.site, 'image d’un site dans la signature : gardée, au lieu d’être remplacée par son nom', r);
  await browser.run(`localStorage.clear(); ${PREFS}`);
  await browser.open(A + '/', 2500);
  r = await step('message signé', `
    await until(() => rows() > 3); const ui = await module('ui.js'); ui.prefs.signatures.i1 = ui.prefs.signatures.i1.replace(/<img src="https[^>]*>/, ''); await write('Garde signée', 'Bonjour. '); const shown = !!(await until(() => $('.comp-editor img')?.naturalWidth)); await saved(); await wait(500); await more('Encore.'); await saved(); await wait(500);
    const x = await stored('m-drafts', 'Garde signée'); await shut(); ui.prefs.signatures = {}; ui.savePrefs(); await wait(1600); return { shown, n: x.n, parts: x.parts.map((p) => p.disposition).join(), cid: /src="cid:/.test(x.html), raw: /data:image/.test(x.html) };`);
  ok(r?.shown && r.n === 1 && r.parts === 'inline' && r.cid && !r.raw, 'signature avec image : elle part comme une pièce, que Gmail et Outlook affichent', r);
  r = await step('collage d’un tableur', `
    await write('Garde tableur', ''); const d = bring(await picture(20, 20)); d.setData('text/html', '<table><tr><td>Total</td><td>12</td></tr></table>'); const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }); $('.comp-editor').dispatchEvent(e);
    const d2 = bring(await picture(20, 20)); d2.setData('text/html', '<img src="https://exemple.test/x.png">'); const e2 = new ClipboardEvent('paste', { clipboardData: d2, bubbles: true, cancelable: true }); $('.comp-editor').dispatchEvent(e2); await wait(300);
    const out = { table: e.defaultPrevented, picture: e2.defaultPrevented, images: $$('.comp-editor img').length }; await saved(); await shut(); return out;`);
  ok(r && !r.table && r.picture && r.images === 1, 'coller depuis un tableur : le tableau, et non son image', r);
  r = await step('images collées d’ailleurs', `
    await write('Garde ailleurs images', 'Texte '); const url = URL.createObjectURL(await picture(50, 50)); clearToasts(); $('.comp-editor').insertAdjacentHTML('beforeend', '<img src="' + url + '"><img src="file:///C:/image001.png"><img src="https://exemple.test/site.png">');
    $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })); await until(() => /n’a pas pu être reprise/.test(toasts())); await saved(); await wait(500);
    const x = await stored('m-drafts', 'Garde ailleurs images'), out = { parts: x.parts.map((p) => p.disposition).join(), site: /src="https:\\/\\/exemple\\.test\\/site/.test(x.html), broken: /file:|blob:/.test(x.html) }; await shut(); return out;`);
  ok(r?.parts === 'inline' && r.site && !r.broken, 'images collées d’un autre logiciel : reprises si on peut les lire, sinon retirées et dites', r);
  r = await step('image et envoi rapide', `
    const ui = await module('ui.js'); await write('Garde rapide', 'Voici : '); await to('ami@exemple.test;'); const slowUp = window.fetch; slowUpload(1500);
    $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: bring(await picture(60, 60)), bubbles: true, cancelable: true })); const at = !!$('.comp-editor img'); send(); await until(() => /Message envoyé/.test(toasts()), 15000); heal(); await wait(600);
    const x = await stored('m-sent', 'Garde rapide'); return { at, parts: x.parts.map((p) => p.disposition).join(), cid: /src="cid:/.test(x.html) };`);
  ok(r?.at && r.parts === 'inline' && r.cid, 'image collée puis envoi aussitôt : elle paraît tout de suite, et le message l’attend', r);
  r = await step('image lente à déposer', `
    await write('Garde lente', 'Voici : '); slowUpload(9000);
    $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: bring(await picture(60, 60)), bubbles: true, cancelable: true })); await more('texte à garder.'); const t0 = Date.now(); await saved(); const before = await stored('m-drafts', 'Garde lente'), ms = Date.now() - t0;
    for (let i = 0; i < 80 && !(await stored('m-drafts', 'Garde lente'))?.parts.length; i++) await wait(200); await wait(500); heal(); const after = await stored('m-drafts', 'Garde lente'); await shut();
    return { ms, text: /texte à garder/.test(before?.html), early: before?.parts.length, broken: /blob:/.test(before?.html), n: after?.n, parts: after?.parts.map((p) => p.disposition).join() };`);
  ok(r?.ms < 6000 && r.text && r.early === 0 && !r.broken && r.n === 1 && r.parts === 'inline', 'image lente à déposer : le texte est enregistré sans l’attendre, puis l’image le rejoint', r);
  r = await step('réglages trop lourds', `
    const ui = await module('ui.js'); ui.prefs.templates = [{ name: 'Lourd', html: '' }]; ui.prefs.templates[0].html = 'x'.repeat(ui.prefsRoom() - 300); ui.savePrefs(); await wait(2200); await write('Garde place', ''); $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: bring(await picture(900, 300)), bubbles: true, cancelable: true })); await until(() => $('.comp-editor img'));
    byText('.comp-tools button', 'Modèles').click(); (await item('Enregistrer comme modèle')).click(); const d = await until(() => dlg()); type(d.querySelector('input'), 'De trop'); clearToasts(); d.querySelector('form').requestSubmit(); const says = await until(() => toasts(), 9000); await saved(); await shut();
    const out = { says, n: ui.prefs.templates.length }; ui.prefs.templates = []; ui.savePrefs(); await wait(1800); out.left = (await api('/api/prefs', null, 'GET')).prefs.templates.length; return out;`);
  ok(/toute la place prévue/.test(r?.says || '') && r.n === 1 && r.left === 0, 'signatures et modèles trop lourds : refusé clairement, au lieu de bloquer les réglages', r);

  r = await step('règle et dossier renommé', `
    const m = await module('rules.js'); await m.loadRules(); await m.saveRule({ id: 'rx', name: 'Vers le chalet', enabled: true, match: 'all', conds: [{ field: 'from', op: 'is', value: 'maude@exemple.test' }], move: 'm-chalet', stop: true });
    const before = await script(); let d = await folderAct('Projets', 'Renommer'); type(d.querySelector('input'), 'Travaux'); d.querySelector('form').requestSubmit(); await until(() => folder('Travaux'));
    for (let i = 0; i < 40 && !/Travaux/.test(await script()); i++) await wait(100); const after = await script();
    d = await folderAct('Factures', 'Renommer'); type(d.querySelector('input'), 'Comptes'); d.querySelector('form').requestSubmit(); await until(() => folder('Comptes')); await wait(700);
    return { before: /fileinto "Projets\\/Chalet"/.test(before), after: /fileinto "Travaux\\/Chalet"/.test(after), stale: /"Projets/.test(after), same: (await script()) === after };`);
  ok(r?.before && r.after && !r.stale, 'renommer un dossier : la règle qui range dans un de ses sous-dossiers suit', r);
  ok(r?.same, 'renommer un dossier sans règle ne touche pas au script', r);
  r = await step('deux appareils', `
    const before = (await api('/api/prefs', null, 'GET')).prefs || {}; const ui = await module('ui.js'); ui.prefs.templates = [{ name: 'Du poste', html: 'x' }]; ui.savePrefs(); await wait(1700);
    const now = (await api('/api/prefs', null, 'GET')).prefs; await api('/api/prefs', { ...now, signatures: { ...now.signatures, i1: 'Signature du téléphone' }, templates: [...now.templates, { name: 'Du téléphone', html: 'y' }] }, 'PUT');
    $('.lh-sort').click(); (await item('Taille')).click(); await wait(1800); const after = (await api('/api/prefs', null, 'GET')).prefs, here = { signature: ui.prefs.signatures.i1, modeles: ui.prefs.templates.map((x) => x.name).join() };
    $('.lh-sort').click(); (await item('Date')).click(); await until(() => row('Hydro')); await wait(1500);
    return { signature: after.signatures?.i1, modeles: after.templates.map((x) => x.name).join(), sort: after.sort, here };`);
  ok(r?.signature === 'Signature du téléphone' && r.modeles === 'Du poste,Du téléphone' && r.sort === 'size', 'deux appareils : changer un réglage n’efface pas ce que l’autre a enregistré', r);
  ok(r?.here.signature === 'Signature du téléphone' && r.here.modeles === 'Du poste,Du téléphone', '… et ce poste reçoit ce que l’autre a changé', r?.here);

  r = await step('messages reportés, dossier renommé', `
    row('Sophie').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); const id = row('Sophie').dataset.id; (await item('Reporter')).click(); (await item('Dans trois heures')).click(); await until(() => folder('Reportés'));
    const d = await folderAct('Reportés', 'Renommer'); type(d.querySelector('input'), 'Plus tard'); d.querySelector('form').requestSubmit(); await until(() => folder('Plus tard')); await wait(1600);
    const e = (await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['keywords', 'mailboxIds'] }, 'e']]))[0][1].list[0], kw = Object.keys(e.keywords).find((k) => k.startsWith('harfang-snooze-')), there = Object.keys(e.mailboxIds)[0];
    await jm([['Email/set', { accountId: 'a1', update: { [id]: { ['keywords/' + kw]: null, ['keywords/harfang-snooze-' + Math.floor(Date.now() / 1000 - 60)]: true } } }, 's']]); return { there, id };`);
  await browser.open(A + '/', 3200);
  const back = await step('messages reportés, dossier renommé', `await until(() => rows() > 3); for (let i = 0; i < 40; i++) { const e = (await jm([['Email/get', { accountId: 'a1', ids: ['${r?.id}'], properties: ['mailboxIds'] }, 'e']]))[0][1].list[0]; if (e.mailboxIds['m-inbox']) return true; await wait(150); } return false;`);
  ok(r?.there && r.there !== 'm-inbox' && back, 'dossier des messages reportés renommé : ils reviennent quand même', { r, back });

  r = await step('dossier ouvert supprimé ailleurs', `
    const made = (await jm([['Mailbox/set', { accountId: 'a1', create: { n: { name: 'Éphémère' } } }, 's']]))[0][1].created.n.id; (await until(() => folder('Éphémère'))).click(); await until(() => $('.lh-top h1').textContent === 'Éphémère'); await wait(500); clearToasts();
    await jm([['Mailbox/set', { accountId: 'a1', destroy: [made] }, 's']]); await until(() => $('.lh-top h1').textContent === 'Boîte de réception' && rows() > 10); return { title: $('.lh-top h1').textContent, rows: rows(), says: toasts() };`);
  ok(r?.title === 'Boîte de réception' && r.rows > 10 && /« Éphémère » n’existe plus/.test(r.says), 'dossier ouvert supprimé ailleurs : on le dit, et la boîte de réception s’affiche pour de bon', r);

  await step('dossier renommé ailleurs', `await jm([['Mailbox/set', { accountId: 'a1', update: { 'm-chalet': { name: 'Cabane' } } }, 's']]);`);
  await browser.open(A + '/', 2200);
  r = await step('dossier renommé ailleurs', `
    await until(() => rows() > 3); for (let i = 0; i < 40 && !/Cabane/.test(await script()); i++) await wait(100); const s = await script(), active = (await jm([['SieveScript/get', { accountId: 'a1' }, 's']]))[0][1].list.map((x) => x.name + x.isActive).join();
    clearToasts(); if (!folder('Cabane')) folder('Travaux').querySelector('.twisty').click(); const d = await folderAct('Cabane', 'Supprimer le dossier'); d.querySelector('.btn.primary').click(); const says = await until(() => /Vers le chalet/.test(toasts()) && toasts());
    return { followed: /fileinto "Travaux\\/Cabane"/.test(s), active, says, gone: !/fileinto/.test((await script()).replace(/require[^;]*;/, '')) };`);
  ok(r?.followed && r.active === 'harfangtrue', 'dossier renommé par un autre logiciel : le script est remis à jour à l’ouverture', r);
  ok(r?.says && r.gone, 'supprimer un dossier : la règle qui s’en servait est signalée et ne le vise plus', r);

  await browser.viewport(1100, 520);
  r = await step('position de lecture', `
    await open('Fin de semaine'); for (const m of $$('.msg:not(.is-open) .msg-head')) { m.click(); await wait(350); }
    const sc = () => $('.rd-scroll'); sc().scrollTop = 1e6; await wait(300); const before = sc().scrollTop;
    document.activeElement.blur(); key('s'); await wait(700); const after = sc().scrollTop, on = !!$('.rd-head .ibtn.flagged'); key('s'); await wait(400);
    return { before, after, on };`);
  ok(r?.before > 100 && Math.abs(r.after - r.before) <= 2 && r.on, 'poser un indicateur ne déplace pas la lecture', r);
  await browser.viewport(1360, 860);

  r = await step('place du clavier', `
    const where = () => (document.activeElement === document.body ? 'perdue' : (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).trim().slice(0, 30));
    const c = byText('.chips .chipbtn', 'Non lus'); c.focus(); c.click(); await wait(900); const a = where(); byText('.chips .chipbtn', 'Tous').click(); await until(() => row('Hydro'));
    await open('Hydro'); const b = $('.cmdbar .cmd[data-k="pin"]'); b.focus(); b.click(); await wait(900); const bb = where(); $('.cmdbar .cmd[data-k="pin"]').click(); await wait(600);
    // Les dossiers sont dans le tiroir « Tous les dossiers » : Échap le referme et rend le clavier au bouton ; un choix l'envoie à l'onglet du dossier.
    const all = $('.ftab-all'); all.focus(); all.click(); await wait(300); const opened = all.getAttribute('aria-expanded');
    byText('.nav [role=treeitem]', 'Archives').focus(); key('Escape'); await wait(300); const closed = where() + '|' + $('.ftab-all').getAttribute('aria-expanded');
    $('.ftab-all').click(); await wait(300); const f = byText('.nav [role=treeitem]', 'Archives'); f.focus(); f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(900); const d = where();
    byText('.nav [role=treeitem]', 'Boîte de réception').click(); await until(() => row('Hydro'));
    return { filtre: a, bouton: bb, dossier: d, tiroir: opened + '|' + closed };`);
  ok(r?.filtre === 'Non lus' && /[ÉEée]pingler/.test(r.bouton) && /Archives/.test(r.dossier), 'le clavier garde sa place après une action', r);
  ok(r?.tiroir === 'true|Tous les dossiers|false', 'tiroir des dossiers : Échap le referme et rend le clavier au bouton qui l’a ouvert', r);

  r = await step('recherche par date', `
    const real = window.fetch; let body = ''; window.fetch = (u, o) => { if (/"before"/.test(o?.body || '')) body = o.body; return real(u, o); };
    const s = $('form.search input'); s.value = 'avant:2026-11-29'; s.form.requestSubmit(); await until(() => body); window.fetch = real;
    s.value = ''; s.form.requestSubmit(); await until(() => row('Hydro'));
    return /"before":"([^"]+)"/.exec(body)?.[1];`);
  ok(r === '2026-11-29T05:00:00Z', 'recherche par date : minuit, heure locale', r);

  const spot = await step('fenêtre', `
    $('.search-adv').click(); const d = await until(() => dlg()); await wait(250); const i = $$('input.field', d)[0]; type(i, 'un nom saisi');
    const a = i.getBoundingClientRect(), b = d.getBoundingClientRect(); return { x: a.left + a.width - 20, y: a.top + a.height / 2, out: b.left - 60 };`);
  const mouse = (type, x, y) => browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  await mouse('mousePressed', spot.x, spot.y); await mouse('mouseMoved', spot.x - 60, spot.y); await mouse('mouseMoved', spot.out, spot.y); await mouse('mouseReleased', spot.out, spot.y); await sleep(250);
  const dragged = await step('fenêtre', 'return !!dlg();');
  await mouse('mousePressed', spot.out, spot.y); await mouse('mouseReleased', spot.out, spot.y); await sleep(250);
  r = await step('fenêtre', `const kept = !!dlg(); await closeAll();
    const box = document.querySelector('.top-actions .ibtn[aria-label="Paramètres"]'); box.click(); await until(() => dlg()); await wait(450); const b = dlg().getBoundingClientRect(); return { kept, x: b.left - 40, y: b.top + 60 };`);
  await mouse('mousePressed', r.x, r.y); await mouse('mouseReleased', r.x, r.y); await sleep(300);
  ok(dragged && r.kept && (await step('fenêtre', 'const closed = !dlg(); await closeAll(); return closed;')), 'fenêtres : ni un glissement ni un clic à côté n’effacent une saisie ; les réglages se ferment d’un clic à côté', { dragged, kept: r.kept });

  r = await step('contact', `
    const id = (await jm([['ContactCard/set', { accountId: 'a1', create: { n: { '@type': 'Card', version: '1.0', kind: 'individual', addressBookIds: { ab1: true }, name: { full: 'Zoé Essai', components: [{ kind: 'given', value: 'Zoé' }, { kind: 'surname', value: 'Essai' }] },
      emails: { a: { address: 'zoe@maison.test', contexts: { private: true } }, b: { address: 'zoe@travail.test', contexts: { work: true } }, c: { address: 'zoe@trois.test' } },
      phones: { a: { number: '+1 514 555 0100', features: { mobile: true } }, b: { number: '+1 514 555 0199' } }, organizations: { o: { name: 'Société', units: [{ name: 'Ventes' }] } } } } }, 's']]))[0][1].created.n.id;
    $$('.module')[1].click(); (await until(() => byText('.c-row', 'Zoé Essai'))).click(); await wait(250);
    $('.c-actions .ibtn[aria-label="Modifier"]').click(); const d = await until(() => dlg()); await wait(200);
    const mails = $$('input[type=email]', d).length; type($$('input[type=tel]', d)[1], '+1 418 555 0199'); type(d.querySelector('textarea'), 'Une note'); d.querySelector('form').requestSubmit(); await wait(1200);
    const c = (await jm([['ContactCard/get', { accountId: 'a1', ids: [id] }, 'g']]))[0][1].list[0];
    return { mails, emails: Object.values(c.emails).map((e) => e.address + Object.keys(e.contexts || {})), phones: Object.values(c.phones).map((p) => p.number + Object.keys(p.features || {})), parts: c.name.components?.length, unit: c.organizations.o?.units?.[0]?.name, note: Object.values(c.notes || {})[0]?.note };`);
  ok(r?.mails === 3 && r.emails.join() === 'zoe@maison.testprivate,zoe@travail.testwork,zoe@trois.test' && r.phones.join() === '+1 514 555 0100mobile,+1 418 555 0199' && r.parts === 2 && r.unit === 'Ventes' && r.note === 'Une note', 'modifier un contact ne perd ni courriel, ni téléphone, ni étiquette', r);

  r = await step('agenda', `
    const day = new Date(); const start = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-15T10:00:00';
    const id = (await jm([['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', calendarIds: { cal1: true }, title: 'Garde agenda', start, timeZone: 'Europe/Paris', duration: 'PT1H', locations: { x: { '@type': 'Location', name: 'Salle', rel: 'start' }, y: { '@type': 'Location', name: 'Autre' } } } } }, 's']]))[0][1].created.n.id;
    $$('.module')[2].click(); (await until(() => byText('.cal-ev', 'Garde agenda'))).click(); let d = await until(() => dlg()); await wait(200);
    type(d.querySelector('input[type=text]'), 'Garde agenda 2'); d.querySelector('form').requestSubmit(); await until(() => byText('.cal-ev', 'Garde agenda 2'));
    const e = (await jm([['CalendarEvent/get', { accountId: 'a1', ids: [id] }, 'g']]))[0][1].list[0];
    byText('.cal-ev', 'Garde agenda 2').click(); d = await until(() => dlg()); await wait(200); byText('button', 'Supprimer', d).click(); await wait(400);
    const asked = $$('dialog[open]').length === 2; await closeAll();
    const left = (await jm([['CalendarEvent/get', { accountId: 'a1', ids: [id] }, 'g']]))[0][1].list.length; $$('.module')[0].click(); await until(() => row('Hydro'));
    return { title: e.title, zone: e.timeZone, start: e.start === start, places: Object.keys(e.locations).length, asked, left };`);
  ok(r?.title === 'Garde agenda 2' && r.zone === 'Europe/Paris' && r.start && r.places === 2, 'modifier un événement ne touche qu’à ce qui a changé', r);
  ok(r?.asked && r.left === 1, 'supprimer un événement demande confirmation', r);

  await browser.viewport(390, 700, true);
  await browser.open(A + '/', 2200);
  r = await step('téléphone, rédaction', `
    (await until(() => row('Hydro'))).click(); await until(() => $('.msg-actions .ibtn')); await wait(500); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(500);
    const s = $('.comp-bar .btn[aria-label="Joindre"] svg').getBoundingClientRect(), e = $('.comp-editor');
    const out = { icon: Math.round(s.width), over: e.scrollWidth - e.clientWidth }; $('.comp-bar .ibtn.only-mobile').click(); await until(() => !$('.comp-editor')); return out;`);
  ok(r?.icon >= 14, 'téléphone : le bouton « Joindre » montre son icône', r);
  ok(r?.over <= 2, 'téléphone : le message cité tient dans l’écran', r);
  r = await step('téléphone, hauteur de l’écran', `
    const lines = '<p>Une ligne du message.</p>'.repeat(40) + '<p id="fin">Fin du message</p>', out = {};
    for (const [name, css, style] of [['style', 'min-height:100vh', ''], ['feuille', '', '<style>.h{height:60dvh}@media screen{.h{min-height:50vh}}</style>'], ['vmax', 'min-height:80vmax', '']])
      await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: { $seen: true }, from: [{ name: 'Écran ' + name, email: 'e@x.test' }], to: [], subject: 'Garde écran ' + name, htmlBody: [{ partId: 'h', type: 'text/html' }], bodyValues: { h: { value: style + '<div class="h" style="' + css + '">Image</div>' + lines } } } } }, 's']]);
    $('.rd-head .ibtn')?.click();
    for (const name of ['style', 'feuille', 'vmax']) {
      (await until(() => row('Garde écran ' + name))).click(); await until(() => $('.reader iframe.mailframe')?.contentDocument?.getElementById('fin')); await wait(900);
      const f = $('.reader iframe.mailframe'), d = f.contentDocument; out[name] = { whole: f.clientHeight >= d.getElementById('fin').getBoundingClientRect().bottom, inner: d.documentElement.scrollHeight - d.documentElement.clientHeight, hero: Math.round(d.querySelector('.h').getBoundingClientRect().height) }; const h1 = f.clientHeight; await wait(700); out[name].still = f.clientHeight === h1; $('.rd-head .ibtn').click(); await until(() => !$('.reader iframe.mailframe'));
    } return out;`);
  ok(r && ['style', 'feuille', 'vmax'].every((n) => r[n].whole && r[n].inner <= 1 && r[n].still && r[n].hero > 150 && r[n].hero < 1200), 'courriel réglé sur la hauteur de l’écran : affiché en entier, sans défiler dans le message', r);
  // Toucher : WebKit sur Mac n'a pas d'évènements tactiles à imiter.
  if (chromeOnly('téléphone : après un appui long, le toucher suivant ouvre bien le message')) {
    r = await step('téléphone, appui long', `
      $('.rd-head .ibtn')?.click(); await until(() => row('Hydro')); await wait(400); const el = row('Hydro');
      const touch = (type) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: el, clientX: 200, clientY: 200 })] }));
      touch('touchstart'); await wait(700); touch('touchend'); const menu = !!$('.menu'); $('.menu')?.remove(); await closeAll();
      touch('touchstart'); touch('touchend'); el.click(); await wait(700);
      return { menu, opened: document.body.classList.contains('reading') };`);
    ok(r?.menu && r.opened, 'téléphone : après un appui long, le toucher suivant ouvre bien le message', r);
  }
  await browser.viewport(1360, 860);

  // ----- session expirée -----
  r = await step('session expirée, rédaction', `
    const t0 = performance.now(), trail = [], who = (x) => x ? [x.tagName, x.className].join('.').slice(0, 40) : '-';
    const note = (e) => { trail.push([Math.round(performance.now() - t0), e.type, who(e.target), who(e.relatedTarget)].join(' ')); if (trail.length > 16) trail.shift(); };
    document.addEventListener('focusin', note, true); document.addEventListener('focusout', note, true);
    await write('Garde session', 'Début du texte. '); const ed = $('.comp-editor'); await saved(); await api('/api/logout'); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Dernières frappes. ');
    const d = await locked(); if (!d) return null;
    const look = () => { const s = getComputedStyle($('#app')); return s.visibility + s.opacity; }, out = { hidden: (await until(() => look() === 'hidden0' && look(), 3000)) || look(), name: d.querySelector('input[name=username]').value, title: document.title };
    await answer(d, 'mauvais'); out.refused = await until(() => d.querySelector('.form-error').textContent); d.dispatchEvent(new Event('cancel', { cancelable: true })); d.close(); await wait(200); out.stays = !!dlg()?.matches('.relogin');
    $('.comp-status').textContent = ''; await answer(d, 'demo'); await until(() => !dlg()); out.back = look(); out.resumed = !!(await saved()); out.drafts = (await idsIn('m-drafts', 'Dernières frappes')).length;
    out.focus = document.activeElement === $('.comp-editor');
    if (!out.focus) {
      out.where = [document.activeElement?.tagName, document.activeElement?.className, !!document.activeElement?.closest('dialog')].join(' ');
      out.same = ed === $('.comp-editor'); out.page = [document.hasFocus(), document.visibilityState, /de nouveau connecté/.test(toasts())].join(' ');
      const t1 = performance.now(); out.late = (await until(() => document.activeElement === $('.comp-editor'), 3000)) ? Math.round(performance.now() - t1) : -1; out.trail = trail.slice();
    }
    document.removeEventListener('focusin', note, true); document.removeEventListener('focusout', note, true);
    // Le curseur s'est perdu et la personne se remet à écrire : sa première touche (« / », un raccourci ailleurs) le ramène,
    // sans ouvrir la recherche, et son texte va à sa place.
    document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    $('.comp-status').textContent = ''; document.execCommand('insertText', false, 'Et la suite.'); await saved(); out.more = (await idsIn('m-drafts', 'Et la suite')).length; out.text = $('.comp-editor').textContent.replace(/\u00a0/g, ' ');
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return out;`);
  ok(r?.hidden === 'hidden0' && r.name === 'demo@exemple.test' && r.title === 'Harfang' && r.refused === 'Identifiants refusés' && r.stays, 'session expirée pendant une rédaction : mot de passe redemandé sur place, courrier caché', r);
  ok(r?.back === 'visible1' && r.resumed && r.drafts === 1 && r.more === 1 && /Début du texte\. Dernières frappes\. Et la suite\./.test(r.text), '… puis la rédaction reprend, dernières frappes comprises, et la suite va à sa place', r);
  ok(r && (r.focus || r.late >= 0), '… le curseur revient de lui-même dans le texte', r && { focus: r.focus, late: r.late, where: r.where, same: r.same, page: r.page, trail: r.trail });
  if (r && !r.focus) console.log(`   (curseur revenu ${r.late >= 0 ? `${r.late} ms après la vérification` : 'jamais en 3 s'} ; ${r.page})`);
  r = await step('session expirée, envoi', `
    const ui = await module('ui.js'); ui.prefs.undoSend = '5'; await write('Garde envoi', 'À envoyer.'); const i = $('.comp-fields .recips input'); i.focus(); i.value = 'ami@exemple.test;'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150);
    $('.comp-bar .btn.primary').click(); await until(() => /5 secondes/.test(toasts())); await api('/api/logout');
    const d = await locked(12000); if (!d) return null; clearToasts(); await answer(d, 'demo'); const says = await until(() => /Message envoyé/.test(toasts()) && toasts(), 9000); ui.prefs.undoSend = '0';
    return { says, sent: (await idsIn('m-sent', 'Garde envoi')).length, drafts: (await idsIn('m-drafts', 'Garde envoi')).length };`);
  ok(r?.says && r.sent === 1 && r.drafts === 0, 'session expirée pendant le délai d’annulation : le message part après la reconnexion', r);
  r = await step('page à l’arrière-plan', `
    await write('Garde arrière-plan', 'Tapé juste avant de changer d’application.'); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await wait(900);
    const n = (await idsIn('m-drafts', 'juste avant')).length; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return n;`);
  ok(r === 1, 'passer à une autre application enregistre le brouillon aussitôt', String(r));
  const asked = await step('session expirée, lecture', `await api('/api/logout'); const b = $('.top-actions .ibtn[aria-label="Actualiser"]'); clearToasts();
    window.__avant = performance.getEntriesByType('resource').length; setTimeout(() => b?.click(), 50); return { clicked: !!b };`);
  // (La page se recharge : on regarde de loin, le temps qu'il faut.)
  for (let i = 0; i < 40 && !(await browser.run(MORE + `return !!$('.login-card input[type=password]');`).catch(() => false)); i++) await sleep(300);
  r = await step('session expirée, lecture : écran', `const login = !!$('.login-card input[type=password]'); let netMod = null; if (!login) try { netMod = await module('net.js'); } catch {}
    return { login, dialog: dlg() ? dlg().getAttribute('aria-label') || dlg().className : '', composer: !!$('.composer'), started: !!$('.top-actions'),
      down: netMod?.netDown?.(), toasts: toasts(), calls: window.__avant === undefined ? 'rechargée' : performance.getEntriesByType('resource').slice(window.__avant).map((e) => e.name.replace(location.origin, '')).slice(-8).join(' ') };`);
  ok(asked?.clicked && r?.login && !r.dialog, 'session expirée sans rien en cours : retour à l’écran de connexion', { ...asked, ...r });
  await login(A);

  // ----- anglais, déconnexion pendant le délai d'annulation, panne -----
  await browser.run(`localStorage.setItem('harfang.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('harfang.prefs')), lang: 'en' }));`);
  await browser.open(A + '/', 2200);
  r = await step('anglais', `
    await until(() => rows() > 3); document.activeElement.blur(); key('?'); const d = await until(() => dlg()); const keys = $$('kbd', d).map((k) => k.textContent).join(' '); await closeAll();
    return { keys, tip: $('.cmdbar .cmd[data-k="trash"]').title };`);
  ok(/Del/.test(r?.keys || '') && /Esc/.test(r.keys) && /Ctrl \+ Enter/.test(r.keys) && !/Suppr|Échap|Entrée/.test(r.keys + r.tip), 'en anglais, les touches portent leur nom anglais', r);
  await browser.run(`localStorage.setItem('harfang.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('harfang.prefs')), lang: 'fr' }));`);
  await browser.open(A + '/', 2200);
  await rawReload('déconnexion', `
    await until(() => rows() > 3); (await module('ui.js')).prefs.undoSend = '30'; await write('Garde déconnexion', 'Bonjour.');
    const i = $('.comp-fields .recips input'); i.focus(); i.value = 'ami@exemple.test;'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150);
    $('.comp-bar .btn.primary').click(); await until(() => /30 secondes/.test(toasts())); $('.top-actions .account').click(); (await item('Se déconnecter')).click(); await wait(2500);`, 1500, MORE);
  r = await step('déconnexion', `
    const out = !!(await until(() => $('.login-card input[type=password]'))), kept = JSON.parse(localStorage.getItem('harfang.prefs')), left = { contacts: localStorage.getItem('harfang.contacts'), templates: kept.templates.length, signatures: Object.keys(kept.signatures).length, lang: kept.lang };
    await api('/api/login', { username: 'demo@exemple.test', password: 'demo', remember: true });
    return { out, left, sent: (await idsIn('m-sent', 'Garde déconnexion')).length, drafts: (await idsIn('m-drafts', 'Garde déconnexion')).length };`);
  ok(r?.out && r.sent === 1 && r.drafts === 0, 'se déconnecter pendant le délai d’annulation : le message part d’abord', r);
  ok(r && !r.left.contacts && !r.left.templates && !r.left.signatures && r.left.lang === 'fr', 'se déconnecter ne laisse rien de personnel dans le navigateur, sauf les réglages de l’appareil', r?.left);
  mock.kill(); await sleep(400);
  await browser.open(A + '/', 2500);
  r = await step('panne', `return { retry: !!byText('.login-card button', 'Réessayer'), password: !!$('.login-card input[type=password]'), text: $('.login-card .form-error')?.textContent, out: !!byText('.login-card button', 'Se déconnecter') };`);
  ok(r?.retry && !r.password && r.out && /injoignable/.test(r.text), 'serveur de courriel arrêté : dit clairement, sans redemander le mot de passe', r);
  mock = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18861', MOCK_LANG: 'fr', MOCK_ARCHIVE: 'none' });
  await up(18861);
  r = await step('reprise', `byText('.login-card button', 'Réessayer').click(); await until(() => rows() > 3, 9000); return rows();`);
  ok(r > 3, '« Réessayer » rouvre la boîte dès que le serveur répond', r);
  r = await step('sans archives', `
    clearToasts(); row('Hydro').querySelector('.row-actions button[aria-label="Archiver"]').click(); const d = await until(() => dlg()), asked = d?.querySelector('h2').textContent; d.querySelector('.btn.primary').click();
    const toast = await until(() => /Déplacé/.test(toasts()) && toasts()); clearToasts();
    await until(() => byText('.nav [role=treeitem]', 'Archives')); row('Maude').querySelector('.row-actions button[aria-label="Archiver"]').click(); const again = await until(() => dlg() || /Déplacé/.test(toasts()));
    return { asked, toast, again: again === true };`);
  ok(/Créer un dossier/.test(r?.asked || '') && /Archives/.test(r.toast) && r.again, 'archiver sur un compte sans archives : le dossier est proposé une fois, puis sert', r);

  // =====================================================================================================
  // Grosse boîte, sur un serveur qui refuse plus de 500 objets par demande
  // =====================================================================================================
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18863', MOCK_LANG: 'fr', MOCK_BIG: '1', MOCK_LIMIT: '1', MOCK_ARCHIVE: 'all' });
  start('server.js', { PORT: '18862', JMAP_URL: 'http://127.0.0.1:18863', IMAP_HOST: '', DATA_DIR: tmp('harfang-garde-gros-'), LOG_LEVEL: 'off' });
  await up(18863); await up(18862);
  await login('http://127.0.0.1:18862');
  r = await step('grosse boîte', `
    const fill = async (n) => { for (let i = 0; i < 60 && rows() < n; i++) { $('.rows').scrollTop = 1e7; await wait(250); } return rows(); };
    const n = await fill(380), last = $$('.rows .row').pop().dataset.id; $('.rows').scrollTop = 1e7; await wait(300); const top = $('.rows').scrollTop;
    await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, from: [{ name: 'Nouveau', email: 'n@exemple.test' }], to: [], subject: 'Tout nouveau', bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']]);
    const seen = !!(await until(() => row('Tout nouveau'), 12000));
    return { n, seen, kept: !!$('.rows .row[data-id="' + last + '"]'), moved: Math.abs($('.rows').scrollTop - top) };`);
  ok(r?.n >= 380 && r.seen && r.kept && r.moved < 400, 'liste déroulée loin : elle s’actualise sans perdre sa place', r);
  r = await step('actions groupées', `
    clearToasts(); $('.lh-top .check').click(); await wait(500); const sel = $$('.rows .row.is-checked').length; $('.cmdbar .cmd[data-k="archive"]').click();
    await until(() => /déplacées|Trop|requestTooLarge/.test(toasts()), 15000);
    const arch = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-archive' }, limit: 2000 }, 'q']]))[0][1].ids.length; return { sel, toast: toasts(), arch };`);
  ok(r?.sel > 300 && /déplacées/.test(r.toast) && r.arch > 600, 'actions groupées : autant de messages qu’il faut, par lots', r);
  ok(/« Tous les messages »/.test(r?.toast || ''), 'archiver sans dossier d’archives, comme chez Gmail : vers « Tous les messages »', r);

  // =====================================================================================================
  // Serveur IMAP : recherche dans tous les dossiers, dossiers renommés, copies d'un même message
  // =====================================================================================================
  const imap = await fauxImap({ boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash'], ['Junk', '\\Junk'], ['Archive', '\\Archive'], ['Projets'], ['Projets/Terrasse'], ['Lent']] });
  const ago = (h) => new Date(Date.now() - h * 3600e3);
  for (let i = 0; i < 12; i++) imap.add('INBOX', { subject: 'Reçu ' + i, name: 'Personne ' + i, text: i === 3 ? 'Une aubergine.' : 'Rien.', date: ago(i + 1), flags: ['\\Seen'] });
  for (let i = 0; i < 5; i++) imap.add('Projets/Terrasse', { subject: 'Terrasse ' + i, text: i === 2 ? 'Deux aubergines.' : 'Rien.', date: ago(100 + i), flags: ['\\Seen'] });
  imap.add('Lent', { subject: 'Très lent', text: 'Une aubergine.', date: ago(200), flags: ['\\Seen'] });
  imap.add(['INBOX', 'Projets'], { subject: 'En deux endroits', text: 'Le même message.', date: ago(0.5), flags: ['\\Seen'] });
  imap.slow = { Lent: 4000 };
  start('server.js', { PORT: '18867', JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(imap.port), IMAP_SECURITY: 'none', SMTP_SECURITY: 'none', SIEVE_HOST: 'off', DATA_DIR: tmp('harfang-garde-imap-'), LOG_LEVEL: 'off' });
  await up(18867);
  await login('http://127.0.0.1:18867');
  r = await step('recherche IMAP', `
    await until(() => rows() > 8); const s = $('form.search input'); s.value = 'aubergine'; s.form.requestSubmit(); await until(() => row('Reçu 3') && rows() === 1); byText('.chips .chipbtn', 'Tous les dossiers').click();
    await until(() => row('Terrasse 2')); const out = { partial: $$('.rows .row:not(.skel)').length, note: $('.lh-note')?.textContent };
    const t0 = Date.now(); row('Terrasse 2').click(); await until(() => $('.reader iframe.mailframe')?.contentDocument?.body?.textContent.includes('Deux aubergines')); out.opened = Date.now() - t0; out.still = !!$('.lh-note');
    await until(() => row('Très lent'), 9000); await until(() => !$('.lh-note')); out.all = $$('.rows .row').map((x) => x.querySelector('.row-subj').textContent).join(); out.open = !!$('.reader iframe.mailframe') && $('.rows .row.is-open')?.textContent.includes('Terrasse 2');
    s.value = ''; s.form.requestSubmit(); await until(() => rows() > 8); return out;`);
  ok(r?.partial === 2 && /Recherche en cours/.test(r.note) && r.opened < 2500 && r.still, 'IMAP, tous les dossiers : premiers résultats aussitôt, et un message s’ouvre pendant la recherche', r);
  ok(r?.all === 'Reçu 3,Terrasse 2,Très lent' && r.open, 'IMAP, tous les dossiers : la liste se complète sans fermer le message ouvert', r);
  r = await step('dossier IMAP renommé', `
    folder('Projets').querySelector('.folder-more').click(); (await item('Ajouter aux favoris')).click(); await wait(300);
    if (!folder('Terrasse')) folder('Projets').querySelector('.twisty').click(); folder('Terrasse').click(); await until(() => row('Terrasse 0')); row('Terrasse 0').click(); await until(() => $('.reader iframe.mailframe'));
    const d = await folderAct('Projets', 'Renommer'); type(d.querySelector('input'), 'Travaux'); d.querySelector('form').requestSubmit(); await until(() => folder('Travaux') && !folder('Projets')); await until(() => row('Terrasse 1')); await wait(300); clearToasts();
    const out = { favs: $('.nav [role=tree][aria-label="Favoris"]').textContent, here: $('.lh-top h1').textContent, active: $('.nav [role=treeitem][aria-selected="true"]')?.textContent };
    row('Terrasse 1').click(); await until(() => $('.reader iframe.mailframe')?.contentDocument?.body?.textContent.includes('Rien')); out.opens = /Terrasse 1/.test($('.rd-head h2')?.textContent); out.toasts = toasts(); return out;`);
  ok(/Travaux/.test(r?.favs || '') && r.here === 'Terrasse' && /Terrasse/.test(r.active) && r.opens && !r.toasts, 'IMAP : renommer un dossier garde favori, dossier ouvert et messages', r);
  r = await step('copies d’un message', `
    folder('Boîte de réception').click(); await until(() => row('En deux endroits')); folder('Travaux').click(); await until(() => row('En deux endroits') && rows() === 1); folder('Boîte de réception').click(); await until(() => rows() > 8);
    const pill = row('En deux endroits').querySelector('.pill')?.textContent || ''; row('En deux endroits').click(); await until(() => $('.msg iframe.mailframe')); await wait(400); return { pill, cards: $$('.reader .msg').length };`);
  ok(r && !r.pill && r.cards === 1, 'un message visible dans deux dossiers ne compte qu’une fois dans sa conversation', r);
  // ----- deux personnes, l'une après l'autre, sur le même navigateur -----
  // Ces appels partent de la page ouverte, qui se recharge d'elle-même dès qu'une autre personne est connectée ou que sa session
  // est fermée (c'est voulu) : l'appel peut être coupé en route. On le refait alors depuis la page rechargée.
  // (Se connecter, se déconnecter : refaire l'appel ne change rien s'il était déjà passé.)
  const fromPage = async (js) => { for (let i = 0; ; i++) { try { return await browser.run(js); } catch (e) { if (i === 2) throw e; console.log('  note : la page s’est rechargée pendant un appel ; appel refait'); await sleep(2000); } } };
  // De même, juste après un changement de personne, la page peut encore se recharger une fois pendant l'étape suivante : elle
  // est alors refaite, une fois, et le journal le dit.
  const afterSwitch = (label, body) => step(label, body).catch(async (e) => {
    if (!/navigated or closed|a changé pendant/.test(e?.message || '')) throw e;
    console.log(`  note : la page s’est rechargée pendant « ${label} » ; étape refaite`);
    await sleep(2500);
    return step(label, body);
  });
  const signin = async (name) => { await fromPage(`await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: '${name}', password: 'demo', remember: true }) });`); await browser.open('http://127.0.0.1:18867/', 2500); };
  await signin('alice@exemple.test');
  await afterSwitch('première personne', `await until(() => rows() > 8); const ui = await module('ui.js'); ui.prefs.signatures.principale = 'Signature de Alice'; ui.prefs.templates = [{ name: 'Modèle de Alice', html: 'secret' }]; ui.savePrefs(); await wait(3200);`);
  await fromPage(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } });`); // session terminée autrement que par le bouton
  imap.box('INBOX').rows = [];
  await signin('bruno@exemple.test');
  // (Le bouton est recherché de nouveau avant le clic : la page peut encore se redessiner pendant l'attente. S'il manque,
  // l'étape dit ce que la page montre à la place.)
  r = await afterSwitch('autre personne ensuite', `const shown = () => ({ sans: (document.body.innerText || '').slice(0, 200) });
    if (!(await until(() => $('.compose-btn'), 15000))) return shown(); await wait(1800); const btn = await until(() => $('.compose-btn'), 15000); if (!btn) return shown();
    btn.click(); await until(() => $('.comp-editor')); const ui = await module('ui.js');
    const out = { signature: $('.comp-editor').textContent.trim(), suggestions: $$('#harfang-contacts option').length, modeles: ui.prefs.templates.length, serveur: JSON.stringify((await api('/api/prefs', null, 'GET')).prefs || {}), theme: ui.prefs.theme }; $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return out;`);
  ok(r && !r.signature && !r.suggestions && !r.modeles && !/Alice/.test(r.serveur) && r.theme === 'dark', 'une autre personne, sur le même navigateur, n’hérite ni de la signature, ni des modèles, ni des correspondants', r);
  // Se déconnecter hors de l'étape : une fois sa session fermée, la page se recharge d'elle-même ; ici, ce rechargement ne peut
  // plus couper l'étape avant sa réponse.
  await fromPage(`await fetch('/api/logout', { method: 'POST', headers: { 'X-Harfang': '1' } });`);
  await signin('alice@exemple.test');
  r = await afterSwitch('la première revient', `await until(() => $('.compose-btn')); await wait(800); const ui = await module('ui.js'); return { signature: ui.prefs.signatures.principale, modeles: ui.prefs.templates.map((x) => x.name).join() };`);
  ok(r?.signature === 'Signature de Alice' && r.modeles === 'Modèle de Alice', '… et la première retrouve les siens', r);
  await rawReload('autre personne, autre onglet', `
    await api('/api/login', { username: 'bruno@exemple.test', password: 'demo', remember: true }); // dans un autre onglet
    const ui = await module('ui.js'); ui.prefs.templates = [...ui.prefs.templates, { name: 'Fuite', html: 'x' }]; ui.savePrefs(); await wait(6000);`, 2500, MORE);
  r = await step('autre personne, autre onglet', `await until(() => $('.compose-btn')); await wait(800); const ui = await module('ui.js'); return { here: $('.account').title, modeles: ui.prefs.templates.length, serveur: JSON.stringify((await api('/api/prefs', null, 'GET')).prefs || {}) };`);
  ok(/bruno/.test(r?.here || '') && !r.modeles && !/Alice|Fuite/.test(r.serveur), 'deux onglets, deux personnes : l’onglet resté ouvert n’écrit rien chez l’autre, et se recharge', r);
  await rawReload('déconnexion dans un autre onglet', `await api('/api/logout'); dispatchEvent(new StorageEvent('storage', { key: 'harfang.sortie', newValue: '1' })); await wait(5000);`, 2000, MORE);
  r = await step('déconnexion dans un autre onglet', `return !!$('.login-card input[type=password]') && !$('.rows');`);
  ok(r, 'se déconnecter dans un onglet ferme aussi les autres', r);
  // ----- envoi par SMTP : un destinataire refusé, puis plus de place pour la copie -----
  start('scripts/dev/smtp-sink.mjs', { SINK_PORT: '18869', IMAP_TEST_PORT: String(imap.port) });
  start('server.js', { PORT: '18868', JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(imap.port), IMAP_SECURITY: 'none', SMTP_HOST: '127.0.0.1', SMTP_PORT: '18869', SMTP_SECURITY: 'none', SIEVE_HOST: 'off', DATA_DIR: tmp('harfang-garde-smtp-'), LOG_LEVEL: 'off' });
  await up(18868);
  await login('http://127.0.0.1:18868');
  r = await step('destinataire refusé', `
    await until(() => $('.compose-btn')); await write('Garde refus', 'Bonjour.'); await to('ami@exemple.test; refuse@exemple.test;'); send(); const t = await until(() => $('.toast'), 12000); const says = t?.querySelector('span').textContent; byText('.toast button', 'Détails')?.click(); const d = await until(() => dlg(), 3000);
    const out = { says, why: d?.querySelector('.refused')?.textContent, stays: t?.dataset.stay, known: $$('#harfang-contacts option').length }; await closeAll(); clearToasts(); return out;`);
  ok(/sauf à : refuse@exemple\.test/.test(r?.says || '') && /550 5\.1\.1/.test(r.why || '') && r.stays, 'destinataire refusé par le serveur d’envoi : annoncé, avec la raison', r);
  imap.refuse.add('+Sent');
  r = await step('pas de place pour la copie', `await write('Garde copie', 'Bonjour.'); await to('ami@exemple.test;'); send(); return await until(() => toasts(), 12000);`);
  const filed = imap.box('Sent').rows.filter((x) => x.msg.subject === 'Garde copie');
  ok(r === 'Message envoyé' && filed.length === 1 && !filed[0].msg.flags.has('\\Draft') && filed[0].msg.flags.has('\\Seen') && !imap.box('Drafts').rows.some((x) => x.msg.subject === 'Garde copie'), 'pas de place pour la copie d’un envoi : le brouillon lui-même devient le message envoyé', { r, sent: filed.map((x) => [...x.msg.flags]), drafts: imap.box('Drafts').rows.map((x) => x.msg.subject) });
  imap.refuse.delete('+Sent');
  imap.close();

  // =====================================================================================================
  // Comptes locaux : rien ne passe d'un compte à l'autre
  // =====================================================================================================
  let first = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18865', MOCK_LANG: 'fr' });
  const second = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18866', MOCK_LANG: 'en' });
  start('server.js', { PORT: '18864', JMAP_URL: '', IMAP_HOST: '', DATA_DIR: tmp('harfang-garde-local-'), LOG_LEVEL: 'off' });
  await up(18864); await up(18865); await up(18866);
  const B = 'http://127.0.0.1:18864';
  await browser.open(B + '/', 900);
  await lstep('préparation', PREFS + `
    await api('/api/setup', { username: 'camille', display: 'Camille', password: 'essais-interface-1', remember: true });
    for (const [title, port, color] of [['Maison', 18865, 'coral'], ['Travail', 18866, 'teal']]) await api('/api/accounts', { kind: 'jmap', title, color, username: 'demo@exemple.test', password: 'demo', url: 'http://127.0.0.1:' + port });
    const a = await acc('Maison'), b = await acc('Travail'); localStorage.setItem('harfang.account', a);
    await api('/api/a/' + b + '/prefs', { signatures: { i1: 'Signature TRAVAIL' }, favs: ['m-archive'] }, 'PUT');
    await api('/api/a/' + a + '/prefs', { signatures: { i1: 'Signature MAISON' }, favs: [] }, 'PUT');
    await api('/api/logout', {});`);
  // Une adresse venue d'un autre site, ouverte avant d'être connecté : se connecter recharge la page, la demande reste.
  await browser.open(B + '/?mailto=' + encodeURIComponent('mailto:lea@exemple.test?subject=Depuis%20ailleurs'), 1200);
  await lstep('connexion', `await until(() => $('form input[type=password]'), 6000); type($('form input[name=username]'), 'camille'); type($('form input[type=password]'), 'essais-interface-1'); setTimeout(() => $('form').requestSubmit(), 50);`);
  // (Se connecter prend le temps qu'il faut, et recharge la page : on regarde de loin.)
  for (let i = 0; i < 80 && !(await browser.run(LOCAL + `return !!$('.comp-subject')?.value;`).catch(() => false)); i++) await sleep(300);
  r = await lstep('demande', `const objet = await until(() => $('.comp-subject')?.value, 12000), a = { objet, adresse: location.search, pour: $('.composer')?.innerText };
    $$('.comp-bar .ibtn').find((b) => /Supprimer/.test(b.title))?.click(); await wait(400); dlg()?.querySelector('form').requestSubmit(); await until(() => !$('.composer'), 5000); return a;`);
  ok(r?.objet === 'Depuis ailleurs' && r.adresse === '' && /lea@exemple\.test|Léa/.test(r.pour), 'adresse d’un autre site : elle survit à la connexion', r);
  await browser.open(B + '/', 2500);

  r = await lstep('signatures', `
    await until(() => at('Maison')); await wait(1500); const b = await acc('Travail');
    slow(b, 2500); $('button.twisty').click(); await wait(100); byText('.rail .acct', 'Travail').click(); await wait(2000); fast();
    await until(() => at('Travail'), 15000); await wait(1800); return prefsOf(b);`);
  ok(r?.signatures?.i1 === 'Signature TRAVAIL' && r.favs?.[0] === 'm-archive', 'changer vite de compte n’écrase ni signature ni favoris', r);

  r = await lstep('règles', `
    await goto('Maison'); const m = await module('rules.js'); await m.loadRules(); await m.addSender('blocked', 'indesirable@maison.test'); await m.addSender('safe', 'ami@maison.test');
    await goto('Travail'); await m.loadRules(); const seen = [...m.rules().blocked, ...m.rules().safe], safe = m.isSafe('ami@maison.test'); const added = await m.addSender('blocked', 'indesirable@travail.test');
    const b = await acc('Travail'), s = (await jm(b, [['SieveScript/get', { accountId: 'a1' }, 's']]))[0][1].list.find((x) => x.name === 'harfang');
    const script = await fetch('/api/a/' + b + '/blob/' + s.blobId + '/x.txt?type=text/plain').then((x) => x.text());
    await goto('Maison'); await m.loadRules(); return { seen, safe, added, mixed: /maison/.test(script), own: /travail/.test(script), back: m.rules().blocked };`);
  ok(r && !r.seen.length && !r.safe && r.added && !r.mixed && r.own && r.back.join() === 'indesirable@maison.test', 'les règles d’un compte restent dans ce compte', r);

  r = await lstep('annuler ailleurs', `
    await goto('Maison'); const a = await acc('Maison'), b = await acc('Travail'); clearToasts(); const id = row('Hydro').dataset.id;
    row('Hydro').querySelector('.row-actions button[aria-label="Archiver"]').click(); const undo = await until(() => byText('.toast button', 'Annuler'));
    await goto('Travail'); await jm(b, [['Email/set', { accountId: 'a1', update: { [id]: { mailboxIds: { 'm-fact': true } } } }, 's']]); undo.click(); await wait(1200);
    const box = async (x) => Object.keys((await jm(x, [['Email/get', { accountId: 'a1', ids: [id], properties: ['mailboxIds'] }, 'e']]))[0][1].list[0].mailboxIds)[0];
    return { maison: await box(a), travail: await box(b) };`);
  ok(r?.maison === 'm-inbox' && r.travail === 'm-fact', '« Annuler » vise le compte où l’action a eu lieu, pas celui qui est ouvert', r);

  r = await lstep('ouverture lente', `
    await goto('Maison'); const b = await acc('Travail'); clearToasts(); slow(b, 4000); byText('.rail .acct', 'Travail').click(); await wait(500);
    const out = { active: $('.rail .acct[aria-current="true"]')?.textContent.includes('Travail'), rows: $$('.rows .row:not(.skel)').length, says: /Ouverture/.test($('.list-head').textContent), busy: $('.rows').getAttribute('aria-busy') };
    $('.compose-btn')?.click(); key('Delete'); key('n'); await wait(300); out.quiet = !dlg() && !$('.comp-editor') && !toasts();
    byText('.rail .acct', 'Maison').click(); await until(() => at('Maison'), 9000); await wait(4500); out.stays = at('Maison') && !!row('Hydro'); fast(); return out;`);
  ok(r?.active && r.rows === 0 && r.says && r.busy === 'true' && r.quiet, 'compte lent à ouvrir : l’ancien courrier disparaît, aucun geste ne vise le mauvais compte', r);
  ok(r?.stays, 'on peut choisir un autre compte sans attendre, et y rester', r);

  r = await lstep('toutes les boîtes', `
    await goto('Maison'); const a = await acc('Maison'), b = await acc('Travail');
    slow(b, 4000); const t0 = Date.now(); $('.rail .acct').click(); await until(() => $$('.all-row').length > 0, 9000); const ms = Date.now() - t0, waits = /Travail : chargement/.test($('.all-rows').textContent); fast();
    await until(() => $$('.all-row').some((x) => /Travail/.test(x.textContent)), 9000);
    const like = () => $$('.all-row').filter((x) => /Fin de semaine/.test(x.textContent)); clearToasts();
    like()[0].querySelector('.all-actions button[aria-label="Supprimer"]').click(); const label = await until(() => toasts()); $('.all-head .ibtn').click(); await wait(1500);
    const left = like().length; byText('.toast button', 'Annuler').click(); await until(() => like().length === 1, 9000);
    const back = (await jm(a, [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox', text: 'chalet' } }, 'q']]))[0][1].ids.length;
    const victim = $$('.all-row').find((x) => /Travail/.test(x.textContent)), id = victim.dataset.id.split(':').pop(); await jm(b, [['Email/set', { accountId: 'a1', destroy: [id] }, 'd']]); clearToasts();
    victim.querySelector('.all-actions button[aria-label="Archiver"]').click(); const refused = await until(() => toasts());
    return { ms, waits, label, left, back, refused };`);
  ok(r?.ms < 3000 && r.waits, '« Toutes les boîtes » : un compte lent ne retient pas les autres', r);
  ok(/Conversation/.test(r?.label || '') && r.left === 0 && r.back === 2, '« Toutes les boîtes » : une action vaut pour toute la conversation, et s’annule', r);
  ok(/n’existe plus/.test(r?.refused || ''), '« Toutes les boîtes » : un refus du serveur n’est pas annoncé comme réussi', r);
  await browser.open(B + '/', 2500);

  r = await lstep('compte d’envoi en panne', `
    await goto('Maison'); const a = await acc('Maison'), b = await acc('Travail'); await write('Garde panne', 'Texte à garder.');
    await until(() => /enregistré/.test($('.comp-status').textContent), 9000); slow(b, 200, 502);
    const s = () => $('.comp-from[aria-label="Compte d’envoi"]'); s().value = b; s().dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => !$('.comp-editor')); await until(() => at('Maison') && $('.comp-editor'), 12000); await wait(300); const kept = $('.comp-editor')?.textContent.includes('Texte à garder'); fast();
    const count = async (x) => (await jm(x, [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts', text: 'Garde panne' } }, 'q']]))[0][1].ids.length; const one = await count(a);
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const up = await fetch('/api/a/' + a + '/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'image/png' }, body: new Blob([png], { type: 'image/png' }) }).then((x) => x.json());
    $('.comp-editor').insertAdjacentHTML('afterbegin', '<img src="/api/a/' + a + '/blob/' + up.blobId + '/image?type=image%2Fpng">'); $('.comp-editor').dispatchEvent(new Event('input', { bubbles: true }));
    s().value = b; s().dispatchEvent(new Event('change', { bubbles: true })); await until(() => at('Travail') && $('.comp-editor'), 15000);
    const moved = await until(() => $('.comp-editor img')?.getAttribute('src').startsWith('/api/a/' + b + '/blob/'), 6000); await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await wait(900);
    const out = { kept, one, moved: !!moved, text: $('.comp-editor').textContent.includes('Texte à garder'), old: await count(a), now: await count(b) };
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return out;`);
  ok(r?.kept && r.one === 1, 'choisir un compte d’envoi en panne : le message reste, avec son brouillon', r);
  ok(r?.moved && r.text && r.old === 0 && r.now === 1, 'choisir un autre compte d’envoi : texte et images suivent, le premier brouillon disparaît', r);
  r = await lstep('compte d’envoi changé, puis fermé', `
    await goto('Maison'); const a = await acc('Maison'), b = await acc('Travail'); await write('Garde changé', 'Texte important.');
    const c = document.createElement('canvas'); c.width = c.height = 30; c.getContext('2d').fillRect(0, 0, 30, 30); const png = await new Promise((yes) => c.toBlob(yes)), bring = (file) => { const d = new DataTransfer(); d.items.add(file); return d; };
    $('.composer').dispatchEvent(new DragEvent('drop', { dataTransfer: bring(new File(['contenu'], 'joint.txt', { type: 'text/plain' })), bubbles: true, cancelable: true })); await until(() => $('.comp-atts .att:not(.is-pending)'));
    $('.comp-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: bring(new File([png], 'logo.png', { type: 'image/png' })), bubbles: true, cancelable: true })); await until(() => $('.comp-editor img'));
    $('.comp-status').textContent = ''; await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await wait(600);
    $('.comp-editor').focus(); document.execCommand('insertText', false, 'Encore. '); // pas encore enregistré
    const s = $('.comp-from[aria-label="Compte d’envoi"]'); s.value = b; s.dispatchEvent(new Event('change', { bubbles: true })); await until(() => at('Travail') && $('.comp-editor')?.textContent.includes('important'), 15000);
    await until(() => $('.comp-editor img')?.getAttribute('src').startsWith('/api/a/' + b + '/')); await until(() => $('.comp-atts .att:not(.is-pending)')); $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor'), 9000); await wait(900);
    const ids = async (x) => (await jm(x, [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts', text: 'Garde changé' } }, 'q']]))[0][1].ids, now = await ids(b);
    const e = (await jm(b, [['Email/get', { accountId: 'a1', ids: now, properties: ['attachments', 'bodyValues', 'htmlBody'], fetchHTMLBodyValues: true }, 'e']]))[0][1].list[0];
    return { old: (await ids(a)).length, now: now.length, parts: e?.attachments.map((x) => x.disposition + ' ' + x.size).sort().join(), text: /Encore\\./.test(Object.values(e?.bodyValues || {}).map((v) => v.value).join('')), size: png.size };`);
  ok(r?.old === 0 && r.now === 1 && r.text && r.parts === 'attachment 7,inline ' + r.size, 'changer de compte d’envoi puis fermer aussitôt : le message est gardé, avec sa pièce jointe et son image', r);

  r = await lstep('écrire, puis changer de compte', `
    await goto('Maison'); clearToasts(); await write('Garde en attente', 'Texte qui attend.'); byText('.rail .acct', 'Travail').click(); await until(() => at('Travail'), 12000);
    const dit = await until(() => toasts(), 6000); $$('.toast').find((x) => /attend/.test(x.textContent))?.querySelector('.linkbtn').click(); await until(() => at('Maison') && $('.comp-editor')?.textContent.includes('qui attend'), 12000); await wait(300); const texte = $('.comp-editor')?.textContent;
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); clearToasts(); return { dit, texte };`);
  ok(/« Garde en attente » attend dans les brouillons de « Maison »/.test(r?.dit || '') && /Texte qui attend/.test(r.texte || ''), 'changer de compte en écrivant : Harfang dit où le message attend, et y ramène', r);

  r = await lstep('session expirée, comptes locaux', `
    await goto('Maison'); const a = await acc('Maison'); await write('Garde session locale', 'Début. '); await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await api('/api/logout'); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Fin de phrase.');
    const d = await until(() => dlg()?.matches('.relogin') && dlg(), 9000); if (!d) return null; const name = d.querySelector('input[name=username]').value;
    $('.comp-status').textContent = ''; d.querySelector('input[name=password]').value = 'essais-interface-1'; d.querySelector('form').requestSubmit(); await until(() => !dlg()); await until(() => /enregistré/.test($('.comp-status').textContent), 9000);
    const left = (await jm(a, [['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts' } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'preview'] }, 'e']]))[1][1].list.map((x) => x.subject + ' : ' + x.preview);
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return { name, left, n: left.filter((x) => /Garde session locale : .*Fin de phrase/.test(x)).length };`);
  ok(r?.name === 'camille' && r.n === 1, 'comptes locaux : se reconnecter sur place, sans rien perdre', r);
  await lstep('autre personne', `await api('/api/admin/users', { username: 'autre', display: 'Autre', password: 'essais-interface-2', role: 'user' });`);
  await rawReload('autre personne', `
    await goto('Maison'); await write('Garde autre personne', 'Texte privé.'); await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await api('/api/logout'); $('.comp-editor').focus(); document.execCommand('insertText', false, ' Encore.');
    await until(() => dlg()?.matches('.relogin'), 9000); await api('/api/login', { username: 'autre', password: 'essais-interface-2' }); dispatchEvent(new Event('focus'));`, 2500, LOCAL);
  r = await lstep('autre personne', `return { text: document.body.textContent.includes('Texte privé'), welcome: /Bienvenue, Autre/.test(document.body.textContent), dialog: !!dlg() };`);
  ok(r && !r.text && r.welcome && !r.dialog, 'si une autre personne s’est connectée entre-temps, elle ne voit rien de la page', r);
  await browser.run(`await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'camille', password: 'essais-interface-1', remember: true }) });`);
  await browser.open(B + '/', 2500);

  // Hors ligne, puis tous les serveurs de courriel arrêtés, pendant qu'on passe d'un compte à l'autre.
  await lstep('hors ligne', `await goto('Maison'); window.__page = 1;`);
  // Le réseau coupé : seul Chrome sait le faire.
  if (chromeOnly('changer de compte hors ligne')) {
    const line = (offline) => browser.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await browser.send('Network.enable');
    await line(true);
    r = await lstep('hors ligne', `clearToasts(); byText('.rail .acct', 'Travail').click(); await until(() => $('.login-card'), 9000); await wait(300); return { same: window.__page, text: $('.login-card')?.textContent, toasts: toasts() };`);
    await line(false);
    const resumed = await lstep('de nouveau en ligne', `await until(() => at('Travail'), 12000); return { same: window.__page, at: at('Travail') };`);
    ok(r?.same === 1 && /Connexion au serveur impossible/.test(r.text) && !r.toasts && resumed?.same === 1 && resumed.at, 'changer de compte hors ligne : la page reste, le dit, et ouvre le compte voulu dès que le réseau revient', { r, resumed });
  }
  await lstep('comptes en panne', `await goto('Maison'); window.__n = 0; const real = window.fetch; window.fetch = (...a) => { if (String(a[0]).includes('/api/')) window.__n++; return real(...a); };`);
  first.kill(); second.kill(); await sleep(400);
  r = await lstep('comptes en panne', `byText('.rail .acct', 'Travail').click(); await until(() => $('.login-card'), 9000); await wait(2000); return { same: window.__page, n: window.__n, text: $('.login-card')?.textContent };`);
  first = start('scripts/mock-jmap.mjs', { MOCK_PORT: '18865', MOCK_LANG: 'fr' }); await up(18865);
  const again = await lstep('un serveur est revenu', `byText('.login-card button', 'Réessayer').click(); await until(() => at('Maison'), 12000); return { same: window.__page, at: at('Maison') };`);
  ok(r?.same === 1 && r.n < 60 && /injoignable.*Réessayer/.test(r.text) && again?.same === 1 && again.at, 'tous les comptes en panne : l’écran le dit, sans rappeler les serveurs sans fin, et permet de réessayer', { r, again });

  r = await lstep('couleurs', `$('.rail .acct.add').click(); const d = await until(() => dlg()); const l = $$('.swatch-btn', d).map((x) => x.getAttribute('aria-label')).join(); await closeAll(); await api('/api/accounts/' + await acc('Travail'), null, 'DELETE'); return l;`);
  ok(r === 'Or,Corail,Turquoise,Violet,Vert,Bleu,Rose,Gris', 'couleurs des pastilles nommées en français', r);
  first.kill(); await sleep(400);
  await browser.open(B + '/', 3500);
  r = await lstep('seul compte en panne', `return { text: $('.login-card .form-error')?.textContent, password: !!$('.login-card input[type=password]'), buttons: $$('.login-card button').map((x) => x.textContent.trim()).join('|') };`);
  ok(/injoignable/.test(r?.text || '') && !r.password && /Réessayer\|Régler ce compte\|Ajouter un autre compte/.test(r.buttons), 'seul compte en panne : réessayer, le régler ou en ajouter un autre', r);
} catch (e) { crash(e); }

await finish();

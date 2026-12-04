// Les images des courriels, dans un vrai navigateur : bloquées sans rien demander à personne ; affichées d'un clic, ou d'elles-mêmes
// pour les personnes connues et pour la liste des images permises ; jamais dans les indésirables ni d'un expéditeur que le serveur
// n'a pas pu confirmer ; toujours par le serveur Harfang, pour que l'expéditeur ne voie jamais l'appareil. Les pixels espions ne
// sont jamais chargés. Puis la même chose sans relais (IMAGE_PROXY=off).
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import http from 'node:http';
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9350);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const ui = () => module('ui.js');
  const maude = [{ name: 'Maude Gagnon', email: 'maude@exemple.test' }], me = [{ name: 'Moi', email: 'demo@exemple.test' }];
  const make = async (o, box = 'm-inbox') => (await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { [box]: true }, keywords: {}, from: [{ name: 'Inconnue', email: 'inconnue@boutique.test' }], to: [{ email: 'demo@exemple.test' }], ...o } } }, 's']]))[0][1].created.n.id;
  const html = (h) => ({ bodyValues: { h: { value: h } }, htmlBody: [{ partId: 'h', type: 'text/html' }] });
  const refresh = () => $('.top-actions .ibtn').click();
  const show = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && $('.msg-actions .ibtn')); await wait(400); };
  const receive = async (subject, o) => { await make({ subject, ...o }); refresh(); await show(subject); };
  const frame = () => $('.reader iframe.mailframe')?.contentDocument;
  const banner = () => $('.reader .banner.is-pictures');
  const offers = () => $$('.reader .banner.is-pictures button').map((b) => b.textContent);
  const srcs = () => [...(frame()?.images || [])].map((i) => i.getAttribute('src'));
  const loaded = () => [...(frame()?.images || [])].map((i) => i.naturalWidth).join();
  const folder = (name) => byText('.nav [role=treeitem]', name);
  const serverPrefs = async () => (await api('/api/prefs', null, 'GET')).prefs || {};
`;
const step = (label, body) => raw(label, body, MORE);
const LOGIN = PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`;
// Le « Web » : un serveur d'images qui note qui lui demande quoi.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const asked = [];
const pics = http.createServer((q, r) => {
  asked.push({ path: q.url, ua: q.headers['user-agent'] || '', referer: q.headers.referer || '', origin: q.headers.origin || '', cookie: q.headers.cookie || '' });
  r.writeHead(200, { 'Content-Type': 'image/png' }); r.end(PNG);
});
await new Promise((go) => pics.listen(0, '127.0.0.1', go));
const I = 'http://127.0.0.1:' + pics.address().port, J = JSON.stringify, paths = () => asked.map((x) => x.path);

let r;
try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18941', MOCK_LANG: 'fr' });
  // Le relais refuse d'ordinaire les adresses du réseau de la maison : ici, le « Web » est sur le poste même.
  start('server.js', { PORT: '18940', JMAP_URL: 'http://127.0.0.1:18941', IMAP_HOST: '', DATA_DIR: tmp('harfang-images-'), LOG_LEVEL: 'off', IMAGE_PROXY_PRIVATE: 'on' });
  await up(18941); await up(18940);
  const A = 'http://127.0.0.1:18940';
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(LOGIN);
  await browser.open(A + '/', 2500);
  await step('début', `await until(() => rows() > 3);`);

  // ----- un inconnu -----
  r = await step('bloquées', `await receive('Premier message', html(${J(`<p>Bonjour</p><img src="${I}/inconnue.png"><p>fin</p>`)})); await until(() => /fin/.test(frame()?.body?.textContent || '')); await wait(1200); return { offers: offers() };`);
  ok(J(r?.offers) === J(['Afficher les images', 'Toujours pour inconnue@boutique.test', 'Toujours pour boutique.test']) && !asked.length, 'un inconnu : un bandeau, avec « toujours » pour l’adresse et pour son domaine ; rien n’est demandé à personne', [r, asked]);
  r = await step('afficher', `byText('.reader button', 'Afficher les images').click(); await until(() => loaded() === '1', 6000); return { srcs: srcs(), loaded: loaded(), banner: !!banner() };`);
  ok(r?.loaded === '1' && !r.banner && r.srcs[0] === `${A}/api/img?u=${encodeURIComponent(I + '/inconnue.png')}` && J(paths()) === J(['/inconnue.png']) && /Harfang/.test(asked[0].ua) && !asked[0].referer && !asked[0].origin && !asked[0].cookie,
    'afficher : l’image passe par le serveur Harfang ; l’expéditeur ne voit ni l’appareil, ni d’où l’on vient', [r, asked]);
  r = await step('toujours', `await receive('Deuxième message', html(${J(`<p>Re</p><img src="${I}/encore.png">`)})); await wait(500); $('.reader .banner.is-pictures button[data-always="inconnue@boutique.test"]').click(); await until(() => loaded() === '1', 6000);
    const t = toasts(), u = await ui(); await u.flushPrefs(); return { list: u.prefs.imagesFrom, banner: !!banner(), toast: t, server: (await serverPrefs()).imagesFrom };`);
  ok(J(r?.list) === J(['inconnue@boutique.test']) && J(r.server) === J(r.list) && !r.banner && /Les images de inconnue@boutique\.test s’afficheront désormais/.test(r.toast) && /Annuler/.test(r.toast),
    '« toujours pour » cette adresse : ses images s’affichent, et le choix suit la personne d’un appareil à l’autre', r);
  await browser.open(A + '/', 2500);
  r = await step('retour', `await until(() => rows() > 3); await receive('Troisième message', html(${J(`<p>3</p><img src="${I}/trois.png">`)})); await until(() => loaded() === '1', 6000); return { banner: !!banner(), loaded: loaded() };`);
  ok(r?.loaded === '1' && !r.banner, '… et le reste après un rechargement', r);

  // ----- un domaine -----
  r = await step('domaine', `await receive('Nouveautés de la librairie', { from: [{ name: 'Librairie', email: 'nouvelles@infolettre.librairie.test' }], ...html(${J(`<p>Livres</p><img src="${I}/livre.png">`)}) }); await wait(500); const a = offers();
    await receive('Salut de Gmail', { from: [{ name: 'Ami', email: 'ami.inconnu@gmail.com' }], ...html(${J(`<p>Salut</p><img src="${I}/ami.png">`)}) }); await wait(500); const b = offers();
    await show('Nouveautés de la librairie'); $('.reader .banner.is-pictures button[data-always="@librairie.test"]').click(); await until(() => loaded() === '1', 6000);
    await receive('Promotion de la librairie', { from: [{ name: 'Librairie', email: 'promo@librairie.test' }], ...html(${J(`<p>Promo</p><img src="${I}/promo.png">`)}) }); await until(() => loaded() === '1', 6000);
    return { a, b, banner: !!banner(), list: (await ui()).prefs.imagesFrom };`);
  ok(J(r?.a) === J(['Afficher les images', 'Toujours pour nouvelles@infolettre.librairie.test', 'Toujours pour librairie.test']) && J(r.b) === J(['Afficher les images', 'Toujours pour ami.inconnu@gmail.com']) && !r.banner && r.list.includes('@librairie.test') && !paths().includes('/ami.png'),
    '« toujours pour » un domaine : proposé pour une maison, jamais pour Gmail ; il vaut aussi pour ses sous-domaines', [r, paths()]);

  // ----- les personnes connues -----
  r = await step('connue', `const app = await module('app.js'), known = await until(() => app.knownAddr('maude@exemple.test'), 12000);
    await receive('Photo de Maude', { from: maude, ...html(${J(`<p>Photo</p><img src="${I}/maude.png">`)}) }); await until(() => loaded() === '1', 6000); return { known: !!known, banner: !!banner(), loaded: loaded() };`);
  ok(r?.known && r.loaded === '1' && !r.banner && paths().includes('/maude.png'), 'une personne à qui l’on a écrit : ses images s’affichent d’elles-mêmes, par le serveur', r);
  r = await step('demander', `const u = await ui(); u.prefs.images = 'ask'; u.savePrefs(); await receive('Maude, encore', { from: maude, ...html(${J(`<p>Encore</p><img src="${I}/maude2.png">`)}) }); await wait(900);
    const out = { offers: offers() }; u.prefs.images = 'known'; u.savePrefs(); return out;`);
  ok(r?.offers?.[0] === 'Afficher les images' && !paths().includes('/maude2.png'), '« Toujours demander » : même une personne connue passe par le bandeau', r);
  r = await step('soi-même', `await receive('De moi ?', { from: me, ...html(${J(`<p>Moi</p><img src="${I}/moi.png">`)}) }); await wait(900); const a = !!banner();
    await receive('De moi, vraiment', { from: me, ...html(${J(`<p>Moi</p><img src="${I}/moi2.png">`)}), 'header:Authentication-Results': 'mx.exemple.test; dkim=pass header.d=exemple.test; spf=pass; dmarc=pass header.from=exemple.test' });
    await until(() => loaded() === '1', 6000); return { a, b: !!banner() };`);
  ok(r?.a && !r.b && !paths().includes('/moi.png') && paths().includes('/moi2.png'), 'sa propre adresse, la plus usurpée : seulement quand le serveur a confirmé le message', [r, paths()]);
  r = await step('indésirable', `await make({ subject: 'Maude en indésirable', from: maude, ...html(${J(`<p>Pub</p><img src="${I}/pourriel.png">`)}) }, 'm-junk'); folder('Courrier indésirable').click(); await show('Maude en indésirable'); await wait(900);
    const out = { offers: offers(), text: banner()?.textContent || '' };
    await make({ subject: 'Envoyé avec image', from: me, to: maude, keywords: { $seen: true }, ...html(${J(`<p>Envoyé</p><img src="${I}/envoye.png">`)}) }, 'm-sent'); folder('Éléments envoyés').click(); await show('Envoyé avec image'); await until(() => loaded() === '1', 6000);
    out.sent = !banner(); folder('Boîte de réception').click(); await until(() => row('Photo de Maude')); return out;`);
  ok(J(r?.offers) === J(['Afficher les images']) && /jamais d’elles-mêmes dans les indésirables/.test(r.text) && !paths().includes('/pourriel.png') && r.sent && paths().includes('/envoye.png'),
    'dans les indésirables, même d’une personne connue : jamais d’elles-mêmes ; dans ses propres envois, si', [r, paths()]);
  r = await step('usurpée', `const forged = 'mx.exemple.test; spf=fail smtp.mailfrom=pirate.test; dmarc=fail (p=reject) header.from=exemple.test';
    await receive('Facture de Maude', { from: maude, ...html(${J(`<p>Payez</p><img src="${I}/faux.png">`)}), 'header:Authentication-Results': forged }); await wait(900);
    const out = { offers: offers(), text: banner()?.textContent || '' }, u = await ui(); u.prefs.trusted = { ...u.prefs.trusted, 'maude@exemple.test': 2 }; u.savePrefs();
    await receive('Facture de Maude, bis', { from: maude, ...html(${J(`<p>Payez</p><img src="${I}/faux2.png">`)}), 'header:Authentication-Results': forged }); await until(() => loaded() === '1', 6000);
    out.after = !banner(); u.prefs.trusted = Object.fromEntries(Object.entries(u.prefs.trusted).filter(([k]) => k !== 'maude@exemple.test')); u.savePrefs(); return out;`);
  ok(J(r?.offers) === J(['Afficher les images']) && /n’a pas pu confirmer que ce message vient de maude@exemple\.test/.test(r.text) && !paths().includes('/faux.png') && r.after && paths().includes('/faux2.png'),
    'une personne connue dont le serveur n’a pas pu confirmer l’adresse : pas d’images, à moins de lui faire confiance malgré tout', [r, paths()]);

  // ----- ce qui se charge, et comment -----
  r = await step('pixels', `await receive('Lettre de Maude', { from: maude, ...html(${J(`<p>Lettre</p><img src="${I}/pixel.gif" width="1" height="1"><img src="${I}/cache.png" style="display:none"><img src="${I}/zero.png" style="width:0;height:0"><img src="${I}/vraie.png" width="300">`)}) });
    await until(() => frame()?.images?.[3]?.naturalWidth, 6000); await wait(800); return { srcs: srcs() };`);
  ok(r && r.srcs.slice(0, 3).every((s) => /^data:/.test(s)) && r.srcs[3].startsWith(A + '/api/img?u=') && paths().includes('/vraie.png') && !paths().some((p) => /pixel|cache|zero/.test(p)), 'les pixels espions ne sont jamais chargés, même quand les images le sont', [r, paths()]);
  r = await step('réécrites', `await receive('Mise en page de Maude', { from: maude, ...html(${J(`<style>.k{background-image:url('${I}/classe.png')}</style><div class="k" id="k">a</div><table background="${I}/table.png"><tr><td>b</td></tr></table><div id="s" style="background:url(${I}/style.png)">c</div><picture><source srcset="${I}/grande.png 2x, ${I}/petite.png 1x"><img id="p" src="${I}/defaut.png" srcset="${I}/s1.png 1x, ${I}/s2.png 2x"></picture>`)}) });
    await until(() => frame()?.getElementById('p')?.naturalWidth, 6000); await wait(1200); const d = frame(), w = d.defaultView;
    return { classe: w.getComputedStyle(d.getElementById('k')).backgroundImage, style: d.getElementById('s').style.backgroundImage, table: d.querySelector('table').getAttribute('background'), source: d.querySelector('source').getAttribute('srcset'), img: d.getElementById('p').getAttribute('srcset') };`);
  ok(r && Object.values(r).every((v) => v.includes('/api/img?u=') && !v.includes(I)) && ['/classe.png', '/style.png'].every((p) => paths().includes(p)) && asked.every((x) => /Harfang/.test(x.ua)),
    'images de fond, de style et de « srcset » : toutes par le serveur ; l’appareil n’a jamais rien demandé lui-même', [r, asked.filter((x) => !/Harfang/.test(x.ua))]);
  r = await step('réponse', `await receive('Image à citer', html(${J(`<p>Voici</p><img src="${I}/citee.png" alt="c">`)})); await until(() => loaded() === '1', 6000);
    $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor .harfang-cite img')); await wait(400);
    const shown = $('.comp-editor .harfang-cite img').getAttribute('src'); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Merci ');
    await until(() => /enregistré/.test($('.comp-status')?.textContent || ''), 9000);
    const ids = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts', subject: 'Image à citer' } }, 'q']]))[0][1].ids;
    const d = (await jm([['Email/get', { accountId: 'a1', ids, properties: ['bodyValues', 'htmlBody'], fetchHTMLBodyValues: true }, 'e']]))[0][1].list[0];
    const saved = Object.values(d?.bodyValues || {}).map((v) => v.value).join('');
    $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); return { shown, saved: saved.match(/<img[^>]*>/g) || [] };`);
  ok(r?.shown?.startsWith(A + '/api/img?u=') && r.saved.length === 1 && r.saved[0].includes(`src="${I}/citee.png"`) && !r.saved.join().includes('/api/img'), 'une réponse montre l’image citée par le serveur, mais le message enregistré garde son adresse d’origine', r);

  // ----- les réglages -----
  r = await step('réglages', `$$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Lecture').click(); await wait(400);
    const sel = $$('.set-pane select').find((s) => [...s.options].some((o) => o.value === 'known')), options = [...sel.options].map((o) => o.textContent), help = sel.closest('.setting')?.textContent || '';
    const input = $('.set-pane input[placeholder="adresse@exemple.com ou exemple.com"]'), add = input.parentElement.querySelector('button'), items = () => $$('.set-pane .items .item-name').map((x) => x.textContent);
    type(input, 'gmail.com'); add.click(); await wait(200); const refused = toasts(); clearToasts();
    type(input, 'co.uk'); add.click(); await wait(200); const suffix = toasts(); clearToasts();
    type(input, '@Exemple.org'); add.click(); await wait(300); const added = items();
    $('.set-pane button[aria-label="Retirer exemple.org"]').click(); await wait(300); const removed = items(), list = (await ui()).prefs.imagesFrom; await closeAll();
    return { options, value: sel.value, help, refused, suffix, added, removed, list };`);
  ok(J(r?.options) === J(['Des personnes connues, sinon demander', 'Toujours demander', 'Toujours afficher']) && r.value === 'known' && /passent par le serveur Harfang/.test(r.help) && /ouvert à tout le monde/.test(r.refused) && /ouvert à tout le monde/.test(r.suffix)
    && J(r.added) === J(['exemple.org', 'librairie.test', 'inconnue@boutique.test']) && J(r.removed) === J(['librairie.test', 'inconnue@boutique.test']) && !r.list.includes('@exemple.org'),
    'réglages : trois choix, la liste des images permises (ajouter, retirer) ; un domaine ouvert à tous est refusé', r);
  // Une longue liste se replie derrière un bouton qui dit combien elle compte : la fenêtre des réglages ne s'allonge pas d'autant.
  r = await step('longue liste', `const u = await ui(), before = [...u.prefs.imagesFrom]; u.prefs.imagesFrom = [...before, ...Array.from({ length: 12 }, (_, i) => 'personne' + i + '@boutique' + (i % 3) + '.test')]; u.savePrefs();
    $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Lecture').click(); await wait(400);
    const bloc = byText('.setting.col', 'Images toujours permises'), btn = bloc.querySelector('.fold-btn'), box = bloc.querySelector('.items'), find = bloc.querySelector('.fold-find');
    const out = { label: btn?.textContent, expanded: btn?.getAttribute('aria-expanded'), controls: btn?.getAttribute('aria-controls') === box.id, boxHidden: box.hidden, height: Math.round(bloc.getBoundingClientRect().height) };
    type(bloc.querySelector('.add-row input'), 'nouvelle@boutique.test'); bloc.querySelector('.add-row button').click(); await wait(300);
    out.added = { label: btn.textContent, still: box.hidden, toast: toasts() }; clearToasts();
    btn.click(); await wait(200); out.open = { expanded: btn.getAttribute('aria-expanded'), rows: box.querySelectorAll('.item').length, find: !find.hidden, first: box.querySelector('.item-name')?.textContent, label: btn.textContent };
    type(find, 'boutique1'); await wait(200); out.filtered = $$('.item-name', box).map((x) => x.textContent);
    type(find, 'personne99'); await wait(200); out.none = box.textContent;
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); find.dispatchEvent(ev); await wait(200); out.cleared = { value: find.value, rows: box.querySelectorAll('.item').length, kept: ev.defaultPrevented };
    const next = box.querySelectorAll('.item-name')[2].textContent; box.querySelectorAll('.item')[1].querySelector('.ibtn').click(); await wait(300);
    out.focus = document.activeElement?.getAttribute('aria-label'); out.next = next; out.count = btn.textContent;
    btn.click(); await wait(200); out.folded = { expanded: btn.getAttribute('aria-expanded'), boxHidden: box.hidden, find: find.hidden };
    await closeAll(); u.prefs.imagesFrom = before; u.savePrefs(); await u.flushPrefs(); return out;`);
  ok(/^14 adresses et domaines/.test(r?.label || '') && r.expanded === 'false' && r.controls && r.boxHidden && r.height < 200 && /^15 adresses et domaines/.test(r.added.label) && r.added.still && /nouvelle@boutique\.test est dans la liste/.test(r.added.toast),
    'une longue liste d’images permises se replie derrière un bouton qui dit combien elle compte ; l’ajout se fait quand même, et se dit', r);
  ok(r?.open.expanded === 'true' && r.open.rows === 15 && r.open.find && r.open.first === 'nouvelle@boutique.test' && /Masquer$/.test(r.open.label)
    && J(r.filtered) === J(['personne10@boutique1.test', 'personne7@boutique1.test', 'personne4@boutique1.test', 'personne1@boutique1.test']) && /Rien ne correspond/.test(r.none)
    && r.cleared.value === '' && r.cleared.rows === 15 && r.cleared.kept && r.focus === 'Retirer ' + r.next && /^14 adresses/.test(r.count) && r.folded.expanded === 'false' && r.folded.boxHidden && r.folded.find,
    '… dépliée, on y cherche (Échap vide la recherche sans fermer la fenêtre) ; un retrait passe le clavier à la ligne suivante ; elle se replie', r);
  r = await step('ancien choix', `const u = await ui(); u.prefs.images = 'ask'; u.prefs.imagesV = 0; u.savePrefs(); await u.flushPrefs(); const p = await serverPrefs(); return [p.images, p.imagesV];`);
  ok(J(r) === J(['ask', 0]), 'un ancien « toujours demander », d’avant ce choix, est en place', r);
  await browser.open(A + '/', 2500);
  r = await step('migration', `await until(() => rows() > 3); let p = {}; for (let i = 0; i < 40 && p.imagesV !== 2; i++) { await wait(200); p = await serverPrefs(); } const u = await ui(); return { here: [u.prefs.images, u.prefs.imagesV], there: [p.images, p.imagesV] };`);
  ok(J(r?.here) === J(['known', 2]) && J(r.there) === J(['known', 2]), 'il devient « des personnes connues, sinon demander », une fois, pour tous les appareils', r);
  await step('choisi ensuite', `const u = await ui(); u.prefs.images = 'ask'; u.savePrefs(); await u.flushPrefs(); return 1;`);
  await browser.open(A + '/', 2500);
  r = await step('choix gardé', `await until(() => rows() > 3); await wait(1500); const u = await ui(), v = u.prefs.images; u.prefs.images = 'known'; u.savePrefs(); await u.flushPrefs(); return v;`);
  ok(r === 'ask', '… et un « toujours demander » choisi ensuite reste', r);

  // ----- sans relais -----
  start('server.js', { PORT: '18943', JMAP_URL: 'http://127.0.0.1:18941', IMAP_HOST: '', DATA_DIR: tmp('harfang-images-direct-'), LOG_LEVEL: 'off', IMAGE_PROXY: 'off' });
  await up(18943);
  const B = 'http://127.0.0.1:18943';
  await browser.open(B + '/', 900); await browser.run(LOGIN); await browser.open(B + '/', 2500);
  const before = asked.length;
  r = await step('sans relais', `await until(() => rows() > 3); const s = await (await fetch('/api/session')).json(), img = (await fetch('/api/img?u=' + encodeURIComponent(${J(I + '/x.png')}))).status;
    await receive('Sans relais', html(${J(`<p>Direct</p><img src="${I}/direct.png"><img src="${I}/pixel2.gif" width="1" height="1">`)})); await wait(500);
    byText('.reader button', 'Afficher les images').click(); await until(() => frame()?.images?.[0]?.naturalWidth, 6000); await wait(600);
    $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', 'Lecture').click(); await wait(400); const help = $$('.set-pane select').find((x) => [...x.options].some((o) => o.value === 'known'))?.closest('.setting')?.textContent || ''; await closeAll();
    return { relay: s.relay ?? null, img, srcs: srcs(), help };`);
  const direct = asked.slice(before);
  ok(r?.relay === null && r.img === 404 && r.srcs[0] === I + '/direct.png' && /^data:/.test(r.srcs[1]) && J(direct.map((x) => x.path)) === J(['/direct.png']) && !/Harfang/.test(direct[0].ua) && !direct[0].referer && /peuvent indiquer à l’expéditeur/.test(r.help),
    'IMAGE_PROXY=off : l’appareil va chercher l’image lui-même, sans dire d’où il vient ; les pixels espions restent bloqués', [r, direct]);
} catch (e) { crash(e); }

pics.closeAllConnections(); pics.close();
await finish();

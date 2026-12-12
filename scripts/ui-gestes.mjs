// Gestes et affichage : ce qu'un courriel piégé peut faire (ouvert, cité), répondre à un texte simple, transférer, la version
// en texte d'un envoi, l'agenda, le bouton Retour, les reports, les longues listes, les notifications. Suite de
// scripts/ui-contenu.mjs.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import http from 'node:http';
import net from 'node:net';
import { fauxImap } from './dev/faux-imap.mjs';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, chromeOnly, step: raw, crash, finish } = await pilot(9343);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const go = (name) => $$('button').find((b) => (b.getAttribute('aria-label') || b.title || b.textContent.trim()) === name).click();
  const refresh = () => $('.top-actions .ibtn').click();
  const make = async (o, box = 'm-inbox', keywords = {}) => (await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { [box]: true }, keywords, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [{ email: 'demo@exemple.test' }], ...o } } }, 's']]))[0][1].created.n.id;
  const html = (h) => ({ bodyValues: { h: { value: h } }, htmlBody: [{ partId: 'h', type: 'text/html' }] });
  const text = (t) => ({ bodyValues: { t: { value: t } }, textBody: [{ partId: 't', type: 'text/plain' }] });
  const show = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && $('.msg-actions .ibtn')); await wait(300); };
  const receive = async (subject, o) => { await make({ subject, ...o }); refresh(); await show(subject); };
  const frame = () => $('.reader iframe.mailframe')?.contentDocument;
  const answer = async (how = 'Répondre') => { $('.msg-actions .ibtn[aria-label="' + how + '"]').click(); await until(() => $('.comp-editor .harfang-cite')); await wait(300); return $('.comp-editor .harfang-cite'); };
  const shut = async () => { $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); };
  const write = async (subject, h = '') => { $('.compose-btn').click(); await until(() => $('.comp-editor')); if (h) { $('.comp-editor').focus(); document.execCommand('insertHTML', false, h); } type($('.comp-subject'), subject); };
  const saved = () => until(() => /enregistré/.test($('.comp-status')?.textContent || ''), 9000);
  const draft = async (subject, properties = ['bodyValues', 'textBody', 'htmlBody', 'replyTo', 'bcc']) => { const ids = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts', subject } }, 'q']]))[0][1].ids; return (await jm([['Email/get', { accountId: 'a1', ids, properties, fetchHTMLBodyValues: true, fetchTextBodyValues: true }, 'e']]))[0][1].list[0]; };
  const where = () => ({ adresse: location.pathname, lecture: document.body.classList.contains('reading'), redaction: !!$('.comp-editor'), tiroir: document.body.classList.contains('nav-open'), recherche: $('.search input')?.value, titre: $('.lh-top h1')?.textContent, etape: history.state?.harfang || 0 });
`;
const step = (label, body) => raw(label, body, MORE);
// Un serveur étranger : toute demande, et toute simple connexion, se voit.
const asked = [], linked = new Map();
async function elsewhere(label) {
  const s = http.createServer((q, r) => { asked.push({ label, url: q.url, referer: q.headers.referer || '', origin: q.headers.origin || '' }); r.writeHead(200, { 'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*' }); r.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')); });
  s.on('connection', () => linked.set(label, (linked.get(label) || 0) + 1));
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return 'http://127.0.0.1:' + s.address().port;
}
const J = JSON.stringify;

try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18891', MOCK_LANG: 'fr', MOCK_TWO: '1', MOCK_BIG: '1', MOCK_COPIES: '1' });
  start('server.js', { PORT: '18890', JMAP_URL: 'http://127.0.0.1:18891', IMAP_HOST: '', DATA_DIR: tmp('harfang-gestes-'), LOG_LEVEL: 'off', IMAGE_PROXY_PRIVATE: 'on' });
  await up(18891); await up(18890);
  const A = 'http://127.0.0.1:18890';
  if (browser.engine === 'chrome') await browser.send('Browser.grantPermissions', { permissions: ['notifications'], origin: A });
  await browser.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Toronto' });
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.open(A + '/', 2500);
  let r;
  await step('début', `await until(() => rows() > 3);`);

  // =====================================================================================================
  // Courriels piégés, à la lecture
  // =====================================================================================================
  const means = { prerender: (u) => `<link rel="prerender" href="${u}/a">`, preconnect: (u) => `<link rel="preconnect" href="${u}">`, prefetch: (u) => `<link rel="prefetch" href="${u}/a">`, cadre: (u) => `<iframe src="${u}/a"></iframe>`, refresh: (u) => `<meta http-equiv="refresh" content="0;url=${u}/a">`, image: (u) => `<img src="${u}/a.png">`, fond: (u) => `<div style="background:url(${u}/a.png)">x</div>` };
  let body = '';
  for (const [label, how] of Object.entries(means)) body += how(await elsewhere(label));
  r = await step('traceurs', `await receive('Traceurs', html(${J('<html><head></head><body><p>Bonjour</p>' + body + '<p>fin</p></body></html>')})); await until(() => /fin/.test(frame()?.body?.textContent || '')); await wait(2500); return { bandeau: !!byText('.reader button', 'Afficher les images') };`);
  ok(r?.bandeau && !asked.length && !linked.size, 'images bloquées : ouvrir un courriel ne demande rien à personne, ne serait-ce qu’une connexion', [asked, [...linked]]);
  const shows = await elsewhere('images');
  r = await step('images acceptées', `const out = {}; for (const [k, h] of Object.entries(${J({ meta: `<meta name="referrer" content="unsafe-url"><img src="${shows}/meta.png">`, attribut: `<img referrerpolicy="unsafe-url" src="${shows}/attribut.png">`, cors: `<img crossorigin src="${shows}/cors.png"><pre>\n\nligne</pre>` })})) { await receive('Image ' + k, html('<p>Bonjour</p>' + h)); await wait(300); byText('.reader button', 'Afficher les images')?.click(); await wait(900); out[k] = [...frame().images].map((i) => i.naturalWidth).join() + (frame().querySelector('pre')?.textContent || ''); } return out;`);
  ok(asked.length === 3 && asked.every((x) => !x.referer && !x.origin) && r?.meta === '1' && r.attribut === '1' && r.cors === '1\nligne', 'images acceptées : elles s’affichent, et l’expéditeur n’apprend pas l’adresse de Harfang', [asked, r]);
  r = await step('gel', `const out = {}; for (const [k, h] of [['chiffres', '<p style="width:' + '1'.repeat(6000) + '">x</p>'], ['espaces', '<p>x src=' + ' '.repeat(60000) + 'y</p>'], ['metas', '<meta '.repeat(30000)], ['url', '<p style="x:' + 'url('.repeat(20000) + '">y</p>']]) { await make({ subject: 'Gel ' + k, ...html('<p>Bonjour</p>' + h) }); refresh(); (await until(() => row('Gel ' + k))).click(); let worst = 0, last = performance.now(); const t0 = last; while (performance.now() - t0 < 1500) { await wait(20); const n = performance.now(); worst = Math.max(worst, n - last); last = n; } out[k] = Math.round(worst); } return out;`);
  ok(r && Object.values(r).every((ms) => ms < 900), 'un courriel fabriqué ne fige pas la page', r);
  r = await step('mesures', `await receive('Mesures', html('<style>.h-100vh{height:100vh}.b{height:50vh;width:33.3333333vw}</style><div class="h-100vh">a</div><div class="b" style="min-height:10dvh">b</div>')); await wait(500); const d = frame(), w = d.defaultView; return { a: Math.round(parseFloat(w.getComputedStyle(d.querySelector('.h-100vh')).height)), b: Math.round(parseFloat(w.getComputedStyle(d.querySelector('.b')).height)), h: document.querySelector('.rd-scroll').clientHeight };`);
  ok(r && Math.abs(r.a - r.h) < 3 && Math.abs(r.b - r.h / 2) < 3, '« 100vh » vaut la hauteur visible, sans toucher aux noms de classes', r);

  r = await step('noms', `const blank = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; await receive('Noms pris', html(['body', 'querySelectorAll', 'documentElement', 'createElement', 'URL', 'readyState', 'images', 'head'].map((n) => '<img name="' + n + '" src="' + blank + '">').join('') + '<div style="height:2500px">haut</div><p>fin</p>')); await wait(900); const tall = $('.reader iframe.mailframe').offsetHeight; const q = await answer(); const out = { tall, quoted: /fin/.test(q.textContent) }; await shut(); return out;`);
  ok(r?.tall > 2500 && r.quoted, 'une image qui prend le nom d’une fonction n’empêche ni de lire ni de répondre', r);

  // =====================================================================================================
  // Citer un courriel
  // =====================================================================================================
  asked.length = 0;
  const pics = await elsewhere('citation');
  r = await step('citer', `
    await receive('Citer', html(${J(`<style>.k{background:url(${pics}/classe.png)}</style><p id="a" style="background-position:0 0;color:rgb(200,0,0)">texte</p><div class="e" style="background:u\\72l(${pics}/echappe.png)">x</div><div style="background-image:image-set('${pics}/jeu.png' 1x)">y</div><div style="--w:u\\72l(${pics}/variable.png);background:var(--w)">w</div><div class="k">k</div><div class="f" style="p\\6fsition:fixed;top:0;left:0;width:100vw;height:100vh">recouvre</div><dialog open>Dialogue</dialog><form><p>dans un formulaire</p><input value="x"></form><img name="createElement" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">`)}));
    const q = await answer(); await wait(900); const p = q.querySelector('p'), f = [...q.querySelectorAll('div')].find((x) => x.textContent === 'recouvre'); const out = { couleur: getComputedStyle(p).color, fond: getComputedStyle(p).backgroundColor, place: getComputedStyle(f).position, dialogue: !!q.querySelector('dialog') || !/Dialogue/.test(q.textContent), formulaire: /dans un formulaire/.test(q.textContent) && !q.querySelector('input, form'), page: typeof document.createElement }; await shut(); return out;`);
  ok(r?.couleur === 'rgb(200, 0, 0)' && r.fond === 'rgba(0, 0, 0, 0)', 'citer garde les couleurs telles qu’elles sont', r);
  ok(!asked.length, '… sans charger d’image bloquée, même écrite autrement', asked);
  ok(r?.place === 'static' && !r.dialogue && r.formulaire && r.page === 'function', '… sans rien recouvrir ni casser la page', r);
  r = await step('citer un texte', `
    const lines = 'Bonjour,\\n\\n  - poutres de 2x10\\n  - escalier\\n\\nVoir https://exemple.test/plan\\nCamille'; await receive('Texte simple', text(lines)); const q = await answer(); const seen = q.innerText.trim().split('\\n').map((x) => x.replace(/\\u00a0/g, ' ')); type($('.comp-subject'), 'Réponse au texte'); await saved(); const d = await draft('Réponse au texte'); await shut();
    await show('Texte simple'); const fw = (await answer('Transférer')).innerText.trim().split('\\n').length; await shut();
    return { seen, fw, sent: Object.values(d.bodyValues).map((v) => v.value) };`);
  ok(r?.seen.length === 7 && r.seen[2] === '  - poutres de 2x10' && r.fw === 7 && r.sent.some((v) => /Bonjour,<br>.*<br>Camille/s.test(v)) && r.sent.some((v) => v.includes('Bonjour,\n\n  - poutres de 2x10\n  - escalier')), 'répondre à un texte simple, ou le transférer, garde ses lignes', r);
  r = await step('brouillon texte', `await make({ subject: 'Brouillon texte', ...text('Un\\nDeux\\n\\nQuatre') }, 'm-drafts', { $draft: true, $seen: true }); byText('.nav [role=treeitem]', 'Brouillons').click(); (await until(() => row('Brouillon texte'))).click(); await until(() => $('.comp-editor')); await wait(300); const n = $('.comp-editor').innerText.trim().split('\\n').length; $('.comp-editor').focus(); getSelection().selectAllChildren($('.comp-editor')); getSelection().collapseToEnd(); document.execCommand('insertText', false, ' !'); await saved(); const d = await draft('Brouillon texte'); await shut(); byText('.nav [role=treeitem]', 'Boîte de réception').click(); await until(() => rows() > 3); return { n, kept: Object.values(d.bodyValues).map((v) => v.value) };`);
  ok(r?.n === 4 && r.kept.some((v) => v.trim() === 'Un\nDeux\n\nQuatre !'), '… de même un brouillon en texte simple, rouvert', r);
  r = await step('mise en forme', `
    await receive('Outlook', html('<html><head><style>p.MsoNormal{margin:0;font-size:11pt}.titre{color:#c00;font-size:26px}.bouton{background:#0a0}.bouton:hover{background:#00f}@media (max-width:99999px){.titre{font-size:9px}}body{font-family:Georgia}</style></head><body><p class="MsoNormal">Un</p><p class="MsoNormal">Deux</p><div class="titre" style="font-weight:bold">Grand</div><a class="bouton" href="https://x.test">Acheter</a></body></html>'));
    const q = await answer('Transférer'), p = q.querySelector('p'), d = [...q.querySelectorAll('div')].find((x) => x.textContent === 'Grand'); const out = { marge: getComputedStyle(p).marginTop, taille: getComputedStyle(d).fontSize, gras: getComputedStyle(d).fontWeight, fond: getComputedStyle(q.querySelector('a')).backgroundColor, police: getComputedStyle(p).fontFamily }; await shut(); return out;`);
  ok(r?.marge === '0px' && r.taille === '26px' && Number(r.gras) > 600 && r.fond === 'rgb(0, 170, 0)' && /Georgia/.test(r.police), 'transférer garde la mise en forme donnée par les règles du courriel', r);

  // =====================================================================================================
  // Écrire
  // =====================================================================================================
  r = await step('version texte', `
    await write('Version texte', '<p>Bonjour,</p><ul><li>Un</li><li>Deux</li></ul><ol><li>Premier</li><li>Second</li></ol><p>Voir <a href="https://exemple.test/plan">le plan</a>.</p><blockquote>Cité</blockquote><div>a&nbsp;&nbsp;b</div>'); const m = getComputedStyle($('.comp-editor p')).marginTop; await saved(); const d = await draft('Version texte'); await shut(); return { m, t: d.bodyValues[d.textBody[0].partId].value };`);
  ok(/Bonjour,\n\n- Un\n- Deux\n\n1\. Premier\n2\. Second\n\nVoir le plan <https:\/\/exemple\.test\/plan>\.\n\n> Cité\n\na  b/.test(r?.t || ''), 'la version en texte simple garde les listes, les liens et les citations', r?.t);
  ok(parseFloat(r?.m) > 8, '… et l’éditeur montre les paragraphes comme ils seront reçus', r?.m);
  r = await step('identités', `
    $('.compose-btn').click(); await until(() => $('.comp-editor')); const chips = () => $$('[data-row=bcc] .chip').map((x) => x.title), first = chips(); const s = $('.comp-from'); s.value = 'i2'; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(200); const second = chips(), shown = !$('[data-row=bcc]').hidden; type($('.comp-subject'), 'Copie cachée'); await saved(); const d = await draft('Copie cachée'); s.value = 'i1'; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(200); const third = chips(); await shut(); return { first, second, shown, third, replyTo: d.replyTo, bcc: d.bcc };`);
  ok(r && !r.first.length && r.second.join() === 'archives@exemple.test' && r.shown && !r.third.length && r.replyTo?.[0]?.email === 'contact@exemple.test' && r.bcc?.[0]?.email === 'archives@exemple.test', 'l’adresse de réponse et la copie cachée d’une identité sont suivies', r);
  r = await step('préfixes', `const out = []; for (const s of ['RÉ : Déjà', 'AW: Antwort', 'WG: Weiter', 'Simple']) { await receive(s, text('x')); for (const how of ['Répondre', 'Transférer']) { $('.msg-actions .ibtn[aria-label="' + how + '"]').click(); await until(() => $('.comp-editor')); out.push($('.comp-subject').value); await shut(); await show(s); } } return out;`);
  ok(r?.join(' | ') === 'RÉ : Déjà | TR: RÉ : Déjà | AW: Antwort | TR: AW: Antwort | RE: WG: Weiter | WG: Weiter | RE: Simple | TR: Simple', 'une réponse dans une autre langue est déjà une réponse', r);

  // =====================================================================================================
  // Agenda
  // =====================================================================================================
  r = await step('agenda', `
    const event = async (o) => (await jm([['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', calendarIds: { cal1: true }, timeZone: 'America/Toronto', showWithoutTime: false, ...o } } }, 's']]))[0][1].created.n.id, get = async (id) => (await jm([['CalendarEvent/get', { accountId: 'a1', ids: [id] }, 'e']]))[0][1].list[0];
    const now = new Date(), month = (k) => { const x = new Date(now.getFullYear(), now.getMonth() + k, 15); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); }, out = {};
    await event({ title: 'Dans un mois', start: month(1) + '-15T10:00:00', duration: 'PT1H' }); await event({ title: 'Dans deux mois', start: month(2) + '-15T10:00:00', duration: 'PT1H' });
    const long = await event({ title: 'Long atelier', start: month(0) + '-10T13:00:00', duration: 'PT3H' }), days = await event({ title: 'Trois jours', start: month(0) + '-05T00:00:00', duration: 'P3D', showWithoutTime: true, timeZone: null });
    for (let i = 0; i < 6; i++) await event({ title: 'Rendez-vous ' + i, start: month(0) + '-17T' + String(9 + i).padStart(2, '0') + ':00:00', duration: 'PT1H' });
    go('Agenda'); await until(() => byText('.cal-ev', 'Long atelier')); const real = window.fetch; let n = 0; window.fetch = async (u, o) => { const r = await real(u, o); if (/CalendarEvent.query/.test(o?.body || '') && n++ === 0) await wait(1200); return r; };
    go('Suivant'); await wait(60); go('Suivant'); await wait(2200); window.fetch = real; out.fast = [$('.mod-bar h1').textContent, $$('.cal-grid .cal-ev').map((x) => x.textContent).join()];
    const move = async (title, at) => { go('Aujourd’hui'); await until(() => byText('.cal-grid .cal-ev', title)); byText('.cal-grid .cal-ev', title).click(); const d = await until(() => dlg()); type($$('input[type=date]', d)[0], at); const shown = $$('input[type=date]', d)[1].value; d.querySelector('.btn.primary').click(); await until(() => !dlg()); await wait(500); return shown; };
    out.shown = await move('Long atelier', month(0) + '-20'); await move('Trois jours', month(0) + '-22'); out.long = (await get(long)).start + ' ' + (await get(long)).duration; out.days = (await get(days)).start + ' ' + (await get(days)).duration;
    byText('.cal-grid .cal-ev', 'Long atelier').click(); let d = await until(() => dlg()); type($$('input[type=time]', d)[1], '08:00'); d.querySelector('.btn.primary').click(); await wait(300); out.refused = !!dlg() && !$$('input[type=time]', d)[1].validity.valid; await closeAll();
    $('.cal-more').click(); await until(() => dlg()); out.more = [$('.cal-more').textContent, $$('.cal-ev', dlg()).length, $$('.cal-ev', dlg()).filter((x) => /Rendez-vous/.test(x.textContent)).length]; byText('.cal-ev', 'Rendez-vous 4', dlg()).click(); await until(() => dlg()?.querySelector('input[type=text]')); out.opened = dlg().querySelector('input[type=text]').value; await closeAll(); go('Courriel'); await until(() => rows() > 3); return out;`);
  ok(/Dans deux mois/.test(r?.fast[1] || '') && !/Dans un mois/.test(r.fast[1]), 'agenda : une réponse en retard n’efface pas le mois affiché', r?.fast);
  ok(/T13:00:00 PT3H$/.test(r?.long || '') && r.shown.endsWith('-20') && /-22T00:00:00 P3D$/.test(r.days), '… déplacer le début garde la durée', r);
  ok(r?.refused, '… une fin avant le début est refusée', r);
  // (Les données de démonstration ont parfois un événement de plus ce jour-là : trois se voient, le reste est « +n autres ».)
  ok(r?.more[2] === 6 && r.more[0] === `+${r.more[1] - 3} autres` && r.opened === 'Rendez-vous 4', '… « +n autres » montre les événements du jour', r);

  // =====================================================================================================
  // Listes, noms, reports
  // =====================================================================================================
  r = await step('longs', `
    const many = Array.from({ length: 400 }, (_, i) => ({ name: 'Destinataire numéro ' + i, email: 'dest' + i + '@exemple.test' })), turn = String.fromCharCode(0x202e);
    await make({ subject: 'Quatre cents', to: many, ...text('x') }); await make({ subject: 'Votre ' + turn + 'erutcaf', from: [{ name: 'Banque ' + turn + 'x', email: 'pirate@x.test' }], ...text('x') }); await make({ subject: 'Imitation', from: [{ name: 'support@banque.test', email: 'pirate@x.test' }], ...text('x') }); await make({ subject: 'Objetsansespace'.repeat(60), from: [{ name: 'Nom'.repeat(120), email: 'long'.repeat(40) + '@x.test' }], ...text('x') }); refresh();
    const out = {}; await show('Quatre cents'); out.head = $('.msg-head').offsetHeight; $('.more-names').click(); out.all = /dest399@/.test($('.msg-to').textContent); await show('Votre'); out.turned = ($('.rd-head h2').textContent + $('.msg-from').textContent).includes(turn); await show('Imitation'); out.fake = $('.msg-from').textContent; out.row = row('Imitation').querySelector('.row-from').textContent; await show('Objetsans'); out.title = $('.rd-head').offsetHeight; out.over = $('.rd-scroll').scrollWidth - $('.rd-scroll').clientWidth; return out;`);
  ok(r?.head < 200 && r.all, 'quatre cents destinataires tiennent en quelques lignes, et se déplient', r);
  ok(r && !r.turned && /^pirate@x\.test.*support@banque\.test/.test(r.fake) && r.row === 'pirate@x.test', 'un nom qui imite une autre adresse montre la vraie ; rien n’est retourné', r);
  ok(r?.title < 190 && r.over <= 0, 'un objet et un nom interminables ne cassent pas le volet', r);
  r = await step('liste tenue', `
    for (let i = 0; i < 40 && rows() < 200; i++) { $('.rows').scrollTop = 1e7; await wait(200); } $('.rows').scrollTop = 3000; await wait(400); const b = $('.rows').getBoundingClientRect(), at = document.elementFromPoint(b.left + 120, b.top + b.height / 2).closest('.row'), y = at.getBoundingClientRect().top; $$('.rows .row').forEach((e) => { e.old = true; });
    await make({ subject: 'Arrivée en haut', ...text('x') }); refresh(); await until(() => row('Arrivée en haut'), 9000); await wait(400); const same = $('.rows .row[data-id="' + at.dataset.id + '"]'); const out = { moved: Math.round(Math.abs(same.getBoundingClientRect().top - y)), fresh: $$('.rows .row').filter((e) => !e.old).length }; $$('.rows .row').forEach((e) => { e.old = true; }); same.click(); await until(() => $('.msg-actions .ibtn')); await wait(300); out.opened = $$('.rows .row').filter((e) => !e.old).length; $('.rows').scrollTop = 0; return out;`);
  ok(r?.moved < 3 && r.fresh <= 3 && r.opened <= 3, 'ce qu’on lit ne bouge pas quand un message arrive, et seules les lignes changées sont refaites', r);
  r = await step('report', `
    const ids = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-inbox' }, sort: [{ property: 'receivedAt', isAscending: false }], collapseThreads: true, limit: 300 }, 'q']]))[0][1].ids, old = ids[220];
    const box = (await jm([['Mailbox/set', { accountId: 'a1', create: { n: { name: 'Reportés', parentId: null } } }, 's']]))[0][1].created.n.id; await jm([['Email/set', { accountId: 'a1', update: { [old]: { mailboxIds: { [box]: true }, ['keywords/harfang-snooze-' + Math.floor(Date.now() / 1000 - 60)]: true } } }, 's']]); localStorage.setItem('essai', old);`);
  await browser.open(A + '/', 4500);
  r = await step('de retour', `
    const id = localStorage.getItem('essai'), first = () => $('.rows .row')?.dataset.id === id; await until(first, 9000); const out = { first: first(), group: $('.rows .group')?.textContent, once: $$('.rows .row[data-id="' + id + '"]').length, unread: $('.rows .row').classList.contains('is-unread') };
    $('.rows .row').click(); await until(() => $('.msg-actions .ibtn')); await wait(900); refresh(); await wait(1500); out.read = first(); byText('.cmdbar button', 'Archiver').click(); await until(() => !$('.rows .row[data-id="' + id + '"]')); await wait(600); out.kw = Object.keys((await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['keywords'] }, 'e']]))[0][1].list[0].keywords).filter((k) => k.startsWith('harfang')); byText('.toast button', 'Annuler').click(); await until(first, 9000); out.undone = first();
    const k = Object.keys((await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['keywords'] }, 'e']]))[0][1].list[0].keywords).find((x) => x.startsWith('harfang-snooze-')); await jm([['Email/set', { accountId: 'a1', update: { [id]: { ['keywords/' + k]: null, ['keywords/harfang-snooze-' + Math.floor(Date.now() / 1000 - 5 * 86400)]: true, 'keywords/$seen': true } } }, 's']]); refresh(); await until(() => !first(), 9000); await wait(400); out.later = first(); return out;`);
  ok(r?.first && r.group === 'De retour' && r.once === 1 && r.unread && r.read, 'un message reporté revient en tête de la liste, une seule fois, et y reste une fois lu', r);
  ok(r && !r.kw.length && r.undone && !r.later, '… jusqu’à ce qu’on le classe, ou quelques jours plus tard', r);

  // =====================================================================================================
  // Notifications : le vrai travailleur de service
  // =====================================================================================================
  // Le travailleur de service et les messages poussés : seul Chrome les laisse piloter.
  if (chromeOnly('notifications : le vrai travailleur de service', 7)) {
    await step('travailleur', `await navigator.serviceWorker.register('/sw', { scope: '/' }); await navigator.serviceWorker.ready; await wait(300);`);
    await browser.send('ServiceWorker.enable');
    const shown = () => browser.run(`const r = await navigator.serviceWorker.getRegistration('/'); return (await r.getNotifications()).map((n) => ({ title: n.title, body: n.body, email: n.data?.email }));`);
    const wipe = () => browser.run(`const r = await navigator.serviceWorker.getRegistration('/'); for (const n of await r.getNotifications()) n.close();`);
    // Le message poussé arrive pendant que la page est fermée.
    let number = '';
    const calm = Number(process.env.UI_SLOW) > 1 ? 6000 : 2000; // un poste lent met plus longtemps à traiter une annonce
    const push = async (data) => { await browser.open('about:blank', 300); await browser.send('ServiceWorker.deliverPushMessage', { origin: A, registrationId: number, data: J(data) }); await sleep(calm); await browser.open(A + '/', 2500); };
    for (number of ['0', '1', '2', '3', '4', '5']) { try { await push({ harfang: 2, title: 'Essai', body: 'x', tag: 'e', account: 'c1', email: 'm1' }); if ((await shown()).length) break; } catch { /* un autre numéro */ } }
    ok((await shown())[0]?.title === 'Essai', 'le travailleur de service affiche ce que Harfang lui remet', await shown());
    await wipe();
    const change = { '@type': 'StateChange', changed: { a1: { Email: '2' } } };
    await push(change); await wipe();
    const told = {};
    // Le système perd parfois une notification affichée : on recommence alors, une fois. (Si c'est le travailleur qui n'avait
    // rien dit, il en dirait deux à ce moment-là, et l'essai échouerait.)
    for (const detail of ['text', 'start', 'subject', 'sender', 'none']) for (let n = 0; n < 2 && !told[detail]; n++) {
      await step('niveau', `const p = await module('ui.js'), q = await module('push.js'); p.prefs.notifDetail = '${detail}'; p.savePrefs(); await q.noteChoices(); await make({ subject: 'Objet ${detail}', from: [{ name: 'Marie Tremblay', email: 'm@x.test' }], ...text('Première ligne.\\n\\nDeuxième ligne.') });`);
      await push(change); told[detail] = (await shown()).map((n) => n.title + ' | ' + n.body).join(' ; '); await wipe();
    }
    ok(told.text === 'Marie Tremblay | Objet text\nPremière ligne.\nDeuxième ligne.' && told.start === 'Marie Tremblay | Objet start\nPremière ligne. Deuxième ligne.' && told.subject === 'Marie Tremblay | Objet subject' && told.sender === 'Marie Tremblay | Nouveau courriel' && told.none === 'Nouveau courriel | ', 'chaque niveau montre ce qu’il annonce, et pas plus', told);
    const aim = await step('à lire', `const p = await module('ui.js'), q = await module('push.js'); p.prefs.notifDetail = 'subject'; p.savePrefs(); await q.noteChoices(); return make({ subject: 'Message à lire', ...text('x') });`);
    await push(change);
    r = await shown();
    await step('lire', `(await until(() => row('Message à lire'))).click(); await until(() => $('.msg-actions .ibtn')); await wait(3000);`);
    ok(r.length === 1 && r[0].email === aim && !(await shown()).length, 'lire le message retire sa notification', [r, await shown()]);
    await browser.open(A + '/?message=' + encodeURIComponent(aim), 3500);
    r = await step('ouvert', `await until(() => /à lire/.test($('.rd-head h2')?.textContent || '')); const out = { a: $('.rd-head h2')?.textContent, url: location.search }; (await until(() => row('Objet sender'))).click(); await wait(900); navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { compte: '', message: ${J(aim)} } })); await until(() => /à lire/.test($('.rd-head h2')?.textContent || '')); out.b = $('.rd-head h2')?.textContent; return out;`);
    ok(r?.a === 'Message à lire' && r.url === '' && r.b === 'Message à lire', 'un clic sur une notification ouvre le message, que Harfang soit fermé ou ouvert', r);
    // Le vrai clic, dans le travailleur de service, quand le focus est dans le corps d'un message : Chromium compte ce cadre parmi
    // les fenêtres (la dernière qui a eu le focus en tête) ; c'est à la page qu'il faut parler, pas à lui.
    const inWorker = async (expr) => {
      const t = (await (await fetch('http://127.0.0.1:9343/json/list')).json()).find((x) => x.type === 'service_worker');
      if (!t) return 'pas de travailleur';
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res) => { ws.onopen = res; });
      let n = 0; const waiting = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
      const call = (method, params) => new Promise((res) => { waiting.set(++n, res); ws.send(J({ id: n, method, params })); });
      const out = await call('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
      ws.close(); return out.result?.result?.value;
    };
    await step('cadre', `(await until(() => row('Objet sender'))).click(); await until(() => /sender/.test($('.rd-head h2')?.textContent || '') && $('iframe.mailframe')); await wait(800); $('iframe.mailframe').focus(); await wait(300);`);
    const order = await inWorker(`return (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).map((c) => c.frameType);`);
    await inWorker(`const ev = new ExtendableEvent('notificationclick'); Object.defineProperty(ev, 'notification', { value: { close() {}, data: { account: '', email: ${J(aim)} } } }); Object.defineProperty(ev, 'action', { value: '' }); let p = null; Object.defineProperty(ev, 'waitUntil', { value: (x) => { p = x; } }); self.dispatchEvent(ev); await p?.catch(() => {}); return 1;`);
    r = await step('clic', `await until(() => /à lire/.test($('.rd-head h2')?.textContent || ''), 8000); return $('.rd-head h2')?.textContent;`);
    ok(r === 'Message à lire', 'le clic sur une notification ouvre le message même quand le focus est dans le corps d’un autre', { r, order });
    // Harfang sous les yeux : pas de notification, mais un mot, si la liste ne montre pas déjà l'arrivée.
    await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await step('agenda', `clearToasts(); go('Agenda'); await until(() => $('.cal-grid'));`);
    await browser.send('ServiceWorker.deliverPushMessage', { origin: A, registrationId: number, data: J({ harfang: 2, title: 'Léa Fortin (Travail)', body: 'Souper\nDétails', tag: 'devant', account: '', email: aim }) });
    r = await step('devant', `await until(() => /Léa Fortin/.test(toasts())); const out = { said: toasts() }; byText('.toast button', 'Ouvrir')?.click(); await until(() => /à lire/.test($('.rd-head h2')?.textContent || '')); out.open = $('.rd-head h2')?.textContent; return out;`);
    ok(/Léa Fortin \(Travail\) — Souper/.test(r?.said || '') && r.open === 'Message à lire' && !(await shown()).length, 'Harfang sous les yeux : pas de notification, un mot dans la page, qui mène au message', [r, await shown()]);
    await browser.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    r = await step('réglages', `const p = await module('ui.js'); p.prefs.notify = true; p.savePrefs(); go('Paramètres'); await until(() => dlg()); byText('dialog .set-tab', 'Notifications').click(); await wait(500); const s = $$('dialog select').find((x) => [...x.options].some((o) => o.value === 'sender')), out = []; for (const o of [...s.options].map((x) => x.value)) { s.value = o; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(100); out.push($('.notice strong').textContent + ' | ' + ($('.notice p')?.textContent || '').slice(0, 30)); } const stray = /\\bfalse\\b|\\bnull\\b|undefined/.test(dlg().textContent); p.prefs.notify = false; p.savePrefs(); await closeAll(); return { out, stray };`);
    ok(r?.out.length === 5 && r.out[2] === 'Léa Fortin | Souper de vendredi' && r.out[4] === 'Nouveau courriel | ' && /Bonjour/.test(r.out[0]) && !r.stray, 'réglages : un exemple montre chaque choix', r);
  }

  // =====================================================================================================
  // Bouton Retour, au téléphone
  // =====================================================================================================
  await browser.viewport(390, 800, true); await browser.open(A + '/', 2500);
  const back = async (ms = 1200) => { await browser.run('history.back()').catch(() => {}); await sleep(ms); return step('retour', `return where();`); };
  r = [];
  await step('ouvrir', `(await until(() => row('Objet sender') || $('.rows .row'))).click(); await until(() => $('.msg-actions .ibtn')); await wait(300); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor')); await wait(500);`);
  r.push(await back(2500)); r.push(await back());
  ok(r[0]?.lecture && !r[0].redaction && r[1] && !r[1].lecture && r[1].adresse === '/', 'Retour ferme la réponse, puis le message, sans quitter Harfang', r);
  await step('tiroir', `$('.top .ibtn').click(); await wait(400);`);
  r = [await back()];
  await step('dossier', `$('.top .ibtn').click(); await wait(400); byText('.nav [role=treeitem]', 'Archives').click(); await wait(800);`);
  r.push(await back(1500));
  await step('chercher', `type($('.search input'), 'plan'); $('form.search').requestSubmit(); await wait(800);`);
  r.push(await back(1500));
  ok(!r[0].tiroir && r[0].adresse === '/' && r[1].titre === 'Boîte de réception' && r[2].recherche === '' && r[2].adresse === '/', '… le tiroir, le dossier, la recherche aussi', r);
  await step('flèche', `(await until(() => $('.rows .row'))).click(); await until(() => $('.msg-actions .ibtn')); await wait(300); $('.rd-head .only-mobile').click(); await wait(700); window.marque = true;`);
  await browser.run('history.back()').catch(() => {}); await sleep(1500);
  ok(await browser.run(`return !window.marque`), '… et rien d’ouvert : Retour quitte la page, sans étape de trop');

  // =====================================================================================================
  // Envoi : peut-être parti
  // =====================================================================================================
  let cut = true, sent = 0;
  const smtp = net.createServer((s) => {
    let data = false, buf = ''; s.on('error', () => {}); s.write('220 essai\r\n');
    s.on('data', (d) => { buf += d; for (;;) { if (data) { const i = buf.indexOf('\r\n.\r\n'); if (i < 0) return; buf = buf.slice(i + 5); data = false; sent++; if (cut) return s.destroy(); s.write('250 parti\r\n'); continue; } const n = buf.indexOf('\r\n'); if (n < 0) return; const l = buf.slice(0, n).toUpperCase(); buf = buf.slice(n + 2); if (l.startsWith('EHLO')) s.write('250 essai\r\n'); else if (l === 'DATA') { data = true; s.write('354 ok\r\n'); } else if (l === 'QUIT') { s.end('221 ok\r\n'); return; } else s.write('250 ok\r\n'); } });
  });
  await new Promise((done) => smtp.listen(0, '127.0.0.1', done));
  const imap = await fauxImap({ boxes: [['INBOX'], ['Sent', '\\Sent'], ['Drafts', '\\Drafts'], ['Trash', '\\Trash']] });
  for (let i = 0; i < 6; i++) imap.add('INBOX', { subject: 'M' + i, text: 'x', date: new Date(Date.now() - i * 1e6) });
  start('server.js', { PORT: '18892', JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(imap.port), IMAP_SECURITY: 'none', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_SECURITY: 'none', SMTP_AUTH: 'none', SIEVE_HOST: 'off', DATA_DIR: tmp('harfang-gestes-imap-'), LOG_LEVEL: 'off' });
  await up(18892);
  await browser.viewport(1360, 860); await browser.open('http://127.0.0.1:18892/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.open('http://127.0.0.1:18892/', 2500);
  r = await step('peut-être', `await until(() => rows() > 3); await write('Peut-etre parti', 'Bonjour.'); const i = $('.comp-fields .recips input'); i.focus(); i.value = 'ami@exemple.test;'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); clearToasts(); $('.comp-bar .btn.primary').click(); await until(() => /peut-être/.test(toasts()), 12000); const out = { said: toasts(), open: !!$('.comp-editor') }; clearToasts(); $('.comp-bar .btn.primary').click(); await until(() => dlg()); out.asks = dlg()?.textContent; byText('dialog button', 'Annuler').click(); await wait(400); return out;`);
  ok(/peut-être parti/.test(r?.said || '') && r.open && /peut-être déjà parti/.test(r.asks || '') && sent === 1, 'coupure après l’envoi : « peut-être parti », et l’on demande avant de recommencer', [r, sent]);
  cut = false;
  r = await step('encore', `clearToasts(); $('.comp-bar .btn.primary').click(); await until(() => dlg()); byText('dialog button', 'Envoyer encore').click(); await until(() => /Message envoyé/.test(toasts()), 12000); return toasts();`);
  ok(/Message envoyé/.test(r || '') && sent === 2 && imap.box('Sent').rows.length === 1, '… puis il part', [r, sent, imap.box('Sent').rows.length]);
  smtp.close(); imap.close();

  // Les catégories de Gmail : des onglets au-dessus des filtres de la boîte de réception, que l'on peut masquer.
  const gm = await fauxImap({ gmail: true, boxes: [['INBOX'], ['[Gmail]/Messages envoyés', '\\Sent'], ['[Gmail]/Brouillons', '\\Drafts'], ['[Gmail]/Corbeille', '\\Trash'], ['[Gmail]/Tous les messages', '\\All']] });
  const mails = [];
  mails.push(gm.add('INBOX', { subject: 'Lettre d’une amie', text: 'x', date: new Date(Date.now() - 1e6) }));
  mails.push(gm.add('INBOX', { subject: 'Soldes d’hiver', text: 'x', date: new Date(Date.now() - 2e6), category: 'promotions' }));
  mails.push(gm.add('INBOX', { subject: 'Nouvel abonné', text: 'x', date: new Date(Date.now() - 3e6), category: 'social' }));
  start('server.js', { PORT: '18893', JMAP_URL: '', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(gm.port), IMAP_SECURITY: 'none', SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_SECURITY: 'none', SMTP_AUTH: 'none', SIEVE_HOST: 'off', DATA_DIR: tmp('harfang-gestes-gmail-'), LOG_LEVEL: 'off' });
  await up(18893);
  await browser.open('http://127.0.0.1:18893/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.open('http://127.0.0.1:18893/', 2500);
  r = await step('catégories de Gmail', `await until(() => rows() >= 3 && $('.gm-tabs'), 9000);
    const tabs = () => $$('.gm-tabs .chipbtn').map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join();
    const subjects = () => $$('.rows .row:not(.skel)').map((r) => (r.textContent.match(/Lettre d’une amie|Soldes d’hiver|Nouvel abonné/) || [''])[0]).join();
    const toggle = async () => { $('.lh-sort').click(); const item = await until(() => byText('[role=menu] [role^=menuitem]', 'Catégories de Gmail')); item.click(); };
    const out = { avant: tabs(), toutes: subjects() };
    $('.gm-tabs [data-f="gm:promotions"]').click(); await until(() => rows() === 1 && subjects() === 'Soldes d’hiver');
    out.promo = subjects(); out.choisi = tabs();
    $('.gm-tabs [data-f="gm:primary"]').click(); await until(() => rows() === 1 && subjects() === 'Lettre d’une amie');
    out.principale = subjects();
    await toggle(); await until(() => !$('.gm-tabs') && rows() === 3); out.masquees = { onglets: !!$('.gm-tabs'), lignes: rows() };
    await toggle(); await until(() => $('.gm-tabs')); out.revenues = tabs();
    return out;`);
  const TABS = 'Toutes*,Principale,Promotions,Réseaux sociaux,Notifications,Forums';
  ok(r?.avant === TABS && r.toutes.split(',').length === 3 && r.promo === 'Soldes d’hiver' && /Promotions\*/.test(r.choisi) && r.principale === 'Lettre d’une amie'
    && !r.masquees?.onglets && r.masquees?.lignes === 3 && r.revenues === TABS, 'Gmail : les onglets de catégories trient la boîte de réception, et se masquent depuis « Trier et filtrer »', r);
  // Lus sur le téléphone : Gmail ne le dit pas à la page. On y revient au moment où le serveur de courriel ne répond plus : le titre
  // se corrige dès qu'il répond, sans attendre l'actualisation suivante, plusieurs minutes après.
  await step('titre avant', `await until(() => document.title.startsWith('(3) ')); return 1;`);
  for (const m of mails) m.flags.add('\\Seen');
  r = await step('titre au retour', `const avant = document.title, vrai = window.fetch, t0 = Date.now(); let rates = 0;
    window.fetch = (u, o) => (Date.now() - t0 < 1800 && /Mailbox\\/get/.test(String(o?.body || '')) ? (rates++, Promise.resolve(new Response('{"error":"Le serveur de courriel ne répond pas"}', { status: 502, headers: { 'Content-Type': 'application/json' } }))) : vrai(u, o));
    document.dispatchEvent(new Event('visibilitychange'));
    await until(() => !document.title.startsWith('('), 12000); const ms = Date.now() - t0; window.fetch = vrai;
    return { avant, apres: document.title, rates, ms };`);
  ok(/^\(3\) /.test(r?.avant || '') && /^Boîte de réception/.test(r.apres) && r.rates > 0 && r.ms < 10000, 'des messages lus ailleurs : de retour sur la page, le nombre du titre se corrige, même si le serveur tarde', r);
  gm.close();
} catch (e) { crash(e); }

await finish();

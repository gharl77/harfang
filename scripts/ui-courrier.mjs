// Le courrier de tous les jours : codes à usage unique, liens nettoyés, champs à remplir, pièces « winmail.dat », sous-adresses,
// réservations, expéditeurs vérifiés, faire de la place, pièces jointes, nouveaux expéditeurs, réponse rapide, réactions.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import { pilot, HELP, PREFS } from './dev/pilote.mjs';
import { tnef as makeTnef, RTF_PLAIN, RTF_SAMPLE } from './dev/tnef.mjs';
import { MICRO_HTML, PARCEL_HTML, TRIP_HTML } from './dev/resa.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9353);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const make = async (o, box = 'm-inbox', keywords = {}) => (await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { [box]: true }, keywords, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [{ email: 'demo@exemple.test' }], ...o } } }, 's']]))[0][1].created.n.id;
  const html = (h) => ({ bodyValues: { h: { value: h } }, htmlBody: [{ partId: 'h', type: 'text/html' }] });
  const text = (t) => ({ bodyValues: { t: { value: t } }, textBody: [{ partId: 't', type: 'text/plain' }] });
  const refresh = () => $('.top-actions .ibtn').click();
  const show = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && $('.msg-actions .ibtn')); await wait(400); };
  const receive = async (subject, o) => { await make({ subject, ...o }); refresh(); await show(subject); };
  const shut = async () => { $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); };
  const editorText = () => $('.comp-editor').textContent.replace(/\\u00a0/g, ' ');
  const settings = async (tab) => { $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', tab).click(); await wait(300); };
  // Le presse-papiers d'un navigateur piloté ne s'ouvre pas : on note ce qui y serait allé.
  const clip = () => { window.copied = ''; navigator.clipboard.writeText = async (s) => { window.copied = s; }; };
`;
const step = (label, body) => raw(label, body, MORE);

try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18971', MOCK_LANG: 'fr', MOCK_CONTROL: '1' });
  start('server.js', { PORT: '18970', JMAP_URL: 'http://127.0.0.1:18971', IMAP_HOST: '', DATA_DIR: tmp('harfang-courrier-'), LOG_LEVEL: 'off' });
  await up(18971); await up(18970);
  const A = 'http://127.0.0.1:18970';
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: false }) });`);
  await browser.open(A + '/', 2500);
  let r;
  await step('début', `await until(() => rows() > 3);`);

  // ----- codes à usage unique -----
  r = await step('code à usage unique', `
    clip(); await receive('Votre code de connexion', html('<p>Bonjour,</p><p>Entrez ce code pour vous connecter :</p><div style="font-size:32px"><b>482 913</b></div><p>Il expire dans 10 minutes.</p>'));
    const banner = $('.banner.is-code'), shown = banner?.querySelector('.otp')?.textContent, body = $('.reader iframe.mailframe').contentDocument.body.textContent;
    byText('.banner.is-code button', 'Copier le code').click(); await wait(200); const said = toasts(), copied = window.copied;
    await receive('Votre colis est en route', text('Code de suivi : 1Z999AA10123456784. Connectez-vous à votre compte pour le suivre.'));
    const parcel = !!$('.banner.is-code');
    return { shown, copied, said, kept: /482 913/.test(body), parcel };`);
  ok(r?.shown === '482913' && r.copied === '482913' && /Code copié : 482913/.test(r.said), 'un code à usage unique se copie d’un geste, au-dessus du message', r);
  ok(r?.kept && !r.parcel, '… le message reste tel quel, et un numéro de suivi n’est pas pris pour un code', r);
  r = await step('code annoncé', `
    clip(); const sw = navigator.serviceWorker; if (!sw) return 'sans travailleur';
    sw.dispatchEvent(new MessageEvent('message', { data: { arrivee: { title: 'Banque', body: 'Code\\u00a0: 730154\\nVotre code de sécurité', code: '730154' } } })); await wait(300);
    const said = toasts(); byText('.toast button', 'Copier le code')?.click(); await wait(200); const copied = window.copied; clearToasts();
    sw.dispatchEvent(new MessageEvent('message', { data: { copie: '555123' } })); await wait(300);
    return { said, copied, asked: window.copied, told: toasts() };`);
  ok(r === 'sans travailleur' || (/Banque — Code\s: 730154/.test(r?.said) && r.copied === '730154'), 'un code qui arrive pendant qu’on a Harfang sous les yeux : annoncé, avec de quoi le copier', r);
  ok(r === 'sans travailleur' || (r?.asked === '555123' && /Code copié : 555123/.test(r.told)), '« Copier le code » choisi dans une notification : copié dans la page', r);

  // ----- liens nettoyés -----
  r = await step('liens nettoyés', `
    const opened = async () => {
      const d = $('.reader iframe.mailframe').contentDocument, seen = [];
      d.defaultView.addEventListener('click', (ev) => { seen.push(ev.target.closest('a').getAttribute('href')); ev.preventDefault(); });
      for (const id of ['l1', 'l2']) d.getElementById(id).click();
      await wait(80); return { seen, after: ['l1', 'l2'].map((id) => d.getElementById(id).getAttribute('href')) };
    };
    await receive('Infolettre du libraire', html('<p><a id="l1" href="https://librairie.test/livre?id=42&amp;utm_source=infolettre&amp;fbclid=abc">Le livre</a> <a id="l2" href="https://www.google.com/url?q=https://librairie.test/auteur%3Fnom%3DRoy%26utm_campaign%3Dx&amp;sa=D">L’auteur</a></p>'));
    const on = await opened(), ui = await module('ui.js'); ui.prefs.cleanLinks = 'off'; ui.savePrefs();
    await show('Votre code de connexion'); await show('Infolettre du libraire'); const off = await opened(); ui.prefs.cleanLinks = 'on'; ui.savePrefs();
    return { on, off };`);
  ok(r?.on.seen[0] === 'https://librairie.test/livre?id=42' && r.on.seen[1] === 'https://librairie.test/auteur?nom=Roy', 'un lien ouvert depuis un message perd ses paramètres de suivi, et le détour par Google', r?.on);
  ok(r?.on.after[0] === 'https://librairie.test/livre?id=42&utm_source=infolettre&fbclid=abc' && /^https:\/\/www\.google\.com\/url/.test(r.on.after[1]), '… le message, lui, garde les siens', r?.on);
  ok(r?.off.seen[0] === 'https://librairie.test/livre?id=42&utm_source=infolettre&fbclid=abc', '… et « Tels quels » les ouvre comme ils sont', r?.off);

  // ----- champs d'un modèle, @mention -----
  r = await step('champs d’un modèle', `
    const ui = await module('ui.js'); ui.prefs.templates = [{ name: 'Merci', html: '<p>Bonjour {prénom},</p><p>Merci pour {Objet}. Le {date}, {moi}.</p><p>{inconnu} {heure}</p>' }]; ui.savePrefs();
    const use = async () => { $('.comp-editor').focus(); byText('.comp-tools button', 'Modèles').click(); const hint = (await until(() => $('.menu .menu-title')))?.textContent; (await item('Merci')).click(); await until(() => /Bonjour/.test(editorText())); await wait(200); return hint; };
    clearToasts(); $('.compose-btn').click(); await until(() => $('.comp-editor')); type($('.comp-subject'), 'RE: le souper');
    const i = $('[data-row=to] input'); i.focus(); i.value = 'lea@exemple.test;'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150);
    const hint = await use(), filled = editorText(), quiet = toasts(); await shut();
    clearToasts(); $('.compose-btn').click(); await until(() => $('.comp-editor')); await use();
    const chosen = String(getSelection()), said = toasts(); document.execCommand('insertText', false, 'Zoé'); const typed = editorText(); await shut();
    ui.prefs.templates = []; ui.savePrefs();
    return { hint, filled, quiet, chosen, said, typed };`);
  ok(/\{prénom\}.*\{date\}.*\{moi\}/.test(r?.hint || '') && /Bonjour Léa,/.test(r?.filled || '') && /Merci pour le souper\. Le \d{1,2}\S* \S+ 20\d\d, Camille Tremblay\./.test(r.filled) && /\{inconnu\} \d/.test(r.filled) && !/À remplir/.test(r.quiet), 'modèle : {prénom}, {objet}, {date} et {moi} remplis à l’insertion ; un champ inconnu reste tel quel', r);
  ok(r?.chosen === '{prénom}' && /À remplir\s:\s\{prénom\}/.test(r.said) && /Bonjour Zoé,/.test(r.typed), '… sans destinataire, {prénom} reste à remplir, déjà choisi : on tape par-dessus', r);
  r = await step('mention', `
    $('.compose-btn').click(); await until(() => $('.comp-editor')); const ed = $('.comp-editor'); ed.focus();
    document.execCommand('insertText', false, 'Merci @Lé'); const list = await until(() => $('.mention-list')); const shown = list ? $$('.mention-item', list).map((x) => x.textContent) : [];
    key('Enter'); await wait(150);
    const link = ed.querySelector('a[href^="mailto:"]'), to = $$('[data-row=to] .chip').map((x) => x.textContent);
    document.execCommand('insertText', false, 'et @Ma'); await until(() => $('.mention-list')); key('Escape'); await wait(100);
    const gone = !$('.mention-list'), plainAt = /@Ma$/.test(editorText()); document.execCommand('insertText', false, ' a@b.test'); await wait(100); const mail = !$('.mention-list');
    document.execCommand('insertText', false, ' @Ol'); const again = !!(await until(() => $('.mention-list'))); await shut(); const away = !$('.mention-list');
    return { shown, link: link && [link.getAttribute('href'), link.textContent], to, gone, plainAt, mail, again, away };`);
  ok(r?.shown.some((x) => /Léa Fortin/.test(x)) && r.link?.[0] === 'mailto:lea@exemple.test' && r.link[1] === '@Léa Fortin' && r.to.some((x) => /Léa Fortin/.test(x)), '« @Lé » : la personne choisie est écrite et ajoutée aux destinataires', r);
  ok(r?.gone && r.plainAt && r.mail && r.again && r.away, '… Échap laisse le « @ » tel quel, une adresse tapée n’ouvre pas la liste, et la liste part avec la fenêtre', r);

  // ----- winmail.dat -----
  const WINMAIL = makeTnef({ rtf: RTF_SAMPLE, files: [{ name: 'Résumé – 2026.pdf', data: '%PDF-1.4 x', type: 'application/pdf' }, { name: 'notes.txt', data: 'Bonjour' },
    { name: 'page.html', data: '<script>parent.pris = 1</script>' }, { name: 'Image', method: 6, data: 'ole' }] }).toString('base64');
  const RTF_ONLY = makeTnef({ rtf: RTF_SAMPLE }).toString('base64');
  r = await step('winmail.dat', `
    const jmap = await module('jmap.js');
    const attach = async (b64) => { const up = await jmap.upload(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'winmail.dat', { type: 'application/ms-tnef' })); return [{ blobId: up.blobId, name: 'winmail.dat', type: 'application/ms-tnef', disposition: 'attachment' }]; };
    const head = async (url) => { const res = await fetch(url); return { body: await res.text(), type: res.headers.get('content-type'), disp: res.headers.get('content-disposition'), csp: res.headers.get('content-security-policy') || '' }; };
    await receive('Rapport de Maude', { ...text('Voir la pièce jointe.'), attachments: await attach('${WINMAIL}') });
    await until(() => $$('.atts.is-inner .att').length);
    const outer = $$('.atts:not(.is-inner) .att-name').map((x) => x.textContent), inner = $$('.atts.is-inner .att-name').map((x) => x.textContent);
    const said = $('.atts.is-inner .att-from').textContent, all = !!byText('.atts.is-inner .linkbtn', 'Tout télécharger (3)');
    const chips = $$('.atts.is-inner .att'), pdf = await head(chips[0].querySelector('.att-open').href), notes = await head(chips[1].querySelector('a.ibtn').href), page = await head(chips[2].querySelector('.att-open').href);
    await receive('Texte d’Outlook', { ...text('Bonjour.'), attachments: await attach('${RTF_ONLY}') });
    await until(() => $$('.atts.is-inner .att').length);
    const rtf = { names: $$('.atts.is-inner .att-name').map((x) => x.textContent), said: $('.atts.is-inner .att-from').textContent, file: await head($('.atts.is-inner a.ibtn').href) };
    return { outer, inner, said, all, pdf, notes, page, rtf, taken: window.pris };`);
  ok(r?.outer.includes('winmail.dat') && JSON.stringify(r.inner) === JSON.stringify(['Résumé – 2026.pdf', 'notes.txt', 'page.html']) && /Dans « winmail\.dat », envoyé par Outlook\s?:.*Une pièce n’a pas pu en être sortie/.test(r.said) && r.all,
    'winmail.dat : les pièces qu’il enferme s’ouvrent comme les autres, et lui reste là ; ce qui n’a pas pu en sortir est dit', r);
  ok(r?.pdf.body === '%PDF-1.4 x' && r.pdf.type === 'application/pdf' && /^inline/.test(r.pdf.disp) && r.notes.body === 'Bonjour' && /^attachment; filename\*=UTF-8''notes\.txt/.test(r.notes.disp)
    && /^attachment/.test(r.page.disp) && /sandbox/.test(r.page.csp) && !r.taken, '… servies avec les précautions des autres pièces (une page HTML n’est que téléchargée, sans script)', r && { pdf: r.pdf, notes: r.notes, page: r.page });
  ok(JSON.stringify(r?.rtf.names) === '["message.rtf"]' && /ne contient que le texte du message/.test(r.rtf.said) && r.rtf.file.body === RTF_PLAIN, '… sans pièce, le texte mis en forme par Outlook s’ouvre en « message.rtf »', r?.rtf);

  // ----- sous-adresses -----
  r = await step('sous-adresse', `
    clip(); await receive('Votre commande', { ...text('Merci pour votre achat.'), to: [{ email: 'demo+boutique@exemple.test' }] });
    const note = $('.subaddr')?.textContent || '';
    byText('.subaddr .linkbtn', 'Copier').click(); await wait(150); const copied = window.copied;
    byText('.subaddr .linkbtn', 'Ranger ce qui y arrive').click(); const d = await until(() => dlg()); await wait(200);
    const asked = { cond: d?.querySelector('.cond input')?.value, field: d?.querySelector('.cond select')?.value, named: d?.querySelector('input[maxlength="80"]')?.value }; await closeAll();
    await settings('Règles'); const box = await until(() => $('.subaddr-box'), 4000), input = box.querySelector('input'), out = box.querySelector('.subaddr-out');
    const hint = [out.textContent, out.classList.contains('is-hint'), byText('.subaddr-box .btn', 'Copier').disabled];
    type(input, 'Librairie Roy'); await wait(50); const made = out.textContent; byText('.subaddr-box .btn', 'Copier').click(); await wait(150); const copied2 = window.copied;
    byText('.subaddr-box .btn', 'Ranger ce qui y arrive').click(); const d2 = await until(() => $$('dialog[open]').find((x) => x.querySelector('.cond'))); await wait(200);
    const cond2 = d2?.querySelector('.cond input')?.value; await closeAll();
    return { note, copied, asked, hint, made, copied2, cond2 };`);
  ok(/Reçu à demo\+boutique@exemple\.test/.test(r?.note) && r.copied === 'demo+boutique@exemple.test' && r.asked.cond === 'demo+boutique@exemple.test' && r.asked.field === 'to' && r.asked.named === 'demo+boutique@exemple.test',
    'un message reçu à une sous-adresse le dit, avec de quoi la copier et ranger ce qui y arrive', r);
  ok(r?.hint[0] === 'demo+boutique@exemple.test' && r.hint[1] && r.hint[2] && r.made === 'demo+librairie-roy@exemple.test' && r.copied2 === r.made && r.cond2 === r.made,
    '… et Réglages → Règles en fabrique une pour un site, à copier, avec sa règle', r);

  // ----- expéditeur vérifié -----
  r = await step('expéditeur vérifié', `
    const signed = 'mx.exemple.test; spf=pass smtp.mailfrom=banque.exemple; dkim=pass header.d=banque.exemple; dmarc=pass header.from=banque.exemple';
    await receive('Votre relevé', { ...text('Votre relevé est prêt.'), from: [{ name: 'Banque', email: 'avis@banque.exemple' }], 'header:Authentication-Results': signed });
    const chip = $('.auth-ok'), said = [chip?.textContent, chip?.title], asked = performance.getEntriesByType('resource').some((x) => x.name.includes('/api/bimi?d=banque.exemple'));
    await receive('Sans signature', { ...text('Bonjour.'), from: [{ name: 'Inconnu', email: 'x@ailleurs.exemple' }] });
    const none = !$('.auth-ok') && !performance.getEntriesByType('resource').some((x) => x.name.includes('/api/bimi?d=ailleurs'));
    const ui = await module('ui.js'); ui.prefs.bimi = 'off'; ui.savePrefs(); await show('Votre relevé');
    const off = [$('.auth-ok')?.textContent, !!$('.msg-head .avatar img')]; ui.prefs.bimi = 'on'; ui.savePrefs();
    const logo = await fetch('/api/bimi?d=pas%20un%20domaine'), info = await (await fetch('/api/session')).json().catch(() => ({}));
    return { said, asked, none, off, status: logo.status, bimi: info.bimi };`);
  ok(r?.said[0] === 'banque.exemple' && /vient bien de banque\.exemple/.test(r.said[1]) && r.asked && r.none, 'un message signé par le domaine de l’expéditeur (DMARC) le dit à côté du nom, et son logo (BIMI) est demandé ; pas un autre', r);
  ok(r?.off[0] === 'banque.exemple' && !r.off[1] && r.status === 404, '… « Garder les initiales » ne demande pas de logo ; une demande mal faite n’a rien', r);

  // ----- réservations et colis -----
  r = await step('réservations', `
    await receive('Votre voyage à Paris', html(${JSON.stringify(TRIP_HTML)}));
    await until(() => $$('.resa').length === 2);
    const cards = $$('.resa').map((c) => c.innerText.replace(/\\s+/g, ' '));
    byText('.resa .btn', 'Ajouter à l’agenda').click();
    const d = await until(() => $$('dialog[open]').find((x) => x.querySelector('input[type=date]')), 6000); await wait(300);
    const fields = d ? [...d.querySelectorAll('input.field')].map((x) => x.value) : []; await closeAll();
    await receive('Votre colis est expédié', html(${JSON.stringify(PARCEL_HTML)}));
    const parcel = await until(() => $('.resa')), track = parcel && [parcel.innerText.replace(/\\s+/g, ' '), parcel.querySelector('a.btn')?.getAttribute('href'), !!parcel.querySelector('.resa-acts .btn:not(a)')];
    await receive('Votre table chez Léo', html(${JSON.stringify(MICRO_HTML)}));
    const food = (await until(() => $('.resa')))?.innerText.replace(/\\s+/g, ' ');
    return { cards, fields, track, food };`);
  ok(/Vol AC 870 · YUL → CDG/.test(r?.cards[0]) && /18(:| h )30/.test(r.cards[0]) && /07(:| h )45/.test(r.cards[0]) && /Réservation : RXJ34P/.test(r.cards[0])
    && /Hôtel du Parc/.test(r.cards[1]) && /12 rue des Lilas, Paris/.test(r.cards[1]) && /Réservation : H-77/.test(r.cards[1]), 'un voyage décrit pour les machines (schema.org) : une carte par réservation, aux heures du lieu', r?.cards);
  ok(r?.fields.includes('Vol AC 870 : YUL → CDG') && r.fields.includes('Montréal-Trudeau'), '… « Ajouter à l’agenda » ouvre un événement déjà rempli', r?.fields);
  ok(/Colis : Le Petit Prince/.test(r?.track?.[0]) && /N° de suivi : 1Z999AA10123456784 \(UPS\)/.test(r.track[0]) && /Livraison prévue/.test(r.track[0]) && r.track[1] === 'https://suivi.exemple.test/1Z999AA10123456784' && !r.track[2]
    && /Chez Léo · 4 personnes/.test(r.food) && /Réservation : T-55/.test(r.food) && /4 rue Saint-Paul, Québec/.test(r.food), '… un colis à suivre, et une table décrite en microdonnées', r && { track: r.track, food: r.food });
} catch (e) { crash(e); }
await finish();

// Le courrier de tous les jours : codes à usage unique, liens nettoyés, champs à remplir, pièces « winmail.dat », sous-adresses,
// réservations, expéditeurs vérifiés, « envoyé par », envoyer et archiver, gros fichiers en lien, disponibilités, faire de la
// place, pièces jointes, nouveaux expéditeurs, réponse rapide, réactions, partage, traduction, assistant, chercher en le disant.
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
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18971', MOCK_LANG: 'fr', MOCK_CONTROL: '1', MOCK_LT_KEY: 'cle-essai', MOCK_LT_BATCH: '3', MOCK_IA_KEY: 'cle-ia', MOCK_GR_USER: 'essai', MOCK_GR_KEY: 'cle-correcteur' });
  start('server.js', { PORT: '18970', JMAP_URL: 'http://127.0.0.1:18971', IMAP_HOST: '', DATA_DIR: tmp('harfang-courrier-'), LOG_LEVEL: 'off',
    TRANSLATE_URL: 'http://127.0.0.1:18971/lt', TRANSLATE_KEY: 'cle-essai', ASSISTANT_URL: 'http://127.0.0.1:18971/ia/v1', ASSISTANT_MODEL: 'essai-ia', SPELLCHECK_URL: 'http://127.0.0.1:18971/gr', SPELLCHECK_USER: 'essai', SPELLCHECK_KEY: 'cle-correcteur', ASSISTANT_KEY: 'cle-ia' });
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

  // ----- de la part de -----
  r = await step('envoyé par', `
    await receive('Avis de passage', { ...text('Votre colis attend.'), from: [{ name: 'Postes', email: 'avis@postes.exemple' }], sender: [{ name: 'Envois en nombre', email: 'retours@envois.exemple' }] });
    const by = $('.msg-by'), said = [by?.textContent, by?.title];
    await receive('Même adresse', { ...text('Bonjour.'), from: [{ name: 'Lise', email: 'lise@exemple.test' }], sender: [{ name: 'Lise', email: 'LISE@exemple.test' }] });
    const same = !!$('.msg-by');
    await receive('Sans en-tête', { ...text('Bonjour.'), from: [{ name: 'Lise', email: 'lise@exemple.test' }] });
    return { said, same, none: !$('.msg-by') };`);
  ok(r?.said[0] === 'envoyé par retours@envois.exemple' && /^Envois en nombre <retours@envois\.exemple> a envoyé ce message au nom de avis@postes\.exemple/.test(r.said[1]) && !r.same && r.none,
    'un message envoyé au nom de quelqu’un d’autre (en-tête Sender) le dit à côté du nom ; pas quand c’est la même adresse, ni sans cet en-tête', r);

  // ----- envoyer et archiver -----
  r = await step('envoyer et archiver', `
    const ui = await module('ui.js'), out = {};
    const where = async (subject) => { const x = await jm([['Email/query', { accountId: 'a1', filter: { text: subject } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['mailboxIds', 'subject'] }, 'g']]);
      return x[1][1].list.filter((e) => e.subject === subject).map((e) => Object.keys(e.mailboxIds).join(',')).join(' '); };
    const lands = (subject, box) => until(async () => (await where(subject)) === box && box, 6000);
    const reply = async (subject, words) => { await receive(subject, { ...text('Une question ?'), from: [{ name: 'Lise', email: 'lise@exemple.test' }] }); $('.msg-actions .ibtn[aria-label="Répondre"]').click();
      await until(() => $('.comp-editor .harfang-cite')); $('.comp-editor').focus(); document.execCommand('insertText', false, words); await wait(200); };
    await reply('Garde archiver', 'Oui. '); out.button = $('.comp-sendarch')?.textContent; clearToasts();
    const bar = $('.comp-bar'), edge = bar.getBoundingClientRect().right + 1;
    out.fits = $$('button', bar).filter((b) => b.offsetParent).every((b) => b.getBoundingClientRect().right <= edge) && !!$('.comp-bar [data-close].not-mobile')?.offsetParent;
    $('.comp-sendarch').click(); out.said = await until(() => /Message envoyé/.test(toasts()) && toasts(), 9000); out.moved = await lands('Garde archiver', 'm-archive');
    out.gone = !!(await until(() => !row('Garde archiver'), 3000));
    byText('.toast button', 'Désarchiver')?.click(); out.back = await lands('Garde archiver', 'm-inbox');
    // Avec un délai d'annulation : « Annuler » remet aussi la conversation, et rouvre la réponse.
    ui.prefs.undoSend = '5'; await reply('Garde délai', 'Peut-être. '); clearToasts(); $('.comp-sendarch').click();
    out.wait = await until(() => /Envoi dans 5 secondes… La conversation est archivée\./.test(toasts()) && toasts(), 9000); out.held = await lands('Garde délai', 'm-archive');
    byText('.toast button', 'Annuler')?.click(); out.undone = await lands('Garde délai', 'm-inbox'); out.reopened = !!(await until(() => $('.comp-editor'), 6000));
    ui.prefs.undoSend = '0'; await shut();
    // Ctrl + Maj + Entrée, dans le texte.
    await reply('Garde raccourci', 'Entendu. '); clearToasts();
    $('.comp-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    out.keys = await lands('Garde raccourci', 'm-archive'); out.keysSaid = await until(() => /Message envoyé, et la conversation archivée/.test(toasts()), 6000);
    // Réglage éteint, ou nouveau message : pas de bouton.
    ui.prefs.sendArchive = 'off'; await reply('Garde sans', 'Non. '); out.off = !$('.comp-sendarch'); await shut(); ui.prefs.sendArchive = 'on';
    $('.compose-btn').click(); await until(() => $('.comp-editor')); out.fresh = !$('.comp-sendarch'); await shut();
    return out;`);
  ok(r?.button === 'Envoyer et archiver' && r.fits && /Message envoyé, et la conversation archivée/.test(r.said) && r.moved === 'm-archive' && r.gone && r.back === 'm-inbox',
    '« Envoyer et archiver » : la réponse part, la conversation quitte la boîte de réception pour les archives ; « Désarchiver » la remet', r);
  ok(r?.wait && r.held === 'm-archive' && r.undone === 'm-inbox' && r.reopened, '… avec un délai d’annulation, « Annuler » remet aussi la conversation et rouvre la réponse', r);
  ok(r?.keys === 'm-archive' && r.keysSaid && r.off && r.fresh, '… Ctrl + Maj + Entrée fait de même ; pas de bouton quand le réglage est éteint, ni pour un nouveau message', r);

  // ----- gros fichiers en lien -----
  r = await step('fichier en lien', `
    const app = await module('app.js'), most = app.S.session.maxSizeUpload, out = {};
    const attach = async (name, size, type) => { const i = $('.comp-attach + input[type=file]'), dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(size).map((_, k) => k % 251)], name, { type })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }));
      return until(() => dlg()?.querySelector('.link-ask') && dlg(), 5000); };
    app.S.session.maxSizeUpload = 2000; clearToasts();
    $('.compose-btn').click(); await until(() => $('.comp-editor')); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Voici le plan.');
    let d = await attach('Plan du chalet.pdf', 5000, 'application/pdf');
    const days = d.querySelector('select'); out.ask = d.querySelector('.link-ask').textContent; out.warn = !!d.querySelector('.warn'); out.days = [...days.options].map((o) => o.value).join() + '/' + days.value;
    days.value = '1'; byText('button', 'Envoyer en lien', d).click();
    const a = await until(() => $('.comp-editor a[href*="/f/"]'), 8000); out.href = a.getAttribute('href'); out.text = a.closest('p')?.textContent; out.chip = $('.att')?.textContent;
    out.order = $('.comp-editor').textContent.indexOf('Voici le plan.') < $('.comp-editor').textContent.indexOf('Fichier :');
    const pg = await fetch(out.href), file = await fetch(out.href + '/fichier');
    out.page = [pg.status, (await pg.text()).includes('Plan du chalet.pdf')]; out.file = [file.status, (await file.arrayBuffer()).byteLength];
    // Retirer la pièce : son lien quitte le texte, et le fichier, le serveur.
    $('.att .ibtn').click(); await until(() => !$('.comp-editor a[href*="/f/"]'), 4000); out.left = editorText();
    out.gone = !!(await until(async () => (await fetch(out.href)).status === 404, 6000)); await shut();
    // Un autre, gardé : Paramètres → Rédaction le montre, et le retire.
    $('.compose-btn').click(); await until(() => $('.comp-editor'));
    d = await attach('Photos de groupe.zip', 3000, 'application/zip'); byText('button', 'Envoyer en lien', d).click();
    const href = (await until(() => $('.comp-editor a[href*="/f/"]'), 8000)).getAttribute('href'); await shut();
    await settings('Rédaction'); await until(() => $('#liens .link-list .item'), 6000);
    out.listed = $$('#liens .item-name').map((x) => x.textContent).join(); out.meta = $('#liens .item-meta')?.textContent;
    $('#liens .ibtn[aria-label^="Retirer"]').click(); const c = await until(() => dlg()?.textContent.includes('Retirer « Photos de groupe.zip » ?') && dlg(), 4000); byText('button', 'Retirer', c).click();
    await until(() => /Aucun fichier en lien/.test($('#liens')?.textContent || ''), 6000); out.after = (await fetch(href)).status; await closeAll();
    app.S.session.maxSizeUpload = most;
    return out;`);
  ok(r && /dépasse la taille que permet votre serveur de courriel/.test(r.ask) && r.warn && r.days === '1,7,30/7' && /\/f\/[A-Za-z0-9_-]{32}$/.test(r.href)
    && /^Fichier : Plan du chalet\.pdf \(.+\), à télécharger d’ici le .+\.$/.test(r.text || '') && /en lien/.test(r.chip) && r.order && r.page.join() === '200,true' && r.file.join() === '200,5000',
    'un fichier trop gros pour le courriel part en lien : on choisit sa durée, le lien s’écrit sous la ligne où l’on était, et la page le donne', r);
  ok(r && /Voici le plan\./.test(r.left) && !/Fichier :/.test(r.left) && r.gone && r.listed === 'Photos de groupe.zip' && /jamais téléchargé/.test(r.meta) && r.after === 404,
    '… retiré de la rédaction ou des paramètres, le fichier quitte le serveur, et son lien ne mène plus à rien', r);

  // ----- partager mes disponibilités -----
  r = await step('disponibilités', `
    const ui = await module('ui.js'), p = (n) => String(n).padStart(2, '0'), ymd = (d) => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    const next = new Date(); next.setHours(12, 0, 0, 0); do next.setDate(next.getDate() + 1); while ([0, 6].includes(next.getDay()));
    await jm([['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', title: 'Formation toute la journée', calendarIds: { cal1: true }, start: ymd(next) + 'T09:00:00', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, duration: 'PT8H' } } }, 's']]);
    const busyDay = new Intl.DateTimeFormat(ui.locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(next);
    $('.compose-btn').click(); await until(() => $('.comp-editor')); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Bonjour, ');
    const button = $('.comp-avail')?.textContent; $('.comp-avail').click(); const d = await until(() => dlg()?.querySelector('.avail-slot') && dlg(), 8000);
    const slots = $$('.avail-slot', d).map((x) => x.textContent), checked = $$('.avail-slot input:checked', d).length;
    byText('button', 'Insérer', d).click(); await until(() => /Voici des moments où je suis libre/.test(editorText()), 5000);
    const out = { button, slots, checked, busyDay, text: editorText(), items: $$('.comp-editor li').length };
    await shut(); return out;`);
  ok(r && /Disponibilités/.test(r.button || '') && r.slots.length > 0 && r.checked > 0 && r.checked <= 6 && !r.slots.some((s) => s.startsWith(r.busyDay)) && r.items === r.checked && /\(Heures : .+\.\)/.test(r.text),
    '« Partager mes disponibilités » : les moments libres de l’agenda, sans la journée qu’un événement occupe ; ceux qu’on coche s’écrivent dans le message', r);

  // ----- faire de la place -----
  r = await step('faire de la place', `
    const jmap = await module('jmap.js'), place = await module('place.js');
    const up = await jmap.upload(new File(['gros'], 'film.mp4', { type: 'video/mp4' }));
    const big = (subject, mb, box = 'm-inbox') => make({ subject, ...text('Voir la pièce jointe.'), attachments: [{ blobId: up.blobId, name: subject + '.mp4', type: 'video/mp4', disposition: 'attachment', size: mb * 1048576 }] }, box);
    await big('Vacances en vidéo', 12); await big('Plans du chalet', 7, 'm-chalet'); await big('Vieux film', 30, 'm-trash');
    refresh(); await wait(500);
    await settings('Compte');
    const offered = !!byText('dialog[open] .btn', 'Faire de la place…'); byText('dialog[open] .btn', 'Faire de la place…').click();
    const d = await until(() => $$('dialog[open]').find((x) => x.querySelector('.room')), 6000);
    const lines = () => [...d.querySelectorAll('.room-row')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim());
    await until(() => d.querySelectorAll('.room-row').length === 2 && /utilisés sur/.test(d.querySelector('.room-gauge').textContent), 9000);
    const first = { rows: lines(), status: d.querySelector('.room-part [role=status]').textContent, bins: [...d.querySelectorAll('.room-bin')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim()), who: [...d.querySelectorAll('.room-sender')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim()) };
    byText('.room-sizes .chipbtn', 'Plus de 10 Mo').click();
    await until(() => d.querySelectorAll('.room-row').length === 1, 6000);
    const ten = lines(), before = d.querySelector('.room-bin[data-role=trash]').innerText.replace(/\\s+/g, ' '), whoGone = d.querySelector('.room-who').closest('section').hidden;
    clearToasts(); d.querySelector('.room-row input[type=checkbox]').click();
    const label = d.querySelector('.room-acts .btn.danger').textContent; d.querySelector('.room-acts .btn.danger').click();
    await until(() => !d.querySelector('.room-row') && /Aucun message de plus de 10 Mo/.test(d.querySelector('.room-part [role=status]').textContent), 6000);
    const where = async () => Object.keys((await jm([['Email/query', { accountId: 'a1', filter: { subject: 'Vacances en vidéo' } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['mailboxIds'] }, 'e']]))[1][1].list[0].mailboxIds).join();
    const moved = await where(), said = toasts();
    const after = (await until(() => d.querySelector('.room-bin[data-role=trash]').innerText.replace(/\\s+/g, ' ') !== before && d.querySelector('.room-bin[data-role=trash]').innerText.replace(/\\s+/g, ' '), 4000));
    byText('.toast button', 'Annuler').click();
    await until(() => d.querySelectorAll('.room-row').length === 1, 6000);
    const back = await where();
    byText('.room-bin[data-role=trash] .btn', 'Vider').click();
    const ask = await until(() => dlg() !== d && dlg()); const asked = ask?.querySelector('h2')?.textContent; byText('.dlg-actions .btn', 'Vider', ask).click();
    const emptied = await until(() => /Vide/.test(d.querySelector('.room-bin[data-role=trash]').innerText) && d.querySelector('.room-bin[data-role=trash] .btn').disabled, 8000);
    await closeAll();
    // Un serveur qui ne sait pas trier par taille : on trie ici ce qu'il rend. Une boîte presque pleine le dit, une fois par jour.
    const calls = [], fake = async (c) => { const [name, args] = c[0]; calls.push(name + (args.sort ? ' trié' : '')); if (name === 'Email/query') { if (args.sort) throw Object.assign(new Error('tri'), { type: 'unsupportedSort' }); return { q: { ids: ['a', 'b'], total: 2 } }; } return { [c[0][2]]: { list: [{ id: 'a', size: 6e6 }, { id: 'b', size: 9e6 }] } }; };
    const sorted = (await place.biggest(fake, 'a1', 5e6)).list.map((e) => e.id).join();
    const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, full = (used) => async () => ({ q: { list: [{ resourceType: 'octets', used, hardLimit: 100 }] } });
    const warn = [await place.roomWarning(full(50), 'a1', { store }), await place.roomWarning(full(95), 'a1', { store }), await place.roomWarning(full(95), 'a1', { store }), await place.roomWarning(full(97), 'a1', { store, now: Date.now() + 86400e3 })];
    return { offered, first, ten, whoGone, label, moved, said, before, after, back, asked, emptied: !!emptied, calls, sorted, warn };`);
  ok(r?.offered && r.first.rows.length === 2 && /^Vacances en vidéo.*Vacances en vidéo\.mp4 12,0 Mo.*12,0 Mo$/.test(r.first.rows[0]) && /Plans du chalet.*Chalet/.test(r.first.rows[1])
    && /2 messages de plus de 5 Mo : 19,0 Mo/.test(r.first.status) && r.first.bins.some((x) => /Éléments supprimés/.test(x)) && r.first.bins.some((x) => /Courrier indésirable 1 message/.test(x)) && r.first.who.length === 1 && /Collègue 2 messages, 19,0 Mo Supprimer…/.test(r.first.who[0]),
    'Faire de la place : les plus gros messages de tous les dossiers (pas ceux de la corbeille), la pièce qui pèse, qui en envoie le plus, la corbeille et les indésirables', r && { offered: r.offered, ...r.first });
  ok(r?.ten.length === 1 && r.whoGone && /Mettre à la corbeille : 12,0 Mo/.test(r.label) && r.moved === 'm-trash' && /Message mis à la corbeille/.test(r.said) && r.after && r.after !== r.before && r.back === 'm-inbox',
    '… un seuil plus haut, puis à la corbeille ce qu’on coche (le compte de la corbeille suit) ; « Annuler » le remet où il était', r && { ten: r.ten, whoGone: r.whoGone, label: r.label, moved: r.moved, said: r.said, before: r.before, after: r.after, back: r.back });
  ok(/Vider « Éléments supprimés » \?/.test(r?.asked) && r.emptied && r.calls.join() === 'Email/query trié,Email/query,Email/get,Email/get' && r.sorted === 'b,a' && JSON.stringify(r.warn) === '[null,95,null,97]',
    '… « Vider » demande confirmation ; un serveur qui ne trie pas par taille est trié ici ; une boîte pleine à 90 % le dit, une fois par jour', r && { asked: r.asked, emptied: r.emptied, calls: r.calls, sorted: r.sorted, warn: r.warn });

  // ----- toutes les pièces jointes -----
  r = await step('toutes les pièces jointes', `
    const jmap = await module('jmap.js');
    const png = await new Promise((res) => { const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8); c.toBlob(res, 'image/png'); });
    const file = async (name, type, data = 'x') => ({ blobId: (await jmap.upload(new File([data], name, { type }))).blobId, name, type, disposition: 'attachment' });
    await make({ subject: 'Rapport annuel', ...text('Le voici.'), from: [{ name: 'Maude Gagnon', email: 'maude@exemple.test' }], attachments: [await file('rapport-2026.pdf', 'application/pdf', '%PDF-1.4 r')] }, 'm-proj');
    await make({ subject: 'Photos de la fin de semaine', ...text('Quelques photos.'), attachments: [await file('chalet.png', 'image/png', png), { ...(await file('logo.png', 'image/png', png)), disposition: 'inline', cid: 'logo1' }] });
    await make({ subject: 'Contrat signé', ...text('Ci-joint.'), from: [{ name: 'Camille Tremblay', email: 'demo@exemple.test' }], to: [{ name: 'Olivier Roy', email: 'olivier@exemple.test' }], attachments: [await file('contrat.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')] }, 'm-sent');
    await make({ subject: 'Vieux scan', ...text('.'), attachments: [await file('scan-perdu.pdf', 'application/pdf')] }, 'm-trash');
    refresh(); await wait(400);
    $('.account').click(); (await item('Pièces jointes')).click();
    const d = await until(() => $$('dialog[open]').find((x) => x.querySelector('.files')), 6000);
    const names = () => [...d.querySelectorAll('.files-row .files-name')].map((x) => x.textContent);
    const settle = async (want) => { await until(() => !/Recherche/.test(d.querySelector('.files > [role=status]').textContent) && want(names()), 8000); await wait(150); return names(); };
    const all = await settle((l) => l.includes('contrat.docx'));
    const first = d.querySelector('.files-row');
    const looks = { said: first?.querySelector('small')?.textContent, thumb: !!d.querySelector('.files-row[data-kind=image] img.files-thumb'), status: d.querySelector('.files > [role=status]').textContent };
    byText('.files-kinds .chipbtn', 'PDF').click(); await wait(100);
    const pdf = names();
    byText('.files-kinds .chipbtn', 'Tous').click();
    const where = d.querySelector('.files select'); where.value = 'out'; where.dispatchEvent(new Event('change'));
    const out = await settle((l) => l.length && !l.includes('rapport-2026.pdf'));
    where.value = 'all'; where.dispatchEvent(new Event('change')); await settle((l) => l.includes('rapport-2026.pdf'));
    type(d.querySelector('.files input[type=search]'), 'rapport-2026');
    const found = await settle((l) => l.length && !l.includes('contrat.docx'));
    byText('.files-row .files-name', 'rapport-2026.pdf').click();
    const viewer = await until(() => dlg() !== d && dlg()?.querySelector('.viewer-frame'));
    const view = [dlg()?.querySelector('h2')?.textContent, !!viewer]; dlg().close(); await wait(150);
    byText('.files-row .files-name', 'rapport-2026.pdf').closest('.files-row').querySelector('.ibtn:last-child').click();
    await until(() => ($('.rd-head h2')?.textContent || '').includes('Rapport annuel'), 6000);
    const opened = [$('.rd-head h2')?.textContent, !$$('dialog[open]').length];
    return { all, looks, pdf, out, found, view, opened };`);
  ok(r?.all.includes('rapport-2026.pdf') && r.all.includes('chalet.png') && r.all.includes('contrat.docx') && !r.all.includes('logo.png') && !r.all.includes('scan-perdu.pdf') && !r.all.includes('invitation.ics') && r.looks.thumb,
    'Pièces jointes : les fichiers de tous les dossiers, sans les logos du texte, les invitations ni la corbeille ; une image a son aperçu', r && { all: r.all, looks: r.looks });
  ok(r?.pdf.length && r.pdf.every((x) => /\.pdf$/.test(x)) && r.pdf.includes('rapport-2026.pdf') && JSON.stringify(r.out) === '["contrat.docx"]' && JSON.stringify(r.found) === '["rapport-2026.pdf"]',
    '… par genre (PDF), par sens (envoyées), et par recherche (le nom du fichier)', r && { pdf: r.pdf, out: r.out, found: r.found });
  ok(r?.view[0] === 'rapport-2026.pdf' && r.view[1] && /Rapport annuel/.test(r.opened[0]) && r.opened[1], '… un fichier s’ouvre sur place, et « Ouvrir le message » mène au message', r && { view: r.view, opened: r.opened });

  // ----- nouveaux expéditeurs à trier -----
  r = await step('nouveaux expéditeurs', `
    const tri = await module('trier.js'), ui = await module('ui.js'), rules = await module('rules.js');
    await settings('Lecture');
    const pick = [...dlg().querySelectorAll('.setting')].find((x) => x.querySelector('.setting-label')?.textContent === 'Trier d’abord les nouveaux expéditeurs')?.querySelector('.switch[role=switch]');
    const offered = !!pick && !pick.checked; pick.click();
    await until(() => tri.screenBox() && ui.prefs.screen === 'on' && ui.prefs.screenSince, 6000);
    const box = tri.screenBox(), folder = box?.name; await closeAll(); await wait(30);
    const from = (name, email) => [{ name, email }];
    await make({ subject: 'Proposition d’affaires', ...text('Bonjour, je me présente.'), from: from('Inconnu Nouveau', 'nouveau@ailleurs.test') });
    await make({ subject: 'Votre code de connexion', ...text('Votre code : 482913'), from: from('Service', 'securite@service-neuf.test') });
    await make({ subject: 'Des nouvelles du chalet', ...text('Salut !'), from: from('Maude Gagnon', 'maude@exemple.test') });
    await make({ subject: 'Offre exclusive', ...text('Achetez maintenant.'), from: from('Pourriel', 'pourriel@ailleurs.test') });
    // Retenu par le serveur, qui ne voit pas le carnet : la page le ramène.
    await make({ subject: 'Retenu par le serveur', ...text('Coucou.'), from: from('Maude Gagnon', 'maude@exemple.test') }, box.id);
    const where = async (subject) => Object.keys((await jm([['Email/query', { accountId: 'a1', filter: { subject } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['mailboxIds'] }, 'e']]))[1][1].list[0]?.mailboxIds || {}).join();
    await until(async () => { await tri.sweepScreen(true); return (await where('Offre exclusive')) === box.id; }, 9000);
    const moved = { nouveau: await where('Proposition d’affaires'), code: await where('Votre code de connexion'), maude: await where('Des nouvelles du chalet'), pourriel: await where('Offre exclusive'), back: await where('Retenu par le serveur') };
    const banner = (await until(async () => { refresh(); await wait(450); const n = $('.lh-note.is-screen'); return n && /^2 /.test(n.textContent) && n; }, 9000) || $('.lh-note.is-screen'))?.textContent;
    byText('.lh-note.is-screen .linkbtn', 'Les trier').click();
    const d = await until(() => $$('dialog[open]').find((x) => x.querySelector('.screen')), 6000);
    await until(() => d.querySelectorAll('.screen-row').length === 2, 6000);
    const people = [...d.querySelectorAll('.screen-row')].map((x) => x.dataset.email).sort();
    clearToasts();
    d.querySelector('.screen-row[data-email="nouveau@ailleurs.test"] .btn.primary').click();
    await until(() => d.querySelectorAll('.screen-row').length === 1, 6000);
    const yes = [await where('Proposition d’affaires'), ui.prefs.screenOk.includes('nouveau@ailleurs.test'), toasts()];
    clearToasts();
    d.querySelector('.screen-row[data-email="pourriel@ailleurs.test"] .screen-acts .btn:not(.primary)').click();
    await until(() => !d.querySelector('.screen-row'), 6000);
    const no = [await where('Offre exclusive'), toasts(), rules.isBlocked('pourriel@ailleurs.test'), d.querySelector('.screen > [role=status]').textContent];
    await closeAll();
    // La suite, de quelqu'un d'accepté, reste dans la boîte de réception.
    await make({ subject: 'Suite de la proposition', ...text('Re.'), from: from('Inconnu Nouveau', 'nouveau@ailleurs.test') });
    await wait(200); await tri.sweepScreen(true); await wait(200);
    const after = await where('Suite de la proposition');
    ui.prefs.screen = 'off'; ui.savePrefs();
    return { offered, folder, id: box?.id, moved, banner, people, yes, no, after };`);
  ok(r?.offered && r.folder === 'À trier' && r.moved.nouveau === r.id && r.moved.pourriel === r.id && r.moved.code === 'm-inbox' && r.moved.maude === 'm-inbox' && r.moved.back === 'm-inbox' && /2 messages de nouveaux expéditeurs attendent dans « À trier »/.test(r.banner),
    'nouveaux expéditeurs à trier : le message de quelqu’un de nouveau va « À trier » ; pas un code attendu, ni quelqu’un qui a déjà écrit ; ce qu’y a laissé le serveur de quelqu’un du carnet revient ; un avis le dit', r && { folder: r.folder, id: r.id, moved: r.moved, banner: r.banner });
  ok(JSON.stringify(r?.people) === '["nouveau@ailleurs.test","pourriel@ailleurs.test"]' && r.yes[0] === 'm-inbox' && r.yes[1] && /Inconnu Nouveau peut maintenant vous écrire/.test(r.yes[2])
    && r.no[0] === 'm-junk' && /pourriel@ailleurs\.test est bloqué/.test(r.no[1]) && r.no[2] && /Personne à trier/.test(r.no[3]) && r.after === 'm-inbox',
    '… « Accepter » le ramène dans la boîte de réception, et sa suite y reste ; « Refuser » le bloque et range ses messages aux indésirables', r && { people: r.people, yes: r.yes, no: r.no, after: r.after });

  // ----- réponse rapide -----
  r = await step('réponse rapide', `
    const maude = [{ name: 'Maude Gagnon', email: 'maude@exemple.test' }];
    await receive('Samedi au lac', { ...text('Tu viens samedi ?'), from: maude });
    const box = await until(() => $('.quick-text'));
    const shown = [box?.placeholder, getComputedStyle($('.quick-acts')).display];
    type(box, 'Oui, j’y serai.');
    // Le volet se redessine (une actualisation) : le texte reste.
    refresh(); await wait(900);
    const kept = $('.quick-text')?.value;
    clearToasts();
    // Le volet se redessine pendant l'envoi (une actualisation, la réponse qui arrive) : le texte envoyé n'y revient pas.
    const reader = await module('reader.js'), f0 = window.fetch; let redrawn = false;
    window.fetch = function (u, o) {
      const p = f0.apply(this, arguments);
      if (redrawn || !String(o?.body || '').includes('EmailSubmission/set')) return p;
      // La réponse du serveur tarde ; le volet se redessine entre-temps.
      redrawn = true; setTimeout(() => reader.renderReader(), 300);
      return p.then((res) => new Promise((ok) => setTimeout(() => ok(res), 900)));
    };
    $('.quick-text').focus(); key('Enter', { ctrlKey: true });
    const sentWhere = async (subject) => (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-sent', subject } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['to', 'subject', 'inReplyTo', 'preview', 'bodyValues', 'textBody', 'htmlBody'], fetchAllBodyValues: true }, 'e']]))[1][1].list;
    let seen = false;
    const went = await until(async () => { seen ||= !!$('.comp-editor'); const l = await sentWhere('RE: Samedi au lac'); return l.length && l; }, 9000);
    await until(() => /Message envoyé/.test(toasts()), 4000); window.fetch = f0; await wait(300);
    const m = went?.[0], body = m && Object.values(m.bodyValues || {}).map((v) => v.value).join(' ');
    const sent = m && [m.to.map((a) => a.email).join(), m.subject, !!m.inReplyTo?.length, /Oui, j’y serai\./.test(body), /Tu viens samedi \?/.test(body), /Message envoyé/.test(toasts()), !!$('.comp-editor'), seen, $('.quick-text')?.value, redrawn];
    // Ce qui l'empêche de partir (ici, une pièce jointe annoncée mais absente) : la rédaction s'ouvre, le texte déjà écrit.
    type($('.quick-text'), 'Ci-joint le plan.');
    $('.quick-text').focus(); key('Enter', { ctrlKey: true });
    const ask = await until(() => $$('dialog[open]').find((d) => /Pièce jointe oubliée/.test(d.textContent)), 6000);
    [...ask.querySelectorAll('button.btn')].find((b) => !b.classList.contains('primary')).click();
    await until(() => $('.comp-editor'), 6000);
    const shownUp = [$('.comp-editor')?.textContent.startsWith('Ci-joint le plan.'), $('.comp-subject')?.value, getComputedStyle($('.compose-host')).display !== 'none'];
    await shut();
    // « Continuer dans la rédaction » : le texte y passe, le curseur à sa suite.
    await until(() => $('.quick-text'), 6000);
    type($('.quick-text'), 'Je regarde ça');
    $('.quick-more').click();
    await until(() => $('.comp-editor'), 6000); await wait(100);
    document.execCommand('insertText', false, ' demain.');
    const more = [$('.comp-editor').firstElementChild?.textContent, $('.quick-text') ? 'visible' : 'caché'];
    await shut();
    return { shown, kept, sent, shownUp, more };`);
  ok(/Répondre à Maude Gagnon/.test(r?.shown?.[0]) && r.shown[1] === 'none' && r.kept === 'Oui, j’y serai.', 'réponse rapide : sous le message, « Répondre à Maude Gagnon… » ; le texte tapé reste quand le volet se redessine', r && { shown: r.shown, kept: r.kept });
  ok(r?.sent && r.sent[0] === 'maude@exemple.test' && r.sent[1] === 'RE: Samedi au lac' && r.sent[2] && r.sent[3] && r.sent[4] && r.sent[5] && !r.sent[6] && !r.sent[7] && r.sent[8] === '' && r.sent[9],
    '… Ctrl+Entrée l’envoie sans ouvrir la rédaction : à l’expéditeur, en réponse, le message cité dessous ; « Message envoyé » ; la case reste vide même si le volet se redessine pendant l’envoi', r?.sent);
  ok(r?.shownUp?.[0] && r.shownUp[1] === 'RE: Samedi au lac' && r.shownUp[2] && r.more?.[0] === 'Je regarde ça demain.',
    '… ce qui l’empêche de partir l’ouvre dans la rédaction, texte compris ; « Continuer dans la rédaction » aussi, le curseur à sa suite', r && { shownUp: r.shownUp, more: r.more });

  // ----- réactions -----
  r = await step('réactions', `
    const jmapMod = await module('jmap.js'), REACTION = 'text/vnd.google.email-reaction+json';
    const part = async (o) => ({ blobId: (await jmapMod.upload(new File([JSON.stringify(o)], 'r.json', { type: REACTION }))).blobId, type: REACTION, name: null, disposition: null });
    const maude = [{ name: 'Maude Gagnon', email: 'maude@exemple.test' }], me = [{ name: 'Camille Tremblay', email: 'demo@exemple.test' }];
    const cardOf = (name) => $$('.rd-scroll > .msg').find((x) => (x.querySelector('.msg-from')?.textContent || '').includes(name));
    const chips = () => $$('.reacts .react', cardOf('Maude Gagnon')).map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join();
    await make({ subject: 'Photos du chalet', ...text('Voici les photos.'), from: maude, to: me, cc: [{ name: 'Olivier Roy', email: 'olivier@exemple.test' }], messageId: ['photos-chalet@exemple.test'] });
    await make({ subject: 'RE: Photos du chalet', ...text('😂 Olivier a réagi.'), from: [{ name: 'Olivier Roy', email: 'olivier@exemple.test' }], to: me, inReplyTo: ['photos-chalet@exemple.test'], attachments: [await part({ version: 1, emoji: '😂' })] });
    // Pas valable (une version en texte) : elle se lit comme un message.
    await make({ subject: 'RE: Photos du chalet', ...text('Réaction bizarre'), from: [{ name: 'Léa Fortin', email: 'lea@exemple.test' }], to: me, inReplyTo: ['photos-chalet@exemple.test'], attachments: [await part({ version: '1', emoji: '🎉' })] });
    refresh(); await show('Photos du chalet');
    await until(() => $$('.rd-scroll > .msg').length === 2 && cardOf('Maude Gagnon')?.querySelector('.reacts .react'), 8000);
    const cards = $$('.rd-scroll > .msg').map((x) => x.querySelector('.msg-from')?.textContent.trim()), chip = cardOf('Maude Gagnon')?.querySelector('.reacts .react');
    const seen = [chip?.textContent, chip?.title, $('.rd-head .pill')?.textContent || '', !!$$('.att-name').find((x) => /json|sans nom/i.test(x.textContent)), !!cardOf('Léa Fortin')?.querySelector('.reacts .react')];
    clearToasts();
    cardOf('Maude Gagnon').querySelector('.msg-react').click();
    const picks = await until(() => $$('.react-pick').length && $$('.react-pick'));
    picks.find((b) => b.textContent === '👍').click();
    const mine = await until(() => chips().includes('👍*') && chips(), 4000);
    await until(() => /Réaction envoyée : 👍/.test(toasts()), 6000);
    const sent = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-sent', subject: 'RE: Photos du chalet' } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['to', 'cc', 'inReplyTo', 'attachments'] }, 'e']]))[1][1].list[0];
    const att = sent?.attachments?.find((a) => a.type === REACTION), json = att && JSON.parse(await jmapMod.blobText(att.blobId));
    // Revenue du serveur, la sienne reste marquée ; elle ne se montre pas comme un message.
    refresh(); await wait(900); await show('Photos du chalet');
    // (Sur un poste lent, la conversation relue peut tarder : on attend qu'elle montre les deux réactions ; sinon, on dit ce qu'elle montre.)
    const after = await until(() => /😂/.test(chips()) && chips().includes('👍*') && chips(), 12000), afterSeen = chips(), shownAfter = $$('.rd-scroll > .msg').length;
    // Une infolettre, un message reçu en copie cachée : pas de quoi réagir.
    const can = () => !!$$('.msg-actions .ibtn').find((b) => b.getAttribute('aria-label') === 'Réagir');
    await receive('Nouvelles de la quincaillerie', { ...text('Promotions'), from: [{ name: 'Quincaillerie', email: 'info@quincaillerie.test' }], to: me, 'header:List-Unsubscribe:asURLs': ['https://quincaillerie.test/desabo'] });
    const news = can();
    await receive('Souper vendredi', { ...text('On apporte quoi ?'), from: [{ name: 'Léa Fortin', email: 'lea@exemple.test' }], to: [{ name: 'Les amis', email: 'amis@exemple.test' }] });
    const hidden = can();
    return { cards, seen, mine, sent: sent && [sent.to.map((a) => a.email).join(), (sent.cc || []).map((a) => a.email).join(), (sent.inReplyTo || []).join()], json, after, afterSeen, shownAfter, news, hidden };`);
  ok(r?.cards?.length === 2 && /Maude Gagnon/.test(r.cards.join()) && /Léa Fortin/.test(r.cards.join()) && /^😂/.test(r.seen[0]) && /Olivier Roy/.test(r.seen[1]) && r.seen[2] === '2' && !r.seen[3] && !r.seen[4],
    'réactions : celle d’Olivier se lit sous le message de Maude (« 😂 », son nom), pas comme un message de plus ; une réaction mal écrite reste un message', r && { cards: r.cards, seen: r.seen });
  ok(/👍\*/.test(r?.mine || '') && r.sent?.[0] === 'maude@exemple.test' && r.sent[1] === 'olivier@exemple.test' && r.sent[2] === 'photos-chalet@exemple.test' && r.json?.version === 1 && r.json.emoji === '👍'
    && /😂/.test(r.after || '') && /👍\*/.test(r.after || '') && r.shownAfter === 2 && r.news === false && r.hidden === false,
    '… « Réagir » : 👍 part à tous en réponse au message (le format de Gmail), se lit tout de suite et reste marqué comme le sien ; rien à une infolettre ni à un message reçu en copie cachée', r && { mine: r.mine, sent: r.sent, json: r.json, after: r.after, afterSeen: r.afterSeen, shownAfter: r.shownAfter, news: r.news, hidden: r.hidden });

  // ----- partager un dossier, un calendrier -----
  r = await step('partager un dossier', `
    const folder = (name) => byText('.nav [role=treeitem]', name), enter = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    folder('Factures').querySelector('.folder-more').click(); (await item('Partager…')).click();
    const d = await until(() => dlg()?.querySelector('.share-add input') && dlg(), 6000), input = d.querySelector('.share-add input');
    const empty = d.querySelector('.share-none')?.textContent || '', title = d.querySelector('h2')?.textContent;
    type(input, 'ma');
    const pick = await until(() => [...d.querySelectorAll('.share-pick')].find((b) => b.textContent.includes('Maude Gagnon')), 4000);
    const found = [...d.querySelectorAll('.share-pick')].map((b) => b.textContent);
    pick.click();
    await until(() => d.querySelector('.share-row'));
    const sel = d.querySelector('.share-row select'); sel.value = 'edit'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    type(input, 'famille@exemple.test'); enter(input);
    await until(() => d.querySelectorAll('.share-row').length === 2, 4000);
    type(input, 'demo@exemple.test'); enter(input);
    const self = await until(() => d.querySelector('.form-error')?.textContent, 3000);
    clearToasts(); byText('button', 'Enregistrer', d).click();
    await until(() => /Partage enregistré/.test(toasts()), 6000);
    const share = (await jm([['Mailbox/get', { accountId: 'a1', ids: ['m-fact'] }, 'm']]))[0][1].list.find((b) => b.id === 'm-fact').shareWith;
    // Rouvert : ce qui est partagé se relit ; retirer quelqu'un.
    folder('Factures').querySelector('.folder-more').click(); (await item('Partager…')).click();
    const again = await until(() => dlg()?.querySelectorAll('.share-row').length === 2 && dlg(), 6000);
    const listed = [...again.querySelectorAll('.share-row')].map((x) => x.querySelector('.share-who b').textContent + ':' + x.querySelector('select').value);
    again.querySelector('.share-row .ibtn').click();
    byText('button', 'Enregistrer', again).click(); await until(() => !dlg(), 6000);
    const after = (await jm([['Mailbox/get', { accountId: 'a1', ids: ['m-fact'] }, 'm']]))[0][1].list.find((b) => b.id === 'm-fact').shareWith;
    return { title, empty, found, self, share, rows: listed, after };`);
  ok(r?.title === 'Partager le dossier « Factures »' && /partagé avec personne/.test(r.empty) && r.found.length === 1 && /C’est vous/.test(r.self || '')
    && r.share?.p1?.mayRemoveItems === true && r.share.p1.mayShare === false && r.share?.p4?.mayReadItems === true && r.share.p4.mayAddItems === false,
    'partager un dossier : chercher dans l’annuaire du serveur (« ma » → Maude), ou donner l’adresse ; deux niveaux ; pas soi-même', r);
  ok(r?.rows?.join() === 'Maude Gagnon:edit,Famille:read' && Object.keys(r.after || {}).join() === 'p4', '… rouvert, ce qui est partagé se relit, à son niveau ; on retire quelqu’un', r && { rows: r.rows, after: r.after });
  r = await step('partager un calendrier', `
    const btn = (label) => $$('button').find((b) => b.getAttribute('aria-label') === label);
    btn('Agenda').click();
    await until(() => btn('Options de l’agenda'), 8000); await wait(900);
    btn('Options de l’agenda').click();
    const it = await item('Partager « Famille »…'), labels = $$('.menu button').map((b) => b.textContent).filter((x) => /Partager/.test(x));
    it.click();
    const d = await until(() => dlg()?.querySelector('.share-add input') && dlg(), 6000), input = d.querySelector('.share-add input');
    const title = d.querySelector('h2')?.textContent, levels = [...d.querySelectorAll('.share-add select option')].map((o) => o.textContent);
    type(input, 'Olivier');
    (await until(() => d.querySelector('.share-pick'), 4000)).click();
    clearToasts(); byText('button', 'Enregistrer', d).click(); await until(() => !dlg(), 6000);
    const share = (await jm([['Calendar/get', { accountId: 'a1', ids: ['cal2'] }, 'c']]))[0][1].list[0].shareWith;
    btn('Courriel').click(); await wait(700);
    return { labels, title, levels, share, toast: toasts() };`);
  ok(r?.labels?.join() === 'Partager « Personnel »…,Partager « Famille »…' && r.title === 'Partager le calendrier « Famille »' && r.levels.join() === 'Peut voir,Peut modifier,Peut tout faire'
    && r.share?.p2?.mayReadItems === true && r.share.p2.mayWriteAll === false && /Partage enregistré/.test(r.toast),
    'partager un calendrier : depuis les options de l’agenda, avec Olivier, « Peut voir »', r);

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

  // ----- traduire un message (le faux LibreTranslate de mock-jmap.mjs, qui ne prend que 3 morceaux à la fois) -----
  const translator = async () => (await fetch('http://127.0.0.1:18971/essai?traductions')).json();
  let seen = (await translator()).length;
  r = await step('traduire un message', `
    const tr = await module('traduction.js'), ui = await module('ui.js'), said = () => $('.banner.is-translate > span:not(.ico):not(.spin)');
    await until(() => tr.languagesNow().length, 9000);
    const shown = () => ($('.reader iframe.mailframe')?.contentDocument?.body?.textContent || '').replace(/\\s+/g, ' ').trim();
    await receive('Your order has shipped', html('<p>Hello Camille,</p><p>Your order has been shipped. <a id="suivi" href="https://boutique.test/suivi?n=42" title="Track it">Click here to track it</a>.</p><p>The code is <code>see the box</code> and <span class="notranslate">Thank you</span>.</p><table><tr><td>Thank you for your order</td></tr></table><p>Best regards,<br>The team</p>'));
    const offer = [said()?.textContent, $('.banner.is-translate .tr-go')?.textContent];
    $('.banner.is-translate .tr-go').click();
    await until(() => $('.banner.is-translate .tr-flip') && /Bonjour Camille/.test(shown()), 9000);
    const d = $('.reader iframe.mailframe').contentDocument, a = d.getElementById('suivi');
    const done = { banner: said().textContent, text: shown(), link: a && [a.getAttribute('href'), a.getAttribute('title'), a.textContent], code: d.querySelector('code')?.textContent, quiet: d.querySelector('.notranslate')?.textContent };
    $('.banner.is-translate .tr-flip').click();
    await until(() => /Hello Camille/.test(shown()), 6000);
    const back = { banner: said()?.textContent, text: shown(), flip: $('.banner.is-translate .tr-flip')?.textContent };
    $('.banner.is-translate .tr-flip').click();
    await until(() => /Bonjour Camille/.test(shown()), 6000);
    await receive('Meeting tomorrow', html('<p>Hello, the meeting is tomorrow. Please read the message and see you at the meeting with the team.</p>'));
    const second = !!$('.banner.is-translate .tr-go');
    $('.banner.is-translate .tr-never').click(); await wait(300);
    const never = [...(ui.prefs.translateNever || [])], gone = !$('.banner.is-translate');
    await receive('Team news', html('<p>Hello all, the team will see you at the meeting tomorrow. Thank you for all your help with this.</p>'));
    const third = !!$('.banner.is-translate');
    await show('Your order has shipped');
    const kept = [said()?.textContent, /Bonjour Camille/.test(shown())];
    return { offer, done, back, second, never, gone, third, kept };`);
  let sent = (await translator()).slice(seen);
  ok(r?.offer?.[0] === 'Ce message semble écrit en anglais.' && r.offer[1] === 'Traduire en français', 'un message dans une autre langue : Harfang propose de le traduire', r?.offer);
  ok(r?.done?.banner === 'Traduction : anglais → français' && /Bonjour Camille,\s*Votre commande a été expédiée\. Cliquez ici pour suivre la\./.test(r.done.text) && /Merci vous pour votre commande/.test(r.done.text),
    '… traduit, il s’affiche en français à la place de l’original', r?.done);
  ok(r?.done?.link?.join('|') === 'https://boutique.test/suivi?n=42|Track it|Cliquez ici pour suivre la' && r.done.code === 'see the box' && r.done.quiet === 'Thank you',
    '… ses liens mènent où ils menaient ; le code, et ce que l’expéditeur marque « notranslate », restent tels quels', r?.done);
  ok(sent.filter((x) => x.detect).length === 1 && sent.filter((x) => !x.detect).map((x) => x.n).join() === '5,2,2,1' && sent.every((x) => x.detect || (x.format === 'html' && x.source === 'en' && x.target === 'fr'))
    && !/boutique\.test|see the box|Track it/.test(JSON.stringify(sent)),
    '… seul son texte part au traducteur, par lots qu’il accepte : ni l’adresse d’un lien, ni le code ; deviner la langue n’envoie rien', sent.map((x) => (x.detect ? 'detect' : `${x.n} ${x.format} ${x.source}→${x.target}`)));
  ok(r?.back?.banner === 'Vous lisez le message original.' && /Hello Camille/.test(r.back.text) && r.back.flip === 'Afficher la traduction', '« Afficher l’original » : le message tel qu’il est arrivé, la traduction à un clic', r?.back);
  ok(r?.second && r.never?.join() === 'en' && r.gone && !r.third && r.kept?.[0] === 'Traduction : anglais → français' && r.kept[1], '« Ne plus le proposer pour cette langue » : retenu pour l’anglais ; un message déjà traduit le reste', r);
  seen = (await translator()).length;
  r = await step('traduire un texte simple', `
    const ui = await module('ui.js'), said = () => $('.banner.is-translate > span:not(.ico):not(.spin)');
    const plain = () => $('.reader iframe.mailframe')?.contentDocument?.querySelector('.plain')?.textContent || '';
    const more = async (label) => { $$('.msg-actions .ibtn').find((b) => b.getAttribute('aria-label') === 'Autres actions').click(); (await item(label)).click(); };
    await receive('Room for the meeting', text('Hello,\\n\\nThe meeting is tomorrow at 10. See https://salle.test/plan for the room and please read the\\nmessage from the team before the meeting, thank you for all your help with this.\\n\\n> Hello, will the team see the new order?\\n\\nBest regards'));
    const offered = !!$('.banner.is-translate');
    await more('Traduire en français');
    await until(() => $('.banner.is-translate .tr-flip') && /^Bonjour,/.test(plain()), 9000);
    const d = $('.reader iframe.mailframe').contentDocument;
    const out = { banner: said().textContent, text: plain(), links: [...d.querySelectorAll('a')].map((a) => a.getAttribute('href')) };
    await more('Afficher l’original');
    await until(() => /^Hello,/.test(plain()), 6000);
    const back = said()?.textContent;
    await settings('Lecture');
    const wrap = [...dlg().querySelectorAll('.setting-label')].find((x) => /Traduction jamais proposée/.test(x.textContent))?.closest('.setting');
    const listed = wrap ? [...wrap.querySelectorAll('.item-name')].map((x) => x.textContent) : [];
    const to = [...dlg().querySelectorAll('select.field')].find((s) => [...s.options].some((o) => o.textContent === 'La langue de Harfang (français)'));
    const targets = to ? [...to.options].map((o) => o.value) : [];
    wrap?.querySelector('.ibtn')?.click(); await wait(200);
    const after = [...(ui.prefs.translateNever || [])], hidden = !!wrap?.hidden;
    await closeAll();
    return { offered, out, back, listed, targets, after, hidden };`);
  sent = (await translator()).slice(seen);
  ok(r && !r.offered && r.out?.banner === 'Traduction : anglais → français' && r.out.links.join() === 'https://salle.test/plan'
    && /^Bonjour,\n\nLe réunion est demain à 10\. Voir https:\/\/salle\.test\/plan pour le salle et veuillez lire le message de le équipe avant le réunion, merci vous pour toute votre aide avec ceci\.\n\n> Bonjour, va le équipe voir le nouvelle commande\?\n\nMeilleures salutations$/.test(r.out.text),
    'un texte simple, traduit par le menu « ⋯ » même quand on ne le propose plus : ses paragraphes, sa citation et son lien gardés', r?.out);
  ok(sent.filter((x) => x.detect).length === 1 && sent.filter((x) => !x.detect).map((x) => `${x.n} ${x.format}`).join() === '4 text,2 text,2 text' && r?.back === 'Vous lisez le message original.',
    '… envoyé en texte, par lots ; l’original revient par le même menu', { sent: sent.map((x) => (x.detect ? 'detect' : `${x.n} ${x.format}`)), back: r?.back });
  ok(r?.listed?.join() === 'anglais' && r.targets.join() === ',en,es' && !r.after.length && r.hidden,
    'Réglages → Lecture : une langue qu’on ne propose plus s’y retire, et l’on y choisit vers quelle langue traduire', r && { listed: r.listed, targets: r.targets, after: r.after, hidden: r.hidden });

  // ----- l'assistant : le faux modèle de mock-jmap.mjs -----
  const model = async () => (await fetch('http://127.0.0.1:18971/essai?ia')).json();
  let asked = (await model()).length;
  await fetch('http://127.0.0.1:18971/essai?ia-occupe'); // la première demande le trouve occupé
  r = await step('résumer une conversation', `
    const lea = [{ name: 'Léa Fortin', email: 'lea@exemple.test' }], me = [{ name: 'Camille Tremblay', email: 'demo@exemple.test' }], at = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    await make({ subject: 'Souper de jeudi', ...text('Salut ! On se fait un souper jeudi ? Je peux réserver chez Toqué.'), from: lea, to: me, messageId: ['souper-1@exemple.test'], receivedAt: at(5) }, 'm-inbox', { $seen: true });
    await make({ subject: 'RE: Souper de jeudi', ...text('Bonne idée. 19 h ?\\n\\nLe jeu. 3 déc., Léa Fortin a écrit :\\n> Salut ! On se fait un souper jeudi ? Je peux réserver chez Toqué.'), from: me, to: lea, inReplyTo: ['souper-1@exemple.test'], messageId: ['souper-2@exemple.test'], receivedAt: at(4) }, 'm-sent', { $seen: true });
    await make({ subject: 'RE: Souper de jeudi', ...html('<p>Parfait, je réserve pour 19 h.</p><blockquote type="cite"><p>Bonne idée. 19 h ?</p></blockquote>'), from: lea, to: me, inReplyTo: ['souper-2@exemple.test'], messageId: ['souper-3@exemple.test'], receivedAt: at(3) });
    refresh(); await show('Souper de jeudi');
    const box = () => $('.rd-scroll > .assist');
    const head = $('[data-f="rd-assist"]'), label = head?.getAttribute('aria-label');
    head.click();
    const first = (await until(() => box(), 3000))?.getAttribute('aria-busy');
    await until(() => box()?.querySelector('.assist-state.is-error'), 9000);
    const busy = box()?.querySelector('.assist-state > span:not(.ico)')?.textContent;
    [...box().querySelectorAll('.assist-state button')].find((b) => b.textContent === 'Réessayer').click();
    await until(() => box() && !box().hasAttribute('aria-busy') && box().querySelector('.assist-text')?.textContent, 9000);
    const said = box()?.querySelector('.assist-text')?.textContent, foot = box()?.querySelector('.assist-foot')?.textContent;
    // Le volet se redessine : le résumé reste en tête.
    refresh(); await wait(900);
    const kept = $('.rd-scroll')?.firstElementChild === box() && box()?.querySelector('.assist-text')?.textContent === said;
    clip(); box().querySelector('[aria-label="Copier le résumé"]').click(); await wait(200);
    const copied = window.copied;
    box().querySelector('[aria-label="Fermer le résumé"]').click(); await wait(100);
    const closed = !box();
    // Réglages → Lecture : l'assistant se masque.
    await settings('Lecture');
    const named = (x) => x.querySelector('.setting-label')?.textContent === 'Proposer de résumer une conversation et de rédiger une réponse';
    const wrap = [...dlg().querySelectorAll('.setting')].find(named);
    const hint = wrap?.querySelector('small')?.textContent, pick = wrap?.querySelector('.switch[role=switch]');
    if (pick.checked) pick.click();
    await closeAll(); await wait(300);
    const gone = !$('[data-f="rd-assist"]');
    $$('.msg-actions .ibtn').filter((b) => b.getAttribute('aria-label') === 'Autres actions').pop().click();
    await item('Imprimer');
    const inMenu = $$('.menu .menu-item').some((b) => /Résumer|Proposer une réponse/.test(b.textContent));
    await closeAll();
    await settings('Lecture');
    const pick2 = [...dlg().querySelectorAll('.setting')].find(named)?.querySelector('.switch[role=switch]');
    if (!pick2.checked) pick2.click();
    await closeAll(); await wait(300);
    return { label, first, busy, said, foot, kept, copied, closed, hint, gone, inMenu, back: !!$('[data-f="rd-assist"]') };`);
  let heard = (await model()).slice(asked);
  ok(r?.label === 'Résumer la conversation' && r.first === 'true' && r.busy === 'L’assistant est occupé : réessayez dans un moment',
    'l’assistant : « Résumer la conversation » en tête ; un modèle occupé se dit, avec de quoi réessayer', r && { label: r.label, first: r.first, busy: r.busy });
  ok(r?.said === '• Sujet : RE: Souper de jeudi.\n• 3 message(s), le dernier de Léa Fortin.' && /^Écrit par « essai-ia », le modèle choisi par votre administrateur\. Il peut se tromper/.test(r.foot)
    && r.kept && r.copied === r.said && r.closed,
    '… le résumé s’écrit au fil, sans la réflexion du modèle ni son gras ; il dit qui l’a écrit, reste quand le volet se redessine, se copie, se ferme', r && { said: r.said, foot: r.foot, kept: r.kept, copied: r.copied, closed: r.closed });
  const u = heard.at(-1)?.user || '';
  ok(heard.length === 2 && heard.every((x) => x.model === 'essai-ia' && x.stream === true) && /Write in French\./.test(heard[1].system)
    && /^Now: .+\nSubject: RE: Souper de jeudi\n\n--- Email 1 of 3 ---\nFrom: Léa Fortin\n/.test(u) && /--- Email 2 of 3 ---\nFrom: Camille Tremblay \(me\)\n/.test(u)
    && u.split('Bonne idée. 19 h ?').length === 2 && u.split('Salut ! On se fait').length === 2 && !/a écrit|@exemple\.test|^>/m.test(u) && /Parfait, je réserve pour 19 h\.$/.test(u),
    '… au modèle, la conversation dans l’ordre, chacun son texte sans l’historique cité, ce qu’on a écrit marqué « (me) », sans les adresses', heard.map((x) => x.user));
  ok(/^Par « essai-ia », le modèle choisi par votre administrateur\./.test(r?.hint || '') && r.gone && !r.inMenu && r.back,
    'Réglages → Lecture → Assistant : masqué, il quitte l’en-tête et le menu « ⋯ »', r && { hint: r.hint, gone: r.gone, inMenu: r.inMenu, back: r.back });
  asked = (await model()).length;
  r = await step('proposer une réponse', `
    const app = await module('app.js'), list = app.S.thread.emails, last = [...list].sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1))[0];
    $('.msg[data-id="' + last.id + '"] .msg-actions [aria-label="Autres actions"]').click();
    (await item('Proposer une réponse…')).click();
    const d = await until(() => dlg());
    const title = d.querySelector('h2')?.textContent, okBtn = () => d.querySelector('.dlg-actions .btn.primary');
    type(d.querySelector('textarea.assist-ask'), 'oui pour 19 h, je serai là');
    okBtn().click();
    await until(() => okBtn().textContent === 'Répondre avec ce texte', 9000);
    const draft = d.querySelector('.assist-text')?.textContent, other = !d.querySelector('.assist.is-draft > .linkbtn')?.hidden;
    okBtn().click();
    await until(() => $('.comp-editor'), 6000); await wait(300);
    const composed = [editorText().startsWith('Bonjour,'), /Entendu : oui pour 19 h, je serai là\./.test(editorText()), $('.comp-subject')?.value, /Parfait, je réserve pour 19 h/.test(editorText())];
    await shut();
    // Depuis la réponse rapide : ce qui y est écrit sert de consigne, le brouillon prend sa place.
    const area = await until(() => $('.quick-text'), 6000);
    type(area, 'merci, à jeudi'); area.focus(); await wait(100);
    $('[data-f="quick-help"]').click();
    const d2 = await until(() => dlg()), ok2 = () => d2.querySelector('.dlg-actions .btn.primary');
    const start = d2.querySelector('textarea.assist-ask').value;
    ok2().click();
    // Annuler pendant l'écriture : la demande s'arrête, rien ne change.
    await until(() => d2.querySelector('.assist-text')?.textContent, 6000);
    [...d2.querySelectorAll('.dlg-actions .btn')].find((b) => b.textContent === 'Annuler').click();
    await until(() => !dlg(), 3000); await wait(200);
    const untouched = $('.quick-text').value;
    $('[data-f="quick-help"]').click();
    const d3 = await until(() => dlg()), ok3 = () => d3.querySelector('.dlg-actions .btn.primary');
    ok3().click();
    await until(() => ok3().textContent === 'Répondre avec ce texte', 9000);
    ok3().click();
    await until(() => !dlg(), 3000); await wait(200);
    const quick = $('.quick-text').value, focused = document.activeElement === $('.quick-text');
    type($('.quick-text'), '');
    return { title, draft, other, composed, start, untouched, quick, focused };`);
  heard = (await model()).slice(asked);
  ok(r?.title === 'Proposer une réponse' && r.draft === 'Bonjour,\n\nEntendu : oui pour 19 h, je serai là.\n\nBonne journée' && r.other
    && r.composed?.join() === 'true,true,RE: Souper de jeudi,true',
    'l’assistant : « Proposer une réponse… » (menu « ⋯ ») écrit un brouillon d’après ce qu’on veut dire ; il s’ouvre dans la rédaction, au-dessus du message cité', r && { draft: r.draft, composed: r.composed });
  ok(r?.start === 'merci, à jeudi' && r.untouched === 'merci, à jeudi' && r.quick === 'Bonjour,\n\nEntendu : merci, à jeudi.\n\nBonne journée' && r.focused,
    '… depuis la réponse rapide : ce qui y est écrit sert de consigne, et le brouillon y revient ; « Annuler » en chemin n’y change rien', r && { start: r.start, untouched: r.untouched, quick: r.quick, focused: r.focused });
  ok(heard.length === 3 && heard.every((x) => /^You draft a reply to the last email/.test(x.system) && /on behalf of Camille Tremblay\./.test(x.system))
    && /instructions for this reply: oui pour 19 h, je serai là$/m.test(heard[0].system) && /instructions for this reply: merci, à jeudi$/m.test(heard[2].system)
    && /--- Email 3 of 3 ---/.test(heard[0].user),
    '… au modèle : la conversation jusqu’au message auquel on répond, et la consigne', heard.map((x) => /instructions for this reply: (.*)$/m.exec(x.system)?.[1]));

  // ----- chercher en le disant (l'assistant) -----
  asked = (await model()).length;
  r = await step('chercher en le disant', `
    clearToasts(); await closeAll(); const out = {};
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
    const p = await until(() => $('dialog.palette[open]'), 3000), i = p.querySelector('input'); i.value = 'en le disant'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(80);
    out.offered = p.querySelector('.palette-label')?.textContent; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const d = await until(() => dlg()?.querySelector('.ai-search') && dlg(), 4000), ph = d.querySelector('.ai-search input'), note = () => d.querySelector('.ai-search-note').textContent;
    await wait(100); out.focused = document.activeElement === ph; out.note = note();
    type(ph, 'du charabia'); byText('button', 'Remplir', d).click(); await until(() => /n’a pas compris/.test(note()), 8000); out.lost = note();
    type(ph, 'les factures de Paul depuis septembre avec pièces jointes'); ph.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await until(() => /Relisez la recherche/.test(note()), 8000); out.said = note();
    const field = (label) => [...d.querySelectorAll('label.stack')].find((l) => l.firstChild?.textContent === label)?.querySelector('input')?.value;
    out.fields = [field('De'), field('À'), field('Objet'), field('Contient les mots'), field('Reçu après le'), field('Reçu avant le'), [...d.querySelectorAll('label.inline')].find((l) => /Avec pièce jointe/.test(l.textContent)).querySelector('input').checked].join('|');
    byText('button', 'Rechercher', d).click(); await until(() => !dlg(), 4000); await wait(300); out.box = $('.search input').value;
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => !$('.search input').value && rows() > 3, 6000);
    return out;`);
  heard = (await model()).slice(asked);
  ok(r?.offered === 'Chercher en le disant…' && r.focused && /Seule cette phrase est envoyée à l’assistant/.test(r.note) && /L’assistant n’a pas compris cette demande/.test(r.lost)
    && /^Paul\|\|\|facture\|\d{4}-09-01\|\|true$/.test(r.fields) && /Relisez la recherche ci-dessous, puis lancez-la\./.test(r.said) && /^facture de:Paul après:\d{4}-09-01 pj$/.test(r.box),
    'chercher en le disant : la phrase remplit la recherche avancée, qu’on relit avant de la lancer ; une demande incomprise se dit', r);
  ok(heard.length === 2 && heard.every((x) => /^You turn a request for emails/.test(x.system) && /Today is \d{4}-\d{2}-\d{2}/.test(x.system)) && heard[1].user === 'les factures de Paul depuis septembre avec pièces jointes',
    '… au modèle : la phrase seule, et la date du jour', heard.map((x) => x.user));

  // ----- faire le ménage : pour un expéditeur, garder le plus récent ou les derniers jours ; « Annuler » ; la liste des réglages -----
  r = await step('faire le ménage', `
    clearToasts(); await closeAll();
    const ago = (d) => new Date(Date.now() - d * 86400e3).toISOString(), promo = [{ name: 'Boutique Ménage', email: 'promo@menage.test' }];
    for (const [s, d, kw] of [['Promo du jour', 0.01, {}], ['Promo d’hier', 1, {}], ['Promo marquée', 5, { $flagged: true }], ['Promo du mois', 20, {}]]) await make({ subject: s, from: promo, receivedAt: ago(d) }, 'm-inbox', kw);
    refresh(); await until(() => row('Promo du jour'), 9000);
    const where = async () => { const r = await jm([['Email/query', { accountId: 'a1', filter: { from: 'promo@menage.test' } }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'mailboxIds'] }, 'e']]); return Object.fromEntries(r[1][1].list.map((m) => [m.subject, Object.keys(m.mailboxIds).join()])); };
    const open = async (subject) => { row(subject).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 })); (await item('Faire le ménage…')).click(); return until(() => dlg()?.classList.contains('tidy-dlg') && dlg()); };
    const out = {};
    // 1. Garder seulement le plus récent, vers la corbeille ; puis « Annuler ».
    let d = await open('Promo d’hier');
    out.texte = d.querySelector('.dlg-body p').textContent; out.choix = $$('.tidy-choices label', d).map((l) => l.textContent.trim()); out.vers = $$('select:not(.tidy-days) option', d).map((o) => o.textContent.trim()).slice(0, 2);
    d.querySelector('input[value=latest]').click(); byText('.dlg-actions button', 'Faire le ménage', d).click();
    await until(() => /Ménage fait/.test(toasts()), 8000); out.avis = toasts(); out.apres = await where();
    out.liste = await until(() => !row('Promo d’hier') && !row('Promo du mois') && rows(), 6000) && { jour: !!row('Promo du jour'), marquee: !!row('Promo marquée') };
    byText('.toast button', 'Annuler').click(); await until(() => /Ménage annulé/.test(toasts()), 6000);
    out.annule = await where(); out.garde = (await api('/api/menage', null, 'GET')).list.length;
    // 2. Garder seulement les dix derniers jours, vers les archives : gardé, il se voit dans Paramètres → Règles, et s'y retire.
    clearToasts(); d = await open('Promo du jour');
    d.querySelector('.tidy-days').value = '10'; d.querySelector('.tidy-days').dispatchEvent(new Event('change', { bubbles: true }));
    const to = d.querySelector('select:not(.tidy-days)'); to.value = [...to.options].find((o) => /Archives/.test(o.textContent)).value;
    out.jours = d.querySelector('input[value=days]').checked; byText('.dlg-actions button', 'Faire le ménage', d).click();
    await until(() => /Ménage fait/.test(toasts()), 8000); out.avis2 = toasts(); out.apres2 = await where(); clearToasts();
    await settings('Règles'); const box = await until(() => $('.tidy-list .item', dlg()), 6000);
    out.reglage = box?.textContent; box.querySelector('.ibtn').click(); await until(() => /Ménage retiré/.test(toasts()), 6000);
    out.vide = $('.tidy-list', dlg()).textContent; out.garde2 = (await api('/api/menage', null, 'GET')).list.length; await closeAll();
    // 3. Le menu « ⋯ » d'un message le propose aussi ; pas pour un message qu'on a envoyé.
    await show('Promo du jour');
    $$('.msg-actions .ibtn').find((b) => b.getAttribute('aria-label') === 'Autres actions').click(); out.lecteur = !!(await item('Faire le ménage…')); await closeAll();
    byText('.nav [role=treeitem]', 'Éléments envoyés')?.click(); await until(() => rows(), 6000); await wait(300);
    $('.rows .row:not(.skel)').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 })); await until(() => $('.menu'));
    out.envoyes = !!$$('.menu button, .menu [role=menuitem]').find((x) => x.textContent.includes('Faire le ménage')); await closeAll();
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => rows() > 3, 6000);
    return out;`);
  ok(r?.texte === 'Les messages de Boutique Ménage <promo@menage.test> dans « Boîte de réception » :' && r.choix.join('|').startsWith('Tout ranger, maintenant|Tout ranger, maintenant et à l’avenir|Garder seulement le plus récent|Garder seulement ceux des derniers')
    && r.vers.join() === 'Éléments supprimés,Archives', 'faire le ménage : depuis le clic droit, pour l’expéditeur et ce dossier ; quatre choix ; la corbeille puis les archives d’abord', r);
  ok(/Ménage fait : 2 messages rangés dans « Éléments supprimés »/.test(r?.avis) && r.apres['Promo du jour'] === 'm-inbox' && r.apres['Promo marquée'] === 'm-inbox' && r.apres['Promo d’hier'] === 'm-trash' && r.apres['Promo du mois'] === 'm-trash'
    && r.liste?.jour && r.liste.marquee, '… garder le plus récent : le reste part à la corbeille, sauf le message marqué d’un indicateur ; la liste suit', r);
  ok(Object.values(r?.annule || {}).every((x) => x === 'm-inbox') && r.garde === 0, '… « Annuler » remet tout, et le ménage n’est plus gardé', r);
  ok(r?.jours && /Ménage fait : 1 message rangé dans « Archives »/.test(r.avis2) && r.apres2['Promo du mois'] === 'm-archive' && r.apres2['Promo d’hier'] === 'm-inbox'
    && /promo@menage\.test/.test(r.reglage) && /garder les 10 derniers jours ; le reste dans « Archives »/.test(r.reglage) && /Aucun ménage gardé/.test(r.vide) && r.garde2 === 0,
    '… garder les dix derniers jours, vers les archives : gardé, il se lit dans Paramètres → Règles, et s’y retire', r);
  ok(r?.lecteur && !r.envoyes, '… le menu « ⋯ » d’un message le propose aussi ; pas dans les éléments envoyés', r);

  // ----- le correcteur (le faux LanguageTool de mock-jmap.mjs) : souligner sans toucher au texte ; un clic, F7 ; remplacer,
  // ignorer, le dictionnaire ; pas le message cité ; la panne ; l'éteindre -----
  const grChecks = async () => (await (await fetch('http://127.0.0.1:18971/essai?correcteur')).json()).filter((q) => q.text != null);
  await fetch('http://127.0.0.1:18971/essai?correcteur-vide');
  r = await step('le correcteur', `
    clearToasts(); await closeAll();
    const ui = await module('ui.js'), hl = (k) => CSS.highlights.get('ortho-' + k)?.size || 0, out = {};
    ui.prefs.spellWords = []; ui.prefs.spell = 'on'; ui.savePrefs();
    const hit = (ed, word, k = 2) => {
      const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(word); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i + k); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; }
      return false;
    };
    const click = (ed, word, k) => { hit(ed, word, k); ed.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); return until(() => $('.spell-card'), 3000); };
    // 1. On écrit : orthographe, grammaire, style, soulignés ; le texte n'a pas bougé ; celui du navigateur se tait.
    $('.compose-btn').click(); const ed = await until(() => $('.comp-editor')); ed.focus();
    document.execCommand('insertText', false, 'Bonjuor Léa, voici le le mesage , merci.'); const before = ed.innerHTML;
    out.marks = await until(() => hl('spell') === 2 && hl('grammar') === 1 && hl('style') === 1 && [hl('spell'), hl('grammar'), hl('style')], 9000);
    out.same = ed.innerHTML === before; out.native = ed.spellcheck;
    // 2. Un clic sur « mesage » : la carte ; « message » le remplace, comme tapé.
    let card = await click(ed, 'mesage');
    out.card = card && { kind: card.dataset.kind, say: $('.spell-say', card).textContent, fixes: $$('.spell-fix', card).map((b) => b.textContent), acts: $$('.spell-acts button', card).map((b) => b.textContent) };
    byText('.spell-fix', 'message', card)?.click();
    out.fixed = await until(() => !$('.spell-card') && /le le message ,/.test(editorText()) && editorText(), 3000); out.left = hl('spell');
    // 3. F7 : la faute au curseur, le focus dans la carte ; encore F7, la suivante ; Échap rend le texte.
    await wait(1600); ed.focus(); hit(ed, 'Bonjuor', 0); key('F7');
    card = await until(() => $('.spell-card'), 3000);
    out.f7 = card && { kind: card.dataset.kind, focus: document.activeElement?.textContent, inside: card.contains(document.activeElement) };
    key('F7'); card = await until(() => $('.spell-card')?.dataset.kind === 'grammar' && $('.spell-card'), 3000); out.f7b = card?.dataset.kind;
    key('Escape'); out.closed = !!(await until(() => !$('.spell-card'), 2000)); out.back = document.activeElement === ed;
    // 4. « Ignorer » le mot répété ; « Ajouter au dictionnaire » le mot mal écrit : plus soulignés, même vérifiés de nouveau.
    card = await click(ed, 'le le', 1); out.grammarActs = card && $$('.spell-acts button', card).map((b) => b.textContent);
    byText('.spell-acts button', 'Ignorer', card)?.click(); out.ignored = !!(await until(() => hl('grammar') === 0, 2000));
    card = await click(ed, 'Bonjuor'); byText('.spell-acts button', 'Ajouter au dictionnaire', card)?.click();
    out.learned = !!(await until(() => hl('spell') === 0 && /« Bonjuor » est dans votre dictionnaire/.test(toasts()), 3000)); out.words = [...ui.prefs.spellWords];
    hit(ed, 'merci.', 6); document.execCommand('insertText', false, ' Bonjuor le le , encore.');
    out.again = await until(() => hl('style') === 2 && [hl('spell'), hl('grammar'), hl('style')], 9000);
    await shut();
    // 5. Une réponse : seul ce qu'on écrit part au correcteur, pas le message cité.
    await receive('Question au correcteur', { ...text('Bonjuor, as-tu reçu le mesage ?'), from: [{ name: 'Lise', email: 'lise@exemple.test' }] });
    $('.msg-actions .ibtn[aria-label="Répondre"]').click();
    const ed2 = await until(() => $('.comp-editor .harfang-cite') && $('.comp-editor')); ed2.focus();
    document.execCommand('insertText', false, 'Oui, merci pour le mesage reçu.');
    out.reply = await until(() => hl('spell') === 1 && hl('spell'), 9000);
    await shut();
    return out;`);
  const grSent = await grChecks();
  // Le correcteur en panne (les trois prochaines demandes échouent), puis éteint.
  await fetch('http://127.0.0.1:18971/essai?correcteur-panne=3');
  const r2 = await step('le correcteur en panne, puis éteint', `
    clearToasts(); await closeAll();
    const ui = await module('ui.js'), hl = (k) => CSS.highlights.get('ortho-' + k)?.size || 0, out = {};
    // 6. En panne : celui du navigateur reprend, et c'est dit (une fois).
    $('.compose-btn').click(); const ed3 = await until(() => $('.comp-editor')); ed3.focus();
    document.execCommand('insertText', false, 'Voici un autre mesage pour vous.');
    out.down = await until(() => /Le correcteur ne répond pas/.test(toasts()) && ed3.spellcheck === true && hl('spell') === 0, 9000) && true;
    await shut();
    // 7. Paramètres → Rédaction : le correcteur et le dictionnaire ; éteint, il ne demande plus rien.
    await settings('Rédaction');
    const sw = await until(() => $('dialog[open] input[data-pref=spell]'), 8000), words = $('dialog[open] .spell-words');
    out.setting = { on: sw?.checked, words: words && $$('.item', words).map((x) => x.textContent) };
    $('dialog[open] .spell-words .ibtn')?.click(); out.unlearned = !!(await until(() => !ui.prefs.spellWords.length && /Mot retiré : Bonjuor/.test(toasts()), 3000));
    sw.click(); out.off = ui.prefs.spell; await closeAll();
    $('.compose-btn').click(); const ed4 = await until(() => $('.comp-editor')); ed4.focus();
    document.execCommand('insertText', false, 'Encore un mesage, merci.'); await wait(2500);
    out.offState = { native: ed4.spellcheck, marks: hl('spell') + hl('grammar') + hl('style') };
    await shut(); ui.prefs.spell = 'on'; ui.savePrefs();
    return out;`);
  const grAll = await grChecks();
  ok(r?.marks?.join() === '2,1,1' && r.same && r.native === false, 'le correcteur : orthographe, grammaire et style soulignés pendant qu’on écrit, sans rien changer au texte ; celui du navigateur se tait', r);
  ok(r?.card?.kind === 'spell' && /Faute de frappe/.test(r.card.say) && r.card.fixes.join() === 'message,ménage' && r.card.acts.join() === 'Ignorer,Ajouter au dictionnaire'
    && r.fixed.startsWith('Bonjuor Léa, voici le le message , merci.') && r.left === 1, '… un clic sur une faute : ce qu’il en dit, par quoi la remplacer ; le remplacement se fait comme tapé', r);
  ok(r?.f7?.kind === 'spell' && r.f7.inside && r.f7.focus === 'Bonjour' && r.f7b === 'grammar' && r.closed && r.back, '… F7 : la faute au curseur, le clavier dans la carte ; encore F7, la suivante ; Échap rend le texte', r);
  ok(r?.grammarActs?.join() === 'Ignorer' && r.ignored && r.learned && r.words.join() === 'Bonjuor' && r.again?.join() === '0,0,2',
    '… « Ignorer » et « Ajouter au dictionnaire » : plus soulignés, même vérifiés de nouveau', r);
  const grFirst = grSent[0] || {}, grReply = grSent.find((q) => /Oui, merci pour le mesage reçu/.test(q.text));
  ok(grFirst.text?.trim() === 'Bonjuor Léa, voici le le mesage , merci.' && grFirst.language === 'auto' && grFirst.motherTongue === 'fr' && /^[a-z]{2}-[A-Z]{2}(,[a-z]{2}-[A-Z]{2})*$/.test(grFirst.preferredVariants || '')
    && grFirst.username === 'essai' && grFirst.apiKey === 'cle-correcteur' && r.reply === 1 && grReply && !/as-tu reçu|Lise|^--/m.test(grReply.text),
    '… ce qui part au correcteur : le texte écrit, sans la signature ni le message cité, avec le compte du serveur', { grFirst, grReply });
  ok(r2?.down && r2.setting?.on === true && r2.setting.words?.join() === 'Bonjuor' && r2.unlearned && r2.off === 'off' && r2.offState?.native === true && r2.offState.marks === 0
    && !grAll.some((q) => /Encore un mesage/.test(q.text)), '… en panne, celui du navigateur reprend ; Paramètres → Rédaction l’éteint et montre le dictionnaire ; éteint, il ne demande plus rien', { r2, n: grAll.length });

  // ----- la rédaction dans sa propre fenêtre (en dernier : la page en change) -----
  r = await step('fenêtre de rédaction', `
    const app = await module('app.js');
    app.compose('new');
    await until(() => $('.comp-editor'));
    type($('.comp-recips input, .recips input'), 'maude@exemple.test'); key('Enter');
    type($('.comp-subject'), 'Fenêtre à part');
    $('.comp-editor').focus(); document.execCommand('insertText', false, 'Écrit à côté.');
    // La fenêtre que le navigateur ouvrirait : on note où elle va.
    const fake = { closed: false, location: { href: '' }, close() { this.closed = true; } };
    const real = window.open; window.open = () => fake;
    $('.comp-pop').click();
    await until(() => fake.location.href, 8000);
    window.open = real;
    const id = new URLSearchParams(fake.location.href.split('?')[1] || '').get('brouillon');
    const d = id && (await jm([['Email/get', { accountId: 'a1', ids: [id], properties: ['subject', 'mailboxIds', 'preview'] }, 'g']]))[0][1].list[0];
    return { href: fake.location.href, draft: d && [d.subject, Object.keys(d.mailboxIds).join(), d.preview], left: !!$('.comp-editor'), closed: fake.closed };`);
  ok(/^\/\?brouillon=[\w-]+$/.test(r?.href || '') && r.draft?.[0] === 'Fenêtre à part' && r.draft[1] === 'm-drafts' && /Écrit à côté/.test(r.draft[2]) && !r.left && !r.closed,
    'rédaction dans sa propre fenêtre : le brouillon est enregistré, la fenêtre l’ouvre ; ici, la rédaction se ferme', r);
  if (r?.href) {
    await browser.open(A + r.href, 3000);
    r = await step('fenêtre de rédaction, seule', `
      await until(() => $('.comp-editor') && document.title.startsWith('Fenêtre à part'), 9000);
      const look = [document.body.classList.contains('alone'), getComputedStyle($('.top')).display, getComputedStyle($('.list')).display, !!$('.comp-pop'), $('.comp-subject').value, /Écrit à côté/.test($('.comp-editor').textContent), document.title];
      window.close = () => { window.askedClose = true; Object.defineProperty(window, 'closed', { configurable: true, get: () => true }); };
      clearToasts();
      $('.comp-bar .btn.primary').click();
      await until(() => window.askedClose, 12000);
      const sent = (await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-sent', subject: 'Fenêtre à part' } }, 'q']]))[0][1].ids.length;
      return { look, asked: !!window.askedClose, toasts: toasts(), sent };`);
    ok(r?.look?.[0] && r.look[1] === 'none' && r.look[2] === 'none' && !r.look[3] && r.look[4] === 'Fenêtre à part' && r.look[5] && /^Fenêtre à part — Harfang$/.test(r.look[6]),
      '… seule dans la fenêtre : ni la liste ni les dossiers, son objet pour titre', r?.look);
    ok(r?.asked && r.sent === 1 && /Message envoyé/.test(r.toasts), '… envoyé, « Message envoyé » se lit, puis la fenêtre se ferme', r && { asked: r.asked, sent: r.sent, toasts: r.toasts });
  }
} catch (e) { crash(e); }
await finish();

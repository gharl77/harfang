// Le courrier de tous les jours : codes à usage unique, liens nettoyés, champs à remplir, pièces « winmail.dat », sous-adresses,
// réservations, expéditeurs vérifiés, faire de la place, pièces jointes, nouveaux expéditeurs, réponse rapide, réactions.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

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
} catch (e) { crash(e); }
await finish();

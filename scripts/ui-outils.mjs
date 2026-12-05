// Ce que Harfang fait pour les comptes dont le serveur ne le fait pas, et les outils de la boîte, dans un vrai navigateur : le carnet
// d'adresses, la fiche de l'expéditeur, les règles et la réponse d'absence tenues par Harfang, une règle appliquée à l'existant, les
// relances, les infolettres, les adresses « mailto: » d'ailleurs, le partage d'un téléphone ; les photos, les groupes et les doublons
// du carnet ; une boîte partagée qu'un serveur JMAP ouvre à la personne.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import fs from 'node:fs';
import { pilot, HELP, PREFS, sleep } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9347);
const MORE = HELP + `
  const acc = async () => (window.__acc ||= (await (await fetch('/api/session')).json()).accountId);
  const jm = async (calls) => { const id = await acc(); return (await api('/api/jmap', { using: [], methodCalls: calls.map(([n, a, t]) => [n, { accountId: id, ...a }, t]) })).methodResponses; };
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const text = (t) => ({ bodyValues: { t: { value: t } }, textBody: [{ partId: 't', type: 'text/plain' }] });
  const make = async (o, box = 'm-inbox') => (await jm([['Email/set', { create: { n: { mailboxIds: { [box]: true }, keywords: {}, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [{ email: 'demo@exemple.test' }], ...text('Bonjour'), ...o } } }, 's']]))[0][1].created.n.id;
  const boxOf = async (id) => { const e = (await jm([['Email/get', { ids: [id], properties: ['mailboxIds', 'keywords'] }, 'e']]))[0][1].list[0]; return e ? Object.keys(e.mailboxIds).join() : 'absent'; };
  const where = async (subject) => (await jm([['Email/query', { filter: { subject } }, 'q'], ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['mailboxIds'] }, 'e']]))[1][1].list.map((e) => Object.keys(e.mailboxIds).join()).join();
  const sent = async (subject) => (await jm([['Email/query', { filter: { inMailbox: 'm-sent', subject } }, 'q'], ['Email/get', { '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'keywords', 'messageId', 'to'] }, 'e']]))[1][1].list;
  const words = (e) => Object.keys(e?.keywords || {}).filter((k) => /relance/.test(k)).sort();
  const refresh = async (ms = 900) => { $('.top-actions .ibtn').click(); await wait(ms); };
  const accountMenu = async (label) => { $('.account').click(); (await item(label)).click(); };
  const settings = async (tab) => { $$('.top-actions .ibtn')[1].click(); await until(() => dlg()); byText('.set-tab', tab).click(); await wait(300); };
  const person = async (n = 0, sel = '.msg-from .msg-name') => { $$(sel)[n].click(); await until(() => $('.menu')); };
  const view = async (name) => { $$('.top .modules button, .nav button, .rail button').find((b) => b.getAttribute('aria-label') === name || b.title === name || b.textContent.trim() === name).click(); await wait(400); };
  const cards = async () => (await jm([['ContactCard/query', {}, 'q'], ['ContactCard/get', { '#ids': { resultOf: 'q', name: 'ContactCard/query', path: '/ids' } }, 'c']]))[1][1].list;
  const pressEnter = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const picture = async (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, w / 2, h); g.fillStyle = '#36c'; g.fillRect(w / 2, 0, w / 2, h); return new Promise((r) => cv.toBlob(r, 'image/png')); };
  const noise = async (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), im = g.createImageData(w, h); for (let i = 0; i < im.data.length; i++) im.data[i] = i % 4 === 3 ? 255 : Math.random() * 256; g.putImageData(im, 0, 0); return new Promise((r) => cv.toBlob(r, 'image/png')); };
  const sizeOf = async (src) => { const img = new Image(); img.src = src; await img.decode().catch(() => {}); return img.width + 'x' + img.height; };
`;
const step = (label, body) => raw(label, body, MORE);
async function open(port, mock, env = {}, data = tmp('harfang-outils-')) {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: String(mock), MOCK_LANG: 'fr', ...env });
  await up(mock);
  start('server.js', { PORT: String(port), JMAP_URL: `http://127.0.0.1:${mock}`, IMAP_HOST: '', DATA_DIR: data, LOG_LEVEL: 'off' });
  await up(port);
  await browser.viewport(1360, 860); await browser.open(`http://127.0.0.1:${port}/`, 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) }); return 1;`);
  await browser.open(`http://127.0.0.1:${port}/`, 2500);
  return data;
}
const VCF = 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Marie Roy\r\nN:Roy;Marie;;;\r\nEMAIL;TYPE=WORK:marie@x.test\r\nTEL;TYPE=CELL:514-555-0100 poste 12\r\nADR:;;12 rue des Pins;Saint-Jérôme;QC;J7Z 1A1;Canada\r\nBDAY:1980-05-12\r\nURL:https://marie.x.test\r\nTITLE:Directrice\r\nEND:VCARD\r\n';
let r;
try {
  // ----- un serveur sans carnet, sans règles ni réponse d'absence : Harfang les tient -----
  const data = await open(18912, 18911, { MOCK_WITHOUT: 'contacts,sieve,vacationresponse' });
  r = await step('fiche', `await until(() => rows() > 3); const s = await (await fetch('/api/session')).json(); row('Plan de la terrasse').click(); await until(() => $('.msg-from .msg-name')); await wait(300); await person(); const tete = $('.menu-head').innerText, menu = $$('.menu-item').map((x) => x.innerText).join(); (await item('Ajouter')).click(); const d = await until(() => dlg(), 4000); await wait(200); const champs = $$('input', d).map((i) => i.value).join(); d.querySelector('form').requestSubmit(); await until(() => /Contact enregistré/.test(toasts()), 6000); await person(); const apres = $$('.menu-item').map((x) => x.innerText).join(); return { own: s.ownBook, tete, menu, champs, apres };`);
  ok(r?.own && /Olivier Roy/.test(r.tete) && /olivier@exemple\.test/.test(r.tete) && /Ajouter aux contacts/.test(r.menu) && /olivier@exemple\.test/.test(r.champs) && /Voir sa fiche/.test(r.apres), 'un clic sur un nom montre sa fiche, et l’ajoute aux contacts, même sans carnet sur le serveur', r);
  r = await step('carnet', `byText('.menu-item', 'Voir sa fiche').click(); await until(() => $('.c-head h2'), 6000); const nom = $('.c-head h2').textContent; const f = new File([${JSON.stringify(VCF)}], 'marie.vcf', { type: 'text/vcard' }), dt = new DataTransfer(); dt.items.add(f); const i = $('input[type=file][accept*=vcf]'); i.files = dt.files; i.dispatchEvent(new Event('change')); await until(() => byText('.c-row', 'Marie Roy'), 6000); byText('.c-row', 'Marie Roy').click(); await wait(300); let vcf = ''; const real = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((x) => { vcf = x; }); return real.call(URL, b); }; $('.mod-bar .ibtn').click(); await until(() => vcf, 3000); URL.createObjectURL = real; return { nom, fiche: $('.c-detail').innerText, vcf };`);
  ok(r?.nom === 'Olivier Roy' && /12 rue des Pins/.test(r.fiche) && /Directrice/.test(r.fiche) && /514-555-0100/.test(r.fiche) && /FN:Marie Roy/.test(r.vcf) && /FN:Olivier Roy/.test(r.vcf) && /BDAY/.test(r.vcf), '… le carnet s’importe et s’exporte, avec l’adresse postale, l’anniversaire et le titre', r);
  ok(fs.readdirSync(data + '/carnets').length === 1 && (fs.statSync(`${data}/carnets/${fs.readdirSync(data + '/carnets')[0]}`).mode & 0o777) === 0o600, '… dans un fichier lisible de Harfang seul');
  r = await step('vcf reçu', `const up = await (await fetch('/api/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'text/vcard' }, body: ${JSON.stringify(VCF.replaceAll('Marie', 'Anne').replaceAll('marie', 'anne'))} })).json(); await make({ subject: 'Ma carte', attachments: [{ blobId: up.blobId, name: 'anne.vcf', type: 'text/vcard' }] }); $$('.module')[0].click(); await refresh(); await until(() => row('Ma carte'), 8000); row('Ma carte').click(); const plus = await until(() => $('.att [aria-label="Ajouter aux contacts"], .atts [aria-label="Ajouter aux contacts"]'), 6000); clearToasts(); plus.click(); const d = await until(() => dlg(), 4000), champs = $$('input', d).map((i) => i.value).join(); d.querySelector('form').requestSubmit(); await until(() => /Contact enregistré/.test(toasts()), 5000); const n = (await jm([['ContactCard/query', {}, 'q']]))[0][1].ids.length; return { champs, n };`);
  ok(r?.n === 3 && /anne@x\.test/.test(r.champs),'une carte reçue en pièce jointe s’ajoute aux contacts', r);
  r = await step('carnet de Harfang : photo et groupe', `
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const made = (await jm([['ContactCard/set', { create: { p: { '@type': 'Card', version: '1.0', kind: 'individual', uid: 'urn:uuid:photo-1', name: { full: 'Zed Photo' }, emails: { e1: { address: 'zed@x.test' } }, media: { p1: { '@type': 'Media', kind: 'photo', uri: png, mediaType: 'image/png' } } },
      g: { '@type': 'Card', version: '1.0', kind: 'group', name: { full: 'Équipe' }, members: { 'urn:uuid:photo-1': true, 'mailto:autre@x.test': true } } } }, 's']]))[0][1];
    await view('Courriel'); await view('Contacts'); await until(() => byText('.c-row', 'Équipe'), 6000);
    const ligne = byText('.c-row', 'Équipe').textContent, photo = !!(await until(() => byText('.c-row', 'Zed Photo')?.querySelector('.avatar img'), 4000));
    const seule = (await jm([['ContactCard/get', { ids: [made.created.p.id], properties: ['media'] }, 'c']]))[0][1].list[0];
    await view('Courriel'); await wait(300);
    return { ligne, photo, uid: made.created.p.uid, seule: Object.keys(seule).sort().join() };`);
  ok(r?.ligne === 'ÉquipeGroupe · 2 membres' && r.photo && r.uid === 'urn:uuid:photo-1' && r.seule === 'id,media', 'le carnet de Harfang garde photos et groupes, et rend la photo seule quand on ne demande qu’elle', r);
  // ----- règles -----
  r = await step('règle', `await make({ subject: 'Avant la règle' }); await settings('Règles'); (await until(() => byText('.btn', 'Nouvelle règle'), 4000)).click(); await wait(300); const aide = byText('.set-pane', 'Harfang les applique lui-même') != null; const d = dlg(); type(d.querySelector('input[maxlength="80"]'), 'Collègues'); type(d.querySelector('.cond input'), 'Collègue'); const s = d.querySelector('.stack.thin select'); s.value = 'm-proj'; s.dispatchEvent(new Event('change')); d.querySelector('form').requestSubmit(); await until(() => /enregistrée/.test(toasts()), 5000); await wait(300); await closeAll(); const id = await make({ subject: 'Après la règle' }); for (let i = 0; i < 20 && /inbox/.test(await boxOf(id)); i++) await refresh(400); return { aide, apres: await boxOf(id), avant: await where('Avant la règle'), id };`);
  ok(r?.aide && r.apres === 'm-proj' && r.avant === 'm-inbox', 'une règle tenue par Harfang classe ce qui arrive, pas ce qui était là', r);
  r = await step('règle sans condition', `clearToasts(); await settings('Règles'); (await until(() => byText('.btn', 'Nouvelle règle'), 4000)).click(); await wait(300); type(dlg().querySelector('input[maxlength="80"]'), 'Brouillon de règle'); dlg().querySelector('form').requestSubmit(); await wait(500); const el = $('.toast.is-error'), b = el?.getBoundingClientRect(), devant = !!b && document.elementFromPoint(b.left + 30, b.top + b.height / 2)?.closest('.toast') === el; const nom = dlg().querySelector('input[maxlength="80"]')?.value; el?.querySelector('.ibtn').click(); await wait(100); const ferme = !$('.toast.is-error'); dlg().close(); await wait(200); const reste = $$('dialog[open]').length; await closeAll(); return { devant, nom, ferme, reste };`);
  ok(r?.devant && r.nom === 'Brouillon de règle' && r.ferme && r.reste === 1, 'une règle incomplète garde sa saisie, et l’avis se lit et se ferme devant la fenêtre', r);
  r = await step('bloquer', `const m = await module('rules.js'); await m.addSender('blocked', 'pub@x.test'); const a = await make({ subject: 'Pub', from: [{ name: 'Pub', email: 'pub@x.test' }] }); for (let i = 0; i < 20 && /inbox/.test(await boxOf(a)); i++) await refresh(400); const id = (await jm([['Email/query', { filter: { subject: 'Après la règle' } }, 'q']]))[0][1].ids[0]; await jm([['Email/set', { update: { [id]: { mailboxIds: { 'm-inbox': true } } } }, 's']]); await refresh(2000); return { pub: await boxOf(a), remis: await boxOf(id) };`);
  ok(r?.pub === 'm-junk' && r.remis === 'm-inbox', '… un expéditeur bloqué va aux indésirables ; ce qu’on remet soi-même reste en place', r);
  r = await step('appliquer', `clearToasts(); await settings('Règles'); await until(() => $('.item.rule')); $('.item.rule .ibtn[title="Appliquer aux messages déjà reçus"]').click(); let d = await until(() => $$('dialog[open]').find((x) => /Rien ne bouge/.test(x.textContent)), 4000); d.querySelector('form').requestSubmit(); d = await until(() => $$('dialog[open]').find((x) => /Appliquer la règle à/.test(x.textContent)), 8000); const dit = d.textContent; d.querySelector('form').requestSubmit(); await until(() => /Règle appliquée/.test(toasts()), 6000); await wait(400); const fait = await where('Avant la règle'); $$('.toast').find((x) => /Règle appliquée/.test(x.textContent)).querySelector('.linkbtn').click(); await wait(1000); const defait = await where('Avant la règle'); await closeAll(); return { dit, fait, defait };`);
  ok(/Appliquer la règle à \d/.test(r?.dit || '') && r.fait === 'm-proj' && r.defait === 'm-inbox', 'une règle s’applique aux messages déjà reçus, après un compte, et s’annule', r);
  // ----- absence -----
  r = await step('absence', `clearToasts(); await settings('Compte'); const bloc = await until(() => byText('.setting.col', 'Réponse automatique'), 4000); await wait(400); bloc.querySelector('input[type=checkbox]').checked = true; bloc.querySelector('textarea').value = 'Je suis absent.'; bloc.querySelector('input[type=text]').value = 'Absent'; $$('button', bloc).pop().click(); await until(() => /activée/.test(toasts()), 5000); await closeAll(); await until(() => $('.is-away'), 4000); const bandeau = $('.is-away')?.innerText; await make({ subject: 'Es-tu là ?', from: [{ name: 'Ami', email: 'ami@y.test' }] }); await make({ subject: 'Es-tu là, encore ?', from: [{ name: 'Ami', email: 'ami@y.test' }] }); await make({ subject: 'Robot', from: [{ name: 'Robot', email: 'no-reply@y.test' }] }); await make({ subject: 'Pas pour moi', from: [{ name: 'Ami2', email: 'ami2@y.test' }], to: [{ email: 'autre@x.test' }] }); for (let i = 0; i < 6; i++) await refresh(700); clearToasts(); byText('.is-away .linkbtn', 'Désactiver').click(); await until(() => /désactivée/.test(toasts()), 5000); await wait(200); return { bandeau, reste: !!$('.is-away') };`);
  const replied = fs.readdirSync(data + '/regles').flatMap((f) => Object.keys(JSON.parse(fs.readFileSync(`${data}/regles/${f}`, 'utf8')).replied || {})).join();
  ok(/Réponse automatique active/.test(r?.bandeau || '') && replied === 'ami@y.test' && !r.reste, 'réponse d’absence : une fois par personne, jamais à un robot ni à qui n’écrit pas à soi ; un bandeau la rappelle', r);
  // ----- relances -----
  r = await step('cloche', `$('.compose-btn').click(); await until(() => $('.composer')); type($('.recips input'), 'lea@exemple.test;'); type($('.comp-subject'), 'Devis du toit'); $('.comp-bell').click(); (await item('Une semaine')).click(); await wait(200); const note = $('.comp-nudge').innerText; $$('.comp-bar .ibtn').at(-1).click(); await until(() => !$('.composer'), 8000); byText('.folder', 'Brouillons').click(); (await until(() => row('Devis du toit'), 8000)).click(); await until(() => $('.composer'), 8000); await wait(300); const gardee = $('.comp-nudge').innerText; $('.comp-bar .btn.primary').click(); await until(() => !$('.composer'), 9000); await wait(900); const e = (await sent('Devis du toit'))[0]; return { note, gardee, mots: words(e).length };`);
  ok(/Rappel si personne ne répond/.test(r?.note || '') && r.gardee === r.note && r.mots === 2, '« me rappeler si personne ne répond » se garde avec le brouillon, puis avec l’envoi', r);
  const late = `const e = (await sent('Devis du toit'))[0]; await jm([['Email/set', { update: { [e.id]: { keywords: { $seen: true, 'harfang-relance': true, ['harfang-relance-' + (Math.floor(Date.now() / 1000) - 60)]: true } } } }, 's']]);`;
  r = await step('heure passée', late + ` byText('.folder', 'Boîte de réception').click(); await wait(600); clearToasts(); await (await module('nudge.js')).checkNudges(true); await until(() => $('.lh-note.is-due'), 5000); const bandeau = $('.lh-note.is-due').innerText, avis = toasts(); byText('.lh-note.is-due .linkbtn', 'Voir').click(); await until(() => dlg() && $('.is-nudge', dl = dlg()), 6000); const liste = dlg().innerText; byText('.btn', 'Relancer', dlg()).click(); await until(() => $('.composer'), 8000); const prete = [$('.recips .chip').textContent, $('.comp-subject').value]; $$('.comp-bar .ibtn').find((b) => /Supprimer/.test(b.title)).click(); await wait(300); dlg()?.querySelector('form').requestSubmit(); await until(() => !$('.composer'), 5000); return { bandeau, avis, liste, prete };`.replace('dl = dlg()', 'dlg()'));
  ok(/resté sans réponse/.test(r?.bandeau || '') && /Pas de réponse à « Devis du toit »/.test(r.avis) && /Sans réponse/.test(r.liste) && r.prete.join() === 'lea@exemple.test,RE: Devis du toit', '… l’heure passée, c’est dit, et la relance se prépare', r);
  r = await step('plus tard', `await accountMenu('Relances'); await until(() => dlg() && $('.is-nudge', dlg()), 6000); byText('.btn', 'Plus tard', dlg()).click(); (await item('Deux jours')).click(); await until(() => /Rappel prévu/.test(dlg().innerText), 6000); await closeAll(); await wait(300); const bandeau = !!$('.lh-note.is-due'); ` + late + ` await make({ subject: 'RE: Devis du toit', from: [{ name: 'Léa', email: 'lea@exemple.test' }], inReplyTo: e.messageId, references: e.messageId }); await wait(300); clearToasts(); await (await module('nudge.js')).checkNudges(true); await wait(400); return { bandeau, mots: words((await sent('Devis du toit'))[0]).length, avis: toasts(), encore: !!$('.lh-note.is-due') };`);
  ok(r && !r.bandeau && r.mots === 0 && !r.avis && !r.encore, '… elle se remet à plus tard ; une réponse reçue, plus rien n’est rappelé', r);
  // ----- infolettres -----
  r = await step('infolettres', `const news = (i, o = {}) => ({ mailboxIds: { 'm-inbox': true }, keywords: {}, to: [{ email: 'demo@exemple.test' }], ...text('x'), 'header:List-Unsubscribe:asURLs': ['https://x'], from: [{ name: 'Boutique du Nord', email: 'info@boutique.test' }], subject: 'Solde ' + i, ...o }); await jm([['Email/set', { create: Object.fromEntries([...Array.from({ length: 12 }, (_, i) => ['a' + i, news(i, i < 3 ? { keywords: { $seen: true } } : {})]), ...Array.from({ length: 4 }, (_, i) => ['l' + i, news(i, { from: [{ name: 'Membre ' + i, email: 'm' + i + '@liste.test' }], 'header:List-Id:asText': 'Les amis <amis.liste.test>' })])]) }, 's']]); await accountMenu('Infolettres'); await until(() => $$('.nl-row').length > 1, 8000); const l = $$('.nl-row').map((x) => x.innerText.replace(/\\s+/g, ' ')); $$('.nl-row').find((x) => /Boutique/.test(x.textContent)).querySelector('.ibtn').click(); (await item('Supprimer ses')).click(); await until(() => /Supprimer les/.test(dlg().innerText), 3000); dlg().querySelector('form').requestSubmit(); await until(() => !$$('.nl-row').some((x) => /Boutique/.test(x.textContent)), 5000); await wait(300); const n = async () => (await jm([['Email/query', { filter: { inMailbox: 'm-trash', from: 'boutique' }, limit: 50 }, 'q']]))[0][1].ids.length, jetes = await n(); $$('.toast').at(-1).querySelector('.linkbtn').click(); await wait(700); const remis = await n(); window.open = (u) => { window.__ouvert = u; return null; }; $$('.nl-row').find((x) => /Les amis/.test(x.textContent)).querySelector('.btn').click(); await until(() => /Se désabonner de/.test(dlg().innerText), 3000); dlg().querySelector('form').requestSubmit(); await wait(300); const fait = $$('.nl-row').find((x) => /Les amis/.test(x.textContent)).innerText; await closeAll(); return { l, jetes, remis, ouvert: window.__ouvert, fait };`);
  ok(/Boutique du Nord.*12 messages · lus : 25 %/.test(r?.l?.[0] || '') && r.l.some((x) => /Les amis.*4 messages · jamais lus/.test(x)) && r.jetes === 12 && r.remis === 0 && /desabonnement/.test(r.ouvert) && /Désabonnement demandé/.test(r.fait), 'infolettres : qui en envoie, combien on en lit, s’en désabonner, tout jeter (et l’annuler)', r);
  // Une recherche qui se poursuit (un très gros dossier), puis un serveur qui ne sait pas chercher cet en-tête et répond « rien ».
  r = await step('infolettres, recherche', `const real = window.fetch; let n = 0, wait2 = 2; const fake = (mode) => { window.fetch = async (u, o) => { const asked = /List-Unsubscribe"\\]/.test(o?.body || ''), x = await real(u, o); if (!asked) return x; n++; if (mode === 'lent' && wait2-- <= 0) return x; const d = await x.json(); Object.assign(d.methodResponses[0][1], { ids: [], total: 0, ...(mode === 'lent' ? { searching: { done: 0, total: 1 } } : {}) }); return new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } }); }; };
    const look = async (mode) => { n = 0; fake(mode); await accountMenu('Infolettres'); const seen = !!(await until(() => $$('.nl-row').some((x) => /Les amis/.test(x.textContent)), 8000)); window.fetch = real; await closeAll(); return [seen, n]; };
    return { lent: await look('lent'), muet: await look('muet') };`);
  ok(r?.lent[0] && r.lent[1] === 3 && r.muet[0], 'infolettres : une recherche longue est suivie jusqu’au bout ; un serveur qui ne sait pas chercher ne cache rien', r);
  // ----- ranger : personnes et infolettres, recherches enregistrées, conversations ignorées -----
  r = await step('personnes et infolettres', `
    await make({ subject: 'Lettre du lundi', from: [{ name: 'Journal', email: 'nouvelles@journal.test' }], 'header:List-Id:asText': '<lundi.journal.test>' });
    await make({ subject: 'Mot de Léa', from: [{ name: 'Léa', email: 'lea@exemple.test' }] });
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => rows() > 3);
    const chip = (k) => $('[data-f="chip:' + k + '"]'), names = () => $$('.rows .row').map((x) => x.textContent);
    chip('lists').click(); await until(() => names().some((x) => /Lettre du lundi/.test(x)) && !names().some((x) => /Mot de Léa/.test(x)), 6000); const lists = names();
    chip('people').click(); await until(() => names().some((x) => /Mot de Léa/.test(x)) && !names().some((x) => /Lettre du lundi/.test(x)), 6000); const people = names();
    chip('all').click(); await until(() => names().some((x) => /Mot de Léa/.test(x)) && names().some((x) => /Lettre du lundi/.test(x)), 6000);
    return { lists: lists.length, people: people.length, news: lists.some((x) => /Boutique du Nord|Les amis/.test(x)) };`);
  ok(r?.lists > 0 && r.people > 0 && r.news, 'filtres « Infolettres » et « Personnes » : ce qui vient d’une liste de diffusion, et le reste', r);
  r = await step('recherche enregistrée', `
    const s = $('.search input'); s.value = 'Léa'; s.form.requestSubmit(); await until(() => /Léa/.test($('.lh-top h1').textContent) && $('.rows').getAttribute('aria-busy') === 'false', 6000);
    $('[data-f=garder]').click(); const d = await until(() => dlg()); const inp = d.querySelector('input'); inp.value = 'De Léa'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    (d.querySelector('form') ? d.querySelector('form').requestSubmit() : byText('dialog .btn.primary', 'OK').click()); await until(() => $('[data-f^="search:"]'), 4000);
    const kept = (await module('ui.js')).prefs.searches.map((x) => [x.name, x.q, x.all]);
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => !$('.search input').value && rows() > 3, 4000);
    $('[data-f^="search:"]').click(); await until(() => $('.search input').value === 'Léa' && $('[data-f^="search:"]').classList.contains('is-active'), 4000);
    await until(() => $('.rows').getAttribute('aria-busy') === 'false'); const found = $$('.rows .row').map((x) => x.textContent).some((x) => /Mot de Léa/.test(x));
    const pressed = $('[data-f=garder]').getAttribute('aria-pressed');
    $('[data-f=garder]').click(); await until(() => !$('[data-f^="search:"]'), 4000);
    return { kept, found, pressed, left: (await module('ui.js')).prefs.searches.length };`);
  ok(r?.kept?.[0]?.join() === 'De Léa,Léa,false' && r.found && r.pressed === 'true' && r.left === 0,
    'recherche enregistrée : gardée comme un dossier dans le tiroir des dossiers, relancée d’un clic, retirée d’un autre', r);
  r = await step('conversation ignorée', `
    // (Pas de « Collègue » : la règle « Collègues », plus haut, rangerait le fil dans Projets à la prochaine actualisation.)
    const voisin = [{ name: 'Voisin', email: 'voisin@x.test' }];
    const first = await make({ subject: 'Fil bavard', messageId: ['bavard-1@exemple.test'], from: voisin });
    // (Un poste lent met parfois plus de 6 s à montrer le message : on rouvre le dossier, jusqu'à trois fois.)
    const show = async (box) => { for (let i = 0; i < 3; i++) { $$('.folder').find((f) => box.test(f.textContent)).click(); const r = await until(() => row('Fil bavard'), 6000); if (r) return r; } return null; };
    const lost = async (where) => ({ lost: where, folder: $('.folder.is-active')?.textContent.trim(), search: $('input[type=search][aria-label="Rechercher dans le courrier"]')?.value,
      rows: $$('.row').slice(0, 6).map((x) => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)), box: await boxOf(first), ignored: (await module('ui.js')).prefs.ignored?.map((x) => x.s) });
    let seen = await show(/Boîte de réception/); if (!seen) return lost('au début');
    seen.click(); await until(() => $('.msg-actions .ibtn'));
    $('.msg.is-open .msg-actions .ibtn[aria-label="Autres actions"]').click(); (await item('Ignorer la conversation')).click();
    await until(() => !row('Fil bavard'), 6000); const gone = await boxOf(first);
    // Une réponse arrive dans la conversation : elle la rejoint aux éléments supprimés.
    const next = await make({ subject: 'Re: Fil bavard', inReplyTo: ['bavard-1@exemple.test'], references: ['bavard-1@exemple.test'], from: voisin });
    await (await module('ignore.js')).sweepIgnored(true); await until(async () => (await boxOf(next)) === 'm-trash', 9000);
    const follow = await boxOf(next);
    // Depuis les éléments supprimés : ne plus l'ignorer la ramène.
    seen = await show(/Éléments supprimés/); if (!seen) return lost('aux éléments supprimés');
    seen.click(); await until(() => $('.msg-actions .ibtn'));
    $('.msg.is-open .msg-actions .ibtn[aria-label="Autres actions"]').click(); (await item('Ne plus ignorer la conversation')).click();
    await until(async () => (await boxOf(first)) === 'm-inbox', 6000);
    const ui = await module('ui.js'), back = await boxOf(first), left = ui.prefs.ignored.length;
    // Ignorée de nouveau : la liste suit la personne (gardée sur le serveur) et se revoit dans Réglages → Lecture, d'où on la retire.
    await closeAll(); seen = await show(/Boîte de réception/); if (!seen) return lost('ramenée');
    seen.click(); await until(() => $('.msg-actions .ibtn'));
    $('.msg.is-open .msg-actions .ibtn[aria-label="Autres actions"]').click(); (await item('Ignorer la conversation')).click();
    await until(() => !row('Fil bavard'), 6000);
    await ui.flushPrefs(); const kept = ((await (await fetch('/api/prefs', { headers: { 'X-Harfang': '1' } })).json()).prefs?.ignored || []).map((x) => x.s);
    await settings('Lecture'); const bloc = await until(() => byText('.setting.col', 'Conversations ignorées'), 4000); const listed = [...bloc.querySelectorAll('.item-name')].map((x) => x.textContent);
    bloc.querySelector('.item .ibtn').click(); await wait(300); const hidden = bloc.hidden; await closeAll();
    return { gone, follow, back, left, kept, listed, hidden, after: ui.prefs.ignored.length };`);
  ok(r?.gone === 'm-trash' && r.follow === 'm-trash' && r.back === 'm-inbox' && r.left === 0,
    'ignorer une conversation : elle va aux éléments supprimés, la réponse suivante aussi ; « Ne plus ignorer » la ramène', r);
  ok(r?.kept?.join() === 'Fil bavard' && r.listed?.join() === 'Fil bavard' && r.hidden === true && r.after === 0,
    'conversations ignorées : gardées sur le serveur, revues et retirées dans Réglages → Lecture', r);

  // ----- aller vite : étapes rapides et palette de commandes -----
  r = await step('étape rapide', `
    clearToasts(); await settings('Liste des messages');
    const bloc = await until(() => byText('.setting.col', 'Étapes rapides'), 4000);
    bloc.querySelector('[data-f=nouvelle-etape]').click(); (await item('Terminé')).click();
    const d = await until(() => $$('dialog[open]').find((x) => /Nouvelle étape rapide/.test(x.querySelector('h2')?.textContent || '')), 4000);
    const acts = [...d.querySelectorAll('.step-act select')].map((s) => s.value);
    const short = [...d.querySelectorAll('select')].find((s) => s.getAttribute('aria-label') === 'Raccourci'); short.value = '1'; short.dispatchEvent(new Event('change'));
    d.querySelector('form').requestSubmit(); await until(() => !d.isConnected, 4000);
    const listed = [...bloc.querySelectorAll('.step-item .item-name')].map((x) => x.textContent);
    await closeAll();
    const id = await make({ subject: 'Facture réglée' });
    // (Le message est déposé sur le serveur, pas reçu par la page : s'il tarde à paraître, on actualise, comme on le ferait.)
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click();
    const fresh = await until(() => row('Facture réglée'), 4000) || (await refresh(300), await until(() => row('Facture réglée'), 12000));
    if (!fresh) return { acts, listed, lost: 'Facture réglée n’a pas paru dans la boîte de réception', rows: $$('.rows .row-subj').map((x) => x.textContent).slice(0, 8) };
    fresh.click(); await until(() => $('.msg.is-open'), 4000);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '!', code: 'Digit1', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    await until(async () => (await boxOf(id)) === 'm-archive', 6000);
    const e = (await jm([['Email/get', { ids: [id], properties: ['keywords'] }, 'e']]))[0][1].list[0];
    return { acts, listed, box: await boxOf(id), seen: !!e.keywords.$seen, kept: (await module('ui.js')).prefs.steps.map((x) => [x.name, x.key, x.acts.map((a) => a.do).join('+')].join()) };`);
  ok(r?.acts?.join() === 'read,archive' && r.listed?.[0]?.startsWith('Terminé') && r.box === 'm-archive' && r.seen && r.kept?.join('|') === 'Terminé,1,read+archive',
    'étape rapide : créée d’un modèle dans les réglages, lancée par Ctrl+Maj+1 (lu, puis archivé)', r);
  r = await step('étape rapide au clic droit', `
    clearToasts(); const ui = await module('ui.js');
    ui.prefs.steps = [...ui.prefs.steps, { id: 'rs', name: 'Répondre et supprimer', acts: [{ do: 'reply' }, { do: 'trash' }], key: '' }]; ui.savePrefs();
    const id = await make({ subject: 'Question rapide', from: [{ name: 'Léa', email: 'lea@exemple.test' }] });
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => row('Question rapide'), 6000);
    row('Question rapide').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
    await until(() => $('.menu')); const shown = $$('.menu .menu-label').map((x) => x.textContent);
    (await item('Répondre et supprimer')).click();
    await until(() => $('.composer') && /Question rapide/.test($('.comp-subject')?.value || ''), 6000);
    await until(async () => (await boxOf(id)) === 'm-trash', 6000);
    const out = { shown: shown.filter((x) => /^(Terminé|Répondre et supprimer)$/.test(x)), subj: $('.comp-subject').value, to: $$('.composer .recips .chip').map((c) => c.textContent).join(), box: await boxOf(id) };
    await closeAll(); return out;`);
  ok(r?.shown?.join() === 'Terminé,Répondre et supprimer' && /^RE: Question rapide$/.test(r.subj) && /Léa|lea@exemple\.test/.test(r.to) && r.box === 'm-trash',
    'étape rapide au clic droit : « Répondre et supprimer » ouvre la réponse, puis range le message aux éléments supprimés', r);
  r = await step('palette', `
    clearToasts(); await closeAll();
    const ctrlK = (el = document.body) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
    const palette = async (text) => { ctrlK(); const p = await until(() => $('dialog.palette[open]'), 3000), i = p.querySelector('input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); return [p, i]; };
    const labels = (p) => [...p.querySelectorAll('.palette-label')].map((x) => x.textContent), active = (p) => p.querySelector('.palette-item.is-active .palette-label')?.textContent;
    const enter = (i) => i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const id = await make({ subject: 'Bulletin à classer' });
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => row('Bulletin à classer'), 6000);
    row('Bulletin à classer').click(); await until(() => $('.msg.is-open'), 4000);
    let [p, i] = await palette(''); const top = labels(p), combo = i.getAttribute('role') + '/' + (i.getAttribute('aria-activedescendant') || '');
    i.value = 'deplacer proj'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); const move = active(p);
    enter(i); await until(async () => (await boxOf(id)) === 'm-proj', 6000); const box = await boxOf(id);
    [p, i] = await palette('parametres lecture'); const set = active(p); enter(i);
    await until(() => $('.set-tab[aria-selected="true"]')?.textContent === 'Lecture', 4000); const tab = $('.set-tab[aria-selected="true"]').textContent; await closeAll();
    [p, i] = await palette('Léa'); const found = labels(p), at = found.indexOf('Rechercher « Léa »');
    for (let n = 0; n < at; n++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const chosen = active(p); enter(i); await until(() => $('.search input').value === 'Léa', 4000);
    // Dans le texte d'un message, Ctrl+K insère un lien au lieu d'ouvrir la palette.
    (await module('app.js')).compose('new'); const ed = await until(() => $('.comp-editor'), 4000); ed.focus(); ctrlK(ed); await wait(300);
    const linkAsked = !!$$('dialog[open]').find((x) => /lien/i.test(x.textContent)), palOpen = !!$('dialog.palette[open]');
    await closeAll();
    return { top: top.slice(0, 20), combo, move, box, set, tab, last: found.slice(-2), chosen, linkAsked, palOpen };`);
  ok(r?.top?.includes('Archiver') && r.top.includes('Terminé') && /^combobox\/pal-0$/.test(r.combo) && r.move === 'Déplacer vers « Projets »' && r.box === 'm-proj'
    && r.set === 'Paramètres : Lecture' && r.tab === 'Lecture' && r.last?.join() === 'Rechercher « Léa »,Rechercher « Léa » dans tous les dossiers' && r.chosen === 'Rechercher « Léa »' && r.linkAsked && !r.palOpen,
    'palette Ctrl+K : actions sur le message ouvert, dossiers, réglages sans accents, recherche au bout ; dans la rédaction, Ctrl+K fait un lien', r);

  // ----- des portes d'entrée -----
  await browser.open('http://127.0.0.1:18912/?mailto=' + encodeURIComponent('mailto:lea@exemple.test?subject=Bonjour%20toi&cc=x@y.test&body=Ligne%201%0ALigne%202%20%3Cb%3Egras%3C/b%3E'), 2500);
  r = await step('mailto', `await until(() => $('.composer'), 9000); const o = { url: location.search, a: $$('.recips .chip').map((x) => x.textContent).join(), objet: $('.comp-subject').value, texte: $('.comp-editor').innerText, gras: !!$('.comp-editor b') }; $$('.comp-bar .ibtn').find((b) => /Supprimer/.test(b.title)).click(); await wait(300); dlg()?.querySelector('form').requestSubmit(); await until(() => !$('.composer'), 5000); return o;`);
  ok(r && !r.url && r.a === 'lea@exemple.test,x@y.test' && r.objet === 'Bonjour toi' && /Ligne 2 <b>gras<\/b>/.test(r.texte) && !r.gras, 'une adresse cliquée sur un autre site ouvre un message, son texte tel quel', r);
  r = await step('réglage', `let appel = null; navigator.registerProtocolHandler = (...a) => { appel = a; }; await settings('Rédaction'); byText('.setting', 'Adresses des autres sites').querySelector('button').click(); await wait(200); await closeAll(); await navigator.serviceWorker.ready; return appel;`);
  ok(r?.[0] === 'mailto' && /\/\?mailto=%s$/.test(r[1]), '… on le demande dans les réglages', r);
  await browser.open('http://127.0.0.1:18912/', 2500);
  await step('partager', `await until(() => navigator.serviceWorker.controller, 5000); const f = document.createElement('form'); f.method = 'POST'; f.action = '/partage'; f.enctype = 'multipart/form-data'; const put = (n, v) => { const i = document.createElement('input'); i.name = n; i.value = v; f.append(i); }; put('titre', 'Une photo'); put('texte', 'Regarde ça <b>x</b>'); put('adresse', 'https://exemple.test/page'); const i = document.createElement('input'); i.type = 'file'; i.name = 'fichiers'; i.multiple = true; const dt = new DataTransfer(); dt.items.add(new File(['bonjour'], 'note.txt', { type: 'text/plain' })); dt.items.add(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'photo.png', { type: 'image/png' })); i.files = dt.files; f.append(i); document.body.append(f); setTimeout(() => f.submit(), 60); return 1;`);
  await sleep(3500);
  r = await step('partage', `await until(() => $('.composer') && $$('.comp-atts .att').length >= 2, 9000); await until(() => !/%/.test($('.comp-atts').innerText), 6000); return { url: location.pathname + location.search, objet: $('.comp-subject')?.value, texte: $('.comp-editor')?.innerText, pieces: $('.comp-atts')?.innerText.replace(/\\s+/g, ' '), reste: await caches.has('harfang-partage') };`);
  ok(r?.url === '/' && r.objet === 'Une photo' && /Regarde ça <b>x<\/b>/.test(r.texte) && /exemple\.test\/page/.test(r.texte) && /note\.txt/.test(r.pieces) && /photo\.png/.test(r.pieces) && !r.reste, 'ce qu’un téléphone partage devient un message, pièces comprises, et n’est pas gardé', r);
  // ----- un serveur qui a tout cela : Harfang s'en remet à lui -----
  await open(18914, 18913);
  r = await step('serveur complet', `await until(() => rows() > 3); const s = await (await fetch('/api/session')).json(); await settings('Règles'); await until(() => byText('.btn', 'Nouvelle règle'), 4000); const dit = $('.set-pane').innerText; await closeAll(); return { own: !!s.ownBook, regles: s.caps.filter((c) => /harfang:rules/.test(c)).length, dit };`);
  ok(r && !r.own && r.regles === 0 && !/Harfang les applique lui-même/.test(r.dit), 'un serveur qui tient carnet et règles garde les siens', r);
  // ----- photos, groupes, doublons -----
  r = await step('photo', `
    const avant = !(await until(() => row('Compte rendu de la réunion du comité'), 6000)).querySelector('.avatar img');
    clearToasts(); await view('Contacts'); await until(() => byText('.c-row', 'Léa Fortin'), 6000);
    byText('.c-row', 'Léa Fortin').click(); await until(() => $('.c-head h2')?.textContent === 'Léa Fortin');
    $$('.c-actions .ibtn').find((b) => b.getAttribute('aria-label') === 'Modifier').click();
    const d = await until(() => dlg()?.querySelector('.c-photo') && dlg(), 4000), boutons = () => [...d.querySelectorAll('.c-photo-acts button')].filter((b) => !b.hidden).map((b) => b.textContent).join();
    const vide = boutons(), dt = new DataTransfer(); dt.items.add(new File([await picture(600, 400)], 'lea.png', { type: 'image/png' }));
    const input = d.querySelector('.c-photo input[type=file]'); input.files = dt.files; input.dispatchEvent(new Event('change'));
    await until(() => d.querySelector('.c-photo .avatar img'), 4000); const pleine = boutons();
    d.querySelector('form').requestSubmit(); await until(() => !d.isConnected, 5000);
    await until(() => byText('.c-row', 'Léa Fortin')?.querySelector('.avatar img'), 5000);
    const uri = Object.values((await cards()).find((c) => c.name.full === 'Léa Fortin').media || {})[0]?.uri || '';
    return { avant, vide, pleine, tete: !!$('.c-head .avatar img'), type: uri.slice(0, 23), taille: await sizeOf(uri), ko: Math.round(uri.length / 1024) };`);
  ok(r?.avant && r.vide === 'Ajouter une photo' && r.pleine === 'Changer la photo,Retirer la photo' && r.tete && r.type === 'data:image/jpeg;base64,' && r.taille === '256x256' && r.ko < 60, 'une photo s’ajoute à une fiche : réduite (256 × 256, JPEG) et montrée dans le carnet', r);
  r = await step('photo dans le courrier', `
    await make({ subject: 'Photo de Léa', from: [{ name: 'Léa Fortin', email: 'lea@exemple.test' }] });
    await view('Courriel'); await refresh(); await until(() => row('Photo de Léa'), 6000);
    const neuve = !!(await until(() => row('Photo de Léa').querySelector('.avatar img'), 4000)), vieilles = ['Compte rendu de la réunion du comité', 'Invitation : Rencontre du comité'].map((s) => !!row(s)?.querySelector('.avatar img'));
    row('Photo de Léa').click(); const lue = !!(await until(() => $('.msg.is-open .msg-head .avatar img'), 4000)); const autre = !!row('Plan de la terrasse')?.querySelector('.avatar img');
    return { neuve, vieilles, lue, autre };`);
  ok(r?.neuve && r.vieilles.join() === 'true,true' && r.lue && !r.autre, '… et partout où la personne paraît : liste (même les lignes déjà dessinées), message ouvert ; les autres gardent leurs initiales', r);
  r = await step('groupe', `
    await view('Contacts'); await until(() => byText('.c-row', 'Léa Fortin'), 6000); clearToasts();
    $('.mod-bar .ibtn[aria-label="Plus d’actions"]').click(); (await item('Nouveau groupe')).click();
    const d = await until(() => dlg()?.querySelector('.g-members') && dlg(), 4000);
    type(d.querySelector('input:not([list])'), 'Famille');
    const add = d.querySelector('input[list]');
    type(add, 'Léa Fortin <lea@exemple.test>'); await wait(50);
    type(add, 'Maude Gagnon'); pressEnter(add); await wait(50);
    type(add, 'cousin@ailleurs.test'); pressEnter(add); await wait(50);
    const puces = [...d.querySelectorAll('.g-members .chip > span')].map((x) => x.textContent).join();
    d.querySelector('form').requestSubmit(); await until(() => !d.isConnected, 5000); await until(() => $('.c-head h2')?.textContent === 'Famille', 5000);
    return { puces, ligne: byText('.c-row', 'Famille')?.textContent, membres: $$('.c-member .c-member-main > :first-child').map((x) => x.textContent).join(), avis: toasts() };`);
  ok(r?.puces === 'Léa Fortin,Maude Gagnon,cousin@ailleurs.test' && r.ligne === 'FamilleGroupe · 3 membres' && r.membres === 'cousin@ailleurs.test,Léa Fortin,Maude Gagnon' && /Groupe « Famille » créé/.test(r.avis), 'un groupe se crée : des contacts choisis par leur nom, et une adresse d’ailleurs', r);
  r = await step('écrire au groupe', `
    byText('.c-actions button', 'Écrire au groupe').click(); await until(() => $('.composer') && $$('.composer .recips .chip').length, 6000);
    const a = $$('.composer .recips .chip').map((c) => c.textContent).join(); await closeAll();
    (await module('app.js')).compose('new'); const i = await until(() => $('.comp-fields .recips input'), 4000); await wait(200);
    const liste = [...$('#harfang-contacts').options].map((o) => o.value).filter((v) => /groupe/.test(v)).join();
    type(i, 'famille'); pressEnter(i); await wait(100);
    const tape = $$('.composer .recips .chip').map((c) => c.textContent).join();
    $$('.comp-bar .ibtn').find((b) => /Supprimer/.test(b.title)).click(); await wait(300); dlg()?.querySelector('form').requestSubmit(); await until(() => !$('.composer'), 5000);
    return { a, liste, tape };`);
  ok(r?.a === 'cousin@ailleurs.test,Léa Fortin,Maude Gagnon' && r.liste === 'Famille (groupe de 3)' && r.tape === r.a, '« Écrire au groupe », ou son nom tapé dans « À » : chacun de ses membres devient destinataire', r);
  r = await step('groupes d’une fiche', `
    await view('Contacts'); await until(() => byText('.c-row', 'Olivier Roy'), 6000); clearToasts();
    byText('.c-row', 'Olivier Roy').click(); await until(() => $('.c-head h2')?.textContent === 'Olivier Roy');
    $$('.c-actions .ibtn').find((b) => b.getAttribute('aria-label') === 'Groupes').click(); await until(() => $('.menu'));
    const menu = $$('.menu .menu-item').map((b) => b.textContent + ':' + b.getAttribute('aria-checked')).join();
    (await item('Famille')).click(); await until(() => /fait maintenant partie/.test(toasts()), 5000); await until(() => $('.c-tags'), 4000);
    return { menu, etiquettes: $$('.c-tags .c-tag').map((x) => x.textContent).join(), avis: toasts() };`);
  ok(r?.menu === 'Famille:false,Nouveau groupe…:null' && r.etiquettes === 'Famille' && /Olivier Roy fait maintenant partie de « Famille »/.test(r.avis), 'une fiche montre ses groupes ; on l’y ajoute de sa fiche', r);
  r = await step('doublons', `
    await jm([['ContactCard/set', { create: { a: { '@type': 'Card', version: '1.0', kind: 'individual', name: { full: 'Fortin, Léa' }, phones: { p1: { number: '418 555-0199' } }, notes: { n1: { note: 'Rencontrée au chalet' } } },
      b: { '@type': 'Card', version: '1.0', kind: 'individual', name: { full: 'Léa F.' }, emails: { e1: { address: 'LEA@exemple.test' } }, titles: { t1: { name: 'Menuisière' } } } } }, 's']]);
    await view('Courriel'); await view('Contacts'); await until(() => byText('.c-row', 'Fortin, Léa'), 6000); clearToasts();
    $('.mod-bar .ibtn[aria-label="Plus d’actions"]').click(); (await item('Fusionner les doublons')).click();
    const d = await until(() => dlg()?.querySelector('.dup-list') && dlg(), 4000), paquets = [...d.querySelectorAll('.dup')].map((x) => x.innerText.replace(/\\n+/g, ' / '));
    d.querySelector('form').requestSubmit(); await until(() => !d.isConnected, 6000); await until(() => /fusionné/.test(toasts()), 5000); await wait(300);
    const all = await cards(), lea = all.filter((c) => /L[ée]a/.test(c.name.full)), fam = all.find((c) => c.name.full === 'Famille');
    return { paquets, avis: toasts(), lea: lea.map((c) => [c.name.full, Object.values(c.emails || {}).map((e) => e.address).join(), Object.values(c.phones || {}).map((p) => p.number).join(), Object.values(c.notes || {}).map((n) => n.note).join(), Object.values(c.titles || {}).map((x) => x.name).join(), !!c.media, c.uid]), fam: Object.keys(fam?.members || {}) };`);
  ok(r?.paquets?.length === 1 && /même courriel · même nom/.test(r.paquets[0]) && /Léa F\. · LEA@exemple\.test/.test(r.paquets[0]) && /1 doublon fusionné/.test(r.avis) && r.lea.length === 1
    && JSON.stringify(r.lea[0].slice(1, 6)) === JSON.stringify(['lea@exemple.test', '418 555-0199', 'Rencontrée au chalet', 'Menuisière', true]) && r.fam.length === 4 && r.fam.includes(r.lea[0][6]), 'trois fiches de la même personne n’en font plus qu’une : rien de perdu, photo et groupes compris', r);
  r = await step('import d’un groupe', `
    clearToasts(); const big = await noise(400, 300), b64 = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(big); });
    const lignes = ['BEGIN:VCARD', 'VERSION:3.0', 'UID:AAA-111', 'FN:Paul Voisin', 'N:Voisin;Paul;;;', 'EMAIL:paul@voisins.test', 'PHOTO;ENCODING=b;TYPE=PNG:' + b64, 'END:VCARD',
      'BEGIN:VCARD', 'VERSION:3.0', 'UID:BBB-222', 'FN:Rita Voisine', 'EMAIL:rita@voisins.test', 'END:VCARD',
      'BEGIN:VCARD', 'VERSION:3.0', 'UID:GGG-1', 'FN:Voisins', 'N:Voisins;;;;', 'X-ADDRESSBOOKSERVER-KIND:group', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:aaa-111', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:BBB-222', 'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:perdu', 'END:VCARD'];
    const dt = new DataTransfer(); dt.items.add(new File([lignes.join('\\r\\n')], 'voisins.vcf', { type: 'text/vcard' })); const i = $('.mod-bar input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change'));
    await until(() => /importé/.test(toasts()), 8000); await until(() => byText('.c-row', 'Voisins'), 5000);
    byText('.c-row', 'Voisins').click(); await until(() => $('.c-head h2')?.textContent === 'Voisins');
    const paul = (await cards()).find((c) => c.name.full === 'Paul Voisin'), uri = Object.values(paul.media || {})[0]?.uri || '';
    return { avis: toasts(), membres: $$('.c-member .c-member-main > :first-child').map((x) => x.textContent).join(), uid: paul.uid, photo: uri.slice(0, 23) + ' ' + await sizeOf(uri) };`);
  ok(/3 contacts importés/.test(r?.avis || '') && r.membres === 'Paul Voisin,Rita Voisine' && r.uid === 'AAA-111' && r.photo === 'data:image/jpeg;base64, 256x256', 'un carnet d’Apple s’importe avec ses groupes (membres retrouvés, un membre disparu ignoré) ; une grosse photo est réduite', r);

  // ----- une boîte partagée : un autre compte que le serveur JMAP ouvre à la personne -----
  await open(18916, 18915, { MOCK_SHARED: '1' });
  r = await step('boîte partagée : l’ouvrir', `
    await until(() => rows() > 3); clearToasts();
    const titres = $$('.nav-title').map((x) => x.textContent);
    byText('.folder.is-owner', 'info@exemple.test').click(); await until(() => toasts().includes('ouverte'), 8000); await until(() => row('Demande de soumission'), 6000);
    return { titres, avis: toasts(), lignes: rows(), nav: $$('.nav-title').map((x) => x.textContent), retour: !!byText('.folder.is-owner', 'Ma boîte'),
      dossiers: $$('.folder:not(.is-owner) .folder-name').map((x) => x.textContent) };`);
  ok(r?.titres.includes('Boîtes partagées') && r.avis.includes('Boîte partagée « info@exemple.test » ouverte') && r.lignes === 1 && r.nav.includes('Boîte partagée : info@exemple.test') && r.retour
    && r.dossiers.includes('Clients') && !r.dossiers.includes('Projets'), 'une boîte partagée (serveur JMAP) s’ouvre d’un clic à la place de la vôtre, avec ses dossiers ; « Ma boîte » y ramène', r);
  r = await step('boîte partagée : pièce jointe', `
    row('Demande de soumission').click(); await until(() => $('.att a.att-open'), 6000);
    const href = $('.att a.att-open').getAttribute('href'), bon = await fetch(href), debut = (await bon.text()).slice(0, 5);
    const autre = await fetch(href.replace('acc=a2', 'acc=a9')), sans = await fetch(href.replace('&acc=a2', ''));
    return { href, statut: bon.status, debut, autre: autre.status, sans: sans.status };`);
  ok(r?.href.includes('acc=a2') && r.statut === 200 && r.debut === '%PDF-' && r.autre === 404 && r.sans === 404,
    '… ses pièces jointes viennent de son compte, et d’aucun autre que le serveur ne vous ouvre', r);
  r = await step('boîte partagée : écrire', `
    clearToasts(); $('.compose-btn').click(); await until(() => $('.comp-editor'));
    const de = $('.comp-from') ? [...$('.comp-from').options].map((o) => o.textContent).join('|') : '';
    const i = $('[data-row=to] input'); i.focus(); i.value = 'client@ailleurs.test'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(100);
    type($('.comp-subject'), 'Votre soumission'); $('.comp-editor').focus(); document.execCommand('insertText', false, 'Voici notre prix.');
    const app = await module('app.js'); app.composer.attach([new File(['prix : 100 $'], 'prix.txt', { type: 'text/plain' })]);
    await until(() => $('.comp-atts .att') && !$('.comp-atts .att.is-pending'), 8000); await wait(700);
    $('.comp-bar .btn.primary').click(); await until(() => toasts().includes('Message envoyé'), 12000);
    const leurs = (await api('/api/jmap', { using: [], methodCalls: [['Email/query', { accountId: 'a2', filter: { inMailbox: 's-sent' } }, 'q'],
      ['Email/get', { accountId: 'a2', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['subject', 'from', 'attachments'] }, 'e']] })).methodResponses[1][1].list;
    const miens = (await api('/api/jmap', { using: [], methodCalls: [['Email/query', { accountId: 'a1', filter: { subject: 'Votre soumission' } }, 'q']] })).methodResponses[0][1].ids;
    return { de, avis: toasts(), envoyes: leurs.map((e) => e.subject + ' / ' + e.from?.[0]?.email + ' / ' + (e.attachments || []).map((x) => x.name).join()), miens: miens.length };`);
  ok(r?.envoyes?.includes('Votre soumission / info@exemple.test / prix.txt') && r.miens === 0, '… on y écrit en son nom, pièce jointe comprise ; la copie va à ses éléments envoyés, rien dans votre boîte', r);
  r = await step('boîte partagée : réglages', `
    await settings('Compte'); const onglets = $$('.set-tab').map((x) => x.textContent.trim()), texte = dlg().textContent;
    clearToasts(); byText('dialog button', 'Revenir à ma boîte').click(); await until(() => toasts().includes('De retour dans votre boîte'), 8000); await until(() => rows() > 3, 6000);
    return { onglets, texte: texte.slice(0, 600), nav: $$('.nav-title').map((x) => x.textContent), ouvert: !!dlg() };`);
  ok(r && !r.onglets.includes('Règles') && !r.onglets.includes('Indésirables') && r.texte.includes('boîte partagée « info@exemple.test »') && !r.nav.some((x) => x.startsWith('Boîte partagée :')) && !r.ouvert,
    '… ses réglages renvoient à votre boîte (ses règles n’y paraissent pas), et un clic y ramène', r);
  r = await step('boîte partagée : agenda', `
    clearToasts(); byText('.folder.is-owner', 'info@exemple.test').click(); await until(() => toasts().includes('ouverte'), 8000); await until(() => row('Demande de soumission'), 6000);
    clearToasts(); await view('Agenda'); await until(() => toasts().includes('De retour dans votre boîte'), 8000); await until(() => $('.cal-grid'), 6000);
    const app = await module('app.js');
    return { avis: toasts(), agenda: !!$('.cal-grid'), viewing: app.S.session.viewing || null, acc: app.S.acc };`);
  ok(r?.agenda && r.viewing === null && r.acc === 'a1', '… l’agenda et le carnet restent les vôtres : y aller vous ramène d’abord à votre boîte', r);
} catch (e) { crash(e); }

await finish();

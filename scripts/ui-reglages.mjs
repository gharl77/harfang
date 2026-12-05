// La fenêtre Paramètres : onglets et noms pour le lecteur d'écran, interrupteurs qui s'appliquent aussitôt, enregistrement qui se
// dit, recherche dans toutes les sections (sans rien demander au serveur), clavier, rien d'écrit qui se perde sans qu'on le dise,
// langue sans rechargement imposé, au téléphone la liste des sections puis la section choisie, et ce que fait une ligne qu'on balaie.
// Aussi : les trois dispositions (la planche, le fil, le kiosque), les onglets des dossiers et leur tiroir, l'étoile « Nouveau ! »,
// et sur téléphone la barre des modules en bas.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9355);
const MORE = HELP + `
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const open = async () => { $('.top-actions .ibtn[aria-label="Paramètres"]').click(); return until(() => dlg()?.querySelector('.set-tab') && dlg()); };
  const tab = (k) => $('.set-tab[data-key="' + k + '"]');
  const setting = (label) => $$('.setting', dlg()).find((x) => x.querySelector('.setting-label')?.textContent === label);
  const answer = async (label) => { const d = await until(() => dlg()?.classList.contains('settings-dlg') ? null : dlg(), 3000); const q = d?.querySelector('h2')?.textContent; byText('.dlg-actions button', label, d)?.click(); await wait(250); return q; };
  // Ce que le code des paramètres demande au serveur (et pas le reste de l'application, qui vit sa vie).
  const watch = () => { const seen = [], f0 = window.fetch; window.fetch = function (u) { if (/settings|cles|appareils|local/.test(new Error().stack)) seen.push(String(u)); return f0.apply(this, arguments); }; return () => { window.fetch = f0; return seen; }; };
`;
const step = (label, body) => raw(label, body, MORE);
const A = 'http://127.0.0.1:18990';

try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18991', MOCK_LANG: 'fr', MOCK_CONTROL: '1' });
  start('server.js', { PORT: '18990', JMAP_URL: 'http://127.0.0.1:18991', IMAP_HOST: '', DATA_DIR: tmp('harfang-reglages-'), LOG_LEVEL: 'off' });
  await up(18991); await up(18990);
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: false }) });`);
  await browser.open(A + '/', 2500);

  // ----- la fenêtre, ses onglets, ses noms -----
  let r = await step('ouverture', `await until(() => rows() > 3); window.__page = 1; const d = await open(); await wait(200);
    const a = document.activeElement, nav = $('.set-nav', d), pane = $('.set-pane', d), sel = $('.set-tab[aria-selected="true"]', d);
    // Chaque commande d'un réglage a une étiquette, et son aide en description.
    const loose = $$('.setting > .field, .setting > .switch', d).filter((c) => !(c.labels?.length || c.getAttribute('aria-describedby')) || (c.getAttribute('aria-describedby') || '').split(' ').some((id) => !document.getElementById(id)));
    return { head: $('.dlg-head h2', d)?.textContent, x: $('.dlg-x', d)?.getAttribute('aria-label'), foot: !!$('.dlg-actions', d), focus: a.className, coarse: matchMedia('(pointer: coarse)').matches,
      nav: nav.getAttribute('role') + '/' + nav.getAttribute('aria-orientation'), sel: sel?.id, controls: sel?.getAttribute('aria-controls'), pane: pane.getAttribute('role') + '/' + pane.getAttribute('aria-labelledby'),
      groups: $$('.set-group', d).every((g) => g.getAttribute('aria-hidden') === 'true'), loose: loose.length,
      style: !!setting('Style')?.querySelector('.here'), styleSaid: (setting('Style')?.querySelector('select').getAttribute('aria-describedby') || '').split(' ').map((id) => document.getElementById(id)?.textContent).join(' | ') };`);
  ok(r?.head === 'Paramètres' && r.x === 'Fermer' && !r.foot, 'paramètres : un titre et ×, en haut ; plus de bouton « Fermer » en bas', r);
  ok(r && !r.coarse && /set-search/.test(r.focus), '… sur un grand écran sans toucher, le curseur est dans « Rechercher un réglage »', r && [r.focus, r.coarse]);
  ok(r?.nav === 'tablist/vertical' && r.sel === 'set-tab-look' && r.controls === 'set-pane' && r.pane === 'tabpanel/set-tab-look' && r.groups,
    '… des onglets verticaux qui commandent le panneau, et le panneau porte le nom de l’onglet ; les titres de groupe ne gênent pas le lecteur d’écran', r);
  ok(r?.loose === 0 && r.style && r.styleSaid === 'Cet appareil seulement', '… chaque réglage a une étiquette et son aide en description ; « Cet appareil seulement » se voit et se dit', r && { loose: r.loose, style: r.style, said: r.styleSaid });

  // ----- un interrupteur s'applique aussitôt, et l'en-tête dit l'enregistrement -----
  r = await step('interrupteur', `const ui = await module('ui.js'); tab('read').click(); await wait(300);
    const sw = setting('Replier le texte cité derrière « ••• »')?.querySelector('.switch[role=switch]'), was = ui.prefs.quotes;
    sw.click(); await wait(100); const now = ui.prefs.quotes, saying = $('.set-state').textContent;
    await until(() => $('.set-state').textContent === 'Enregistré', 6000); const said = $('.set-state').textContent;
    const server = (await api('/api/prefs', null, 'GET')).prefs?.quotes;
    sw.click(); await wait(100); const back = ui.prefs.quotes; await until(() => $('.set-state').textContent === 'Enregistré', 6000);
    return { was, now, saying, said, server, back, switches: $$('.set-pane .switch[role=switch]').length, selects: $$('.set-pane select').length };`);
  ok(r?.was === 'off' && r.now === 'fold' && r.back === 'off' && r.server === 'fold' && r.switches >= 4, 'lecture : les choix à deux états sont des interrupteurs, qui s’appliquent aussitôt et vont au serveur', r);
  ok(r?.saying === 'Enregistrement…' && r.said === 'Enregistré', '… et l’en-tête dit « Enregistrement… », puis « Enregistré »', r && { saying: r.saying, said: r.said });

  // ----- chercher un réglage -----
  r = await step('recherche', `const stop = watch(), s = $('.set-search');
    type(s, 'accuse'); await until(() => $('.set-hit')); const hits = $$('.set-hit').map((b) => [b.querySelector('strong').textContent, b.querySelector('small')?.textContent]);
    const said = $('.dlg-head .sr[role=status]').textContent;
    type(s, 'sombre'); await wait(400); const sombre = $$('.set-hit strong').map((x) => x.textContent);
    type(s, 'zzzz'); await wait(400); const none = $('.set-found').textContent;
    const pane = $('.set-pane').getAttribute('role') + '/' + $('.set-pane').getAttribute('aria-label');
    type(s, 'accuse'); await wait(400); key('Enter'); await wait(400);
    const a = document.activeElement, tabNow = $('.set-tab[aria-selected="true"]')?.dataset.key, flash = !!$('.setting.is-found');
    return { hits, said, sombre, none, pane, tabNow, focus: a.getAttribute('role') + ' ' + (a.closest('.setting')?.querySelector('.setting-label')?.textContent || ''), flash, cleared: s.value, asked: stop() };`);
  ok(r?.hits?.length === 1 && r.hits[0].join() === 'Me demander pour les accusés de lecture,Lecture' && r.said === 'Un réglage trouvé' && r.sombre.includes('Style') && /Aucun réglage ne correspond à « zzzz »/.test(r.none) && r.pane === 'region/Résultats de la recherche',
    'recherche : sans accents, dans les noms, les aides et les choix ; le nombre se dit ; rien ne correspond se dit aussi', r);
  ok(r?.tabNow === 'read' && r.focus === 'switch Me demander pour les accusés de lecture' && r.flash && r.cleared === '', '… Entrée mène au réglage trouvé, qui se montre et reçoit le curseur', r);
  ok(r && !r.asked.length, '… et chercher ne demande rien au serveur (les sections sont construites sans être montrées)', r?.asked);
  r = await step('Échap dans la recherche', `const s = $('.set-search'); type(s, 'police'); await wait(300); s.focus(); key('Escape'); await wait(200); return { open: !!dlg(), value: s.value, tab: $('.set-tab[aria-selected="true"]')?.dataset.key };`);
  ok(r?.open && r.value === '' && r.tab === 'read', '… Échap vide la recherche sans fermer la fenêtre', r);

  // ----- clavier entre les onglets -----
  r = await step('flèches', `tab('look').click(); tab('look').focus(); key('ArrowDown'); await wait(200); const a = document.activeElement; key('End'); await wait(200);
    return { next: a.dataset.key, selected: a.getAttribute('aria-selected'), end: document.activeElement.dataset.key, last: $$('.set-tab').pop().dataset.key };`);
  ok(r?.next === 'access' && r.selected === 'true' && r.end === r.last, 'onglets : flèches, Début et Fin ; le curseur suit l’onglet choisi', r);

  // ----- rien d'écrit ne se perd sans qu'on le dise -----
  r = await step('réponse automatique', `tab('account').click(); const box = await until(() => $('#absence')); await until(() => !box.querySelector('.btn.primary').disabled);
    const subject = box.querySelector('input[type=text]'), text = box.querySelector('textarea'), on = box.querySelector('input[type=checkbox]');
    const labels = [subject, text].map((x) => x.labels?.[0]?.textContent).join();
    on.click(); type(text, ''); box.querySelector('.btn.primary').click(); await wait(200);
    const error = box.querySelector('.form-error:not([hidden])')?.textContent, invalid = text.getAttribute('aria-invalid'), focus = document.activeElement === text, toast = toasts();
    type(text, 'Je suis absente jusqu’au 5.'); subject.focus(); subject.form.requestSubmit(); await wait(300);
    const afterEnter = !!dlg()?.classList.contains('settings-dlg');
    text.focus(); key('Escape'); const q1 = await answer('Annuler');
    tab('look').click(); const q2 = await answer('Annuler'); const still = $('.set-tab[aria-selected="true"]')?.dataset.key, kept = $('#absence textarea')?.value;
    $('.dlg-x').click(); const q3 = await answer('Abandonner');
    return { check: on.type === 'checkbox' && !on.matches('[role=switch]'), labels, error, invalid, focus, toast, afterEnter, q1, q2, still, kept, q3, closed: !dlg() };`);
  ok(r?.check && r.labels === 'Objet,Message' && r.error === 'Écrivez d’abord votre message d’absence.' && r.invalid === 'true' && r.focus && !r.toast,
    'réponse automatique : une case (elle attend « Enregistrer »), « Objet » et « Message » étiquetés ; l’erreur se dit sous le champ, qui reçoit le curseur', r);
  ok(r?.afterEnter && r.q1 === 'Abandonner vos changements ?' && r.q2 === r.q1 && r.still === 'account' && r.kept === 'Je suis absente jusqu’au 5.' && r.q3 === r.q1 && r.closed,
    '… Entrée ne ferme pas la fenêtre ; Échap, un autre onglet et × demandent avant de perdre ce qui est écrit', r);

  // ----- la langue, et le mode débogage à sa place -----
  r = await step('langue', `await open(); tab('look').click(); await wait(200); const l = setting('Langue').querySelector('select');
    l.value = 'en'; l.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
    const apply = $('.set-apply'), out = { page: window.__page, shown: !apply.hidden, text: apply.textContent, kept: JSON.parse(localStorage.getItem('harfang.prefs')).lang, lang: l.querySelector('option[value=en]').lang };
    l.value = 'fr'; l.dispatchEvent(new Event('change', { bubbles: true })); await wait(100); out.hidden = apply.hidden;
    out.debugLook = !!setting('Mode débogage'); tab('about').click(); await wait(200); out.debugAbout = !!setting('Mode débogage')?.querySelector('.switch');
    out.keys = !!setting('Raccourcis clavier à une touche'); tab('look').click(); await wait(200); setting('Raccourcis clavier à une touche').querySelector('.linkbtn').click(); out.shortcuts = await until(() => dlg() && !dlg().classList.contains('settings-dlg') && dlg().getAttribute('aria-label'));
    await closeAll(); return out;`);
  ok(r?.page === 1 && r.shown && r.text === 'Harfang se recharge pour changer de langue.Recharger maintenant' && r.kept === 'fr' && r.hidden && r.lang === 'en',
    'langue : la choisir ne recharge rien ; « Recharger maintenant » le fait, quand on veut', r);
  ok(r && !r.debugLook && r.debugAbout && r.shortcuts === 'Raccourcis clavier', '… le mode débogage est dans « À propos », et « Voir les raccourcis » les montre', r);

  // ----- la disposition : la planche (au départ), le fil, le kiosque ; les onglets des dossiers, le tiroir, « Nouveau ! » -----
  r = await step('disposition', `await closeAll(); const ui = await module('ui.js'); await until(() => rows() > 3);
    const cur = () => $('.ftab[aria-current=page]');
    const out = { skin: document.documentElement.dataset.skin, pref: ui.prefs.skin, drawer0: getComputedStyle($('#dossiers')).visibility, tabs: $$('.ftabs .ftab').length,
      first: cur() === $('.ftabs .ftab'), mods: $$('.top .modules .module').length, write: $('.body > .compose-btn')?.offsetWidth > 0 };
    // (Les onglets se redessinent après un clic : on les reconnaît à leur data-f, pas à l'élément.)
    const other = $$('.ftab:not(.is-todo):not(.ftab-all)').find((b) => b !== cur()), f = other.dataset.f, name = other.title; other.click();
    out.other = await until(() => cur()?.dataset.f === f && $('#liste')?.textContent === name && name);
    $('.ftabs .ftab').click(); await until(() => cur() === $('.ftabs .ftab') && rows() > 3);
    $('.ftab-all').click(); await wait(350); out.drawer = [document.body.classList.contains('nav-open'), getComputedStyle($('#dossiers')).visibility].join();
    key('Escape'); await wait(350); out.shut = [document.body.classList.contains('nav-open'), getComputedStyle($('#dossiers')).visibility].join();
    const fresh = $$('.rows .row.is-new'); out.fresh = fresh.length; out.stars = $$('.rows .row .new-star').length;
    out.starsOk = fresh.every((x) => x.classList.contains('is-unread') && x.querySelector('.new-star')?.getAttribute('aria-hidden') === 'true');
    const pick = async (v) => { await open(); tab('look').click(); await wait(200); const s = setting('Disposition').querySelector('select'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); await closeAll(); await wait(200); };
    await open(); tab('look').click(); await wait(200);
    out.choices = [...(setting('Disposition')?.querySelectorAll('option') || [])].map((o) => o.value).join() + (setting('Disposition')?.querySelector('.here') ? '|ici' : ''); await closeAll();
    await pick('fil'); out.fil = [document.documentElement.dataset.skin, $('.main').dataset.pane, ui.prefs.skin].join();
    $$('.rows .row')[1].click(); await until(() => document.body.classList.contains('reading'));
    out.filRead = [getComputedStyle($('.list')).display, getComputedStyle($('.reader')).display].join();
    key('Escape'); await until(() => !document.body.classList.contains('reading')); await wait(200); out.filBack = getComputedStyle($('.list')).display;
    await pick('kiosque'); out.kiosque = [document.documentElement.dataset.skin, $('.main').dataset.pane, getComputedStyle($('.rows')).display].join();
    await pick('planche'); out.back = [document.documentElement.dataset.skin, $('.main').dataset.pane, getComputedStyle($('.rows')).display].join();
    out.server = 'skin' in ((await api('/api/prefs', null, 'GET')).prefs || {});
    return out;`);
  ok(r?.skin === 'planche' && r.pref === 'planche' && r.drawer0 === 'hidden' && r.tabs >= 8 && r.first && r.mods >= 3 && r.write,
    'disposition : la planche au départ ; plus de colonne de dossiers mais des onglets (la réception d’abord), les modules en haut, « Écrire ! » au-dessus', r);
  ok(r?.other && r.drawer === 'true,visible' && r.shut === 'false,hidden', '… un onglet ouvre son dossier ; « Tous les dossiers » ouvre le tiroir, Échap le referme', r);
  ok(r?.fresh > 0 && r.stars === r.fresh && r.starsOk, '… l’étoile « Nouveau ! » sur les messages non lus du jour, muette pour le lecteur d’écran (la ligne dit déjà « Non lu »)', r);
  ok(r?.choices === 'planche,fil,kiosque|ici' && r.fil === 'fil,off,fil' && r.filRead === 'none,flex' && r.filBack === 'flex',
    '… « Le fil » : une seule colonne, le message s’ouvre à la place de la liste, Échap y revient ; un réglage de cet appareil', r);
  ok(r?.kiosque === 'kiosque,right,grid' && r.back === 'planche,right,block' && !r.server, '… « Le kiosque » : les messages en cartes, le message à côté ; rien de cela ne part au serveur', r);

  // ----- le clavier reste sur le module choisi ; jamais d'étoile « Nouveau ! » aux indésirables -----
  r = await step('modules, indésirables', `await closeAll(); await until(() => rows() > 3);
    const mod = (re) => $$('.top .modules .module').find((x) => re.test(x.textContent)), cur = () => $('.ftab[aria-current=page]'), out = {};
    let m = mod(/Contacts/); m.focus(); m.click(); await until(() => document.body.dataset.view === 'contacts'); await wait(300);
    out.contacts = document.activeElement?.textContent.trim();
    m = mod(/Courriel/); m.focus(); m.click(); await until(() => document.body.dataset.view === 'mail' && rows() > 3); await wait(300);
    out.mail = document.activeElement?.textContent.trim();
    await api('/api/jmap', { using: [], methodCalls: [['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-junk': true }, keywords: {}, from: [{ name: 'Loterie', email: 'gros-lot@x.test' }], to: [{ email: 'demo@exemple.test' }], subject: 'Gros lot du jour', bodyValues: { t: { value: 'x' } }, textBody: [{ partId: 't', type: 'text/plain' }] } } }, 's']] });
    const junk = $$('.ftab').find((x) => /Indésirables/.test(x.textContent)), f = junk.dataset.f; junk.click();
    const spam = await until(() => cur()?.dataset.f === f && $$('.rows .row').find((x) => /Gros lot du jour/.test(x.textContent)));
    out.junk = [spam?.classList.contains('is-unread'), Date.now() - Date.parse(spam?.querySelector('time')?.getAttribute('datetime')) < 864e5, !!spam?.querySelector('.new-star')].join();
    $('.ftabs .ftab').click(); await until(() => cur() === $('.ftabs .ftab') && rows() > 3);
    return out;`);
  ok(r?.contacts === 'Contacts' && r.mail === 'Courriel', 'modules : en choisir un garde le clavier dessus', r);
  ok(r?.junk === 'true,true,false', '… aux indésirables, un message non lu du jour n’a pas l’étoile « Nouveau ! »', r);

  // ----- fenêtre basse (portable, grand téléphone couché) : la bande se resserre, la liste montre encore des messages -----
  await browser.viewport(932, 430); await new Promise((done) => setTimeout(done, 600));
  r = await step('fenêtre basse', `await until(() => rows() > 3); await wait(300);
    const l = $('.rows').getBoundingClientRect(), seen = $$('.rows .row:not(.skel)').map((x) => x.getBoundingClientRect()).filter((b) => Math.min(b.bottom, l.bottom) - Math.max(b.top, l.top) >= 40).length;
    return { seen, write: Math.round($('.body > .compose-btn').getBoundingClientRect().height), scroll: getComputedStyle($('.ftabs')).overflowX, owl: getComputedStyle($('.brand-owl')).display, page: document.documentElement.scrollWidth <= innerWidth };`);
  ok(r?.seen >= 1 && r.write <= 50 && r.scroll === 'auto' && r.owl === 'none' && r.page, 'fenêtre basse (932 × 430) : la bande se resserre (petite étoile, onglets qui défilent), la liste montre des messages', r);
  await browser.viewport(1360, 860); await new Promise((done) => setTimeout(done, 600));

  // ----- téléphone : la liste, puis la section -----
  await browser.viewport(390, 844, true);
  await browser.open(A + '/', 2500);
  r = await step('téléphone', `await until(() => rows() > 3); const d = await open(); await wait(300);
    const out = { step: $('.settings2').dataset.step, pane: $('.set-pane').offsetHeight, nav: $('.set-nav').getAttribute('role'), groups: $$('.set-group').map((g) => g.tagName).join(), back: $('.set-back').offsetHeight, focus: document.activeElement.textContent.trim(), full: Math.round(d.getBoundingClientRect().height) >= innerHeight - 2 };
    tab('read').click(); await wait(300);
    Object.assign(out, { step2: $('.settings2').dataset.step, back2: $('.set-back').offsetHeight > 0, h3: document.activeElement.tagName + ' ' + document.activeElement.textContent, region: $('.set-pane').getAttribute('role') + '/' + $('.set-pane').getAttribute('aria-labelledby') });
    const sw = setting('Me demander pour les accusés de lecture'), b = sw.getBoundingClientRect(), s = sw.querySelector('.switch').getBoundingClientRect();
    out.beside = Math.abs((s.top + s.bottom) / 2 - (b.top + b.bottom) / 2) < 12 && s.right <= innerWidth;
    key('Escape'); await wait(300); Object.assign(out, { step3: $('.settings2')?.dataset.step, open3: !!dlg(), focus3: document.activeElement.textContent.trim() });
    key('Escape'); await wait(300); out.closed = !dlg();
    await open(); await wait(200); type($('.set-search'), 'langue'); await until(() => $('.set-hit'));
    Object.assign(out, { navHidden: $('.set-nav').hidden, inSide: !!$('.set-side .set-hit') }); $('.set-hit').click(); await wait(400);
    out.found = document.activeElement.tagName + ' ' + (document.activeElement.closest('.setting')?.querySelector('.setting-label')?.textContent || '');
    $('.set-back').click(); await wait(300); out.backTo = $('.settings2').dataset.step;
    await closeAll(); return out;`);
  ok(r?.step === 'list' && r.pane === 0 && r.nav === 'group' && r.groups === 'H3,H3,H3' && r.back === 0 && r.focus === 'Apparence' && r.full,
    'téléphone : en pleine page, d’abord la liste des sections, par groupes titrés', r);
  ok(r?.step2 === 'detail' && r.back2 && r.h3 === 'H3 Lecture' && r.region === 'region/set-title' && r.beside, '… la section choisie en pleine page, « ‹ Paramètres » pour revenir ; l’interrupteur reste à côté de son nom', r);
  ok(r?.step3 === 'list' && r.open3 && r.focus3 === 'Lecture' && r.closed, '… Échap (comme le bouton Retour) revient d’abord à la liste, puis ferme', r);
  ok(r?.navHidden && r.inSide && r.found === 'SELECT Langue' && r.backTo === 'list', '… la recherche y remplace la liste, et mène au réglage', r);

  // ----- téléphone : les modules en bas, sous le pouce ; les onglets au-dessus de la liste -----
  r = await step('téléphone, disposition', `await closeAll(); await until(() => rows() > 3);
    const bar = $('.top .modules'), b = bar.getBoundingClientRect(), fab = $('.fab').getBoundingClientRect(), tabs = $('.ftabs');
    const out = { fixed: getComputedStyle(bar).position, bottom: Math.round(innerHeight - b.bottom), above: fab.bottom <= b.top + 1, write: $('.body > .compose-btn').offsetWidth,
      scroll: getComputedStyle(tabs).overflowX, oneLine: tabs.offsetHeight < 70, menu: $('.top-menu').offsetWidth > 0, room: parseFloat(getComputedStyle($('.rows')).paddingBottom) >= b.height + 56 };
    $$('.rows .row')[0].click(); await until(() => document.body.classList.contains('reading')); await wait(200);
    out.reading = [bar.getBoundingClientRect().height, Math.round($('.cmdbar').getBoundingClientRect().bottom) <= innerHeight].join();
    key('Escape'); await until(() => !document.body.classList.contains('reading')); await wait(200); out.back = bar.getBoundingClientRect().height > 40;
    return out;`);
  ok(r?.fixed === 'fixed' && r.bottom === 0 && r.above && r.write === 0 && r.menu && r.room, 'téléphone : les modules dans une barre en bas ; le bouton pour écrire juste au-dessus, et la liste se lit jusqu’au bout', r);
  ok(r?.scroll === 'auto' && r.oneLine, '… les onglets des dossiers sur une ligne qui défile ; ☰ ouvre le tiroir', r);
  ok(r?.reading === '0,true' && r.back, '… un message ouvert prend la place de la barre (la barre d’actions est en bas), qui revient ensuite', r);
  r = await step('téléphone, onglet en vue', `await closeAll(); await until(() => rows() > 3);
    const tabs = $('.ftabs'), cur = () => $('.ftab[aria-current=page]');
    const inView = () => { const a = cur().getBoundingClientRect(), b = tabs.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; };
    $('.top-menu').click(); await wait(400);
    $$('#dossiers .folder').find((x) => /Factures/.test(x.textContent)).click();
    await until(() => /Factures/.test(cur()?.textContent || '') && !document.body.classList.contains('nav-open')); await wait(300);
    const out = { far: tabs.scrollLeft > 0, shown: inView() };
    $('.ftabs .ftab').click(); await until(() => cur() === $('.ftabs .ftab')); await wait(300);
    out.back = inView() && tabs.scrollLeft === 0;
    return out;`);
  ok(r?.far && r.shown && r.back, '… un dossier choisi dans le tiroir : son onglet se montre dans la rangée qui défile', r);

  // ----- balayer une ligne : l'action de chaque sens se choisit -----
  r = await step('balayage', `const ui = await module('ui.js'); await open(); tab('list').click(); await wait(300);
    const right = setting('Balayer vers la droite')?.querySelector('select'), left = setting('Balayer vers la gauche')?.querySelector('select');
    const out = { was: [right?.value, left?.value].join(), choices: [...(right?.options || [])].map((o) => o.value).join(), here: !!setting('Balayer vers la droite')?.querySelector('.here') };
    right.value = 'read'; right.dispatchEvent(new Event('change', { bubbles: true }));
    left.value = 'none'; left.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => $('.set-state').textContent === 'Enregistré', 6000);
    const p = (await api('/api/prefs', null, 'GET')).prefs || {}; out.server = [p.swipeRight, p.swipeLeft].join();
    await closeAll(); if ($('.set-back')) { key('Escape'); await wait(300); }
    // Le doigt, imité : WebKit sur ordinateur ne connaît pas les événements tactiles.
    if (typeof TouchEvent === 'undefined' || typeof Touch === 'undefined') { ui.prefs.swipeRight = 'archive'; ui.prefs.swipeLeft = 'trash'; ui.savePrefs(); out.skip = true; return out; }
    const swipe = async (row, dx, peek, last = 'touchend') => { const b = row.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      const ev = (type, cx) => { const t = new Touch({ identifier: 1, target: row, clientX: cx, clientY: y }); row.dispatchEvent(new TouchEvent(type, { touches: type === 'touchmove' || type === 'touchstart' ? [t] : [], changedTouches: [t], bubbles: true, cancelable: true })); };
      ev('touchstart', x); for (let i = 1; i <= 8; i++) { ev('touchmove', x + dx * i / 8); await wait(16); }
      const seen = peek?.(); ev(last, x + dx); return seen; };
    const at = (id) => $('.rows .row[data-id="' + id + '"]');
    const first = await until(() => $$('.rows .row.is-unread')[0]), id = first.dataset.id;
    out.seen = await swipe(first, 160, () => { const b = first.querySelector('.swipe-bg'); return b && [b.dataset.k, b.textContent, b.classList.contains('is-armed'), getComputedStyle(b).backgroundColor, first.style.transform].join('|'); });
    await wait(700); out.read = !at(id)?.classList.contains('is-unread'); out.after = !$('.swipe-bg') && !at(id)?.style.transform;
    const second = at(id); out.none = await swipe(second, -160, () => [!!second.querySelector('.swipe-bg'), second.style.transform].join('|')); await wait(400); out.stays = !!at(id);
    // De retour aux choix d'usine : vers la gauche, on supprime.
    ui.prefs.swipeRight = 'archive'; ui.prefs.swipeLeft = 'trash'; ui.savePrefs(); clearToasts();
    const third = at(id); out.trash = await swipe(third, -160, () => third.querySelector('.swipe-bg')?.textContent); await wait(900); out.gone = !at(id); out.toast = toasts();
    const short = $$('.rows .row')[0], sid = short.dataset.id; out.short = await swipe(short, 40, () => short.querySelector('.swipe-bg')?.classList.contains('is-armed')); await wait(500); out.shortStays = !!at(sid);
    out.cancel = await swipe(at(sid), 160, () => at(sid).querySelector('.swipe-bg')?.classList.contains('is-armed'), 'touchcancel'); await wait(500); out.cancelStays = !!at(sid) && !$('.swipe-bg');
    return out;`);
  ok(r?.was === 'archive,trash' && r.choices === 'archive,trash,read,flag,move,snooze,todo,pin,junk,none' && !r.here && r.server === 'read,none',
    'balayage : un choix pour chaque sens, archiver et supprimer d’usine, qui suit la personne d’un appareil à l’autre', r);
  if (r?.skip) ok(true, '… (le geste lui-même ne s’imite pas dans ce navigateur)');
  else {
    ok(r?.seen === 'read|Marquer comme lu|true|rgb(43, 95, 180)|translateX(160px)' && r.read && r.after,
      '… vers la droite, « Marquer comme lu » paraît sous la ligne, à sa couleur, et lâcher le fait', r);
    ok(r?.none === 'false|' && r.stays, '… « Aucune action » : la ligne ne bouge pas', r);
    ok(r?.trash === 'Supprimer' && r.gone && /Déplacé vers « Éléments supprimés »/.test(r.toast) && r.short === false && r.shortStays,
      '… vers la gauche, d’usine, on supprime (et « Annuler » le défait) ; un geste trop court ne fait rien', r);
    ok(r?.cancel === true && r.cancelStays, '… et un geste que le système interrompt ne fait rien non plus', r && [r.cancel, r.cancelStays]);
  }
  // « Quoi de neuf » : une fois après une mise à jour, une notification « Voir », puis les nouveautés et leur bouton « Essayer ».
  r = await step('quoi de neuf', `const news = await module('nouveautes.js'), ui = await module('ui.js'), went = [];
    await closeAll(); clearToasts(); ui.prefs.newsSeen = '2026.12.8';
    const out = { shown: news.tellNews('2026.12.9', () => true, (go) => went.push(go)) };
    const note = await until(() => byText('.toast', 'Du nouveau dans Harfang 2026.12.9'));
    byText('button', 'Voir', note).click();
    const d = await until(() => $('dialog.news[open]'));
    Object.assign(out, { titres: $$('.news-item b', d).map((b) => b.textContent), essayer: $$('.news-item button', d).length, vu: ui.prefs.newsSeen, version: $('.news-version h3', d)?.textContent });
    $('.news-item button', d).click(); await until(() => !$('dialog.news[open]'));
    Object.assign(out, { went: went.join(), again: news.tellNews('2026.12.9', () => true, () => {}), older: news.tellNews('2026.12.7', () => true, () => {}) });
    clearToasts(); ui.prefs.newsSeen = '';
    Object.assign(out, { first: news.tellNews('2026.12.9', (k) => k !== 'admin', () => {}), pour: news.newsFor('', '2026.12.9', (k) => k !== 'admin')[0]?.items.length, avant: news.newsFor('', '2026.12.8').length });
    clearToasts(); ui.prefs.newsSeen = '2026.12.9'; ui.savePrefs(); return out;`);
  ok(r?.shown && r.titres.length === 9 && r.titres[0] === 'Les onglets de Gmail' && r.essayer === 8 && r.vu === '2026.12.9' && r.version === 'Version 2026.12.9' && r.went === 'gmail'
    && r.again === false && r.older === false && r.first === true && r.pour === 7 && r.avant === 0,
  'quoi de neuf : une fois par version, « Voir » montre les nouveautés qui parlent à la personne, et « Essayer » y mène', r);

  // ----- les autres adresses d'envoi (mode IMAP) : ajoutées ici, « De » les propose ; elles se retirent -----
  r = await step('autres adresses d’envoi', `const app = await module('app.js'); await closeAll(); clearToasts();
    const was = app.S.session.backend; app.S.session.backend = 'imap';
    try {
      await open(); tab('account').click(); const box = await until(() => $('.other-senders', dlg()));
      const [name, mail] = $$('.add-row input', box), btn = byText('button', 'Ajouter', box);
      const out = { vide: box.querySelector('.fold').hidden, nom: name.placeholder, etiquettes: [name, mail].map((x) => x.getAttribute('aria-label')).join() };
      type(mail, 'pas une adresse'); btn.click(); await wait(150); out.refus = toasts(); clearToasts();
      type(mail, 'DEMO@exemple.test'); btn.click(); await wait(150); out.sienne = toasts(); clearToasts();
      type(mail, 'alias@exemple.test'); mail.focus(); key('Enter'); await until(() => /Adresse ajoutée/.test(toasts()), 5000);
      out.ajout = toasts(); out.liste = $$('.item-name', box).map((x) => x.textContent); out.champ = mail.value; out.ids = app.S.identities.map((i) => i.email).join();
      await closeAll(); clearToasts();
      $('.compose-btn').click(); await until(() => $('.comp-editor')); out.de = $$('.comp-from option').map((o) => o.textContent);
      $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor'));
      await open(); tab('account').click(); const box2 = await until(() => $('.other-senders', dlg()));
      out.relu = $$('.item-name', box2).map((x) => x.textContent);
      box2.querySelector('.item .ibtn').click(); await until(() => /Adresse retirée/.test(toasts()), 5000);
      Object.assign(out, { retrait: toasts(), apres: box2.querySelector('.fold').hidden, ids2: app.S.identities.map((i) => i.email).join() });
      await closeAll(); clearToasts();
      $('.compose-btn').click(); await until(() => $('.comp-editor')); out.de2 = !!$('.comp-from');
      $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor'));
      return out;
    } finally { app.S.session.backend = was; await closeAll(); clearToasts(); }`);
  ok(r?.vide && r.nom === 'Camille Tremblay' && r.etiquettes === 'Nom affiché,Autre adresse d’envoi' && /Adresse invalide/.test(r.refus) && /déjà la vôtre/.test(r.sienne)
    && /Adresse ajoutée : alias@exemple.test/.test(r.ajout) && r.liste.join() === 'Camille Tremblay <alias@exemple.test>' && r.champ === '' && r.ids === 'demo@exemple.test,alias@exemple.test',
  'autres adresses d’envoi : une adresse invalide ou déjà la vôtre est refusée ; ajoutée, elle prend le nom de l’identité principale', r);
  ok(r?.de?.length === 2 && r.de.some((x) => x.includes('alias@exemple.test')) && r.relu?.join() === 'Camille Tremblay <alias@exemple.test>' && /Adresse retirée : alias@exemple.test/.test(r.retrait) && r.apres
    && r.ids2 === 'demo@exemple.test' && !r.de2,
  '… « De » la propose aussitôt ; retirée, elle n’y est plus', r);
} catch (e) { crash(e); }
await finish();

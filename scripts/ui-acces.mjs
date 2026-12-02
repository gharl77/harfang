// Accessibilité : la taille du texte jusqu'à 200 % (toute l'interface, ses seuils de mise en page, les messages), la police pour
// la dyslexie, moins de mouvement, plus de contraste, les annonces du lecteur d'écran, et un nom pour chaque commande.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9354);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const make = async (o, box = 'm-inbox') => (await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { [box]: true }, keywords: {}, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [{ email: 'demo@exemple.test' }], ...o } } }, 's']]))[0][1].created.n.id;
  const html = (h) => ({ bodyValues: { h: { value: h } }, htmlBody: [{ partId: 'h', type: 'text/html' }] });
  const text = (t) => ({ bodyValues: { t: { value: t } }, textBody: [{ partId: 't', type: 'text/plain' }] });
  const refresh = () => $('.top-actions .ibtn').click();
  const btn = (label) => $$('button').find((b) => b.getAttribute('aria-label') === label);
  // Les paramètres, par le menu du compte : il est là dans les deux dispositions.
  const settings = async (tab) => {
    $('button.account').click(); (await item('Paramètres')).click();
    await until(() => dlg()?.querySelector('.set-tab')); byText('.set-tab', tab, dlg()).click(); await wait(300);
  };
  // Un réglage de la section ouverte, par son étiquette.
  const pick = async (label, value) => {
    const s = [...dlg().querySelectorAll('.setting')].find((x) => x.querySelector('.setting-label')?.firstChild?.textContent === label).querySelector('select');
    s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(400); return s;
  };
  const css = (el, p) => getComputedStyle(el).getPropertyValue(p).trim();
  const frameBody = () => $('.reader iframe.mailframe')?.contentDocument?.body;
  const open = async (subject) => { (await until(() => row(subject), 9000)).click(); await until(() => ($('.rd-head h2')?.textContent || '').includes(subject) && frameBody()); await wait(500); };
  const said = () => $$('.sr[role=status]').map((x) => x.textContent).join(' | ');
  // Chaque commande visible a un nom pour le lecteur d'écran ; chaque image, un texte de remplacement ; chaque fenêtre ouverte,
  // un titre ; aucun identifiant n'est en double.
  const audit = () => {
    const named = (el) => {
      const aria = el.getAttribute('aria-label')?.trim(); if (aria) return aria;
      const by = el.getAttribute('aria-labelledby'); if (by && by.split(/\\s+/).map((id) => document.getElementById(id)?.textContent || '').join('').trim()) return by;
      if (el.labels?.length && [...el.labels].map((l) => l.textContent).join('').trim()) return 'label';
      if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type) && el.value) return el.value;
      if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && ((el.textContent || '').trim() || el.querySelector('img[alt]:not([alt=""])'))) return 'texte';
      return (el.getAttribute('title') || el.getAttribute('placeholder') || '').trim();
    };
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], [aria-hidden="true"], [inert]'); };
    const SEL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=tab], [role=option], [role=checkbox], [role=switch], [role=radio], [role=treeitem], [role=textbox], [role=separator][tabindex], [role=slider], [role=combobox], [contenteditable=true]';
    const root = dlg() || document, tag = (el) => el.outerHTML.replace(/\\s+/g, ' ').slice(0, 140);
    const ids = {}; for (const el of document.querySelectorAll('[id]')) ids[el.id] = (ids[el.id] || 0) + 1;
    return [...[...root.querySelectorAll(SEL)].filter(shown).filter((el) => !named(el)).map(tag),
      ...[...root.querySelectorAll('img:not([alt])')].filter(shown).map(tag),
      ...$$('dialog[open]').filter((d) => !d.getAttribute('aria-label') && !d.getAttribute('aria-labelledby')).map((d) => 'dialogue sans titre : ' + d.className),
      ...Object.entries(ids).filter(([, n]) => n > 1).map(([id]) => 'identifiant en double : ' + id)];
  };
  // Ce qui sort de la fenêtre sur la droite sans qu'un parent le fasse défiler ou le coupe.
  const overflow = () => $$('body *').filter((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right <= innerWidth + 1 || el.closest('[aria-hidden="true"], .menu')) return false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (css(a, 'overflow-x') !== 'visible' && a.getBoundingClientRect().right <= innerWidth + 1) return false;
    return true;
  }).map((el) => el.tagName.toLowerCase() + '.' + [...el.classList].join('.')).slice(0, 8);
`;
const step = (label, body) => raw(label, body, MORE);

try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18981', MOCK_LANG: 'fr', MOCK_CONTROL: '1' });
  start('server.js', { PORT: '18980', JMAP_URL: 'http://127.0.0.1:18981', IMAP_HOST: '', DATA_DIR: tmp('harfang-acces-'), LOG_LEVEL: 'off' });
  await up(18981); await up(18980);
  const A = 'http://127.0.0.1:18980';
  await browser.viewport(1360, 860); await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: false }) });`);
  await browser.open(A + '/', 2500);
  let r;
  await step('début', `
    await until(() => rows() > 3);
    await make({ subject: 'Un texte simple', ...text('Bonjour,\\n\\n' + 'Une ligne de texte ordinaire, assez longue pour passer à la ligne. '.repeat(6)) });
    await make({ subject: 'Une infolettre large', ...html('<div style="width:700px;min-width:700px;font-size:16px">Infolettre en largeur fixe, qui ne se resserre pas.</div>') });
    refresh(); await until(() => row('Une infolettre large'), 8000);`);

  // ----- la taille du texte -----
  r = await step('taille du texte', `
    const before = { font: css(document.body, 'font-size'), list: css($('.list'), 'display') };
    await settings('Accessibilité');
    const tabs = $$('.set-tab', dlg()).map((x) => x.textContent.trim()), size = await pick('Taille du texte', '200');
    const options = [...size.options].map((o) => o.textContent.replace(/\\s+/g, ' '));
    const after = { font: css(document.body, 'font-size'), z: css(document.documentElement, '--z'), ico: css($('.ico'), 'zoom'), kept: JSON.parse(localStorage.getItem('harfang.prefs')).textSize,
      sheet: document.adoptedStyleSheets.length === 1 && [...document.styleSheets].some((s) => /app\\.css/.test(s.href || '') && s.disabled) };
    await closeAll();
    // La fenêtre de 1360 points n'en fait plus que 680 : la disposition du téléphone. Le message prend toute la place, et
    // l'infolettre, agrandie, est réduite pour tenir, comme sur un téléphone.
    await open('Une infolettre large');
    const doc = frameBody().ownerDocument.documentElement;
    const phone = { list: css($('.list'), 'display'), zoom: Number(frameBody().style.zoom), fits: doc.scrollWidth <= doc.clientWidth + 1 };
    btn('Retour à la liste').click(); await until(() => css($('.list'), 'display') !== 'none');
    return { before, tabs, options, after, phone, over: overflow() };`);
  ok(r?.tabs?.[1] === 'Accessibilité' && r.options.join() === '100 % (normale),125 %,150 %,175 %,200 %', 'accessibilité : une section des paramètres, sous « Apparence » ; la taille du texte de 100 à 200 %', r && { tabs: r.tabs, options: r.options });
  ok(r?.before?.font === '14px' && r.after.font === '28px' && r.after.z === '2' && r.after.ico === '2' && r.after.sheet && r.after.kept === '200',
    '… à 200 %, toute l’interface double sur-le-champ, icônes comprises', r && { before: r.before, after: r.after });
  ok(r?.before?.list !== 'none' && r.phone.list === 'none' && r.phone.zoom > 1 && r.phone.zoom < 2 && r.phone.fits && !r.over?.length,
    '… une fenêtre devenue trop étroite prend la disposition du téléphone ; une infolettre agrandie y tient en largeur ; rien ne déborde', r && { phone: r.phone, over: r.over });

  r = await step('taille du texte, grand écran', `
    await settings('Accessibilité'); await pick('Taille du texte', '125'); await closeAll();
    const desk = css($('.list'), 'display');
    // Un menu s'ouvre là où l'on clique : les positions ne sont pas faussées par l'agrandissement.
    row('Un texte simple').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 160 }));
    const m = await until(() => $('div.menu[role=menu]')); await wait(500); // la fin de son entrée en scène
    const at = [m.getBoundingClientRect().left, m.getBoundingClientRect().top].map(Math.round).join();
    await closeAll();
    // La largeur de la liste suit la taille, et le séparateur dit où il en est.
    const split = $('.split'); split.focus(); key('ArrowRight'); await wait(200);
    const list = { w: $('.main').style.getPropertyValue('--list-w'), now: split.getAttribute('aria-valuenow'), min: split.getAttribute('aria-valuemin'), max: split.getAttribute('aria-valuemax') };
    await open('Un texte simple'); const plain = frameBody().style.zoom;
    await open('Une infolettre large'); const wide = frameBody().style.zoom;
    // De retour à la taille normale, sans recharger : le message ouvert aussi.
    await settings('Accessibilité'); await pick('Taille du texte', '100'); await closeAll(); await wait(300);
    const back = { font: css(document.body, 'font-size'), sheets: document.adoptedStyleSheets.length, zoom: frameBody().style.zoom, w: $('.main').style.getPropertyValue('--list-w') };
    return { desk, at, list, plain, wide, back };`);
  ok(r?.desk !== 'none' && r.list.w === '530px' && r.list.now === '424' && r.list.min === '280' && r.list.max === '720',
    '… à 125 % sur un grand écran, les trois volets restent ; la liste s’élargit d’autant, et son séparateur dit sa largeur', r && { desk: r.desk, list: r.list });
  ok(r?.at === '100,164', '… un menu s’ouvre là où l’on clique', r?.at);
  ok(r?.plain === '1.25' && r.wide === '1.25', '… le message ouvert grandit d’autant, une infolettre large aussi (elle défile)', r && { plain: r.plain, wide: r.wide });
  ok(r?.back?.font === '14px' && r.back.sheets === 0 && r.back.zoom === '' && r.back.w === '424px', '… et revient à la taille normale sur-le-champ, message compris', r?.back);

  // ----- police, mouvement, contraste -----
  r = await step('police, mouvement, contraste', `
    await settings('Accessibilité');
    await pick('Police de l’interface', 'dyslexia');
    const title = $('h2', dlg()), mail = frameBody();
    const font = { body: css(document.body, 'font-family'), spacing: parseFloat(css(document.body, 'letter-spacing')) || 0, title: css(title, 'font-family'), weight: css(title, 'font-weight'),
      upper: css($('.set-group', dlg()) || title, 'text-transform'), mail: css(mail, 'font-family'), mailSpacing: css(mail, 'letter-spacing') };
    await pick('Mouvement', 'reduce');
    const spin = document.body.appendChild(Object.assign(document.createElement('span'), { className: 'spin' }));
    const motion = { dur: parseFloat(css(spin, 'animation-duration')), count: css(spin, 'animation-iteration-count') }; spin.remove();
    await pick('Contraste', 'more');
    const probe = document.body.appendChild(Object.assign(document.createElement('span'), { className: 'muted', textContent: 'x' }));
    const link = document.body.appendChild(Object.assign(document.createElement('button'), { className: 'linkbtn', textContent: 'lien' }));
    const contrast = { muted: css(probe, 'color'), underline: css(link, 'text-decoration-line') };
    const p = JSON.parse(localStorage.getItem('harfang.prefs'));
    await pick('Police de l’interface', 'style'); await pick('Mouvement', 'auto'); await pick('Contraste', 'auto');
    const back = { body: css(document.body, 'font-family'), muted: css(probe, 'color'), underline: css(link, 'text-decoration-line') };
    probe.remove(); link.remove(); await closeAll();
    return { font, motion, contrast, back, kept: [p.uiFont, p.motion, p.contrast].join() };`);
  ok(/^OpenDyslexic, "?Comic Neue"?/.test(r?.font?.body || '') && r.font.spacing > 0 && !/Bangers/.test(r.font.title) && r.font.weight === '700' && r.font.upper === 'none',
    'police pour la dyslexie : OpenDyslexic si l’appareil l’a, sinon Comic Neue, plus espacée ; titres sans lettrage de bande dessinée ni capitales', r?.font);
  ok(r?.font && !/OpenDyslexic|Comic/.test(r.font.mail) && ['normal', '0px'].includes(r.font.mailSpacing), '… le courriel reçu garde sa police et son espacement', r?.font && { mail: r.font.mail, spacing: r.font.mailSpacing });
  ok(r?.motion?.dur < 0.001 && r.motion.count === '1', 'mouvement réduit : plus d’animation ni de transition', r?.motion);
  ok(r?.contrast?.muted === 'rgb(228, 232, 246)' && r.contrast.underline === 'underline' && r.back.muted !== r.contrast.muted && r.back.underline === 'none' && /Comic Neue/.test(r.back.body) && !/OpenDyslexic/.test(r.back.body) && r.kept === 'dyslexia,reduce,more',
    'contraste élevé : texte secondaire plus franc, liens soulignés ; chaque réglage se retient et se défait', r && { contrast: r.contrast, back: r.back, kept: r.kept });

  // ----- lecteur d'écran -----
  r = await step('lecteur d’écran', `
    await make({ subject: 'Annonce d’essai', ...text('Bonjour') });
    refresh();
    const one = await until(() => /Nouveau message de Collègue : Annonce d’essai/.test(said()) && said(), 8000);
    const s = $('.search input'); type(s, 'infolettre'); s.form.requestSubmit();
    const found = await until(() => /résultat/.test(said()) && said(), 8000);
    $$('.folder').find((f) => /Boîte de réception/.test(f.textContent)).click(); await until(() => !$('.search input').value && rows() > 3, 6000); await wait(500);
    const ui = await module('ui.js'); ui.prefs.announce = 'off'; ui.savePrefs();
    $$('.sr[role=status]').forEach((x) => { x.textContent = ''; });
    await make({ subject: 'Annonce muette', ...text('Bonjour') }); refresh();
    await until(() => row('Annonce muette'), 8000); await wait(800);
    const quiet = said(); ui.prefs.announce = 'on'; ui.savePrefs();
    return { one, found, quiet, live: $('.sr[role=status]')?.getAttribute('aria-live') };`);
  ok(r?.one && r.live === 'polite', 'lecteur d’écran : un message qui arrive dans la liste ouverte est annoncé, sans rien montrer', r);
  ok(/^(Un résultat|\d+ résultats)$/.test((r?.found || '').split(' | ').pop()), '… le nombre de résultats d’une recherche aussi', r?.found);
  ok(r && !r.quiet, '… et rien de plus si on ne le veut pas', r?.quiet);

  // ----- un nom pour chaque commande, à 100 et à 200 % -----
  for (const size of ['100', '200']) {
    r = await step('noms accessibles ' + size, `
      const ui = await module('ui.js'); ui.prefs.textSize = '${size}'; ui.applyPrefs(); await wait(500);
      const out = {}, note = (where) => { const a = audit(); if (a.length) out[where] = a; };
      note('liste');
      await open('Un texte simple'); note('lecture');
      if (btn('Retour à la liste')?.offsetParent) { btn('Retour à la liste').click(); await wait(400); }
      row('Un texte simple').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 200 })); await until(() => $('div.menu[role=menu]')); note('menu d’un message'); await closeAll();
      await settings('Apparence');
      for (const tab of $$('.set-tab', dlg())) { tab.click(); await wait(250); note('paramètres : ' + tab.textContent.trim()); }
      await closeAll();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await until(() => dlg()); note('palette'); await closeAll();
      ($('.fab') || btn('Nouveau message')).click(); await until(() => $('.comp-editor')); note('rédaction');
      $('.comp-bar .ibtn.not-mobile, .comp-bar [data-close]')?.click(); await until(() => !$('.comp-editor'));
      btn('Agenda').click(); await until(() => btn('Options de l’agenda'), 8000); await wait(500); note('agenda');
      btn('Contacts').click(); await wait(1200); note('contacts');
      btn('Courriel').click(); await until(() => rows() > 3, 6000);
      const over = overflow();
      ui.prefs.textSize = '100'; ui.applyPrefs(); await wait(300);
      return { out, over };`);
    ok(r && !Object.keys(r.out).length, `à ${size} % : chaque commande visible a un nom pour le lecteur d’écran, chaque image un texte, chaque fenêtre un titre (liste, lecture, menus, paramètres, palette, rédaction, agenda, contacts)`, r?.out);
    ok(r && !r.over.length, `… et rien ne sort de la fenêtre à ${size} %`, r?.over);
  }
} catch (e) { crash(e); }
await finish();

// Ce qu'on lit et ce qu'on écrit : couleurs collées ou citées, signatures, textes reçus, noms de pièces, invitations,
// contacts. Suite de scripts/ui-gardefous.mjs.
// Usage : npm run test:ui   (VERBOSE=1 pour le détail, UI_SLOW=6 pour imiter un poste lent)
import { pilot, HELP, PREFS } from './dev/pilote.mjs';

const { browser, start, up, tmp, ok, step: raw, crash, finish } = await pilot(9341);
const MORE = HELP + `
  const jm = (calls) => api('/api/jmap', { using: [], methodCalls: calls }).then((r) => r.methodResponses);
  const module = (name) => import(document.querySelector('script[type=module]').src.replace('app.js', name));
  const net = window.__net ||= { real: window.fetch.bind(window) };
  const heal = () => { window.fetch = net.real; };
  const shut = async () => { $('.comp-bar .ibtn.not-mobile').click(); await until(() => !$('.comp-editor')); };
  const upload = async (type, body = 'x') => (await fetch('/api/upload', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': type }, body }).then((x) => x.json())).blobId;
  // Un courriel reçu, puis ouvert dans le volet de lecture.
  const receive = async (subject, o) => { await jm([['Email/set', { accountId: 'a1', create: { n: { mailboxIds: { 'm-inbox': true }, keywords: {}, from: [{ name: 'Collègue', email: 'c@x.test' }], to: [], subject, ...o } } }, 's']]); $('.top-actions .ibtn').click(); (await until(() => row(subject))).click(); await until(() => (($('.rd-head h2')?.textContent || '').includes(subject)) && $('.msg-actions .ibtn')); await wait(350); };
  const htmlMail = (html) => ({ bodyValues: { h: { value: html } }, htmlBody: [{ partId: 'h', type: 'text/html' }] });
  const textMail = (text, flowed = '') => ({ bodyValues: { t: { value: text } }, textBody: [{ partId: 't', type: 'text/plain' }], flowed });
  const shown = () => $('.reader iframe.mailframe')?.contentDocument?.body;
  const luminance = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const rgb = (s) => /rgba?\\(([^)]+)\\)/.exec(s)[1].split(/[ ,/]+/).map(Number);
  const ground = (e) => { for (let n = e; n; n = n.parentElement) { const b = rgb(getComputedStyle(n).backgroundColor); if ((b[3] ?? 1) > .9) return b.slice(0, 3); } return [255, 255, 255]; };
  const contrast = (e) => { const a = luminance(rgb(getComputedStyle(e).color).slice(0, 3)), z = luminance(ground(e)); return (Math.max(a, z) + .05) / (Math.min(a, z) + .05); };
  // Coller, comme le fait le navigateur : l'annonce, puis le contenu inséré.
  const paste = async (html) => { const ed = $('.comp-editor'); ed.focus(); getSelection().selectAllChildren(ed); getSelection().collapseToEnd(); ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })); document.execCommand('insertHTML', false, html); await wait(120); };
  const copied = (doc, target) => { const d = new DataTransfer(), e = new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true }); target.dispatchEvent(e); return { own: e.defaultPrevented, text: d.getData('text/plain'), html: d.getData('text/html') }; };
  const ics = (body, tz = '') => ['BEGIN:VCALENDAR', 'METHOD:REQUEST', 'VERSION:2.0', ...tz.split('\\n').filter(Boolean), 'BEGIN:VEVENT', 'UID:u-' + Math.random().toString(36).slice(2), 'SUMMARY:Réunion', 'ORGANIZER;CN=Léa:mailto:lea@x.test', 'ATTENDEE:mailto:demo@exemple.test', ...body.split('\\n'), 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\\r\\n');
  const BERLIN = ['BEGIN:VTIMEZONE', 'TZID:Berlin et environs', 'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD', 'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE'].join('\\n');
  const invite = async (subject, text) => receive(subject, { ...textMail('Invitation jointe'), attachments: [{ blobId: await upload('text/calendar', text), name: 'invitation.ics', type: 'text/calendar' }] });
  const card = () => until(() => /Réunion/.test($('.invite')?.textContent || '') && $('.invite'));
  const accept = async () => { clearToasts(); byText('.invite .btn', 'Ajouter à l’agenda').click(); await until(() => toasts()); await wait(200); };
  const agenda = async () => (await jm([['CalendarEvent/get', { accountId: 'a1', ids: null }, 'e']]))[0][1].list;
  const clear = async () => jm([['CalendarEvent/set', { accountId: 'a1', destroy: (await agenda()).filter((e) => e.title === 'Réunion').map((e) => e.id) }, 's']]);
`;
const step = (label, body) => raw(label, body, MORE);

try {
  start('scripts/mock-jmap.mjs', { MOCK_PORT: '18881', MOCK_LANG: 'fr', MOCK_TWO: '1', MOCK_LIMIT: '1', MOCK_CARDS: '1200', MOCK_LONG: '520' });
  start('server.js', { PORT: '18880', JMAP_URL: 'http://127.0.0.1:18881', IMAP_HOST: '', DATA_DIR: tmp('harfang-contenu-'), LOG_LEVEL: 'off' });
  await up(18881); await up(18880);
  const A = 'http://127.0.0.1:18880';
  await browser.viewport(1360, 860);
  await browser.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Toronto' });
  await browser.open(A + '/', 900);
  await browser.run(PREFS + `await fetch('/api/login', { method: 'POST', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'demo@exemple.test', password: 'demo', remember: true }) });`);
  await browser.open(A + '/', 2500);
  let r;

  // ----- couleurs -----
  r = await step('copier un texte simple', `
    await until(() => rows() > 3); await receive('Garde texte simple', textMail('Un passage en texte simple.')); await until(() => /passage/.test(shown()?.textContent || ''));
    const doc = shown().ownerDocument; doc.getSelection().selectAllChildren(doc.body); const frame = copied(doc, doc.body);
    const h2 = $('.rd-head h2'); getSelection().selectAllChildren(h2); const page = copied(document, h2); getSelection().removeAllRanges();
    await receive('Garde texte riche', htmlMail('<p>Un passage <b>riche</b>.</p>')); await until(() => /riche/.test(shown()?.textContent || '')); const d2 = shown().ownerDocument; d2.getSelection().selectAllChildren(d2.body); const rich = copied(d2, d2.body);
    return { frame, page, rich };`);
  ok(r?.frame.own && /passage/.test(r.frame.text) && !r.frame.html && r.page.own && /Garde texte simple/.test(r.page.text), 'copier un texte simple, ou l’interface, n’emporte pas les couleurs de nuit', r);
  ok(r && !r.rich.own, '… mais un courriel mis en forme se copie tel qu’il est');

  r = await step('coller', `
    $('.compose-btn').click(); await until(() => $('.comp-editor'));
    await paste('<p style="color: rgb(232, 234, 240)">Pâle</p><p style="color: rgb(27, 30, 37); background-color: rgb(255, 255, 255)">Noir sur blanc</p><p><span style="color: rgb(200, 0, 0)">Rouge</span></p><p style="color: rgb(240, 240, 240); background-color: rgb(20, 30, 90)">Bandeau</p><p><font color="#eeeeee">Vieux pâle</font></p>');
    const of = (text) => [...$('.comp-editor').querySelectorAll('*')].reverse().find((e) => e.textContent.trim() === text), style = (text) => { let s = ''; for (let n = of(text); n && n !== $('.comp-editor'); n = n.parentElement) s += (n.getAttribute('style') || '') + (n.getAttribute('color') || ''); return s; };
    const out = Object.fromEntries(['Pâle', 'Noir sur blanc', 'Rouge', 'Bandeau', 'Vieux pâle'].map((x) => [x, style(x)])); out.lisible = Math.min(...['Pâle', 'Noir sur blanc', 'Vieux pâle'].map((x) => contrast(of(x)))); await shut(); return out;`);
  ok(r && !/color/.test(r['Pâle']) && !/color/.test(r['Noir sur blanc']) && !/#eee/.test(r['Vieux pâle']) && r.lisible > 4.5, 'texte pâle ou noir, collé : il prend la couleur du message', r);
  ok(/200, 0, 0/.test(r?.Rouge || '') && /20, 30, 90/.test(r.Bandeau) && /240, 240, 240/.test(r.Bandeau), '… une vraie couleur, ou un bandeau sombre, reste', r);

  r = await step('citer', `
    const out = {};
    for (const theme of ['dark', 'light']) {
      const ui = await module('ui.js'); ui.prefs.theme = theme; ui.applyPrefs();
      await receive('Garde citation ' + theme, htmlMail('<p style="color:black">Bonjour Camille,</p><p style="color:#1F497D">Voici le compte rendu.</p><p><a href="https://exemple.test" style="color:#0563C1">Le document</a></p><p style="color:windowtext">Cordialement</p><p>Sans couleur</p>'));
      $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor .harfang-cite p')); await wait(250);
      out[theme] = Math.min(...$$('.harfang-cite p, .harfang-cite a').map(contrast)); await shut();
      await receive('Garde nue ' + theme, htmlMail('<p>Sans aucune couleur</p>')); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor .harfang-cite p')); await wait(250);
      out[theme + ' nue'] = Math.min(...$$('.harfang-cite p').map(contrast)); out[theme + ' papier'] = getComputedStyle($('.harfang-cite')).backgroundColor; await shut();
    }
    const ui = await module('ui.js'); ui.prefs.theme = 'dark'; ui.applyPrefs(); return out;`);
  ok(r?.dark > 4.5 && r.light > 4.5 && r['dark nue'] > 4.5 && r['light nue'] > 4.5, 'texte cité lisible, en sombre comme en clair, même écrit en noir', r);
  ok(r?.['dark papier'] === 'rgba(0, 0, 0, 0)', '… sans papier blanc quand le courriel ne choisit pas ses couleurs', r);

  // ----- identités, deux onglets -----
  r = await step('identité', `
    const ui = await module('ui.js'); ui.prefs.signatures = { i1: 'Signature <b>UN</b>', i2: 'Signature DEUX' }; ui.savePrefs(); const pick = async (id) => { const s = $('.comp-from'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(150); return $('.comp-editor').textContent.replace(/\\s+/g, ' ').trim(); };
    $('.compose-btn').click(); await until(() => $('.comp-editor')); const out = { un: $('.comp-editor').textContent }; $('.comp-editor').focus(); getSelection().collapse($('.comp-editor').firstChild, 0); document.execCommand('insertText', false, 'Mon texte. ');
    out.deux = await pick('i2'); out.retour = await pick('i1');
    ui.prefs.signatures = { i2: 'Signature DEUX' }; out.aucune = await pick('i1'); await shut();
    await receive('Garde identité', htmlMail('<p>Question</p>')); ui.prefs.signatures = { i1: 'Signature UN', i2: 'Signature DEUX' }; $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor .harfang-cite')); await pick('i2');
    const all = $('.comp-editor').textContent; out.place = all.indexOf('Signature DEUX') < all.indexOf('Question') && !/Signature UN/.test(all);
    const sign = [...$('.comp-editor').querySelectorAll('div')].find((d) => /Signature DEUX/.test(d.textContent) && !d.closest('.harfang-cite')); sign.append(' retouchée'); await pick('i1'); out.main = /Signature DEUX retouchée/.test($('.comp-editor').textContent); await shut(); ui.prefs.signatures = {}; ui.savePrefs(); return out;`);
  ok(/Signature UN/.test(r?.un || '') && /Mon texte.*Signature DEUX/.test(r.deux) && !/UN/.test(r.deux) && /Mon texte.*Signature UN/.test(r.retour) && !/DEUX/.test(r.retour), 'changer d’identité change la signature, et rien d’autre', r);
  ok(r?.place && r.main, '… aussi dans une réponse ; une signature retouchée à la main reste', r);

  r = await step('signature à image', `
    const ui = await module('ui.js'), dot = (color) => { const c = document.createElement('canvas'); c.width = c.height = 60; const x = c.getContext('2d'); for (let i = 0; i < 400; i++) { x.fillStyle = i % 3 ? color : '#' + (i * 9973 % 4096).toString(16).padStart(3, '0'); x.fillRect(i * 7 % 60, i * 13 % 60, 5, 5); } return '<img src="' + c.toDataURL() + '" width="30" alt="logo">'; };
    ui.prefs.signatures = { i1: 'Camille ' + dot('#c00'), i2: 'Boutique ' + dot('#0c0') }; ui.savePrefs(); $('.compose-btn').click(); await until(() => $('.comp-editor img')); type($('.comp-subject'), 'Garde signature image'); await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await shut();
    byText('.nav [role=treeitem]', 'Brouillons').click(); (await until(() => row('Garde signature image'))).click(); const img = await until(() => $('.comp-editor img')); const src = img.getAttribute('src').slice(0, 9), s = $('.comp-from'); s.value = 'i2'; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(250);
    const out = { src, text: $('.comp-editor').textContent.trim(), images: $$('.comp-editor img').length }; await until(() => /enregistré/.test($('.comp-status').textContent), 9000); await shut(); ui.prefs.signatures = {}; ui.savePrefs(); byText('.nav [role=treeitem]', 'Boîte de réception').click(); await until(() => rows() > 3); return out;`);
  ok(r?.src === '/api/blob' && /Boutique/.test(r.text) && !/Camille/.test(r.text) && r.images === 1, '… et dans un brouillon rouvert, signature à image comprise', r);

  r = await step('deux onglets', `
    const ui = await module('ui.js'), other = JSON.parse(localStorage.getItem('harfang.prefs')); other.theme = 'light'; other.density = 'compact'; const text = JSON.stringify(other); localStorage.setItem('harfang.prefs', text); dispatchEvent(new StorageEvent('storage', { key: 'harfang.prefs', newValue: text })); await wait(200);
    const now = document.documentElement.dataset.theme; ui.prefs.preview = '2'; ui.savePrefs(); await wait(300); const kept = JSON.parse(localStorage.getItem('harfang.prefs')); ui.prefs.theme = 'dark'; ui.prefs.density = 'cozy'; ui.applyPrefs(); ui.savePrefs(); return { now, kept: kept.theme + ' ' + kept.density };`);
  ok(r?.now === 'light' && r.kept === 'light compact', 'deux onglets : un réglage d’affichage changé dans l’un tient dans l’autre', r);

  // ----- textes reçus -----
  r = await step('lignes coulantes', `
    const text = 'Une phrase assez longue, coupée par le logiciel qui l’a écrite, \\r\\nse lit d’un seul tenant.\\r\\n\\r\\n> Une citation elle aussi \\r\\n> coupée.\\r\\n>> Plus ancienne.\\r\\n-- \\r\\nLéa';
    await receive('Garde coulant', textMail(text, 'oui')); const flowed = await until(() => /écrite, se lit/.test(shown()?.textContent || '') && shown().textContent);
    await receive('Garde delsp', textMail('日本 \\r\\n語\\r\\n', 'delsp')); const delsp = await until(() => /日本語/.test(shown()?.textContent || ''));
    await receive('Garde fixe', textMail('Colonne A  \\r\\nColonne B\\r\\n')); await until(() => /Colonne/.test(shown()?.textContent || '')); const fixed = shown().textContent;
    await receive('Garde coulant bis', textMail(text, 'oui')); $('.msg-actions .ibtn[aria-label="Répondre"]').click(); await until(() => $('.comp-editor .harfang-cite')); const quoted = $('.harfang-cite').textContent; await shut();
    return { flowed, delsp: !!delsp, fixed, quoted };`);
  ok(/écrite, se lit d’un seul tenant\.\n\n> Une citation elle aussi coupée\.\n>> Plus ancienne\.\n-- \nLéa/.test((r?.flowed || '').replace(/\r/g, '')) && r.delsp, 'texte « coulant » : les lignes coupées sont recollées, citations et signature à part', r);
  ok(/Colonne A {2}\r?\nColonne B/.test(r?.fixed || '') && /écrite, se lit/.test(r.quoted), '… un autre texte garde ses lignes ; une réponse cite le texte recollé', r);

  // Safari n'exécute aucun écouteur dans le cadre d'un message : ces deux-là n'en ont pas besoin.
  r = await step('repli et ancres', `
    const ui = await module('ui.js'); ui.prefs.quotes = 'fold';
    await receive('Garde repli', htmlMail('<p>Réponse.</p><div style="display:inline-block">Encadré</div><blockquote type="cite" style="display:inline-block"><p>Ancien message, cité.</p></blockquote>')); await until(() => /cité/.test(shown()?.textContent || '')); const doc = shown().ownerDocument, q = doc.querySelector('blockquote'), shows = () => doc.defaultView.getComputedStyle(q).display;
    const out = { folded: shows(), small: $('.reader iframe.mailframe').offsetHeight }; doc.querySelector('label[for^=harfang-pli]').click(); await wait(350); out.open = shows(); out.tall = $('.reader iframe.mailframe').offsetHeight; doc.querySelector('label[for^=harfang-pli]').click(); await wait(200); out.again = shows(); ui.prefs.quotes = 'off';
    await receive('Garde ancre', htmlMail('<p><a href="#fin">Aller à la fin</a></p>' + '<p>Ligne.</p>'.repeat(120) + '<p id="fin">La fin</p>')); await until(() => /La fin/.test(shown()?.textContent || '')); await wait(300); const box = $('.rd-scroll'), a = shown().querySelector('a'); out.link = a.getAttribute('href') + ' ' + a.target; out.before = box.scrollTop; a.click(); await wait(500); out.after = box.scrollTop; out.still = /La fin/.test(shown()?.textContent || ''); return out;`);
  ok(r?.folded === 'none' && r.open === 'inline-block' && r.again === 'none' && r.tall > r.small, 'texte cité replié : « ••• » le montre et le cache, sans toucher à sa forme', r);
  ok(r?.link === 'about:srcdoc#fin _self' && r.before === 0 && r.after > 500 && r.still, 'un lien interne d’un message y mène', r);

  r = await step('conversation très longue', `
    clearToasts(); (await until(() => row('Très longue conversation'))).click(); await until(() => /520|100/.test($('.rd-head .pill')?.textContent || ''), 15000); await wait(300);
    return { title: $('.rd-head h2')?.textContent, shown: $$('.reader .msg').length, toast: toasts(), last: shown()?.textContent };`);
  ok(/Très longue/.test(r?.title || '') && r.shown === 100 && /très longue/.test(r.toast) && /Message 0/.test(r.last), 'une conversation de 520 messages s’ouvre, par ses plus récents', r);

  r = await step('noms de pièces', `
    const turn = String.fromCharCode(0x202e);
    await receive('Garde pièces', { ...textMail('x'), attachments: [{ blobId: await upload('message/rfc822'), name: null, type: 'message/rfc822' }, { blobId: await upload('image/png'), name: '', type: 'image/png' }, { blobId: await upload('application/octet-stream'), name: 'facture' + turn + 'fdp.exe', type: 'application/octet-stream' }, { blobId: await upload('application/x-inconnu'), name: null, type: 'application/x-inconnu' }] });
    await until(() => $$('.msg .att').length === 4); const names = $$('.msg .att a[download]').map((a) => a.getAttribute('download')), texts = $$('.msg .att-name').map((x) => x.textContent);
    const head = (await fetch('/api/blob/' + (await upload('text/plain')) + '/' + encodeURIComponent('a' + turn + 'txt.exe') + '?type=application/octet-stream&dl=1')).headers.get('content-disposition');
    $('.msg-actions .ibtn[aria-label="Transférer"]').click(); await until(() => $$('.comp-atts .att').length === 4); const sent = $$('.comp-atts .att-name').map((x) => x.textContent); await shut();
    return { names, texts, head, sent };`);
  ok(r?.names.join('|') === 'message joint.eml|pièce jointe.png|facturefdp.exe|pièce jointe' && r.texts.join() === r.names.join() && r.sent.join() === r.names.join(), 'pièces sans nom : un nom et l’extension de leur type, à la lecture comme au transfert', r);
  ok(/filename\*=UTF-8''atxt\.exe$/.test(r?.head || ''), 'un nom retourné par un caractère invisible est remis à l’endroit', r?.head);

  // ----- invitations -----
  r = await step('fuseaux', `
    const m = await module('calendar.js'), at = (body, tz = '') => { const e = m.parseIcs(ics(body, tz)); return e && e.startDate.toISOString().slice(5, 16); };
    return { hiver: at('DTSTART;TZID=W. Europe Standard Time:20261201T140000\\nDURATION:PT1H'), ete: at('DTSTART;TZID=W. Europe Standard Time:20260701T140000\\nDURATION:PT1H'), citation: at('DTSTART;TZID="(UTC-05:00) Eastern Time (US & Canada)":20261201T140000\\nDURATION:PT1H'),
      decrit: at('DTSTART;TZID=Berlin et environs:20260701T140000\\nDURATION:PT1H', BERLIN), decritHiver: at('DTSTART;TZID=Berlin et environs:20261201T140000\\nDURATION:PT1H', BERLIN), iana: at('DTSTART;TZID=Europe/Paris:20261201T140000\\nDURATION:PT1H'), utc: at('DTSTART:20261201T140000Z\\nDURATION:PT1H'), nuit: at('DTSTART;TZID=America/New_York:20270314T033000\\nDURATION:PT1H') };`);
  ok(r?.hiver === '12-01T13:00' && r.ete === '07-01T12:00' && r.citation === '12-01T19:00', 'invitation d’Outlook : ses noms de fuseaux sont compris, été comme hiver', r);
  ok(r?.decrit === '07-01T12:00' && r.decritHiver === '12-01T13:00' && r.iana === '12-01T13:00' && r.utc === '12-01T14:00' && r.nuit === '03-14T07:30', '… un fuseau décrit dans le fichier, une nuit de changement d’heure aussi', r);

  r = await step('invitation répétée', `
    const text = ics('DTSTART;TZID=Europe/Paris:20261201T140000\\nDTEND;TZID=Europe/Paris:20261201T150000\\nRRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=10;BYDAY=TU\\nEXDATE;TZID=Europe/Paris:20261215T140000');
    await invite('Garde répétée', text); const said = (await card())?.textContent; await accept(); const a = (await agenda()).filter((e) => e.title === 'Réunion'), one = { n: a.length, rule: a[0]?.recurrenceRules?.[0], over: a[0]?.recurrenceOverrides, people: !!a[0]?.participants, toast: toasts() }; await clear();
    // Un serveur qui ne connaît que l'autre forme de la norme, puis un qui n'en prend aucune.
    const refuse = (...keys) => { window.fetch = async (u, o) => { const hit = /CalendarEvent.set/.test(o?.body || '') && keys.find((k) => o.body.includes('"' + k + '"')); return hit ? new Response(JSON.stringify({ methodResponses: [['CalendarEvent/set', { accountId: 'a1', notCreated: { n: { type: 'invalidProperties', properties: [hit] } } }, 's']] }), { status: 200, headers: { 'Content-Type': 'application/json' } }) : net.real(u, o); }; };
    refuse('recurrenceRules'); await invite('Garde répétée 2', text); await card(); await accept(); const b = (await agenda()).find((e) => e.title === 'Réunion'), two = { rule: b?.recurrenceRule, toast: toasts() }; heal(); await clear();
    refuse('recurrenceRules', 'recurrenceRule'); await invite('Garde répétée 3', text); await card(); await accept(); const c = (await agenda()).find((e) => e.title === 'Réunion'), three = { start: c?.start, rule: !!(c?.recurrenceRule || c?.recurrenceRules), toast: toasts() }; heal(); await clear();
    return { said, one, two, three };`);
  ok(/Se répète : toutes les 2 semaines/.test(r?.said || '') && r.one.n === 1 && r.one.rule?.frequency === 'weekly' && r.one.rule.interval === 2 && r.one.rule.count === 10 && r.one.over?.['2026-12-15T14:00:00']?.excluded === true && !r.one.people, 'invitation répétée : on le dit, et elle est ajoutée avec ses dates', r);
  ok(r?.two.rule?.frequency === 'weekly' && /enregistré/.test(r.two.toast) && r.three.start === '2026-12-01T14:00:00' && !r.three.rule && /première date/.test(r.three.toast), '… quel que soit le serveur ; s’il n’en prend qu’une, on le dit', r);

  r = await step('invitation lue par le serveur', `
    const jmapMod = await module('jmap.js'), caps = ['core', 'mail', 'submission', 'contacts', 'calendars', 'calendars:parse', 'quota', 'sieve', 'vacationresponse'].map((x) => 'urn:ietf:params:jmap:' + x); jmapMod.setCaps(caps); let using = '';
    window.fetch = async (u, o) => { if (!/CalendarEvent.parse/.test(o?.body || '')) return net.real(u, o); using = o.body; const id = JSON.parse(o.body).methodCalls[0][1].blobIds[0]; return new Response(JSON.stringify({ methodResponses: [['CalendarEvent/parse', { accountId: 'a1', parsed: { [id]: [{ '@type': 'Event', uid: 'du-serveur', title: 'Réunion', start: '2026-12-01T14:00:00', timeZone: 'Europe/Paris', duration: 'PT1H', recurrenceRules: [{ '@type': 'RecurrenceRule', frequency: 'daily' }], participants: { p: { name: 'Léa' } }, alerts: { a: {} }, replyTo: { imip: 'mailto:lea@x.test' } }] } }, 'p']] }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
    await invite('Garde lue', ics('DTSTART;TZID=Europe/Paris:20261201T140000\\nDURATION:PT1H\\nRRULE:FREQ=DAILY')); await card(); await accept(); const e = (await agenda()).find((x) => x.title === 'Réunion'); heal(); await clear(); jmapMod.setCaps(caps.filter((c) => !/parse/.test(c)));
    return { using: /calendars:parse/.test(using), uid: e?.uid, rule: e?.recurrenceRules?.[0]?.frequency, extra: Object.keys(e || {}).filter((k) => ['participants', 'alerts', 'replyTo'].includes(k)), cal: Object.keys(e?.calendarIds || {}) };`);
  ok(r?.using && r.uid === 'du-serveur' && r.rule === 'daily' && !r.extra.length && r.cal.length === 1, 'un serveur qui sait lire l’invitation la lit lui-même ; invités et rappels n’y sont pas repris', r);

  // ----- agenda -----
  r = await step('journées entières', `
    const real = Date, freeze = (iso) => { const at = new real(iso + 'T12:00:00').getTime(); window.Date = class extends real { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } }; };
    const days = async (start, duration, month) => {
      const made = (await jm([['CalendarEvent/set', { accountId: 'a1', create: { n: { '@type': 'Event', calendarIds: { cal1: true }, title: 'Essai jour', start: start + 'T00:00:00', timeZone: null, showWithoutTime: true, duration } } }, 's']]))[0][1].created.n.id;
      freeze(month + '-10'); const m = await module('calendar.js'), host = document.createElement('div'); document.body.append(host); await m.mountCalendar(host, { accountId: () => 'a1', fail: (e) => { throw e; } }); await until(() => /Essai jour/.test(host.textContent));
      const n = [...host.querySelectorAll('.cal-day')].filter((d) => /Essai jour/.test(d.textContent)).length; [...host.querySelectorAll('.cal-ev')].find((x) => /Essai jour/.test(x.textContent)).click(); const d = await until(() => dlg()), ends = $$('input[type=date]', d).slice(0, 2).map((x) => x.value).join(' → ');
      await closeAll(); window.Date = real; host.remove(); await jm([['CalendarEvent/set', { accountId: 'a1', destroy: [made] }, 's']]); return n + ' : ' + ends; };
    return [await days('2027-03-14', 'P1D', '2027-03'), await days('2027-03-13', 'P3D', '2027-03'), await days('2026-11-01', 'P1D', '2026-11'), await days('2026-10-31', 'P3D', '2026-11')];`);
  ok(r?.join(' | ') === '1 : 2027-03-14 → 2027-03-14 | 3 : 2027-03-13 → 2027-03-15 | 1 : 2026-11-01 → 2026-11-01 | 2 : 2026-10-31 → 2026-11-02', 'journées entières au changement d’heure : ni un jour de trop, ni un de moins', r);

  // ----- contacts -----
  r = await step('gros carnet', `
    $$('.top .modules button, .nav button, .rail button').find((b) => b.getAttribute('aria-label') === 'Contacts' || b.title === 'Contacts' || b.textContent.trim() === 'Contacts').click(); await until(() => $$('.c-row').length > 1000, 12000); const n = $$('.c-row').length;
    const s = $('.mod-search input'), find = async (q) => { type(s, q); await wait(150); return $$('.c-row strong').map((x) => x.textContent); };
    const out = { n, accents: await find('lea fort'), phone: await find('418 555-0142'), org: await find('menuiserie') }; await find(''); return out;`);
  ok(r?.n === 1203, 'un carnet de 1 203 fiches s’ouvre en entier, page après page', r?.n);
  ok(r?.accents.join() === 'Léa Fortin' && r.phone.join() === 'Maude Gagnon' && r.org.join() === 'Olivier Roy', 'chercher un contact sans ses accents, par son numéro ou son entreprise', r);

  r = await step('import', `
    const vcf = ['BEGIN:VCARD', 'VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:L=C3=A9vesque;Ren=C3=A9;;M.', 'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Ren=C3=A9 L=C3=A9vesque', 'TEL;CELL:514 555-0100', 'EMAIL;INTERNET:rene@exemple.test', 'NOTE;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:Une note qui se poursuit=', ' plus loin', 'END:VCARD',
      'BEGIN:VCARD', 'VERSION:4.0', 'FN:Zoé Côté', 'TEL;VALUE=uri;TYPE="voice,cell":tel:+1-418-555-0199', 'EMAIL;TYPE=work:zoe@exemple.test', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:3.0', 'FN:Une équipe', 'X-ADDRESSBOOKSERVER-KIND:group', 'END:VCARD'].join('\\r\\n');
    const bring = async (text) => { clearToasts(); const d = new DataTransfer(); d.items.add(new File([text], 'carnet.vcf', { type: 'text/vcard' })); const i = $('.mod-bar input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return until(() => toasts(), 15000); };
    const first = await bring(vcf), second = await bring(vcf), third = await bring(Uint8Array.from('BEGIN:VCARD\\r\\nVERSION:2.1\\r\\nFN:Th\\u00e9r\\u00e8se D\\u00f4\\r\\nEND:VCARD\\r\\n', (c) => c.charCodeAt(0))); await until(() => $$('.c-row').length > 1000, 9000);
    const list = (await jm([['ContactCard/query', { accountId: 'a1', position: 1200 }, 'q'], ['ContactCard/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'ContactCard/query', path: '/ids' } }, 'c']]))[1][1].list.filter((c) => !/^Personne/.test(c.name.full));
    return { first, second, third, names: list.map((c) => c.name.full), rene: list.find((c) => /René/.test(c.name.full)), zoe: list.find((c) => /Zoé/.test(c.name.full)) };`);
  ok(/3 contacts importés/.test(r?.first || '') && /déjà dans votre carnet/.test(r.second) && /1 contact importé/.test(r.third) && r.names.filter((x) => /René|Zoé|Thérèse|équipe/.test(x)).join() === 'René Lévesque,Zoé Côté,Une équipe,Thérèse Dô', 'importer un carnet : accents lus, groupes gardés, rien en double la seconde fois', r);
  ok(r?.rene?.name.components?.map((x) => x.value).join() === 'M.,René,Lévesque' && r.rene.phones.p1.features?.mobile && r.rene.notes.n1.note === 'Une note qui se poursuit plus loin' && r.zoe?.phones.p1.number === '+1-418-555-0199' && r.zoe.emails.e1.contexts?.work, '… prénom, nom, usages et notes rangés à leur place', r);

  r = await step('suggestions', `
    $$('.top .modules button, .nav button, .rail button').find((b) => /Courriel/.test(b.getAttribute('aria-label') || b.title || b.textContent)).click(); await until(() => rows() > 3); $('.compose-btn').click(); await until(() => $('.comp-editor')); const i = $('.comp-fields .recips input'); await wait(200); const before = $('#harfang-contacts').childElementCount;
    i.focus(); i.value = 'personne 0007'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); const hit = [...$('#harfang-contacts').options].map((o) => o.value); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); await shut(); return { before, hit };`);
  ok(r?.hit.join() === 'Personne 0007 <personne7@exemple.test>' && r.before <= 400, 'les suggestions couvrent tout le carnet, pas seulement ses premières fiches', r);

  // ----- écrire : barré, surligné, tableau ; importance et accusé de lecture, gardés avec le brouillon -----
  r = await step('mise en forme', `
    $$('.top .modules button, .nav button, .rail button').find((b) => /Courriel/.test(b.getAttribute('aria-label') || b.title || b.textContent))?.click(); await until(() => rows() > 3);
    $('.compose-btn').click(); await until(() => $('.comp-editor'));
    const ed = $('.comp-editor'), tl = (name) => $$('.comp-tools .tool').find((b) => b.getAttribute('aria-label') === name), pickItem = (re) => until(() => $$('.menu .menu-item').find((b) => re.test(b.textContent)));
    const subject = $('.comp-subject'); subject.value = 'Mise en forme'; subject.dispatchEvent(new Event('input', { bubbles: true }));
    ed.focus(); getSelection().selectAllChildren(ed); getSelection().collapseToStart(); document.execCommand('insertText', false, 'Trois mots ici');
    getSelection().selectAllChildren(ed.firstElementChild || ed); tl('Barré').click();
    getSelection().selectAllChildren(ed.firstElementChild || ed); tl('Surligner').click(); (await pickItem(/Jaune/)).click();
    getSelection().selectAllChildren(ed); getSelection().collapseToEnd();
    tl('Insérer un tableau').click(); (await pickItem(/^2 × 2$/)).click();
    const inCell = !!getSelection().anchorNode && !!(getSelection().anchorNode.nodeType === 1 ? getSelection().anchorNode : getSelection().anchorNode.parentElement).closest('td');
    const tabKey = () => ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    document.execCommand('insertText', false, 'A1'); tabKey(); document.execCommand('insertText', false, 'B1'); tabKey(); tabKey(); tabKey(); document.execCommand('insertText', false, 'A3');
    $('.comp-opts').click(); (await pickItem(/Importance haute/)).click();
    $('.comp-status').textContent = '';
    $('.comp-opts').click(); (await pickItem(/accusé de lecture/)).click();
    const chips = $$('.comp-flags .comp-flag').map((c) => c.textContent);
    await until(() => /enregistré/.test($('.comp-status').textContent), 9000);
    const q = await jm([['Email/query', { accountId: 'a1', filter: { inMailbox: 'm-drafts' }, limit: 50 }, 'q'], ['Email/get', { accountId: 'a1', '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' },
      properties: ['subject', 'header:Importance:asText', 'header:X-Priority:asText', 'header:Disposition-Notification-To:asAddresses', 'bodyValues', 'htmlBody'], fetchHTMLBodyValues: true }, 'g']]);
    const d = q[1][1].list.find((m) => m.subject === 'Mise en forme'), html = Object.values(d?.bodyValues || {}).map((v) => v.value).join('');
    await shut();
    $$('.folder').find((f) => /Brouillons/.test(f.querySelector('.folder-name')?.textContent || '')).click();
    (await until(() => row('Mise en forme'), 9000)).click(); await until(() => $('.comp-editor') && $('.comp-subject')?.value === 'Mise en forme', 9000); await wait(300);
    const again = $$('.comp-flags .comp-flag').map((c) => c.textContent);
    await shut();
    return { chips, again, inCell, imp: d?.['header:Importance:asText'], pri: d?.['header:X-Priority:asText'], dnt: d?.['header:Disposition-Notification-To:asAddresses'], html,
      cells: [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('td')].map((c) => c.textContent) };`);
  ok(r?.inCell && /<strike\b|line-through/.test(r.html) && /background-color:\s*rgb\(255, 241, 118\)|background-color:\s*#fff176/i.test(r.html) && /border-collapse:\s*collapse/.test(r.html) && r.cells.join() === 'A1,B1,,,A3,',
    'barré, surligné et tableau (Tab passe d’une case à l’autre, et ajoute une ligne après la dernière) partent avec le message', r && { ...r, html: r.html.slice(0, 900) });
  ok(r?.chips.join() === 'Importance haute,Accusé de lecture demandé' && r.imp === 'high' && r.pri === '1 (Highest)' && r.dnt?.[0]?.email === 'demo@exemple.test' && r.again.join() === r.chips.join(),
    'importance haute et accusé de lecture : dans les en-têtes du brouillon, et retrouvés en le rouvrant', r && { chips: r.chips, again: r.again, imp: r.imp, pri: r.pri, dnt: r.dnt });

  // ----- anglais -----
  r = await step('anglais', `
    const ui = await module('ui.js'), was = ui.prefs.lang; ui.prefs.lang = 'en'; const out = ['Recherche impossible : recherche refusée par le serveur', 'Suppression refusée (403)', 'Réglages trop volumineux', 'Référence introuvable', 'Serveur de courriel injoignable : délai dépassé', 'Serveur de courriel injoignable : ECONNREFUSED'].map((x) => ui.t(x)); ui.prefs.lang = was; return out;`);
  ok(r?.join(' | ') === 'Search failed: search refused by the server | Deletion refused (403) | Settings too large | Reference not found | Mail server unreachable: timed out | Mail server unreachable: ECONNREFUSED', 'en anglais, les refus du serveur sont traduits jusqu’au bout', r);
} catch (e) { crash(e); }

await finish();

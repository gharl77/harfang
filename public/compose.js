// Rédaction : nouveau message, réponse, transfert, reprise d'un brouillon.
import { h, icon, ibtn, t, toast, menu, dialog, confirmDialog, promptDialog, prefs, savePrefs, who, fullDate, fmtSize, escapeHtml, debounce, lang, signatureFor, fontCss, undoLabel } from './ui.js';
import { bind, upload, blobUrl, mailPath, BLOB_PATH } from './jmap.js';
import { bodyOf, sanitize } from './mailview.js';
import { richTools } from './richtext.js';


// Découpe une liste d'adresses. Une virgule entre guillemets, ou dans un nom (« Tremblay, Marie <m@…> »), ne
// sépare pas deux destinataires.
export function parseAddrs(str) {
  const parts = [];
  let cur = '', quoted = false, angle = false;
  for (const ch of String(str)) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '<') angle = true;
    if (!quoted && ch === '>') angle = false;
    if (!quoted && !angle && (ch === ',' || ch === ';' || ch === '\n')) { parts.push([cur, ch]); cur = ''; } else cur += ch;
  }
  parts.push([cur, '']);
  const ok = [], bad = [];
  let held = '';
  for (const [raw, sep] of parts) {
    const s = raw.trim();
    if (!s) continue;
    // Des mots suivis d'une virgule : sans doute le début d'un nom. La suite dira s'il mène à une adresse.
    if (sep === ',' && !/[@<>"]/.test(s)) { held = held ? `${held}, ${s}` : s; continue; }
    const m = s.match(/^"?([^"<]*?)"?\s*<\s*([^<>\s]+@[^<>\s]+\.[^<>\s]+)\s*>$/);
    if (m) { ok.push({ name: [held, m[1].trim()].filter(Boolean).join(', '), email: m[2] }); held = ''; continue; }
    const bare = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s);
    if (held && bare) { bad.push(held); held = ''; }
    if (bare) ok.push({ name: '', email: s });
    else { bad.push(held ? `${held}, ${s}` : s); held = ''; }
  }
  if (held) bad.push(held);
  return { ok, bad };
}
const addr = (a) => (a.name ? { name: a.name, email: a.email } : { email: a.email });
const fmtAddr = (a) => (a.name ? `${/[",;<>@]/.test(a.name) ? `"${a.name.replace(/"/g, '')}"` : a.name} <${a.email}>` : a.email);
// Une adresse mal encodée dans un lien « mailto: » ne doit pas faire échouer le clic.
const decode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, '%2B')); } catch { return s; } };
// Un lien « mailto: » complet : destinataires, copies, objet et texte.
export function parseMailto(href) {
  const [to, query = ''] = String(href).replace(/^mailto:/i, '').split('?');
  const out = { to: parseAddrs(decode(to)).ok, cc: [], bcc: [], subject: '', body: '' };
  for (const pair of query.split('&')) {
    const i = pair.indexOf('='), key = pair.slice(0, i).toLowerCase(), val = i > 0 ? decode(pair.slice(i + 1)) : '';
    if (!val) continue;
    if (key === 'to' || key === 'cc' || key === 'bcc') out[key].push(...parseAddrs(val).ok);
    else if (key === 'subject') out.subject = val.replace(/[\r\n]+/g, ' ');
    else if (key === 'body') out.body = escapeHtml(val).replace(/\r?\n/g, '<br>');
  }
  return out;
}
const fmtList = (l) => (l || []).map(fmtAddr).join('; ');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ctx : { host, accountId(), identities(), role(nom), contacts(), remember(adresses), imagesAllowed(message), opened(), closed(), sent() }
export function createComposer(ctx) {
  let c = null;

  const myEmails = () => new Set(ctx.identities().map((i) => i.email.toLowerCase()));
  const prefix = (kind, subject) => {
    const s = (subject || '').trim();
    const p = kind === 'fw' ? (lang() === 'fr' ? 'TR' : 'FW') : 'RE';
    const re = kind === 'fw' ? /^(tr|fw|fwd)\s*:/i : /^re\s*:/i;
    return re.test(s) ? s : `${p}: ${s}`;
  };
  function signatureHtml(identityId) {
    const s = sanitize(signatureFor(identityId));
    return s ? `<div><br></div><div>-- <br>${s}</div>` : '';
  }
  function quoteHtml(e, identityId) {
    const line = (label, v) => (v ? `<b>${escapeHtml(label)}</b> ${escapeHtml(v)}<br>` : '');
    return `<div><br></div>${signatureHtml(identityId)}<div><br></div><hr style="border:none;border-top:1px solid #c8ccd6">`
      + `<div>${line(t('De :'), fmtList(e.from))}${line(t('Envoyé :'), fullDate(e.receivedAt))}${line(t('À :'), fmtList(e.to))}${line(t('Cc :'), fmtList(e.cc))}${line(t('Objet :'), e.subject)}</div><div><br></div>`
      + `<div class="harfang-cite">${sanitize(bodyOf(e).html, { images: ctx.imagesAllowed?.(e) ? 'show' : 'hold' })}</div>`;
  }

  // Renvoie false si le message en cours n'a pas pu être mis à l'abri : il reste alors à l'écran.
  async function open({ mode = 'new', email = null, to = [], cc = [], bcc = [], subject = '', body = '', atts = [], draftId = null } = {}) {
    if (c && !(await close())) return false;
    const ids = ctx.identities();
    const me = myEmails();
    // « run » et « acc » : le compte où ce message est rédigé ; tout ce qui le concerne y reste.
    c = { mode, orig: email, draftId, identityId: ids[0]?.id, to: [...to], cc: [...cc], bcc: [...bcc], atts: [...atts], subject, html: '', dirty: false, busy: false, refs: null, run: bind(), acc: ctx.accountId() };
    if (mode === 'draft') {
      Object.assign(c, { draftId: email.id, to: [...(email.to || [])], cc: [...(email.cc || [])], bcc: [...(email.bcc || [])], subject: email.subject || '', html: sanitize(bodyOf(email).html, { images: 'hold' }), orig: null });
      c.atts = (email.attachments || []).filter((a) => !bodyOf(email).used.has(a.blobId)).map((a) => ({ blobId: a.blobId, name: a.name, type: a.type, size: a.size }));
      if (email.inReplyTo) c.refs = { inReplyTo: email.inReplyTo, references: email.references || email.inReplyTo };
      const from = email.from?.[0]?.email?.toLowerCase();
      c.identityId = ids.find((i) => i.email.toLowerCase() === from)?.id || c.identityId;
    } else if (mode === 'new') {
      // Texte repris d'un autre compte : il arrive sans son ancienne signature, on met celle de ce compte.
      c.html = body ? sanitize(body, { images: 'hold' }) + signatureHtml(c.identityId) : signatureHtml(c.identityId);
    } else {
      const fw = mode === 'forward';
      c.subject = prefix(fw ? 'fw' : 're', email.subject);
      if (fw) {
        c.atts = (email.attachments || []).filter((a) => !bodyOf(email).used.has(a.blobId)).map((a) => ({ blobId: a.blobId, name: a.name, type: a.type, size: a.size }));
      } else {
        const sender = email.replyTo?.length ? email.replyTo : (email.from || []);
        const iSent = (email.from || []).some((a) => me.has(a.email.toLowerCase()));
        c.to = iSent ? [...(email.to || [])] : [...sender];
        if (mode === 'replyAll') {
          const seen = new Set(c.to.map((a) => a.email.toLowerCase()));
          const rest = (l) => (l || []).filter((a) => !me.has(a.email.toLowerCase()) && !seen.has(a.email.toLowerCase()) && seen.add(a.email.toLowerCase()));
          if (!iSent) c.to.push(...rest(email.to));
          c.cc = rest(email.cc);
        }
        if (email.messageId?.length) c.refs = { inReplyTo: email.messageId, references: [...(email.references || []), ...email.messageId] };
        // Répondre depuis l'adresse qui a reçu le message, quand on en a plusieurs.
        const mine = [...(email.to || []), ...(email.cc || [])].find((a) => me.has(a.email.toLowerCase()));
        c.identityId = ids.find((i) => i.email.toLowerCase() === mine?.email.toLowerCase())?.id || c.identityId;
      }
      c.html = quoteHtml(email, c.identityId);
    }
    render();
    ctx.opened();
    return true;
  }

  const touch = () => { if (c) { c.dirty = true; autosave(); } };
  // Réseau coupé : on réessaie de temps en temps, sans attendre la prochaine frappe.
  const autosave = debounce(() => save().catch(() => retry()), 2500);
  const retry = debounce(() => { if (c?.dirty) autosave(); }, 8000);
  const setStatus = (s) => { if (c?.statusEl) c.statusEl.textContent = s; };
  // La page passe à l'arrière-plan : sur un téléphone, elle peut ne jamais revenir. On enregistre tout de suite,
  // sans attendre la pause habituelle.
  document.addEventListener('visibilitychange', async () => {
    const cur = c;
    if (!document.hidden || !cur) return;
    while (cur.busy) await pause(50);
    if (c === cur && cur.dirty && !cur.sending) save(false, cur, true).catch(() => retry());
  });

  function recipField(label, arr) {
    const input = h('input', { type: 'text', list: 'harfang-contacts', 'aria-label': label, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none' });
    const box = h('div.recips', { onclick: (e) => { if (e.target === box) input.focus(); } }, input);
    const paint = () => {
      box.querySelectorAll('.chip').forEach((n) => n.remove());
      input.before(...arr.map((a, i) => h('span.chip', { title: a.email }, h('span', who(a)),
        h('button', { type: 'button', 'aria-label': t('Retirer {0}', who(a)), onclick: () => { arr.splice(i, 1); paint(); touch(); input.focus(); } }, icon('x', 12)))));
    };
    const commit = () => {
      const { ok, bad } = parseAddrs(input.value);
      if (ok.length) { arr.push(...ok); paint(); touch(); }
      input.value = bad.join('; ');
      input.classList.toggle('is-bad', bad.length > 0);
      return bad.length === 0;
    };
    // Une virgule ne valide que ce qui est déjà une adresse : elle peut aussi séparer un nom d'un prénom.
    const whole = () => { const { ok, bad } = parseAddrs(input.value); return ok.length > 0 && !bad.length; };
    input.addEventListener('keydown', (e) => {
      if (((e.key === 'Enter' || e.key === ';') && input.value.trim()) || (e.key === ',' && whole())) { e.preventDefault(); commit(); }
      else if (e.key === 'Enter') e.preventDefault();
      else if (e.key === 'Backspace' && !input.value && arr.length) { arr.pop(); paint(); touch(); }
    });
    input.addEventListener('input', () => { input.classList.remove('is-bad'); if (/<[^<>\s]+@[^<>\s]+>\s*$/.test(input.value) || (/[,;]\s*$/.test(input.value) && whole())) commit(); });
    input.addEventListener('blur', commit);
    input.addEventListener('paste', () => setTimeout(commit));
    paint();
    return { box, input, commit };
  }

  function render() {
    const ids = ctx.identities();
    const fields = { to: recipField(t('À'), c.to), cc: recipField(t('Cc'), c.cc), bcc: recipField(t('Cci'), c.bcc) };
    c.fields = fields;
    const subject = h('input.comp-subject', { type: 'text', placeholder: t('Ajouter un objet'), 'aria-label': t('Objet'), value: c.subject, maxlength: '400',
      oninput: () => { c.subject = subject.value; touch(); } });
    const editor = h('div.comp-editor', { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Corps du message'), spellcheck: 'true', html: c.html,
      oninput: touch,
      onkeydown: (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); } },
      onpaste: (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); placeFiles(f); } },
      ondrop: (e) => { const f = [...(e.dataTransfer?.files || [])]; if (f.some(isImage)) { e.preventDefault(); e.stopPropagation(); editor.focus(); placeFiles(f); } } });
    c.editor = editor;
    editor.style.cssText = fontCss();
    const tplMenu = (e) => menu(e.currentTarget, [
      ...prefs.templates.map((tp) => ({ label: tp.name, icon: 'template', fn: () => { editor.focus(); document.execCommand('insertHTML', false, sanitize(tp.html)); touch(); } })),
      prefs.templates.length ? '-' : null,
      { label: t('Enregistrer comme modèle…'), icon: 'plus', fn: async () => {
        const name = await promptDialog(t('Nouveau modèle'), t('Nom du modèle'));
        if (!name) return;
        prefs.templates = [...prefs.templates.filter((x) => x.name !== name), { name, html: sanitize(editor.innerHTML) }];
        savePrefs(); toast(t('Modèle « {0} » enregistré', name));
      } },
    ]);
    const fileInput = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { addFiles([...fileInput.files]); fileInput.value = ''; } });
    const row = (label, f, key, extra) => h('div.comp-row', { hidden: key !== 'to' && !c[key].length, 'data-row': key }, h('span.comp-label', label), f.box, extra);
    const reveal = (key) => h('button.linkbtn', { type: 'button', onclick: (e) => { el.querySelector(`[data-row=${key}]`).hidden = false; fields[key].input.focus(); e.currentTarget.remove(); } }, key === 'cc' ? t('Cc') : t('Cci'));
    c.statusEl = h('span.comp-status', { role: 'status' });
    c.attsEl = h('div.atts.comp-atts');
    c.sendBtn = h('button.btn.primary', { type: 'button', onclick: send }, icon('send', 16), h('span', t('Envoyer')));
    const el = h('section.composer', { 'aria-label': t('Nouveau message'),
      ondragover: (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); el.classList.add('is-drop'); } },
      ondragleave: (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('is-drop'); },
      ondrop: (e) => { el.classList.remove('is-drop'); if (e.dataTransfer?.files?.length) { e.preventDefault(); addFiles([...e.dataTransfer.files]); } } },
      h('div.comp-bar',
        ibtn('back', t('Fermer et garder le brouillon'), () => close(), { class: 'only-mobile' }),
        c.sendBtn,
        ctx.maxDelay?.() > 0 && ibtn('clock', t('Envoyer plus tard'), (e) => later(e.currentTarget)),
        h('button.btn', { type: 'button', title: t('Joindre'), 'aria-label': t('Joindre'), onclick: () => fileInput.click() }, icon('clip', 16), h('span', t('Joindre'))), fileInput,
        c.statusEl,
        ibtn('trash', t('Supprimer le brouillon'), () => discard()),
        ibtn('x', t('Fermer et garder le brouillon'), () => close(), { class: 'not-mobile' })),
      h('div.comp-fields',
        ctx.fromAccounts?.(c),
        ids.length > 1 && h('div.comp-row', h('span.comp-label', t('De')),
          h('select.comp-from', { 'aria-label': t('De'), onchange: (e) => { c.identityId = e.target.value; touch(); } },
            ids.map((i) => h('option', { value: i.id, selected: i.id === c.identityId }, fmtAddr(i))))),
        row(t('À'), fields.to, 'to', h('span.comp-more', !c.cc.length && reveal('cc'), !c.bcc.length && reveal('bcc'))),
        row(t('Cc'), fields.cc, 'cc'), row(t('Cci'), fields.bcc, 'bcc'),
        h('div.comp-row', subject)),
      h('div.comp-tools', { role: 'toolbar', 'aria-label': t('Mise en forme') }, richTools(editor, touch), h('span.tool-sep'),
        h('button.tool.tool-wide', { type: 'button', onclick: tplMenu }, icon('template', 16), h('span', t('Modèles')))),
      editor, c.attsEl,
      h('datalist', { id: 'harfang-contacts' }, ctx.contacts().slice(0, 400).map((a) => h('option', { value: fmtAddr(a) }))));
    ctx.host.replaceChildren(el);
    paintAtts();
    // Un message cité plus large que l'écran d'un téléphone est réduit pour tenir, comme à la lecture. La réduction
    // est une mesure du cadre de rédaction : le message envoyé n'en garde rien.
    const fitCite = () => {
      const q = editor.querySelector('.harfang-cite');
      if (!q) return;
      editor.style.setProperty('--cite', '1');
      const room = q.clientWidth, need = q.scrollWidth;
      if (innerWidth <= 860 && need > room + 4) editor.style.setProperty('--cite', String(Math.max(.4, room / need).toFixed(3)));
    };
    new ResizeObserver(fitCite).observe(editor);
    (c.mode === 'new' || c.mode === 'forward' ? fields.to.input : editor).focus();
    if (c.mode === 'reply' || c.mode === 'replyAll') { const sel = getSelection(); sel.collapse(editor, 0); }
  }


  // Une image collée ou déposée dans le texte y reste (image « en ligne ») ; le reste devient pièce jointe.
  const isImage = (f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.type);
  function placeFiles(files) {
    const cur = c;
    addFiles(files.filter((f) => !isImage(f)));
    for (const file of files.filter(isImage)) {
      if (file.size > ctx.maxUpload()) { toast(t('« {0} » dépasse la taille permise ({1}).', file.name, fmtSize(ctx.maxUpload())), { error: true }); continue; }
      setStatus(t('envoi…'));
      upload(file).then((r) => {
        if (c !== cur) return;
        cur.editor.focus();
        document.execCommand('insertHTML', false, `<img src="${escapeHtml(blobUrl(r.blobId, file.name || 'image', file.type))}" alt="" style="max-width:100%">`);
        setStatus(''); touch();
      }).catch((e) => { setStatus(''); toast(t('Échec de l’envoi de « {0} » : {1}', file.name, t(e.message)), { error: true }); });
    }
  }
  // Les images du texte partent avec le message : elles deviennent des pièces « en ligne » référencées par cid.
  function inlineImages(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const parts = [];
    // Les images externes du message cité, gardées sans être chargées, retrouvent leur adresse.
    for (const img of doc.querySelectorAll('img[data-harfang-src]')) {
      const src = img.getAttribute('data-harfang-src');
      img.removeAttribute('data-harfang-src');
      if (/^https?:\/\//i.test(src)) img.setAttribute('src', src); else img.remove();
    }
    [...doc.querySelectorAll('img[src^="/api/"]')].filter((img) => BLOB_PATH.test(img.getAttribute('src'))).forEach((img, i) => {
      const u = new URL(img.getAttribute('src'), location.origin);
      const [blobId, name = 'image'] = u.pathname.replace(BLOB_PATH, '').split('/').map(decodeURIComponent);
      const cid = `img${i + 1}.${Date.now().toString(36)}@harfang`;
      parts.push({ blobId, name, type: u.searchParams.get('type') || 'image/png', cid, disposition: 'inline' });
      img.setAttribute('src', 'cid:' + cid);
    });
    return { html: doc.body.innerHTML, parts };
  }
  function paintAtts() {
    if (!c) return;
    c.attsEl.replaceChildren(...c.atts.map((a) => h('div.att', { class: a.pending ? 'is-pending' : '' },
      icon(a.type?.startsWith('image/') ? 'image' : 'draft', 16), h('span.att-name', a.name || t('pièce jointe')),
      h('span.muted', a.pending ? t('envoi…') : fmtSize(a.size || 0)),
      ibtn('x', t('Retirer {0}', a.name), () => { c.atts.splice(c.atts.indexOf(a), 1); paintAtts(); touch(); }))));
  }
  async function addFiles(files) {
    const cur = c;
    await Promise.all(files.map(async (file) => {
      if (file.size > ctx.maxUpload()) return toast(t('« {0} » dépasse la taille permise ({1}).', file.name, fmtSize(ctx.maxUpload())), { error: true });
      const a = { name: file.name, type: file.type || 'application/octet-stream', size: file.size, pending: true };
      cur.atts.push(a); paintAtts();
      try {
        const r = await upload(file);
        a.blobId = r.blobId; a.pending = false;
        if (c === cur) touch();
      } catch (e) {
        cur.atts.splice(cur.atts.indexOf(a), 1);
        toast(t('Échec de l’envoi de « {0} » : {1}', file.name, t(e.message)), { error: true });
      }
      if (c === cur) paintAtts();
    }));
  }

  function emailObject(cur, boxId) {
    const ident = ctx.identities().find((i) => i.id === cur.identityId) || ctx.identities()[0];
    const { html, parts } = inlineImages(cur.editor.innerHTML);
    const files = [...parts, ...cur.atts.filter((a) => a.blobId).map((a) => ({ blobId: a.blobId, name: a.name, type: a.type, disposition: 'attachment' }))];
    return {
      mailboxIds: { [boxId]: true }, keywords: { $draft: true, $seen: true },
      // Ni valeur nulle ni liste vide : certains serveurs les refusent à la création.
      from: [addr({ name: ident.name, email: ident.email })],
      ...(cur.to.length ? { to: cur.to.map(addr) } : {}), ...(cur.cc.length ? { cc: cur.cc.map(addr) } : {}), ...(cur.bcc.length ? { bcc: cur.bcc.map(addr) } : {}),
      subject: cur.subject, ...(cur.refs || {}),
      bodyValues: { t: { value: cur.editor.innerText }, h: { value: `<div style='${fontCss()}'>${html}</div>` } },
      textBody: [{ partId: 't', type: 'text/plain' }], htmlBody: [{ partId: 'h', type: 'text/html' }],
      ...(files.length ? { attachments: files } : {}),
    };
  }
  const draftBox = () => ctx.role('drafts') || ctx.role('sent') || ctx.role('inbox');

  async function save(force = false, cur = c, keep = false) {
    if (!cur || cur.busy || (!cur.dirty && !force)) return;
    cur.busy = true; cur.dirty = false;
    try {
      cur.box ||= draftBox().id;
      // L'ancienne version est retirée à part : si elle a déjà disparu (supprimée d'un autre appareil), ce n'est
      // pas un échec, et surtout pas une raison d'en créer une nouvelle à chaque essai.
      const r = await cur.run([['Email/set', { accountId: cur.acc, create: { d: emailObject(cur, cur.box) } }, 's'],
        ...(cur.draftId ? [['Email/set', { accountId: cur.acc, destroy: [cur.draftId] }, 'x']] : [])], [], { soft: ['x'], keep });
      cur.draftId = r.s.created.d.id;
      if (c === cur) setStatus(t('Brouillon enregistré à {0}', new Date().toLocaleTimeString(lang() === 'fr' ? 'fr-CA' : 'en-CA', { hour: '2-digit', minute: '2-digit' })));
    } catch (e) {
      cur.dirty = true;
      if (c === cur) setStatus(t('Brouillon non enregistré'));
      throw e;
    } finally {
      cur.busy = false;
    }
  }

  // Envoi différé : le serveur de courriel garde le message et l'envoie à l'heure dite, Harfang fermé ou non.
  function later(anchor) {
    const at = (d, h) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x; };
    const monday = ((8 - new Date().getDay()) % 7) || 7;
    const label = (d) => new Intl.DateTimeFormat(lang() === 'fr' ? 'fr-CA' : 'en-CA', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(d);
    const pick = async () => {
      const input = h('input.field', { type: 'datetime-local', required: true, min: new Date(Date.now() - new Date().getTimezoneOffset() * 60e3 + 5 * 60e3).toISOString().slice(0, 16) });
      if (!(await dialog({ title: t('Envoyer plus tard'), ok: t('Programmer l’envoi'), body: h('label.stack', h('span', t('Date et heure de l’envoi')), input) })) || !input.value) return;
      send(new Date(input.value));
    };
    menu(anchor, [
      { label: t('Dans une heure'), fn: () => send(new Date(Date.now() + 3600e3)) },
      { label: t('Demain matin — {0}', label(at(1, 8))), fn: () => send(at(1, 8)) },
      monday > 1 && { label: t('Lundi matin — {0}', label(at(monday, 8))), fn: () => send(at(monday, 8)) },
      '-',
      { label: t('Choisir la date et l’heure…'), fn: pick },
    ].filter(Boolean));
  }
  // Envois retenus par le délai d'annulation. Avant de changer de compte de courriel, ils partent tout de
  // suite : après, l'appel viserait le mauvais compte.
  const waiting = new Set();
  const flush = async () => (await Promise.all([...waiting].map((fire) => fire()))).every(Boolean);
  // Envoie ; renvoie false si le message est parti sans pouvoir être classé dans les éléments envoyés.
  async function submit(cur, args) {
    let filed = true;
    try { await cur.run([['EmailSubmission/set', args, 'x']]); } catch (e) { if (e.jmap?.method !== 'Email/set') throw e; filed = false; }
    // Marquer l'original comme répondu est un plus : s'il a disparu entre-temps, l'envoi reste un succès.
    if (cur.orig && cur.mode !== 'draft') cur.run([['Email/set', { accountId: cur.acc, update: { [cur.orig.id]: { [cur.mode === 'forward' ? 'keywords/$forwarded' : 'keywords/$answered']: true } } }, 'k']], [], { soft: ['k'] }).catch(() => {});
    ctx.remember([...cur.to, ...cur.cc, ...cur.bcc]);
    return filed;
  }
  const sentLabel = (filed) => (filed ? t('Message envoyé') : t('Message envoyé, mais il n’a pas pu être classé dans les éléments envoyés.'));
  async function send(holdUntil = null) {
    const cur = c;
    if (!(holdUntil instanceof Date)) holdUntil = null; // appelé aussi par un clic ou un raccourci clavier
    if (!cur || cur.sending) return;
    if (holdUntil && !(holdUntil.getTime() > Date.now() + 60e3 && holdUntil.getTime() < Date.now() + ctx.maxDelay() * 1000)) return toast(t('Cette date est trop proche ou trop lointaine pour un envoi différé.'), { error: true });
    const okAll = [cur.fields.to, cur.fields.cc, cur.fields.bcc].map((f) => f.commit()).every(Boolean);
    if (!okAll) return toast(t('Une adresse est invalide. Corrigez-la avant d’envoyer.'), { error: true });
    if (!cur.to.length && !cur.cc.length && !cur.bcc.length) { cur.fields.to.input.focus(); return toast(t('Ajoutez au moins un destinataire.'), { error: true }); }
    if (cur.atts.some((a) => a.pending)) return toast(t('Attendez la fin de l’envoi des pièces jointes.'));
    if (!cur.subject.trim() && !(await confirmDialog(t('Envoyer sans objet ?'), t('Ce message n’a pas d’objet.'), t('Envoyer quand même'), false))) return;
    cur.sending = true; cur.sendBtn.disabled = true; setStatus(t('Envoi…'));
    try {
      while (cur.busy) await pause(100);
      await save(true, cur);
      if (!cur.identityId) cur.identityId = await ctx.ensureIdentity();
      if (!cur.identityId) throw new Error('Aucune identité d’envoi n’existe sur le serveur pour ce compte.');
      const sent = ctx.role('sent');
      const args = { accountId: cur.acc, create: { sub: { identityId: cur.identityId, emailId: cur.draftId } } };
      // Après l'envoi : le message quitte les brouillons pour les éléments envoyés. On remplace
      // les propriétés en entier plutôt que de les retoucher, ce que tous les serveurs acceptent.
      if (sent) args.onSuccessUpdateEmail = { '#sub': { mailboxIds: { [sent.id]: true }, keywords: { $seen: true } } };
      else args.onSuccessDestroyEmail = ['#sub'];
      if (holdUntil) {
        const ident = ctx.identities().find((i) => i.id === cur.identityId) || ctx.identities()[0];
        args.create.sub.envelope = { mailFrom: { email: ident.email, parameters: { HOLDUNTIL: holdUntil.toISOString().slice(0, 19) + 'Z' } }, rcptTo: [...cur.to, ...cur.cc, ...cur.bcc].map((a) => ({ email: a.email, parameters: null })) };
      }
      const delay = holdUntil ? 0 : Number(prefs.undoSend) || 0;
      if (!delay) {
        const filed = await submit(cur, args);
        if (c === cur) { c = null; ctx.closed(); }
        toast(holdUntil ? t('Envoi programmé : {0}', fullDate(holdUntil.toISOString())) : sentLabel(filed));
        ctx.sent();
      } else {
        // Annuler l'envoi : le message attend dans les brouillons ; il part à la fin du délai.
        if (c === cur) { c = null; ctx.closed(); }
        ctx.sent();
        let settled = false;
        const fire = async () => {
          if (settled) return true;
          settled = true; clearTimeout(timer); waiting.delete(fire);
          let gone = true;
          try { toast(sentLabel(await submit(cur, args))); }
          catch (e) { gone = false; toast(t('Envoi impossible : {0}', t(e.message)) + ' ' + t('Le message est resté dans les brouillons.'), { error: true }); }
          ctx.sent();
          return gone;
        };
        const timer = setTimeout(fire, delay * 1000);
        waiting.add(fire);
        toast(t('Envoi dans {0} secondes…', delay), { timeout: delay * 1000, action: { label: undoLabel(), fn: () => { if (settled) return; settled = true; clearTimeout(timer); waiting.delete(fire); ctx.reopenDraft(cur.draftId); } } });
      }
    } catch (e) {
      cur.sending = false; cur.sendBtn.disabled = false;
      if (c === cur) setStatus('');
      toast(t('Envoi impossible : {0}', t(e.message)), { error: true });
    }
  }

  async function discard(quiet = false) {
    const cur = c;
    if (!cur) return;
    const trash = ctx.role('trash');
    if (!quiet && (cur.dirty || cur.draftId) && !(await confirmDialog(t('Supprimer ce brouillon ?'), trash ? t('Il ira dans les éléments supprimés.') : t('Le texte rédigé sera perdu.'), t('Supprimer')))) return;
    while (cur.busy) await pause(100);
    // Vers la corbeille, dans sa dernière version : on pourra l'y rouvrir. Sans corbeille, il est effacé.
    if (trash && cur.dirty) await save(true, cur).catch(() => {});
    if (c === cur) { c = null; ctx.closed(); }
    try {
      if (cur.draftId) await cur.run([['Email/set', { accountId: cur.acc, ...(trash ? { update: { [cur.draftId]: { mailboxIds: { [trash.id]: true } } } } : { destroy: [cur.draftId] }) }, 's']], [], { soft: ['s'] });
    } catch {}
    ctx.sent();
  }

  // Ferme en gardant le brouillon s'il y a quelque chose à garder. Renvoie false s'il n'a pas pu être
  // enregistré : la rédaction reste alors ouverte, et celui qui voulait passer à autre chose y renonce.
  async function close() {
    const cur = c;
    if (!cur) return true;
    if (cur.busy || cur.dirty) setStatus(t('Enregistrement…'));
    try {
      while (cur.busy) await pause(100);
      if (cur.dirty) { await save(true, cur); toast(t('Brouillon enregistré')); }
    } catch (e) {
      toast(t('Brouillon non enregistré : {0}', t(e.message)) + ' ' + t('Votre texte reste ouvert ici.'), { error: true });
      return false;
    }
    if (c === cur) { c = null; ctx.closed(); }
    if (cur.draftId) ctx.sent();
    return true;
  }

  // Quitte la rédaction pour la reprendre ailleurs : le contenu a été repris par « peek ». Le brouillon est mis à
  // jour au passage, pour qu'il reste une copie quoi qu'il arrive ensuite.
  async function detach() {
    const cur = c;
    if (!cur) return null;
    while (cur.busy) await pause(100);
    if (cur.dirty) await save(true, cur).catch(() => {});
    if (c === cur) { c = null; ctx.closed(); }
    return { draftId: cur.draftId, run: cur.run, acc: cur.acc };
  }
  // Images collées dans le texte : déposées sur un autre compte, elles doivent l'être aussi sur celui-ci.
  async function adoptImages() {
    const cur = c;
    if (!cur) return;
    for (const img of [...cur.editor.querySelectorAll('img[src^="/api/"]')]) {
      const src = img.getAttribute('src');
      if (!BLOB_PATH.test(src) || src.startsWith(mailPath('/blob/'))) continue;
      try {
        const r = await fetch(src);
        if (!r.ok) throw new Error('Pièce introuvable');
        const file = new File([await r.blob()], 'image', { type: r.headers.get('content-type') || 'image/png' });
        img.setAttribute('src', blobUrl((await upload(file)).blobId, 'image', file.type));
      } catch { img.remove(); toast(t('Une image du texte n’a pas pu être reprise.'), { error: true }); }
    }
    if (c === cur) touch();
  }

  // Ce qui est déjà saisi, pour reprendre la rédaction depuis un autre compte de courriel.
  // Le texte sans la signature de ce compte (le bloc qui commence par « -- ») ni la ligne vide qui la précède.
  const bodyWithoutSignature = () => {
    if (!c.editor) return '';
    const copy = c.editor.cloneNode(true);
    const sig = [...copy.children].reverse().find((d) => d.textContent.startsWith('-- ') || d.textContent.trim() === '--' || d.innerHTML.startsWith('-- <br>'));
    if (sig) { const prev = sig.previousElementSibling; if (prev && !prev.textContent.trim()) prev.remove(); sig.remove(); }
    return copy.textContent.trim() || copy.querySelector('img') ? copy.innerHTML : '';
  };
  const peek = () => (c ? { to: c.to, cc: c.cc, bcc: c.bcc, subject: c.subject, body: bodyWithoutSignature(), atts: c.atts.filter((a) => a.blobId).map((a) => ({ blobId: a.blobId, name: a.name, type: a.type, size: a.size })) } : null);
  return { open, close, peek, flush, detach, adoptImages, attach: (files) => addFiles(files), isOpen: () => !!c, isDirty: () => !!c?.dirty, isWaiting: () => waiting.size > 0 };
}

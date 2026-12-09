// Rédaction : nouveau message, réponse, transfert, reprise d'un brouillon.
import { h, icon, ibtn, t, toast, menu, dialog, confirmDialog, promptDialog, prefs, savePrefs, who, fullDate, fmtSize, escapeHtml, debounce, lang, locale, signatureFor, fontCss, undoLabel, prefsRoom } from './ui.js';
import { FIELD, FIELD_NAMES, fieldOf, fillFields, firstName } from './champs.js';
import { mentions } from './mention.js';
import { checker } from './correcteur.js';
import { textZoom } from './acces.js';
import { bind, upload, blobOf, blobUrl, mailPath, ref } from './jmap.js';
import { attName, bodyOf, filesOf, relaying, sanitize } from './mailview.js';
import { richTools } from './richtext.js';
import { watchPaste } from './paste.js';
import { plainText } from './plaintext.js';
import { offersFile } from './offers.js';
import { tidyName, unnamed } from './parts.js';
import { plain } from './vcard.js';
import { nudgeAt, nudgeWords } from './relance.js';
import { nudgeLabel, nudgeMenu } from './nudge.js';
import { dropRescue, keepRescue, rescueId } from './rescue.js';
import { RECEIPT_SET, importanceOf, importanceProps, receiptTo } from './mdn.js';
import { netDown, onNet } from './net.js';
import { FULL, IMAGE, dataFile, dataUrl, imageFile, lasting, named, pastedFiles, spacer } from './images.js';
import { askLink, dropLink, linkHtml, linkUrl, sendLinked } from './gros.js';
import { pickSlots } from './dispos.js';


// Découpe une liste d'adresses, tapée ou collée. Une virgule entre guillemets, ou dans un nom (« Tremblay, Marie <m@…> »), ne
// sépare pas deux destinataires. Une colonne (ou deux : nom et adresse) copiée d'un tableur se lit aussi.
const BARE = /^[^\s@<>"(),;:\[\]]+@[^\s@<>"(),;:\[\]]+\.[^\s@<>"(),;:\[\]]+$/, AT = String.raw`(?:mailto:)?([^<>\s]+@[^<>\s]+\.[^<>\s]+)`;
const WHOLE = new RegExp(String.raw`^"?([^"<]*?)"?\s*<\s*${AT}\s*>$`, 'i');
const strip = (w) => w.replace(/^mailto:/i, '').replace(/^[<(["']+|[>)\]"'.,;:]+$/g, '');
// Des mots et des adresses à la suite : « a@x b@y », « Marie Roy marie@x ». Rend null s'il n'y a pas d'adresse, ou s'il reste des mots.
function run(words) {
  const out = [];
  let name = [];
  for (const w of words) {
    const s = strip(w);
    if (BARE.test(s)) { out.push({ name: name.join(' '), email: s }); name = []; } else if (w.includes('@')) return null; else name.push(w);
  }
  return out.length && !name.length ? out : null;
}
export function parseAddrs(str) {
  const ok = [], bad = [];
  for (const line of String(str).split(/\r\n|[\r\n\u2028\u2029]/)) {
    const cells = line.split('\t').map((x) => x.trim()).filter(Boolean), mails = cells.filter((x) => BARE.test(strip(x)));
    if (cells.length > 1 && mails.length) {
      const name = mails.length === 1 ? cells.filter((x) => !mails.includes(x) && !x.includes('@')).join(' ').trim() : '';
      ok.push(...mails.map((x) => ({ name: name === strip(x) ? '' : name, email: strip(x) })));
      continue;
    }
    const one = parseLine(line.replace(/\t/g, ' '));
    ok.push(...one.ok); bad.push(...one.bad);
  }
  return { ok, bad };
}
function parseLine(str) {
  const parts = [];
  let cur = '', quoted = false, angle = false;
  for (const ch of str) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '<') angle = true;
    if (!quoted && ch === '>') angle = false;
    if (!quoted && !angle && (ch === ',' || ch === ';')) { parts.push([cur, ch]); cur = ''; } else cur += ch;
  }
  parts.push([cur, '']);
  const ok = [], bad = [];
  let held = '';
  for (const [raw, sep] of parts) {
    const s = raw.trim();
    if (!s) continue;
    // Des mots suivis d'une virgule : sans doute le début d'un nom. La suite dira s'il mène à une adresse.
    if (sep === ',' && !/[@<>"]/.test(s)) { held = held ? `${held}, ${s}` : s; continue; }
    const m = s.match(WHOLE);
    if (m) { ok.push({ name: [held, m[1].trim()].filter(Boolean).join(', '), email: m[2] }); held = ''; continue; }
    const list = run(s.split(/\s+/));
    if (held && list) { bad.push(held); held = ''; }
    if (list) ok.push(...list);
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
// Deux adresses de la même maison : même domaine, ou l'un est une branche de l'autre.
const houseOf = (email) => String(email || '').toLowerCase().split('@').pop().replace(/\.$/, '');
export const sameHouse = (x, y) => { const a = houseOf(x), b = houseOf(y); return a === b || a.endsWith('.' + b) || b.endsWith('.' + a); };
const fmtList = (l) => (l || []).map(fmtAddr).join('; ');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Un texte tapé sans mise en forme (une réponse rapide) : une ligne par paragraphe, comme dans la rédaction.
const linesHtml = (s) => String(s || '').replace(/\r\n?/g, '\n').split('\n').map((l) => (l ? `<div>${escapeHtml(l)}</div>` : '<div><br></div>')).join('');
const AWAY = 10e3; // sans y toucher aussi longtemps, un autre appareil a pu reprendre le même brouillon, ou l'envoyer
const flat = (s) => String(s || '').replace(/\s+/g, '').slice(0, 1500);

// ctx : { host, accountId(), identities(), role(nom), contacts(), remember(adresses), imagesAllowed(message), opened(), closed(), sent() }
// Le texte annonce-t-il une pièce jointe (voir offers.js) ? On ne lit que ce que la personne a écrit : ni le message cité, ni sa signature.
function mentionsFile(cur) {
  const copy = cur.editor.cloneNode(true), cite = copy.querySelector('.harfang-cite');
  if (cite) {
    let top = cite;
    while (top.parentElement !== copy) top = top.parentElement;
    const hr = [...top.parentElement.children].find((x) => x.tagName === 'HR');
    for (let n = hr || top; n;) { const next = n.nextSibling; n.remove(); n = next; }
  }
  const sig = [...copy.children].reverse().find((d) => d.textContent.startsWith('-- ') || d.innerHTML.startsWith('-- <br>'));
  sig?.remove();
  for (const q of copy.querySelectorAll('blockquote')) q.remove();
  if (copy.querySelector('img')) return false; // une image dans le texte : c'est peut-être d'elle qu'on parle
  for (const n of copy.querySelectorAll('br, div, p, li')) { n.before('\n'); n.after('\n'); }
  return offersFile(copy.textContent) || (cur.mode === 'new' && offersFile(cur.subject));
}
export function createComposer(ctx) {
  let c = null;

  const myEmails = () => new Set(ctx.identities().map((i) => i.email.toLowerCase()));
  const prefix = (kind, subject) => {
    const s = (subject || '').trim();
    const p = kind === 'fw' ? (lang() === 'fr' ? 'TR' : 'FW') : 'RE';
    // Déjà une réponse, ou un transfert, dans la langue de qui l'a écrit (« RÉ : », « AW: », « WG: »…) : on n'en ajoute pas.
    const re = kind === 'fw' ? /^(tr|fw|fwd|wg|rv|enc|vl|vb|doorst|pd|i)\s*:/i : /^(re|ré|rép|aw|antw?|sv|vs|rif|odp|ynt|vá|res)\s*(\[\d+\])?\s*:/i;
    return re.test(s) ? s : `${p}: ${s}`;
  };
  function signatureHtml(identityId) {
    const s = sanitize(signatureFor(identityId), { images: 'show' });
    return s ? `<div><br></div><div>-- <br>${s}</div>` : '';
  }
  function quoteHtml(e, identityId) {
    const body = bodyOf(e, { edit: true });
    const line = (label, v) => (v ? `<b>${escapeHtml(label)}</b> ${escapeHtml(v)}<br>` : '');
    return `<div><br></div>${signatureHtml(identityId)}<div><br></div><hr style="border:none;border-top:1px solid #c8ccd6">`
      + `<div>${line(t('De :'), fmtList(e.from))}${line(t('Envoyé :'), fullDate(e.receivedAt))}${line(t('À :'), fmtList(e.to))}${line(t('Cc :'), fmtList(e.cc))}${line(t('Objet :'), e.subject)}</div><div><br></div>`
      + `<div class="harfang-cite">${sanitize(body.html, { images: ctx.imagesAllowed?.(e) ? (relaying() ? 'relay' : 'show') : 'hold', own: body.used })}</div>`;
  }

  // Renvoie false si le message en cours n'a pas pu être mis à l'abri : il reste alors à l'écran.
  // « moved » : le brouillon d'un autre compte, dont ce message est la suite ; il n'est retiré qu'une fois celui-ci enregistré.
  // « refused » : des adresses qu'un avis de non-remise dit refusées, marquées pour être corrigées.
  // « attach » (pour un transfert) : le message part en pièce jointe, entier, plutôt que cité.
  // « quick » (une réponse rapide, voir rapide.js) : { text, send } ; son texte passe devant la signature et le message cité ;
  // « send » : elle part sans que la rédaction se montre (voir « quietly »).
  async function open({ mode = 'new', email = null, to = [], cc = [], bcc = [], subject = '', body = '', atts = [], draftId = null, moved = null, rescue = null, refused = [], attach = false, quick = null } = {}) {
    if (c && !(await close())) return false;
    const ids = ctx.identities();
    const me = myEmails();
    for (const url of previews.splice(0)) URL.revokeObjectURL(url); // celles du message précédent
    // « run » et « acc » : le compte où ce message est rédigé ; tout ce qui le concerne y reste.
    // « pics » : les images que le texte peut montrer (l'adresse affichée → la pièce à joindre, et le fichier si on l'a) ;
    // « old » : les versions précédentes du brouillon, à retirer ; « lost » : les enregistrements dont la réponse s'est perdue.
    c = { mode, orig: email, draftId, identityId: ids[0]?.id, to: [...to], cc: [...cc], bcc: [...bcc], atts: [...atts], subject, html: '', dirty: false, busy: false, refs: null, run: bind(), acc: ctx.accountId(),
      pics: new Map(), old: [], lost: [], pack: null, doubt: false, tried: '', already: false, nudge: 0, importance: '', receipt: false, seenAt: Date.now(), home: mode === 'draft' ? Object.keys(email.mailboxIds || {}) : [], safe: rescue?.id || rescueId(),
      refused: new Map(refused.map((r) => [String(r.email).toLowerCase(), r.why || ''])) };
    const from = email ? bodyOf(email, { edit: true }) : null;
    for (const id of from?.used || []) c.pics.set(id, { blobId: id });
    if (mode === 'draft') {
      Object.assign(c, { draftId: email.id, to: [...(email.to || [])], cc: [...(email.cc || [])], bcc: [...(email.bcc || [])], subject: email.subject || '', html: sanitize(from.html, { images: 'hold', own: from.used }), orig: null });
      c.atts = [...(email.attachments || []), ...from.media].filter((a) => !from.used.has(a.blobId)).map((a) => ({ blobId: a.blobId, name: attName(a), type: a.type, size: a.size }));
      if (email.inReplyTo) c.refs = { inReplyTo: email.inReplyTo, references: email.references || email.inReplyTo };
      c.nudge = nudgeAt(email) > Date.now() ? nudgeAt(email) : 0;
      Object.assign(c, { importance: importanceOf(email), receipt: !!receiptTo(email) });
      const sender = email.from?.[0]?.email?.toLowerCase();
      c.identityId = ids.find((i) => i.email.toLowerCase() === sender)?.id || c.identityId;
    } else if (rescue) {
      // Copie de secours : ce qui n'avait pas pu être enregistré. Le brouillon d'alors a pu changer depuis : on le vérifiera.
      const own = new Set((rescue.pics || []).map((x) => x.blobId));
      for (const id of own) c.pics.set(id, { blobId: id });
      Object.assign(c, { mode: rescue.mode, to: rescue.to || [], cc: rescue.cc || [], bcc: rescue.bcc || [], subject: rescue.subject || '', html: sanitize(rescue.html || '', { images: 'hold', own, held: true }), atts: rescue.atts || [],
        refs: rescue.refs || null, draftId: rescue.draftId || null, orig: rescue.origId ? { id: rescue.origId } : null, doubt: !!rescue.draftId, nudge: rescue.nudge > Date.now() ? rescue.nudge : 0, old: (rescue.old || []).filter(Boolean),
        importance: ['high', 'low'].includes(rescue.importance) ? rescue.importance : '', receipt: !!rescue.receipt });
      c.identityId = ids.find((i) => i.id === rescue.identityId)?.id || c.identityId;
    } else if (mode === 'again') {
      // Reprendre un message déjà parti (ou revenu) : ses destinataires, son objet, son texte et ses pièces, dans un nouveau.
      Object.assign(c, { to: [...(email.to || [])], cc: [...(email.cc || [])], bcc: [...(email.bcc || [])], subject: email.subject || '', html: sanitize(from.html, { images: 'hold', own: from.used }), orig: null });
      c.atts = filesOf(email, from).map((a) => ({ blobId: a.blobId, name: attName(a), type: a.type, size: a.size }));
      if (email.inReplyTo) c.refs = { inReplyTo: email.inReplyTo, references: email.references || email.inReplyTo };
      Object.assign(c, { importance: importanceOf(email), receipt: !!receiptTo(email) });
      const sender = email.from?.[0]?.email?.toLowerCase();
      c.identityId = ids.find((i) => i.email.toLowerCase() === sender)?.id || c.identityId;
    } else if (mode === 'new') {
      // Texte repris d'un autre compte : il arrive sans son ancienne signature, on met celle de ce compte.
      c.html = body ? sanitize(body, { images: 'hold' }) + signatureHtml(c.identityId) : signatureHtml(c.identityId);
    } else {
      const fw = mode === 'forward';
      c.subject = prefix(fw ? 'fw' : 're', email.subject);
      if (fw && attach) {
        // Le message entier, tel qu'il est arrivé (.eml) : ses en-têtes, son texte et ses pièces ; on l'ouvre comme un courriel.
        const name = (tidyName(email.subject || '') || 'message').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'message';
        c.atts = email.blobId ? [{ blobId: email.blobId, name: name + '.eml', type: 'message/rfc822', size: email.size || 0 }] : [];
      } else if (fw) {
        c.atts = filesOf(email, from).map((a) => ({ blobId: a.blobId, name: attName(a), type: a.type, size: a.size }));
      } else {
        const sender = email.replyTo?.length ? email.replyTo : (email.from || []);
        const iSent = (email.from || []).some((a) => me.has(a.email.toLowerCase()));
        c.to = iSent ? [...(email.to || [])] : [...sender];
        // La réponse irait ailleurs que chez l'expéditeur : c'est courant (listes), et c'est aussi ce que font les imposteurs.
        const from = email.from?.[0];
        if (!iSent && from?.email && email.replyTo?.length && !email.replyTo.some((x) => sameHouse(x.email, from.email))) c.diverted = { to: email.replyTo, from };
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
      c.html = fw && attach ? signatureHtml(c.identityId) : quoteHtml(email, c.identityId);
    }
    if (mode !== 'draft' && !rescue) c.bcc.push(...hiddenCopies(c.identityId, c.bcc));
    if (quick?.text && (mode === 'reply' || mode === 'replyAll')) { c.html = linesHtml(quick.text) + c.html; c.typed = quick.text; c.touched = true; c.quiet = !!quick.send; }
    render();
    if (c.quiet) return quietly(c);
    ctx.opened();
    if (c.typed) caretAfterTyped();
    for (const a of c.atts) if (!a.blobId && a.file) deposit(c, a); // reprises d'un autre compte avant d'être déposées
    if (moved) { c.moved = moved; touch(); }
    // Le dernier enregistrement a pu aboutir pendant que la page se fermait : on le reconnaîtra, au lieu d'en faire un second.
    if (rescue) { c.lost.push({ subject: c.subject, text: plainText(c.editor), pics: [], atts: [], after: c.draftId }); touch(); }
    return true;
  }

  // La rédaction quitte l'écran.
  function leave() {
    const docked = c.dock;
    c.mentionsOff?.();
    c.spellOff?.();
    c = null;
    document.body.classList.remove('comp-float', 'comp-mini');
    ctx.closed(docked);
  }
  const touch = () => {
    if (!c) return;
    if (Date.now() - c.seenAt > AWAY) c.doubt = true;
    c.seenAt = Date.now();
    c.dirty = c.touched = true; autosave(); shelter();
    if (c.dock) c.dockTitle.textContent = c.subject.trim() || t('Nouveau message');
    ctx.titled?.(c.subject);
    if (loose(c).length) embed(c).catch(() => {}); // une image de la signature, d'un modèle…
  };
  // La copie de secours (voir rescue.js) : écrite peu après la frappe, effacée quand le serveur a le texte.
  function shelterNow() {
    const cur = c;
    if (!cur?.dirty || cur.sending || !cur.editor) return;
    const copy = cur.editor.cloneNode(true), pics = [];
    for (const img of copy.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '', known = cur.pics.get(keyOf(src)), p = blobOf(src);
      if (known?.blobId) { pics.push({ blobId: known.blobId }); img.setAttribute('src', blobUrl(known.blobId, p?.name || 'image', p?.type || known.file?.type || 'image/png', false, cur.run.base)); } else if (LOOSE.test(src) && !known?.plain) img.remove();
    }
    if (!copy.textContent.trim() && !cur.subject.trim() && !cur.to.length && !copy.querySelector('img')) return dropRescue(cur.safe);
    keepRescue(cur.safe, { base: cur.run.base, mode: cur.mode, to: cur.to, cc: cur.cc, bcc: cur.bcc, subject: cur.subject, html: copy.innerHTML, pics, identityId: cur.identityId, refs: cur.refs, draftId: cur.draftId, origId: cur.orig?.id || '',
      importance: cur.importance, receipt: cur.receipt,
      atts: cur.atts.filter((a) => a.blobId).map((a) => ({ blobId: a.blobId, name: a.name, type: a.type, size: a.size })), missing: cur.atts.filter((a) => !a.blobId).map((a) => a.name) });
  }
  const shelter = debounce(shelterNow, 1200);
  addEventListener('pagehide', shelterNow);
  // Réseau coupé : on réessaie de temps en temps, sans attendre la prochaine frappe.
  const autosave = debounce(() => save().catch(() => retry()), 2500);
  const retry = debounce(() => { if (c?.dirty) autosave(); }, 8000);
  // Le réseau revient : ce qui attendait repart tout de suite.
  onNet((down) => {
    if (down || !c) return;
    for (const a of c.atts) if (a.failed || a.wait) deposit(c, a);
    if (c.dirty && !c.sending) save().catch(() => retry());
  });
  const setStatus = (s) => { if (c?.statusEl) c.statusEl.textContent = s; };
  // La page passe à l'arrière-plan : sur un téléphone, elle peut ne jamais revenir. On enregistre tout de suite,
  // sans attendre la pause habituelle.
  document.addEventListener('visibilitychange', async () => {
    const cur = c;
    if (!document.hidden || !cur) return;
    shelterNow();
    while (cur.busy) await pause(50);
    if (c === cur && cur.dirty) save(false, cur, true).catch(() => retry());
  });

  // Le navigateur propose les adresses de cette liste. Un gros carnet n'y tient pas : on y met ce qui répond à la frappe.
  const SUGGESTED = 400;
  // Les groupes du carnet aussi : choisi, un groupe devient l'adresse de chacun de ses membres.
  const groups = () => (ctx.groups?.() || []).filter((g) => g.people.length);
  const groupLabel = (g) => t('{0} (groupe de {1})', g.name, g.people.length);
  const groupOf = (text) => { const v = plain(text).trim(); return v ? groups().find((g) => plain(groupLabel(g)) === v || plain(g.name) === v) || null : null; };
  function suggest(typed = '') {
    const all = ctx.contacts(), q = plain(typed).trim(), list = c.suggestions;
    if (!list || (list.childElementCount && all.length <= SUGGESTED)) return;
    list.replaceChildren(...groups().filter((g) => !q || plain(g.name).includes(q)).slice(0, 30).map((g) => h('option', { value: groupLabel(g) })),
      ...all.filter((a) => !q || plain(`${a.name} ${a.email}`).includes(q)).slice(0, q ? 60 : SUGGESTED).map((a) => h('option', { value: fmtAddr(a) })));
  }
  // L'adresse d'un inconnu se lit : son nom, il a pu l'emprunter. S'il manque de place, le domaine reste.
  const addressOf = (email) => { const at = email.lastIndexOf('@'); return h('small.chip-at', h('span', email.slice(0, at)), h('b', h('bdi', email.slice(at)))); };
  function recipField(label, arr) {
    const input = h('input', { type: 'text', list: 'harfang-contacts', 'aria-label': label, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none' });
    const box = h('div.recips', { onclick: (e) => { if (e.target === box) input.focus(); } }, input);
    const paint = () => {
      box.querySelectorAll('.chip').forEach((n) => n.remove());
      input.before(...arr.map((a, i) => h('span.chip', { title: c?.refused?.get(a.email.toLowerCase()) ? `${a.email} — ${c.refused.get(a.email.toLowerCase())}` : a.email, class: c?.refused?.has(a.email.toLowerCase()) ? 'is-refused' : '' },
        h('span', who(a)), a.name && who(a) !== a.email && !ctx.known(a.email) && addressOf(a.email),
        h('button', { type: 'button', 'aria-label': t('Retirer {0}', who(a)), onclick: () => { arr.splice(i, 1); paint(); touch(); input.focus(); } }, icon('x', 12)))));
    };
    const commit = () => {
      const group = groupOf(input.value);
      if (group) {
        const have = new Set(arr.map((a) => a.email.toLowerCase()));
        arr.push(...group.people.filter((p) => !have.has(p.email.toLowerCase()) && have.add(p.email.toLowerCase())));
        input.value = ''; input.classList.remove('is-bad'); paint(); touch();
        return true;
      }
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
    input.addEventListener('input', () => { suggest(input.value); input.classList.remove('is-bad'); if (/<[^<>\s]+@[^<>\s]+>\s*$/.test(input.value) || (/[,;]\s*$/.test(input.value) && whole()) || (/\)$/.test(input.value) && groupOf(input.value))) commit(); });
    input.addEventListener('blur', commit);
    // Un champ d'une ligne colle bout à bout les lignes d'une colonne : on lit donc ce qui est collé avant lui.
    input.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text/plain') || '';
      if (!/[\r\n\t]/.test(text.trim())) return setTimeout(commit);
      e.preventDefault();
      const { ok, bad } = parseAddrs(text);
      if (ok.length) { arr.push(...ok.filter((x) => !arr.some((y) => y.email.toLowerCase() === x.email.toLowerCase()))); paint(); touch(); }
      input.value = [input.value.trim(), ...bad].filter(Boolean).join('; ');
      input.classList.toggle('is-bad', bad.length > 0);
      return undefined;
    });
    paint();
    return { box, input, commit, paint };
  }

  function divertedNote(cur) {
    const { to, from } = cur.diverted;
    const note = h('div.banner.is-warn', { role: 'note' }, icon('shield', 16), h('span', t('Cet expéditeur écrit depuis {0}, mais demande que les réponses aillent à {1}.', from.email, to.map((x) => x.email).join(', '))),
      h('button.linkbtn', { type: 'button', onclick: () => {
        const other = new Set(to.map((x) => x.email.toLowerCase()));
        cur.to.splice(0, cur.to.length, from, ...cur.to.filter((x) => !other.has(x.email.toLowerCase()) && x.email.toLowerCase() !== from.email.toLowerCase()));
        cur.fields.to.paint(); cur.diverted = null; note.remove(); touch();
      } }, t('Répondre plutôt à {0}', from.email)));
    return note;
  }
  function render() {
    const ids = ctx.identities();
    const fields = { to: recipField(t('À'), c.to), cc: recipField(t('Cc'), c.cc), bcc: recipField(t('Cci'), c.bcc) };
    c.fields = fields;
    const subject = h('input.comp-subject', { type: 'text', placeholder: t('Ajouter un objet'), 'aria-label': t('Objet'), value: c.subject, maxlength: '400',
      oninput: () => { c.subject = subject.value; touch(); } });
    const editor = h('div.comp-editor', { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Corps du message'), spellcheck: 'true', html: c.html,
      oninput: touch,
      onkeydown: (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(null, e.shiftKey && !!ctx.canArchive?.(c)); } },
      onpaste: (e) => { const f = pastedFiles(e); if (f.length) { e.preventDefault(); placeFiles(f); } else setTimeout(adoptImages); },
      ondrop: (e) => { const f = [...(e.dataTransfer?.files || [])]; if (f.some(isImage)) { e.preventDefault(); e.stopPropagation(); editor.focus(); placeFiles(f); } else if (!f.length) setTimeout(adoptImages); } });
    c.editor = editor;
    editor.style.cssText = fontCss(true);
    // « @Léa » : la personne est écrite et ajoutée aux destinataires, si elle n'y est pas déjà.
    c.mentionsOff = mentions(editor, { people: () => ctx.contacts(), pick: (p) => {
      const k = p.email.toLowerCase();
      if (![...c.to, ...c.cc, ...c.bcc].some((x) => x.email.toLowerCase() === k)) { c.to.push({ name: p.name || '', email: p.email }); c.fields.to.paint(); }
      touch();
    } });
    // Les fautes, soulignées par le correcteur du serveur s'il en a un (voir correcteur.js).
    c.spellOff = checker(editor, { on: () => !!ctx.spellcheck?.() && prefs.spell !== 'off' });
    const tplMenu = (e) => menu(e.currentTarget, [
      ...prefs.templates.map((tp) => ({ label: tp.name, icon: 'template', fn: () => useTemplate(tp) })),
      prefs.templates.length ? { title: t('Champs remplis à l’insertion : {0}', FIELD_NAMES[lang() === 'fr' ? 'fr' : 'en'].map((x) => `{${x}}`).join(' ')) } : null,
      prefs.templates.length ? '-' : null,
      { label: t('Enregistrer comme modèle…'), icon: 'plus', fn: async () => {
        const name = await promptDialog(t('Nouveau modèle'), t('Nom du modèle'));
        if (!name) return;
        // Ses images y sont écrites en entier : il s'insère ainsi sur tous les appareils, même dans un an.
        const { html, lost } = await lasting(editor.innerHTML), clean = sanitize(html, { images: 'show', held: true });
        if (clean.length > prefsRoom()) return toast(t(FULL), { error: true });
        prefs.templates = [...prefs.templates.filter((x) => x.name !== name), { name, html: clean }];
        savePrefs(); toast(t('Modèle « {0} » enregistré', name));
        if (lost) toast(t('Une image du texte n’a pas pu être reprise.'), { error: true });
      } },
    ]);
    const fileInput = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { addFiles([...fileInput.files]); fileInput.value = ''; } });
    const useTemplate = async (tp) => {
      const cur = c, { html, lost, kept } = await lasting(tp.html);
      // Ancien modèle, dont les images n'étaient que des liens : elles y sont maintenant écrites.
      if (kept && !lost && html.length - tp.html.length < prefsRoom()) { prefs.templates = prefs.templates.map((x) => (x.name === tp.name ? { ...x, html } : x)); savePrefs(); }
      if (c !== cur) return;
      if (lost) toast(t('Une image du texte n’a pas pu être reprise.'), { error: true });
      const filled = fillFields(html, fieldValues());
      editor.focus();
      document.execCommand('insertHTML', false, sanitize(filled.html, { images: 'show', held: true }));
      touch();
      if (!filled.left.length) return;
      // Ce qui reste à remplir : le premier champ est choisi, on tape par-dessus.
      const walk = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(), done = false; n && !done; n = walk.nextNode()) {
        for (const m of n.data.matchAll(FIELD)) {
          if (!fieldOf(m[1])) continue;
          const r = document.createRange();
          r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          getSelection().removeAllRanges(); getSelection().addRange(r);
          done = true;
          break;
        }
      }
      toast(t('À remplir : {0}', [...new Set(filled.left)].join(' ')));
    };
    // Les valeurs des champs : le premier destinataire (son nom, sinon celui du carnet), l'objet sans « RE : », l'expéditeur, l'heure.
    const fieldValues = () => {
      const a = c.to[0] || c.cc[0], card = a && ctx.contacts().find((x) => x.email.toLowerCase() === a.email.toLowerCase());
      const person = a ? { name: a.name || card?.name || '', email: a.email } : null, me = ctx.identities().find((i) => i.id === c.identityId), now = new Date();
      const said = (o) => new Intl.DateTimeFormat(locale(), o).format(now);
      return { first: firstName(person), name: person?.name || '', email: person?.email || '', subject: c.subject.replace(/^(\s*(re|ré|rép|tr|fw|fwd|aw|wg)\s*:\s*)+/i, '').trim(),
        date: said({ dateStyle: 'long' }), day: said({ weekday: 'long' }), time: said({ timeStyle: 'short' }), me: me?.name || '' };
    };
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
        ibtn('back', t('Fermer et garder le brouillon'), () => close(), { class: 'only-mobile', 'data-close': '1' }),
        c.sendBtn,
        ctx.canArchive?.(c) && h('button.btn.comp-sendarch', { type: 'button', title: t('Envoyer et archiver'), 'aria-label': t('Envoyer et archiver'), onclick: () => send(null, true) },
          icon('archive', 16), h('span', t('Envoyer et archiver'))),
        ctx.maxDelay?.() > 0 && ibtn('clock', t('Envoyer plus tard'), (e) => later(e.currentTarget), { class: 'comp-clock' }),
        ctx.canNudge?.() && ibtn('bell', t('Me rappeler si personne ne répond'), (e) => nudgeMenu(e.currentTarget, setNudge, c.nudge), { class: 'comp-bell', 'aria-pressed': String(!!c.nudge) }),
        ibtn('more', t('Options du message'), (e) => optionsMenu(e.currentTarget), { class: 'comp-opts' }),
        h('button.btn.comp-attach', { type: 'button', title: t('Joindre'), 'aria-label': t('Joindre'), onclick: () => fileInput.click() }, icon('clip', 16), h('span', t('Joindre'))), fileInput,
        c.statusEl,
        ctx.canPop?.() && ibtn('popout', t('Ouvrir dans une nouvelle fenêtre'), popOut, { class: 'comp-pop' }),
        ibtn('down', t('Réduire pour lire un autre message'), () => { if (c.dock) return; if (!c.touched) return close(); setDock(ctx.phone() ? 'mini' : 'float'); }, { class: 'comp-fold' }),
        ibtn('trash', t('Supprimer le brouillon'), () => discard()),
        ibtn('x', t('Fermer et garder le brouillon'), () => close(), { class: 'not-mobile', 'data-close': '1' })),
      h('div.comp-fields',
        ctx.fromAccounts?.(c),
        ids.length > 1 && h('div.comp-row', h('span.comp-label', t('De')),
          h('select.comp-from', { 'aria-label': t('De'), onchange: (e) => { swapSignature(c.identityId, e.target.value); swapCopies(c.identityId, e.target.value); c.identityId = e.target.value; touch(); } },
            ids.map((i) => h('option', { value: i.id, selected: i.id === c.identityId }, fmtAddr(i))))),
        row(t('À'), fields.to, 'to', h('span.comp-more', !c.cc.length && reveal('cc'), !c.bcc.length && reveal('bcc'))),
        row(t('Cc'), fields.cc, 'cc'), row(t('Cci'), fields.bcc, 'bcc'),
        h('div.comp-row', subject)),
      c.nudgeEl = h('div.comp-nudge', { role: 'status', hidden: true }),
      c.flagsEl = h('div.comp-flags', { hidden: true }),
      c.diverted && divertedNote(c),
      h('div.comp-tools', { role: 'toolbar', 'aria-label': t('Mise en forme') }, richTools(editor, touch, (files) => placeFiles(files)), h('span.tool-sep'),
        h('button.tool.tool-wide', { type: 'button', title: t('Modèles'), 'aria-label': t('Modèles'), onclick: tplMenu }, icon('template', 16), h('span', t('Modèles'))),
        ctx.calendars?.() && h('button.tool.tool-wide.comp-avail', { type: 'button', title: t('Partager mes disponibilités'), 'aria-label': t('Partager mes disponibilités'), onclick: shareTimes },
          icon('calendar', 16), h('span', t('Disponibilités')))),
      editor, c.attsEl, c.suggestions = h('datalist', { id: 'harfang-contacts' }));
    c.el = el;
    // Trop étroite pour tout dire (la rédaction à côté de la liste, en français surtout) : « Joindre » (le trombone se comprend
    // seul), puis les autres libellés, laissent leur icône seule, plutôt que de pousser hors de vue les boutons du bout (fermer).
    // (Gardés ici : « c » est vidé quand la rédaction se ferme, et l'observateur peut encore sonner après.)
    const bar = el.querySelector('.comp-bar'), status = c.statusEl;
    // L'état (« Brouillon enregistré à… ») prend la place qui reste ; réduit à « Br… », il ne dit plus rien à l'œil : il s'efface
    // alors, mais reste lu par les lecteurs d'écran.
    const fitBar = () => {
      bar.classList.remove('tight', 'tighter');
      if (bar.scrollWidth > bar.clientWidth) {
        bar.classList.add('tight');
        if (bar.scrollWidth > bar.clientWidth) bar.classList.add('tighter');
      }
      status.classList.toggle('squeezed', status.clientWidth < 72);
    };
    new ResizeObserver(fitBar).observe(bar);
    c.dockTitle = h('strong');
    c.dockBar = h('div.dock-bar', { onclick: (e) => { if (c?.dock === 'mini' && !e.target.closest('button')) setDock(ctx.phone() ? '' : 'float'); } }, icon('draft', 16), c.dockTitle,
      ibtn('down', t('Réduire'), () => setDock(c.dock !== 'mini' ? 'mini' : ctx.phone() ? '' : 'float'), { class: 'dock-fold' }),
      ibtn('expand', t('Reprendre en grand'), () => setDock('')), ibtn('x', t('Fermer et garder le brouillon'), () => close()));
    paintNudge();
    paintFlags();
    suggest();
    watchPaste(editor, touch);
    (c.quiet ? document.createElement('div') : ctx.host).replaceChildren(c.dockBar, el);
    setDock('');
    paintAtts();
    ctx.titled?.(c.subject);
    // Un message cité plus large que l'écran d'un téléphone est réduit pour tenir, comme à la lecture. La réduction
    // est une mesure du cadre de rédaction : le message envoyé n'en garde rien.
    const fitCite = () => {
      const q = editor.querySelector('.harfang-cite');
      if (!q) return;
      // À la taille du texte choisie (voir acces.js), comme le reste.
      const z = textZoom();
      editor.style.setProperty('--cite', String(z));
      const room = q.clientWidth, need = q.scrollWidth;
      if (editor.clientWidth <= 760 * z && need > room + 4) editor.style.setProperty('--cite', String(Math.max(.4, z * room / need).toFixed(3)));
    };
    new ResizeObserver(fitCite).observe(editor);
    editor.dataset.taille = '';
    editor.addEventListener('taille', fitCite);
    if (c.quiet) return;
    (c.mode === 'new' || c.mode === 'forward' || c.mode === 'again' ? fields.to.input : editor).focus();
    if (c.mode === 'reply' || c.mode === 'replyAll') { const sel = getSelection(); sel.collapse(editor, 0); }
  }
  // Le curseur au bout de ce qu'on a tapé dans la réponse rapide.
  function caretAfterTyped() {
    const n = linesHtml(c.typed).split('</div>').length - 1, last = c.editor.children[n - 1];
    if (!last) return;
    const r = document.createRange();
    r.selectNodeContents(last); r.collapse(false);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  }
  // Une réponse rapide part sans que la rédaction se montre. Ce qui l'en empêche (une confirmation refusée, une adresse à
  // corriger, un échec) l'ouvre en grand, le texte déjà écrit, pour qu'on y voie.
  async function quietly(cur) {
    await send();
    if (c !== cur) return true;
    cur.quiet = false;
    ctx.host.replaceChildren(cur.dockBar, cur.el);
    ctx.opened();
    setDock('');
    caretAfterTyped();
    return true;
  }
  // Dans une nouvelle fenêtre : le brouillon est enregistré, puis repris là-bas, seul (voir « alone » dans app.js). La fenêtre
  // est ouverte tout de suite, pendant le clic : plus tard, le navigateur la bloquerait.
  async function popOut() {
    const cur = c;
    if (!cur || cur.sending) return;
    if (waits()) return toast(t('Sans réseau, le message reste ici.'), { error: true });
    if (cur.atts.some((a) => a.pending || a.failed || a.wait)) return toast(t('Attendez la fin de l’envoi des pièces jointes.'));
    const w = window.open('', '_blank', 'popup,width=820,height=780');
    if (!w) return toast(t('Le navigateur a empêché la nouvelle fenêtre de s’ouvrir.'), { error: true });
    setStatus(t('Enregistrement…'));
    try {
      while (cur.busy) await pause(100);
      await save(true, cur);
    } catch (e) {
      w.close();
      if (c === cur) setStatus('');
      return toast(t('Brouillon non enregistré : {0}', t(e.message)) + ' ' + t('Votre texte reste ouvert ici.'), { error: true });
    }
    if (c !== cur || !cur.draftId) return w.close();
    w.location.href = ctx.popUrl(cur.draftId);
    leave();
    done(cur);
    ctx.sent();
  }


  // Rangée (en petite fenêtre, ou réduite à une barre), la rédaction laisse lire un autre message ; elle garde sa place dans la
  // page, donc son texte, son curseur et ses annulations.
  function setDock(to) {
    if (!c) return;
    c.dock = to;
    document.body.classList.toggle('comp-float', to === 'float');
    document.body.classList.toggle('comp-mini', to === 'mini');
    c.dockTitle.textContent = c.subject.trim() || t('Nouveau message');
    const fold = c.dockBar.querySelector('.dock-fold'), label = to === 'mini' ? t('Agrandir') : t('Réduire');
    fold.replaceChildren(icon(to === 'mini' ? 'up' : 'down')); fold.title = label; fold.setAttribute('aria-label', label);
    if (c.quiet) return;
    ctx.docked(to);
    if (!to) c.editor.focus({ preventScroll: true });
  }
  // On rouvre le brouillon qu'on est justement en train d'écrire : il reprend sa place.
  function resume(id) {
    if (!c || !(c.draftId === id || c.old.includes(id) || c.past?.has(id))) return false;
    if (c.dock) setDock(''); else c.editor.focus({ preventScroll: true });
    return true;
  }
  // On veut lire un message : la rédaction lui laisse le volet. Rien d'écrit : elle se ferme, simplement.
  async function aside() {
    if (!c || c.dock) return true;
    if (c.sending || (!c.touched && !c.dirty)) return close();
    setDock(ctx.phone() ? 'mini' : 'float');
    if (c.dirty) save().catch(() => retry());
    return true;
  }
  // Une identité peut vouloir une copie cachée de ce qu'elle envoie : elle se voit, et se retire, comme toute autre.
  const identityOf = (id) => ctx.identities().find((i) => i.id === id);
  const hiddenCopies = (id, have = []) => (identityOf(id)?.bcc || []).filter((a) => a?.email && !have.some((x) => x.email.toLowerCase() === a.email.toLowerCase())).map((a) => ({ name: a.name || '', email: a.email }));
  function swapCopies(from, to) {
    const old = new Set(hiddenCopies(from).map((a) => a.email.toLowerCase()));
    c.bcc.splice(0, c.bcc.length, ...c.bcc.filter((a) => !old.has(a.email.toLowerCase())));
    c.bcc.push(...hiddenCopies(to, c.bcc));
    c.fields.bcc.paint();
    if (c.bcc.length) c.el.querySelector('[data-row=bcc]').hidden = false;
  }
  // Changer d'identité change aussi la signature, tant qu'on n'y a pas touché.
  function swapSignature(from, to) {
    const blocks = (id) => { const box = document.createElement('div'); box.innerHTML = signatureHtml(id); return [...box.children]; };
    const old = blocks(from).at(-1), next = blocks(to);
    // Dans un brouillon rouvert, ses images sont devenues des pièces : le texte et leur nombre suffisent à la reconnaître.
    const said = (d) => `${d.textContent.replace(/\s+/g, ' ').trim()}|${d.querySelectorAll('img').length}`;
    if (old) {
      const here = [...c.editor.querySelectorAll('div')].find((d) => (d.innerHTML === old.innerHTML || said(d) === said(old)) && !d.closest('.harfang-cite'));
      if (!here) return;
      if (next.length) here.innerHTML = next.at(-1).innerHTML; else { const gap = here.previousElementSibling; if (gap && !gap.textContent.trim() && !gap.querySelector('img')) gap.remove(); here.remove(); }
    } else if (next.length) {
      const cite = c.editor.querySelector('.harfang-cite'), hr = cite && [...cite.parentElement.children].find((x) => x.tagName === 'HR');
      if (hr) (hr.previousElementSibling || hr).before(...next); else c.editor.append(...next);
    }
  }
  // Une image collée ou déposée dans le texte y reste (image « en ligne ») ; le reste devient pièce jointe.
  const isImage = (f) => IMAGE.test(f.type);
  function placeFiles(files) {
    const cur = c, big = (f) => f.size > ctx.maxUpload();
    addFiles(files.filter((f) => !isImage(f) || big(f)));
    for (const file of files.filter((f) => isImage(f) && !big(f))) {
      // Elle paraît aussitôt ; elle est déposée pendant qu'on continue, et l'envoi l'attend.
      const url = URL.createObjectURL(file);
      previews.push(url);
      cur.pics.set(url, { blobId: '', file });
      cur.editor.focus();
      document.execCommand('insertHTML', false, `<img src="${url}" alt="" style="max-width:100%">`);
      touch();
    }
    embed(cur).catch(() => {});
  }
  const previews = [];
  // Ce qui désigne une image du texte : sa pièce, sinon l'image elle-même (écrite en entier, ou tirée d'un fichier).
  const LOOSE = /^(?:data:image\/|blob:)/i;
  const keyOf = (src) => blobOf(src)?.blobId || (LOOSE.test(src) ? src : '');
  // Les images qui ne sont pas encore sur le serveur (collées, venues d'une signature ou d'un modèle) y sont déposées :
  // elles partiront comme des pièces, que tous les logiciels affichent. Écrites dans le texte, Gmail et Outlook les cachent.
  const loose = (cur) => [...cur.editor.querySelectorAll('img')].filter((img) => {
    const src = img.getAttribute('src') || '', known = cur.pics.get(src);
    return LOOSE.test(src) && !img.hasAttribute('data-harfang-src') && !known?.blobId && !known?.plain;
  });
  function embed(cur) {
    const job = async () => {
      for (const img of loose(cur)) {
        const src = img.getAttribute('src'), known = cur.pics.get(src);
        if (known?.blobId || known?.plain) continue; // la même image, deux fois dans le texte
        const file = known?.file || dataFile(src) || await imageFile(img).catch(() => null);
        // Un espaceur de quelques octets, dans un message cité, reste où il est.
        if (file && spacer(src, file)) { cur.pics.set(src, { plain: true }); continue; }
        try {
          if (!file) throw new Error('Pièce introuvable');
          const id = (await upload(file, cur.run.base)).blobId;
          cur.pics.set(src, { blobId: id, file });
        } catch (e) {
          if (e.unsure || e.auth) throw e;
          if (/^data:/i.test(src)) { cur.pics.set(src, { plain: true }); continue; }
          cur.pics.delete(src); img.remove();
          toast(t('Échec de l’envoi de « {0} » : {1}', file?.name || 'image', t(e.message)), { error: true });
        }
      }
    };
    cur.embedding = (cur.embedding || Promise.resolve()).catch(() => {}).then(job);
    return cur.embedding;
  }
  // Les images du texte partent avec le message : elles deviennent des pièces « en ligne » référencées par cid.
  function inlineImages(cur) {
    const doc = unnamed(new DOMParser().parseFromString(cur.editor.innerHTML, 'text/html'));
    const parts = [], pics = [];
    let short = false;
    // Les images externes du message cité, gardées sans être chargées, retrouvent leur adresse.
    for (const img of doc.querySelectorAll('img[data-harfang-src]')) {
      const src = img.getAttribute('data-harfang-src');
      img.removeAttribute('data-harfang-src');
      if (/^https?:\/\//i.test(src)) img.setAttribute('src', src); else img.remove();
    }
    for (const img of doc.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '', p = blobOf(src), key = keyOf(src);
      if (!key) continue;
      const known = cur.pics.get(key);
      // Ni déposée ici, ni pièce du message cité : rien ne doit la joindre. Ou pas encore déposée : à la prochaine fois.
      if (!known?.blobId) { if (p || /^blob:/i.test(src)) img.remove(); if (!p && !known?.plain) short = true; continue; }
      const cid = `img${parts.length + 1}.${Date.now().toString(36)}@harfang`;
      parts.push({ blobId: known.blobId, name: p?.name || known.file?.name || 'image', type: p?.type || known.file?.type || 'image/png', cid, disposition: 'inline' });
      pics.push({ key, cid });
      img.setAttribute('src', 'cid:' + cid);
    }
    return { html: doc.body.innerHTML, parts, pics, short };
  }
  function paintAtts() {
    if (!c) return;
    const cur = c;
    cur.attsEl.replaceChildren(...cur.atts.map((a) => {
      const drop = () => { cur.atts.splice(cur.atts.indexOf(a), 1); a.ac?.abort(); if (a.token) unlink(cur, a); paintAtts(); touch(); };
      a.bar = a.pending ? h('progress.att-progress', { max: '1', value: a.done || 0, 'aria-label': t('Envoi de « {0} »', attName(a)) }) : null;
      return h('div.att', { class: a.pending ? 'is-pending' : a.gone || a.failed ? 'is-gone' : '' },
        icon(a.link ? 'link' : a.type?.startsWith('image/') ? 'image' : 'draft', 16), h('span.att-name', attName(a)),
        h('span.muted', a.pending ? (a.waits = h('span', shareOf(a))) : a.gone ? t('introuvable') : a.failed ? t('non envoyée') : a.wait ? t('{0}, gardée ici', fmtSize(a.size || 0))
          : a.link ? t('{0}, en lien', fmtSize(a.size || 0)) : fmtSize(a.size || 0)),
        a.failed && h('button.linkbtn', { type: 'button', title: a.failed, onclick: () => deposit(cur, a) }, t('Réessayer')),
        ibtn('x', a.pending ? t('Annuler l’envoi de « {0} »', a.name) : t('Retirer {0}', a.name), drop), a.bar);
    }));
  }
  const shareOf = (a) => (a.done > 0 ? `${Math.floor(a.done * 100)} %` : t('envoi…'));
  // Dépose une pièce. Coupée en route, elle reste là : on la renvoie d'un geste, ou quand le réseau revient.
  async function deposit(cur, a) {
    if (a.pending) return;
    if (waits()) { a.wait = true; if (c === cur) { paintAtts(); touch(); } return; }
    Object.assign(a, { pending: true, failed: '', wait: false, done: 0, ac: new AbortController() });
    if (c === cur) paintAtts();
    const shown = (n) => { a.done = n; if (a.bar) a.bar.value = n; if (a.waits) a.waits.textContent = shareOf(a); };
    try {
      if (a.link) {
        // En lien : le fichier part sur le serveur Harfang, et le lien s'écrit dans le texte.
        const r = await sendLinked(a, ctx.fileLinks(), { signal: a.ac.signal, onProgress: shown });
        a.pending = false; a.ready = true;
        if (c === cur) placeLink(cur, a, r);
      } else {
        const r = await upload(a.file, cur.run.base, { signal: a.ac.signal, onProgress: (n, all) => shown(all ? Math.min(1, n / all) : 0) });
        a.blobId = r.blobId; a.pending = false;
      }
      if (c === cur) touch();
    } catch (e) {
      a.pending = false;
      if (e.aborted) return; // retirée entre-temps
      if (e.net && waits()) { a.wait = true; if (c === cur) { paintAtts(); touch(); } return; }
      cur.moved = null; // l'autre brouillon, lui, l'a encore
      if (e.net || e.unsure) a.failed = t(e.message);
      else cur.atts.splice(cur.atts.indexOf(a), 1);
      toast(t('Échec de l’envoi de « {0} » : {1}', a.name, t(e.message)), { error: true });
    }
    if (c === cur) paintAtts();
  }
  // « link » : la personne a demandé de les envoyer en lien. Sinon, ceux que le serveur de courriel refuserait sont proposés en lien,
  // si Harfang le permet (voir gros.js) ; les autres partent tout de suite.
  async function addFiles(files, { link = false } = {}) {
    const cur = c, most = ctx.maxUpload(), info = ctx.fileLinks?.() || null;
    const add = (file, extra = {}) => { const a = { name: file.name, type: file.type || 'application/octet-stream', size: file.size, file, ...extra }; cur.atts.push(a); return deposit(cur, a); };
    const big = files.filter((f) => link || f.size > most), going = files.filter((f) => !big.includes(f)).map((f) => add(f));
    const fit = info ? big.filter((f) => f.size <= info.max) : [];
    for (const f of big.filter((x) => !fit.includes(x))) {
      toast(!info ? t('« {0} » dépasse la taille permise ({1}).', f.name, fmtSize(most)) : f.size > most ? t('« {0} » dépasse aussi la taille permise pour un lien ({1}).', f.name, fmtSize(info.max))
        : t('« {0} » dépasse la taille permise pour un lien ({1}).', f.name, fmtSize(info.max)), { error: true });
    }
    const line = caretLine(cur), days = fit.length ? await askLink(fit, info, { big: !link, limit: most }) : 0;
    if (days && c === cur) going.push(...fit.map((f) => add(f, { link: true, days, at: line })));
    await Promise.all(going);
  }
  // Le lien d'un fichier arrivé : après la ligne où l'on écrivait en le choisissant (« a.at »), sinon en haut du texte.
  function placeLink(cur, a, r) {
    a.url = linkUrl(ctx.fileLinks(), a.token);
    const box = document.createElement('div');
    box.innerHTML = linkHtml(a, a.url, r.until);
    a.said = box.textContent;
    insertBlock(cur, box.innerHTML, a.at);
    touch();
  }
  // La ligne du texte (un enfant direct de l'éditeur) où est le curseur, hors du message cité ; ou null.
  function caretLine(cur) {
    const sel = getSelection();
    if (!cur?.editor || !sel?.rangeCount) return null;
    const r = sel.getRangeAt(0);
    let n = r.startContainer === cur.editor ? cur.editor.childNodes[Math.max(0, r.startOffset - 1)] : r.startContainer;
    if (!n || n === cur.editor || !cur.editor.contains(n)) return null;
    while (n.parentNode !== cur.editor) n = n.parentNode;
    return n.nodeType === 1 && (n.matches('.harfang-cite') || n.querySelector('.harfang-cite')) ? null : n;
  }
  // Un paragraphe ajouté au texte, sans déplacer le curseur : après « line », sinon en haut (au-dessus de la signature et du
  // message cité).
  function insertBlock(cur, html, line = null) {
    const box = document.createElement('div');
    box.innerHTML = html;
    const nodes = [...box.childNodes];
    if (line?.isConnected && line.parentNode === cur.editor) line.after(...nodes); else cur.editor.prepend(...nodes);
  }
  // Retirer une pièce en lien : le fichier quitte le serveur, et son lien quitte le texte (le paragraphe entier, s'il est intact).
  function unlink(cur, a) {
    dropLink(a.token).catch(() => {});
    if (!a.url) return;
    for (const x of cur.editor.querySelectorAll('a[href]')) {
      if (x.getAttribute('href') !== a.url) continue;
      const p = x.closest('p');
      if (p && cur.editor.contains(p) && p.textContent === a.said) p.remove(); else x.remove();
    }
  }
  // Partager ses disponibilités : les moments libres choisis s'écrivent après la ligne où l'on était.
  async function shareTimes() {
    const cur = c, line = caretLine(cur);
    const html = await pickSlots({ me: ctx.identities().map((i) => String(i.email || '').toLowerCase()), accountId: cur.acc });
    if (!html || c !== cur) return;
    insertBlock(cur, html, line);
    touch();
  }
  // Choisir des fichiers à envoyer en lien, même petits.
  function pickForLink() {
    const input = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { addFiles([...input.files], { link: true }); input.remove(); }, oncancel: () => input.remove() });
    document.body.append(input);
    input.click();
  }

  // « Me rappeler si personne ne répond » : noté sur le brouillon, puis sur le message envoyé.
  const wanted = (cur) => (cur.nudge > Date.now() && ctx.canNudge?.() ? nudgeWords(cur.nudge) : {});
  function setNudge(ms) {
    if (!c) return;
    c.nudge = ms;
    paintNudge(); touch();
  }
  // Importance et accusé de lecture : choisis dans « Options du message », rappelés sous les destinataires, retirés d'un geste.
  function optionsMenu(anchor) {
    const cur = c;
    menu(anchor, [
      { label: t('Importance haute'), checked: cur.importance === 'high', fn: () => setFlag(cur, 'importance', cur.importance === 'high' ? '' : 'high') },
      { label: t('Importance basse'), checked: cur.importance === 'low', fn: () => setFlag(cur, 'importance', cur.importance === 'low' ? '' : 'low') },
      '-',
      { label: t('Demander un accusé de lecture'), checked: cur.receipt, fn: () => setFlag(cur, 'receipt', !cur.receipt) },
      ...(ctx.fileLinks?.() ? ['-', { label: t('Joindre un fichier en lien…'), icon: 'link', fn: pickForLink }] : []),
    ]);
  }
  function setFlag(cur, key, value) {
    if (cur !== c) return;
    cur[key] = value;
    paintFlags(); touch();
  }
  function paintFlags() {
    const cur = c;
    const chip = (label, off, cls = '') => h('span.comp-flag', { class: cls }, h('span', label),
      h('button.ibtn', { type: 'button', title: t('Retirer {0}', label), 'aria-label': t('Retirer {0}', label), onclick: off }, icon('x', 14)));
    cur.flagsEl.replaceChildren(...[
      cur.importance && chip(cur.importance === 'high' ? t('Importance haute') : t('Importance basse'), () => setFlag(cur, 'importance', ''), cur.importance === 'high' ? 'is-high' : ''),
      cur.receipt && chip(t('Accusé de lecture demandé'), () => setFlag(cur, 'receipt', false)),
    ].filter(Boolean));
    cur.flagsEl.hidden = !cur.importance && !cur.receipt;
  }
  function paintNudge() {
    const cur = c;
    cur.nudgeEl.replaceChildren(...(cur.nudge ? [icon('bell', 14), h('span', nudgeLabel(cur.nudge)), h('button.ibtn', { type: 'button', title: t('Ne plus me le rappeler'), 'aria-label': t('Ne plus me le rappeler'), onclick: () => setNudge(0) }, icon('x', 14))] : []));
    cur.nudgeEl.hidden = !cur.nudge;
    cur.el?.querySelector('.comp-bell')?.setAttribute('aria-pressed', String(!!cur.nudge));
  }
  // Le message tel qu'on l'enregistre, et les pièces qu'il emporte (pour les retrouver ensuite dans le brouillon).
  function packed(cur) {
    const ident = ctx.identities().find((i) => i.id === cur.identityId) || ctx.identities()[0];
    const { html, parts, pics, short } = inlineImages(cur), atts = cur.atts.filter((a) => a.blobId), text = plainText(cur.editor);
    const files = [...parts, ...atts.map((a) => ({ blobId: a.blobId, name: a.name, type: a.type, disposition: 'attachment' }))];
    return { pics, atts, short, subject: cur.subject, text, email: {
      mailboxIds: { [cur.box]: true }, keywords: { $draft: true, $seen: true, ...wanted(cur) },
      // Ni valeur nulle ni liste vide : certains serveurs les refusent à la création.
      from: [addr({ name: ident.name, email: ident.email })], ...(ident.replyTo?.length ? { replyTo: ident.replyTo.filter((a) => a?.email).map(addr) } : {}),
      ...(cur.to.length ? { to: cur.to.map(addr) } : {}), ...(cur.cc.length ? { cc: cur.cc.map(addr) } : {}), ...(cur.bcc.length ? { bcc: cur.bcc.map(addr) } : {}),
      subject: cur.subject, ...(cur.refs || {}),
      // L'importance, et la demande d'accusé de lecture : à l'adresse d'envoi.
      ...importanceProps(cur.importance), ...(cur.receipt ? { [RECEIPT_SET]: [addr({ name: ident.name, email: ident.email })] } : {}),
      bodyValues: { t: { value: text }, h: { value: `<div style='${fontCss()}'>${html}</div>` } },
      textBody: [{ partId: 't', type: 'text/plain' }], htmlBody: [{ partId: 'h', type: 'text/html' }],
      ...(files.length ? { attachments: files } : {}),
    } };
  }
  const done = (cur) => { dropRescue(cur.safe, true); if (cur.nudge) ctx.nudged?.(); };
  // ----- sans réseau (voir attente.js) -----
  const waits = () => !!ctx.canWait?.() && netDown();
  // Le message tout entier, tel qu'il partira, et de quoi le rouvrir. Les pièces qui ne sont pas encore sur le serveur y sont ; celles qui
  // y sont déjà aussi, quand on les a : le serveur peut les oublier d'ici là.
  async function parcel(cur, kind, holdUntil) {
    place(cur);
    const files = [], shadow = { ...cur, pics: new Map(cur.pics), atts: [] }, kept = (id) => String(id).startsWith('reserve:');
    const shelf = async (file, blobId = '') => { const id = blobId || `reserve:${files.length}`; files.push({ id, ...(blobId ? { spare: true } : {}), name: file.name || 'image', type: file.type || 'application/octet-stream', data: await file.arrayBuffer() }); return id; };
    for (const img of loose(cur)) {
      const src = img.getAttribute('src'), known = shadow.pics.get(src);
      if (known?.blobId || known?.plain) continue;
      const file = known?.file || dataFile(src) || await imageFile(img).catch(() => null);
      if (!file) continue;
      shadow.pics.set(src, spacer(src, file) ? { plain: true } : { blobId: await shelf(file), file });
    }
    for (const p of cur.pics.values()) if (p.blobId && p.file) await shelf(p.file, p.blobId).catch(() => {});
    for (const a of cur.atts) {
      if (a.blobId && a.file) await shelf(a.file, a.blobId).catch(() => {}); // le fichier a pu être déplacé sur l'appareil
      if (a.blobId) shadow.atts.push(a); else if (a.file) shadow.atts.push({ name: a.name, type: a.type, size: a.size, blobId: await shelf(a.file) });
    }
    const pack = packed(shadow), ident = ctx.identities().find((i) => i.id === cur.identityId) || ctx.identities()[0], copy = cur.editor.cloneNode(true), pics = [];
    for (const img of copy.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '', known = shadow.pics.get(keyOf(src)), p = blobOf(src);
      if (known?.blobId && kept(known.blobId)) img.setAttribute('src', named(await dataUrl(known.file), known.file.name));
      else if (known?.blobId) { pics.push({ blobId: known.blobId }); img.setAttribute('src', blobUrl(known.blobId, p?.name || 'image', p?.type || known.file?.type || 'image/png', false, cur.run.base)); } else if (LOOSE.test(src) && !known?.plain) img.remove();
    }
    const all = [...cur.to, ...cur.cc, ...cur.bcc].map(addr);
    return {
      id: rescueId(), kind, owner: prefs.owner, base: cur.run.base, caps: [...cur.run.caps], acc: cur.acc, at: Date.now(), holdUntil: holdUntil?.getTime() || 0,
      // Son numéro est choisi ici : si un essai reste sans réponse, on saura s'il a abouti.
      email: { ...pack.email, messageId: [`${crypto.randomUUID()}@${ident.email.split('@').pop() || 'harfang.invalid'}`] }, files,
      identityId: cur.identityId || '', from: ident.email, rcpt: all.map((a) => a.email), marks: wanted(cur), box: cur.box, sentId: cur.sentId,
      orig: cur.orig && cur.mode !== 'draft' ? { id: cur.orig.id, mode: cur.mode } : null, drop: [cur.draftId, ...cur.old].filter(Boolean),
      lost: [...cur.lost, ...(cur.busy ? [{ subject: cur.subject, text: pack.text }] : [])].slice(-5).map((x) => ({ subject: x.subject, text: flat(x.text) })),
      edit: { mode: cur.mode, to: cur.to.map(addr), cc: cur.cc.map(addr), bcc: cur.bcc.map(addr), subject: cur.subject, html: copy.innerHTML, pics, identityId: cur.identityId, refs: cur.refs, draftId: cur.draftId, origId: cur.orig?.id || '', nudge: cur.nudge,
        importance: cur.importance, receipt: cur.receipt,
        atts: shadow.atts.map((a) => ({ name: a.name, type: a.type, size: a.size, ...(kept(a.blobId) ? { file: a.blobId } : { blobId: a.blobId }) })) },
      made: '', triedAt: 0, askedAt: 0, why: '',
    };
  }
  // Rend vrai si le message est gardé ; sinon (plus de place sur l'appareil…), il reste à l'écran.
  async function wait(cur, kind, holdUntil = null) {
    try { await ctx.wait(await parcel(cur, kind, holdUntil)); } catch (e) {
      cur.sending = false;
      toast(t('Ce message n’a pas pu être gardé sur cet appareil : {0}', e?.message || e?.name || ''), { error: true });
      return false;
    }
    for (const a of cur.atts) a.ac?.abort();
    cur.dirty = false;
    if (c === cur) leave();
    done(cur);
    if (kind === 'send') ctx.remember([...cur.to, ...cur.cc, ...cur.bcc]);
    return true;
  }
  const draftBox = () => ctx.role('drafts') || ctx.role('sent') || ctx.role('inbox');
  const place = (cur) => { cur.box ||= draftBox().id; cur.sentId ||= ctx.role('sent')?.id || ''; };

  async function save(force = false, cur = c, keep = false) {
    if (!cur || cur.busy || (cur.sending && !force) || (!cur.dirty && !force)) return;
    if (waits() && !force) { shelterNow(); if (c === cur) setStatus(t('Gardé sur cet appareil')); return; } // au retour du réseau
    cur.busy = true; cur.dirty = false;
    try {
      place(cur);
      // La page se ferme peut-être : pas le temps de vérifier quoi que ce soit, on enregistre sans rien retirer de douteux.
      // Une image encore en route n'empêche pas d'enregistrer le texte : elle sera dans la version suivante.
      const images = embed(cur);
      if (force && !keep) await images; else images.catch(() => {});
      if (!keep) await tidy(cur);
      if (cur.already && !cur.sending && !cur.told) { cur.told = true; toast(t('Ce message a déjà été envoyé. Ce que vous écrivez ici devient un nouveau brouillon.'), { timeout: 15000 }); }
      try { await store(cur, keep); } catch (e) {
        if (keep || !(await restock(cur, e))) throw e;
        await store(cur);
      }
      if (!cur.dirty) dropRescue(cur.safe);
      const rest = settle(cur, keep).catch(() => {}); // sinon, au prochain enregistrement
      if (cur.short) { cur.dirty = true; embed(cur).then(() => { if (c === cur && cur.dirty) autosave(); }, () => retry()); }
      if (c === cur && !cur.sending) setStatus(t('Brouillon enregistré à {0}', new Date().toLocaleTimeString(lang() === 'fr' ? 'fr-CA' : 'en-CA', { hour: '2-digit', minute: '2-digit' })));
      if (!cur.sending) await rest;
    } catch (e) {
      cur.dirty = true;
      if (c === cur) setStatus(waits() ? t('Gardé sur cet appareil') : t('Brouillon non enregistré'));
      throw e;
    } finally {
      cur.busy = false;
    }
  }
  // Chaque enregistrement crée une nouvelle version. La précédente n'est retirée qu'ensuite (voir « settle ») : si le
  // serveur refuse la nouvelle (plus de place, pièce introuvable…), il reste au moins celle-là.
  async function store(cur, keep = false) {
    const pack = packed(cur);
    let r;
    try { r = await cur.run([['Email/set', { accountId: cur.acc, create: { d: pack.email } }, 's']], [], { keep }); } catch (e) {
      if (e.unsure) cur.lost.push({ ...pack, after: cur.draftId });
      throw e;
    }
    if (cur.draftId) { cur.old.push(cur.draftId); (cur.past ||= new Set()).add(cur.draftId); }
    cur.draftId = r.s.created.d.id; cur.seenAt = Date.now(); cur.short = pack.short;
    cur.pack = pack.pics.length || pack.atts.length ? pack : null;
  }
  // La nouvelle version est enregistrée : on retire les précédentes (une ancienne déjà disparue n'est pas un échec), et
  // ses pièces remplacent, pour la suite, celles d'où elles venaient : un dépôt qui finit par expirer, ou la version
  // précédente, qui n'existe plus.
  async function settle(cur, keep = false) {
    const { pack, draftId, moved } = cur, gone = cur.doubt ? [] : [...cur.old];
    if (moved && !cur.atts.some((a) => a.pending)) {
      cur.moved = null;
      moved.run([['Email/set', { accountId: moved.acc, destroy: [moved.draftId] }, 'x']], [], { soft: ['x'] }).catch(() => {});
    }
    if (!pack && !gone.length) return;
    const r = await cur.run([
      ...(pack ? [['Email/get', { accountId: cur.acc, ids: [draftId], properties: ['attachments', 'htmlBody'] }, 'e']] : []),
      ...(gone.length ? [['Email/set', { accountId: cur.acc, destroy: gone }, 'x']] : [])], [], { soft: ['x'], keep });
    cur.old = cur.old.filter((id) => !gone.includes(id));
    if (!pack || cur.pack !== pack) return;
    const m = r.e.list[0];
    const left = [...(m?.attachments || []), ...(m?.htmlBody || []).filter((x) => x.type?.startsWith('image/'))].filter((x) => x.blobId);
    const take = (test) => { const i = left.findIndex(test); return i < 0 ? null : left.splice(i, 1)[0].blobId; };
    for (const { key, cid } of pack.pics) {
      const id = take((x) => String(x.cid || '').replace(/^<|>$/g, '') === cid), pic = cur.pics.get(key);
      if (id && pic) pic.blobId = id;
    }
    for (const a of pack.atts) a.blobId = take((x) => x.name === a.name) || a.blobId;
    cur.pack = null;
  }
  // Avant de remplacer ou de retirer une ancienne version : où en est-elle vraiment ? On ne retire jamais un message parti.
  async function tidy(cur) {
    place(cur);
    if (cur.lost.length) await recover(cur);
    if (cur.pack) await settle(cur);
    if (!cur.doubt) return;
    const ids = [cur.draftId, ...cur.old].filter(Boolean);
    if (ids.length) {
      // Une question par version (chez IMAP, l'identifiant rendu peut différer de celui qu'on demande), dix à la fois.
      const r = {};
      for (let n = 0; n < ids.length; n += 10) Object.assign(r, await cur.run(ids.slice(n, n + 10).map((id, i) => ['Email/get', { accountId: cur.acc, ids: [id], properties: ['mailboxIds', 'keywords'] }, 'e' + (n + i)])));
      const is = new Map(ids.map((id, i) => [id, fate(cur, r['e' + i].list[0])]));
      const last = cur.draftId && is.get(cur.draftId);
      if (last === 'sent' || (last === 'gone' && cur.tried)) cur.already = true;
      cur.old = cur.old.filter((id) => is.get(id) === 'draft');
      if (last && last !== 'draft') cur.draftId = null;
    }
    cur.doubt = false; cur.seenAt = Date.now();
  }
  const fate = (cur, m) => {
    if (!m) return 'gone';
    const sent = cur.sentId && cur.sentId !== cur.box;
    if (sent && m.mailboxIds?.[cur.sentId]) return 'sent';
    if (![cur.box, ...cur.home].some((id) => m.mailboxIds?.[id])) return 'elsewhere';
    return sent || m.keywords?.$draft ? 'draft' : 'sent';
  };
  // Un enregistrement dont la réponse s'est perdue a peut-être eu lieu. On retrouve alors cette version-là parmi les
  // derniers brouillons (même objet, même texte), comme si la réponse était arrivée : il n'en restera pas deux.
  async function recover(cur) {
    const r = await cur.run([
      ['Email/query', { accountId: cur.acc, filter: { inMailbox: cur.box }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 10 }, 'q'],
      ['Email/get', { accountId: cur.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'keywords', 'textBody', 'bodyValues'], fetchTextBodyValues: true, maxBodyValueBytes: 12000 }, 'e']]);
    const known = new Set([cur.draftId, ...cur.old]);
    const text = (m) => flat((m.textBody || []).map((p) => m.bodyValues?.[p.partId]?.value || '').join(''));
    for (const pack of cur.lost) {
      if (!flat(pack.text) && !pack.subject) continue;
      const m = r.e.list.find((x) => !known.has(x.id) && x.keywords?.$draft && (x.subject || '') === pack.subject && text(x) === flat(pack.text));
      if (!m) continue;
      known.add(m.id);
      if (pack.after !== cur.draftId) { cur.old.push(m.id); continue; } // une version plus récente a été enregistrée depuis
      if (cur.draftId) cur.old.push(cur.draftId);
      for (const x of cur.lost) if (x.after === cur.draftId) x.after = m.id;
      cur.draftId = m.id; cur.pack = pack.pics.length || pack.atts.length ? pack : null;
    }
    cur.lost = [];
  }
  // Le serveur n'a plus une pièce (dépôt expiré, Harfang redémarré) : on la dépose de nouveau, si on l'a encore. Rend vrai
  // s'il faut réessayer. Ce qu'on n'a plus est montré comme perdu, plutôt que d'empêcher d'enregistrer le texte.
  async function restock(cur, e) {
    if (!e.jmap || !(e.jmap.type === 'blobNotFound' || /blob|attachment/i.test(e.message + e.jmap.properties.join()))) return false;
    const told = (id) => e.jmap.notFound.includes(id) || e.message.includes(id);
    const all = [...cur.pics.values(), ...cur.atts].filter((x) => x.blobId);
    const missing = all.filter((x) => told(x.blobId));
    let changed = false;
    for (const x of missing.length ? missing : all) {
      if (!missing.length && (await fetch(blobUrl(x.blobId, x.name || 'image', x.type || '', true, cur.run.base), { cache: 'no-store' }).catch(() => null))?.status !== 404) continue;
      changed = true;
      const data = await x.file?.arrayBuffer().catch(() => null); // le fichier a pu être déplacé ou modifié sur l'appareil
      const back = data && await upload(new File([data], x.file.name, { type: x.file.type }), cur.run.base).catch((err) => { if (err.unsure) throw err; return null; });
      if (back) { x.blobId = back.blobId; continue; }
      if (cur.atts.includes(x)) { x.blobId = ''; x.gone = true; toast(t('La pièce « {0} » n’existe plus sur le serveur : retirez-la, ou joignez-la de nouveau.', x.name), { error: true }); continue; }
      for (const [key, pic] of cur.pics) if (pic === x) {
        cur.pics.delete(key);
        for (const img of cur.editor.querySelectorAll('img')) if (keyOf(img.getAttribute('src') || '') === key) { img.remove(); toast(t('Une image du texte n’existe plus sur le serveur : elle a été retirée.'), { error: true }); }
      }
    }
    if (changed && c === cur) paintAtts();
    return changed;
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
      ...(ctx.canNudge?.() ? ['-', { label: t('Me rappeler si personne ne répond…'), icon: 'bell', fn: () => nudgeMenu(anchor, setNudge, c?.nudge) }] : []),
    ].filter(Boolean));
  }
  // Envois retenus par le délai d'annulation, et envois en cours. Avant de changer de compte de courriel ou de se
  // déconnecter, les premiers partent tout de suite, et on attend le résultat des autres.
  const waiting = new Set(), going = new Set();
  const flush = async () => (await Promise.all([...[...waiting].map((fire) => fire()), ...going])).every(Boolean);
  // La réponse à un envoi s'est perdue en route. Le message est-il parti ? Le serveur le sait : un message envoyé quitte
  // les brouillons. Rend vrai, faux, ou null si le serveur reste injoignable.
  async function whether(cur) {
    let still = 0;
    for (const ms of [1200, 2800, 5500, 12000, 20000]) {
      await pause(ms);
      try {
        const is = fate(cur, (await cur.run([['Email/get', { accountId: cur.acc, ids: [cur.draftId], properties: ['mailboxIds', 'keywords'] }, 'e']])).e.list[0]);
        if (is === 'sent' || is === 'gone') return true;
        if (++still > 1) return false;
      } catch {}
    }
    return null;
  }
  // Envoie (« ask »). Rend ce qu'il faut en dire : rangé ou non dans les éléments envoyés, et les destinataires refusés.
  async function submit(cur, ask) {
    let filed = true, done = null;
    try { done = await ask(); } catch (e) {
      if (e.unsure) {
        if (c === cur) setStatus(t('Vérification de l’envoi…'));
        toast(t('Réseau interrompu : Harfang vérifie si le message est parti.'));
        const gone = await whether(cur);
        if (gone === null) throw Object.assign(new Error('Connexion perdue pendant l’envoi : Harfang ne sait pas si le message est parti.'), { unknown: true });
        if (!gone) throw e;
      } else if (e.jmap?.method === 'Email/set') { filed = false; done = e.jmap.done; }
      // Le serveur d'envoi a tout reçu, puis la connexion a été coupée avant sa réponse : personne ne peut dire s'il l'a envoyé.
      else if (e.jmap?.type === 'sendUnknown') { cur.maybe = true; throw Object.assign(new Error('Le serveur d’envoi a reçu tout le message, puis la connexion a été coupée avant sa réponse : il est peut-être parti.'), { maybe: true }); } else throw e;
    }
    const refused = Object.entries(done?.x?.created?.sub?.deliveryStatus || {}).filter(([, d]) => d?.delivered === 'no').map(([email, d]) => [email, d.smtpReply || '']);
    // Marquer l'original comme répondu est un plus : s'il a disparu entre-temps, l'envoi reste un succès.
    if (cur.orig && cur.mode !== 'draft') cur.run([['Email/set', { accountId: cur.acc, update: { [cur.orig.id]: { [cur.mode === 'forward' ? 'keywords/$forwarded' : 'keywords/$answered']: true } } }, 'k']], [], { soft: ['k'] }).catch(() => {});
    const no = new Set(refused.map(([email]) => email.toLowerCase()));
    ctx.remember([...cur.to, ...cur.cc, ...cur.bcc].filter((a) => !no.has(a.email.toLowerCase())));
    return { filed, refused };
  }
  // Le résultat d'un envoi. Un destinataire refusé, ou un doute, reste affiché jusqu'à ce qu'on le ferme.
  const STAY = 15 * 60e3;
  function announce({ filed, refused }, when = null) {
    if (refused.length) {
      const list = h('ul.refused', refused.map(([email, why]) => h('li', h('b', email), why && h('small', why))));
      return toast(t('Message envoyé, sauf à : {0}', refused.map(([email]) => email).join(', ')), { error: true, timeout: STAY,
        action: { label: t('Détails'), fn: () => dialog({ title: t('Message envoyé en partie'), ok: t('Fermer'), cancel: null, body: h('div.stackgap', h('p', t('Le serveur d’envoi a refusé ces adresses. Les autres destinataires ont reçu le message.')), list) }) } });
    }
    return toast(when ? t('Envoi programmé : {0}', fullDate(when.toISOString())) : filed ? t('Message envoyé') : t('Message envoyé, mais il n’a pas pu être classé dans les éléments envoyés.'));
  }
  function failed(cur, e) {
    if (e.maybe) toast(`${t(e.message)} ${t('Demandez au destinataire avant de le renvoyer.')} ${c === cur ? '' : t('Le message est resté dans les brouillons.')}`.trim(), { error: true, timeout: STAY });
    else if (e.unknown) toast(`${t(e.message)} ${c === cur ? t('Quand le réseau sera revenu, envoyez de nouveau : Harfang vérifiera d’abord.') : t('Vérifiez dans les éléments envoyés avant de le renvoyer.')}`, { error: true, timeout: STAY });
    else toast(t('Envoi impossible : {0}', t(e.message)) + (c === cur ? '' : ' ' + t('Le message est resté dans les brouillons.')), { error: true });
  }
  // Pendant l'envoi, le texte ne bouge plus : ce qui part est ce qu'on voit. S'il échoue, le curseur retrouve sa place.
  function hold(cur) {
    const typing = document.activeElement, sel = getSelection(), place2 = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const parts = [...cur.el.querySelectorAll('.comp-fields, .comp-tools, .comp-editor, .comp-atts')], btns = [...cur.el.querySelectorAll('.comp-bar button')].filter((b) => !b.dataset.close && !b.disabled);
    for (const n of parts) n.inert = true;
    for (const b of btns) b.disabled = true;
    return () => {
      for (const n of parts) n.inert = false;
      for (const b of btns) b.disabled = false;
      if (c !== cur || !typing?.isConnected || document.activeElement !== document.body) return;
      typing.focus({ preventScroll: true });
      if (place2 && typing.isContentEditable && typing.contains(place2.startContainer)) { sel.removeAllRanges(); sel.addRange(place2); }
    };
  }
  // De quoi reconnaître, plus tard, si le message a changé depuis.
  const print = (cur) => JSON.stringify([cur.to, cur.cc, cur.bcc, cur.subject, cur.editor.innerHTML, cur.atts.map((a) => a.name)]);
  // « archive » : envoyer et archiver (voir archived).
  async function send(holdUntil = null, archive = false) {
    const cur = c;
    if (!(holdUntil instanceof Date)) holdUntil = null; // appelé aussi par un clic ou un raccourci clavier
    archive = archive === true && !holdUntil;
    if (!cur || cur.sending) return;
    if (holdUntil && !(holdUntil.getTime() > Date.now() + 60e3 && holdUntil.getTime() < Date.now() + ctx.maxDelay() * 1000)) return toast(t('Cette date est trop proche ou trop lointaine pour un envoi différé.'), { error: true });
    const okAll = [cur.fields.to, cur.fields.cc, cur.fields.bcc].map((f) => f.commit()).every(Boolean);
    if (!okAll) return toast(t('Une adresse est invalide. Corrigez-la avant d’envoyer.'), { error: true });
    if (!cur.to.length && !cur.cc.length && !cur.bcc.length) { cur.fields.to.input.focus(); return toast(t('Ajoutez au moins un destinataire.'), { error: true }); }
    if (cur.atts.some((a) => a.pending) && !waits()) return toast(t('Attendez la fin de l’envoi des pièces jointes.'));
    const stuck = cur.atts.find((a) => a.failed || a.wait);
    if (stuck && !waits()) return toast(t('La pièce « {0} » n’a pas été envoyée : réessayez, ou retirez-la.', stuck.name), { error: true });
    cur.sending = true;
    if (prefs.attachCheck !== 'off' && !cur.atts.length && mentionsFile(cur) && !(await confirmDialog(t('Pièce jointe oubliée ?'), t('Votre message parle d’une pièce jointe, mais il n’en a pas.'), t('Envoyer quand même'), false))) { cur.sending = false; if (cur.dirty) autosave(); cur.el.querySelector('.comp-attach')?.focus(); return; }
    if (!cur.subject.trim() && !(await confirmDialog(t('Envoyer sans objet ?'), t('Ce message n’a pas d’objet.'), t('Envoyer quand même'), false))) { cur.sending = false; if (cur.dirty) autosave(); return; }
    // Sans réseau : il attend sur cet appareil, et partira de lui-même.
    if (waits()) { if ((await wait(cur, 'send', holdUntil)) && archive) archived(cur); return; }
    const release = hold(cur), job = deliver(cur, holdUntil, archive);
    going.add(job);
    setStatus(t('Envoi…'));
    const ok = await job;
    going.delete(job);
    if (ok) return;
    cur.sending = false;
    release();
    if (c === cur && cur.dirty) autosave();
  }
  // Envoyer et archiver : la conversation part aux archives une fois l'envoi accepté (ou mis de côté, sans réseau). « said » : le
  // résultat de l'envoi, annoncé avec ; sans lui, l'envoi attend encore (délai d'annulation, réseau), et rien n'est dit si tout va
  // bien. Rend de quoi remettre la conversation où elle était, ou null.
  async function archived(cur, said = null) {
    let back = null;
    try { back = await ctx.archiveReplied?.(cur); } catch (e) {
      if (said) announce(said);
      toast(t('La conversation n’a pas pu être archivée : {0}', t(e.message)), { error: true });
      return null;
    }
    const undo = { label: t('Désarchiver'), fn: () => back().catch((e) => toast(t(e.message), { error: true })) };
    if (said && !back) announce(said);
    else if (said) toast(said.filed ? t('Message envoyé, et la conversation archivée') : t('Message envoyé, mais il n’a pas pu être classé dans les éléments envoyés. La conversation est archivée.'), { timeout: 9000, action: undo });
    else if (back && waits()) toast(t('Conversation archivée'), { action: undo });
    return back;
  }
  // L'envoi lui-même. Rend faux s'il n'a pas eu lieu : le message reste ouvert, ou dans les brouillons.
  async function deliver(cur, holdUntil, archive = false) {
    const closed = () => { if (c === cur) { leave(); } };
    try {
      while (cur.busy) await pause(100);
      place(cur);
      // Un premier essai resté sans réponse, ou un message laissé un moment : il est peut-être déjà parti.
      if (cur.draftId && Date.now() - cur.seenAt > AWAY) cur.doubt = true;
      if (cur.doubt) await tidy(cur);
      if (cur.already) {
        if (cur.tried && cur.tried === print(cur)) { closed(); done(cur); announce({ filed: true, refused: [] }); ctx.sent(); return true; }
        if (!(await confirmDialog(t('Ce message est déjà parti'), t('Il a été envoyé lors d’un premier essai, ou depuis un autre appareil. L’envoyer encore une fois ?'), t('Envoyer encore'), false))) { if (c === cur) setStatus(''); return false; }
      }
      if (cur.maybe) {
        if (!(await confirmDialog(t('Ce message est peut-être déjà parti'), t('Au premier essai, le serveur d’envoi l’a reçu en entier, puis la connexion a été coupée avant sa réponse. L’envoyer encore une fois ?'), t('Envoyer encore'), false))) { if (c === cur) setStatus(''); return false; }
        cur.maybe = false;
      }
      await save(true, cur);
      if (cur.atts.some((a) => a.gone)) throw new Error('Une pièce jointe n’existe plus sur le serveur : retirez-la, ou joignez-la de nouveau.');
      if (!cur.identityId) cur.identityId = await ctx.ensureIdentity();
      if (!cur.identityId) throw new Error('Aucune identité d’envoi n’existe sur le serveur pour ce compte.');
      // Au nom d'une boîte partagée, la copie va à ses éléments envoyés.
      const by = ctx.identities().find((i) => i.id === cur.identityId);
      if (cur.sentId && by && ctx.sentFor) cur.sentId = ctx.sentFor(by.email) || cur.sentId;
      cur.already = false; cur.tried = '';
      const args = { accountId: cur.acc, create: { sub: { identityId: cur.identityId, emailId: cur.draftId } } };
      // Après l'envoi : le message quitte les brouillons pour les éléments envoyés. On remplace
      // les propriétés en entier plutôt que de les retoucher, ce que tous les serveurs acceptent.
      if (cur.sentId) args.onSuccessUpdateEmail = { '#sub': { mailboxIds: { [cur.sentId]: true }, keywords: { $seen: true, ...wanted(cur) } } };
      else args.onSuccessDestroyEmail = ['#sub'];
      if (holdUntil) {
        const ident = ctx.identities().find((i) => i.id === cur.identityId) || ctx.identities()[0];
        args.create.sub.envelope = { mailFrom: { email: ident.email, parameters: { HOLDUNTIL: holdUntil.toISOString().slice(0, 19) + 'Z' } }, rcptTo: [...cur.to, ...cur.cc, ...cur.bcc].map((a) => ({ email: a.email, parameters: null })) };
      }
      const delay = holdUntil ? 0 : Number(prefs.undoSend) || 0;
      if (!delay) {
        const said = await submit(cur, () => cur.run([['EmailSubmission/set', args, 'x']]));
        closed();
        // Un destinataire refusé : la conversation reste où elle est, le temps de s'en occuper.
        if (archive && !said.refused.length) await archived(cur, said); else announce(said, holdUntil);
        ctx.sent();
      } else {
        // Annuler l'envoi : Harfang garde le message le temps voulu, puis l'envoie, que la page soit encore ouverte ou non.
        const kept = await cur.run.hold([['EmailSubmission/set', args, 'x']], delay).catch((e) => { throw e.held ? Object.assign(new Error('Connexion perdue pendant l’envoi : Harfang ne sait pas si le message est parti.'), { unknown: true }) : e; });
        closed();
        ctx.sent();
        const unarchive = archive ? await archived(cur) : null; // un envoi annulé ou manqué la remet où elle était
        let out = null;
        const end = (ask) => (out ||= (async () => {
          clearTimeout(timer);
          let gone = true;
          try { announce(await submit(cur, ask)); } catch (e) { gone = false; failed(cur, e); unarchive?.().catch(() => {}); }
          waiting.delete(now);
          ctx.sent();
          return gone;
        })());
        const now = () => end(kept.now), timer = setTimeout(() => end(kept.result), delay * 1000);
        waiting.add(now);
        const undo = async () => {
          if (out) return;
          clearTimeout(timer);
          let back = null;
          try { back = await kept.cancel(); } catch { toast(t('Le serveur ne répond pas : l’envoi n’a pas pu être annulé.'), { error: true }); }
          if (!back) { if (back === false) toast(t('Trop tard : le message est déjà parti.'), { error: true }); return void end(kept.result); }
          out = Promise.resolve(true); waiting.delete(now);
          unarchive?.().catch(() => {});
          ctx.reopenDraft(cur.draftId);
        };
        toast(unarchive ? t('Envoi dans {0} secondes… La conversation est archivée.', delay) : t('Envoi dans {0} secondes…', delay), { timeout: delay * 1000, action: { label: undoLabel(), fn: undo } });
      }
      done(cur);
      return true;
    } catch (e) {
      // Le réseau a lâché avant l'envoi : le message attend qu'il revienne.
      if (e.net && !e.unknown && waits() && await wait(cur, 'send', holdUntil)) { if (archive) archived(cur); return true; }
      // Sans réponse du serveur : le prochain essai vérifiera d'abord, et rien ne retirera une copie peut-être envoyée.
      if (e.unknown) { cur.tried = print(cur); cur.doubt = true; }
      if (c === cur) setStatus(e.unknown || e.maybe ? t('Envoi à vérifier') : '');
      failed(cur, e);
      return false;
    }
  }

  async function discard(quiet = false) {
    const cur = c;
    if (!cur || cur.sending) return;
    const trash = ctx.role('trash');
    if (!quiet && (cur.dirty || cur.draftId) && !(await confirmDialog(t('Supprimer ce brouillon ?'), trash ? t('Il ira dans les éléments supprimés.') : t('Le texte rédigé sera perdu.'), t('Supprimer')))) return;
    while (cur.busy && !waits()) await pause(100);
    // Vers la corbeille, dans sa dernière version : on pourra l'y rouvrir. Sans corbeille, il est effacé.
    if (trash && cur.dirty && !waits()) await save(true, cur).catch(() => {});
    if (c === cur) { leave(); }
    for (const a of cur.atts) { a.ac?.abort(); if (a.token && !a.ready) dropLink(a.token).catch(() => {}); }
    done(cur);
    try {
      cur.doubt = true;
      if (!waits()) await tidy(cur); // un autre appareil l'a peut-être envoyé : on ne jette pas un message parti
      const drop = [...cur.old, ...(trash ? [] : [cur.draftId])].filter(Boolean);
      if (drop.length || cur.draftId) await cur.run([['Email/set', { accountId: cur.acc, ...(trash && cur.draftId ? { update: { [cur.draftId]: { mailboxIds: { [trash.id]: true } } } } : {}), ...(drop.length ? { destroy: drop } : {}) }, 's']], [], { soft: ['s'], spare: true });
    } catch {}
    ctx.sent();
  }

  // Ferme en gardant le brouillon s'il y a quelque chose à garder. Renvoie false s'il n'a pas pu être
  // enregistré : la rédaction reste alors ouverte, et celui qui voulait passer à autre chose y renonce.
  async function close(quiet = false) {
    const cur = c;
    if (!cur) return true;
    // Un envoi en cours se termine de lui-même ; son résultat sera annoncé.
    if (cur.sending) { leave(); return true; }
    const left = cur.atts.filter((a) => a.pending || a.failed || a.wait);
    // Sans réseau : ce qui est écrit, pièces comprises, est gardé ici, et sera un brouillon comme les autres à son retour.
    if (waits() && (cur.busy || cur.dirty || left.length)) return wait(cur, 'draft');
    if (left.length) {
      if (!(await confirmDialog(t('Fermer sans attendre les pièces jointes ?'), t('Elles ne sont pas encore sur le serveur : {0}. Le brouillon ne les aura pas.', left.map((a) => a.name).join(', ')), t('Fermer quand même')))) return false;
      if (c !== cur) return true;
      for (const a of left) { a.ac?.abort(); cur.atts.splice(cur.atts.indexOf(a), 1); }
    }
    if (cur.busy || cur.dirty) setStatus(t('Enregistrement…'));
    try {
      while (cur.busy) await pause(100);
      if (cur.dirty) { await save(true, cur); if (quiet !== true) toast(t('Brouillon enregistré')); }
    } catch (e) {
      if (e.net && waits()) return wait(cur, 'draft');
      toast(t('Brouillon non enregistré : {0}', t(e.message)) + ' ' + t('Votre texte reste ouvert ici.'), { error: true });
      return false;
    }
    if (c === cur) { leave(); }
    done(cur);
    if (cur.draftId) ctx.sent();
    return true;
  }

  // On part vers un autre compte : le message est enregistré, puis fermé. Rend de quoi le rouvrir, s'il y a lieu ; faux s'il n'a
  // pas pu être enregistré.
  async function park() {
    const cur = c;
    if (!cur) return null;
    const sending = cur.sending;
    if (!(await close(true))) return false;
    return cur.draftId && !sending ? { draftId: cur.draftId, subject: cur.subject.trim() } : null;
  }

  // Quitte la rédaction pour la reprendre ailleurs : le contenu a été repris par « peek ». Le brouillon est mis à
  // jour au passage, pour qu'il reste une copie quoi qu'il arrive ensuite.
  async function detach() {
    const cur = c;
    if (!cur) return null;
    while (cur.busy) await pause(100);
    if (cur.dirty) await save(true, cur).catch(() => {});
    if (c === cur) { leave(); }
    if (!cur.dirty) done(cur);
    cur.doubt = true;
    await tidy(cur).catch(() => { cur.draftId = null; });
    return { draftId: cur.draftId, run: cur.run, acc: cur.acc };
  }
  // Images du texte qui ne sont pas (encore) des pièces de ce message : reprises d'un autre compte ou d'un modèle, ou
  // copiées d'un courriel. On les dépose ici, si ce sont bien des images ; sinon elles ne partiraient pas.
  async function adoptImages() {
    const cur = c;
    if (!cur) return;
    let some = false;
    for (const img of [...cur.editor.querySelectorAll('img')]) {
      const src = img.getAttribute('src') || '', p = blobOf(src);
      if (p ? cur.pics.has(p.blobId) && p.base + '/blob/' === mailPath('/blob/') : /^(?:https?:|data:image\/)/i.test(src) || cur.pics.has(src)) continue;
      some = true;
      try {
        const file = await imageFile(img), id = (await upload(file, cur.run.base)).blobId;
        cur.pics.set(id, { blobId: id, file });
        img.setAttribute('src', blobUrl(id, 'image', file.type, false, cur.run.base));
      } catch { img.remove(); cur.moved = null; toast(t('Une image du texte n’a pas pu être reprise.'), { error: true }); }
    }
    if (some && c === cur) touch();
  }

  // Ce qui est déjà saisi, pour reprendre la rédaction depuis un autre compte de courriel.
  // Le texte sans la signature de ce compte (le bloc qui commence par « -- ») ni la ligne vide qui la précède.
  const bodyWithoutSignature = () => {
    if (!c.editor) return '';
    const copy = c.editor.cloneNode(true);
    // Les images sont désignées par la pièce qu'elles sont maintenant, dans la dernière version du brouillon.
    for (const img of copy.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '', p = blobOf(src), now = c.pics.get(keyOf(src));
      if (now?.blobId && !/^data:/i.test(src)) img.setAttribute('src', blobUrl(now.blobId, p?.name || 'image', p?.type || now.file?.type, false, c.run.base));
    }
    const sig = [...copy.children].reverse().find((d) => d.textContent.startsWith('-- ') || d.textContent.trim() === '--' || d.innerHTML.startsWith('-- <br>'));
    if (sig) { const prev = sig.previousElementSibling; if (prev && !prev.textContent.trim()) prev.remove(); sig.remove(); }
    return copy.textContent.trim() || copy.querySelector('img') ? copy.innerHTML : '';
  };
  async function peek() {
    const cur = c;
    if (!cur) return null;
    while (cur.busy) await pause(100);
    if (cur.dirty) await save(true, cur).catch(() => {});
    const own = new Set(hiddenCopies(c.identityId).map((a) => a.email.toLowerCase())); // celles de cette identité ne suivent pas
    return c === cur ? { to: c.to, cc: c.cc, bcc: c.bcc.filter((a) => !own.has(a.email.toLowerCase())), subject: c.subject, body: bodyWithoutSignature(), atts: c.atts.filter((a) => a.blobId || a.file).map((a) => ({ blobId: a.blobId || '', name: a.name, type: a.type, size: a.size, file: a.file })) } : null;
  }
  return { open, close, park, resume, peek, flush, detach, adoptImages, attach: (files) => addFiles(files), isOpen: () => !!c && !c.dock && !c.quiet, isActive: () => !!c, aside, dockFor: (phone) => { if (c?.dock === 'float' && phone) setDock('mini'); }, holds: (el) => !!c && !!el && (c.el.contains(el) || c.dockBar.contains(el)), isDirty: () => !!c?.dirty, isWaiting: () => waiting.size > 0 || going.size > 0, isSending: () => going.size > 0 };
}

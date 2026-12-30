// Ce qui attend de partir : un message envoyé, ou un brouillon fermé, sans réseau. Il est gardé tout entier sur cet appareil, et part une
// seule fois quand le réseau revient, Harfang ouvert (voir horsligne.js).
import { S, composer, fail, openDraft, renderRows, setView, switchAccount, syncSoon } from './app.js';
import { alone, offlineAble, onKept, onResume, resume, told } from './horsligne.js';
import { jmap, ref, upload } from './jmap.js';
import { L } from './local.js';
import { netDown } from './net.js';
import * as db from './reserve.js';
import { confirmDialog, dialog, fullDate, h, icon, prefs, shortDate, t, toast, who } from './ui.js';

const PATIENCE = 90e3;  // un essai sans réponse est peut-être encore en route : on lui laisse le temps d'aboutir
const AGAIN = 60e3;
const LONG_AGO = 60 * 86400e3;
const flat = (s) => String(s || '').replace(/\s+/g, '').slice(0, 1500);
// Rouvert par « Modifier » : l'envoi n'y touche plus (un temps seulement, au cas où la page se fermerait entre-temps). Et l'inverse :
// un envoi demandé, sans réponse encore, ne se modifie ni ne se supprime.
const OPENED = 10 * 60e3;
const reopened = (x) => Date.now() - (x.openAt || 0) < OPENED;
const leaving = (x) => !x.why && Date.now() - (x.askedAt || 0) < PATIENCE;
const tooLate = () => toast(t('Ce message est en train de partir : réessayez dans un instant.'), { timeout: 6000 });
const late = (why) => Object.assign(new Error(why), { later: true });

// ---------- ce qu'on en montre ----------
let items = []; // sans les pièces ni le texte
const lightly = ({ email, files, edit, ...x }) => ({ ...x, subject: email.subject || '', to: [...(email.to || []), ...(email.cc || []), ...(email.bcc || [])] });
async function look() {
  if (!offlineAble() || !prefs.offline) { items = []; return; }
  try { items = (await db.outbox()).filter((x) => x.owner === prefs.owner).sort((a, b) => a.at - b.at).map(lightly); } catch { items = []; }
}
export const waiting = () => items.length;
export const refreshWaiting = () => look().then(() => { if (S.started && S.view === 'mail') renderRows(); });
// (Les pièces de ce qui attend peuvent être lourdes : on ne relit que quand cela change.)
onKept((what) => { if (!what) return; const before = JSON.stringify(items); look().then(() => { if (S.started && JSON.stringify(items) !== before) renderRows(); }); });
// En tête de la liste.
export function waitingNote() {
  if (!items.length) return null;
  const bad = items.filter((x) => x.why).length, n = items.length;
  return h('p.lh-note.is-due', icon('clock', 16), h('span', bad ? (bad > 1 ? t('{0} messages ne sont pas partis', bad) : t('Un message n’est pas parti')) : n > 1 ? t('{0} messages attendent le réseau', n) : t('Un message attend le réseau')),
    h('button.linkbtn', { type: 'button', onclick: waitingDialog }, t('Voir')));
}
const accountOf = (item) => L.accounts.find((a) => `/api/a/${a.id}` === item.base);
export async function waitingDialog() {
  const box = h('div.acct-list');
  const paint = async () => {
    await look();
    box.replaceChildren(...(items.length ? items.map((x) => h('div.acct-row.is-waiting', h('span.acct-row-text', h('b', x.subject || t('(sans objet)')),
      h('small', [x.kind === 'draft' ? t('Brouillon') : x.to.map(who).join(', '), L.on && accountOf(x)?.title, x.holdUntil ? t('Partira {0}', fullDate(new Date(x.holdUntil).toISOString())) : t('Écrit {0}', shortDate(new Date(x.at).toISOString()))].filter(Boolean).join(' · ')),
      x.why && h('small.form-error', x.maybe ? t('Le serveur d’envoi l’a reçu, puis la connexion a été coupée : il est peut-être déjà parti.') : t(x.why))),
    h('span.acct-row-acts', h('button.btn', { type: 'button', onclick: () => { dlg().close(); edit(x.id).catch(fail); } }, t('Modifier')),
    x.why && x.kind === 'send' && h('button.btn', { type: 'button', onclick: async () => { if (x.maybe && !(await confirmDialog(t('Ce message est peut-être déjà parti'), t('Au premier essai, le serveur d’envoi l’a reçu en entier, puis la connexion a été coupée avant sa réponse. L’envoyer encore une fois ?'), t('Envoyer encore'), false))) return; await anew(x.id); await paint(); } }, t('Réessayer')),
    h('button.btn', { type: 'button', onclick: async () => { if (await confirmDialog(t('Supprimer « {0} » ?', x.subject || t('(sans objet)')), t('Ce qui est gardé ici sera perdu : ce texte n’est nulle part ailleurs.'), t('Supprimer'))) { if (!(await db.changeOut(x.id, (cur) => (leaving(cur) ? null : false))) && await db.getOut(x.id)) tooLate(); told('out'); await paint(); } } }, t('Supprimer'))))) : [h('p.muted', t('Rien n’attend.'))]));
    go.hidden = netDown() || !items.some((x) => !x.why);
  };
  const go = h('button.btn.primary', { type: 'button', hidden: true, onclick: async () => { go.disabled = true; await resume(); go.disabled = false; await paint(); } }, t('Envoyer maintenant'));
  const body = h('div.stackgap', h('p.muted', t('Ces messages sont gardés sur cet appareil. Ils partent d’eux-mêmes au retour du réseau, quand Harfang est ouvert.')), box, h('div', go));
  const dlg = () => body.closest('dialog');
  const off = onKept((what) => { if (what && body.isConnected) paint(); });
  await paint();
  await dialog({ title: t('En attente du réseau'), ok: t('Fermer'), cancel: null, body });
  off();
}

// ---------- mettre de côté, reprendre ----------
export async function setAside(item) {
  await db.putOut(item);
  items = [...items.filter((x) => x.id !== item.id), lightly(item)];
  told('out');
  const undo = { label: t('Modifier'), fn: () => edit(item.id).catch(fail) };
  if (item.kind === 'draft') toast(t('Brouillon gardé sur cet appareil. Il rejoindra les autres au retour du réseau.'), { timeout: 9000, action: undo });
  else toast(item.holdUntil ? t('Hors ligne : l’envoi sera programmé au retour du réseau, Harfang ouvert.') : t('Hors ligne : votre message partira au retour du réseau, Harfang ouvert.'), { timeout: 9000, action: undo });
}
const fileOf = (f) => new File([f.data], f.name, { type: f.type });
// Le message se rouvre tel qu'il était. Il n'attend plus : s'il n'est pas renvoyé, il redevient un brouillon.
async function edit(id) {
  const item = await db.changeOut(id, (cur) => (leaving(cur) ? null : { ...cur, openAt: Date.now() }));
  if (!item) { if (await db.getOut(id)) tooLate(); return; }
  const acc = accountOf(item), files = new Map(item.files.map((f) => [f.id, f]));
  const open = async () => {
    if (S.view !== 'mail') await setView('mail');
    const { atts, ...rest } = item.edit, back = atts.map((a) => (a.file && files.has(a.file) ? { name: a.name, type: a.type, size: a.size, file: fileOf(files.get(a.file)) } : a));
    // Un essai sans réponse a pu l'enregistrer : cette version-là est la sienne.
    // Les versions d'avant du brouillon s'en iront quand celle-ci sera enregistrée.
    const draftId = item.made || rest.draftId, old = item.drop.filter((x) => x !== draftId);
    if (await composer.open({ mode: 'new', rescue: { ...rest, draftId, old, atts: back } })) { await db.delOut(id); told('out'); }
  };
  try { if (acc && acc.id !== L.active?.id) await switchAccount(acc.id, open); else await open(); } finally {
    // Pas rouvert, finalement : il attend de nouveau son tour.
    if (await db.changeOut(id, ({ openAt, ...cur }) => cur) && !netDown()) resume().catch(() => {});
  }
}
// Un envoi refusé : on réessaie.
async function anew(id) {
  const item = await db.getOut(id);
  if (!item) return;
  await db.putOut({ ...item, why: '', maybe: false, askedAt: item.maybe ? 0 : item.askedAt });
  if (!netDown()) await resume();
}

// ---------- partir ----------
let again = 0;
async function sendOut() {
  let n = 0, left = false;
  for (const { id } of (await db.outbox()).filter((x) => x.owner === prefs.owner && !x.why).sort((a, b) => a.at - b.at)) {
    if (netDown()) break;
    // Relu juste avant : pendant l'envoi des précédents, on a pu le supprimer ou le rouvrir.
    const item = await db.getOut(id);
    if (!item || item.why) continue;
    if (reopened(item)) { left = true; continue; } // la page a pu se fermer avant de l'ouvrir : on y reviendra
    if (Date.now() - item.at > LONG_AGO) { await db.putOut({ ...item, why: 'Il attend depuis trop longtemps : relisez-le avant de l’envoyer.' }); continue; }
    try { await sendOne(item); n++; } catch (e) {
      if (e.net || e.auth) throw e;
      if (e.gone) { left ||= !!(await db.getOut(id)); continue; } // supprimé ou rouvert pendant l'envoi
      left = true;
      // Le serveur de courriel ne répond pas, ou un essai est peut-être en route : on y reviendra.
      if (e.later || e.unsure) continue;
      if (!(await db.changeOut(item.id, (cur) => ({ ...cur, why: e.message, maybe: !!e.maybe })))) continue;
      toast(t('« {0} » n’est pas parti : {1}', item.email.subject || t('(sans objet)'), t(e.message)), { error: true, timeout: 15 * 60e3, action: { label: t('Voir'), fn: waitingDialog } });
    }
  }
  clearTimeout(again);
  if (left) again = setTimeout(() => { if (S.started && !netDown()) resume().then((k) => { if (k) syncSoon(); }); }, AGAIN);
  if (n) syncSoon();
  return n;
}
onResume(() => alone('harfang-envois', sendOut));

async function sendOne(item) {
  const A = { accountId: item.acc }, run = (calls, extra = [], opts = {}) => jmap(calls, extra, { base: item.base, caps: new Set(item.caps), ...opts });
  // Ce qu'on en sait de plus, s'il attend toujours : supprimé ou rouvert entre-temps, il ne part pas.
  const save = async (more) => {
    Object.assign(item, more);
    if (!(await db.changeOut(item.id, (cur) => (reopened(cur) ? null : { ...item })))) throw Object.assign(new Error('ce message n’attend plus'), { gone: true });
  };
  const still = (e) => !!e && !!e.mailboxIds?.[item.box] && (item.sentId && item.sentId !== item.box ? true : !!e.keywords?.$draft);
  // Un envoi demandé, dont la réponse s'est perdue : s'il n'est plus dans les brouillons, il est parti.
  if (item.askedAt) {
    const e = (await run([['Email/get', { ...A, ids: [item.made], properties: ['mailboxIds', 'keywords'] }, 'e']])).e.list[0];
    if (!still(e)) return finish(item, run, {});
    if (Date.now() - item.askedAt < PATIENCE) throw late('envoi en cours');
  }
  if (!item.made && item.triedAt) {
    await save({ made: await find(item, run, item.box) });
    if (!item.made && Date.now() - item.triedAt < PATIENCE) throw late('enregistrement en cours');
  }
  if (!item.made) {
    const ids = new Map();
    for (const f of item.files) if (!f.spare) ids.set(f.id, (await upload(fileOf(f), item.base)).blobId);
    const make = () => run([['Email/set', { ...A, create: { d: withPieces(item.email, ids) } }, 's']]);
    await save({ triedAt: Date.now() });
    let r;
    try { r = await make().catch(async (e) => {
      // Un serveur qui tient à choisir le numéro lui-même.
      if (!e.jmap?.properties?.some((p) => /message-?id/i.test(p)) || !item.email.messageId) throw e;
      const { messageId, ...rest } = item.email;
      await save({ email: rest });
      return make();
    }); } catch (e) {
      if (!e.unsure) await save({ triedAt: 0 });
      // Une pièce déposée avant la coupure, que le serveur n'a plus : on l'a encore.
      const lost = e.jmap?.type === 'blobNotFound' || /blob|attachment/i.test(`${e.message} ${(e.jmap?.properties || []).join()}`) ? item.files.filter((f) => f.spare && !ids.has(f.id)) : [];
      if (!e.jmap || !lost.length) throw e;
      for (const f of lost) ids.set(f.id, (await upload(fileOf(f), item.base)).blobId);
      await save({ triedAt: Date.now() });
      r = await make();
    }
    const made = r.s.created.d.id;
    // Le brouillon qu'on vient de déposer pour lui n'a plus de raison d'être.
    await save({ made }).catch(async (e) => { if (e.gone) await run([['Email/set', { ...A, destroy: [made] }, 'x']], [], { soft: ['x'] }).catch(() => {}); throw e; });
  }
  if (item.kind === 'draft') return finish(item, run, {});
  const identityId = item.identityId || (await run([['Identity/get', A, 'i']])).i.list[0]?.id;
  if (!identityId) throw new Error('Aucune identité d’envoi n’existe sur le serveur pour ce compte.');
  const held = item.holdUntil > Date.now() + 60e3;
  const args = { ...A, create: { sub: { identityId, emailId: item.made, ...(held ? { envelope: { mailFrom: { email: item.from, parameters: { HOLDUNTIL: new Date(item.holdUntil).toISOString().slice(0, 19) + 'Z' } }, rcptTo: item.rcpt.map((email) => ({ email, parameters: null })) } } : {}) } },
    ...(item.sentId ? { onSuccessUpdateEmail: { '#sub': { mailboxIds: { [item.sentId]: true }, keywords: { $seen: true, ...item.marks } } } } : { onSuccessDestroyEmail: ['#sub'] }) };
  await save({ askedAt: Date.now() });
  let done;
  try { done = await run([['EmailSubmission/set', args, 'x']]); } catch (e) {
    if (e.jmap?.method === 'Email/set') done = e.jmap.done;
    else if (e.jmap?.type === 'sendUnknown') throw Object.assign(new Error('Le serveur d’envoi a reçu tout le message, puis la connexion a été coupée avant sa réponse : il est peut-être parti.'), { maybe: true });
    else {
      if (e.unsure) throw e;
      // Refusé parce qu'il est déjà parti : le navigateur avait refait la demande.
      if (await inSent(item, run).catch(() => false)) return finish(item, run, {});
      // Refusé pour de bon : il est dans les brouillons du serveur, d'où on peut le corriger.
      await db.delOut(item.id); told('out');
      const { base, made } = item;
      toast(`${t('Un message n’est pas parti : {0}', t(e.message))} ${t('Le message est resté dans les brouillons.')}`, { error: true, timeout: 15 * 60e3, action: { label: t('Ouvrir'), fn: () => { const acc = accountOf({ base }); if (acc && acc.id !== L.active?.id) switchAccount(acc.id, () => openDraft(made)); else openDraft(made); } } });
      return undefined;
    }
  }
  return finish(item, run, done);
}
const withPieces = (email, ids) => ({ ...email, ...(email.attachments ? { attachments: email.attachments.map((a) => ({ ...a, blobId: ids.get(a.blobId) || a.blobId })) } : {}) });
// Le message de ce numéro, dans ce dossier : le brouillon qu'un essai sans réponse a peut-être enregistré, ou celui qui est parti.
async function find(item, run, box) {
  const r = await run([['Email/query', { accountId: item.acc, filter: { inMailbox: box }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 50 }, 'q'],
    ['Email/get', { accountId: item.acc, '#ids': ref('q', 'Email/query', '/ids'), properties: ['messageId'] }, 'e']]);
  return r.e.list.find((e) => e.messageId?.includes(item.email.messageId?.[0]))?.id || '';
}
const inSent = async (item, run) => !!item.sentId && item.sentId !== item.box && !!(await find(item, run, item.sentId));
async function finish(item, run, done) {
  await db.delOut(item.id);
  told('out');
  const A = { accountId: item.acc };
  if (item.kind === 'send') {
    const refused = Object.entries(done?.x?.created?.sub?.deliveryStatus || {}).filter(([, d]) => d?.delivered === 'no').map(([email]) => email), subject = item.email.subject || t('(sans objet)');
    if (refused.length) toast(t('« {0} » est parti, sauf à : {1}', subject, refused.join(', ')), { error: true, timeout: 15 * 60e3 });
    else toast(item.holdUntil > Date.now() + 60e3 ? t('Envoi programmé : {0}', fullDate(new Date(item.holdUntil).toISOString())) : t('« {0} » est parti.', subject), { timeout: 8000 });
    if (item.orig) run([['Email/set', { ...A, update: { [item.orig.id]: { [item.orig.mode === 'forward' ? 'keywords/$forwarded' : 'keywords/$answered']: true } } }, 'k']], [], { soft: ['k'] }).catch(() => {});
  } else toast(t('Brouillon enregistré'), { timeout: 4000 });
  // Les versions d'avant, si elles sont encore des brouillons ; et celles dont l'enregistrement était resté sans réponse.
  try {
    const drop = new Set(item.drop);
    if (item.lost?.length) {
      const r = await run([['Email/query', { ...A, filter: { inMailbox: item.box }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 10 }, 'q'],
        ['Email/get', { ...A, '#ids': ref('q', 'Email/query', '/ids'), properties: ['subject', 'keywords', 'textBody', 'bodyValues'], fetchTextBodyValues: true, maxBodyValueBytes: 12000 }, 'e']]);
      const text = (m) => flat((m.textBody || []).map((p) => m.bodyValues?.[p.partId]?.value || '').join(''));
      for (const m of r.e.list) if (m.keywords?.$draft && item.lost.some((x) => (x.text || x.subject) && x.subject === (m.subject || '') && x.text === text(m))) drop.add(m.id);
    }
    drop.delete(item.made);
    const ids = [...drop], r = {};
    for (let i = 0; i < ids.length; i += 10) Object.assign(r, await run(ids.slice(i, i + 10).map((id, k) => ['Email/get', { ...A, ids: [id], properties: ['mailboxIds', 'keywords'] }, 'e' + (i + k)])));
    const old = ids.filter((id, i) => { const e = r['e' + i]?.list[0]; return e && e.mailboxIds?.[item.box] && e.keywords?.$draft; });
    if (old.length) await run([['Email/set', { ...A, destroy: old }, 'x']], [], { soft: ['x'] });
  } catch { /* elles restent dans les brouillons */ }
}

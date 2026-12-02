// Le mode hors ligne, si la personne l'a voulu sur cet appareil : ce qu'il garde (voir reserve.js), quand il le rafraîchit, ce qu'il en
// sert quand Harfang ne répond pas (voir sansreseau.js), et ce qu'il refait au retour du réseau. Ce qui attend de partir : attente.js.
import { AUTH, FULL_PROPS, S, UNSUB, archiveBox, syncSoon } from './app.js';
import { TODO } from './afaire.js';
import { otherAccounts, reachAccount } from './agendas.js';
import { api, bind, blobUrl, mailPath, setSpare, trace } from './jmap.js';
import { L } from './local.js';
import { netDown, onNet } from './net.js';
import { joinLines } from './reader.js';
import * as db from './reserve.js';
import { addChanges, answer, retouched } from './sansreseau.js';
import { prefs, savePrefs, t, toast } from './ui.js';

export const KEPT_INBOX = 200;
const SOME = 40, OTHERS = 100; // messages gardés : de la boîte de réception, des autres dossiers, des autres comptes
const THREADS = 120, MATES = 200, VISITED = 60;
const BODY = 200e3, BIG = 600e3;             // d'un texte ; au-delà, un message entier n'est pas gardé
const GAP = 60e3, WIDE = 20 * 60e3, LONG = 30 * 86400e3;
const INLINE = 1.5e6, FILE = 4e6, ROOM = 200e6; // une image du texte, une pièce jointe, et toutes ensemble
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Un onglet à la fois.
export const alone = (name, fn) => (navigator.locks ? navigator.locks.request(name, { ifAvailable: true }, (lock) => (lock ? fn() : 0)) : fn());

export const offlineAble = () => isSecureContext && 'serviceWorker' in navigator && !!globalThis.caches && !!globalThis.indexedDB;
// Garder du courrier sur l'appareil n'est permis qu'à une session faite pour durer (« Rester connecté ») : sans elle, la personne
// n'a pas dit que l'appareil est à elle, et une autre pourrait l'ouvrir une fois la session finie. « null » : pas encore su.
let lastingFlag = null;
export const setLasting = (v) => { lastingFlag = !!v; };
export const lastingSession = () => lastingFlag;
// Une boîte partagée ouverte n'est pas gardée : ce que l'appareil garde est la boîte de la personne.
export const offline = () => !!prefs.offline && offlineAble() && lastingFlag !== false && !S.session?.viewing;
// De quoi repeindre ce qui en parle (réglages, bandeau, liste). « what » : « out », ce qui attend de partir a changé ; « all », tout.
const watchers = new Set();
export const onKept = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
export const told = (what = '') => { for (const fn of watchers) fn(what); };
let freshAt = 0; // les messages gardés ont été relus à cette heure-là
export const keptSince = () => freshAt;
export const notKept = (e) => Object.assign(new Error('Hors ligne : ce message n’est pas gardé sur cet appareil.'), { net: true, unsure: e?.unsure });

// ---------- à qui est la réserve ----------
let own = null, known = false; // … et : la personne de cette page est connue
const ours = () => (own ||= Promise.all([db.getMeta('owner'), db.getMeta('at'), db.getMeta('stocked')]).then(([who, at, stocked]) => {
  if (who !== prefs.owner) return false;
  freshAt = stocked || 0;
  if (Date.now() - (at || 0) < LONG) return true;
  db.clearMails(); // sans nouvelles du serveur depuis si longtemps, ce qu'on gardait ne sert plus
  return false;
}).catch(() => false));
// La personne est connue (voir « start ») : ce que le serveur a dit d'ici là est bien à elle. Si une autre s'en servait, rien ne lui en reste.
export async function settle() {
  known = true; own = null;
  if (!offline()) { heard.clear(); if (!prefs.offline && await db.leftover().catch(() => false)) await db.wipe(); return; }
  try {
    const who = await db.getMeta('owner');
    if (who && who !== prefs.owner) await db.wipe();
    if (who !== prefs.owner) await db.putMeta('owner', prefs.owner);
    if (!netDown()) { await heardFrom(); for (const [path, data] of heard) await db.putMeta('get:' + path, data); }
    await ours();
  } catch (e) { trace.warn('hors ligne : la réserve ne s’ouvre pas', e?.message); }
  heard.clear();
}
async function heardFrom() { await db.putMeta('at', Date.now()); own = null; }

// ---------- ce qu'elle sert ----------
const PATHS = /^\/api\/(?:about|session|prefs|a\/[\w-]+\/(?:session|prefs))$/;
const heard = new Map(); // entendu avant de savoir à qui c'est
const lasting = (data) => { const { unsent, ...rest } = data; return { ...rest, ...(Array.isArray(rest.accounts) ? { accounts: rest.accounts.map(({ unsent: x, ...a }) => a) } : {}) }; };
const states = new Map(); // compte → promesse de ce qu'on en garde, une fois lu
async function load(base) {
  const [b, list] = await Promise.all([db.getMeta('boxes:' + base), db.mailsOf(base)]);
  return b ? { mails: new Map(list.map((e) => [e.id, e])), boxes: b.boxes, identities: b.identities || [], noKeywords: !!b.noKeywords, at: b.at } : null;
}
function stateOf(base) {
  if (!states.has(base)) states.set(base, load(base).catch(() => { states.delete(base); return null; }));
  return states.get(base);
}
const noteState = (base, st) => db.putMeta('boxes:' + base, { boxes: st.boxes, identities: st.identities, noKeywords: st.noKeywords, at: st.at });
async function serve(base, calls) {
  const st = await ours() && await stateOf(base);
  if (!st) return null;
  let changes = null;
  const out = answer(st, calls, (x) => { changes = x; });
  if (!out || !changes) return out;
  try {
    await db.addTodo(base, changes, addChanges);
    await db.patchMarks(base, Object.keys(changes.update), (x, id) => st.mails.get(id));
    await db.dropMails(base, changes.destroy);
    await noteState(base, st);
  } catch (e) { trace.warn('hors ligne : changement non gardé', e?.message); states.delete(base); return null; }
  told();
  return out;
}
// Ce qui vient d'être fait sur le serveur l'est aussi dans la réserve : coupée l'instant d'après, la page ne montrera pas un message déjà rangé.
async function did(base, calls) {
  if (!known) return;
  for (const [name, a] of calls) {
    if (name !== 'Email/set') continue;
    if (a.update) await db.patchMarks(base, Object.keys(a.update), (x, id) => retouched(x, a.update[id]));
    if (a.destroy?.length) await db.dropMails(base, a.destroy);
  }
}
setSpare({
  has: offline,
  get: async (path) => (PATHS.test(path) && await ours() ? db.getMeta('get:' + path).catch(() => null) : null),
  jmap: serve,
  note: (path, data) => { if (!PATHS.test(path)) return; if (known) db.putMeta('get:' + path, lasting(data)).catch(() => {}); else heard.set(path, lasting(data)); },
  did: (base, calls) => { if (calls.some(([name, a]) => name === 'Email/set' && (a.update || a.destroy))) did(base, calls).catch(() => {}); },
});
// Les dossiers et leurs comptes, chaque fois que le serveur les rend.
let boxesTimer = 0;
export function noteBoxes() {
  if (!offline() || !known || boxesTimer) return;
  const base = mailPath('');
  boxesTimer = setTimeout(() => { boxesTimer = 0; if (S.started && base === mailPath('') && !netDown()) noteState(base, { boxes: [...S.boxes.values()], identities: S.identities, noKeywords: S.noKeywords, at: Date.now() }).catch(() => {}); }, 1500);
}

// ---------- la garnir ----------
const RECENT = [{ property: 'receivedAt', isAscending: false }];
// Le compte ouvert, tel qu'il est en ce moment : on peut en changer pendant qu'on le garnit.
function main() {
  const boxes = [...S.boxes.values()], imap = S.session.backend === 'imap';
  return { base: mailPath(''), accountId: S.acc, run: bind(), role: (name) => boxes.find((b) => b.role === name), boxes, identities: S.identities, noKeywords: S.noKeywords, headers: S.headersOk, main: true, imap, archive: archiveBox(), open: S.boxes.get(S.boxId), todo: prefs.todoOn && !S.noKeywords && !imap };
}
function placesOf(c) {
  const out = new Map(), add = (box, n, always = false) => { if (box && !out.has(box.id)) out.set(box.id, { key: box.id, filter: { inMailbox: box.id }, n, always }); };
  add(c.role('inbox'), c.main ? KEPT_INBOX : OTHERS, true);
  if (!c.main) return [...out.values()];
  add(c.open, SOME, true);
  for (const b of [c.role('drafts'), c.role('sent'), c.archive, ...[...prefs.favs, prefs.snoozeBox].map((id) => c.boxes.find((x) => x.id === id))]) add(b, SOME);
  const skip = [c.role('trash'), c.role('junk')].filter(Boolean).map((b) => b.id);
  if (c.todo) out.set('a-faire', { key: 'a-faire', filter: skip.length ? { operator: 'AND', conditions: [{ inMailboxOtherThan: skip }, { hasKeyword: TODO }] } : { hasKeyword: TODO }, n: 100 });
  return [...out.values()];
}
const props = (headers = true) => [...FULL_PROPS, 'size', ...(headers ? [UNSUB, AUTH] : [])];
const whole = (e) => Object.fromEntries(['id', ...props()].filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
const tooBig = (e) => Object.values(e.bodyValues || {}).reduce((n, v) => n + (v?.value?.length || 0), 0) > BIG;
async function readWhole(c, ids) {
  const get = () => c.run([['Email/get', { accountId: c.accountId, ids, properties: props(c.headers !== false), fetchHTMLBodyValues: true, fetchTextBodyValues: true, maxBodyValueBytes: BODY }, 'e']]);
  let r;
  try { r = await get(); } catch (e) {
    if (e.auth || e.net || !e.type) throw e;
    if (ids.length > 1) { const out = []; for (const id of ids) out.push(...await readWhole(c, [id])); return out; }
    if (c.headers === false) return [];
    c.headers = false;
    r = await get().catch((x) => { if (x.auth || x.net) throw x; return { e: { list: [] } }; });
  }
  const list = r.e.list.filter((e) => !tooBig(e)).map(whole);
  await joinLines(list, c).catch(() => {});
  return list;
}
async function stockOne(c, wide) {
  const { base, run, accountId } = c, had = (await db.getMeta('places:' + base)) || {}, all = placesOf(c), asked = all.filter((p) => wide || p.always || !had[p.key]), places = {};
  for (const p of all) if (!asked.includes(p)) places[p.key] = had[p.key];
  for (let i = 0; i < asked.length; i += 4) {
    const lot = asked.slice(i, i + 4), tags = lot.map((_, k) => 'q' + k);
    const r = await run(lot.map((p, k) => ['Email/query', { accountId, filter: p.filter, sort: RECENT, position: 0, limit: p.n }, 'q' + k]), [], { soft: tags });
    lot.forEach((p, k) => { places[p.key] = r['q' + k]?.ids || had[p.key] || []; });
  }
  const lights = new Map((await db.lightsOf(base)).map((x) => [x.id, x])), top = (places[c.role('inbox')?.id] || []).slice(0, THREADS), news = top.filter((id) => !lights.has(id));
  // Le reste des conversations de la boîte de réception : nos réponses, surtout.
  places.suite = had.suite || [];
  if (prefs.threads === 'on' && top.length && (wide || news.length)) {
    const tids = new Map(top.filter((id) => lights.has(id)).map((id) => [id, lights.get(id).t]));
    if (news.length) for (const e of (await run([['Email/get', { accountId, ids: news, properties: ['threadId'] }, 'e']])).e.list) tids.set(e.id, e.threadId);
    const r = await run([['Thread/get', { accountId, ids: [...new Set([...tids.values()].filter(Boolean))] }, 't']], [], { soft: ['t'] }), here = new Set(Object.entries(places).filter(([k]) => k !== 'suite').flatMap(([, l]) => l));
    if (r.t) places.suite = r.t.list.flatMap((x) => x.emailIds).filter((id) => !here.has(id)).slice(0, MATES);
  }
  const visited = c.main ? (await db.getMeta('visited:' + base)) || [] : [], want = new Set([...Object.values(places).flat(), ...visited]);
  // Ceux qu'on a : lus, rangés ou marqués depuis ?
  const sure = new Set(asked.flatMap((p) => places[p.key])), check = [...want].filter((id) => lights.has(id) && (wide || sure.has(id))), gone = new Set();
  for (let i = 0; i < check.length; i += 200) {
    const r = await run([['Email/get', { accountId, ids: check.slice(i, i + 200), properties: ['keywords', 'mailboxIds'] }, 'e']]), now = new Map(r.e.list.filter((e) => !db.sameMarks(lights.get(e.id) || {}, e)).map((e) => [e.id, e]));
    if (now.size) await db.patchMarks(base, [...now.keys()], (x, id) => now.get(id));
    for (const id of r.e.notFound || []) gone.add(id);
  }
  const drop = [...lights.keys()].filter((id) => !want.has(id) || gone.has(id));
  if (drop.length) {
    const left = new Set([...lights.values()].filter((x) => !drop.includes(x.id)).flatMap((x) => x.p)), pieces = await caches.open(db.PIECES);
    for (const id of drop) for (const p of lights.get(id).p) if (!left.has(p)) await pieces.delete(p);
    await db.dropMails(base, drop);
  }
  await db.putMeta('places:' + base, places);
  // Les nouveaux, par petits lots : ce que la personne fait pendant ce temps passe avant.
  const more = [...want].filter((id) => !lights.has(id) && !gone.has(id));
  const lot = c.imap ? 4 : 8;
  for (let i = 0; i < more.length; i += lot) {
    if (netDown() || !offline()) return;
    const list = await readWhole(c, more.slice(i, i + lot));
    await db.putMails(base, list);
    await keepPieces(c, list);
    if (i + lot < more.length) { if (!(i % 40)) told(); await pause(150); }
  }
  await noteState(base, { boxes: c.boxes, identities: c.identities, noKeywords: c.noKeywords, at: Date.now() });
  // On a choisi d'en garder plus, ou moins : les messages déjà là y passent.
  if (wide && (await db.getMeta('pieces:' + base)) !== prefs.offline) { await keepPieces(c, await db.mailsOf(base)); await db.putMeta('pieces:' + base, prefs.offline); }
}
// ----- les images du texte, et les pièces jointes si on les veut -----
export const pieceKey = (base, blobId) => `${base}/blob/${encodeURIComponent(blobId)}`;
let room = null;
function partsOf(e) {
  const pic = (p) => /^image\//.test(p.type || ''), inline = [...(e.attachments || []).filter((p) => pic(p) && (p.cid || p.disposition === 'inline')), ...(e.htmlBody || []).filter(pic)];
  const files = prefs.offline === 'all' ? (e.attachments || []).filter((p) => !inline.includes(p)) : [];
  return [...inline.filter((p) => (p.size || 0) <= INLINE), ...files.filter((p) => (p.size || 0) <= FILE)].filter((p) => p.blobId);
}
async function keepPieces(c, emails) {
  const cache = await caches.open(db.PIECES);
  room ??= (await db.allLights()).reduce((n, x) => n + (x.q || 0), 0);
  for (const e of emails) {
    const keys = [];
    let size = 0;
    for (const p of partsOf(e)) {
      const key = pieceKey(c.base, p.blobId);
      if (netDown() || !offline()) return;
      try {
        if (!(await cache.match(key))) {
          if (room > ROOM) break;
          const r = await fetch(blobUrl(p.blobId, p.name || 'fichier', p.type, false, c.base), { cache: 'no-store' });
          if (!r.ok) continue;
          await cache.put(key, r);
          room += p.size || 0;
        }
        keys.push(key); size += p.size || 0;
      } catch { /* à la prochaine fois */ }
    }
    if (keys.length) await db.notePieces(c.base, e.id, keys, size);
  }
}
// ----- l'interface elle-même -----
export async function keepApp() {
  const page = await fetch('/', { cache: 'no-store' }), build = /\/v\/([\w-]+)\/app\.js/.exec(await page.clone().text())?.[1];
  if (!page.ok || !build) return;
  const name = db.APP_CACHE + build, c = await caches.open(name);
  if (!(await c.match('/'))) {
    const files = await fetch(`/v/${build}/tout.json`).then((r) => r.json());
    await c.addAll(files.map((f) => `/v/${build}/${f}`));
    await c.addAll(['/harfang-180.png', '/badge-96.png', '/manifest.webmanifest']);
    await c.put('/', page); // en dernier : tout y est
  }
  for (const k of await caches.keys()) if (k.startsWith(db.APP_CACHE) && k !== name) await caches.delete(k);
  navigator.serviceWorker.controller?.postMessage({ reserve: true });
}
// ----- quand -----
const lastAt = new Map(), wideAt = new Map(); // par compte
let timer = 0, othersAt = 0, running = null, trouble = '';
export const stockTrouble = () => trouble;
export const stocking = () => !!running;
export function stockSoon(ms = 3000) {
  if (!offline() || !known) return;
  clearTimeout(timer);
  timer = setTimeout(() => stock().catch(() => {}), ms);
}
export function stock({ force = false } = {}) {
  if (running) return running;
  if (!offline() || !known || !S.started || netDown()) return Promise.resolve(0);
  if (!force && (document.hidden || Date.now() - (lastAt.get(mailPath('')) || 0) < GAP)) return Promise.resolve(0);
  running = alone('harfang-reserve', () => fill(force)).finally(() => { running = null; told(); });
  told();
  return running;
}
async function fill(force) {
  const c = main(), wide = force || Date.now() - (wideAt.get(c.base) || 0) > WIDE;
  if (wide) room = null; // des pièces sont parties avec leurs messages
  lastAt.set(c.base, Date.now());
  try {
    await stockOne(c, wide);
    if (wide) wideAt.set(c.base, Date.now());
    if (force || Date.now() - othersAt > WIDE) {
      othersAt = Date.now();
      for (const a of otherAccounts()) {
        try { const r = await reachAccount(a); await api(`/api/a/${a.id}/session`); await api(`/api/a/${a.id}/prefs`); await stockOne({ ...r, base: r.run.base, imap: r.s.backend === 'imap' }, wide); } catch (e) { if (e.auth || e.net) throw e; trace.warn(`hors ligne : « ${a.title} »`, e?.message); }
      }
    }
    if (wide || !(await caches.has(db.APP_CACHE + S.session.build))) await keepApp();
    await heardFrom();
    freshAt = Date.now();
    await db.putMeta('stocked', freshAt);
    trouble = '';
  } catch (e) {
    trouble = e?.name === 'QuotaExceededError' ? 'Il n’y a plus de place sur cet appareil.' : e?.net || e?.auth ? '' : e?.message || '';
    trace.warn('hors ligne : mise en réserve interrompue', e?.name, e?.message);
  }
  return 1;
}
// Ce qu'on vient de lire se relira.
export async function keepRead(base, emails) {
  if (!offline() || !known || netDown() || !S.started) return;
  try {
    const list = emails.filter((e) => e.bodyValues && !tooBig(e)).map(whole);
    await db.putMeta('visited:' + base, [...new Set([...list.map((e) => e.id), ...((await db.getMeta('visited:' + base)) || [])])].slice(0, VISITED));
    await db.putMails(base, list);
    await keepPieces({ base }, list);
  } catch (e) { trace.warn('hors ligne : message non gardé', e?.message); }
}

// ---------- le choix ----------
export async function setOffline(kind) {
  const was = prefs.offline;
  prefs.offline = kind; savePrefs();
  room = null; own = null;
  if (!kind) { states.clear(); lastAt.clear(); wideAt.clear(); freshAt = 0; await db.wipe(); told('all'); return; }
  if (was && was !== kind) await caches.delete(db.PIECES);
  navigator.storage?.persist?.().catch(() => {});
  await settle();
  // Ce que la page a demandé en s'ouvrant, avant que la réserve existe.
  await Promise.all(['/api/about', '/api/session', mailPath('/session'), '/api/prefs', L.on ? mailPath('/prefs') : ''].filter(Boolean).map((path) => api(path)));
  await stock({ force: true });
}
export async function offlineState() {
  const [lights, todo, waiting] = await Promise.all([db.allLights(), db.todos(), db.outboxCount()]);
  return { n: lights.length, size: lights.reduce((n, x) => n + x.s + (x.q || 0), 0), at: freshAt, changes: todo.reduce((n, x) => n + Object.keys(x.update).length + x.destroy.length, 0), waiting };
}
// La session est finie : plus de courrier ici tant que la personne n'est pas revenue.
export async function sessionOver() { if (offlineAble() && prefs.offline) { states.clear(); await db.clearMails(); } }

// ---------- le retour du réseau ----------
let sendFirst = null, replaying = null;
export const onResume = (fn) => { sendFirst = fn; };
// Ce qui se refait en ce moment : une liste relue avant la fin montrerait l'état d'avant.
export const caught = () => replaying || Promise.resolve(0);
// Rend ce qui a été fait.
export function resume() {
  if (!offlineAble() || !prefs.offline || !known || netDown()) return Promise.resolve(0);
  return (replaying ||= (async () => {
    let n = 0;
    // D'abord ce qui part : un message cité ou joint est encore où il était.
    try { n += (await sendFirst?.()) || 0; } catch (e) { trace.warn('hors ligne : envois en attente', e?.message); }
    try { n += (await alone('harfang-rattrapage', replayAll)) || 0; } catch (e) { trace.warn('hors ligne : changements en attente', e?.message); }
    if (n) { states.clear(); told('all'); }
    return n;
  })().finally(() => { replaying = null; }));
}
async function replayAll() {
  let n = 0;
  for (const base of await db.todoBases()) {
    try { n += await replay(base); } catch (e) {
      if (e.auth || e.net || e.unsure) throw e;
      if (e.status === 404 || e.status === 403) await db.doneTodo(base); // un compte qui n'est plus là
      trace.warn('hors ligne : changements non repris', e?.message);
    }
  }
  return n;
}
async function replay(base) {
  const { accountId } = await api(base + '/session'), todo = await db.takeTodo(base, addChanges);
  if (!todo || Date.now() - todo.at > LONG) { await db.doneTodo(base); return 0; }
  const ids = Object.keys(todo.update), calls = [];
  for (let i = 0; i < ids.length; i += 100) calls.push({ update: Object.fromEntries(ids.slice(i, i + 100).map((id) => [id, todo.update[id]])) });
  for (let i = 0; i < todo.destroy.length; i += 100) calls.push({ destroy: todo.destroy.slice(i, i + 100) });
  let bad = 0;
  for (const a of calls) {
    const out = await api(base + '/jmap', { method: 'POST', body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls: [['Email/set', { accountId, ...a }, 's']] }) });
    const [name, r] = out.methodResponses?.[0] || ['error', {}];
    // Le serveur de courriel ne peut pas, en ce moment : on y reviendra.
    if (name === 'error' && /^(?:server|rateLimit)/.test(r.type || '')) throw new Error(r.description || r.type);
    bad += name === 'error' ? Object.keys(a.update || {}).length + (a.destroy || []).length : Object.values({ ...r.notUpdated, ...r.notDestroyed }).filter((x) => !['notFound', 'willDestroy'].includes(x?.type)).length;
  }
  await db.doneTodo(base);
  if (bad) toast(bad > 1 ? t('{0} changements faits hors ligne ont été refusés par le serveur.', bad) : t('Un changement fait hors ligne a été refusé par le serveur.'), { error: true, timeout: 15000 });
  return ids.length + todo.destroy.length;
}
onNet((down) => {
  if (down) { told(); return; }
  states.clear();
  if (S.started) resume().then((n) => { if (n) syncSoon(); stockSoon(4000); });
});

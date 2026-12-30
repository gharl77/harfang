// Règles, expéditeurs bloqués et réponse d'absence tenus par Harfang, pour les comptes dont le serveur n'a pas de règles (Gmail,
// iCloud, Outlook…). Elles s'appliquent à ce qui arrive : pendant que Harfang est ouvert, et en tout temps si le compte est à
// l'écoute. Chaque compte a son fichier, dans le dossier de données.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { answerable, awayNow, decide, inList, liveRules, needsBody, patchFor } from '../public/ruleset.js';
import { fromHtml } from '../public/notice.js';
import { plainMime } from '../public/rsvp.js';

export const RULES = 'harfang:rules';
const SIEVE = 'urn:ietf:params:jmap:sieve', SUB = ['urn:ietf:params:jmap:submission'];
const WINDOW = 10 * 60e3;  // un message peut paraître un peu après l'heure qu'il porte : on relit ce qui précède
const RETRY = 86400e3;     // un classement que le serveur n'a pas pu faire est repris pendant un jour
const BUSY = /^server(?:Fail|Unavailable|PartialFail)$|^rateLimit$/; // une panne qui passe ; un autre refus est définitif
const LOT = 100, PAGE = 200, MOST = 2000, BODY = 100e3;
const AGAIN = 7 * 86400e3, STALE = 2 * 86400e3, A_DAY = 40; // réponse d'absence : une par semaine à chacun ; pas aux vieux messages ; quarante par jour

export function createRules({ dataDir, log, mask, HttpError, env = process.env }) {
  const off = /^(0|non|no|off)$/i.test(String(env.RULES || '').trim());
  const fileOf = (key) => path.join(dataDir, 'regles', crypto.createHash('sha256').update(String(key).trim().toLowerCase()).digest('hex') + '.json');
  const NONE = { blocked: [], safe: [], rules: [], vacation: null };
  function read(key) {
    let text = '';
    try { text = fs.readFileSync(fileOf(key), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { rev: 0, rules: NONE, seen: '', from: '', away: '', done: [], late: {}, replied: {} }; throw new HttpError(500, 'Les règles ne peuvent pas être lues sur le serveur'); }
    try { const d = JSON.parse(text); return { rev: d.rev || 0, rules: { ...NONE, ...d.rules }, seen: d.seen || '', from: d.from || d.seen || '', away: d.away || '', done: d.done || [], late: d.late || {}, replied: d.replied || {} }; } catch { /* plus bas */ }
    log('error', 'regles.illisibles', { raison: 'fichier abîmé' });
    throw new HttpError(500, 'Les règles ne peuvent pas être lues sur le serveur');
  }
  function write(key, st) {
    const file = fileOf(key);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file + '.tmp', JSON.stringify(st), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
    } catch (e) { log('error', 'regles.ecriture', { raison: e.code || e.message }); throw new HttpError(507, 'Les règles n’ont pas pu être enregistrées sur le serveur'); }
  }
  // Ce qu'envoie la page, vérifié avant d'être gardé.
  const str = (v, n) => String(v ?? '').slice(0, n), day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
  const addrs = (l) => [...new Set((Array.isArray(l) ? l : []).map((x) => str(x, 320).trim().toLowerCase()).filter((x) => x.includes('@')))].slice(0, 5000);
  function clean(r) {
    if (!r || typeof r !== 'object') throw new HttpError(400, 'Règles invalides');
    let zone = '';
    try { zone = new Intl.DateTimeFormat('en', { timeZone: str(r.vacation?.zone, 60) }).resolvedOptions().timeZone; } catch { /* celui du serveur */ }
    const v = r.vacation && typeof r.vacation === 'object' ? { on: !!r.vacation.on, subject: str(r.vacation.subject, 300).replace(/[\r\n]+/g, ' '), text: str(r.vacation.text, 20000), from: day(r.vacation.from), to: day(r.vacation.to), zone } : null;
    const rules = (Array.isArray(r.rules) ? r.rules : []).slice(0, 500).map((x) => ({
      id: str(x?.id, 40), name: str(x?.name, 120), enabled: x?.enabled !== false, match: x?.match === 'any' ? 'any' : 'all', stop: x?.stop !== false,
      conds: (Array.isArray(x?.conds) ? x.conds : []).slice(0, 40).map((c) => ({ field: ['from', 'to', 'subject', 'body'].includes(c?.field) ? c.field : 'subject', op: ['contains', 'notcontains', 'is'].includes(c?.op) ? c.op : 'contains', value: str(c?.value, 500) })),
      ...(x?.move ? { move: str(x.move, 300) } : {}), ...(x?.read ? { read: true } : {}), ...(x?.flag ? { flag: true } : {}), ...(x?.trash ? { trash: true } : {}), ...(x?.cat && /^[\w-]{1,30}$/.test(x.cat) ? { cat: x.cat } : {}),
    }));
    return { blocked: addrs(r.blocked), safe: addrs(r.safe), rules, vacation: v };
  }
  const busy = (r) => r.blocked.length > 0 || r.safe.length > 0 || liveRules(r).length > 0 || !!r.vacation?.on;
  // Rien de ce qui est déjà là n'est touché : elles valent pour la suite. (Voir « Appliquer aux messages déjà reçus ».)
  function save(key, rules, rev) {
    const st = read(key), next = clean(rules);
    if (rev !== st.rev) throw new HttpError(409, 'Les règles ont été modifiées sur un autre appareil');
    const now = new Date().toISOString();
    write(key, { ...st, rev: st.rev + 1, rules: next, ...(busy(next) && !busy(st.rules) ? { seen: now, from: now, done: [], late: {} } : {}), ...(next.vacation?.on && !st.rules.vacation?.on ? { away: now, replied: {} } : {}) });
    return { rev: st.rev + 1, rules: next };
  }

  // ---------- appliquer ----------
  const going = new Map(); // compte → { again, job }
  const keyOf = (m) => m.messageId?.[0] || m.id;
  function run(key, opts) {
    const cur = going.get(key);
    if (cur) { cur.again = true; return cur.job; }
    const me = { again: false, job: null };
    me.job = (async () => { let n = 0; do { me.again = false; n += await pass(key, opts); } while (me.again); return n; })().finally(() => going.delete(key));
    going.set(key, me);
    return me.job;
  }
  const HEADS = { 'header:List-Id:asText': 'listId', 'header:List-Unsubscribe:asURLs': 'unsubscribe', 'header:Precedence:asText': 'precedence', 'header:Auto-Submitted:asText': 'auto', 'header:X-Auto-Response-Suppress:asText': 'suppress' };
  // « call » : de quoi parler au serveur de courriel ; « upload » : y déposer un message.
  async function pass(key, { call, upload, accountId, who = '' }) {
    if (off) return 0;
    let st = read(key);
    if (!busy(st.rules) || !st.seen) return 0;
    const { rules } = st, boxes = new Map(((await call([['Mailbox/get', { accountId, properties: ['role', 'name'] }, 'm']]))[0][1].list || []).map((b) => [b.id, b]));
    const role = (r) => [...boxes.values()].find((b) => b.role === r)?.id, inbox = role('inbox'), junk = role('junk'), roles = { junk, trash: role('trash') };
    if (!inbox) return 0;
    const props = ['from', 'to', 'cc', 'replyTo', 'subject', 'receivedAt', 'keywords', 'mailboxIds', 'messageId', ...(rules.vacation?.on ? Object.keys(HEADS) : [])];
    let moved = 0;
    const held = new Set(); // ce que le serveur n'a pas pu classer à ce passage : au suivant
    for (let turn = 0; turn < 50; turn++) {
      const since = new Date(Date.parse(st.seen) - WINDOW).toISOString().replace(/\.\d+/, ''), done = new Set(st.done), start = st.from || st.seen, got = [];
      for (const box of [inbox, ...(junk && rules.safe.length ? [junk] : [])]) {
        for (let position = 0; position < MOST; position += PAGE) {
          const r = await call([
            ['Email/query', { accountId, filter: { operator: 'AND', conditions: [{ inMailbox: box }, { after: since }] }, sort: [{ property: 'receivedAt', isAscending: true }], position, limit: PAGE }, 'q'],
            ['Email/get', { accountId, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: props }, 'e']]);
          const list = r.find((x) => x[0] === 'Email/get')?.[1]?.list || [];
          got.push(...list.map((m) => ({ m, box })));
          if (list.length < PAGE) break;
        }
      }
      // Ce qu'un passage précédent n'a pas pu classer, s'il est encore là où il était : il a pu sortir de la période relue.
      const lost = turn ? [] : Object.entries(st.late);
      if (lost.length) {
        const [said, again] = (await call([['Email/get', { accountId, ids: lost.map(([, x]) => x.id), properties: props }, 'l']]))[0], have = new Set(got.map((x) => x.m.id));
        if (said !== 'error') {
          const there = (again.list || []).filter((m) => m.mailboxIds?.[st.late[keyOf(m)]?.box]);
          got.push(...there.filter((m) => !have.has(m.id)).map((m) => ({ m, box: st.late[keyOf(m)].box })));
          const left = new Set([...there, ...got.map((x) => x.m)].map(keyOf)), now = read(key);
          const past = lost.map(([k]) => k).filter((k) => !left.has(k));
          for (const k of past) { delete st.late[k]; delete now.late[k]; }
          if (past.length) write(key, now);
        }
      }
      // Un message d'avant la première règle, ou déjà vu, ne l'est pas deux fois.
      const fresh = got.filter(({ m }) => m.receivedAt >= start && !done.has(keyOf(m)) && !held.has(keyOf(m))).sort((a, b) => (a.m.receivedAt < b.m.receivedAt ? -1 : 1)).slice(0, LOT);
      if (!fresh.length) break;
      if (needsBody(liveRules(rules))) {
        const [said, read] = (await call([['Email/get', { accountId, ids: fresh.map((x) => x.m.id), properties: ['bodyValues', 'textBody', 'htmlBody'], fetchTextBodyValues: true, fetchHTMLBodyValues: true, maxBodyValueBytes: BODY }, 'b']]))[0];
        // Le serveur n'a pas pu les lire : aucune règle ne passe, et ces messages seront revus au prochain passage.
        if (said === 'error' || !Array.isArray(read?.list)) throw new Error('messages illisibles : ' + (read?.description || read?.type || 'erreur'));
        for (const x of fresh) {
          const b = read.list.find((y) => y.id === x.m.id), parts = b?.textBody?.length ? b.textBody : b?.htmlBody || [];
          if (!b || parts.some((p) => /^text\//i.test(p.type || 'text/plain') && !b.bodyValues?.[p.partId])) { x.m.body = null; continue; } // celui-là seulement
          x.m.body = parts.map((p) => { const v = b.bodyValues?.[p.partId]?.value || ''; return p.type === 'text/html' ? fromHtml(v) : v; }).join('\n');
        }
      }
      const update = {}, reply = [], late = {};
      for (const { m, box } of fresh) {
        const safe = inList(rules.safe, m.from?.[0]?.email);
        if (box === junk && !safe) continue;
        const what = decide(rules, m), patch = patchFor(what, m, { boxes, roles });
        // Un expéditeur approuvé, rangé aux indésirables par son serveur, en revient.
        if (box === junk && !patch.mailboxIds) Object.assign(patch, { mailboxIds: { [inbox]: true }, 'keywords/$junk': null, 'keywords/$notjunk': true });
        if (Object.keys(patch).length) update[m.id] = patch;
        if (rules.vacation?.on && !what.junk && !what.trash && !st.late[keyOf(m)]) reply.push(m);
      }
      if (Object.keys(update).length) {
        // Ceux qu'on reprend passent après les nouveaux, à part : ce que le serveur leur refuse encore ne retient pas les autres.
        const old = new Set(fresh.filter((x) => st.late[keyOf(x.m)]).map((x) => x.m.id)), bad = {};
        const lots = [false, true].map((l) => Object.fromEntries(Object.entries(update).filter(([id]) => old.has(id) === l))).filter((x) => Object.keys(x).length);
        const outs = await call(lots.map((x, i) => ['Email/set', { accountId, update: x }, 's' + i]));
        lots.forEach((x, i) => {
          const [name, res] = outs.find((o) => o[2] === 's' + i) || ['error', { type: 'serverFail' }];
          Object.assign(bad, name === 'error' ? Object.fromEntries(Object.keys(x).map((id) => [id, res || {}])) : res?.notUpdated);
        });
        moved += Object.keys(update).length - Object.keys(bad).length;
        let said = 0;
        for (const { m, box } of fresh) {
          if (!bad[m.id]) continue;
          const k = keyOf(m), first = st.late[k]?.first || Date.now(), again = BUSY.test(bad[m.id].type || '') && Date.now() - first < RETRY;
          // Noté au journal la première fois, et quand on y renonce ; pas à chaque essai.
          if (!st.late[k] || !again) said++;
          if (again) { held.add(k); late[k] = { id: m.id, box, first }; }
        }
        if (said) { const one = Object.values(bad)[0]; log('warn', 'regles.refus', { compte: who, messages: said, raison: one.description || one.type || '' }); }
      }
      // La page a pu enregistrer d'autres règles entre-temps : on ne touche qu'à ce qui est à nous.
      const newest = fresh.at(-1).m.receivedAt, now = read(key);
      now.done = [...new Set([...now.done, ...fresh.map((x) => keyOf(x.m)).filter((k) => !late[k])])].slice(-1500);
      for (const x of fresh) delete now.late[keyOf(x.m)];
      Object.assign(now.late, late);
      if (newest > (now.seen || '')) now.seen = newest;
      now.from ||= start;
      write(key, now);
      st = { ...now, rules };
      if (reply.length) await answer(key, reply, { call, upload, accountId, who }).catch((e) => log('warn', 'absence.echec', { compte: who, raison: e.message }));
      if (fresh.length < LOT) break;
    }
    if (moved) log('info', 'regles.appliquees', { compte: who, messages: moved });
    return moved;
  }

  // ---------- réponse d'absence ----------
  async function answer(key, list, { call, upload, accountId, who }) {
    const st = read(key), v = st.rules.vacation;
    if (!upload || !v?.on || !v.text.trim() || !awayNow(v)) return;
    const ids = (await call([['Identity/get', { accountId, ids: null }, 'i']], SUB))[0][1].list || [], mine = ids.map((i) => i.email).filter(Boolean);
    const boxes = (await call([['Mailbox/get', { accountId, properties: ['role'] }, 'm']]))[0][1].list || [], drafts = boxes.find((b) => b.role === 'drafts') || boxes.find((b) => b.role === 'inbox');
    for (const m of list) {
      const headers = Object.fromEntries(Object.entries(HEADS).map(([h, k]) => [k, Array.isArray(m[h]) ? m[h].length > 0 : m[h]]));
      const to = answerable({ ...m, headers }, mine), now = Date.now(), at = Date.parse(m.receivedAt);
      if (!to || now - at > STALE || (st.away && m.receivedAt < st.away) || now - (st.replied[to] || 0) < AGAIN) continue;
      for (const [k, t] of Object.entries(st.replied)) if (now - t > 4 * AGAIN) delete st.replied[k];
      if (Object.values(st.replied).filter((t) => now - t < 86400e3).length >= A_DAY) return;
      const all = [...(m.to || []), ...(m.cc || [])].map((a) => a.email?.toLowerCase()), id = ids.find((i) => all.includes(i.email?.toLowerCase())) || ids[0];
      if (!id) return;
      // Noté avant d'envoyer : un envoi qui échoue ne se répète pas sans fin.
      st.replied[to] = now;
      const fresh = read(key);
      write(key, { ...fresh, replied: st.replied });
      const raw = plainMime({ from: { name: id.name || '', email: id.email }, to: { email: to }, subject: v.subject || `Re: ${m.subject || ''}`.trim(), text: v.text, inReplyTo: m.messageId || [], headers: ['Auto-Submitted: auto-replied', 'X-Auto-Response-Suppress: All', 'Precedence: auto_reply'] });
      const { blobId } = await upload(Buffer.from(raw, 'utf8'));
      const made = (await call([['Email/import', { accountId, emails: { r: { blobId, mailboxIds: { [drafts.id]: true }, keywords: { $draft: true, $seen: true } } } }, 'i']]))[0][1];
      if (!made?.created?.r) throw new Error(made?.notCreated?.r?.description || 'message refusé');
      const sent = (await call([['EmailSubmission/set', { accountId, create: { s: { identityId: id.id, emailId: made.created.r.id } }, onSuccessDestroyEmail: ['#s'] }, 's']], SUB))[0];
      if (!sent[1]?.created?.s) { await call([['Email/set', { accountId, destroy: [made.created.r.id] }, 'd']]).catch(() => {}); throw new Error(Object.values(sent[1]?.notCreated || {})[0]?.description || sent[1]?.description || 'envoi refusé'); }
      log('info', 'absence.reponse', { compte: who, a: mask(to) });
    }
  }
  return {
    off,
    // Ce compte a-t-il besoin de ces règles ?
    serves: (caps) => !off && !(caps || []).includes(SIEVE),
    get(key) { const st = read(key); return { rev: st.rev, rules: st.rules, active: busy(st.rules) }; },
    save, run,
    active: (key) => { try { return !off && busy(read(key).rules); } catch { return false; } },
    // Un compte retiré, une personne supprimée : rien n'en reste.
    forget(key) { try { fs.unlinkSync(fileOf(key)); } catch { /* il n'y en avait pas */ } },
  };
}

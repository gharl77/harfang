// Écoute des comptes en l'absence de la personne : notifications application fermée et retour des messages reportés.
import crypto from 'node:crypto';
import { FAR, FAR_AGAIN, NEAR, alarmKey, alarmsOf, alarmText, remindOf, startOf, taskAlarms, taskEvent, taskText } from '../public/alarms.js';
import { meetingOf } from '../public/meet.js';
import { spread } from '../public/recur.js';
import { dueGroup, dueNow, dueOf, readTodos, todoSaid, todoTold, wallNow } from '../public/afaire.js';
import { dayStart, followed, followedOf, morningDue, morningText, spanIn } from '../public/matin.js';
import { reviewNudges } from '../public/relance.js';
import { boxWanted, boxesWanted, brief, codeIn, detailOf, fromHtml, fromWanted, notice, quietNow, tagOf, words } from '../public/notice.js';
import { IGNORE_PROPS, ignoredIn, matchOf } from '../public/ignorees.js';
import { SCREEN_PROPS, addrOf, newSenders } from '../public/tri.js';
import { FLUX_TEST, isState, listen } from './flux.js';

export function createWatch({ store, pusher, openAccount, log, mask, HttpError, KEY, prefsOf = () => ({}), rules = null, sweeps = null, toolsOf = null, feeds = null, tasks = null }) {
  // Harfang prévient lui-même les appareils : pour chaque compte où la personne l'a demandé, il reste à
  // l'écoute du serveur de courriel. Il lui faut pour cela une copie du mot de passe du compte, chiffrée
  // avec une clé du serveur (et non celle de la personne) : c'est un choix fait compte par compte.
  const WATCH_KEY = crypto.createHmac('sha256', KEY).update('harfang/ecoute').digest();
  function sealWatch(secret) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', WATCH_KEY, iv);
    const ct = Buffer.concat([c.update(secret, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]);
  }
  function unsealWatch(blob) {
    try { const b = Buffer.from(blob), d = crypto.createDecipheriv('aes-256-gcm', WATCH_KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch { return null; }
  }
  // Seuls les services de notifications des navigateurs sont acceptés comme destination.
  // (Chez Google, seulement les noms du service de notifications : googleapis.com en sert bien d'autres, dont des espaces de stockage.)
  const PUSH_HOSTS = /(^|\.)(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$|^(fcm|android)\.googleapis\.com$/i;
  // Le fuseau d'une personne, tel qu'elle l'a réglé : un nom que le moteur ne connaît pas (écrit à la main dans ses réglages) ne doit
  // faire échouer ni ses rappels ni ceux des autres. On retombe alors sur UTC.
  const zoneOf = (z) => { try { return new Intl.DateTimeFormat('en', { timeZone: String(z || 'Etc/UTC').slice(0, 60) }).resolvedOptions().timeZone; } catch { return 'Etc/UTC'; } };
  const pushEndpointOk = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' && PUSH_HOSTS.test(x.hostname)) || (!!process.env.PUSH_TEST_ENDPOINT && u.startsWith(process.env.PUSH_TEST_ENDPOINT)); } catch { return false; } };
  const mailCall = async (ctx, methodCalls, extra = []) => {
    if (ctx.imap) return (await ctx.imap.jmap(...ctx.creds, { methodCalls })).methodResponses;
    const r = await fetch(ctx.s.apiUrl, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { Authorization: ctx.auth.a, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail', ...extra], methodCalls }) });
    if (r.status === 401) throw new HttpError(401, 'Identifiants refusés');
    return (await r.json()).methodResponses;
  };
  const watchers = new Map(); // compte → { ac, sig }
  const taskTold = new Map(); // « personne|rappel » d'une tâche → quand : dit une fois, même si plusieurs comptes la voient
  const unread = new Map();   // compte → non lus de sa boîte de réception, pour la pastille de l'icône
  const heads = new Map();    // compte → ses derniers non lus de la boîte de réception (de qui, quoi, quand), pour Home Assistant
  const FEW = 5;              // au-delà, les derniers arrivés, et combien d'autres
  const outages = new Map();  // compte → sa panne en cours (voir « down » dans runWatch)
  // Un serveur de courriel qui ne répond plus depuis ce temps : c'est dit, au journal et sur les appareils, puis son retour.
  const DOWN_AFTER = Number(process.env.WATCH_DOWN_TEST_MS) > 0 ? Number(process.env.WATCH_DOWN_TEST_MS) : 15 * 60e3;
  // Sans appareil abonné, personne n'attend d'être prévenu : pas d'écoute en direct, une vérification de temps en temps (règles,
  // ménage, messages reportés, Home Assistant), et l'écoute reprend dès qu'un appareil s'abonne (voir « pokeWatchers »).
  const RESTING = Number(process.env.WATCH_REST_TEST_MS) > 0 ? Number(process.env.WATCH_REST_TEST_MS) : 5 * 60e3;
  async function runWatch(row, ac) {
    const who = mask(row.config.username);
    // Le secret le plus récent : avec OAuth, le fournisseur en donne parfois un autre, et l'ancien cesse de valoir.
    const secret = () => unsealWatch(store.watched().find((x) => x.id === row.id)?.watch || row.watch);
    if (!secret()) return log('warn', 'ecoute.illisible', { compte: who });
    // Le garder ne relance pas l'écoute, qui vient de s'en servir.
    const save = (next) => { const blob = sealWatch(next), w = watchers.get(row.id); store.setWatch(row.user_id, row.id, blob); if (w) w.sig = blob.toString('hex'); };
    // Par dossier, la date du dernier message annoncé. (Une simple date : celle de la boîte de réception, avant qu'on choisisse.)
    let sinceOf = {};
    try { sinceOf = row.notified?.startsWith('{') ? JSON.parse(row.notified) : row.notified ? { inbox: row.notified } : {}; } catch { /* on repart d'ici */ }
    let started = false, timer = null, wait = 5000, refusals = 0;
    // La panne en cours : gardée hors de cette écoute, qu'un redémarrage de l'écoute (mot de passe, sauvegarde rendue) ne l'oublie pas.
    const down = () => outages.get(row.id) || outages.set(row.id, { since: 0, logged: false, told: false }).get(row.id);
    const told = new Set(), pending = new Set(); // annoncés ; et encore non lus
    const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); ac.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
    const boxesOf = async (ctx, properties) => (await mailCall(ctx, [['Mailbox/get', { accountId: ctx.s.accountId, properties }, 'm']]))[0][1].list;
    // À chaque appareil, selon ce qu'il accepte de montrer. « say » rend ce qu'on sait du message (voir public/notice.js) ;
    // « to(appareil) » dit s'il le veut.
    const send = async (say, rest, to = () => true) => {
      const mine = store.listAccounts(row.user_id), account = mine.length > 1 ? row.title : ''; // seul, le nommer n'apprendrait rien
      const total = mine.reduce((n, x) => n + ((x.watch && unread.get(x.id)) || 0), 0);
      let sent = 0;
      for (const sub of store.subsOf(row.user_id)) {
        if (!to(sub)) continue;
        const lang = sub.lang || 'fr', detail = detailOf(sub.detail), { title, body } = typeof say === 'function' ? say(lang, sub) : notice({ ...say, account, detail, lang });
        const code = typeof say !== 'function' && say.code && !['none', 'sender'].includes(detail) ? { code: say.code } : {};
        const out = await pusher.send(sub, { harfang: 2, title, body, lang, account: row.id, unread: total, ...rest, ...code }, {
          still: () => !ac.signal.aborted && (!rest.email || pending.has(rest.email)),
          note: (level, raison) => log(level, 'ecoute.push', { compte: who, service: new URL(sub.endpoint).host, raison }) });
        if (out === 'gone') store.delSub(sub.endpoint); else if (out === 'ok' || out === 'late') sent++;
      }
      return sent;
    };
    // Les messages non lus de la boîte de réception, et des dossiers qu'un appareil a choisis, les plus récents d'abord : ceux qu'on
    // n'a pas encore annoncés le sont.
    const check = async (ctx) => {
      // Les règles d'abord : ce qu'elles rangent ailleurs n'a pas à être annoncé.
      if (rules?.serves(ctx.s.caps)) await rules.run(`local:${row.user_id}:${row.id}`, { ...toolsOf(ctx), who }).catch((e) => log('warn', 'regles.echec', { compte: who, raison: e.message }));
      // Le ménage aussi (voir lib/menage.js) : ce qu'il range n'a pas à être annoncé.
      if (sweeps && toolsOf) await sweeps.run(`local:${row.user_id}:${row.id}`, { ...toolsOf(ctx), who }).catch((e) => log('warn', 'menage.echec', { compte: who, raison: e.message }));
      const id = ctx.s.accountId, list0 = await boxesOf(ctx, ['role', 'unreadEmails']), inbox = list0.find((x) => x.role === 'inbox');
      if (!inbox) return;
      unread.set(row.id, inbox.unreadEmails || 0);
      const subs = store.subsOf(row.user_id), known = new Set(list0.map((x) => x.id));
      const boxes = [...new Set([inbox.id, ...subs.flatMap((x) => boxesWanted(x.rules, row.id) || [])])].filter((x) => known.has(x)).slice(0, 12);
      more = boxes.length > 1;
      const r = await mailCall(ctx, boxes.flatMap((box, i) => [
        ['Email/query', { accountId: id, filter: { operator: 'AND', conditions: [{ inMailbox: box }, { notKeyword: '$seen' }] }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 40 }, 'q' + i],
        ['Email/get', { accountId: id, '#ids': { resultOf: 'q' + i, name: 'Email/query', path: '/ids' }, properties: ['receivedAt', 'from', 'subject'] }, 'e' + i]]));
      const fresh = [], keep = [];
      let moved = false, shifted = false; // « shifted » : des messages ont quitté la boîte de réception (voir plus bas)
      pending.clear();
      for (const [i, box] of boxes.entries()) {
        const list = r.find((x) => x[2] === 'e' + i && x[0] === 'Email/get')?.[1]?.list;
        if (!Array.isArray(list)) continue;
        if (box === inbox.id) heads.set(row.id, list.map((e) => ({ from: e.from?.[0] || null, subject: e.subject || '', at: e.receivedAt })));
        // Nouveau : arrivé après le dernier annoncé. Quand on lit le plus récent, celui d'avant redevient « le plus récent non
        // lu » sans être nouveau pour autant ; un message reporté qui revient ne l'est pas non plus.
        const key = box === inbox.id ? 'inbox' : box, since = sinceOf[key] || '', first = !started || !since;
        fresh.push(...list.filter((e) => !told.has(e.id) && (first ? since && e.receivedAt > since : e.receivedAt >= since)).map((e) => ({ id: e.id, at: e.receivedAt, box })).reverse());
        const newest = [...list.map((e) => e.receivedAt), since || new Date().toISOString()].sort().pop();
        for (const e of list) { told.add(e.id); pending.add(e.id); keep.push(brief(e.id)); }
        if (newest !== since) { sinceOf[key] = newest; moved = true; }
      }
      started = true;
      while (told.size > 900) told.delete(told.values().next().value);
      if (moved) store.setNotified(row.id, JSON.stringify(sinceOf));
      if (!fresh.length) return;
      // Ce qui continue une conversation ignorée n'est pas annoncé ; arrivé dans la boîte de réception, il va aux éléments
      // supprimés, comme le ferait l'interface (voir public/ignore.js).
      const ignored = ignoredIn(prefsOf(`local:${row.user_id}:${row.id}`).ignored, id);
      if (ignored.length) {
        const trash = list0.find((x) => x.role === 'trash');
        const seen = (await mailCall(ctx, [['Email/get', { accountId: id, ids: fresh.map((e) => e.id), properties: IGNORE_PROPS }, 'g']]))[0]?.[1]?.list || [];
        const hit = new Set(seen.filter((m) => !m.keywords?.$draft && matchOf(ignored, m)).map((m) => m.id));
        if (hit.size) {
          const away = trash ? fresh.filter((e) => hit.has(e.id) && e.box === inbox.id).map((e) => e.id) : [];
          if (away.length) { shifted = true; await mailCall(ctx, [['Email/set', { accountId: id, update: Object.fromEntries(away.map((x) => [x, { mailboxIds: { [trash.id]: true } }])) }, 's']]).catch((e) => log('warn', 'ecoute.ignorees', { compte: who, raison: e.message })); }
          for (const x of hit) pending.delete(x);
          fresh.splice(0, fresh.length, ...fresh.filter((e) => !hit.has(e.id)));
          log('info', 'ecoute.ignorees', { compte: who, messages: hit.size, ranges: away.length });
          if (!fresh.length) return;
        }
      }
      // Nouveaux expéditeurs à trier, si la personne l'a choisi : leur message va « À trier », sans être annoncé ; celui de quelqu'un
      // qu'elle a refusé va aux éléments supprimés. Comme le ferait l'interface (voir public/trier.js).
      const mine = prefsOf(`local:${row.user_id}:${row.id}`), screen = mine.screen === 'on' && list0.find((x) => x.id === mine.screenBox && !x.role);
      if (screen) {
        const arrived = fresh.filter((e) => e.box === inbox.id).map((e) => e.id);
        const seen = arrived.length ? (await mailCall(ctx, [['Email/get', { accountId: id, ids: arrived, properties: SCREEN_PROPS }, 'g']]))[0]?.[1]?.list || [] : [];
        const trash = list0.find((x) => x.role === 'trash'), no = trash ? seen.filter((m) => Array.isArray(mine.screenNo) && mine.screenNo.includes(addrOf(m)) && !m.keywords?.$draft) : [];
        const call = async (calls) => Object.fromEntries((await mailCall(ctx, calls)).filter(([name]) => name !== 'error').map(([, args, k]) => [k, args]));
        const held = await newSenders(call, id, seen.filter((m) => !no.includes(m)), { since: mine.screenSince || '', ok: mine.screenOk || [],
          sent: list0.find((x) => x.role === 'sent')?.id, skip: [screen.id, ...list0.filter((x) => x.role === 'trash' || x.role === 'junk').map((x) => x.id)] }).catch((e) => { log('warn', 'ecoute.tri', { compte: who, raison: e.message }); return []; });
        const update = { ...Object.fromEntries(held.map((m) => [m.id, { mailboxIds: { [screen.id]: true } }])), ...Object.fromEntries(no.map((m) => [m.id, { mailboxIds: { [trash.id]: true } }])) };
        if (Object.keys(update).length) {
          shifted = true;
          await mailCall(ctx, [['Email/set', { accountId: id, update }, 's']]).catch((e) => log('warn', 'ecoute.tri', { compte: who, raison: e.message }));
          const gone = new Set(Object.keys(update));
          for (const x of gone) pending.delete(x);
          fresh.splice(0, fresh.length, ...fresh.filter((e) => !gone.has(e.id)));
          log('info', 'ecoute.tri', { compte: who, a_trier: held.length, refuses: no.length });
          if (!fresh.length) return;
        }
      }
      if (!subs.length) return; // personne à prévenir : ni texte à lire, ni notification
      fresh.sort((x, y) => (x.at < y.at ? -1 : 1));
      // Ce qui a été rangé ailleurs n'est plus à lire : le nombre que montre l'icône est relu.
      if (shifted) { const again = (await boxesOf(ctx, ['role', 'unreadEmails']).catch(() => [])).find((x) => x.role === 'inbox'); if (again) unread.set(row.id, again.unreadEmails || 0); }
      // Le texte est lu dès qu'un appareil montre l'objet : un code à usage unique s'y trouve souvent plus loin que l'aperçu.
      const show = fresh.length > FEW ? fresh.slice(1 - FEW) : fresh, whole = subs.some((x) => !['none', 'sender'].includes(detailOf(x.detail)));
      const got = (await mailCall(ctx, [['Email/get', { accountId: id, ids: show.map((e) => e.id), properties: ['from', 'subject', 'receivedAt', 'preview', ...(whole ? ['textBody', 'bodyValues'] : [])], ...(whole ? { fetchTextBodyValues: true, maxBodyValueBytes: 8000 } : {}) }, 'e']]))[0][1].list || [];
      let sent = 0;
      const open = (sub, box) => !quietNow(sub.rules) && boxWanted(sub.rules, row.id, box, inbox.id);
      // « 4 autres » ne dit pas de qui : pas à un appareil qui n'attend que certaines personnes.
      if (fresh.length > show.length) sent += await send({ others: fresh.length - show.length }, { tag: `harfang-${row.id}-autres` }, (sub) => open(sub, inbox.id) && fromWanted({ ...sub.rules, list: [] }, { email: 'x@x' }));
      for (const { id: eid, box } of show) {
        const e = got.find((x) => x.id === eid);
        if (!e) continue;
        const text = (e.textBody || []).map((p) => { const v = e.bodyValues?.[p.partId]?.value || ''; return p.type === 'text/html' ? fromHtml(v) : v; }).join('\n');
        // Le début seul tient en une ligne, que le serveur de courriel a déjà préparée.
        const code = codeIn({ subject: e.subject, text: text || e.preview || '' });
        sent += await send({ from: e.from?.[0], subject: e.subject, text: text || e.preview, code }, { email: e.id, tag: tagOf(row.id, e.id), at: Date.parse(e.receivedAt) || 0, keep, acts: 1 }, (sub) => open(sub, box) && fromWanted(sub.rules, e.from?.[0]));
      }
      log('info', 'ecoute.notification', { compte: who, appareils: sent, messages: fresh.length });
    };
    // Messages reportés : ceux dont l'heure est arrivée reviennent dans la boîte de réception, non lus, et
    // l'appareil en est prévenu. Même convention que l'interface (dossier « Reportés », mot-clé daté).
    const wake = async (ctx) => {
      const id = ctx.s.accountId, boxes = await boxesOf(ctx, ['name', 'role', 'parentId']);
      const inbox = boxes.find((b) => b.role === 'inbox'), named = boxes.filter((b) => !b.role && /^(reportés|snoozed)$/i.test(b.name));
      // Le dossier noté par l'interface (il a pu être renommé), sinon reconnu à son nom.
      const noted = prefsOf(`local:${row.user_id}:${row.id}`).snoozeBox, box = boxes.find((b) => b.id === noted && !b.role) || named.find((b) => !b.parentId) || named[0];
      const r = inbox && box ? await mailCall(ctx, [['Email/query', { accountId: id, filter: { inMailbox: box.id }, limit: 200 }, 'q'],
        ['Email/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['keywords', 'subject', 'from', 'preview'] }, 'e']]) : null;
      const list = r?.[1]?.[1]?.list || [];
      // Rien à surveiller : on espace les vérifications (dix minutes) jusqu'à ce qu'un message soit reporté.
      idleTicks = list.length ? 0 : 9;
      const due = list.map((e) => ({ e, kw: Object.keys(e.keywords || {}).find((k) => k.startsWith('harfang-snooze-')) })).filter((x) => x.kw && Number(x.kw.slice(15)) * 1000 <= Date.now());
      if (!due.length) return;
      await mailCall(ctx, [['Email/set', { accountId: id, update: Object.fromEntries(due.map(({ e }) => [e.id, { mailboxIds: { [inbox.id]: true }, 'keywords/$seen': null, 'keywords/harfang-back': true }])) }, 's']]);
      for (const { e } of due) { told.add(e.id); pending.add(e.id); }
      for (const { e } of due.slice(0, 3)) await send({ from: e.from?.[0], subject: e.subject, text: e.preview, reminder: true }, { email: e.id, tag: tagOf(row.id, 'rappel ' + e.id), acts: 1 });
      log('info', 'ecoute.rappel', { compte: who, messages: due.length });
    };
    // « Me rappeler si personne ne répond » : ce dont l'heure est passée sans réponse est annoncé (voir public/relance.js).
    let nudgeRest = 0, nudging = null, nudgesDue = 0;
    // Chercher une réponse dans un très gros dossier peut prendre plus d'une minute : une vérification à la fois.
    const nudge = (ctx) => (nudging ||= nudgeNow(ctx).finally(() => { nudging = null; }));
    const nudgeNow = async (ctx) => {
      if (nudgeRest > 0) { nudgeRest--; return; }
      const id = ctx.s.accountId, boxes = await boxesOf(ctx, ['role']), box = (r) => boxes.find((b) => b.role === r)?.id, sentId = box('sent');
      const call = async (calls, extra) => { const out = {}; for (const [name, args, tag] of await mailCall(ctx, calls, extra)) if (name === 'error') throw new Error(args?.description || args?.type || 'erreur'); else out[tag] ??= args; return out; };
      const people = sentId ? (await call([['Identity/get', { accountId: id }, 'i']], ['urn:ietf:params:jmap:submission']).catch(() => null))?.i?.list || [] : [];
      const r = sentId ? await reviewNudges({ call, accountId: id, sentId, places: ctx.imap ? (box('all') ? [box('all')] : ['inbox', 'archive', 'trash'].map(box).filter(Boolean)) : [], mine: new Set([row.config.username, ...people.map((x) => x.email)].map((x) => String(x || '').toLowerCase())) }) : { due: [], waiting: [], fresh: [] };
      // Rien à surveiller : on regarde moins souvent (dix minutes).
      nudgeRest = r.waiting.length ? 0 : 9;
      nudgesDue = r.due.length;
      for (const e of r.fresh) pending.add(e.id);
      for (const e of r.fresh.slice(0, 3)) await send({ from: e.to?.[0], subject: e.subject, nudge: true }, { email: e.id, tag: tagOf(row.id, 'relance ' + e.id), kind: 'relance' });
      if (r.fresh.length) log('info', 'ecoute.relance', { compte: who, messages: r.fresh.length });
    };
    // « À faire » : l'échéance venue (à neuf heures, si elle n'a pas d'heure), on le rappelle, une fois. La liste est relue de temps en
    // temps, seulement s'il y en a : la page le note dans les réglages du compte.
    let todos = [], todoAt = 0, todoing = null;
    const TODO_AGAIN = (ctx) => (ctx.imap ? 15 : 5) * 60e3;
    const todo = (ctx) => (todoing ||= todoNow(ctx).finally(() => { todoing = null; }));
    const todoNow = async (ctx) => {
      if (!prefsOf(`local:${row.user_id}:${row.id}`).todoOn || !store.subsOf(row.user_id).length) { todos = []; todoAt = 0; return; }
      const id = ctx.s.accountId, call = async (calls) => { const out = {}; for (const [name, args, tag] of await mailCall(ctx, calls)) if (name === 'error') throw new Error(args?.description || args?.type || 'erreur'); else out[tag] ??= args; return out; };
      if (Date.now() - todoAt > TODO_AGAIN(ctx)) {
        todoAt = Date.now();
        const boxes = await boxesOf(ctx, ['role']);
        todos = await readTodos({ call, accountId: id, skip: boxes.filter((b) => ['trash', 'junk'].includes(b.role)).map((b) => b.id) });
      }
      const now = wallNow(zoneOf(prefsOf(`local:${row.user_id}`).zone)), due = todos.filter((e) => !todoTold(e) && dueNow(dueOf(e), now));
      if (!due.length) return;
      // Terminé, ou remis à plus tard, entre-temps ? On revoit ceux-là avant de les annoncer.
      const fresh = (await call([['Email/get', { accountId: id, ids: due.map((e) => e.id), properties: ['keywords'] }, 'e']])).e.list || [];
      for (const e of due) { const f = fresh.find((x) => x.id === e.id); e.keywords = f ? f.keywords : {}; }
      const still = due.filter((e) => !todoTold(e) && dueNow(dueOf(e), now));
      if (!still.length) return;
      await call([['Email/set', { accountId: id, update: Object.fromEntries(still.map((e) => [e.id, todoSaid()])) }, 's']]);
      for (const e of still) { e.keywords = { ...e.keywords, 'harfang-afaire-dit': true }; pending.add(e.id); }
      for (const e of still.slice(0, 5)) await send({ from: e.from?.[0], subject: e.subject, todo: true }, { email: e.id, tag: tagOf(row.id, 'afaire ' + e.id), kind: 'afaire' });
      log('info', 'ecoute.afaire', { compte: who, messages: still.length });
    };
    // Rappels d'agenda : les événements du jour et du lendemain sont relus de temps en temps ; chaque rappel part à son heure.
    const CALENDARS = 'urn:ietf:params:jmap:calendars', TASKS = 'urn:ietf:params:jmap:tasks', rung = new Map();
    let alarms = [], far = [], readAt = 0, farAt = 0, more = false;
    // Les événements du compte entre deux instants, séries dépliées, et ses calendriers.
    const ownEvents = async (ctx, from, to, limit, zone) => {
      const stamp = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z';
      const id = ctx.s.accountId, ask = (expand) => mailCall(ctx, [['Calendar/get', { accountId: id, ids: null }, 'c'], ['CalendarEvent/query', { accountId: id, filter: { after: stamp(from), before: stamp(to) }, ...(expand ? { expandRecurrences: true, timeZone: zone } : {}), limit }, 'q'],
        ['CalendarEvent/get', { accountId: id, '#ids': { resultOf: 'q', name: 'CalendarEvent/query', path: '/ids' } }, 'e']], [CALENDARS]);
      // Un serveur qui ne sait pas déplier les séries : sans. Celui qui refuse, ou ne répond pas, ne fera pas mieux aussitôt après.
      let r = await ask(true);
      const q = r.find((x) => x[2] === 'q');
      if (!r.some((x) => x[2] === 'e' && x[0] === 'CalendarEvent/get') && !(q?.[0] === 'error' && /^(?:forbidden|serverFail|serverUnavailable|accountNotFound|unknownMethod)$/.test(q[1]?.type || ''))) r = await ask(false);
      const list = r.find((x) => x[2] === 'e' && x[0] === 'CalendarEvent/get')?.[1]?.list || [], cals = r.find((x) => x[2] === 'c')?.[1]?.list || [];
      return { list: spread(list, from, to, zone), cals };
    };
    const remind = async (ctx) => {
      const person = prefsOf(`local:${row.user_id}`), usual = remindOf(person.remind), zone = zoneOf(person.zone);
      // Les agendas abonnés dont la personne veut les rappels : un seul de ses comptes à l'écoute s'en charge, pour ne pas les dire deux fois.
      const cal = (ctx.s.caps || []).includes(CALENDARS), subscribed = !!feeds && store.watched().filter((x) => x.user_id === row.user_id && watchers.has(x.id)).map((x) => x.id).sort()[0] === row.id;
      // Les tâches : celles du serveur de courriel, s'il en a ; sinon celles que Harfang garde (lib/taches.js).
      const ownTasks = (ctx.s.caps || []).includes(TASKS), keptTasks = !ownTasks && !!tasks?.serves(ctx.s.caps);
      if (usual === 'off' || !(cal || subscribed || ownTasks || keptTasks) || !store.subsOf(row.user_id).length) { alarms = []; far = []; return; }
      const start = Date.now();
      const fromFeeds = async (from, to) => {
        if (!subscribed) return [];
        const r = await feeds.events(`local:${row.user_id}`, new Date(from).toISOString(), new Date(to).toISOString(), { remind: true }).catch(() => null);
        return spread(r?.events || [], from, to, zone).flatMap((e) => alarmsOf(e, usual, zone).map((at) => ({ e, at, key: alarmKey(e, at) })));
      };
      const chores = async (from, to) => {
        if (!ownTasks && !keptTasks) return [];
        const id = ctx.s.accountId, calls = [['Task/query', { accountId: id, filter: { progress: ['needs-action', 'in-process'] }, limit: 2000 }, 'q'],
          ['Task/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Task/query', path: '/ids' }, properties: ['id', 'uid', 'title', 'due', 'start', 'timeZone', 'showWithoutTime', 'progress', 'alerts'] }, 't']];
        const r = ownTasks ? await mailCall(ctx, calls, [TASKS]) : (await tasks.answer(`local:${row.user_id}`, calls, id, ctx.imap ? ctx.imap.davOf(...ctx.creds) : null)).methodResponses;
        const list = r.find((x) => x[2] === 't' && x[0] === 'Task/get')?.[1]?.list || [];
        return list.filter((x) => x.alerts).flatMap((x) => { const e = taskEvent(x); return taskAlarms(x, usual, zone).filter((at) => at > from && at < to).map((at) => ({ e, at, key: alarmKey(e, at), task: x })); });
      };
      // Les tâches, sans date de fin, sont relues avec les événements proches.
      const read = async (from, to, limit, withTasks = false) => [...(cal ? await own(from, to, limit).catch(() => []) : []), ...await fromFeeds(from, to), ...(withTasks ? await chores(from, to).catch(() => []) : [])];
      const own = async (from, to, limit) => {
        const { list, cals } = await ownEvents(ctx, from, to, limit, zone);
        const usualOf = (e) => { const c = cals.find((x) => e.calendarIds?.[x.id]); return (e.showWithoutTime ? c?.defaultAlertsWithoutTime : c?.defaultAlertsWithTime) || null; };
        return list.flatMap((e) => alarmsOf(e, usual, zone, usualOf(e)).map((at) => ({ e, at, key: alarmKey(e, at) })));
      };
      if (start - readAt > 10 * 60e3) { readAt = start; alarms = await read(start - 3600e3, start + NEAR, 300, true); }
      // Un rappel peut être demandé bien à l'avance : les événements plus lointains sont relus chaque heure.
      if (start - farAt > FAR_AGAIN) { farAt = start; far = (await read(start + NEAR, start + FAR, 500).catch(() => [])).filter((x) => x.at < start + 2 * FAR_AGAIN); }
      const now = Date.now();
      for (const [k, at] of rung) if (now - at > 86400e3) rung.delete(k);
      for (const [k, at] of taskTold) if (now - at > 86400e3) taskTold.delete(k);
      // Un rappel manqué de peu (redémarrage) part quand même ; un vieux, non.
      for (const { e, at, key, task } of [...alarms, ...far].filter((x) => x.at <= now && x.at > now - 5 * 60e3 && !rung.has(x.key))) {
        if (rung.has(key)) continue;
        rung.set(key, now);
        if (task) {
          // Les tâches que Harfang garde sont les mêmes pour tous les comptes de la personne : un seul rappel.
          if (taskTold.has(row.user_id + '|' + key)) continue;
          taskTold.set(row.user_id + '|' + key, now);
          const sent = await send((lang) => taskText(task, { lang, zone }), { remind: key, tag: 'harfang-rappel-' + brief(key), at: now, open: 'taches' });
          log('info', 'ecoute.rappel-tache', { compte: who, appareils: sent });
          continue;
        }
        const join = meetingOf(e)?.url || '';
        const sent = await send((lang) => alarmText(e, { lang, zone }), { remind: key, tag: 'harfang-rappel-' + brief(key), at: now, ...(join && join.length < 1200 ? { join } : {}) });
        log('info', 'ecoute.rappel-agenda', { compte: who, appareils: sent });
      }
    };
    // La journée de la personne, vue de ce compte (résumé du matin, Home Assistant) : ses événements d'aujourd'hui, ses tâches dues ou
    // en retard, ses « À faire » du jour, ses relances sans réponse. Lue seulement quand on la demande.
    const readDay = async (ctx) => {
      const person = prefsOf(`local:${row.user_id}`), mine = prefsOf(`local:${row.user_id}:${row.id}`), zone = zoneOf(person.zone), now = Date.now();
      const from = dayStart(zone, now), to = dayStart(zone, now, 1), caps = ctx.s.caps || [], iso = (ms) => new Date(ms).toISOString();
      // Les calendriers que la personne a masqués dans l'agenda ne comptent pas.
      const off = new Set(Array.isArray(person.agendasOff) ? person.agendasOff : []), hidden = new Set(Array.isArray(mine.hiddenCals) ? mine.hiddenCals : []);
      const shown = (key, e) => !Object.keys(e.calendarIds || {}).some((c) => off.has(`${key}|${c}`) || (key === row.id && hidden.has(c)));
      const today = (key) => (e) => {
        const sp = spanIn(e, zone);
        return e.status !== 'cancelled' && shown(key, e) && Number.isFinite(sp.start) && sp.start < to && (sp.end > from || sp.start >= from) ? [{ title: String(e.title || ''), ...sp, key: `${e.uid || e.id}|${e.recurrenceId || e.start}` }] : [];
      };
      const events = [];
      if (caps.includes(CALENDARS)) events.push(...(await ownEvents(ctx, from, to, 300, zone).catch(() => ({ list: [] }))).list.flatMap(today(row.id)));
      // Les agendas abonnés sont à la personne : un seul de ses comptes les lit.
      if (feeds && store.watched().filter((x) => x.user_id === row.user_id && watchers.has(x.id)).map((x) => x.id).sort()[0] === row.id) {
        const r = await feeds.events(`local:${row.user_id}`, iso(from), iso(to)).catch(() => null);
        events.push(...spread(r?.events || [], from, to, zone).flatMap(today('feeds')));
      }
      const due = [], ownTasks = caps.includes(TASKS), keptTasks = !ownTasks && !!tasks?.serves(caps);
      if (ownTasks || keptTasks) {
        const id = ctx.s.accountId, calls = [['Task/query', { accountId: id, filter: { progress: ['needs-action', 'in-process'] }, limit: 2000 }, 'q'],
          ['Task/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Task/query', path: '/ids' }, properties: ['id', 'uid', 'title', 'due', 'timeZone', 'showWithoutTime', 'progress'] }, 't']];
        const r = await (ownTasks ? mailCall(ctx, calls, [TASKS]) : tasks.answer(`local:${row.user_id}`, calls, id, ctx.imap ? ctx.imap.davOf(...ctx.creds) : null).then((x) => x.methodResponses)).catch(() => []);
        for (const x of r.find((y) => y[2] === 't' && y[0] === 'Task/get')?.[1]?.list || []) {
          const at = x.due ? startOf(taskEvent(x), zone) : NaN;
          if (Number.isFinite(at) && at < to) due.push({ key: x.uid || x.id, title: x.title || '', at, late: x.showWithoutTime ? at < from : at < now });
        }
      }
      let todosDue = 0;
      if (mine.todoOn) {
        if (Date.now() - todoAt > TODO_AGAIN(ctx)) {
          try {
            const call = async (calls) => { const out = {}; for (const [name, args, tag] of await mailCall(ctx, calls)) if (name === 'error') throw new Error(args?.description || args?.type || 'erreur'); else out[tag] ??= args; return out; };
            const boxes = await boxesOf(ctx, ['role']);
            todos = await readTodos({ call, accountId: ctx.s.accountId, skip: boxes.filter((b) => ['trash', 'junk'].includes(b.role)).map((b) => b.id) });
            todoAt = Date.now();
          } catch { /* ce qu'on en savait */ }
        }
        const wallTime = wallNow(zone, now);
        todosDue = todos.filter((e) => ['late', 'today'].includes(dueGroup(dueOf(e), wallTime))).length;
      }
      return { at: now, events, tasks: due, todos: todosDue, nudges: nudgesDue };
    };
    let waker = null, idleTicks = 0, ticks = 0;
    // Ses réglages du moment : une adresse de contacts ou d'agenda changée vaut dès l'ouverture suivante.
    const account = () => ({ kind: row.kind, config: store.watched().find((x) => x.id === row.id)?.config || row.config });
    // La journée, gardée dix minutes (« most ») ; « quick » : ce qu'on en sait tout de suite, relue en arrière-plan si c'est vieux.
    let dayAt = 0, dayLast = null, daying = null;
    const day = (most = 10 * 60e3, quick = false) => {
      if (dayLast && Date.now() - dayAt < most) return Promise.resolve(dayLast);
      daying ||= openAccount(account(), secret(), false, save).then(readDay).then((d) => { dayLast = d; dayAt = Date.now(); return d; }).finally(() => { daying = null; });
      if (quick && dayLast) { daying.catch(() => {}); return Promise.resolve(dayLast); }
      return daying;
    };
    if (watchers.get(row.id)) watchers.get(row.id).day = day;
    while (!ac.signal.aborted) {
      try {
        const ctx = await openAccount(account(), secret(), !started, save);
        await check(ctx);
        // Le serveur a répondu (ouvrir le compte peut se passer de lui : sa session est gardée).
        const o = outages.get(row.id);
        if (o?.logged) log('info', 'ecoute.retablie', { compte: who, minutes: Math.round((Date.now() - o.since) / 60e3) });
        // Le retour remplace l'avis de panne (même étiquette), sauf pendant les heures calmes.
        if (o?.told) { const t = row.title || 'Harfang'; await send((lang) => ({ title: t, body: words(lang).back }), { tag: `harfang-${row.id}-panne`, at: Date.now() }, (sub) => !quietNow(sub.rules)).catch(() => {}); }
        outages.delete(row.id);
        // On rouvre le compte à chaque vérification : un jeton OAuth a pu être renouvelé entre-temps.
        const reopen = () => openAccount(account(), secret(), false, save);
        const changed = () => { clearTimeout(timer); timer = setTimeout(async () => { try { await check(await reopen()); } catch {} }, 1500); };
        wake(ctx).catch(() => {});
        clearInterval(waker);
        remind(ctx).catch(() => {});
        nudge(ctx).catch(() => {});
        todo(ctx).catch(() => {});
        waker = setInterval(async () => {
          ticks++;
          try { await remind(await reopen()); } catch {}
          try { await nudge(await reopen()); } catch {}
          try { await todo(await reopen()); } catch {}
          // Un serveur IMAP n'avertit que pour la boîte de réception : les autres dossiers choisis sont relus toutes les trois minutes.
          if (more && ctx.imap && ticks % 3 === 0) { try { await check(await reopen()); } catch {} }
          if (idleTicks > 0) { idleTicks--; return; }
          try { await wake(await reopen()); } catch {}
        }, 60000);
        wait = 5000; refusals = 0;
        if (ac.signal.aborted) break; // arrêtée pendant la vérification : une autre écoute a pris sa place
        if (!store.subsOf(row.user_id).length) {
          log('debug', 'ecoute.en-veille', { compte: who });
          await new Promise((go) => { const w = watchers.get(row.id)?.ac === ac ? watchers.get(row.id) : null, end = () => { clearTimeout(t); ac.signal.removeEventListener('abort', end); if (w?.poke === end) w.poke = null; go(); }, t = setTimeout(end, RESTING); if (w) w.poke = end; ac.signal.addEventListener('abort', end); });
          continue;
        }
        log('debug', 'ecoute.ouverte', { compte: who });
        // (Des nombres de dossiers seulement, sans « Email » : rien de neuf à surveiller.)
        if (ctx.imap) await ctx.imap.events(...ctx.creds, { writableEnded: false, write: (x) => { const s = String(x); if (s.includes('event: state') && s.includes('"Email"')) changed(); } }, ac.signal);
        else {
          await listen(ctx.s.eventSourceUrl, {
            get: (url, { signal }) => fetch(url, { headers: { Authorization: ctx.auth.a, Accept: 'text/event-stream' }, signal }),
            say: (block) => { if (isState(block)) changed(); },
            signal: ac.signal, times: FLUX_TEST, note: (serveur) => log('info', 'direct.retenu', { serveur }),
          });
        }
      } catch (e) {
        if (ac.signal.aborted) break;
        // Certains serveurs refusent passagèrement (trop de connexions) : on ne renonce qu'au troisième refus de suite.
        if (e.status === 401 && ++refusals >= 3) { log('warn', 'ecoute.refusee', { compte: who }); store.setWatch(row.user_id, row.id, null); watchers.delete(row.id); break; }
        log('debug', 'ecoute.coupee', { compte: who, raison: e.message });
        // Plus de vérifications à la minute tant que le serveur ne répond pas : elles reprennent avec lui.
        clearInterval(waker);
        if (e.status !== 401) {
          const o = down();
          o.since ||= Date.now();
          if (Date.now() - o.since >= DOWN_AFTER) {
            const n = Math.round((Date.now() - o.since) / 60e3), t = row.title || 'Harfang';
            if (!o.logged) { o.logged = true; log('warn', 'ecoute.injoignable', { compte: who, minutes: n, raison: e.cause?.code || e.message }); }
            // Dit une fois qu'un appareil l'a reçu : pendant les heures calmes, ou sans appareil, on le redira au prochain essai.
            if (!o.told) o.told = (await send((lang) => ({ title: t, body: words(lang).down(n) }), { tag: `harfang-${row.id}-panne`, at: Date.now() }, (sub) => !quietNow(sub.rules)).catch(() => 0)) > 0;
          }
        }
      }
      await sleep(wait); wait = Math.min(wait * 2, 5 * 60e3);
    }
    clearTimeout(timer); clearInterval(waker); unread.delete(row.id); heads.delete(row.id);
  }
  function syncWatchers() {
    const rows = new Map(store.watched().map((r) => [r.id, r]));
    for (const [id, w] of watchers) { const r = rows.get(id); if (!r || Buffer.from(r.watch).toString('hex') !== w.sig) { w.ac.abort(); watchers.delete(id); } }
    for (const [id, r] of rows) if (!watchers.has(id)) { const ac = new AbortController(); watchers.set(id, { ac, sig: Buffer.from(r.watch).toString('hex') }); runWatch(r, ac).catch((e) => log('warn', 'ecoute.erreur', { raison: e.message })); }
  }
  setTimeout(syncWatchers, 2000);

  // La journée d'une personne, réunie de ses comptes à l'écoute (un compte qui ne répond pas dans les 25 secondes est compté à part).
  async function dayOfPerson(uid, most = 10 * 60e3, quick = false) {
    const rows = store.watched().filter((x) => x.user_id === uid), seen = new Set(), once = (k) => !seen.has(k) && !!seen.add(k);
    const wait = (p) => Promise.race([p, new Promise((r) => { const t = setTimeout(r, 25000, null); t.unref?.(); })]);
    const days = await Promise.all(rows.map(async (x) => { const w = watchers.get(x.id); return { x, d: w?.day ? await wait(w.day(most, quick)).catch(() => null) : null }; }));
    const out = { at: 0, events: [], tasks: [], todos: 0, nudges: 0, unread: 0, accounts: [], heads: [], missing: Math.max(0, store.listAccounts(uid).length - rows.length), silent: 0 };
    for (const { x, d } of days) {
      const n = unread.get(x.id) || 0;
      out.unread += n; out.accounts.push({ name: x.title || '', unread: n });
      out.heads.push(...(heads.get(x.id) || []));
      if (!d) { out.silent++; continue; }
      out.at = Math.max(out.at, d.at);
      // Les tâches que Harfang garde sont les mêmes pour tous les comptes de la personne.
      out.events.push(...d.events.filter((e) => once('e|' + e.key)));
      out.tasks.push(...d.tasks.filter((e) => once('t|' + e.key)));
      out.todos += d.todos; out.nudges += d.nudges;
    }
    out.heads.sort((a, b) => (a.at < b.at ? 1 : -1));
    return out;
  }

  // Le résumé du matin : à l'heure que la personne a choisie (réglage « morning »), une fois par jour, sur ses appareils abonnés.
  // Il part même pendant les heures calmes d'un appareil : c'est elle qui a choisi l'heure.
  const mornings = new Map(); // personne → jour déjà résumé
  async function morning() {
    for (const uid of new Set(store.watched().map((x) => x.user_id))) {
      // Ce qui échoue pour une personne n'empêche pas le résumé des suivantes.
      try { await morningOf(uid); } catch (e) { log('warn', 'matin.erreur', { raison: e.message }); }
    }
  }
  async function morningOf(uid) {
    const person = prefsOf(`local:${uid}`), zone = zoneOf(person.zone), today = morningDue(person.morning, zone);
    if (!today || mornings.get(uid) === today) return;
    if (store.getSetting(`matin:${uid}`, '') === today) { mornings.set(uid, today); return; }
    const subs = store.subsOf(uid);
    if (!subs.length) return;
    mornings.set(uid, today); store.setSetting(`matin:${uid}`, today);
    const d = await dayOfPerson(uid, 0);
    let sent = 0;
    for (const sub of subs) {
      const lang = sub.lang || 'fr', { title, body } = morningText(d, { lang, zone, names: !['none', 'sender'].includes(detailOf(sub.detail)) });
      const out = await pusher.send(sub, { harfang: 2, title, body, lang, tag: 'harfang-matin', at: Date.now(), open: 'journee', unread: d.unread },
        { still: () => true, note: (level, raison) => log(level, 'matin.push', { service: new URL(sub.endpoint).host, raison }) });
      if (out === 'gone') store.delSub(sub.endpoint); else if (out === 'ok' || out === 'late') sent++;
    }
    log('info', 'matin.envoye', { appareils: sent, evenements: d.events.length, taches: d.tasks.length, sans_reponse: d.silent });
  }
  let morningBusy = false;
  const morningTimer = setInterval(() => {
    if (morningBusy) return;
    morningBusy = true;
    morning().catch((e) => log('warn', 'matin.erreur', { raison: e.message })).finally(() => { morningBusy = false; });
  }, Number(process.env.MORNING_TICK_TEST) || 60e3); // (les essais regardent chaque seconde)
  morningTimer.unref?.();

  // Ce que Home Assistant lit (voir lib/local.js, /api/maison) : des nombres ; de qui, quoi et les titres, seulement si la personne l'a
  // permis (« detail »). Ce qu'on en sait tout de suite : une journée plus vieille que dix minutes est relue pour la fois suivante.
  async function homeOf(uid, { detail = false } = {}) {
    const person = prefsOf(`local:${uid}`), list = followedOf(person.haSenders), now = Date.now(), iso = (ms) => new Date(ms).toISOString();
    const d = await dayOfPerson(uid, 10 * 60e3, true);
    const next = [...d.events].filter((e) => !e.allDay && e.end > now).sort((a, b) => a.start - b.start)[0] || null;
    const theirs = d.heads.filter((m) => followed(list, m.from?.email));
    const mail = (m) => (m ? { from: m.from?.name || m.from?.email || '', address: m.from?.email || '', subject: m.subject, at: m.at } : null);
    return {
      unread: d.unread, accounts: d.accounts, followed_unread: theirs.length,
      ...(detail ? { latest: mail(d.heads[0]), followed_latest: mail(theirs[0]) } : {}),
      events_today: d.events.length,
      next_event: next ? { start: iso(next.start), end: iso(next.end), ...(detail ? { title: next.title } : {}) } : null,
      tasks_due: d.tasks.length, tasks_late: d.tasks.filter((x) => x.late).length, todos_due: d.todos, nudges: d.nudges,
      accounts_not_listening: d.missing, updated: iso(d.at || now),
    };
  }
  // Un appareil vient de s'abonner : les comptes en veille de la personne reprennent l'écoute en direct.
  const pokeWatchers = (uid) => { for (const r of store.watched()) if (r.user_id === uid) watchers.get(r.id)?.poke?.(); };
  return { sealWatch, unsealWatch, pushEndpointOk, watchers, syncWatchers, pokeWatchers, homeOf, dayOfPerson };
}

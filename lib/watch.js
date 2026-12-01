// Écoute des comptes en l'absence de la personne : notifications application fermée et retour des messages reportés.
import crypto from 'node:crypto';
import { brief, detailOf, fromHtml, notice, tagOf } from '../public/notice.js';

export function createWatch({ store, pusher, openAccount, log, mask, HttpError, KEY, prefsOf = () => ({}) }) {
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
  const PUSH_HOSTS = /(^|\.)(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/i;
  const pushEndpointOk = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' && PUSH_HOSTS.test(x.hostname)) || (!!process.env.PUSH_TEST_ENDPOINT && u.startsWith(process.env.PUSH_TEST_ENDPOINT)); } catch { return false; } };
  const mailCall = async (ctx, methodCalls) => {
    if (ctx.imap) return (await ctx.imap.jmap(...ctx.creds, { methodCalls })).methodResponses;
    const r = await fetch(ctx.s.apiUrl, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { Authorization: ctx.auth.a, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls }) });
    if (r.status === 401) throw new HttpError(401, 'Identifiants refusés');
    return (await r.json()).methodResponses;
  };
  const watchers = new Map(); // compte → { ac, sig }
  const unread = new Map();   // compte → non lus de sa boîte de réception, pour la pastille de l'icône
  const FEW = 5;              // au-delà, les derniers arrivés, et combien d'autres
  async function runWatch(row, ac) {
    const who = mask(row.config.username);
    // Le secret le plus récent : avec OAuth, le fournisseur en donne parfois un autre, et l'ancien cesse de valoir.
    const secret = () => unsealWatch(store.watched().find((x) => x.id === row.id)?.watch || row.watch);
    if (!secret()) return log('warn', 'ecoute.illisible', { compte: who });
    // Le garder ne relance pas l'écoute, qui vient de s'en servir.
    const save = (next) => { const blob = sealWatch(next), w = watchers.get(row.id); store.setWatch(row.user_id, row.id, blob); if (w) w.sig = blob.toString('hex'); };
    let since = row.notified || '', started = false, timer = null, wait = 5000, refusals = 0;
    const told = new Set();
    const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); ac.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
    const boxesOf = async (ctx, properties) => (await mailCall(ctx, [['Mailbox/get', { accountId: ctx.s.accountId, properties }, 'm']]))[0][1].list;
    // À chaque appareil, selon ce qu'il accepte de montrer. « say » rend ce qu'on sait du message (voir public/notice.js).
    const send = async (say, rest) => {
      const mine = store.listAccounts(row.user_id), account = mine.length > 1 ? row.title : ''; // seul, le nommer n'apprendrait rien
      const total = mine.reduce((n, x) => n + ((x.watch && unread.get(x.id)) || 0), 0);
      let sent = 0;
      for (const sub of store.subsOf(row.user_id)) {
        const lang = sub.lang || 'fr', { title, body } = notice({ ...say, account, detail: detailOf(sub.detail), lang });
        const out = await pusher.send(sub, { harfang: 2, title, body, lang, account: row.id, unread: total, ...rest });
        if (out === 'gone') store.delSub(sub.endpoint); else if (out === 'ok') sent++;
      }
      return sent;
    };
    // Les messages non lus de la boîte de réception, les plus récents d'abord : ceux qu'on n'a pas encore annoncés le sont.
    const check = async (ctx) => {
      const id = ctx.s.accountId, inbox = (await boxesOf(ctx, ['role', 'unreadEmails'])).find((x) => x.role === 'inbox');
      if (!inbox) return;
      unread.set(row.id, inbox.unreadEmails || 0);
      const r = await mailCall(ctx, [
        ['Email/query', { accountId: id, filter: { operator: 'AND', conditions: [{ inMailbox: inbox.id }, { notKeyword: '$seen' }] }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 40 }, 'q'],
        ['Email/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['receivedAt'] }, 'e']]);
      const list = r[1]?.[1]?.list;
      if (!Array.isArray(list)) return;
      // Nouveau : arrivé après le dernier annoncé. Quand on lit le plus récent, celui d'avant redevient « le plus récent non
      // lu » sans être nouveau pour autant ; un message reporté qui revient ne l'est pas non plus.
      const first = !started;
      const fresh = list.filter((e) => !told.has(e.id) && (first ? since && e.receivedAt > since : e.receivedAt >= since)).reverse();
      started = true;
      const newest = [...list.map((e) => e.receivedAt), since || new Date().toISOString()].sort().pop();
      for (const e of list) told.add(e.id);
      while (told.size > 600) told.delete(told.values().next().value);
      if (newest !== since) { since = newest; store.setNotified(row.id, since); }
      if (!fresh.length) return;
      const show = fresh.length > FEW ? fresh.slice(1 - FEW) : fresh, whole = store.subsOf(row.user_id).some((x) => x.detail === 'text');
      const got = (await mailCall(ctx, [['Email/get', { accountId: id, ids: show.map((e) => e.id), properties: ['from', 'subject', 'receivedAt', 'preview', ...(whole ? ['textBody', 'bodyValues'] : [])], ...(whole ? { fetchTextBodyValues: true, maxBodyValueBytes: 8000 } : {}) }, 'e']]))[0][1].list || [];
      const keep = list.map((e) => brief(e.id));
      let sent = 0;
      if (fresh.length > show.length) sent += await send({ others: fresh.length - show.length }, { tag: `harfang-${row.id}-autres` });
      for (const { id: eid } of show) {
        const e = got.find((x) => x.id === eid);
        if (!e) continue;
        const text = (e.textBody || []).map((p) => { const v = e.bodyValues?.[p.partId]?.value || ''; return p.type === 'text/html' ? fromHtml(v) : v; }).join('\n');
        // Le début seul tient en une ligne, que le serveur de courriel a déjà préparée.
        sent += await send({ from: e.from?.[0], subject: e.subject, text: text || e.preview }, { email: e.id, tag: tagOf(row.id, e.id), at: Date.parse(e.receivedAt) || 0, keep });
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
      for (const { e } of due) told.add(e.id);
      for (const { e } of due.slice(0, 3)) await send({ from: e.from?.[0], subject: e.subject, text: e.preview, reminder: true }, { email: e.id, tag: tagOf(row.id, 'rappel ' + e.id) });
      log('info', 'ecoute.rappel', { compte: who, messages: due.length });
    };
    let waker = null, idleTicks = 0;
    const account = { kind: row.kind, config: row.config };
    while (!ac.signal.aborted) {
      try {
        const ctx = await openAccount(account, secret(), !started, save);
        await check(ctx);
        // On rouvre le compte à chaque vérification : un jeton OAuth a pu être renouvelé entre-temps.
        const reopen = () => openAccount(account, secret(), false, save);
        const changed = () => { clearTimeout(timer); timer = setTimeout(async () => { try { await check(await reopen()); } catch {} }, 1500); };
        wake(ctx).catch(() => {});
        clearInterval(waker);
        waker = setInterval(async () => { if (idleTicks > 0) { idleTicks--; return; } try { await wake(await reopen()); } catch {} }, 60000);
        log('debug', 'ecoute.ouverte', { compte: who });
        wait = 5000; refusals = 0;
        if (ctx.imap) await ctx.imap.events(...ctx.creds, { writableEnded: false, write: (x) => { if (String(x).includes('event: state')) changed(); } }, ac.signal);
        else {
          const r = await fetch(ctx.s.eventSourceUrl.replace('{types}', '*').replace('{closeafter}', 'no').replace('{ping}', '60'), { headers: { Authorization: ctx.auth.a, Accept: 'text/event-stream' }, signal: ac.signal });
          if (!r.ok || !r.body) throw new Error('flux refusé (' + r.status + ')');
          for await (const chunk of r.body) if (Buffer.from(chunk).toString().includes('event: state')) changed();
        }
      } catch (e) {
        if (ac.signal.aborted) break;
        // Certains serveurs refusent passagèrement (trop de connexions) : on ne renonce qu'au troisième refus de suite.
        if (e.status === 401 && ++refusals >= 3) { log('warn', 'ecoute.refusee', { compte: who }); store.setWatch(row.user_id, row.id, null); watchers.delete(row.id); break; }
        log('debug', 'ecoute.coupee', { compte: who, raison: e.message });
      }
      await sleep(wait); wait = Math.min(wait * 2, 5 * 60e3);
    }
    clearTimeout(timer); clearInterval(waker); unread.delete(row.id);
  }
  function syncWatchers() {
    const rows = new Map(store.watched().map((r) => [r.id, r]));
    for (const [id, w] of watchers) { const r = rows.get(id); if (!r || Buffer.from(r.watch).toString('hex') !== w.sig) { w.ac.abort(); watchers.delete(id); } }
    for (const [id, r] of rows) if (!watchers.has(id)) { const ac = new AbortController(); watchers.set(id, { ac, sig: Buffer.from(r.watch).toString('hex') }); runWatch(r, ac).catch((e) => log('warn', 'ecoute.erreur', { raison: e.message })); }
  }
  setTimeout(syncWatchers, 2000);
  return { sealWatch, unsealWatch, pushEndpointOk, watchers, syncWatchers };
}

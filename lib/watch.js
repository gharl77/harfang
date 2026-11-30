// Écoute des comptes en l'absence de la personne : notifications application fermée et retour des messages reportés.
import crypto from 'node:crypto';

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
  async function runWatch(row, ac) {
    const secret = unsealWatch(row.watch), who = mask(row.config.username);
    if (!secret) return log('warn', 'ecoute.illisible', { compte: who });
    let lastAt = '', started = false, timer = null, wait = 5000, refusals = 0;
    const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); ac.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
    // Le plus récent message non lu de la boîte de réception : s'il a changé, on prévient les appareils.
    const check = async (ctx) => {
      const id = ctx.s.accountId;
      const boxes = await mailCall(ctx, [['Mailbox/get', { accountId: id, properties: ['role'] }, 'm']]);
      const inbox = boxes[0][1].list.find((b) => b.role === 'inbox');
      if (!inbox) return;
      const r = await mailCall(ctx, [
        ['Email/query', { accountId: id, filter: { operator: 'AND', conditions: [{ inMailbox: inbox.id }, { notKeyword: '$seen' }] }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 1 }, 'q'],
        ['Email/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['from', 'subject', 'receivedAt'] }, 'e']]);
      const e = r[1]?.[1]?.list?.[0];
      // Nouveau seulement s'il est arrivé après le dernier vu : quand on lit le plus récent, celui d'avant
      // redevient « le plus récent non lu » sans être nouveau pour autant.
      const fresh = started && e && e.receivedAt > lastAt;
      if (!started) lastAt = e?.receivedAt || new Date().toISOString();
      started = true;
      if (!fresh) return;
      lastAt = e.receivedAt;
      const data = { harfang: 1, title: e.from?.[0]?.name || e.from?.[0]?.email || '', body: e.subject || '', tag: 'harfang-' + row.id, account: row.id, label: row.title };
      let sent = 0;
      for (const sub of store.subsOf(row.user_id)) { const out = await pusher.send(sub, data); if (out === 'gone') store.delSub(sub.endpoint); else if (out === 'ok') sent++; }
      log('info', 'ecoute.notification', { compte: who, appareils: sent });
    };
    // Messages reportés : ceux dont l'heure est arrivée reviennent dans la boîte de réception, non lus, et
    // l'appareil en est prévenu. Même convention que l'interface (dossier « Reportés », mot-clé daté).
    const wake = async (ctx) => {
      const id = ctx.s.accountId;
      const boxes = (await mailCall(ctx, [['Mailbox/get', { accountId: id, properties: ['name', 'role', 'parentId', 'totalEmails'] }, 'm']]))[0][1].list;
      const inbox = boxes.find((b) => b.role === 'inbox'), named = boxes.filter((b) => !b.role && /^(reportés|snoozed)$/i.test(b.name));
      // Le dossier noté par l'interface (il a pu être renommé), sinon reconnu à son nom.
      const noted = prefsOf(`local:${row.user_id}:${row.id}`).snoozeBox, box = boxes.find((b) => b.id === noted && !b.role) || named.find((b) => !b.parentId) || named[0];
      // Rien à surveiller : on espace les vérifications (dix minutes) jusqu'à ce qu'un message soit reporté.
      idleTicks = box && box.totalEmails ? 0 : 9;
      if (!inbox || !box || !box.totalEmails) return;
      const r = await mailCall(ctx, [['Email/query', { accountId: id, filter: { inMailbox: box.id }, limit: 200 }, 'q'],
        ['Email/get', { accountId: id, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['keywords', 'subject', 'from'] }, 'e']]);
      const due = (r[1]?.[1]?.list || []).map((e) => ({ e, kw: Object.keys(e.keywords || {}).find((k) => k.startsWith('harfang-snooze-')) })).filter((x) => x.kw && Number(x.kw.slice(15)) * 1000 <= Date.now());
      if (!due.length) return;
      await mailCall(ctx, [['Email/set', { accountId: id, update: Object.fromEntries(due.map(({ e, kw }) => [e.id, { mailboxIds: { [inbox.id]: true }, 'keywords/$seen': null, ['keywords/' + kw]: null }])) }, 's']]);
      for (const { e } of due.slice(0, 3)) {
        const data = { harfang: 1, title: 'Rappel · Reminder', body: e.subject || '', tag: 'harfang-rappel-' + row.id, account: row.id, label: row.title };
        for (const sub of store.subsOf(row.user_id)) { const out = await pusher.send(sub, data); if (out === 'gone') store.delSub(sub.endpoint); }
      }
      log('info', 'ecoute.rappel', { compte: who, messages: due.length });
    };
    let waker = null, idleTicks = 0;
    while (!ac.signal.aborted) {
      try {
        const ctx = await openAccount({ kind: row.kind, config: row.config }, secret, !started, (next) => store.setWatch(row.user_id, row.id, sealWatch(next)));
        await check(ctx);
        // On rouvre le compte à chaque vérification : un jeton OAuth a pu être renouvelé entre-temps.
        const reopen = () => openAccount({ kind: row.kind, config: row.config }, unsealWatch(store.watched().find((x) => x.id === row.id)?.watch || row.watch) || secret);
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
    clearTimeout(timer); clearInterval(waker);
  }
  function syncWatchers() {
    const rows = new Map(store.watched().map((r) => [r.id, r]));
    for (const [id, w] of watchers) { const r = rows.get(id); if (!r || Buffer.from(r.watch).toString('hex') !== w.sig) { w.ac.abort(); watchers.delete(id); } }
    for (const [id, r] of rows) if (!watchers.has(id)) { const ac = new AbortController(); watchers.set(id, { ac, sig: Buffer.from(r.watch).toString('hex') }); runWatch(r, ac).catch((e) => log('warn', 'ecoute.erreur', { raison: e.message })); }
  }
  setTimeout(syncWatchers, 2000);
  return { sealWatch, unsealWatch, pushEndpointOk, watchers, syncWatchers };
}

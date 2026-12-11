// Harfang — travailleur de service : reçoit les notifications, même quand l'application est fermée, et ouvre Harfang sans réseau. De
// lui-même, il ne garde qu'une page, celle qui dit qu'on est hors ligne ; jamais de courriel. Si la personne a choisi le mode hors ligne,
// la page lui laisse de quoi s'ouvrir, et les images et pièces jointes des messages qu'elle garde (voir horsligne.js).
// Le serveur place devant lui « parts.js » et « notice.js » (voir « /sw » dans server.js) : il dit donc les choses comme eux.
const AWAY = 'harfang-hors-ligne', PAGE = '/hors-ligne.html';
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(AWAY).then((c) => c.addAll([PAGE, '/harfang-180.png'])).catch(() => {}));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  await self.clients.claim();
  // (Safari s'en passe : on n'a pas pu l'y essayer.)
  const early = self.registration.navigationPreload;
  if (early) await (MUST ? early.disable() : early.enable()).catch(() => {});
})()));
// Ce que la page a laissé : l'interface, une fois au complet. « null » : pas encore regardé ; « false » : rien.
const APP = 'harfang-app-', PIECES = 'harfang-pieces';
let kept = null, looking = null;
const look = () => (looking = (async () => {
  let found = false;
  for (const name of await caches.keys()) {
    if (!name.startsWith(APP)) continue;
    const c = await caches.open(name), files = new Set((await c.keys()).map((r) => new URL(r.url).pathname));
    if (files.has('/')) found = { c, files };
  }
  kept = found;
})().catch(() => { kept = false; }));
look();
self.addEventListener('message', (e) => { if (e.data && e.data.reserve) e.waitUntil(look()); });
const within = (ms, p) => Promise.race([p, new Promise((ok) => setTimeout(ok, ms, null))]);
// Un fichier de l'interface : celui qu'on garde, sinon le réseau ; les autres (icône, manifeste), l'inverse.
async function ownFile(request, path) {
  await looking;
  const have = kept && kept.files.has(path) ? await kept.c.match(path) : null;
  if (have && path.startsWith('/v/')) return have;
  try { return await fetch(request); } catch (e) { if (have) return have; throw e; }
}
// Une image d'un message, une pièce jointe : le réseau, sinon celle qu'on garde.
const PIECE = /^\/api\/(?:a\/[\w-]+\/)?blob\/[^/]+/;
async function piece(request, at, ask = fetch(request)) {
  await looking;
  const key = kept && PIECE.exec(at.pathname)[0], have = key ? await caches.open(PIECES).then((c) => c.match(key)).catch(() => null) : null;
  const r = await (have ? within(6000, ask.catch(() => null)) : ask);
  if (r && !(have && [502, 503, 504].includes(r.status))) return r;
  if (!at.searchParams.has('dl')) return have;
  const headers = new Headers(have.headers);
  headers.set('Content-Disposition', `attachment; filename*=UTF-8''${at.pathname.split('/').pop()}`);
  return new Response(have.body, { status: 200, headers });
}
// Ouvrir Harfang hors ligne, ou pendant qu'il redémarre : l'interface qu'on garde ; à défaut, une page qui le dit et réessaie
// d'elle-même, au lieu de l'erreur du navigateur.
self.addEventListener('fetch', (event) => {
  const at = new URL(event.request.url), app = !at.pathname.startsWith('/api/'), ours = at.origin === self.location.origin, get = event.request.method === 'GET';
  if (ours && at.pathname === '/partage' && event.request.method === 'POST') { event.respondWith(received(event.request)); return; }
  if (!ours || at.pathname.startsWith('/f/')) return; // la page d'un fichier envoyé en lien n'est pas l'application
  if (event.request.mode !== 'navigate') {
    if (!get || kept === false) return;
    if (at.pathname.startsWith('/v/') || at.pathname === '/harfang-180.png' || at.pathname === '/badge-96.png' || at.pathname === '/manifest.webmanifest') event.respondWith(ownFile(event.request, at.pathname));
    else if (PIECE.test(at.pathname)) event.respondWith(piece(event.request, at));
    return;
  }
  event.respondWith((async () => {
    const ask = (async () => {
      try { const r = await event.preloadResponse; if (r) return r; } catch { /* on demande soi-même */ }
      return fetch(event.request).catch(() => null);
    })();
    // Un réseau à moitié mort ne répond jamais ; la page d'attente, elle, réessaie. Une pièce jointe, ou le retour d'une connexion
    // Google, peut prendre son temps : ce que le serveur en dit, quoi que ce soit.
    await looking;
    if (!app && kept && PIECE.test(at.pathname)) { const r = await piece(event.request, at, ask.then((x) => x || Promise.reject(new TypeError('réseau')))).catch(() => null); if (r) return r; }
    const r = await (app ? within(kept ? 4e3 : 20e3, ask) : ask);
    if (r && (!app || ![502, 503, 504].includes(r.status))) return r;
    const own = app && kept ? await kept.c.match('/').catch(() => null) : null;
    if (own) return own;
    const page = await caches.open(AWAY).then((c) => c.match(PAGE)).catch(() => null);
    return page || r || (await ask) || Response.error();
  })());
});

// Partagé depuis une autre application (Android) : le travailleur le garde, le temps que la page s'ouvre et en fasse un message.
const SHARED = 'harfang-partage';
async function received(request) {
  try {
    const f = await request.formData(), files = f.getAll('fichiers').filter((x) => x && x.name != null && x.size != null).slice(0, 30), c = await caches.open(SHARED);
    for (const k of await c.keys()) await c.delete(k);
    await Promise.all(files.map((x, i) => c.put('/partage/' + i, new Response(x, { headers: { 'Content-Type': x.type || 'application/octet-stream' } }))));
    const text = (k) => String(f.get(k) || '').slice(0, 200000);
    await c.put('/partage/quoi', new Response(JSON.stringify({ at: Date.now(), title: text('titre'), text: text('texte'), url: text('adresse'), files: files.map((x) => ({ name: x.name, type: x.type })) })));
    return Response.redirect('/?partage=1', 303);
  } catch { return Response.redirect('/?partage=0', 303); }
}

// En mode comptes locaux, l'adresse du travailleur porte le compte de courriel qui prévient cet appareil.
const ACCOUNT = new URL(self.location.href).searchParams.get('a');
const MAIL = ACCOUNT ? `/api/a/${encodeURIComponent(ACCOUNT)}` : '/api';
const OURS = { 'X-Harfang': '1', 'Content-Type': 'application/json' };
const call = (methodCalls) => fetch(MAIL + '/jmap', {
  method: 'POST', credentials: 'same-origin', headers: OURS,
  body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls }),
}).then((r) => (r.ok ? r.json() : null));
const diag = (event, detail = '') => fetch('/api/log', { method: 'POST', credentials: 'same-origin', headers: OURS, body: JSON.stringify({ event, detail: String(detail) }) }).catch(() => {});

// Le travailleur n'a pas accès aux réglages : la page les lui note (voir push.js). Il note lui-même ce qu'il a déjà annoncé.
const KEEP = 'harfang-etat';
const noted = async (key) => { try { const r = await (await caches.open(KEEP)).match(key); return r ? await r.json() : null; } catch { return null; } };
const note = async (key, value) => { try { await (await caches.open(KEEP)).put(key, new Response(JSON.stringify(value))); } catch {} };
async function settings() {
  const s = (await noted('/reglages')) || {};
  return { lang: s.lang || ((self.navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en'), detail: detailOf(s.detail), badge: s.badge !== false, rules: s.rules || null };
}

const LOOK = { icon: '/harfang-180.png', badge: '/badge-96.png', dir: 'auto' };
// Safari, et tout navigateur d'un iPhone, veut une notification pour chaque message reçu : sans elle, il finit par couper
// l'abonnement. Ailleurs, on se tait quand la page est sous les yeux : elle montre elle-même ce qui arrive.
const UA = self.navigator.userAgent, MUST = /iPhone|iPad|iPod/.test(UA) || (/AppleWebKit/.test(UA) && !/Chrome|Chromium|Android/.test(UA));
// Les pages de Harfang, et elles seules : ni le cadre qui montre le corps d'un message ou une pièce jointe (Chromium les
// compte comme des fenêtres, la dernière qui a eu le focus en tête), ni une fenêtre de rédaction (« ?brouillon= »),
// qui ne montre que son message.
const pages = (list) => list.filter((c) => c.frameType !== 'nested' && /^https?:/.test(c.url || '') && !/[?&]brouillon=/.test(c.url || ''));
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
// Harfang est sous les yeux : une de ses fenêtres a le focus (le cadre d'un message compte), et l'on parle à sa page.
const inFront = async () => {
  const all = await windows();
  if (!all.some((c) => c.visibilityState === 'visible' && c.focused)) return undefined;
  const list = pages(all);
  return list.find((c) => c.focused) || list.find((c) => c.visibilityState === 'visible');
};
// « open » : ce que le clic ouvre, autre qu'un message (« appareils » : la liste des appareils connectés).
// « kind » : un rappel (« relance », « afaire ») parle d'un message déjà lu ; il ne se retire pas quand on le lit.
async function show({ title, body = '' }, { account = '', email = '', tag, at, lang, remind = '', acts = 0, join = '', code = '', open = '', kind = '' } = {}) {
  const page = !MUST && await inFront();
  if (page) return page.postMessage({ arrivee: { title, body, compte: account, message: email, rappel: remind, reunion: join, code, ouvrir: open } });
  const list = buttons({ mail: !!(acts && email), join, lang, room: self.Notification?.maxActions || 0, code: !!code });
  return self.registration.showNotification(title, { ...LOOK, body, tag: tag || 'harfang-courriel', data: { account, email, remind, join, code, open, kind }, ...(list.length ? { actions: list } : {}), ...(remind ? { requireInteraction: true } : {}), ...(lang ? { lang } : {}), ...(at ? { timestamp: at } : {}) });
}
// Rien de nouveau à dire : une notification muette, refermée aussitôt (voir plus haut).
async function hush(set) {
  if (!MUST && await inFront()) return;
  await self.registration.showNotification(words(set.lang).quiet, { ...LOOK, tag: 'harfang-discret', silent: true });
  for (const n of await self.registration.getNotifications({ tag: 'harfang-discret' })) n.close();
}
// Le nombre de non lus, sur l'icône.
async function count(n, on) {
  if (typeof n !== 'number' || !self.navigator.setAppBadge) return;
  try { await (on && n ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()); } catch {}
}
// Ce qui a été lu ailleurs depuis n'a plus à être annoncé. « unread » : les empreintes de ce qui reste non lu.
async function prune(account, unread) {
  const left = new Set(unread);
  for (const n of await self.registration.getNotifications().catch(() => [])) if (n.data && n.data.email && !n.data.kind && (n.data.account || '') === account && !left.has(brief(n.data.email))) n.close();
}

// Un seul serveur de courriel (JMAP) : il dit seulement que quelque chose a changé ; on va voir quoi.
async function arrivals(set) {
  const s = await fetch(MAIL + '/session', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null));
  const boxes = s && await call([['Mailbox/get', { accountId: s.accountId, properties: ['role', 'unreadEmails'] }, 'm']]);
  const inbox = boxes?.methodResponses?.[0]?.[1]?.list?.find((b) => b.role === 'inbox');
  if (!inbox) return null;
  // La boîte de réception, ou les dossiers choisis sur cet appareil.
  const chosen = boxesWanted(set.rules, '') || [inbox.id], where = chosen.length === 1 ? { inMailbox: chosen[0] } : { operator: 'OR', conditions: chosen.map((id) => ({ inMailbox: id })) };
  if (!chosen.length) return [];
  // Le texte est lu dès que l'objet se montre : un code à usage unique s'y trouve souvent plus loin que l'aperçu.
  const filter = { operator: 'AND', conditions: [where, { notKeyword: '$seen' }] }, sort = [{ property: 'receivedAt', isAscending: false }], whole = !['none', 'sender'].includes(set.detail);
  const r = await call([
    ['Email/query', { accountId: s.accountId, filter, sort, limit: 40 }, 'all'],
    ['Email/query', { accountId: s.accountId, filter, sort, limit: 8 }, 'q'],
    ['Email/get', { accountId: s.accountId, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['from', 'subject', 'receivedAt', 'preview', ...(whole ? ['textBody', 'bodyValues'] : [])], ...(whole ? { fetchTextBodyValues: true, maxBodyValueBytes: 8000 } : {}) }, 'e'],
  ]);
  const got = (tag) => r?.methodResponses?.find((x) => x[2] === tag && x[0] !== 'error')?.[1], list = got('e')?.list;
  if (!list) return null;
  // Ne pas annoncer deux fois le même message (le serveur peut prévenir pour d'autres changements).
  const memo = await noted('/annonces');
  const news = memo ? list.filter((e) => e.receivedAt >= memo.since && !memo.ids.includes(e.id)) : list.slice(0, 1);
  const since = [...list.map((e) => e.receivedAt), memo?.since || ''].sort().pop() || new Date().toISOString();
  await note('/annonces', { since, ids: [...new Set([...list.map((e) => e.id), ...(memo?.ids || [])])].slice(0, 100) });
  await count(inbox.unreadEmails, set.badge);
  await prune('', (got('all')?.ids || []).map(brief));
  return news.filter((e) => fromWanted(set.rules, e.from?.[0])).reverse(); // du plus ancien au plus récent
}
async function onPush(event) {
  let data = null;
  try { data = event.data ? event.data.json() : null; } catch {}
  diag('sw-push', data ? `${data['@type'] || (data.harfang ? 'harfang' : 'type inconnu')} ${data.changed ? Object.values(data.changed).map((c) => Object.keys(c).join('+')).join(' ') : ''}` : 'sans donnees lisibles');
  const set = await settings();
  // Notification préparée par Harfang lui-même (comptes locaux) : tout y est, rien à aller chercher.
  if (data && data.harfang) {
    await show({ title: data.title || words(set.lang).mail, body: data.body }, data);
    await count(data.unread, set.badge);
    if (data.keep) await prune(data.account || '', [...data.keep, brief(data.email || '')]);
    return;
  }
  // Le serveur vérifie d'abord que l'abonnement nous appartient : on lui renvoie son code.
  if (data && data['@type'] === 'PushVerification') {
    const v = await call([['PushSubscription/set', { update: { [data.pushSubscriptionId]: { verificationCode: data.verificationCode } } }, 'v']]).catch((e) => ({ erreur: e.message }));
    diag('sw-verification', v && v.methodResponses ? JSON.stringify(v.methodResponses[0][1].notUpdated || 'ok').slice(0, 200) : `echec ${v ? v.erreur : 'session'}`);
    await show({ title: words(set.lang).ready }, { tag: 'harfang-reglage', lang: set.lang });
    return;
  }
  const news = await arrivals(set).catch(() => null);
  if (!news) { await show({ title: words(set.lang).mail }, { lang: set.lang }); return; }
  if (!news.length || quietNow(set.rules)) { await hush(set); return; }
  for (const e of news.slice(-5)) {
    const all = (e.textBody || []).map((p) => { const v = e.bodyValues?.[p.partId]?.value || ''; return p.type === 'text/html' ? fromHtml(v) : v; }).join('\n') || e.preview || '';
    const text = set.detail === 'text' ? all : e.preview, code = ['none', 'sender'].includes(set.detail) ? '' : codeIn({ subject: e.subject, text: all });
    await show(notice({ from: e.from?.[0], subject: e.subject, text, detail: set.detail, lang: set.lang, code }), { email: e.id, tag: tagOf('', e.id), at: Date.parse(e.receivedAt) || 0, lang: set.lang, acts: 1, code });
  }
}
self.addEventListener('push', (event) => event.waitUntil(onPush(event)));
// Le navigateur a changé d'abonnement de lui-même : Harfang doit connaître le nouveau. (Avec un seul serveur de courriel, c'est
// la page qui s'en charge, à sa prochaine ouverture.)
self.addEventListener('pushsubscriptionchange', (event) => event.waitUntil((async () => {
  const set = (await noted('/reglages')) || {}, options = event.oldSubscription && event.oldSubscription.options;
  if (!set.local || !(event.newSubscription || options)) return;
  const j = (event.newSubscription || await self.registration.pushManager.subscribe(options)).toJSON();
  await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: OURS, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, detail: set.detail, lang: set.lang, rules: set.rules }) });
})().catch(() => {})));
// Un bouton de la notification : c'est fait sans ouvrir Harfang.
async function act(what, account, email) {
  const base = account ? `/api/a/${encodeURIComponent(account)}` : MAIL;
  const read = async (r) => { if (!r.ok) throw new Error('statut ' + r.status); return r.json(); };
  const s = await read(await fetch(base + '/session', { credentials: 'same-origin' }));
  const ask = async (calls) => read(await fetch(base + '/jmap', { method: 'POST', credentials: 'same-origin', headers: OURS, body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls: calls }) }));
  const patch = { 'keywords/$seen': true }, inbox = [['Mailbox/get', { accountId: s.accountId, properties: ['role', 'name', 'parentId', 'unreadEmails'] }, 'm']];
  if (what === 'archive') {
    const boxes = (await ask(inbox)).methodResponses[0][1].list, box = boxes.find((b) => b.role === 'archive') || boxes.find((b) => b.role === 'all') || boxes.find((b) => !b.role && /^archives?$/i.test(b.name));
    if (!box) throw new Error('aucune archive');
    patch.mailboxIds = { [box.id]: true };
  }
  const r = (await ask([['Email/set', { accountId: s.accountId, update: { [email]: patch } }, 's'], ...inbox])).methodResponses;
  if (!r[0][1].updated || !(email in r[0][1].updated)) throw new Error('refus');
  // Un seul compte : l'icône dit ce qu'il reste. (Avec plusieurs, la prochaine notification le dira.)
  if (!account) await count(r[1]?.[1]?.list?.find((b) => b.role === 'inbox')?.unreadEmails, (await settings()).badge);
}
// Un clic ouvre le message lui-même, dans le compte qui l'a reçu.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { account = '', email = '', remind = '', join = '', code = '', open = '' } = event.notification.data || {};
  if (event.action === 'join' && /^https:/.test(join)) { event.waitUntil(self.clients.openWindow(join)); return; }
  event.waitUntil((async () => {
    if ((event.action === 'archive' || event.action === 'read') && email) {
      // Si ça n'aboutit pas (session fermée, réseau absent), le message s'ouvre : rien n'est perdu.
      try { await act(event.action, account, email); return undefined; } catch (e) { diag('sw-bouton', e.message); }
    }
    // La page de Harfang qui a le focus, sinon une qui se voit, sinon la première (voir « pages »).
    const list = pages(await windows());
    const page = list.find((c) => c.focused) || list.find((c) => c.visibilityState === 'visible') || list[0];
    // « Copier le code » : la page le copie, une fois au premier plan. Sans page ouverte, le message s'ouvre, et son code avec.
    if (event.action === 'copy' && code && page && 'focus' in page) { await page.focus().catch(() => {}); page.postMessage({ copie: code }); return undefined; }
    if (open === 'appareils') {
      if (page && 'focus' in page) { page.postMessage({ reglages: 'appareils' }); return page.focus(); }
      return self.clients.openWindow('/?reglages=appareils');
    }
    // Le résumé du matin : « Ma journée ».
    if (open === 'journee') {
      if (page && 'focus' in page) { page.postMessage({ journee: true }); return page.focus(); }
      return self.clients.openWindow('/?vue=journee');
    }
    if (open === 'taches') {
      if (page && 'focus' in page) { page.postMessage({ compte: account, taches: true }); return page.focus(); }
      return self.clients.openWindow('/?' + new URLSearchParams({ ...(account ? { compte: account } : {}), vue: 'taches' }).toString());
    }
    if (page && 'focus' in page) { page.postMessage({ compte: account, message: email, agenda: !!remind }); return page.focus(); }
    const q = new URLSearchParams({ ...(account ? { compte: account } : {}), ...(email ? { message: email } : {}), ...(remind ? { vue: 'agenda' } : {}) }).toString();
    return self.clients.openWindow('/' + (q ? '?' + q : ''));
  })());
});

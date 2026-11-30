// Harfang — travailleur de service : reçoit les notifications poussées par le serveur de courriel,
// même quand l'application est fermée. Il ne met rien en cache.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// En mode comptes locaux, l'adresse du travailleur porte le compte de courriel qui prévient cet appareil.
const ACCOUNT = new URL(self.location.href).searchParams.get('a');
const MAIL = ACCOUNT ? `/api/a/${encodeURIComponent(ACCOUNT)}` : '/api';
const call = (methodCalls) => fetch(MAIL + '/jmap', {
  method: 'POST', credentials: 'same-origin', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' },
  body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'], methodCalls }),
}).then((r) => (r.ok ? r.json() : null));
// Le travailleur de service n'a pas accès aux réglages : il suit la langue de l'appareil.
const FR = (self.navigator.language || 'fr').toLowerCase().startsWith('fr');
const say = (fr, en) => (FR ? fr : en);
const diag = (event, detail = '') => fetch('/api/log', { method: 'POST', credentials: 'same-origin', headers: { 'X-Harfang': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ event, detail: String(detail) }) }).catch(() => {});
const show = (title, body, tag) => self.registration.showNotification(title, { body, tag, icon: '/harfang-180.png', badge: '/harfang-180.png' });

// Rien de nouveau à dire : le navigateur veut quand même voir une notification, sinon il finit par couper l'abonnement
// (Safari, après trois fois). Elle est muette, et refermée aussitôt.
async function hush() {
  await self.registration.showNotification('Harfang', { body: say('À jour', 'Up to date'), tag: 'harfang-discret', silent: true, icon: '/harfang-180.png', badge: '/harfang-180.png' });
  for (const n of await self.registration.getNotifications({ tag: 'harfang-discret' })) n.close();
}
async function onPush(event) {
  let data = null;
  try { data = event.data ? event.data.json() : null; } catch {}
  diag('sw-push', data ? `${data['@type'] || 'type inconnu'} ${data.changed ? Object.values(data.changed).map((c) => Object.keys(c).join('+')).join(' ') : ''}` : 'sans donnees lisibles');
  // Notification préparée par Harfang lui-même (comptes locaux) : tout y est, rien à aller chercher.
  if (data && data.harfang) return self.registration.showNotification(data.title || say('Nouveau courriel', 'New email'), { body: data.label ? `${data.body}\n${data.label}` : data.body, tag: data.tag, icon: '/harfang-180.png', badge: '/harfang-180.png', data: { account: data.account } });
  // Le serveur vérifie d'abord que l'abonnement nous appartient : on lui renvoie son code.
  if (data && data['@type'] === 'PushVerification') {
    const v = await call([['PushSubscription/set', { update: { [data.pushSubscriptionId]: { verificationCode: data.verificationCode } } }, 'v']]).catch((e) => ({ erreur: e.message }));
    diag('sw-verification', v && v.methodResponses ? JSON.stringify(v.methodResponses[0][1].notUpdated || 'ok').slice(0, 200) : `echec ${v ? v.erreur : 'session'}`);
    return show('Harfang', say('Les notifications sont activées sur cet appareil.', 'Notifications are turned on for this device.'), 'harfang-reglage');
  }
  try {
    const s = await fetch(MAIL + '/session', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null));
    if (s) {
      const boxes = await call([['Mailbox/get', { accountId: s.accountId, properties: ['role'] }, 'm']]);
      const inbox = boxes?.methodResponses?.[0]?.[1]?.list?.find((b) => b.role === 'inbox');
      if (inbox) {
        const r = await call([
          ['Email/query', { accountId: s.accountId, filter: { inMailbox: inbox.id, notKeyword: '$seen' }, sort: [{ property: 'receivedAt', isAscending: false }], limit: 1 }, 'q'],
          ['Email/get', { accountId: s.accountId, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['from', 'subject'] }, 'e'],
        ]);
        const e = r?.methodResponses?.[1]?.[1]?.list?.[0];
        // Ne pas annoncer deux fois le même message (le serveur peut prévenir pour d'autres changements).
        const memo = await caches.open('harfang-etat');
        const last = await memo.match('/dernier').then((x) => (x ? x.text() : ''));
        if (!e || e.id === last) return await hush();
        await memo.put('/dernier', new Response(e.id));
        return show((e.from && e.from[0] && (e.from[0].name || e.from[0].email)) || say('Nouveau courriel', 'New email'), e.subject || '', 'harfang-courriel');
      }
    }
  } catch {}
  return show('Harfang', say('Nouveau courriel', 'New email'), 'harfang-courriel');
}
self.addEventListener('push', (event) => event.waitUntil(onPush(event)));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    // Un clic ouvre Harfang sur le compte qui a reçu le message.
    const acc = event.notification.data && event.notification.data.account;
    for (const c of list) if ('focus' in c) { if (acc) c.postMessage({ compte: acc }); return c.focus(); }
    return self.clients.openWindow(acc ? '/?compte=' + encodeURIComponent(acc) : '/');
  }));
});

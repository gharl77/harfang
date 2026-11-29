// Notifications poussées : l'appareil s'abonne auprès de son navigateur, puis confie cet
// abonnement au serveur de courriel (JMAP PushSubscription), qui prévient à chaque livraison.
import { jmap } from './jmap.js';

const DEVICE = 'harfang.appareil';
export const pushSupported = (vapidKey) => !!vapidKey && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
function deviceId() {
  let id = localStorage.getItem(DEVICE);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE, id); }
  return id;
}
const URL_KEY = 'harfang.pushUrl';
async function mine() {
  const r = await jmap([['PushSubscription/get', { ids: null }, 'g']]);
  return r.g.list.filter((x) => x.deviceClientId === deviceId());
}
// Crée l'abonnement, ou le garde s'il est encore bon. Appelé quand on active le réglage,
// puis à chaque ouverture : un abonnement expire après quelques jours s'il n'est pas prolongé.
export async function enablePush(vapidKey) {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(vapidKey) }));
  const j = sub.toJSON();
  const old = await mine();
  const later = new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 19) + 'Z';
  const good = old.find((x) => x.verificationCode && localStorage.getItem(URL_KEY) === j.endpoint);
  if (good) {
    // Toujours valable pour ce navigateur : on repousse seulement l'échéance.
    if (!good.expires || new Date(good.expires) - Date.now() < 5 * 86400e3) await jmap([['PushSubscription/set', { update: { [good.id]: { expires: later } } }, 's']]).catch(() => {});
    return 'kept';
  }
  // « EmailDelivery » : le serveur ne prévient que pour un courriel livré, pas pour chaque lecture ou classement.
  if (old.length) await jmap([['PushSubscription/set', { destroy: old.map((x) => x.id) }, 's']]).catch(() => {});
  const create = (types) => jmap([['PushSubscription/set', { create: { p: { deviceClientId: deviceId(), url: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, types } } }, 's']]);
  // Si le serveur ne connaît pas ce type, on se rabat sur « Email » ; le travailleur de service fera le tri.
  try { await create(['EmailDelivery']); } catch (e) { if (e.auth) throw e; await create(['Email']); }
  localStorage.setItem(URL_KEY, j.endpoint);
  return 'created';
}
// État lisible, pour savoir où ça bloque : autorisation, abonnement du navigateur, abonnement du serveur.
export async function pushStatus(vapidKey) {
  if (!pushSupported(vapidKey)) return { state: 'unsupported' };
  if (Notification.permission !== 'granted') return { state: 'denied' };
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return { state: 'none' };
  try {
    const list = await mine();
    if (!list.length) return { state: 'none' };
    const ok = list.find((x) => x.verificationCode);
    return ok ? { state: 'ok', expires: ok.expires } : { state: 'pending' };
  } catch (e) { return { state: 'error', message: e.message }; }
}
export async function testNotification() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) throw new Error('Notifications non activées');
  await reg.showNotification('Harfang', { body: 'Notification d’essai : cet appareil sait les afficher.', icon: '/harfang-180.png', tag: 'harfang-essai' });
}
export async function disablePush() {
  try { const old = await mine(); if (old.length) await jmap([['PushSubscription/set', { destroy: old.map((x) => x.id) }, 's']]); } catch {}
  localStorage.removeItem(URL_KEY);
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) await sub.unsubscribe();
}

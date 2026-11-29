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
async function mine() {
  const r = await jmap([['PushSubscription/get', { ids: null }, 'g']]);
  return r.g.list.filter((x) => x.deviceClientId === deviceId()).map((x) => x.id);
}
export async function enablePush(vapidKey) {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(vapidKey) }));
  const j = sub.toJSON();
  const old = await mine();
  // « EmailDelivery » : le serveur ne prévient que pour un courriel livré, pas pour chaque lecture ou classement.
  await jmap([['PushSubscription/set', { ...(old.length ? { destroy: old } : {}),
    create: { p: { deviceClientId: deviceId(), url: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, types: ['EmailDelivery'] } } }, 's']]);
}
export async function disablePush() {
  try { const old = await mine(); if (old.length) await jmap([['PushSubscription/set', { destroy: old }, 's']]); } catch {}
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) await sub.unsubscribe();
}

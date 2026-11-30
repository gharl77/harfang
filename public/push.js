// Notifications poussées : l'appareil s'abonne auprès de son navigateur, puis confie cet
// abonnement au serveur de courriel (JMAP PushSubscription), qui prévient à chaque livraison.
import { jmap, diag, api } from './jmap.js';
import { t } from './ui.js';

const DEVICE = 'harfang.appareil';
export const pushSupported = (vapidKey) => !!vapidKey && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
function deviceId() {
  let id = localStorage.getItem(DEVICE);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE, id); }
  return id;
}
const URL_KEY = 'harfang.pushUrl';
// Compte de courriel auquel les notifications de cet appareil sont rattachées (mode comptes locaux).
const ACCOUNT_KEY = 'harfang.pushAccount';
let account = '';
export const setPushAccount = (id) => { account = id || ''; };
export const pushAccount = () => { try { return localStorage.getItem(ACCOUNT_KEY) || ''; } catch { return ''; } };
const sameKey = (sub, vapidKey) => { const k = sub.options?.applicationServerKey; if (!k) return true; const a = new Uint8Array(k), b = bytes(vapidKey); return a.length === b.length && a.every((x, i) => x === b[i]); };
async function mine() {
  const r = await jmap([['PushSubscription/get', { ids: null }, 'g']]);
  return r.g.list.filter((x) => x.deviceClientId === deviceId());
}
// Crée l'abonnement, ou le garde s'il est encore bon. Appelé quand on active le réglage,
// puis à chaque ouverture : un abonnement expire après quelques jours s'il n'est pas prolongé.
// En mode comptes locaux, c'est Harfang qui prévient l'appareil, pour tous les comptes « à l'écoute » :
// l'abonnement du navigateur lui est confié, au lieu d'être confié à un serveur de courriel.
let viaHarfang = false;
export const setPushLocal = (on) => { viaHarfang = !!on; };
async function enableLocal(vapidKey) {
  const reg = await navigator.serviceWorker.register('/sw', { scope: '/' });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, vapidKey)) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(vapidKey) });
  const j = sub.toJSON();
  await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys }) });
  diag('push-abonnement', `harfang, service ${new URL(j.endpoint).host}`);
  return 'created';
}
export async function enablePush(vapidKey) {
  if (viaHarfang) return enableLocal(vapidKey);
  const reg = await navigator.serviceWorker.register(account ? `/sw?a=${encodeURIComponent(account)}` : '/sw', { scope: '/' });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // Un abonnement pris pour un autre serveur de courriel ne vaut rien pour celui-ci : on le remplace.
  if (sub && !sameKey(sub, vapidKey)) { await sub.unsubscribe(); localStorage.removeItem(URL_KEY); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(vapidKey) });
  if (account) { if (pushAccount() !== account) localStorage.removeItem(URL_KEY); localStorage.setItem(ACCOUNT_KEY, account); }
  const j = sub.toJSON();
  const old = await mine();
  const later = new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 19) + 'Z';
  const good = old.find((x) => x.verificationCode && localStorage.getItem(URL_KEY) === j.endpoint);
  if (good) {
    // Toujours valable pour ce navigateur : on repousse seulement l'échéance.
    if (!good.expires || new Date(good.expires) - Date.now() < 5 * 86400e3) await jmap([['PushSubscription/set', { update: { [good.id]: { expires: later } } }, 's']]).catch(() => {});
    diag('push-abonnement', `garde, expire ${good.expires || '?'}`);
    return 'kept';
  }
  // « EmailDelivery » : le serveur ne prévient que pour un courriel livré, pas pour chaque lecture ou classement.
  if (old.length) await jmap([['PushSubscription/set', { destroy: old.map((x) => x.id) }, 's']]).catch(() => {});
  const create = (types) => jmap([['PushSubscription/set', { create: { p: { deviceClientId: deviceId(), url: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, types } } }, 's']]);
  // Si le serveur ne connaît pas ce type, on se rabat sur « Email » ; le travailleur de service fera le tri.
  let types = 'EmailDelivery';
  try { await create(['EmailDelivery']); } catch (e) { if (e.auth) throw e; diag('push-refus', e.message); types = 'Email'; await create(['Email']); }
  diag('push-abonnement', `cree, types ${types}, service ${new URL(j.endpoint).host}`);
  localStorage.setItem(URL_KEY, j.endpoint);
  return 'created';
}
// État lisible, pour savoir où ça bloque : autorisation, abonnement du navigateur, abonnement du serveur.
// Une ligne d'état dans le journal du serveur à chaque ouverture, pour le diagnostic.
export async function reportPush(vapidKey, wanted) {
  const st = await pushStatus(vapidKey).catch((e) => ({ state: 'erreur ' + e.message }));
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ua = /iPhone|iPad/.test(navigator.userAgent) ? 'iOS' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'autre';
  const br = /OPR\//.test(navigator.userAgent) ? 'Opera' : /Edg\//.test(navigator.userAgent) ? 'Edge' : /Firefox\//.test(navigator.userAgent) ? 'Firefox' : /Chrome\//.test(navigator.userAgent) ? 'Chrome' : /Safari\//.test(navigator.userAgent) ? 'Safari' : 'autre';
  diag('push-etat', `voulu=${wanted} etat=${st.state} permission=${globalThis.Notification?.permission || 'absente'} cle=${vapidKey ? 'oui' : 'non'} sw=${'serviceWorker' in navigator} pushmanager=${'PushManager' in window} installe=${installed} ${ua} ${br}${st.expires ? ' expire=' + st.expires : ''}`);
  return st;
}
export async function pushStatus(vapidKey) {
  if (!pushSupported(vapidKey)) return { state: 'unsupported' };
  if (Notification.permission !== 'granted') return { state: 'denied' };
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return { state: 'none' };
  if (viaHarfang) {
    try {
      const st = await api('/api/push/status', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
      return { state: !st.known ? 'none' : st.watched ? 'ok' : 'nowatch' };
    } catch (e) { return { state: 'error', message: e.message }; }
  }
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
  await reg.showNotification('Harfang', { body: t('Notification d’essai : cet appareil sait les afficher.'), icon: '/harfang-180.png', tag: 'harfang-essai' });
}
// L'adresse où cet appareil reçoit ses notifications, s'il en reçoit.
export async function currentEndpoint() {
  try { return (await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager.getSubscription())?.endpoint || ''; } catch { return ''; }
}
export async function disablePush() {
  if (!('serviceWorker' in navigator)) return;
  if (viaHarfang) {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) { await api('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe(); }
    return;
  }
  try { const old = await mine(); if (old.length) await jmap([['PushSubscription/set', { destroy: old.map((x) => x.id) }, 's']]); } catch {}
  localStorage.removeItem(URL_KEY); localStorage.removeItem(ACCOUNT_KEY);
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) await sub.unsubscribe();
}

// Les photos des fiches : demandées à part, seulement pour les fiches qui se montrent, puis gardées le temps de la visite. Un
// carnet entier, photos comprises, pèserait trop lourd pour une liste.
import { CAP, bind, blobUrl } from './jmap.js';
import { photoOf } from './fiches.js';
import { h, putPhoto } from './ui.js';

const known = new Map(); // « serveur|compte|fiche » → l'adresse de la photo ; '' : pas de photo
let waiting = new Map(), timer = 0;
export const photoUrl = (c) => { const p = photoOf(c); return !p ? '' : p.uri || blobUrl(p.blobId, 'photo', p.type); };
const keyOf = (run, accountId, id) => `${run.base}|${accountId}|${id}`;
// Les avatars qui montrent chaque fiche, même hors de la page (une ligne de la liste gardée pour plus tard) : une photo changée
// s'y montre aussitôt.
const faces = new Map();
function seenAt(id, el) {
  let set = faces.get(id);
  if (!set) faces.set(id, (set = new Set()));
  set.add(new WeakRef(el));
  if (set.size > 100) for (const r of set) if (!r.deref()) set.delete(r);
}
export function notePhoto(accountId, id, url) {
  known.set(keyOf(bind(), accountId, id), url || '');
  for (const r of faces.get(String(id)) || []) {
    const el = r.deref();
    if (!el) continue;
    el.querySelector(':scope > img')?.remove(); el.classList.remove('has-photo');
    putPhoto(el, url);
  }
}
export function forgetPhotos(accountId, ids = null) {
  const start = keyOf(bind(), accountId, '');
  for (const k of [...known.keys()]) if (k.startsWith(start) && (!ids || ids.includes(k.slice(start.length)))) known.delete(k);
}
// L'adresse de la photo d'une fiche, '' s'il n'y en a pas. Les demandes faites ensemble partent ensemble.
export function photoFor(accountId, id) {
  const run = bind(), k = keyOf(run, accountId, id);
  if (!accountId || !id) return Promise.resolve('');
  if (known.has(k)) return Promise.resolve(known.get(k));
  return new Promise((resolve) => {
    if (!waiting.has(k)) waiting.set(k, { run, accountId, id, then: [] });
    waiting.get(k).then.push(resolve);
    timer ||= setTimeout(fetchSome, 25);
  });
}
async function fetchSome() {
  timer = 0;
  const groups = new Map();
  for (const w of waiting.values()) { const g = w.run.base + '|' + w.accountId; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(w); }
  waiting = new Map();
  for (const list of groups.values()) for (let i = 0; i < list.length; i += 40) {
    const part = list.slice(i, i + 40), { run, accountId } = part[0];
    let got = null;
    try { got = (await run([['ContactCard/get', { accountId, ids: part.map((x) => x.id), properties: ['media'] }, 'c']], [CAP.contacts])).c.list; } catch { got = null; }
    const urls = new Map((got || []).map((c) => [c.id, photoUrl(c)]));
    // Sans réponse (réseau coupé), rien n'est retenu : on redemandera.
    for (const w of part) { const url = urls.get(w.id) || ''; if (got) known.set(keyOf(run, accountId, w.id), url); w.then.forEach((r) => r(url)); }
  }
}
// La photo vient se poser dans un avatar déjà dessiné, dès qu'elle arrive.
export function photoInto(el, accountId, id) {
  const k = keyOf(bind(), accountId, id);
  seenAt(String(id), el);
  if (known.has(k)) putPhoto(el, known.get(k));
  else photoFor(accountId, id).then((url) => putPhoto(el, url));
  return el;
}

// Une photo carrée, prise au centre, de 256 pixels au plus, en JPEG : nette à l'écran, légère dans le carnet. Rend '' si l'image
// ne se lit pas.
export async function shrinkPhoto(src, side = 256) {
  let blob = src;
  if (typeof src === 'string') {
    const m = /^data:([\w/.+-]+);base64,(.*)$/.exec(src);
    if (!m) return '';
    try { const bin = atob(m[2]), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); blob = new Blob([bytes], { type: m[1] }); } catch { return ''; }
  }
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch { return ''; }
  const s = Math.min(bmp.width, bmp.height), size = Math.max(1, Math.min(side, s));
  const canvas = h('canvas', { width: String(size), height: String(size) }), g = canvas.getContext('2d');
  if (!g || !s) return '';
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  bmp.close?.();
  return canvas.toDataURL('image/jpeg', 0.86);
}
// Avant d'entrer dans le carnet, une grosse photo est réduite ; une photo illisible, laissée de côté.
const HEAVY = 60e3;
export async function lighten(cards) {
  for (const c of cards) {
    for (const [k, m] of Object.entries(c.media || {})) {
      if (!m?.uri?.startsWith('data:') || m.uri.length <= HEAVY) continue;
      const uri = await shrinkPhoto(m.uri);
      if (uri) c.media[k] = { ...m, uri, mediaType: 'image/jpeg' }; else delete c.media[k];
    }
    if (c.media && !Object.keys(c.media).length) delete c.media;
  }
  return cards;
}

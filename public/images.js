// Images placées dans un texte : les lire, les alléger, les garder en entier dans une signature ou un modèle.
// Une signature et un modèle suivent la personne d'un appareil à l'autre : leurs images y sont écrites (« data: »),
// allégées. Dans un message, elles deviennent des pièces, que tous les logiciels de courriel affichent.
import { t, toast, prefsRoom } from './ui.js';
import { blobOf } from './jmap.js';
import { unnamed } from './parts.js';

export const IMAGE = /^image\/(png|jpe?g|gif|webp)$/;
export const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';
const MAX = 80e3; // octets, pour une image gardée
export const FULL = 'Vos signatures et vos modèles prennent toute la place prévue : retirez une image ou un modèle.';

// Une image écrite en entier dans le texte, sous forme de fichier ; null si ce n'en est pas une.
export function dataFile(src) {
  const m = /^data:(image\/(?:png|jpeg|gif|webp))(?:;name=([\w.%-]{1,200}))?;base64,(.+)$/is.exec(String(src).trim());
  if (!m) return null;
  const type = m[1].toLowerCase();
  try { return new File([Uint8Array.from(atob(m[3].replace(/\s+/g, '')), (c) => c.charCodeAt(0))], m[2] ? decodeURIComponent(m[2]) : 'image.' + type.slice(6).replace('jpeg', 'jpg'), { type }); } catch { return null; }
}
// Écrite ainsi, avec son nom, c'est une image qu'on a placée là : aussi petite soit-elle, elle partira comme une pièce. Sans nom, une
// image de quelques octets n'est qu'un espaceur, dans un message cité.
export const named = (url, name) => url.replace(/;base64,/i, `;name=${encodeURIComponent(name || 'image').replace(/[!'()*~]/g, '')};base64,`);
export const spacer = (src, file) => /^data:/i.test(src) && !/^data:[^,]*;name=/i.test(src) && file.size < 200;
export const dataUrl = (blob) => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const encode = (canvas, type, q) => new Promise((yes) => canvas.toBlob(yes, type, q));

// Ce qu'on colle est-il une image seule ? Un tableur ou un traitement de texte ajoute au texte une image de ce texte :
// c'est le texte qu'on veut.
export function pastedFiles(e) {
  const files = [...(e.clipboardData?.files || [])], html = files.length ? e.clipboardData.getData('text/html') : '';
  return html && unnamed(new DOMParser().parseFromString(html, 'text/html')).body.textContent.trim() ? [] : files;
}

// Ramène une image à une taille qui se garde. Le PNG garde la transparence ; une photo passe en JPEG. Rend null si
// rien n'y fait ; échoue si ce n'est pas une image.
async function lighten(blob, wide) {
  const bmp = await createImageBitmap(blob);
  if (blob.size <= MAX && bmp.width <= wide && /^image\/(png|jpeg|gif)$/.test(blob.type)) return blob;
  const canvas = document.createElement('canvas');
  const draw = (k) => {
    canvas.width = Math.max(1, Math.round(bmp.width * k)); canvas.height = Math.max(1, Math.round(bmp.height * k));
    const x = canvas.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return x;
  };
  const sample = draw(Math.min(1, 96 / Math.max(bmp.width, bmp.height))).getImageData(0, 0, canvas.width, canvas.height).data;
  let clear = false;
  for (let i = 3; i < sample.length && !clear; i += 4) clear = sample[i] < 250;
  for (let k = Math.min(1, wide / bmp.width), n = 0; n < 12; n++, k *= 0.8) {
    draw(k);
    for (const [type, q] of clear ? [['image/png']] : [['image/png'], ['image/jpeg', 0.88], ['image/jpeg', 0.75]]) {
      const out = await encode(canvas, type, q);
      if (out && out.size <= MAX) return out;
    }
  }
  return null;
}
// L'image que montre une balise, lue. Celles d'un site n'en sont pas : le navigateur interdit de les lire.
export async function imageFile(img) {
  const src = img.getAttribute('src') || '', data = dataFile(src);
  if (data) return data;
  let blob = null;
  if (blobOf(src)) {
    const r = await fetch(new URL(src, location.origin));
    if (!r.ok) throw new Error('Pièce introuvable');
    blob = await r.blob();
  } else if (/^blob:/i.test(src)) {
    const pic = new Image();
    pic.src = src;
    await pic.decode();
    const canvas = document.createElement('canvas');
    canvas.width = pic.naturalWidth; canvas.height = pic.naturalHeight;
    canvas.getContext('2d').drawImage(pic, 0, 0);
    blob = await encode(canvas, 'image/png');
  }
  if (!blob) throw new Error('Pièce introuvable');
  await createImageBitmap(blob); // une image, et rien d'autre
  return new File([blob], 'image', { type: blob.type || 'image/png' });
}
// À garder telles quelles : les images d'un site, et celles d'un message cité qu'on n'a pas encore chargées.
const fixed = (img) => img.hasAttribute('data-harfang-src') || (/^https?:/i.test(img.getAttribute('src') || '') && !blobOf(img.getAttribute('src')));
const small = (img) => { const f = dataFile(img.getAttribute('src') || ''); return f && f.size <= MAX; };
async function settleImages(root, wide) {
  let lost = 0, kept = 0;
  for (const img of [...root.querySelectorAll('img')]) {
    if (fixed(img) || small(img)) continue;
    const out = await imageFile(img).then((f) => lighten(f, wide)).catch(() => null);
    if (out) { img.setAttribute('src', await dataUrl(out)); kept++; } else { img.remove(); lost++; }
  }
  return { lost, kept };
}
// Un texte dont les images se suffisent à elles-mêmes. « kept » : celles qu'il a fallu y écrire ; « lost » : celles
// qu'on n'a pas pu lire, retirées.
export async function lasting(html, wide = 1000) {
  const doc = unnamed(new DOMParser().parseFromString(html, 'text/html')), r = await settleImages(doc.body, wide);
  return { html: doc.body.innerHTML, ...r };
}

// Un texte gardé (une signature) accepte des images : collées, glissées, ou choisies. Rend de quoi en ajouter.
export function acceptImages(ed, changed) {
  const add = async (files) => {
    for (const f of files) {
      try {
        const out = IMAGE.test(f.type) && await lighten(f, 640);
        if (!out) throw new Error('illisible');
        if (out.size * 1.4 > prefsRoom()) { toast(t(FULL), { error: true }); break; }
        const { width } = await createImageBitmap(out), src = await dataUrl(out);
        if (!ed.isConnected) return;
        ed.focus();
        document.execCommand('insertHTML', false, `<img src="${src}" width="${Math.min(width, 320)}" alt="" style="max-width:100%;height:auto">`);
      } catch { toast(t('Cette image n’a pas pu être lue.'), { error: true }); }
    }
    changed();
  };
  // Après un texte mis en forme, collé ou glissé : ses images sont gardées si on peut les lire, sinon retirées.
  const check = async () => {
    if ((await settleImages(ed, 640)).lost) toast(t('Une image du texte n’a pas pu être reprise.'), { error: true });
    changed();
  };
  ed.addEventListener('paste', (e) => { const f = pastedFiles(e); if (f.length) { e.preventDefault(); add(f); } else setTimeout(check); });
  ed.addEventListener('drop', (e) => { const f = [...(e.dataTransfer?.files || [])]; if (f.length) { e.preventDefault(); e.stopPropagation(); add(f); } else setTimeout(check); });
  return add;
}

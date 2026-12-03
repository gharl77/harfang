// Traduire un message reçu, à la demande, par le traducteur que l'administrateur a installé (LibreTranslate, voir
// lib/traduction.js). Le message ne change pas : sa traduction s'affiche à sa place, avec de quoi revenir à l'original.
// Seul le texte part, par morceaux (un paragraphe, une cellule de tableau…) : ni les styles, ni les adresses des liens et des
// images, qui attendent ici et reprennent leur place ensuite. Un morceau que le traducteur abîme reste tel qu'il était.
import { api } from './jmap.js';
import { baseLang, guessLang, plainBack, plainPieces, worth } from './langue.js';
import { plainToHtml, serialize } from './mailview.js';
import { unnamed } from './parts.js';
import { h, icon, lang, prefs, savePrefs, t } from './ui.js';

const MOST_ITEMS = 600, MOST_CHARS = 60000; // ce que le serveur accepte d'un coup (voir lib/traduction.js)
const KEEP = 40;                            // traductions gardées pour la session

const BLOCKS = new Set(('address article aside blockquote body caption center col colgroup dd details dialog dir div dl dt fieldset figcaption figure footer form '
  + 'frameset h1 h2 h3 h4 h5 h6 header hgroup hr html legend li main menu nav ol optgroup option p pre section summary table tbody td tfoot th thead tr ul').split(' '));
const BLOCK_SEL = [...BLOCKS].join(',');
// Jamais traduits : ce qui ne se lit pas, et ce que l'expéditeur demande de laisser (translate="no", « notranslate »).
const SKIP = new Set('style script noscript template svg math textarea select iframe object embed video audio canvas head title meta link'.split(' '));
const QUIET = '[translate="no" i], .notranslate';
const OPAQUE = 'code, kbd, samp, var, tt, ' + QUIET;

const runs = new Map();     // message → { target, state: busy|done|failed|same|unknown, html, from, partial, error, showing, ac }
const quiet = new Set();    // offres refermées, pour la session
const guesses = new Map();  // message → langue devinée
let langs = null, asking = null;

export const targetOf = () => prefs.translateTo || lang();
// Les langues du traducteur, demandées une fois (de nouveau après un échec).
export function loadLanguages(session) {
  if (!session?.translate || langs || asking) return asking;
  asking = api('/api/traduire/langues').then((r) => { langs = Array.isArray(r.languages) ? r.languages : []; return langs; }).catch(() => { asking = null; return null; });
  return asking;
}
export const languagesNow = () => langs || [];
const supports = (from, to) => !!langs?.some((l) => baseLang(l.code) === baseLang(from) && l.targets.some((x) => baseLang(x) === baseLang(to)));
// Le nom d'une langue, dans celle de Harfang (« anglais », « English »).
export function langName(code) {
  try { const n = new Intl.DisplayNames([lang()], { type: 'language' }).of(code === 'pb' ? 'pt-BR' : code); if (n && n !== code) return n; } catch { /* code inconnu */ }
  return langs?.find((l) => l.code === code)?.name || code;
}

// ---------- découper, puis remettre ----------
// Une suite de textes et d'éléments en ligne devient un morceau. Ses éléments n'y gardent qu'un numéro : leurs attributs, et
// le contenu de ceux qu'on ne traduit pas (du code, « notranslate »), sont remis après.
function wrap(list) {
  const w = list[0].ownerDocument.createElement('harfang-t');
  list[0].before(w);
  w.append(...list);
  const orig = [...w.childNodes].map((n) => n.cloneNode(true));
  const all = [...w.querySelectorAll('*')], inside = new Set(all.filter((x) => { const o = x.parentElement.closest(OPAQUE); return o && o !== w && w.contains(o); }));
  const store = [];
  for (const x of all) {
    if (inside.has(x)) continue;
    const kids = x.matches(OPAQUE) ? [...x.childNodes] : null;
    store.push({ tag: x.localName, attrs: [...x.attributes].map((a) => [a.name, a.value]), kids });
    for (const a of [...x.attributes]) x.removeAttribute(a.name);
    x.setAttribute('data-h', String(store.length - 1));
    if (kids) x.replaceChildren();
  }
  return { w, orig, store, text: w.innerHTML };
}
// Remet un morceau traduit à sa place. Chacun de ses éléments doit être l'un des siens, une seule fois et de la même sorte :
// le traducteur n'ajoute ni lien, ni image, ni attribut. Sinon, l'original revient. Rend vrai si traduit.
const numOf = (x) => (/^\d+$/.test(x.getAttribute('data-h') || '') ? Number(x.getAttribute('data-h')) : -1);
function unwrap({ w, orig, store }, done) {
  if (typeof done === 'string') {
    w.innerHTML = done; // dans un document à part : rien ne s'y exécute
    const marks = [...w.querySelectorAll('*')], nums = new Set(marks.map(numOf));
    if (marks.length === store.length && nums.size === store.length && marks.every((x) => store[numOf(x)]?.tag === x.localName)) {
      for (const x of marks) {
        const s = store[numOf(x)];
        for (const a of [...x.attributes]) x.removeAttribute(a.name);
        for (const [k, v] of s.attrs) { try { x.setAttribute(k, v); } catch { /* nom d'attribut impossible à reposer */ } }
        if (s.kids) x.replaceChildren(...s.kids);
      }
      w.replaceWith(...w.childNodes);
      return true;
    }
  }
  w.replaceWith(...orig);
  return false;
}
// Le texte simple d'un message (ou d'un <pre> sans balises), qui n'a de balises que ses liens.
const plainLike = (n) => (n.localName === 'pre' || n.matches('div.plain')) && [...n.querySelectorAll('*')].every((x) => x.localName === 'a' || x.localName === 'br');
// Son texte, un <br> valant un retour à la ligne.
const textOf = (el) => { const c = el.cloneNode(true); for (const b of c.querySelectorAll('br')) b.replaceWith('\n'); return c.textContent; };
// Les morceaux d'un document : { html: [morceaux], plain: [éléments de texte simple] }.
function pieces(doc) {
  const html = [], plain = [];
  const walk = (el) => {
    let list = [];
    const flush = () => { if (list.some((n) => worth(n.textContent))) html.push(wrap(list)); list = []; };
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) { list.push(n); continue; }
      if (n.nodeType !== 1) { flush(); continue; }
      const tag = n.localName, big = BLOCKS.has(tag) || !!n.querySelector(BLOCK_SEL);
      if (SKIP.has(tag) || (big && n.matches(QUIET))) { flush(); continue; }
      if (plainLike(n)) { flush(); plain.push(n); continue; }
      if (big) { flush(); walk(n); continue; }
      list.push(n);
    }
    flush();
  };
  walk(doc.body);
  return { html, plain };
}

// ---------- l'offre, la traduction ----------
// De quoi deviner la langue : le texte du message, sans ce qu'il cite.
function sampleOf(body) {
  const doc = unnamed(new DOMParser().parseFromString(`<!doctype html><body>${body.html.slice(0, 300000)}`, 'text/html'));
  for (const n of doc.querySelectorAll(`style, script, title, blockquote, .gmail_quote, code, ${QUIET}`)) n.remove();
  return doc.body.textContent.split('\n').filter((l) => !/^\s*>/.test(l)).join('\n');
}
// La traduction en cours ou faite de ce message, vers la langue voulue maintenant.
const runOf = (e) => { const r = runs.get(e.id); return r?.target === targetOf() ? r : null; };
// La langue à proposer de traduire, ou « ».
export function offerOf(e, body, { session, mine = false } = {}) {
  if (!session?.translate || mine || prefs.translateOffer === 'off' || !langs || quiet.has(e.id) || runOf(e)) return '';
  let g = guesses.get(e.id);
  if (g === undefined) {
    g = guessLang(sampleOf(body));
    guesses.set(e.id, g);
    if (guesses.size > 400) guesses.delete(guesses.keys().next().value);
  }
  const to = targetOf();
  return g && baseLang(g) !== baseLang(to) && !(prefs.translateNever || []).includes(baseLang(g)) && supports(g, to) ? g : '';
}
// Le corps à afficher : la traduction quand on la montre.
export function shownBody(e, body) {
  const r = runOf(e);
  return r?.state === 'done' && r.showing ? { ...body, html: r.html } : body;
}
export const translating = (e) => runOf(e)?.state === 'busy';

export async function translate(e, body, redraw) {
  const to = targetOf(), ac = new AbortController(), run = { target: to, state: 'busy', ac };
  runs.delete(e.id);
  runs.set(e.id, run);
  if (runs.size > KEEP) runs.delete(runs.keys().next().value);
  redraw();
  const ask = (q, format) => api('/api/traduire', { method: 'POST', body: JSON.stringify({ q, target: to, format }), signal: ac.signal, patience: 300e3 });
  try {
    const doc = unnamed(new DOMParser().parseFromString(`<!doctype html><body>${body.html}`, 'text/html'));
    const { html, plain } = pieces(doc);
    // Ce qui dépasse ce qu'accepte le serveur reste dans la langue du message.
    let room = MOST_CHARS, items = MOST_ITEMS, partial = false;
    const fits = (n, size) => { if (partial || size > room || n > items) { partial = true; return false; } room -= size; items -= n; return true; };
    const htmlNow = html.filter((s) => fits(1, s.text.length));
    const plainNow = plain.map((el) => ({ el, cut: plainPieces(textOf(el)) })).filter(({ cut }) => fits(cut.say.length, cut.say.reduce((n, i) => n + cut.parts[i].length, 0)));
    if (!htmlNow.length && !plainNow.some((p) => p.cut.say.length)) throw new Error('Ce message n’a pas de texte à traduire.');
    let from = '';
    const told = (r) => {
      from ||= r.from || '';
      if (r.same || r.unknown) { Object.assign(run, { state: r.same ? 'same' : 'unknown', from: r.from || '' }); return false; }
      if (r.partial) partial = true;
      return true;
    };
    if (htmlNow.length) {
      const r = await ask(htmlNow.map((s) => s.text), 'html');
      if (!told(r)) return;
      htmlNow.forEach((s, i) => { if (!unwrap(s, r.text?.[i])) partial = true; });
    }
    const said = plainNow.filter((p) => p.cut.say.length);
    if (said.length) {
      const r = await ask(said.flatMap((p) => p.cut.say.map((i) => p.cut.parts[i])), 'text');
      if (!told(r)) return;
      let k = 0;
      for (const p of said) {
        const back = plainBack(p.cut, (r.text || []).slice(k, k += p.cut.say.length));
        if (back.missed) partial = true;
        const box = doc.createElement('div');
        box.innerHTML = plainToHtml(back.text);
        if (p.el.localName === 'pre') p.el.replaceChildren(...box.firstChild.childNodes); else p.el.replaceWith(box.firstChild);
      }
    }
    Object.assign(run, { state: 'done', html: serialize(doc), from, partial, showing: true });
  } catch (err) {
    if (err.aborted || ac.signal.aborted) { if (runs.get(e.id) === run) runs.delete(e.id); return; }
    Object.assign(run, { state: 'failed', error: t(err.message) });
  } finally {
    if (runs.get(e.id) === run) redraw();
  }
}

// Le bandeau au-dessus du message : l'offre, la traduction en cours, faite, ou ce qui l'a empêchée.
export function translateBanner(e, body, { session, mine = false, redraw }) {
  const r = runOf(e), to = targetOf();
  const bar = (kids, label) => h('div.banner.is-translate', { role: 'note', 'aria-label': label }, icon('translate', 16), ...kids);
  const btn = (label, fn, cls = '') => h('button.linkbtn', { type: 'button', class: cls, onclick: fn }, label);
  const close = (fn) => btn(t('Masquer'), fn, 'tr-hide');
  const forget = () => { runs.delete(e.id); quiet.add(e.id); redraw(); };
  if (!r) {
    const from = offerOf(e, body, { session, mine });
    if (!from) return null;
    return bar([h('span', t('Ce message semble écrit en {0}.', langName(from))),
      btn(t('Traduire en {0}', langName(to)), () => translate(e, body, redraw), 'tr-go'),
      btn(t('Ne plus le proposer pour cette langue'), () => { prefs.translateNever = [...new Set([...(prefs.translateNever || []), baseLang(from)])]; savePrefs(); quiet.add(e.id); redraw(); }, 'tr-never'),
      close(() => { quiet.add(e.id); redraw(); })], t('Traduction'));
  }
  if (r.state === 'busy') return bar([h('span.spin'), h('span', t('Traduction en {0}…', langName(to))), btn(t('Annuler'), () => { r.ac.abort(); runs.delete(e.id); quiet.add(e.id); redraw(); })], t('Traduction'));
  if (r.state === 'done') {
    const what = r.from ? t('Traduction : {0} → {1}', langName(r.from), langName(to)) : t('Traduction en {0}', langName(to));
    return bar([h('span', r.showing ? (r.partial ? `${what} ${t('(une partie seulement)')}` : what) : t('Vous lisez le message original.')),
      btn(r.showing ? t('Afficher l’original') : t('Afficher la traduction'), () => { r.showing = !r.showing; redraw(); }, 'tr-flip')], t('Traduction'));
  }
  if (r.state === 'same') return bar([h('span', t('Ce message est déjà en {0}.', langName(r.from || to))), close(forget)], t('Traduction'));
  if (r.state === 'unknown') return bar([h('span', t('Ce traducteur ne fait pas cette traduction ({0} → {1}).', langName(r.from), langName(to))), close(forget)], t('Traduction'));
  return bar([h('span', t('La traduction n’a pas abouti : {0}', r.error || '')), btn(t('Réessayer'), () => translate(e, body, redraw)), close(forget)], t('Traduction'));
}
// Les choix du menu d'un message (« bodyNow » : de quoi avoir son corps, s'il faut le traduire).
export function translateItems(e, bodyNow, { session, redraw }) {
  if (!session?.translate) return [];
  const r = runOf(e);
  if (r?.state === 'done') return [{ label: r.showing ? t('Afficher l’original') : t('Afficher la traduction'), icon: 'translate', fn: () => { r.showing = !r.showing; redraw(); } }];
  return [{ label: t('Traduire en {0}', langName(targetOf())), icon: 'translate', disabled: r?.state === 'busy', fn: () => translate(e, bodyNow(), redraw) }];
}

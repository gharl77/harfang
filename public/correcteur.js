// Souligner les fautes de ce qu'on écrit, comme Word ou Outlook, avec le LanguageTool que l'administrateur a installé (voir
// lib/correcteur.js). Le texte n'est jamais touché pour les montrer : le navigateur les souligne par-dessus (CSS Custom
// Highlight API) — l'orthographe en rouge, la grammaire en bleu, le style en ocre. Un clic sur un passage souligné, ou F7, dit
// ce que le correcteur en pense et propose quoi mettre à la place ; le remplacement se fait comme si on l'avait tapé (Ctrl + Z le
// défait). Ce qui part au correcteur : ce qu'on écrit, sans le message cité ni la signature ; rien n'en est gardé.
// Un navigateur qui ne sait pas souligner ainsi, ou un correcteur qui ne répond pas : celui du navigateur reste en place.
import { h, t, toast, prefs, savePrefs, prefsRoom, lang } from './ui.js';
import { api } from './jmap.js';
import { px } from './acces.js';
import { FULL } from './images.js';

const WAIT = 1200;            // après la dernière touche
const MOST = 19900;           // ce que le serveur accepte d'un coup (20 000), sauts de paragraphe compris
const FEW = 8;                // moins de lettres que cela : rien à vérifier
export const WORDS_MAX = 500; // mots du dictionnaire personnel
const WORD_MAX = 60;
const KINDS = ['spell', 'grammar', 'style'];
const BLOCK = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'HEADER', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL']);
// Jamais lus : une citation, une image, ce qui ne s'écrit pas ; lus pour le sens de la phrase, jamais soulignés : un lien, une
// mention (« @Léa »), du code.
const SKIP = 'blockquote, .harfang-cite, script, style, template, img, svg, picture, video, audio, object, iframe, [contenteditable="false"]';
const QUIET = 'a, code, pre, kbd, samp';

export const spellable = () => typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight === 'function';
export const spellWords = () => (Array.isArray(prefs.spellWords) ? prefs.spellWords : []);

// Le texte que lit le correcteur, et d'où vient chacun de ses caractères : « parts » (un nœud de texte, et où il commence dans
// « text ») ; « quiet » : les passages lus mais jamais soulignés. Un bloc fait un paragraphe ; on s'arrête au trait qui précède
// le message cité ; la signature (« -- », puis elle) est passée.
export function textOf(editor, most = MOST) {
  let text = '', full = false;
  const parts = [], quiet = [];
  const brk = () => { if (text && !text.endsWith('\n\n')) text += text.endsWith('\n') ? '\n' : '\n\n'; };
  const sig = (el) => { const f = el.firstChild; return f?.nodeType === 3 && /^--[  ]?$/.test(f.data) && (!f.nextSibling || f.nextSibling.nodeName === 'BR'); };
  const walk = (el, still) => {
    for (let n = el.firstChild; n && !full; n = n.nextSibling) {
      if (n.nodeType === 3) {
        if (!n.data) continue;
        const room = most - text.length, piece = n.data.length > room ? n.data.slice(0, Math.max(0, room)) : n.data;
        if (piece) {
          parts.push({ node: n, at: text.length });
          if (still) quiet.push([text.length, text.length + piece.length]);
          text += piece;
        }
        if (piece.length < n.data.length) full = true;
        continue;
      }
      if (n.nodeType !== 1) continue;
      if (n.nodeName === 'HR') { full = true; break; } // le message cité suit
      if (n.nodeName === 'BR') { text += '\n'; continue; }
      if (n.matches(SKIP)) continue;
      const block = BLOCK.has(n.nodeName);
      if (block && sig(n)) continue;
      if (block) brk();
      walk(n, still || n.matches(QUIET));
      if (block) brk();
    }
  };
  walk(editor, false);
  return { text, parts, quiet };
}

// Le passage de l'éditeur qui répond à « n » caractères du texte, à partir de « at » (null s'il n'y en a pas).
const partAt = (parts, o) => {
  let lo = 0, hi = parts.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (parts[m].at <= o) { k = m; lo = m + 1; } else hi = m - 1; }
  return k;
};
export function rangeOf({ parts }, at, n) {
  let i = partAt(parts, at);
  if (i < 0 || at >= parts[i].at + parts[i].node.data.length) i++; // dans un saut de paragraphe : le texte qui suit
  const j = partAt(parts, at + n - 1);
  if (i >= parts.length || j < i) return null;
  const r = document.createRange();
  r.setStart(parts[i].node, Math.max(0, at - parts[i].at));
  r.setEnd(parts[j].node, Math.min(parts[j].node.data.length, at + n - parts[j].at));
  return r.collapsed ? null : r;
}

// Les variantes que préfère la personne (d'après son navigateur), une par langue : sans elles, LanguageTool ne vérifie pas
// l'orthographe de l'anglais ni de l'allemand. Le serveur ne garde que celles que son LanguageTool connaît.
const REGIONS = { en: ['US', 'GB', 'CA', 'AU', 'NZ', 'ZA'], de: ['DE', 'AT', 'CH'], pt: ['PT', 'BR'] };
export function variants(list = navigator.languages?.length ? navigator.languages : [navigator.language]) {
  const tags = list.map((x) => /^([a-z]{2})-([a-z]{2})$/i.exec(String(x || ''))).filter(Boolean).map((m) => `${m[1].toLowerCase()}-${m[2].toUpperCase()}`);
  const region = tags[0]?.slice(3) || '';
  for (const [base, regions] of Object.entries(REGIONS)) if (!tags.some((x) => x.startsWith(base + '-'))) tags.push(`${base}-${regions.includes(region) ? region : regions[0]}`);
  const out = [];
  for (const x of tags) if (!out.some((y) => y.slice(0, 2) === x.slice(0, 2))) out.push(x);
  return out.slice(0, 8).join(',');
}

// Les correcteurs ouverts (une fenêtre de rédaction, d'habitude) : leurs fautes, soulignées ensemble.
const live = new Set();
function paint() {
  if (!spellable()) return;
  for (const k of KINDS) {
    const rs = [];
    for (const me of live) for (const m of me.found) if (m.kind === k) rs.push(m.range);
    if (rs.length) CSS.highlights.set('ortho-' + k, new Highlight(...rs)); else CSS.highlights.delete('ortho-' + k);
  }
}

// La petite carte d'une faute : ce que le correcteur en dit, par quoi la remplacer, l'ignorer, apprendre le mot. Une seule à la
// fois. Ouverte au clavier (F7), elle prend le focus ; Échap le rend au texte, sur la faute.
let card = null, seq = 0, hooked = false;
const caretAt = (r) => { const s = getSelection(), c = r.cloneRange(); c.collapse(true); s.removeAllRanges(); s.addRange(c); };
function closeCard(back = false) {
  if (!card) return;
  const { el, me, m } = card;
  card = null;
  el.remove();
  me.editor.removeAttribute('aria-describedby');
  if (back && me.editor.isConnected) { me.editor.focus(); caretAt(m.range); }
}
const shown = (v) => (v.trim() ? v : v ? t('Une espace') : t('Supprimer'));
function openCard(me, m, keyboard) {
  closeCard();
  const keep = (e) => e.preventDefault(); // à la souris, le curseur reste dans le texte
  const id = 'spell-say-' + ++seq;
  const fixes = m.fix.map((v) => h('button.btn.spell-fix', { type: 'button', 'aria-label': t('Remplacer par « {0} »', shown(v)), onmousedown: keep, onclick: () => me.replace(m, v) }, shown(v)));
  const el = h('div.spell-card', { role: 'dialog', 'aria-labelledby': id, 'data-kind': m.kind,
    onkeydown: (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCard(true); }
      else if (e.key === 'F7') { e.preventDefault(); e.stopPropagation(); me.next(); }
    },
    onfocusout: (e) => { if (card?.el === el && e.relatedTarget && !el.contains(e.relatedTarget) && e.relatedTarget !== me.editor) closeCard(); } },
  h('p.spell-say', { id }, m.short ? h('strong', m.short) : null, m.say && m.say !== m.short ? h('span', m.say) : null),
  fixes.length ? h('div.spell-fixes', ...fixes) : null,
  h('div.spell-acts',
    h('button.btn', { type: 'button', onmousedown: keep, onclick: () => me.ignore(m) }, t('Ignorer')),
    m.kind === 'spell' ? h('button.btn', { type: 'button', onmousedown: keep, onclick: () => me.learn(m) }, t('Ajouter au dictionnaire')) : null));
  document.body.append(el);
  card = { el, me, m, since: performance.now() };
  me.editor.setAttribute('aria-describedby', id);
  const b = m.range.getBoundingClientRect(), wide = Math.min(px(340), innerWidth - 16);
  el.style.width = wide + 'px';
  el.style.left = Math.max(8, Math.min(b.left, innerWidth - wide - 8)) + 'px';
  const below = b.bottom + 6, high = el.offsetHeight;
  el.style.top = (below + high > innerHeight - 8 ? Math.max(8, b.top - high - 6) : below) + 'px';
  if (keyboard) el.querySelector('button')?.focus();
}
function hook() {
  if (hooked) return;
  hooked = true;
  document.addEventListener('pointerdown', (e) => { if (card && !card.el.contains(e.target)) closeCard(); }, true);
  // Ce qui défile emporte la carte ; sauf le défilement qui vient de l'amener (F7 sur une faute hors de vue).
  addEventListener('scroll', (e) => { if (card && !card.el.contains(e.target) && performance.now() - card.since > 250) closeCard(); }, true);
  addEventListener('resize', () => closeCard());
}

let told = false; // « le correcteur ne répond pas » : dit une fois

// Le correcteur d'un éditeur. « on » : s'il doit travailler (le serveur en a un, la personne le veut). Rend de quoi l'arrêter
// (quand la fenêtre de rédaction se ferme).
export function checker(editor, { on = () => true } = {}) {
  if (!spellable()) return () => {};
  hook();
  // « all » : les fautes trouvées dans le texte tel qu'il est ; « found » : celles qu'on montre (sans les mots du dictionnaire,
  // ni ce qu'on a ignoré dans ce message) ; « sent » : le dernier texte vérifié.
  const me = { editor, all: [], found: [], sent: '', ignored: new Set() };
  let timer = 0, busy = false, again = false, alive = true, ac = null, most = MOST, pause = 0, fails = 0;
  const keyOf = (m) => m.rule + '\u0000' + m.word;
  const native = (yes) => { if (editor.spellcheck !== yes) editor.spellcheck = yes; };
  me.sift = () => {
    const dict = new Set(spellWords());
    me.found = me.all.filter((m) => !me.ignored.has(keyOf(m)) && !(m.kind === 'spell' && (dict.has(m.word) || dict.has(m.word.toLowerCase()))));
  };
  const clear = () => { me.all = []; me.found = []; me.sent = ''; if (card?.me === me) closeCard(); paint(); };
  const soon = (ms = WAIT) => { clearTimeout(timer); timer = setTimeout(run, ms); };

  async function run() {
    timer = 0;
    if (!alive) return;
    if (!on()) { clear(); native(true); return; }
    if (busy) { again = true; return; }
    if (Date.now() < pause) return soon(pause - Date.now());
    const map = textOf(editor, most);
    if ((map.text.match(/\p{L}/gu) || []).length < FEW) { if (me.all.length) clear(); return; }
    if (map.text === me.sent) return;
    busy = true;
    ac = new AbortController();
    try {
      const out = await api('/api/orthographe', { method: 'POST', body: JSON.stringify({ text: map.text, lang: 'auto', mother: lang(), variant: variants() }), signal: ac.signal, patience: 30e3 });
      if (!alive) return;
      const now = textOf(editor, most);
      if (now.text !== map.text) { again = true; return; } // le texte a changé entre-temps : on recommence
      me.sent = map.text; fails = 0;
      native(false);
      const all = [];
      for (const f of Array.isArray(out?.found) ? out.found : []) {
        if (!Number.isInteger(f?.at) || !Number.isInteger(f?.n) || now.quiet.some(([a, b]) => f.at < b && f.at + f.n > a)) continue;
        const range = rangeOf(now, f.at, f.n);
        if (range) all.push({ kind: KINDS.includes(f.kind) ? f.kind : 'style', say: String(f.say || ''), short: String(f.short || ''), fix: Array.isArray(f.fix) ? f.fix.map(String) : [],
          rule: String(f.rule || ''), word: now.text.slice(f.at, f.at + f.n), seen: range.toString(), range });
      }
      me.all = all;
      if (card?.me === me) closeCard();
      me.sift(); paint();
    } catch (e) {
      if (alive && !e.aborted) trouble(e);
    } finally {
      busy = false; ac = null;
      if (again && alive) { again = false; soon(); }
    }
  }
  // Un refus : selon ce qu'il dit, on attend, on raccourcit, ou on laisse la place au correcteur du navigateur.
  function trouble(e) {
    if (e.auth) return; // la session : l'application s'en occupe
    if (e.status === 404) { alive = false; clear(); native(true); return; } // plus de correcteur sur ce serveur
    if (e.status === 413) { most = Math.max(2000, Math.floor(most / 2)); soon(300); return; }
    if (e.status === 429 || e.status === 503) { pause = Date.now() + (e.status === 429 ? 2e3 : 10e3); soon(pause - Date.now()); return; }
    fails++;
    clear(); native(true); // celui du navigateur prend le relais
    pause = Date.now() + Math.min(300e3, 15e3 * 2 ** (fails - 1));
    soon(pause - Date.now());
    if (!told) { told = true; toast(t('Le correcteur ne répond pas : celui du navigateur prend le relais.')); }
  }
  // On écrit : les fautes dont le texte a changé, et celle qu'on est en train de corriger, ne sont plus soulignées ; le reste
  // suit le texte de lui-même. La vérification repart quand on s'arrête.
  function edited() {
    if (card?.me === me && !card.el.contains(document.activeElement)) closeCard();
    const s = getSelection(), at = s.rangeCount && s.isCollapsed ? s.getRangeAt(0) : null;
    const before = me.all.length;
    me.all = me.all.filter((m) => {
      if (m.range.collapsed || m.range.toString() !== m.seen) return false;
      try { return !(at && m.range.comparePoint(at.startContainer, at.startOffset) === 0); } catch { return true; }
    });
    if (me.all.length !== before) { me.sent = ''; me.sift(); paint(); } // revenu au même texte (Ctrl + Z), il sera revérifié
    if (alive) soon();
  }
  const fromCard = () => !!card && card.el.contains(document.activeElement);
  me.replace = (m, v) => {
    closeCard();
    if (m.range.collapsed || m.range.toString() !== m.seen || !editor.isConnected) return;
    editor.focus();
    const s = getSelection();
    s.removeAllRanges(); s.addRange(m.range.cloneRange());
    if (v) document.execCommand('insertText', false, v); else document.execCommand('delete');
    me.all = me.all.filter((x) => x !== m); me.sift(); paint();
  };
  me.ignore = (m) => {
    closeCard(fromCard());
    me.ignored.add(keyOf(m)); me.sift(); paint();
  };
  me.learn = (m) => {
    closeCard(fromCard());
    const w = m.word.trim();
    if (!w || w.length > WORD_MAX) return;
    if (!spellWords().includes(w) && w.length + 4 > prefsRoom()) return toast(t(FULL), { error: true });
    prefs.spellWords = [...spellWords().filter((x) => x !== w), w].slice(-WORDS_MAX);
    savePrefs();
    for (const x of live) x.sift();
    paint();
    toast(t('« {0} » est dans votre dictionnaire', w));
  };
  // F7 (comme dans Word) : la faute où se trouve le curseur, ou la suivante ; encore F7, celle d'après.
  me.next = () => {
    if (!me.found.length) {
      if (busy || timer) { toast(t('Vérification en cours…')); if (!busy) { clearTimeout(timer); run(); } } else toast(t('Aucune faute trouvée.'));
      return;
    }
    const list = me.found.slice().sort((a, b) => a.range.compareBoundaryPoints(Range.START_TO_START, b.range));
    const from = card?.me === me ? card.m : null, s = getSelection();
    const pt = from ? [from.range.endContainer, from.range.endOffset] : s.rangeCount && editor.contains(s.focusNode) ? [s.focusNode, s.focusOffset] : null;
    let m = null;
    try { m = pt && list.find((x) => x !== from && x.range.comparePoint(...pt) <= 0); } catch { /* plus bas */ }
    m ||= list.find((x) => x !== from) || list[0];
    closeCard();
    editor.focus({ preventScroll: true });
    caretAt(m.range);
    m.range.startContainer.parentElement?.scrollIntoView?.({ block: 'nearest' });
    openCard(me, m, true);
  };

  editor.addEventListener('input', edited);
  editor.addEventListener('click', (e) => {
    if (e.detail !== 1 || !me.found.length) return;
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed) return;
    const r = s.getRangeAt(0);
    const m = me.found.find((x) => { try { return x.range.comparePoint(r.startContainer, r.startOffset) === 0; } catch { return false; } });
    if (m) openCard(me, m, false); else if (card?.me === me) closeCard();
  });
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'F7' && !e.ctrlKey && !e.metaKey && alive && on()) { e.preventDefault(); me.next(); }
    else if (e.key === 'Escape' && card?.me === me) { e.preventDefault(); e.stopPropagation(); closeCard(); }
  }, true);
  live.add(me);
  if (on()) { native(false); soon(500); }
  return () => { alive = false; clearTimeout(timer); ac?.abort(); if (card?.me === me) closeCard(); live.delete(me); paint(); };
}

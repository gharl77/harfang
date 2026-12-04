// L'assistant (facultatif, voir lib/assistant.js) : résumer une conversation, proposer un brouillon de réponse, par le modèle
// que l'administrateur a choisi. Rien ne part sans un geste : le texte des messages concernés (sans l'historique cité, qui est
// déjà dans la conversation) va alors à ce modèle. Ce qu'il écrit s'affiche à part, en texte, et ne remplace aucun message ;
// un brouillon passe par la rédaction, où on le relit avant de l'envoyer.
import { say } from './acces.js';
import { headersOf } from './jmap.js';
import { bodyOf } from './mailview.js';
import { shapeOf } from './parts.js';
import { plainText } from './plaintext.js';
import { copyText, dialog, fullDate, h, ibtn, icon, lang, prefs, t, toast, who } from './ui.js';

const MOST_ITEMS = 60, MOST_ITEM = 20000, MOST_SAY = 600; // ce que le serveur accepte (voir lib/assistant.js)
const KEEP = 20;                                         // résumés gardés pour la session
// L'historique repris sous une réponse : Gmail, Yahoo, Outlook, Thunderbird.
const QUOTES = 'blockquote[type="cite" i], .gmail_quote, .yahoo_quoted, #divRplyFwdMsg, #divRplyFwdMsg ~ *, .moz-cite-prefix';
const SAID = /^(?:on|le|am|el|il|op)\b.{4,200}(?:wrote|a écrit|schrieb|escribió|ha scritto|schreef)\s*:\s*$/i;

export const assistantOn = (session) => !!session?.assistant && prefs.assistant !== 'off';
// Qui écrit, dit à la personne : Claude, ou le modèle que l'administrateur fait tourner.
export const byWhom = (session) => (session?.assistant?.where === 'claude' ? t('Écrit par Claude (Anthropic).')
  : t('Écrit par « {0} », le modèle choisi par votre administrateur.', session?.assistant?.model || '?'));

// ---------- ce qui part ----------
// Le texte d'un message, sans ses styles. « keep » : avec ce qu'il cite (le premier de la conversation, qui peut transférer ou
// citer ce qu'on n'a pas) ; les suivants citent surtout ce qui précède, qu'on envoie déjà.
export function ownText(e, keep = false) {
  if (shapeOf(e).sealed) return '';
  const doc = new DOMParser().parseFromString(String(bodyOf(e).html || '').slice(0, 600000), 'text/html');
  for (const n of doc.querySelectorAll('style, script, template, noscript, title' + (keep ? '' : ', ' + QUOTES))) n.remove();
  for (const d of doc.querySelectorAll('div.plain')) d.style.whiteSpace = 'pre-wrap'; // un texte simple garde ses lignes
  let text = plainText(doc.body);
  if (!keep) {
    const lines = text.split('\n');
    text = lines.filter((l, i) => !/^\s*>/.test(l) && !(SAID.test(l.trim()) && /^\s*>/.test(lines.slice(i + 1).find((x) => x.trim()) || ''))).join('\n');
  }
  text = text.replace(/[ \t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return text || String(e.preview || '').trim();
}
// Les messages de la conversation, du plus ancien au plus récent, dans ce que le serveur accepte (« most » caractères) : les plus
// récents d'abord ; ceux qui n'y tiennent plus sont comptés (« omitted »). « mine » : ce qu'on a soi-même écrit.
export function itemsOf(emails, { most = 24000, mine = () => false } = {}) {
  const list = [...emails].filter((e) => !e.keywords?.$draft).sort((a, b) => new Date(a.receivedAt) - new Date(b.receivedAt));
  const items = [];
  let room = most, omitted = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    let text = ownText(e, i === 0);
    if (!text) continue;
    if (text.length > MOST_ITEM) text = text.slice(0, MOST_ITEM - 1) + '…';
    if (text.length > room) {
      if (items.length) { omitted = i + 1; break; }
      text = text.slice(0, Math.max(0, room - 1)) + '…';
    }
    room -= text.length;
    const from = e.from?.[0];
    items.unshift({ from: (from ? who(from) : '') + (mine(e) ? ' (me)' : ''), date: fullDate(e.receivedAt), text });
    if (items.length >= MOST_ITEMS) { omitted = i; break; }
  }
  return { items, omitted };
}

// ---------- la demande ----------
// Le texte arrive au fil de l'écriture, une ligne JSON par morceau (« t »), puis « done » ou « error ».
export async function stream(body, { signal, onText }) {
  let r;
  try {
    r = await fetch('/api/assistant', { method: 'POST', headers: { ...headersOf(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch {
    if (signal?.aborted) throw Object.assign(new Error('Annulé'), { aborted: true });
    throw new Error('Connexion au serveur impossible');
  }
  if (!r.ok) {
    const data = await r.json().catch(() => null);
    throw Object.assign(new Error(data?.error || (r.status === 401 || r.status === 412 ? 'Session expirée' : 'Erreur ' + r.status)), { status: r.status });
  }
  const read = r.body.getReader(), dec = new TextDecoder();
  let buf = '', end = null;
  try {
    for (;;) {
      const { value, done } = await read.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        let o = null;
        try { o = line ? JSON.parse(line) : null; } catch { /* une ligne abîmée */ }
        if (typeof o?.t === 'string') onText(o.t);
        else if (o?.error) throw Object.assign(new Error(String(o.error)), { said: true });
        else if (o?.done) end = { cut: !!o.cut };
      }
    }
  } catch (e) {
    if (signal?.aborted) throw Object.assign(new Error('Annulé'), { aborted: true });
    throw e.said ? e : new Error('L’assistant s’est arrêté en chemin');
  }
  if (!end) throw new Error('L’assistant s’est arrêté en chemin');
  return end;
}
// Ce que le modèle met en forme malgré la consigne (du gras, des titres) : du texte simple.
const tidy = (s) => s.replace(/\*\*(?=\S)([^*\n]+?)\*\*/g, '$1').replace(/__(?=\S)([^_\n]+?)__/g, '$1').replace(/^#{1,6}\s+/gm, '');
const bullets = (s) => tidy(s).replace(/^[ \t]*[-*•][ \t]+/gm, '• ');

// ---------- chercher en le disant ----------
// La phrase seule part (avec la date du jour, pour « la semaine dernière ») ; ce qui revient remplit la recherche avancée, qu'on
// relit avant de la lancer. Rend { text, from, to, subject, after, before, attach }, ou lève une erreur qu'on peut montrer.
export async function askSearch(phrase, { signal } = {}) {
  const now = new Date(), two = (n) => String(n).padStart(2, '0'), day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  let text = '';
  await stream({ kind: 'search', lang: lang(), say: String(phrase).trim().slice(0, MOST_SAY), today: `${day} (${fullDate(now)})` }, { signal, onText: (s) => { text += s; } });
  let o = null;
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  try { o = a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : null; } catch { /* plus bas */ }
  if (!o || typeof o !== 'object') throw new Error('L’assistant n’a pas compris cette demande');
  const str = (v) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').trim().slice(0, 200) : ''), date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
  return { text: str(o.text), from: str(o.from), to: str(o.to), subject: str(o.subject), after: date(o.after), before: date(o.before), attach: o.attachment === true };
}

// ---------- le résumé ----------
// Un par conversation, en tête de ses messages ; il reste quand le volet se redessine (voir summaryBox).
const boxes = new Map(); // conversation → { el, text, busy, ac }
export const summaryBox = (key) => boxes.get(key)?.el || null;
// « src » : { emails() — la conversation, session, mine(e), subject, scroller() — le volet où la placer }.
export function summarize(key, src) {
  const old = boxes.get(key);
  if (old?.busy) { old.el.scrollIntoView?.({ block: 'nearest' }); return; }
  const box = { text: '', busy: true, ac: new AbortController() };
  const shown = h('div.assist-text', { translate: 'no' });
  const state = h('p.assist-state', h('span.spin'), h('span', t('L’assistant lit la conversation…')));
  const copyBtn = ibtn('copy', t('Copier le résumé'), () => copyText(bullets(box.text), t('Résumé copié')), { hidden: true });
  const againBtn = ibtn('refresh', t('Refaire le résumé'), () => summarize(key, src), { hidden: true });
  const close = ibtn('x', t('Fermer le résumé'), () => { box.ac.abort(); if (boxes.get(key) === box) boxes.delete(key); el.remove(); });
  const foot = h('p.assist-foot', byWhom(src.session), ' ', t('Il peut se tromper : vérifiez dans les messages.'));
  const el = h('section.assist', { 'aria-label': t('Résumé de la conversation'), 'aria-busy': 'true', 'data-f': 'assist' },
    h('header.assist-head', icon('sparkle', 16), h('strong', t('Résumé')), h('span.assist-acts', copyBtn, againBtn, close)), state, shown, foot);
  box.el = el;
  boxes.delete(key); boxes.set(key, box);
  while (boxes.size > KEEP) { const [k, b] = boxes.entries().next().value; b.ac.abort(); boxes.delete(k); }
  if (old?.el?.isConnected) old.el.replaceWith(el); else src.scroller()?.prepend(el);
  el.scrollIntoView?.({ block: 'nearest' });
  const stop = (msg) => {
    box.busy = false; el.removeAttribute('aria-busy');
    state.hidden = false;
    state.replaceChildren(icon('info', 16), h('span', msg), h('button.linkbtn', { type: 'button', onclick: () => summarize(key, src) }, t('Réessayer')));
    state.classList.add('is-error');
  };
  const { items, omitted } = itemsOf(src.emails(), { most: src.session.assistant.max, mine: src.mine });
  if (!items.length) return stop(t('Ces messages n’ont pas de texte que l’assistant puisse lire.'));
  stream({ kind: 'summary', lang: lang(), items, omitted, subject: src.subject || '', today: fullDate(new Date()) }, {
    signal: box.ac.signal,
    onText: (s) => { box.text += s; state.hidden = true; shown.textContent = bullets(box.text); },
  }).then(({ cut }) => {
    box.busy = false; el.removeAttribute('aria-busy');
    if (!box.text.trim()) return stop(t('L’assistant n’a rien écrit.'));
    copyBtn.hidden = againBtn.hidden = false;
    if (cut) shown.append(h('span.assist-cut', ' ', t('(coupé : trop long)')));
    say(t('Résumé prêt.'), prefs);
  }, (e) => { if (!e.aborted) stop(t(e.message)); });
}

// ---------- le brouillon de réponse ----------
// Une fenêtre : ce qu'on veut répondre (facultatif), puis le brouillon, écrit sous les yeux. « Répondre avec ce texte » le rend ;
// à l'appelant de l'ouvrir dans la rédaction (ou dans la réponse rapide). « emails » : la conversation jusqu'au message auquel
// on répond. « me » : le nom de la personne, pour le ton.
export async function draftReply({ emails, session, mine, me = '', subject = '', start = '' }) {
  const { items, omitted } = itemsOf(emails, { most: session.assistant.max, mine });
  if (!items.length) { toast(t('Ces messages n’ont pas de texte que l’assistant puisse lire.'), { error: true }); return null; }
  let text = '', ac = null, okBtn = null;
  const ask = h('textarea.field.assist-ask', { rows: 2, maxlength: String(MOST_SAY), 'data-f': 'assist-ask', placeholder: t('Par exemple : oui pour jeudi, demander à quelle heure'),
    oninput: () => { if (text) { text = ''; okBtn.textContent = t('Proposer'); again.hidden = true; } } });
  ask.value = String(start || '').slice(0, MOST_SAY);
  const shown = h('div.assist-text', { translate: 'no' });
  const state = h('p.assist-state');
  const again = h('button.linkbtn', { type: 'button', hidden: true, onclick: () => { text = ''; okBtn.form.requestSubmit(); } }, t('Proposer une autre version'));
  const out = h('section.assist.is-draft', { hidden: true, 'aria-label': t('Brouillon proposé') }, state, shown, again);
  async function write() {
    ac = new AbortController();
    let got = '';
    out.hidden = false; again.hidden = true; shown.textContent = '';
    state.className = 'assist-state'; state.hidden = false;
    state.replaceChildren(h('span.spin'), h('span', t('L’assistant écrit…')));
    out.setAttribute('aria-busy', 'true');
    try {
      const { cut } = await stream({ kind: 'reply', lang: lang(), items, omitted, subject, say: ask.value.trim().slice(0, MOST_SAY), me, today: fullDate(new Date()) },
        { signal: ac.signal, onText: (s) => { got += s; state.hidden = true; shown.textContent = tidy(got); } });
      got = tidy(got).trim();
      if (!got) throw new Error('L’assistant n’a rien écrit.');
      text = got; shown.textContent = got;
      state.hidden = !cut;
      if (cut) state.replaceChildren(h('span', t('(coupé : trop long)')));
      okBtn.textContent = t('Répondre avec ce texte'); again.hidden = false;
      say(t('Brouillon prêt.'), prefs);
    } catch (e) {
      if (e.aborted) return;
      text = '';
      state.hidden = false; state.className = 'assist-state is-error';
      state.replaceChildren(icon('info', 16), h('span', t(e.message)));
    } finally { out.removeAttribute('aria-busy'); }
  }
  const done = await dialog({
    title: t('Proposer une réponse'), wide: true, ok: t('Proposer'),
    body: [h('label.stack', h('span', t('Ce que vous voulez répondre (facultatif)')), ask), out,
      h('p.assist-foot', byWhom(session), ' ', t('Le texte de cette conversation lui est envoyé. Relisez le brouillon : il peut se tromper.'))],
    onOpen: (dlg) => { okBtn = dlg.querySelector('.dlg-actions .btn.primary'); dlg.addEventListener('close', () => ac?.abort()); ask.focus(); },
    save: async () => {
      if (text) return true;
      await write();
      return false;
    },
  });
  return done && text ? text : null;
}

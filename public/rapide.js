// Réponse rapide, au bas de la conversation (comme Gmail ou Outlook) : quelques mots, « Envoyer », sans quitter ce qu'on lit.
// Elle passe par la rédaction (voir « quick » dans compose.js) : même signature, même message cité, même « Annuler l'envoi ».
// Ce qui l'empêche de partir (une confirmation, une adresse à corriger, un échec) l'ouvre en grand, le texte déjà écrit.
// « help » (l'assistant, voir assistant.js) : (ce qui est écrit, où mettre le brouillon) → propose une réponse.
import { S, composer } from './app.js';
import { avatar, h, ibtn, icon, prefs, t, who } from './ui.js';
import { px } from './acces.js';

// Ce qui est écrit, par conversation : le volet se redessine souvent (une arrivée, un indicateur), le texte reste.
const kept = new Map();
const low = (a) => String(a?.email || '').trim().toLowerCase();

// La réponse va au plus récent message de la conversation, comme « Répondre ». Rien pour un brouillon, ni sans envoi possible.
export function quickReply(e, key, help = null) {
  if (!e || e.keywords?.$draft || !S.session?.canSubmit || !composer) return null;
  const me = new Set(S.identities.map(low)), fromMe = (e.from || []).some((a) => me.has(low(a)));
  const to = fromMe ? e.to?.[0] : e.replyTo?.[0] || e.from?.[0];
  if (!to?.email) return null;
  const others = new Set([...(e.from || []), ...(e.replyTo || []), ...(e.to || []), ...(e.cc || [])].map(low).filter((a) => a && !me.has(a)));
  const state = kept.get(key) || { text: '', all: prefs.replyAll === 'on', start: 0, end: 0 };
  const keep = () => { if (area.value) kept.set(key, { ...state, text: area.value, start: area.selectionStart, end: area.selectionEnd }); else kept.delete(key); };
  const area = h('textarea.field.quick-text', { rows: 1, 'data-f': 'quick', placeholder: t('Répondre à {0}…', who(to)), 'aria-label': t('Réponse rapide à {0}', who(to)), spellcheck: 'true',
    oninput: () => { keep(); grow(); box.classList.toggle('is-open', !!area.value); },
    onselect: keep, onkeyup: keep,
    onkeydown: (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); go(true); }
      else if (ev.key === 'Escape' && !area.value) { ev.preventDefault(); area.blur(); }
    } });
  area.value = state.text;
  const grow = () => { area.style.height = 'auto'; if (area.value) area.style.height = Math.min(area.scrollHeight + 4, px(320)) + 'px'; };
  const all = others.size > 1 && h('label.quick-all', h('input', { type: 'checkbox', checked: state.all, onchange: (ev) => { state.all = ev.target.checked; keep(); } }), h('span', t('Répondre à tous')));
  const sendBtn = h('button.btn.primary', { type: 'button', onclick: () => go(true) }, icon('send', 16), h('span', t('Envoyer')));
  // Le brouillon de l'assistant prend la place de ce qui était écrit (qui lui a servi de consigne) ; si le volet s'est redessiné
  // entre-temps, il va dans la réponse rapide qui l'a remplacée.
  const put = (text) => {
    const live = area.isConnected ? area : [...document.querySelectorAll('.rd-scroll')].find((x) => x.dataset.row === key)?.querySelector('textarea.quick-text');
    if (!live) return kept.set(key, { ...state, text, start: text.length, end: text.length });
    live.value = text;
    live.dispatchEvent(new Event('input'));
    live.focus(); live.setSelectionRange(text.length, text.length);
  };
  const helpBtn = help && ibtn('sparkle', t('Proposer une réponse…'), () => help(area.value, put), { 'data-f': 'quick-help' });
  const box = h('div.quick', { class: state.text ? 'is-open' : '' },
    avatar(S.identities[0] || { email: S.session.username }),
    h('div.quick-box', area, h('div.quick-acts', sendBtn, all, helpBtn, ibtn('expand', t('Continuer dans la rédaction'), () => go(false), { class: 'quick-more' }))));
  if (state.text) requestAnimationFrame(() => { grow(); if (document.activeElement === area) area.setSelectionRange(state.start, state.end); });
  async function go(send) {
    const text = area.value.replace(/\s+$/, '');
    if (send && !text.trim()) return area.focus();
    // Pendant l'envoi, le texte n'est plus gardé : un volet redessiné entre-temps (une actualisation, l'arrivée de la réponse
    // elle-même) montre une case vide, pas le texte qui part — on ne l'enverra pas deux fois.
    const was = kept.get(key);
    kept.delete(key);
    box.classList.add('is-busy'); area.disabled = sendBtn.disabled = true;
    const mode = all && state.all ? 'replyAll' : 'reply';
    let ok = false;
    try { ok = await composer.open({ mode, email: e, quick: { text, send } }); } finally {
      // Parti, ou dans la rédaction : il n'est plus ici. Sinon (le brouillon ouvert n'a pas pu être enregistré), il reste,
      // dans la case redessinée s'il y en a une.
      if (ok !== false) { area.value = ''; box.classList.remove('is-open'); grow(); }
      else if (area.isConnected) { if (was) kept.set(key, was); else keep(); }
      else put(text);
      box.classList.remove('is-busy'); area.disabled = sendBtn.disabled = false;
    }
  }
  return box;
}

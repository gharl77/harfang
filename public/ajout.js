// L'ajout rapide, en mots simples (voir enmots.js) : un champ, et juste sous lui ce qu'il a compris — le moment, la répétition, le
// lieu, le titre —, qu'on voit avant d'appuyer sur Entrée. « Garder le texte tel quel » : la ligne entière devient le titre, sans
// moment. Échap vide le champ.
import { h, icon, lang, t, toast } from './ui.js';
import { readLine } from './enmots.js';
import { describeRule, upFirst, whenText } from './caltime.js';

let count = 0;
const plainLine = (text) => ({ title: text.trim(), place: '', start: null, end: null, allDay: false, rule: null, said: [] });
// « kind » : « event » ou « task ». « submit(lu) » enregistre et rend vrai si c'est fait : le champ se vide. « more(lu) » : ouvrir le
// formulaire complet, déjà rempli (« Plus de détails… »).
export function quickField({ kind, cls = '', placeholder, label, submit, more = null }) {
  const event = kind === 'event', id = `qa-said-${++count}`;
  const input = h('input.field', { type: 'text', placeholder, 'aria-label': label, maxlength: '1000', autocomplete: 'off', enterkeyhint: 'done', 'aria-describedby': id });
  const said = h('div.qa-said', { id, role: 'status', hidden: true });
  let literal = false, busy = false, r = plainLine('');
  const keep = (e) => e.preventDefault(); // un clic dans l'aperçu laisse le curseur dans le champ
  function read() {
    const text = input.value;
    if (!text.trim()) literal = false;
    r = literal ? plainLine(text) : readLine(text, new Date(), { en: lang() === 'en', task: !event });
    said.hidden = !text.trim();
    if (said.hidden) return void said.replaceChildren();
    const raw = h('button.linkbtn', { type: 'button', onmousedown: keep, onclick: () => { literal = !literal; read(); input.focus(); } }, literal ? t('Lire le moment') : t('Garder le texte tel quel'));
    if (!r.start) {
      said.replaceChildren(h('p.qa-none', icon('info', 14), h('span', literal ? t('Le texte reste tel quel.')
        : event ? t('Aucun moment compris : Entrée ouvre le formulaire. Écrivez par exemple « mardi 14 h 30 », « demain » ou « chaque lundi 9 h ».')
          : t('Sans échéance. Écrivez par exemple « vendredi », « demain 9 h » ou « chaque lundi ».'))), literal ? h('div.qa-acts', raw) : null);
      return;
    }
    const when = upFirst(whenText(event ? r : { start: r.start, end: r.start, allDay: r.allDay }));
    said.replaceChildren(
      h('p.qa-when', icon(event ? 'calendar' : 'clock', 15), h('span', h('b', when), r.rule ? ` · ${upFirst(describeRule(r.rule))}` : '')),
      h('p.qa-what', r.title ? h('span', t('Titre : {0}', r.title)) : h('span.qa-need', t('Ajoutez un titre.')), r.place ? h('span', ` · ${t('Lieu : {0}', r.place)}`) : null),
      h('div.qa-acts', raw, more && h('button.linkbtn', { type: 'button', onmousedown: keep, onclick: () => { const x = r; clear(); more(x); } }, t('Plus de détails…'))));
  }
  const clear = () => { input.value = ''; read(); };
  input.addEventListener('input', read);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); clear(); } });
  const form = h(`form.qa${cls ? '.' + cls : ''}`, { onsubmit: async (e) => {
    e.preventDefault();
    if (busy || !input.value.trim()) return;
    read();
    if (!r.title) return void toast(t('Ajoutez un titre.'), { error: true });
    busy = true; form.classList.add('is-busy');
    let ok = false;
    try { ok = await submit(r); } finally { busy = false; form.classList.remove('is-busy'); }
    if (ok) { clear(); input.focus(); }
  } }, icon('plus', 18), input, said);
  return { el: form, input, focus: () => input.focus() };
}

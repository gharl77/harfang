// Agendas abonnés : s'abonner à une adresse « .ics », et tenir la liste. C'est Harfang (le serveur) qui les lit, de temps en temps.
import { api } from './jmap.js';
import { confirmDialog, dialog, fullDate, h, ibtn, icon, t, toast } from './ui.js';

const COLORS = ['#2f9e8f', '#3b7ddd', '#8a5bd6', '#c2578f', '#d9822b', '#c9a400', '#2f9e5b', '#d8453f'];
const call = (path, method, body) => api('/api/feeds' + path, { method, ...(method === 'DELETE' ? {} : { body: JSON.stringify(body || {}) }) });
const colorField = (value) => {
  let cur = value;
  const box = h('div.swatches', { role: 'radiogroup', 'aria-label': t('Couleur') }), list = COLORS.includes(value) || !value ? COLORS : [value, ...COLORS];
  const paint = () => box.replaceChildren(...list.map((c) => h('button.swatch-btn', { type: 'button', style: `--pc:${c}`, role: 'radio', 'aria-checked': String(c === cur), 'aria-label': t('Couleur {0}', list.indexOf(c) + 1), onclick: () => { cur = c; paint(); } })));
  paint();
  return { el: box, value: () => cur };
};
// S'abonner. Rend vrai si c'est fait.
export async function subscribe(url = '') {
  const addr = h('input.field', { type: 'text', inputmode: 'url', required: true, value: url, placeholder: 'https://…/agenda.ics', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }), name = h('input.field', { type: 'text', maxlength: 80, placeholder: t('Celui que l’agenda se donne') }), color = colorField('');
  const err = h('p.form-error', { role: 'alert' });
  let done = null;
  const save = async () => {
    err.textContent = '';
    try { done = (await call('', 'POST', { url: addr.value, name: name.value, color: color.value() })).feed; return true; } catch (e) { if (e.auth) throw e; err.textContent = t(e.message); return false; }
  };
  await dialog({ title: t('S’abonner à un agenda'), ok: t('S’abonner'), save, onOpen: () => addr.focus(), body: h('div.form-grid',
    h('p.muted', t('Collez l’adresse d’un agenda publié (.ics ou webcal) : jours fériés, école, équipe, ou votre Google Agenda (ses paramètres en donnent une « adresse secrète au format iCal »). Harfang le montre avec les vôtres, sans pouvoir le modifier.')),
    h('label.stack', h('span', t('Adresse')), addr), h('label.stack', h('span', t('Nom (facultatif)')), name), h('div.stack', h('span', t('Couleur')), color.el), err) });
  if (done) toast(done.count > 1 ? t('Abonné à « {0} » : {1} événements', done.name, done.count) : t('Abonné à « {0} »', done.name));
  return !!done;
}
async function settle(feed) {
  const name = h('input.field', { type: 'text', maxlength: 80, required: true, value: feed.name }), color = colorField(feed.color);
  const remind = h('input.check', { type: 'checkbox', checked: !!feed.remind });
  const addr = h('input.field', { type: 'text', value: feed.url, readOnly: true, onfocus: () => addr.select() }), err = h('p.form-error', { role: 'alert' });
  let ok = false;
  await dialog({ title: feed.name, ok: t('Enregistrer'), onOpen: () => name.focus(), save: async () => { err.textContent = ''; try { await call('/' + feed.id, 'PATCH', { name: name.value, color: color.value(), remind: remind.checked }); ok = true; return true; } catch (e) { if (e.auth) throw e; err.textContent = t(e.message); return false; } },
    body: h('div.form-grid', h('label.stack', h('span', t('Nom')), name), h('div.stack', h('span', t('Couleur')), color.el), h('label.stack', h('span', t('Adresse')), addr),
      h('div.stack', h('label.inline', remind, h('span', t('Me rappeler ses événements'))), h('small.muted', t('Ceux que l’agenda prévoit ; sinon, vos rappels habituels (Réglages → Notifications).'))), err) });
  return ok;
}
// La liste des abonnements. « changed » : l'agenda se relit.
export async function feedsDialog(changed) {
  const box = h('div.acct-list', h('p.muted', t('Chargement…')));
  let list = [];
  const load = async () => { try { list = (await api('/api/feeds')).feeds; paint(); } catch (e) { box.replaceChildren(h('p.form-error', t(e.message))); } };
  const act = async (fn) => { try { await fn(); } catch (e) { if (e.auth) return; toast(t(e.message), { error: true }); } await load(); changed(); };
  const paint = () => box.replaceChildren(...(list.length ? list.map((f) => h('div.acct-row', h('i.dot', { style: `--c:${f.color}` }),
    h('div.acct-row-text', h('b', f.name), h('small', new URL(f.url).hostname), f.error ? h('small.warn', t(f.error) + (f.at ? ' ' + t('Contenu du {0}.', fullDate(new Date(f.at).toISOString())) : '')) : h('small', t('Lu le {0}', fullDate(new Date(f.at || Date.now()).toISOString())) + (f.remind ? ' · ' + t('Rappels') : ''))),
    ibtn('refresh', t('Relire « {0} »', f.name), () => act(() => call(`/${f.id}/refresh`, 'POST'))),
    ibtn('settings', t('Régler « {0} »', f.name), async () => { if (await settle(f)) act(async () => {}); }),
    ibtn('trash', t('Se désabonner de « {0} »', f.name), async () => { if (await confirmDialog(t('Se désabonner de « {0} » ?', f.name), t('Il ne paraîtra plus dans votre agenda.'), t('Se désabonner'))) act(() => call('/' + f.id, 'DELETE')); }))) : [h('p.muted', t('Vous n’êtes abonné à aucun agenda.'))]));
  load();
  await dialog({ title: t('Agendas abonnés'), ok: t('Fermer'), cancel: null, wide: true, body: h('div.stackgap', box, h('div.btn-row', h('button.btn', { type: 'button', onclick: async () => { if (await subscribe()) { await load(); changed(); } } }, icon('plus', 16), h('span', t('S’abonner à un agenda…'))))) });
}

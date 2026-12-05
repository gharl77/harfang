// Home Assistant, dans les paramètres (comptes locaux) : un jeton qui ne permet que de lire sa journée — non-lus, événements,
// tâches —, ce qu'il faut copier dans la configuration de Home Assistant, et les expéditeurs à suivre. Voir lib/local.js (/api/maison).
import { api } from './jmap.js';
import { confirmDialog, copyText, fullDate, h, icon, prefs, savePrefs, t, toast, whenShown } from './ui.js';

const ADDRESS = () => location.origin + '/api/maison';
// Ce que Home Assistant lit, une fois la minute : un capteur, avec tout le reste en attributs.
export const homeYaml = (token) => `rest:
  - resource: ${ADDRESS()}
    headers:
      Authorization: "Bearer ${token}"
    scan_interval: 60
    timeout: 30
    sensor:
      - name: "Harfang non lus"
        unique_id: harfang_non_lus
        value_template: "{{ value_json.unread }}"
        unit_of_measurement: "courriels"
        json_attributes:
          - accounts
          - followed_unread
          - latest
          - followed_latest
          - events_today
          - next_event
          - tasks_due
          - tasks_late
          - todos_due
          - nudges
          - updated
      - name: "Harfang courriels suivis"
        unique_id: harfang_suivis
        value_template: "{{ value_json.followed_unread }}"
      - name: "Harfang événements aujourd'hui"
        unique_id: harfang_evenements
        value_template: "{{ value_json.events_today }}"
      - name: "Harfang tâches"
        unique_id: harfang_taches
        value_template: "{{ value_json.tasks_due }}"
`;

export function homeSetting() {
  const fail = (e) => toast(t(e?.message || 'Erreur'), { error: true });
  const box = h('div.stackgap.home-set', h('p.muted', h('span.spin'), ' ', t('Chargement…')));
  const send = (method, body) => api('/api/maison/jeton', { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  // « shown » : un jeton qui vient d'être créé, montré cette fois seulement.
  const paint = async (shown = null) => {
    let st;
    try { st = await api('/api/maison/jeton', { method: 'GET' }); } catch (e) { box.replaceChildren(h('p.muted', t(e.message))); return; }
    const detail = h('input.switch', { type: 'checkbox', role: 'switch', checked: !!st.detail, id: 'set-home-detail', disabled: !st.on,
      onchange: async () => { try { await send('PATCH', { detail: detail.checked }); } catch (e) { detail.checked = !detail.checked; fail(e); } } });
    const create = async () => {
      if (st.on && !(await confirmDialog(t('Remplacer le jeton ?'), t('L’ancien cessera aussitôt de fonctionner : Home Assistant devra recevoir le nouveau.'), t('Remplacer')))) return;
      try { const r = await send('POST', { detail: !!st.detail }); paint(r.token); } catch (e) { fail(e); }
    };
    const remove = async () => {
      if (!(await confirmDialog(t('Retirer le jeton ?'), t('Home Assistant ne pourra plus rien lire.'), t('Retirer')))) return;
      try { await send('DELETE'); paint(); } catch (e) { fail(e); }
    };
    box.replaceChildren(...[
      h('p', st.on ? t('Un jeton est actif, créé le {0}.', fullDate(new Date(st.created).toISOString())) + (st.used ? ' ' + t('Dernière lecture : {0}.', fullDate(new Date(st.used).toISOString())) : ' ' + t('Home Assistant ne l’a pas encore lu.')) : t('Aucun jeton : Home Assistant ne peut rien lire.')),
      shown && h('div.home-token',
        h('p', h('strong', t('Copiez-le maintenant : il ne sera plus montré.'))),
        h('code.home-code', shown),
        h('div.btnrow',
          h('button.btn', { type: 'button', onclick: () => copyText(shown, t('Jeton copié')) }, icon('copy', 16), t('Copier le jeton')),
          h('button.btn', { type: 'button', onclick: () => copyText(homeYaml(shown), t('Configuration copiée')) }, icon('copy', 16), t('Copier la configuration'))),
        h('details', h('summary', t('Voir la configuration')), h('pre.home-yaml', homeYaml(shown)))),
      h('div.btnrow',
        h('button.btn' + (st.on ? '' : '.primary'), { type: 'button', onclick: create }, icon(st.on ? 'refresh' : 'plus', 16), st.on ? t('Remplacer le jeton') : t('Créer un jeton')),
        st.on && h('button.btn', { type: 'button', onclick: remove }, icon('trash', 16), t('Retirer le jeton'))),
      h('div.setting', h('div.setting-text', h('span.setting-name', h('label.setting-label', { for: 'set-home-detail' }, t('Montrer qui écrit, les objets et les titres'))),
        h('small.setting-help', t('Sinon, Home Assistant ne reçoit que des nombres.'))), detail),
    ].filter(Boolean));
  };
  // (La recherche des paramètres construit la section sans la montrer : rien n'est demandé au serveur avant.)
  whenShown(box, () => paint());
  const senders = h('textarea.field', { rows: 3, spellcheck: 'false', autocapitalize: 'none', id: 'set-home-senders', placeholder: t('une adresse ou un domaine par ligne : poste.ca, factures@hydro.ca'), value: prefs.haSenders || '',
    onchange: (e) => { prefs.haSenders = e.target.value.slice(0, 4000); savePrefs(); } });
  return [
    h('p.muted', t('Home Assistant peut afficher vos courriels non lus, les événements et les tâches du jour, ou réagir quand un courriel arrive de quelqu’un que vous suivez (un colis, une facture). Il lit ces nombres à l’adresse {0}, avec un jeton qui ne permet rien d’autre.', ADDRESS())),
    h('p.muted', t('Seuls les comptes à l’écoute comptent : activez « Me prévenir des nouveaux courriels de ce compte quand Harfang est fermé » dans Comptes de courriel.')),
    box,
    h('div.setting.col', h('label.setting-label', { for: 'set-home-senders' }, t('Expéditeurs suivis')),
      h('small.setting-help', t('Leurs courriels non lus sont comptés à part (« followed_unread »), parmi les quarante derniers non lus de chaque boîte de réception.')), senders),
  ];
}

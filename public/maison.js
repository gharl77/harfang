// Home Assistant, dans les paramètres (comptes locaux) : un jeton qui ne permet que de lire sa journée — non-lus, événements,
// tâches —, ce qu'il faut copier dans la configuration de Home Assistant, et les expéditeurs à suivre. Voir lib/local.js (/api/maison).
import { api } from './jmap.js';
import { confirmDialog, copyText, fullDate, h, icon, prefs, savePrefs, t, toast, whenShown } from './ui.js';

// L'adresse de Harfang telle que Home Assistant la joint : celle de la page d'ordinaire, ou une autre choisie (réseau local,
// quand le nom public mène ailleurs pour Home Assistant). Sans chemin ni barre finale.
export const homeBase = (text) => { const v = String(text || '').trim().replace(/\/+$/, ''); return /^https?:\/\/[^\s/?#]+$/i.test(v) ? v : ''; };
const baseOf = () => homeBase(prefs.haBase) || location.origin;
// L'intégration pour Home Assistant (un dépôt à part) : on l'ajoute par le Marketplace, puis par « Ajouter une intégration ».
export const HA_REPO = 'https://github.com/gharl77/harfang-homeassistant';
const HA_ADD = 'https://my.home-assistant.io/redirect/config_flow_start/?domain=harfang';
export const HOLE = 'COLLEZ_ICI_LE_JETON';
// Ce que Home Assistant lit, une fois la minute : un capteur, avec tout le reste en attributs. « file » : 'configuration' (le bloc
// entier, sous « rest: », pour configuration.yaml), ou 'include' (seulement l'élément de la liste, pour un fichier inclus par
// « rest: !include rest.yaml », où chaque élément commence tout à gauche).
export function homeYaml(token, { base = baseOf(), file = 'configuration' } = {}) {
  const item = `- resource: ${base}/api/maison
  headers:
    Authorization: "Bearer ${token || HOLE}"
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
  return file === 'include' ? item : 'rest:\n' + item.replace(/^(?=.)/gm, '  ');
}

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
          h('button.btn', { type: 'button', onclick: () => copyText(homeYaml(shown, { file: where.value }), t('Configuration copiée')) }, icon('copy', 16), t('Copier la configuration')))),
      h('div.btnrow',
        h('button.btn' + (st.on ? '' : '.primary'), { type: 'button', onclick: create }, icon(st.on ? 'refresh' : 'plus', 16), st.on ? t('Remplacer le jeton') : t('Créer un jeton')),
        st.on && h('button.btn', { type: 'button', onclick: remove }, icon('trash', 16), t('Retirer le jeton'))),
      h('div.setting', h('div.setting-text', h('span.setting-name', h('label.setting-label', { for: 'set-home-detail' }, t('Montrer qui écrit, les objets et les titres'))),
        h('small.setting-help', t('Sinon, Home Assistant ne reçoit que des nombres.'))), detail),
    ].filter(Boolean));
    token = shown;
    showYaml();
  };
  // La configuration à coller : l'adresse que Home Assistant joint, et l'endroit où elle va. Le jeton n'y est que juste après
  // sa création ; sinon, une place à remplir.
  let token = null;
  const yaml = h('pre.home-yaml'), hole = h('small.setting-help');
  const showYaml = () => { yaml.textContent = homeYaml(token, { file: where.value }); hole.hidden = !!token; };
  const base = h('input.field', { type: 'url', id: 'set-home-base', spellcheck: 'false', autocapitalize: 'none', placeholder: location.origin, value: prefs.haBase || '',
    onchange: (e) => {
      const v = e.target.value.trim(), ok = !v || homeBase(v);
      e.target.setCustomValidity(ok ? '' : t('Une adresse comme http://192.0.2.20:8780, sans chemin.'));
      if (!ok) { e.target.reportValidity(); return; }
      prefs.haBase = v ? homeBase(v) : ''; e.target.value = prefs.haBase; savePrefs(); showYaml();
    } });
  const where = h('select.field', { id: 'set-home-file', onchange: () => showYaml() },
    h('option', { value: 'configuration' }, t('Dans configuration.yaml')),
    h('option', { value: 'include' }, t('Dans un fichier à part (rest: !include rest.yaml)')));
  const address = h('div.setting.col', h('label.setting-label', { for: 'set-home-base' }, t('Adresse de Harfang pour Home Assistant')),
    h('small.setting-help', t('D’ordinaire, celle de cette page. Si Home Assistant ne la joint pas (une adresse Tailscale, un autre réseau), celle de Harfang sur votre réseau local, avec son port : http://192.0.2.20:8780.')), base);
  // La voie simple : l'intégration, réglée dans Home Assistant avec l'adresse et le jeton.
  const way = h('div.stackgap.home-way',
    h('h3', t('Avec l’intégration Harfang (le plus simple)')),
    h('ol.home-steps',
      h('li', t('Dans Home Assistant, Paramètres → Marketplace, menu ⋮ → Dépôts personnalisés : ajoutez {0}, type Intégration. Téléchargez Harfang, puis redémarrez Home Assistant.', HA_REPO)),
      h('li', t('Créez un jeton ci-dessous et copiez-le.')),
      h('li', t('Dans Home Assistant, Paramètres → Appareils et services → Ajouter une intégration → Harfang : collez l’adresse ci-dessus et le jeton.'))),
    h('div.btnrow',
      h('button.btn', { type: 'button', onclick: () => copyText(baseOf(), t('Adresse copiée')) }, icon('copy', 16), t('Copier l’adresse')),
      h('a.btn', { href: HA_ADD, target: '_blank', rel: 'noopener noreferrer' }, icon('popout', 16), t('Ajouter l’intégration')),
      h('a.linkbtn', { href: HA_REPO, target: '_blank', rel: 'noopener noreferrer' }, t('L’intégration sur GitHub'))));
  // L'autre voie : un capteur REST, écrit en YAML dans la configuration de Home Assistant.
  const setup = h('details.home-yaml-way',
    h('summary', t('Ou par un fichier YAML, sans l’intégration')),
    h('div.stackgap',
      h('div.setting.col', h('label.setting-label', { for: 'set-home-file' }, t('Où coller la configuration')),
        h('small.setting-help', t('Si votre configuration.yaml contient déjà « rest: !include rest.yaml », collez-la dans rest.yaml : elle n’a alors pas de ligne « rest: ».')), where),
      hole, yaml,
      h('div.btnrow', h('button.btn', { type: 'button', onclick: () => copyText(homeYaml(token, { file: where.value }), t('Configuration copiée')) }, icon('copy', 16), t('Copier la configuration')))));
  hole.textContent = t('Remplacez {0} par votre jeton (il commence par hf_).', HOLE);
  showYaml();
  // (La recherche des paramètres construit la section sans la montrer : rien n'est demandé au serveur avant.)
  whenShown(box, () => paint());
  const senders = h('textarea.field', { rows: 3, spellcheck: 'false', autocapitalize: 'none', id: 'set-home-senders', placeholder: t('une adresse ou un domaine par ligne : poste.ca, factures@hydro.ca'), value: prefs.haSenders || '',
    onchange: (e) => { prefs.haSenders = e.target.value.slice(0, 4000); savePrefs(); } });
  return [
    h('p.muted', t('Home Assistant peut afficher vos courriels non lus, les événements et les tâches du jour, ou réagir quand un courriel arrive de quelqu’un que vous suivez (un colis, une facture). Il les lit avec un jeton qui ne permet rien d’autre.')),
    h('p.muted', t('Seuls les comptes à l’écoute comptent : activez « Me prévenir des nouveaux courriels de ce compte quand Harfang est fermé » dans Comptes de courriel.')),
    address,
    way,
    box,
    setup,
    h('div.setting.col', h('label.setting-label', { for: 'set-home-senders' }, t('Expéditeurs suivis')),
      h('small.setting-help', t('Leurs courriels non lus sont comptés à part (« followed_unread »), parmi les quarante derniers non lus de chaque boîte de réception.')), senders),
  ];
}

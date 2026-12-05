// Home Assistant, dans les paramètres (comptes locaux) : un jeton qui ne permet que de lire sa journée — non-lus, événements,
// tâches —, l'adresse à donner à l'intégration Harfang de Home Assistant, et les expéditeurs à suivre. Voir lib/local.js
// (/api/maison) et le dépôt de l'intégration (HA_REPO).
import { api } from './jmap.js';
import { confirmDialog, copyText, fullDate, h, icon, prefs, savePrefs, t, toast, whenShown } from './ui.js';

// L'adresse de Harfang telle que Home Assistant la joint : celle de la page d'ordinaire, ou une autre choisie (réseau local,
// quand le nom public mène ailleurs pour Home Assistant). Sans chemin ni barre finale.
export const homeBase = (text) => { const v = String(text || '').trim().replace(/\/+$/, ''); return /^https?:\/\/[^\s/?#]+$/i.test(v) ? v : ''; };
const baseOf = () => homeBase(prefs.haBase) || location.origin;
// L'intégration pour Home Assistant (un dépôt à part) : on l'ajoute par le Marketplace, puis par « Ajouter une intégration ».
export const HA_REPO = 'https://github.com/gharl77/harfang-homeassistant';
const HA_ADD = 'https://my.home-assistant.io/redirect/config_flow_start/?domain=harfang';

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
        h('div.btnrow', h('button.btn', { type: 'button', onclick: () => copyText(shown, t('Jeton copié')) }, icon('copy', 16), t('Copier le jeton')))),
      h('div.btnrow',
        h('button.btn' + (st.on ? '' : '.primary'), { type: 'button', onclick: create }, icon(st.on ? 'refresh' : 'plus', 16), st.on ? t('Remplacer le jeton') : t('Créer un jeton')),
        st.on && h('button.btn', { type: 'button', onclick: remove }, icon('trash', 16), t('Retirer le jeton'))),
      h('div.setting', h('div.setting-text', h('span.setting-name', h('label.setting-label', { for: 'set-home-detail' }, t('Montrer qui écrit, les objets et les titres'))),
        h('small.setting-help', t('Sinon, Home Assistant ne reçoit que des nombres.'))), detail),
    ].filter(Boolean));
  };
  // L'adresse que l'intégration lit (elle se copie, pour la coller dans Home Assistant).
  const base = h('input.field', { type: 'url', id: 'set-home-base', spellcheck: 'false', autocapitalize: 'none', placeholder: location.origin, value: prefs.haBase || '',
    onchange: (e) => {
      const v = e.target.value.trim(), ok = !v || homeBase(v);
      e.target.setCustomValidity(ok ? '' : t('Une adresse comme http://192.0.2.20:8780, sans chemin.'));
      if (!ok) { e.target.reportValidity(); return; }
      prefs.haBase = v ? homeBase(v) : ''; e.target.value = prefs.haBase; savePrefs();
    } });
  const address = h('div.setting.col', h('label.setting-label', { for: 'set-home-base' }, t('Adresse de Harfang pour Home Assistant')),
    h('small.setting-help', t('D’ordinaire, celle de cette page. Si Home Assistant ne la joint pas (une adresse Tailscale, un autre réseau), celle de Harfang sur votre réseau local, avec son port : http://192.0.2.20:8780.')), base,
    h('div.btnrow', h('button.btn', { type: 'button', onclick: () => copyText(baseOf(), t('Adresse copiée')) }, icon('copy', 16), t('Copier l’adresse'))));
  // Les étapes : l'intégration, réglée dans Home Assistant avec l'adresse et le jeton.
  const way = h('div.stackgap.home-way',
    h('ol.home-steps',
      h('li', t('Dans Home Assistant, Paramètres → Marketplace, menu ⋮ → Dépôts personnalisés : ajoutez {0}, type Intégration. Téléchargez Harfang, puis redémarrez Home Assistant.', HA_REPO)),
      h('li', t('Ci-dessous, créez un jeton et copiez-le, avec l’adresse de Harfang.')),
      h('li', t('Dans Home Assistant, Paramètres → Appareils et services → Ajouter une intégration → Harfang : collez l’adresse et le jeton.'))),
    h('div.btnrow',
      h('a.btn', { href: HA_ADD, target: '_blank', rel: 'noopener noreferrer' }, icon('popout', 16), t('Ajouter l’intégration')),
      h('a.linkbtn', { href: HA_REPO, target: '_blank', rel: 'noopener noreferrer' }, t('L’intégration sur GitHub'))));
  // (La recherche des paramètres construit la section sans la montrer : rien n'est demandé au serveur avant.)
  whenShown(box, () => paint());
  const senders = h('textarea.field', { rows: 3, spellcheck: 'false', autocapitalize: 'none', id: 'set-home-senders', placeholder: t('une adresse ou un domaine par ligne : poste.ca, factures@hydro.ca'), value: prefs.haSenders || '',
    onchange: (e) => { prefs.haSenders = e.target.value.slice(0, 4000); savePrefs(); } });
  return [
    h('p.muted', t('Avec l’intégration Harfang, Home Assistant affiche vos courriels non lus, les événements et les tâches du jour, ou réagit quand un courriel arrive de quelqu’un que vous suivez (un colis, une facture). Il les lit avec un jeton qui ne permet rien d’autre.')),
    h('p.muted', t('Seuls les comptes à l’écoute comptent : activez « Me prévenir des nouveaux courriels de ce compte quand Harfang est fermé » dans Comptes de courriel.')),
    way,
    address,
    box,
    h('div.setting.col', h('label.setting-label', { for: 'set-home-senders' }, t('Expéditeurs suivis')),
      h('small.setting-help', t('Leurs courriels non lus sont comptés à part (capteur « Non lus des expéditeurs suivis »), parmi les quarante derniers non lus de chaque boîte de réception.')), senders),
  ];
}

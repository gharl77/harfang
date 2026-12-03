// Les appareils où vous êtes connecté à Harfang : chacun se déconnecte d'ici, un téléphone perdu ou un ordinateur prêté par
// exemple. Le serveur n'en garde ni adresse IP ni nom (voir lib/appareils.js).
import { api } from './jmap.js';
import { deviceLabel } from './cles.js';
import { currentEndpoint } from './push.js';
import { confirmDialog, fullDate, h, icon, shortDate, t, toast, whenShown } from './ui.js';

export function devicesSetting() {
  const box = h('div.setting.col', { id: 'appareils' });
  const head = h('span.setting-label', t('Appareils connectés'), h('small', t('Les appareils et navigateurs où Harfang est ouvert à votre nom. Déconnectez ce que vous ne reconnaissez pas : un téléphone perdu, un ordinateur prêté.')));
  let busy = false;
  // Un bouton qui attend la fin de son action ; une erreur se dit, et la liste est relue.
  const act = (label, fn) => h('button.btn', { type: 'button', onclick: async (e) => {
    if (busy) return;
    busy = true; e.currentTarget.disabled = true;
    try { await fn(); } catch (ex) { toast(t(ex.message), { error: true, timeout: 12000 }); }
    busy = false;
    await load();
  } }, label);
  const iso = (ms) => new Date(ms).toISOString();
  const name = (d) => d.label || t('Appareil inconnu');
  const row = (d) => h('div.acct-row',
    h('span.pastille', { style: '--pc:#b4b2a9', 'aria-hidden': 'true' }, icon(/iPhone|iPad|Android/.test(d.label) ? 'phone' : 'laptop', 16)),
    h('span.acct-row-text', h('b', name(d), d.here ? h('span.muted', ' · ' + t('cet appareil')) : null),
      h('small', { title: [t('connecté : {0}', fullDate(iso(d.created))), t('dernière activité : {0}', fullDate(iso(d.seen)))].join('\n') },
        [t('connecté : {0}', shortDate(iso(d.created))), d.here ? t('en ce moment') : t('dernière activité : {0}', shortDate(iso(d.seen)))].join(' · '))),
    d.here ? null : act(t('Déconnecter'), async () => {
      if (!(await confirmDialog(t('Déconnecter « {0} » ?', name(d)), t('Harfang s’y ferme : il faudra s’y reconnecter pour l’ouvrir de nouveau.'), t('Déconnecter')))) return;
      await api('/api/appareils/fermer', { method: 'POST', body: JSON.stringify({ id: d.id }) });
      toast(t('Appareil déconnecté'));
    }));
  const load = async () => {
    try {
      const { devices } = await api('/api/appareils?ici=' + encodeURIComponent(deviceLabel()));
      box.replaceChildren(head, h('div.acct-list', devices.map(row)),
        // Aussi pour les sessions absentes de la liste (ouvertes avant qu'elle existe).
        h('div', act(t('Déconnecter mes autres appareils'), async () => {
          if (!(await confirmDialog(t('Déconnecter tous vos autres appareils ?'), t('Harfang se ferme partout ailleurs, même sur les appareils absents de la liste ; celui-ci reste connecté.'), t('Déconnecter')))) return;
          await api('/api/appareils/fermer-autres', { method: 'POST', body: JSON.stringify({ endpoint: await currentEndpoint() }) });
          toast(t('Vos autres appareils sont déconnectés'));
        })));
    } catch (e) { box.replaceChildren(head, h('p.form-error', t(e.message))); }
  };
  box.replaceChildren(head, h('p.muted', t('Chargement…')));
  whenShown(box, load);
  return box;
}

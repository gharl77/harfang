// Panneau des réglages, organisé par sections comme dans Outlook et Gmail.
import { h, icon, ibtn, t, toast, dialog, prefs, savePrefs, fmtSize, signatureFor } from './ui.js';
import { jmap, has, CAP } from './jmap.js';
import { sanitize } from './mailview.js';
import { rulesAvailable, loadRules, rules, addSender, removeSender, removeMove, isDomain } from './rules.js';

export function openSettings(ctx) {
  const fail = (e) => toast(t(e?.message || 'Erreur'), { error: true });
  const field = (label, control, help) => h('label.setting', h('span.setting-label', label, help && h('small', help)), control);
  const select = (key, options, after) => h('select.field', { onchange: (e) => { prefs[key] = e.target.value; savePrefs(); ctx.refresh(); after?.(); } },
    options.map(([v, l]) => h('option', { value: v, selected: prefs[key] === v }, l)));
  const pane = h('div.set-pane');

  const sections = {
    look: [t('Apparence'), 'image', () => [
      field(t('Thème'), select('theme', [['auto', t('Selon le système')], ['light', t('Clair')], ['dark', t('Sombre')]])),
      field(t('Densité de la liste'), select('density', [['roomy', t('Aérée')], ['cozy', t('Confortable')], ['compact', t('Compacte')]])),
      field(t('Langue'), select('lang', [['', t('Selon le navigateur')], ['fr', 'Français'], ['en', 'English']], () => location.reload())),
      h('p.muted.about', `Harfang ${ctx.session.version} · ${ctx.session.username}`),
    ]],
    list: [t('Liste des messages'), 'list', () => {
      const QUICK = [['archive', t('Archiver')], ['trash', t('Supprimer')], ['read', t('Lu / non lu')], ['flag', t('Indicateur')], ['pin', t('Épingler')], ['junk', t('Indésirable')]];
      return [
        field(t('Aperçu du texte'), select('preview', [['0', t('Aucun')], ['1', t('1 ligne')], ['2', t('2 lignes')]])),
        field(t('Photo ou initiales de l’expéditeur'), select('avatars', [['on', t('Afficher')], ['off', t('Masquer')]])),
        field(t('Regrouper par conversation'), select('threads', [['on', t('Oui')], ['off', t('Non, un message par ligne')]], ctx.reload)),
        field(t('Trier par'), select('sort', [['date', t('Date')], ['from', t('Expéditeur')], ['subject', t('Objet')], ['size', t('Taille')]], ctx.reload)),
        h('div.setting.col', h('span.setting-label', t('Actions rapides au survol'), h('small', t('Les boutons qui apparaissent sur une ligne de la liste.'))),
          h('div.checks', QUICK.map(([key, label]) => h('label.inline', h('input.check', { type: 'checkbox', checked: prefs.quick.includes(key),
            onchange: (e) => { prefs.quick = QUICK.map((q) => q[0]).filter((k) => (k === key ? e.target.checked : prefs.quick.includes(k))); savePrefs(); ctx.refresh(); } }), h('span', label))))),
      ];
    }],
    read: [t('Lecture'), 'mailOpen', () => {
      const notify = h('input.switch', { type: 'checkbox', role: 'switch', checked: prefs.notify && globalThis.Notification?.permission === 'granted', disabled: !globalThis.Notification,
        onchange: async () => {
          if (notify.checked && Notification.permission !== 'granted') notify.checked = (await Notification.requestPermission()) === 'granted';
          prefs.notify = notify.checked; savePrefs();
        } });
      return [
        field(t('Volet de lecture'), select('pane', [['right', t('À droite')], ['bottom', t('En bas')], ['off', t('Masqué (plein écran à l’ouverture)')]])),
        field(t('Ordre dans une conversation'), select('convOrder', [['newest', t('Le plus récent en haut')], ['oldest', t('Le plus récent en bas')]], ctx.reload)),
        field(t('Marquer comme lu'), select('markRead', [['now', t('Dès l’ouverture')], ['delay', t('Après 3 secondes')], ['never', t('Jamais automatiquement')]])),
        field(t('Après une suppression ou un déplacement'), select('afterDelete', [['next', t('Ouvrir le message suivant')], ['prev', t('Ouvrir le message précédent')], ['list', t('Revenir à la liste')]])),
        field(t('Images externes'), select('images', [['ask', t('Demander avant d’afficher')], ['always', t('Toujours afficher')]]),
          t('Les images externes peuvent indiquer à l’expéditeur que vous avez ouvert son message.')),
        field(t('Notifications de nouveaux courriels'), notify, t('Quand la fenêtre est en arrière-plan.')),
      ];
    }],
    write: [t('Rédaction'), 'compose', () => {
      const sigs = ctx.identities.map((idn) => {
        const key = idn.id || '*';
        const ed = h('div.field.sig-edit', { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Signature pour {0}', idn.email), html: signatureFor(idn.id),
          oninput: () => { prefs.signatures[key] = sanitize(ed.innerHTML); savePrefs(); },
          onkeydown: (e) => { if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()]); } } });
        return h('div.setting.col', h('span.setting-label', ctx.identities.length > 1 ? t('Signature pour {0}', idn.email) : t('Signature'),
          h('small', t('Ajoutée à vos nouveaux messages et à vos réponses. Ctrl+G, I ou S pour la mise en forme.'))), ed);
      });
      const tplList = h('div.items');
      const paintTpl = () => tplList.replaceChildren(...(prefs.templates.length ? prefs.templates.map((tp) => h('div.item', icon('template', 16), h('span.item-name', tp.name),
        ibtn('trash', t('Supprimer « {0} »', tp.name), () => { prefs.templates = prefs.templates.filter((x) => x !== tp); savePrefs(); paintTpl(); }))) : [h('p.muted', t('Aucun modèle. Rédigez un message, puis choisissez « Modèles → Enregistrer comme modèle ».'))]));
      paintTpl();
      return [
        field(t('Police'), select('font', [['system', t('Système')], ['arial', 'Arial'], ['georgia', 'Georgia'], ['verdana', 'Verdana'], ['times', 'Times New Roman'], ['courier', 'Courier New']])),
        field(t('Taille du texte'), select('fontSize', [['10', '10 pt'], ['11', '11 pt'], ['12', '12 pt'], ['14', '14 pt']])),
        field(t('Annuler l’envoi'), select('undoSend', [['0', t('Désactivé')], ['5', t('5 secondes')], ['10', t('10 secondes')], ['20', t('20 secondes')], ['30', t('30 secondes')]]),
          t('Délai pendant lequel vous pouvez rattraper un message. Gardez la page ouverte jusqu’à l’envoi.')),
        field(t('Réponse par défaut'), select('replyAll', [['off', t('Répondre')], ['on', t('Répondre à tous')]]), t('S’applique à la touche R.')),
        ...sigs,
        h('div.setting.col', h('span.setting-label', t('Modèles de réponses')), tplList),
      ];
    }],
    junk: [t('Indésirables'), 'shield', () => senders()],
    rules: [t('Règles'), 'move', () => moveRules()],
    cats: [t('Catégories'), 'tag', () => [
      h('p.muted', t('Donnez un nom à chaque couleur. Les catégories s’appliquent depuis le clic droit ou le bouton « Catégoriser ».')),
      ...ctx.CATS.map(([key, def, color]) => h('label.setting', h('span.setting-label.inline', h('i.dot', { style: `--c:${color}` }), t(def)),
        h('input.field', { type: 'text', value: prefs.catNames[key] || '', placeholder: t(def), maxlength: '30',
          oninput: (e) => { const v = e.target.value.trim(); if (v) prefs.catNames[key] = v; else delete prefs.catNames[key]; savePrefs(); ctx.refresh(); } }))),
    ]],
    account: [t('Compte'), 'users', () => account()],
  };

  // ----- expéditeurs bloqués et approuvés -----
  function unavailable() { return [h('p.muted', t('Votre serveur n’annonce pas la gestion des règles (Sieve) : cette section n’est pas disponible.'))]; }
  function senders() {
    if (!rulesAvailable()) return unavailable();
    const box = h('div.stack-lg', h('p.muted', t('Chargement…')));
    const block = (kind, title, help) => {
      const input = h('input.field', { type: 'text', placeholder: t('adresse@exemple.com ou @domaine.com'), autocapitalize: 'none', spellcheck: 'false' });
      const add = async () => {
        const v = input.value.trim().toLowerCase();
        if (!/^(@[\w.-]+\.\w+|[^\s@]+@[\w.-]+\.\w+)$/.test(v)) return toast(t('Entrez une adresse ou un domaine précédé de @.'), { error: true });
        try { if (await addSender(kind, v)) { input.value = ''; paint(); ctx.refresh(); } } catch (e) { fail(e); }
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      const list = rules()[kind];
      return h('div.setting.col', h('span.setting-label', title, h('small', help)),
        h('div.add-row', input, h('button.btn', { type: 'button', onclick: add }, t('Ajouter'))),
        h('div.items', list.length ? list.map((a) => h('div.item', icon(isDomain(a) ? 'users' : 'mail', 16), h('span.item-name', a),
          ibtn('x', t('Retirer {0}', a), async () => { try { if (await removeSender(kind, a)) { paint(); ctx.refresh(); } } catch (e) { fail(e); } }))) : h('p.muted', t('Liste vide.'))));
    };
    const paint = () => box.replaceChildren(
      block('blocked', t('Expéditeurs bloqués'), t('Leurs messages vont directement dans le courrier indésirable.')),
      block('safe', t('Expéditeurs approuvés'), t('Leurs messages restent dans la boîte de réception et leurs images s’affichent toujours.')));
    loadRules().then(paint).catch((e) => box.replaceChildren(h('p.form-error', t(e.message))));
    return [box];
  }
  function moveRules() {
    if (!rulesAvailable()) return unavailable();
    const box = h('div.stack-lg', h('p.muted', t('Chargement…')));
    const paint = () => {
      const list = rules().moves;
      box.replaceChildren(
        h('p.muted', t('Pour créer une règle, ouvrez un message, puis « … → Toujours déplacer les messages de… ».')),
        h('div.items', list.length ? list.map((m) => h('div.item', icon('move', 16),
          h('span.item-name', t('Les messages de {0} vont dans « {1} »', m.from, ctx.box(m.boxId) ? ctx.boxName(ctx.box(m.boxId)) : t('(dossier supprimé)'))),
          ibtn('trash', t('Supprimer cette règle'), async () => { try { if (await removeMove(m.from)) paint(); } catch (e) { fail(e); } }))) : h('p.muted', t('Aucune règle.'))));
    };
    loadRules().then(paint).catch((e) => box.replaceChildren(h('p.form-error', t(e.message))));
    return [box];
  }

  // ----- compte : espace utilisé, réponse automatique -----
  function account() {
    const out = [h('p.muted.about', `${ctx.identities.map((i) => i.email).join(', ') || ctx.session.username}`)];
    if (has(CAP.quota)) {
      const box = h('div.setting.col', h('span.setting-label', t('Espace utilisé')), h('p.muted', t('Chargement…')));
      out.push(box);
      jmap([['Quota/get', { accountId: ctx.session.accountId, ids: null }, 'q']], [CAP.quota]).then((r) => {
        const q = r.q.list.find((x) => x.resourceType === 'octets');
        if (!q) return box.lastChild.replaceWith(h('p.muted', t('Aucune limite définie.')));
        const max = q.hardLimit || q.limit || q.softLimit || 0;
        box.lastChild.replaceWith(h('div', max ? h('progress.quota', { value: q.used, max }) : null,
          h('p.muted', max ? t('{0} utilisés sur {1}', fmtSize(q.used), fmtSize(max)) : t('{0} utilisés', fmtSize(q.used)))));
      }).catch(() => box.remove());
    }
    if (has(CAP.vacation)) {
      const on = h('input.switch', { type: 'checkbox', role: 'switch' });
      const subject = h('input.field', { type: 'text', placeholder: t('Absent du bureau'), maxlength: '200' });
      const text = h('textarea.field', { rows: 5, placeholder: t('Votre message d’absence') });
      const from = h('input.field', { type: 'date' }), to = h('input.field', { type: 'date' });
      const save = h('button.btn.primary', { type: 'button', disabled: true, onclick: async () => {
        save.disabled = true;
        try {
          await jmap([['VacationResponse/set', { accountId: ctx.session.accountId, update: { singleton: { isEnabled: on.checked, subject: subject.value.trim() || null, textBody: text.value || null,
            fromDate: from.value ? from.value + 'T00:00:00Z' : null, toDate: to.value ? to.value + 'T23:59:59Z' : null } } }, 'v']], [CAP.vacation]);
          toast(on.checked ? t('Réponse automatique activée') : t('Réponse automatique désactivée'));
        } catch (e) { fail(e); }
        save.disabled = false;
      } }, t('Enregistrer'));
      out.push(h('div.setting.col', h('span.setting-label', t('Réponse automatique d’absence'), h('small', t('Envoyée une fois à chaque personne qui vous écrit pendant la période.'))),
        h('label.inline', on, h('span', t('Activer la réponse automatique'))),
        h('div.two', h('label.stack', h('span', t('Du')), from), h('label.stack', h('span', t('Au')), to)),
        subject, text, h('div', save)));
      jmap([['VacationResponse/get', { accountId: ctx.session.accountId, ids: ['singleton'] }, 'v']], [CAP.vacation]).then((r) => {
        const v = r.v.list[0] || {};
        on.checked = !!v.isEnabled; subject.value = v.subject || ''; text.value = v.textBody || '';
        from.value = (v.fromDate || '').slice(0, 10); to.value = (v.toDate || '').slice(0, 10);
        save.disabled = false;
      }).catch(fail);
    }
    return out;
  }

  let current = ctx.section && sections[ctx.section] ? ctx.section : 'look';
  const nav = h('div.set-nav', { role: 'tablist', 'aria-orientation': 'vertical' });
  const show = (key) => {
    current = key;
    nav.replaceChildren(...Object.entries(sections).map(([k, [label, ic]]) => h('button.set-tab', { type: 'button', role: 'tab', 'aria-selected': String(k === key), onclick: () => show(k) }, icon(ic, 16), h('span', label))));
    pane.replaceChildren(h('h3', sections[key][0]), ...sections[key][2]());
    pane.scrollTop = 0;
  };
  show(current);
  return dialog({ title: t('Paramètres'), ok: t('Fermer'), cancel: null, wide: true, body: h('div.settings2', nav, pane) });
}

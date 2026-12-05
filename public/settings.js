// Panneau des réglages, organisé par sections comme dans Outlook et Gmail.
import { h, icon, ibtn, t, toast, dialog, confirmDialog, copyText, prefs, prefsRoom, savePrefs, flushPrefs, onPrefsSync, deviceOnly, whenShown, markSaved, fmtSize, fullDate, signatureFor, lang } from './ui.js';
import { richTools } from './richtext.js';
import { applyChoices, pushSupported, enablePush, disablePush, pushStatus, sampleNotice, testNotification, reportPush } from './push.js';
import { jmap, has, CAP, diag, debugOn, setDebug } from './jmap.js';
import { sanitize } from './mailview.js';
import { imageHouse } from './alerts.js';
import { FULL, acceptImages } from './images.js';
import { watchPaste } from './paste.js';
import { addSender, deleteRule, isDomain, loadRules, newId, ownRules, removeSender, rules, rulesAvailable, saveRule, shiftRule } from './rules.js';
import { awayKind, readAway, writeAway } from './absence.js';
import { applyRule } from './applyrule.js';
import { KEPT_INBOX, lastingSession, offlineAble, offlineState, onKept, setOffline, stock, stocking, stockTrouble } from './horsligne.js';
import { waitingDialog } from './attente.js';
import { netDown } from './net.js';
import { forgetIgnored, ignoredHere } from './ignore.js';
import { stepsSetting } from './etapes.js';
import { keysSetting } from './cles.js';
import { devicesSetting } from './appareils.js';
import { newerLine } from './nouvelle.js';
import { MORNINGS } from './matin.js';
import { newsFor, newsHooks, showNews } from './nouveautes.js';
import { makeSub, subRule, tagOf } from './sousadresse.js';
import { SIZES, px } from './acces.js';
import { langName, languagesNow } from './traduction.js';
import { baseLang } from './langue.js';
import { dropLink, linkUrl, readLinks } from './gros.js';
import { tidyList } from './menage.js';
import { WORDS_MAX, spellWords, spellable } from './correcteur.js';

// Les sections des paramètres, pour la palette de commandes (Ctrl+K) : les mêmes que dans la fenêtre, et à la même condition.
export function settingsTabs(ctx) {
  return [['look', t('Apparence'), 'image'], ['access', t('Accessibilité'), 'access'], ['list', t('Liste des messages'), 'list'], ['notif', t('Notifications'), 'bell'], ['read', t('Lecture'), 'mailOpen'], ['write', t('Rédaction'), 'compose'],
    !ctx.session.viewing && ctx.session.offline && ['offline', t('Hors ligne'), 'cloudOff'], !ctx.session.viewing && rulesAvailable() && ['junk', t('Indésirables'), 'shield'],
    !ctx.session.viewing && ['rules', t('Règles'), 'move'],
    !ctx.noKeywords && ['cats', t('Catégories'), 'tag'], ['account', ctx.extraSections ? t('Ce compte de courriel') : t('Compte'), 'users'],
    ...Object.entries(ctx.extraSections || {}).map(([key, [label, ic]]) => [key, label, ic]), ['about', t('À propos'), 'info']].filter(Boolean);
}

export function openSettings(ctx) {
  const fail = (e) => toast(t(e?.message || 'Erreur'), { error: true });
  let seq = 0;
  const uid = (p) => `set-${p}${++seq}`;
  // Un réglage : un nom court, sa commande, et l'aide à part, que le lecteur d'écran lit après le nom (aria-describedby).
  // « Cet appareil seulement » : ce réglage ne suit pas la personne sur ses autres appareils (voir deviceOnly).
  const field = (label, control, help) => {
    const key = control.dataset?.pref, here = key && deviceOnly(key) && h('span.here', { id: uid('d') }, t('Cet appareil seulement'));
    const tip = help && h('small.setting-help', { id: uid('h') }, help);
    // Un bouton garde son propre nom ; l'étiquette le décrit.
    const own = !/^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName), name = own ? h('span.setting-label', { id: uid('n') }, label) : h('label.setting-label', { for: control.id ||= uid('c') }, label);
    const said = [control.getAttribute('aria-describedby'), own && name.id, here?.id, tip?.id].filter(Boolean).join(' ');
    if (said) control.setAttribute('aria-describedby', said);
    return h('div.setting', h('div.setting-text', h('span.setting-name', name, here), tip), control);
  };
  const select = (key, options, after) => h('select.field', { 'data-pref': key, onchange: (e) => { prefs[key] = e.target.value; savePrefs(); ctx.refresh(); after?.(); } },
    options.map(([v, l]) => h('option', { value: v, selected: prefs[key] === v }, l)));
  // Deux états : un interrupteur, qui s'applique aussitôt. « on » et « off » : les valeurs gardées.
  const toggle = (key, after, on = 'on', off = 'off') => h('input.switch', { type: 'checkbox', role: 'switch', 'data-pref': key, checked: prefs[key] === on,
    onchange: (e) => { prefs[key] = e.target.checked ? on : off; savePrefs(); ctx.refresh(); after?.(e.target); } });

  const sections = {
    look: [t('Apparence'), 'image', () => {
      // Changer de langue recharge Harfang : seulement quand on le demande, pas au simple choix dans la liste.
      const was = prefs.lang;
      const apply = h('div.set-apply', { hidden: true }, h('span', t('Harfang se recharge pour changer de langue.')),
        h('button.btn.primary', { type: 'button', onclick: () => {
          prefs.lang = pick.value; savePrefs();
          Promise.race([flushPrefs(true), new Promise((r) => setTimeout(r, 1500))]).finally(() => location.reload());
        } }, t('Recharger maintenant')));
      const pick = h('select.field', { 'data-pref': 'lang', onchange: () => { apply.hidden = pick.value === was; } },
        [['', t('Selon le navigateur')], ['fr', 'Français'], ['en', 'English']].map(([v, l]) => h('option', { value: v, selected: was === v, lang: v || null }, l)));
      return [
        field(t('Style'), select('theme', [['dark', t('BD nocturne (sombre)')], ['light', t('Ligne claire (clair)')], ['auto', t('Selon le système')]])),
        field(t('Disposition'), select('skin', [['planche', t('La planche')], ['fil', t('Le fil')], ['kiosque', t('Le kiosque')]]),
          t('La planche : la liste et le message côte à côte. Le fil : une seule colonne, les messages en bulles, chacun s’ouvre à sa place. Le kiosque : les messages en cartes, le message ouvert à côté. Toutes les fonctions restent les mêmes.')),
        field(t('Densité de la liste'), select('density', [['roomy', t('Aérée')], ['cozy', t('Confortable')], ['compact', t('Compacte')]])),
        field(t('Langue'), pick), apply,
        field(t('Raccourcis clavier à une touche'), toggle('keys'), [t('Par exemple R pour répondre. Les flèches et Échap restent actifs.'),
          ctx.shortcuts && [' ', h('button.linkbtn.inline-link', { type: 'button', onclick: () => ctx.shortcuts() }, t('Voir les raccourcis'))]]),
        h('p.muted.set-note', t('« Cet appareil seulement » : le réglage reste sur cet appareil. Les autres vous suivent d’un appareil à l’autre.')),
      ];
    }],
    // Voir acces.js. Les courriels reçus n'en changent pas : ils grandissent seulement avec le reste.
    access: [t('Accessibilité'), 'access', () => [
      field(t('Taille du texte'), select('textSize', SIZES.map((v) => [v, v === '100' ? t('{0} % (normale)', v) : t('{0} %', v)])),
        t('Agrandit toute l’interface et les messages, comme le zoom du navigateur. Une fenêtre trop étroite prend alors la disposition du téléphone ; sur un téléphone, la taille s’arrête là où tout tient encore.')),
      field(t('Police de l’interface'), select('uiFont', [['style', t('Celle du style (lettrage de bande dessinée)')], ['legible', t('Plus lisible (celle de l’appareil)')], ['dyslexia', t('Pour la dyslexie')]]),
        t('Pour la dyslexie : OpenDyslexic si elle est installée sur l’appareil, sinon Comic Neue, avec plus d’espace entre les lettres, les mots et les lignes, sans capitales ni italiques imposées. Les courriels reçus gardent leur police.')),
      field(t('Mouvement'), select('motion', [['auto', t('Selon le système')], ['reduce', t('Réduit : sans animations')]])),
      field(t('Contraste'), select('contrast', [['auto', t('Selon le système')], ['more', t('Élevé')]]), t('Texte secondaire, bordures et contours plus francs ; liens soulignés.')),
      field(t('Annoncer les nouveaux messages et les résultats d’une recherche'), toggle('announce'),
        t('Pour un lecteur d’écran : ce qui arrive dans la liste ouverte, et le nombre de résultats d’une recherche, sont dits sans rien montrer.')),
    ]],
    list: [t('Liste des messages'), 'list', () => {
      const QUICK = [['archive', t('Archiver')], ['trash', t('Supprimer')], ['read', t('Lu / non lu')], ['flag', t('Indicateur')], ['todo', t('À faire')], ['pin', t('Épingler')], ['junk', t('Indésirable')]];
      // Ce que fait une ligne qu'on balaie, dans chaque sens (voir swipeFor dans app.js).
      const SWIPES = [['archive', t('Archiver')], ['trash', t('Supprimer')], ['read', t('Marquer comme lu ou non lu')], ['flag', t('Ajouter ou retirer l’indicateur')], ['move', t('Déplacer vers…')],
        !ctx.noKeywords && ['snooze', t('Reporter…')], !ctx.noKeywords && ['todo', t('À faire…')], !ctx.noKeywords && ['pin', t('Épingler ou désépingler')], ['junk', t('Indésirable')], ['none', t('Aucune action')]].filter(Boolean);
      return [
        field(t('Aperçu du texte'), select('preview', [['0', t('Aucun')], ['1', t('1 ligne')], ['2', t('2 lignes')]])),
        field(t('Photo ou initiales de l’expéditeur'), toggle('avatars')),
        field(t('Regrouper par conversation'), toggle('threads', ctx.reload), t('Sinon, un message par ligne.')),
        field(t('Trier par'), select('sort', [['date', t('Date')], ['from', t('Expéditeur')], ['subject', t('Objet')], ['size', t('Taille')]], ctx.reload)),
        h('div.setting.col', h('span.setting-label', t('Actions rapides au survol'), h('small', t('Les boutons qui apparaissent sur une ligne de la liste.'))),
          h('div.checks', QUICK.map(([key, label]) => h('label.inline', h('input.check', { type: 'checkbox', checked: prefs.quick.includes(key),
            onchange: (e) => { prefs.quick = QUICK.map((q) => q[0]).filter((k) => (k === key ? e.target.checked : prefs.quick.includes(k))); savePrefs(); ctx.refresh(); } }), h('span', label))))),
        field(t('Balayer vers la droite'), select('swipeRight', SWIPES)),
        field(t('Balayer vers la gauche'), select('swipeLeft', SWIPES), t('Sur un écran tactile, en faisant glisser une ligne de la liste. Chaque action reste aussi dans le menu d’une ligne (appui long).')),
        stepsSetting(ctx),
      ];
    }],
    notif: [t('Notifications'), 'bell', () => {
      const notify = h('input.switch', { type: 'checkbox', role: 'switch', 'data-pref': 'notify', checked: prefs.notify && globalThis.Notification?.permission === 'granted', disabled: !globalThis.Notification,
        onchange: async () => {
          if (notify.checked && Notification.permission !== 'granted') notify.checked = (await Notification.requestPermission()) === 'granted';
          prefs.notify = notify.checked; savePrefs(); more.hidden = !notify.checked;
          if (!pushSupported(ctx.session.vapidKey)) return;
          try {
            if (notify.checked) { await enablePush(ctx.session.vapidKey); prefs.pushOn = true; } else { await disablePush(); prefs.pushOn = false; }
          } catch (e) { prefs.pushOn = false; diag('push-erreur', e.message); toast(t('Notifications en arrière-plan indisponibles : {0}', t(e.message)), { error: true }); }
          savePrefs(); paintPush(); setTimeout(() => reportPush(ctx.session.vapidKey, prefs.notify), 4000);
        } });
      // Où en est l'abonnement : utile quand rien n'arrive.
      const pushLine = h('p.muted.push-state');
      const LABEL = { unsupported: 'Cet appareil ou ce navigateur ne reçoit pas de notifications en arrière-plan. Sur iPhone, ouvrez Harfang depuis l’écran d’accueil.',
        denied: 'Les notifications ne sont pas autorisées pour Harfang dans ce navigateur.', none: 'Cet appareil n’est pas abonné.',
        pending: 'Abonné, en attente de la confirmation du serveur.', ok: 'Abonné et confirmé par le serveur.',
        nowatch: 'Cet appareil est abonné, mais aucun de vos comptes n’est à l’écoute. Activez « Me prévenir quand Harfang est fermé » pour un compte, dans Comptes de courriel.',
        noserver: 'Votre serveur de courriel ne sait pas avertir un appareil quand Harfang est fermé. Les notifications arrivent tant qu’une page Harfang reste ouverte.' };
      const paintPush = async () => {
        const st = !ctx.session.vapidKey ? { state: 'noserver' } : await pushStatus(ctx.session.vapidKey).catch((e) => ({ state: 'error', message: e.message }));
        const text = st.state === 'none' && ctx.pushElsewhere ? 'Sur cet appareil, les notifications application fermée sont rattachées à un autre de vos comptes. « Réabonner » les rattache à celui-ci.' : LABEL[st.state];
        pushLine.replaceChildren(...[h('span', st.state === 'error' ? t('État inconnu : {0}', st.message) : t(text)),
          st.state !== 'unsupported' && st.state !== 'denied' && h('button.linkbtn', { type: 'button', onclick: () => testNotification(ctx.account).catch((e) => toast(t(e.message), { error: true })) }, t('Afficher un essai')),
          (st.state === 'none' || st.state === 'pending') && prefs.notify && h('button.linkbtn', { type: 'button', onclick: async () => {
            try { await disablePush(); await enablePush(ctx.session.vapidKey); prefs.pushOn = true; savePrefs(); } catch (e) { toast(t('Notifications en arrière-plan indisponibles : {0}', t(e.message)), { error: true }); }
            setTimeout(paintPush, 2500);
          } }, t('Réabonner cet appareil'))].filter(Boolean));
      };
      whenShown(pushLine, paintPush);
      // Ce qu'elles montrent, avec un exemple : on voit tout de suite ce qu'on choisit.
      const card = h('div.notice', { role: 'img' });
      const paintCard = () => {
        const { title, body } = sampleNotice(ctx.account);
        card.setAttribute('aria-label', t('Exemple : {0}', [title, body].filter(Boolean).join(', ')));
        card.replaceChildren(h('img', { src: '/harfang-180.png', alt: '' }), h('div.notice-text', h('div.notice-top', h('strong', title), h('time', t('maintenant'))), body && h('p', body)));
      };
      paintCard();
      const changed = () => applyChoices(ctx.session.vapidKey).catch((e) => toast(t('Notifications en arrière-plan indisponibles : {0}', t(e.message)), { error: true }));
      const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
      const more = h('div.notice-more', { hidden: !notify.checked },
        field(t('Ce qu’elles montrent'), select('notifDetail', [['text', t('Objet et message')], ['start', t('Objet et début du message')], ['subject', t('Objet')], ['sender', t('Expéditeur seulement')], ['none', t('Aucun détail')]], () => { paintCard(); changed(); }),
          t('Avec l’expéditeur, sur cet appareil. Ce que vous choisissez peut se lire sur l’écran verrouillé.')),
        card,
        apple && h('p.muted.notice-apple', t('Sous le titre, l’iPhone et l’iPad ajoutent d’eux-mêmes « from » et le nom de l’icône : aucun site ne peut l’enlever. Ce nom se choisit en ajoutant Harfang à l’écran d’accueil.')),
        'setAppBadge' in navigator && field(t('Nombre de non lus sur l’icône'), h('input.switch', { type: 'checkbox', role: 'switch', 'data-pref': 'notifBadge', checked: prefs.notifBadge, onchange: (e) => { prefs.notifBadge = e.target.checked; savePrefs(); ctx.badgeNow?.(); changed(); } }),
          t('Sur l’icône de Harfang, une fois installé (écran d’accueil, Dock, barre des tâches).')));
      // Quand, de qui, de quels dossiers : sur cet appareil.
      const quietRow = h('div.quiet-hours', { hidden: !prefs.notifQuiet }, ...[['notifFrom', t('De')], ['notifTo', t('à')]].map(([key, label]) => h('label.inline', h('span', label), h('input.field', { type: 'time', value: prefs[key], required: true, onchange: (e) => { if (!e.target.value) return; prefs[key] = e.target.value; savePrefs(); changed(); } }))));
      const listBox = h('textarea.field', { rows: 4, hidden: prefs.notifPeople !== 'list', spellcheck: 'false', autocapitalize: 'none', 'aria-label': t('Adresses'), placeholder: t('une adresse ou @domaine.com par ligne'), onchange: (e) => { prefs.notifList = [...new Set(e.target.value.split(/[\s,;]+/).map((x) => x.trim().toLowerCase().replace(/^mailto:/, '')).filter((x) => /^[^\s@]*@[^\s@]+\.[^\s@]+$/.test(x)))].slice(0, 200); e.target.value = prefs.notifList.join('\n'); savePrefs(); changed(); } }, prefs.notifList.join('\n'));
      const acc = ctx.accountId || '', inboxId = ctx.flatBoxes().find(({ box }) => box.role === 'inbox')?.box.id, chosen = () => prefs.notifBoxes[acc] || [inboxId];
      const boxRows = ctx.flatBoxes().filter(({ box }) => !['drafts', 'sent', 'trash', 'junk'].includes(box.role)).map(({ box, depth }) => h('label.inline', { style: `padding-inline-start:${px(depth * 16)}px` }, h('input.check', { type: 'checkbox', checked: chosen().includes(box.id), onchange: (e) => {
        const next = e.target.checked ? [...chosen(), box.id] : chosen().filter((x) => x !== box.id);
        prefs.notifBoxes = { ...prefs.notifBoxes, [acc]: next }; if (next.length === 1 && next[0] === inboxId) delete prefs.notifBoxes[acc];
        savePrefs(); changed();
      } }), h('span', ctx.boxName(box))));
      more.append(
        field(t('Heures calmes'), h('input.switch', { type: 'checkbox', role: 'switch', 'data-pref': 'notifQuiet', checked: prefs.notifQuiet, onchange: (e) => { prefs.notifQuiet = e.target.checked; quietRow.hidden = !prefs.notifQuiet; savePrefs(); changed(); } }), t('Aucune notification de courriel pendant ces heures. Les rappels d’agenda, eux, arrivent.')),
        quietRow,
        field(t('De qui'), select('notifPeople', [['all', t('Tout le monde')], ['known', t('Mes contacts et les personnes à qui j’ai écrit')], ['list', t('Seulement ces adresses')]], () => { listBox.hidden = prefs.notifPeople !== 'list'; changed(); })),
        listBox,
        h('details.setting.col', h('summary', t('Dossiers annoncés'), h('small', t('D’ordinaire, la seule boîte de réception.'))), h('div.checks.box-checks', boxRows)));
      return [
        field(t('Notifications de nouveaux courriels'), notify, t('Même quand Harfang est fermé, si l’appareil le permet. Sur iPhone, ajoutez d’abord Harfang à l’écran d’accueil.')),
        more,
        pushLine,
        ctx.calendars && field(t('Rappels d’agenda'), select('remind', [['off', t('Jamais')], ['own', t('Ceux que l’événement demande')], ['0', t('À l’heure')], ['5', t('5 minutes avant')], ['10', t('10 minutes avant')], ['15', t('15 minutes avant')], ['30', t('30 minutes avant')], ['60', t('1 heure avant')]], () => ctx.alarms?.()),
          [t('Pour un événement qui n’en demande pas : les autres gardent le leur.'), ' ', ctx.extraSections ? t('Harfang ouvert, ou fermé pour les comptes à l’écoute.') : t('Pendant que Harfang est ouvert.')]),
        // Le résumé du matin (voir public/matin.js) : le serveur l'envoie, pour les comptes à l'écoute.
        ctx.extraSections && field(t('Résumé du matin'), select('morning', [['off', t('Jamais')], ...MORNINGS.map((x) => [x, new Intl.DateTimeFormat(lang() === 'fr' ? 'fr-CA' : 'en-CA', { hour: '2-digit', minute: '2-digit' }).format(new Date(2026, 0, 1, Number(x.slice(0, 2)), Number(x.slice(3))))])]),
          t('Chaque jour à cette heure, une notification : les événements et les tâches du jour, les messages « À faire », les relances sans réponse, les non-lus. Un toucher ouvre « Ma journée ». Pour les comptes à l’écoute, sur les appareils abonnés.')),
        ...(ctx.notifExtra?.() || []),
      ];
    }],
    read: [t('Lecture'), 'mailOpen', () => {
      return [
        field(t('Volet de lecture'), select('pane', [['right', t('À droite')], ['bottom', t('En bas')], ['off', t('Masqué (plein écran à l’ouverture)')]])),
        field(t('Ordre dans une conversation'), select('convOrder', [['newest', t('Le plus récent en haut')], ['oldest', t('Le plus récent en bas')]], ctx.reload)),
        field(t('Marquer comme lu'), select('markRead', [['now', t('Dès l’ouverture')], ['delay', t('Après 3 secondes')], ['never', t('Jamais automatiquement')]])),
        field(t('Après une suppression ou un déplacement'), select('afterDelete', [['next', t('Ouvrir le message suivant')], ['prev', t('Ouvrir le message précédent')], ['list', t('Revenir à la liste')]])),
        field(t('Images externes'), select('images', [['known', t('Des personnes connues, sinon demander')], ['ask', t('Toujours demander')], ['always', t('Toujours afficher')]]),
          ctx.session?.relay ? t('Elles passent par le serveur Harfang : l’expéditeur voit le serveur, pas votre appareil ni votre navigateur. Il peut quand même savoir que le message a été ouvert. Jamais dans les indésirables.')
            : t('Les images externes peuvent indiquer à l’expéditeur que vous avez ouvert son message. Jamais dans les indésirables.')),
        allowedImages(),
        field(t('Me demander pour les accusés de lecture'), toggle('receipts', null, 'ask', 'never'),
          t('Un expéditeur peut demander d’être averti quand vous ouvrez son message. Sinon, il n’en reçoit jamais : rien ne part sans votre accord.')),
        field(t('Replier le texte cité derrière « ••• »'), toggle('quotes', null, 'fold', 'off'),
          t('L’historique repris sous une réponse. Rien n’est retiré du message.')),
        field(t('Ouvrir les liens sans leurs paramètres de suivi'), toggle('cleanLinks'),
          t('Un lien perd ce qui dit d’où vous venez (utm_source, fbclid…), et le détour d’un service qui note le clic (Google, Facebook…). Le message n’est pas modifié.')),
        ctx.session.translate && field(t('Proposer de traduire un message écrit dans une autre langue'), toggle('translateOffer'),
          t('Par le traducteur de votre serveur. Le menu « ⋯ » d’un message traduit toujours ; le message n’est pas modifié.')),
        ctx.session.translate && field(t('Traduire vers'), select('translateTo', [['', t('La langue de Harfang ({0})', langName(lang()))],
          ...languagesNow().filter((l) => baseLang(l.code) !== baseLang(lang())).map((l) => [l.code, langName(l.code)]).sort((x, y) => x[1].localeCompare(y[1], lang()))])),
        ctx.session.translate && neverList(),
        ctx.session.assistant && field(t('Proposer de résumer une conversation et de rédiger une réponse'), toggle('assistant'),
          ctx.session.assistant.where === 'claude' ? t('Par Claude, d’Anthropic. Le texte d’une conversation ne lui est envoyé que lorsque vous demandez un résumé ou un brouillon.')
            : t('Par « {0} », le modèle choisi par votre administrateur. Le texte d’une conversation ne lui est envoyé que lorsque vous demandez un résumé ou un brouillon.', ctx.session.assistant.model)),
        ctx.session.bimi && field(t('Logos des expéditeurs vérifiés'), toggle('bimi'),
          t('Une marque qui protège son nom peut publier son logo (BIMI) : il remplace les initiales, pour un message qu’elle a bien signé. Le serveur Harfang le cherche, une fois par jour.')),
        !ctx.session.viewing && ctx.setScreening && field(t('Trier d’abord les nouveaux expéditeurs'), toggle('screen', async (el) => {
          try { await ctx.setScreening(prefs.screen === 'on'); ctx.refresh(); } catch (e) { prefs.screen = 'off'; el.checked = false; savePrefs(); toast(t(e.message), { error: true }); }
        }), t('Le premier message de quelqu’un qui ne vous a jamais écrit, et à qui vous n’avez jamais écrit, attend dans « À trier » que vous l’acceptiez. Seuls les messages qui arrivent ensuite sont triés.')),
        trusted(),
        ignoredList(),
      ];
    }],
    write: [t('Rédaction'), 'compose', () => {
      const sigs = ctx.identities.map((idn) => {
        const key = idn.id || '*';
        const keepSig = () => {
          const html = sanitize(ed.innerHTML, { images: 'show' }), old = prefs.signatures[key] || '';
          if (html.length > 50e3 && html.length - old.length > prefsRoom()) { ed.innerHTML = sanitize(old, { images: 'show' }); toast(t(FULL), { error: true }); return; }
          prefs.signatures[key] = html; savePrefs();
        };
        const ed = h('div.sig-edit', { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Signature pour {0}', idn.email), html: sanitize(signatureFor(idn.id), { images: 'show' }),
          oninput: () => keepSig(),
          onkeydown: (e) => { if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()]); } } });
        watchPaste(ed, keepSig);
        return h('div.setting.col', h('span.setting-label', ctx.identities.length > 1 ? t('Signature pour {0}', idn.email) : t('Signature'),
          h('small', t('Ajoutée à vos nouveaux messages et à vos réponses.'))),
          h('div.sig-box', h('div.comp-tools', { role: 'toolbar', 'aria-label': t('Mise en forme') }, richTools(ed, keepSig, acceptImages(ed, keepSig))), ed));
      });
      const tplList = h('div.items');
      const paintTpl = () => tplList.replaceChildren(...(prefs.templates.length ? prefs.templates.map((tp) => h('div.item', icon('template', 16), h('span.item-name', tp.name),
        ibtn('trash', t('Supprimer « {0} »', tp.name), () => { prefs.templates = prefs.templates.filter((x) => x.name !== tp.name); savePrefs(); paintTpl(); }))) : [h('p.muted', t('Aucun modèle. Rédigez un message, puis choisissez « Modèles → Enregistrer comme modèle ».'))]));
      paintTpl();
      // Les fichiers envoyés en lien (gros.js) : ce qu'il en reste sur le serveur, à copier ou à retirer.
      const links = ctx.session?.fileLinks ? h('div.items.link-list', h('p.muted', t('Chargement…'))) : null;
      if (links) whenShown(links, () => paintLinks(links));
      return [
        field(t('Police'), select('font', [['system', t('Système')], ['arial', 'Arial'], ['georgia', 'Georgia'], ['verdana', 'Verdana'], ['times', 'Times New Roman'], ['courier', 'Courier New']])),
        field(t('Taille du texte'), select('fontSize', [['10', '10 pt'], ['11', '11 pt'], ['12', '12 pt'], ['14', '14 pt']])),
        field(t('Annuler l’envoi'), select('undoSend', [['0', t('Désactivé')], ['5', t('5 secondes')], ['10', t('10 secondes')], ['20', t('20 secondes')], ['30', t('30 secondes')]]),
          t('Délai pendant lequel vous pouvez rattraper un message. Il part ensuite même si vous fermez Harfang.')),
        field(t('Vérifier les pièces jointes oubliées'), toggle('attachCheck'), t('Harfang demande avant d’envoyer un message qui parle d’une pièce jointe et n’en a pas.')),
        ...(ctx.session?.spellcheck ? spellFields() : []),
        field(t('Bouton « Envoyer et archiver »'), toggle('sendArchive'), t('Dans une réponse ou un transfert : le message part, et sa conversation quitte la boîte de réception pour les archives. Raccourci : Ctrl + Maj + Entrée.')),
        field(t('Répondre à tous par défaut'), toggle('replyAll'), t('S’applique à la touche R.')),
        // Les liens « mailto: » des autres sites : le navigateur demande lui-même son accord.
        isSecureContext && navigator.registerProtocolHandler && field(t('Adresses des autres sites'), h('button.btn', { type: 'button', onclick: () => { try { navigator.registerProtocolHandler('mailto', location.origin + '/?mailto=%s'); toast(t('Votre navigateur vous demande maintenant son accord. S’il ne demande rien, c’est déjà fait, ou refusé dans ses réglages.'), { timeout: 9000 }); } catch (e) { fail(e); } } }, t('Les ouvrir avec Harfang')), t('Cliquer une adresse de courriel, ailleurs sur le Web, ouvrira un nouveau message ici.')),
        ...sigs,
        h('div.setting.col', h('span.setting-label', t('Modèles de réponses'), h('small', t('Écrits dans un modèle, {prénom}, {nom}, {objet}, {date}, {heure} et {moi} se remplissent quand on l’insère.'))), tplList),
        links && h('div.setting.col', { id: 'liens' }, h('span.setting-label', t('Fichiers envoyés en lien'),
          h('small', t('Harfang les garde jusqu’à la date dite. Retirer un fichier rend son lien inutile.'))), links),
      ];
    }],
    offline: [t('Hors ligne'), 'cloudOff', () => away()],
    junk: [t('Indésirables'), 'shield', () => senders()],
    // Les règles, quand le serveur en a (ou Harfang pour lui) ; le ménage automatique, toujours (voir menage.js).
    rules: [t('Règles'), 'move', () => [...(rulesAvailable() ? moveRules() : []), tidyList(ctx)]],
    cats: [t('Catégories'), 'tag', () => [
      h('p.muted', t('Donnez un nom à chaque couleur. Les catégories s’appliquent depuis le clic droit ou le bouton « Catégoriser ».')),
      ...ctx.CATS.map(([key, def, color]) => h('label.setting', h('span.setting-label.inline', h('i.dot', { style: `--c:${color}` }), t(def)),
        h('input.field', { type: 'text', value: prefs.catNames[key] || '', placeholder: t(def), maxlength: '30',
          oninput: (e) => { const v = e.target.value.trim(); if (v) prefs.catNames[key] = v; else delete prefs.catNames[key]; savePrefs(); ctx.refresh(); } }))),
    ]],
    account: [ctx.extraSections ? t('Ce compte de courriel') : t('Compte'), 'users', () => account()],
    about: [t('À propos'), 'info', () => about()],
  };

  async function paintLinks(box) {
    let r;
    try { r = await readLinks(); } catch (e) { box.replaceChildren(h('p.muted', t(e.message))); return; }
    const day = (iso) => new Intl.DateTimeFormat(lang() === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium' }).format(new Date(iso));
    const got = (n) => (n === 0 ? t('jamais téléchargé') : n === 1 ? t('téléchargé une fois') : t('téléchargé {0} fois', n));
    box.replaceChildren(...(r.links.length ? [
      ...r.links.map((x) => h('div.item', icon('link', 16), h('span.item-name', { title: x.name }, x.name),
        h('span.muted.item-meta', t('{0} · jusqu’au {1} · {2}', fmtSize(x.size), day(x.until), got(x.downloads))),
        ibtn('copy', t('Copier le lien de « {0} »', x.name), () => copyText(linkUrl(ctx.session.fileLinks, x.token), t('Lien copié'))),
        ibtn('trash', t('Retirer « {0} »', x.name), async () => {
          if (!(await confirmDialog(t('Retirer « {0} » ?', x.name), t('Le fichier quitte le serveur : son lien ne mènera plus à rien.'), t('Retirer')))) return;
          try { await dropLink(x.token); toast(t('Fichier retiré')); } catch (e) { toast(t(e.message), { error: true }); }
          paintLinks(box);
        }))),
      h('p.muted', t('{0} utilisés sur {1} permis.', fmtSize(r.used), fmtSize(r.quota))),
    ] : [h('p.muted', t('Aucun fichier en lien pour l’instant.'))]));
  }

  // ----- ce que cet appareil garde pour s'ouvrir sans réseau -----
  function away() {
    if (!offlineAble()) return [h('p.muted', t('Ce navigateur ne le permet pas ici : Harfang doit être ouvert par une adresse https.'))];
    if (lastingSession() === false) return [h('p.muted', t('Pour garder des messages sur cet appareil, cochez « Rester connecté sur cet appareil » en vous connectant : c’est dire qu’il est à vous.'))];
    const line = h('p.muted.push-state'), tools = h('div.btn-row'), pick = h('select.field', { 'data-pref': 'offline', onchange: async () => {
      const want = pick.value, st = await offlineState().catch(() => ({ waiting: 0, changes: 0 }));
      if (!want && st.waiting + st.changes && !(await confirmDialog(t('Ne plus rien garder ?'), t('Ce qui attend le réseau sur cet appareil sera perdu : {0} messages, {1} changements.', st.waiting, st.changes), t('Tout effacer')))) { pick.value = prefs.offline; return; }
      if (want && netDown()) { pick.value = prefs.offline; toast(t('Hors ligne : cette action demande le réseau.'), { error: true }); return; }
      pick.disabled = true;
      try { await setOffline(want); } catch (e) { fail(e); }
      pick.disabled = false; pick.value = prefs.offline;
      paint();
    } }, [['', t('Rien')], ['mail', t('Les messages')], ['all', t('Messages et pièces jointes')]].map(([v, l]) => h('option', { value: v, selected: prefs.offline === v }, l)));
    const paint = async () => {
      const st = prefs.offline ? await offlineState().catch(() => null) : null;
      line.replaceChildren(...(st ? [stocking() && h('span.spin'), h('span', [t('{0} messages, {1}', st.n, fmtSize(st.size)), st.at && t('gardés le {0}', fullDate(new Date(st.at).toISOString()))].filter(Boolean).join(' · ')), stockTrouble() && h('span.form-error', t(stockTrouble())),
        st.changes > 0 && h('span', st.changes > 1 ? t('{0} changements attendent le réseau', st.changes) : t('Un changement attend le réseau')),
        st.waiting > 0 && h('button.linkbtn', { type: 'button', onclick: waitingDialog }, st.waiting > 1 ? t('{0} messages attendent le réseau', st.waiting) : t('Un message attend le réseau'))].filter(Boolean) : []));
      line.hidden = !st;
      tools.hidden = !prefs.offline;
    };
    tools.append(h('button.btn', { type: 'button', onclick: () => { if (netDown()) toast(t('Hors ligne : cette action demande le réseau.'), { error: true }); else stock({ force: true }).catch(fail); } }, icon('refresh', 16), h('span', t('Mettre à jour'))),
      h('button.btn', { type: 'button', onclick: () => { pick.value = ''; pick.onchange(); } }, icon('trash', 16), h('span', t('Tout effacer'))));
    whenShown(line, () => {
      const off = onKept(() => { if (line.isConnected) paint(); else off(); });
      paint();
    });
    return [
      field(t('Garder sur cet appareil'), pick, t('Harfang s’ouvre alors sans réseau, sur cet appareil seulement.')),
      line, tools,
      h('p.muted', t('Sont gardés : les {0} derniers messages de la boîte de réception, leurs conversations, et les plus récents des autres dossiers. Hors ligne, on les lit, on y cherche, on les range et on y répond ; ce qu’on envoie part au retour du réseau, Harfang ouvert. L’agenda, les contacts et les images externes demandent le réseau.', KEPT_INBOX)),
      h('p.muted', t('Harfang ne chiffre pas ce qu’il garde ici : choisissez-le sur un appareil à vous, protégé par un code. Se déconnecter efface tout.')),
    ];
  }

  // ----- listes qui peuvent devenir longues -----
  // Au-delà de FOLD_AT, la liste se replie derrière un bouton qui dit combien elle compte (la fenêtre ne s'allonge pas d'autant),
  // et dépliée, on y cherche. Ce qui l'allonge (le champ d'ajout) reste au-dessus, liste repliée ou non.
  // « entries() » : [{ key, icon, name, title, drop (le nom du bouton Retirer), remove }] ; « remove » rend vrai (ou une promesse
  // de vrai) quand c'est retiré. « count(n) » : ce que dit le bouton. « after(n) » : appelé à chaque dessin.
  const FOLD_AT = 5;
  let foldSeq = 0;
  function foldList(entries, count, after = null) {
    let open = null, query = '';
    const id = 'fold-' + ++foldSeq, label = h('span.fold-label'), state = h('span.fold-state', { 'aria-hidden': 'true' });
    const toggle = h('button.fold-btn', { type: 'button', 'aria-expanded': 'false', 'aria-controls': id, onclick: () => { open = !open; paint(); } }, icon('down', 16), label, state);
    const find = h('input.field.fold-find', { type: 'search', placeholder: t('Chercher dans la liste'), 'aria-label': t('Chercher dans la liste'), 'aria-controls': id, autocapitalize: 'none', spellcheck: 'false',
      oninput: () => { query = find.value.trim().toLowerCase(); paint(); } });
    // Échap vide d'abord la recherche, sans fermer la fenêtre.
    find.addEventListener('keydown', (e) => { if (e.key === 'Escape' && find.value) { e.preventDefault(); e.stopPropagation(); find.value = ''; query = ''; paint(); } });
    const box = h('div.items', { id });
    const paint = (focusAt = -1) => {
      const all = entries(), long = all.length > FOLD_AT;
      if (open === null) open = !long; // la première fois : courte, elle se montre ; longue, elle se replie
      toggle.hidden = !long;
      label.textContent = count(all.length);
      state.textContent = open ? t('Masquer') : t('Afficher');
      toggle.setAttribute('aria-expanded', String(open));
      find.hidden = !long || !open;
      if (find.hidden && query) { query = ''; find.value = ''; }
      box.hidden = long && !open;
      const seen = query ? all.filter((x) => `${x.key} ${x.name}`.toLowerCase().includes(query)) : all;
      box.replaceChildren(...(!all.length ? [h('p.muted', t('Liste vide.'))] : !seen.length ? [h('p.muted', t('Rien ne correspond à ce filtre'))]
        : seen.map((x, i) => h('div.item', icon(x.icon, 16), h('span.item-name', { title: x.title || null }, x.name),
          ibtn('x', x.drop, async () => { if (await x.remove()) paint(i); })))));
      // Après un retrait, le clavier va au bouton Retirer de la ligne qui a pris la place (ou de la dernière).
      if (focusAt >= 0) { const xs = box.querySelectorAll('.item .ibtn'); (xs[Math.min(focusAt, xs.length - 1)] || (find.hidden ? null : find) || (toggle.hidden ? null : toggle))?.focus(); }
      after?.(all.length);
    };
    // Une entrée ajoutée : la recherche s'efface pour qu'on la voie en tête ; liste repliée, un mot le dit.
    const added = (name) => {
      if (query) { query = ''; find.value = ''; }
      paint();
      if (!toggle.hidden && !open) toast(t('{0} est dans la liste', name));
    };
    return { el: h('div.fold', toggle, find, box), paint, added };
  }

  // ----- expéditeurs dont les images s'affichent d'elles-mêmes -----
  function allowedImages() {
    const save = (list) => { prefs.imagesFrom = list; savePrefs(); ctx.refresh(); };
    const list = foldList(() => [...(prefs.imagesFrom || [])].reverse().map((a) => ({ key: a, icon: a.startsWith('@') ? 'link' : 'mail', name: a.replace(/^@/, ''), drop: t('Retirer {0}', a.replace(/^@/, '')),
      remove: () => { save(prefs.imagesFrom.filter((x) => x !== a)); return true; } })), (n) => t('{0} adresses et domaines', n));
    const input = h('input.field', { type: 'text', placeholder: t('adresse@exemple.com ou exemple.com'), 'aria-label': t('Ajouter une adresse ou un domaine'), autocapitalize: 'none', spellcheck: 'false' });
    const add = () => {
      const v = input.value.trim().toLowerCase().replace(/^@/, '');
      const entry = /^[^\s@]+@[\w.-]+\.[a-z0-9-]+$/.test(v) ? v : /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(v) ? '@' + v : '';
      if (!entry) return toast(t('Écrivez une adresse de courriel ou un domaine.'), { error: true });
      if (entry.startsWith('@') && !imageHouse('x' + entry)) return toast(t('Ce domaine est ouvert à tout le monde : ajoutez plutôt une adresse.'), { error: true });
      input.value = '';
      save([...(prefs.imagesFrom || []).filter((x) => x !== entry), entry].slice(-1000));
      return list.added(entry.replace(/^@/, ''));
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    list.paint();
    return h('div.setting.col', h('span.setting-label', t('Images toujours permises'), h('small', t('Leurs images s’affichent d’elles-mêmes, comme celles des personnes que vous connaissez : votre carnet, les gens à qui vous avez écrit, les expéditeurs approuvés.'))),
      h('div.add-row', input, h('button.btn', { type: 'button', onclick: add }, t('Ajouter'))), list.el);
  }

  // ----- conversations ignorées (voir ignore.js) -----
  function ignoredList() {
    const list = foldList(() => [...ignoredHere()].reverse().map((x) => ({ key: x.s || '', icon: 'trash', name: x.s || t('(sans objet)'), title: x.at ? t('Ignorée le {0}', fullDate(x.at)) : '',
      drop: t('Ne plus ignorer « {0} »', x.s || t('(sans objet)')), remove: () => { forgetIgnored(x); toast(t('Cette conversation n’est plus ignorée.')); return true; } })),
    (n) => t('{0} conversations', n), (n) => { wrap.hidden = !n; });
    const wrap = h('div.setting.col', h('span.setting-label', t('Conversations ignorées'),
      h('small', t('Leurs messages, et ceux qui les continuent, vont aux éléments supprimés. Retirée d’ici, une conversation n’est plus ignorée ; ce qui est déjà aux éléments supprimés y reste.'))), list.el);
    list.paint();
    return wrap;
  }

  // ----- langues dont on ne propose plus la traduction -----
  function neverList() {
    const list = foldList(() => (prefs.translateNever || []).map((c) => ({ key: c, icon: 'translate', name: langName(c), drop: t('Proposer de nouveau pour : {0}', langName(c)),
      remove: () => { prefs.translateNever = (prefs.translateNever || []).filter((x) => x !== c); savePrefs(); return true; } })),
    (n) => t('{0} langues', n), (n) => { wrap.hidden = !n; });
    const wrap = h('div.setting.col', h('span.setting-label', t('Traduction jamais proposée'), h('small', t('Retirée d’ici, une langue est de nouveau proposée.'))), list.el);
    list.paint();
    return wrap;
  }

  // ----- expéditeurs dont on ne veut plus d'avertissement -----
  function trusted() {
    const list = foldList(() => Object.keys(prefs.trusted).reverse().map((a) => ({ key: a, icon: 'mail', name: a, drop: t('Retirer {0}', a),
      remove: () => { prefs.trusted = Object.fromEntries(Object.entries(prefs.trusted).filter(([x]) => x !== a)); savePrefs(); ctx.refresh(); return true; } })), (n) => t('{0} expéditeurs', n));
    list.paint();
    return h('div.setting.col', h('span.setting-label', t('Expéditeurs sans avertissement'), h('small', t('« Prudence avec ce message » ne paraît pas au-dessus de leurs messages.'))), list.el);
  }

  // ----- expéditeurs bloqués et approuvés -----
  const WHO = () => t('Votre serveur de courriel n’a pas de règles : Harfang les applique lui-même, en tout temps si ce compte est à l’écoute, sinon pendant qu’il est ouvert.');
  function unavailable() { return [h('p.muted', t('Votre serveur n’annonce pas la gestion des règles (Sieve) : cette section n’est pas disponible.'))]; }
  function senders() {
    if (!rulesAvailable()) return unavailable();
    const box = h('div.stack-lg', h('p.muted', t('Chargement…')));
    // Les deux listes se redessinent ensemble : une adresse ajoutée à l'une quitte l'autre. La plus récente vient en tête.
    const lists = {};
    const block = (kind, title, help) => {
      const input = h('input.field', { type: 'text', placeholder: t('adresse@exemple.com ou @domaine.com'), 'aria-label': t('Ajouter une adresse ou un domaine'), autocapitalize: 'none', spellcheck: 'false' });
      const list = lists[kind] = foldList(() => [...rules()[kind]].reverse().map((a) => ({ key: a, icon: isDomain(a) ? 'users' : 'mail', name: a, drop: t('Retirer {0}', a),
        remove: async () => { try { if (await removeSender(kind, a)) { ctx.refresh(); return true; } } catch (e) { fail(e); } return false; } })), (n) => t('{0} adresses et domaines', n));
      const add = async () => {
        const v = input.value.trim().toLowerCase();
        if (!/^(@[\w.-]+\.\w+|[^\s@]+@[\w.-]+\.\w+)$/.test(v)) return toast(t('Entrez une adresse ou un domaine précédé de @.'), { error: true });
        try { if (await addSender(kind, v)) { input.value = ''; for (const [k, l] of Object.entries(lists)) if (k !== kind) l.paint(); list.added(v); ctx.refresh(); } } catch (e) { fail(e); }
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      list.paint();
      return h('div.setting.col', h('span.setting-label', title, h('small', help)),
        h('div.add-row', input, h('button.btn', { type: 'button', onclick: add }, t('Ajouter'))), list.el);
    };
    const paint = () => box.replaceChildren(...(ownRules() ? [h('p.muted', WHO())] : []),
      block('blocked', t('Expéditeurs bloqués'), t('Leurs messages vont directement dans le courrier indésirable.')),
      block('safe', t('Expéditeurs approuvés'), t('Leurs messages ne vont jamais aux indésirables et leurs images s’affichent toujours. Vos règles s’appliquent à eux aussi.')));
    whenShown(box, () => loadRules().then(paint).catch((e) => box.replaceChildren(h('p.form-error', t(e.message)))));
    return [box];
  }
  // Sous-adresses : une adresse rien qu'à un site (vous+boutique@…), et la règle qui range ce qui y arrive.
  function subMaker(paint) {
    const mine = [...new Set((ctx.identities || []).map((i) => String(i.email || '').toLowerCase()).filter((x) => /^[^*\s@]+@[^\s@]+$/.test(x)))];
    if (!mine.length) return null;
    let base = mine[0];
    const out = h('code.subaddr-out', { translate: 'no' });
    const copy = h('button.btn', { type: 'button', onclick: () => copyText(out.textContent, t('Adresse copiée : {0}', out.textContent)) }, icon('copy', 16), h('span', t('Copier')));
    const file = h('button.btn', { type: 'button', onclick: async () => { if (await editRule(ctx, subRule(out.textContent, newId()), true)) paint(); } }, icon('move', 16), h('span', t('Ranger ce qui y arrive…')));
    const input = h('input.field', { type: 'text', maxlength: 60, placeholder: t('boutique, infolettre…'), 'aria-label': t('Pour quel site'), oninput: () => show() });
    const show = () => { const tag = tagOf(input.value); out.textContent = makeSub(base, tag || t('boutique')); out.classList.toggle('is-hint', !tag); copy.disabled = file.disabled = !tag; };
    const pick = mine.length > 1 && h('select.field', { 'aria-label': t('Votre adresse'), onchange: (e) => { base = e.target.value; show(); } }, mine.map((m) => h('option', { value: m }, m)));
    show();
    return h('div.setting.col.subaddr-box', h('span.setting-label', t('Sous-adresses'), h('small', t('Donnez à un site une adresse rien qu’à lui : elle arrive chez vous, si votre serveur accepte les sous-adresses (la plupart le font). Une règle range ce qui y arrive ; et si elle se met à recevoir des pourriels, vous saurez qui l’a laissée filer.'))),
      h('div.subaddr-make', pick, input, out, copy, file));
  }
  function moveRules() {
    if (!rulesAvailable()) return unavailable();
    const box = h('div.stack-lg', h('p.muted', t('Chargement…')));
    const act = async (fn) => { try { if (await fn()) paint(); } catch (e) { fail(e); } };
    const paint = () => {
      const list = rules().rules;
      box.replaceChildren(
        h('div.rules-head', h('p.muted', t('Les règles s’appliquent aux nouveaux messages, dans l’ordre, de haut en bas.'), ownRules() && ' ' + WHO()),
          h('button.btn.primary', { type: 'button', onclick: async () => { if (await editRule(ctx, null)) paint(); } }, icon('plus', 16), h('span', t('Nouvelle règle')))),
        h('div.items', list.length ? list.map((r, i) => h('div.item.rule', { class: r.enabled === false ? 'is-off' : '' },
          h('input.switch', { type: 'checkbox', role: 'switch', checked: r.enabled !== false, 'aria-label': t('Activer la règle « {0} »', r.name),
            onchange: (e) => act(() => saveRule({ ...r, enabled: e.target.checked })) }),
          h('button.rule-main', { type: 'button', onclick: async () => { if (await editRule(ctx, r)) paint(); } }, h('strong', r.name || t('(sans nom)')), h('span.muted', describe(ctx, r))),
          ibtn('play', t('Appliquer aux messages déjà reçus'), () => applyRule({ accountId: () => ctx.session.accountId, boxes: ctx.boxes, flatBoxes: ctx.flatBoxes, boxName: ctx.boxName, role: ctx.role, fail, changed: ctx.sync }, r)),
          ibtn('chevDown', t('Descendre'), () => act(() => shiftRule(r.id, 1)), { disabled: i === list.length - 1 }),
          h('span.flip', ibtn('chevDown', t('Monter'), () => act(() => shiftRule(r.id, -1)), { disabled: i === 0 })),
          ibtn('trash', t('Supprimer cette règle'), async () => {
            if (await confirmDialog(t('Supprimer la règle « {0} » ?', r.name), t('Les messages déjà classés ne bougent pas.'), t('Supprimer'))) act(() => deleteRule(r.id));
          }))) : h('p.muted', t('Aucune règle. Créez-en une ici, ou depuis un message avec « … → Créer une règle ».'))), subMaker(paint));
    };
    whenShown(box, () => loadRules().then(paint).catch((e) => box.replaceChildren(h('p.form-error', t(e.message)))));
    return [box];
  }

  // ----- à propos : la version, le mode de fonctionnement, où trouver de l'aide -----
  function about() {
    const s = ctx.session;
    const REPO = 'https://github.com/gharl77/harfang';
    const mode = ctx.extraSections ? t('Comptes locaux') : s.backend === 'imap' ? t('Serveur IMAP et SMTP') : t('Serveur JMAP');
    const can = [[true, t('Courriel')], [has(CAP.contacts), t('Contacts')], [has(CAP.calendars), t('Agenda')], [rulesAvailable(), t('Règles')],
      [!!awayKind(), t('Réponse automatique')], [s.maxDelayedSend > 0, t('Envoi programmé')], [!!s.vapidKey, t('Notifications application fermée')]].filter(([ok]) => ok).map(([, l]) => l);
    const rows = [
      [t('Version'), s.version],
      [t('Compilation'), s.build],
      [t('Mode'), mode],
      ctx.person && [t('Personne connectée'), ctx.person],
      [ctx.extraSections ? t('Compte de courriel ouvert') : t('Compte'), s.username],
      [t('Type de compte'), s.backend === 'imap' ? 'IMAP / SMTP' : 'JMAP'],
      [t('Fonctions offertes par ce compte'), can.join(', ')],
    ].filter(Boolean);
    // Pour signaler un problème : ce qu'il faut savoir, sans adresse ni nom.
    const copy = () => {
      const text = [`Harfang ${s.version} (${s.build})`, `${t('Mode')} : ${mode}`, `${t('Type de compte')} : ${s.backend === 'imap' ? 'IMAP / SMTP' : 'JMAP'}`,
        `${t('Fonctions offertes par ce compte')} : ${can.join(', ')}`, navigator.userAgent].join('\n');
      copyText(text, t('Informations copiées'));
    };
    const link = (label, href) => h('a.linkbtn', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
    return [
      h('div.about-head', h('img', { src: new URL('./logo.svg', import.meta.url).href, alt: '', width: '72', height: '72' }),
        h('div', h('strong.about-name', 'Harfang'), h('span.muted', t('Votre courriel, chez vous.')), h('span.about-version', t('Version {0}', s.version)))),
      // Avec les comptes locaux, seuls les administrateurs peuvent y faire quelque chose.
      s.newer && (!ctx.extraSections || ctx.extraSections.admin) ? newerLine(s.newer) : null,
      h('dl.about-list', rows.flatMap(([k, v]) => [h('dt', k), h('dd', v || '—')])),
      // Les nouveautés des dernières versions, en mots simples (voir nouveautes.js).
      newsFor('', s.version, newsHooks.fits).length ? h('div.btn-row', h('button.btn', { type: 'button', 'data-f': 'quoi-de-neuf', onclick: () => showNews(newsFor('', s.version, newsHooks.fits).slice(0, 3)) }, icon('star', 16), h('span', t('Quoi de neuf')))) : null,
      h('div.btn-row', h('button.btn', { type: 'button', onclick: copy }, icon('clip', 16), h('span', t('Copier ces informations')))),
      field(t('Mode débogage'), h('input.switch', { type: 'checkbox', role: 'switch', 'data-pref': 'debug', checked: debugOn(), onchange: (e) => setDebug(e.target.checked) }),
        t('Écrit le détail de chaque opération dans la console du navigateur. Utile pour chercher une panne.')),
      h('div.setting.col', h('span.setting-label', t('Aide et documentation')),
        h('div.about-links', link(t('Guide d’utilisation'), `${REPO}/blob/main/docs/${lang()}/guide.md`), link(t('Nouveautés de chaque version'), `${REPO}/blob/main/CHANGELOG.md`),
          link(t('Code source'), REPO), link(t('Signaler un problème'), `${REPO}/issues`))),
      h('p.muted.about', t('Logiciel libre sous licence MIT. Harfang ne conserve aucun message : votre courriel reste sur votre serveur.')),
    ];
  }

  // ----- les autres adresses d'envoi (mode IMAP) : un alias, « Envoyer en tant que » de Gmail -----
  // « De » les propose aussitôt, et une réponse part de l'adresse qui a reçu le message (voir compose.js).
  function otherSenders(me) {
    const acc = ctx.session.accountId, mine = () => ctx.identities.filter((i) => i.mayDelete && !i.shared);
    // Ce que le serveur sait maintenant, pour tout Harfang.
    const reread = async () => {
      const r = await jmap([['Identity/get', { accountId: acc }, 'i']]);
      if (r.i?.list?.length) { ctx.identities.splice(0, ctx.identities.length, ...r.i.list); ctx.setIdentities?.(ctx.identities); }
    };
    const list = foldList(() => mine().map((i) => ({ key: i.email, icon: 'mail', name: i.name ? `${i.name} <${i.email}>` : i.email, drop: t('Retirer {0}', i.email),
      remove: async () => {
        try {
          const r = await jmap([['Identity/set', { accountId: acc, destroy: [i.id] }, 's']]), no = r.s?.notDestroyed?.[i.id];
          if (no && no.type !== 'notFound') throw new Error(no.description || 'Impossible de retirer cette adresse');
          await reread();
          toast(t('Adresse retirée : {0}', i.email));
          return true;
        } catch (e) { fail(e); return false; }
      } })), (n) => t('{0} adresses', n), (n) => { list.el.hidden = !n; });
    const name = h('input.field', { type: 'text', maxlength: '200', autocomplete: 'off', placeholder: me.name || t('Nom affiché'), 'aria-label': t('Nom affiché') });
    const email = h('input.field', { type: 'email', maxlength: '320', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: t('alias@exemple.com'), 'aria-label': t('Autre adresse d’envoi') });
    const add = async () => {
      const v = email.value.trim();
      if (!/^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/.test(v)) { toast(t('Adresse invalide'), { error: true }); email.focus(); return; }
      if (ctx.identities.some((i) => String(i.email || '').toLowerCase() === v.toLowerCase())) { toast(t('Cette adresse est déjà la vôtre'), { error: true }); email.focus(); return; }
      btn.disabled = true;
      try {
        // Sans nom, celui de l'identité principale : c'est le plus souvent le même.
        const r = await jmap([['Identity/set', { accountId: acc, create: { n: { name: name.value.trim() || me.name || '', email: v } } }, 's']]), no = r.s?.notCreated?.n;
        if (no) throw new Error(no.description || 'Impossible d’ajouter cette adresse');
        await reread();
        name.value = ''; email.value = '';
        list.added(v);
        toast(t('Adresse ajoutée : {0}', v));
      } catch (e) { fail(e); }
      btn.disabled = false;
    };
    for (const f of [name, email]) f.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    const btn = h('button.btn', { type: 'button', onclick: add }, t('Ajouter'));
    list.paint();
    return h('div.setting.col.other-senders', h('span.setting-label', t('Autres adresses d’envoi'),
      h('small', t('Un alias, ou une autre adresse à vous : « De » la propose, et une réponse part de l’adresse qui a reçu le message. Le serveur d’envoi doit l’accepter : dans Gmail, ajoutez-la d’abord dans Paramètres → Comptes et importation → « Envoyer des e-mails en tant que » ; sinon, c’est votre adresse principale qui part.'))),
      h('div.add-row', name, email, btn), list.el);
  }

  // ----- le correcteur (voir correcteur.js) : l'allumer ou non ; les mots qu'il ne souligne plus -----
  function spellFields() {
    const list = foldList(() => spellWords().map((w) => ({ key: w, icon: 'check', name: w, drop: t('Retirer {0}', w),
      remove: () => { prefs.spellWords = spellWords().filter((x) => x !== w); savePrefs(); toast(t('Mot retiré : {0}', w)); return true; } })),
    (n) => (n === 1 ? t('1 mot') : t('{0} mots', n)), (n) => { list.el.hidden = !n; });
    const word = h('input.field', { type: 'text', maxlength: '60', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: t('Un mot'), 'aria-label': t('Mot à ajouter au dictionnaire') });
    const add = () => {
      const w = word.value.trim();
      if (!w) return;
      if (/\s/.test(w)) { toast(t('Un seul mot à la fois'), { error: true }); word.focus(); return; }
      if (!spellWords().includes(w) && w.length + 4 > prefsRoom()) { toast(t(FULL), { error: true }); return; }
      prefs.spellWords = [...spellWords().filter((x) => x !== w), w].slice(-WORDS_MAX);
      savePrefs();
      word.value = '';
      list.added(w);
      toast(t('Mot ajouté : {0}', w));
    };
    word.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    list.paint();
    return [
      field(t('Correcteur (LanguageTool)'), toggle('spell'), spellable()
        ? t('Souligne, pendant que vous écrivez, les fautes d’orthographe (en rouge), de grammaire (en bleu) et de style (en ocre). Cliquez sur un passage souligné, ou appuyez sur F7, pour voir quoi corriger. Ce que vous écrivez passe par le correcteur de ce serveur ; rien n’en est gardé.')
        : t('Votre navigateur ne sait pas encore souligner ainsi : son propre correcteur reste en place.')),
      h('div.setting.col.spell-words', h('span.setting-label', t('Dictionnaire personnel'),
        h('small', t('Les mots que le correcteur ne souligne plus : un nom, un terme de votre métier. « Ajouter au dictionnaire », sur un mot souligné, en ajoute un.'))),
      h('div.add-row', word, h('button.btn', { type: 'button', onclick: add }, t('Ajouter'))), list.el),
    ];
  }

  // ----- compte : espace utilisé, réponse automatique -----
  function account() {
    // Une boîte partagée ouverte (serveur JMAP) : l'espace et la réponse automatique sont ceux de chaque compte ; ceux de la
    // personne se règlent de sa propre boîte.
    if (ctx.session.viewing) {
      return [h('p.muted.about', t('Vous êtes dans la boîte partagée « {0} ». L’espace utilisé et la réponse automatique se règlent depuis votre propre boîte.', ctx.session.viewing.name)),
        h('div', h('button.btn', { type: 'button', onclick: (e) => { e.currentTarget.closest('dialog')?.close(); ctx.goHome?.(); } }, icon('inbox', 16), h('span', t('Revenir à ma boîte'))))];
    }
    const out = [h('p.muted.about', `${ctx.identities.map((i) => i.email).join(', ') || ctx.session.username}`)];
    // En mode IMAP, le serveur ne connaît ni le nom ni l'adresse d'envoi : on les règle ici.
    const me = ctx.identities[0];
    if (ctx.session.backend === 'imap' && me?.id) {
      const name = h('input.field', { type: 'text', value: me.name || '', maxlength: '200', autocomplete: 'name', placeholder: t('Prénom Nom') });
      const email = h('input.field', { type: 'email', value: me.email || '', maxlength: '320', autocomplete: 'email', spellcheck: 'false' });
      const save = h('button.btn.primary', { type: 'button', onclick: async () => {
        save.disabled = true;
        try {
          await jmap([['Identity/set', { accountId: ctx.session.accountId, update: { [me.id]: { name: name.value.trim(), email: email.value.trim() } } }, 's']]);
          me.name = name.value.trim(); me.email = email.value.trim();
          out[0].textContent = me.email;
          markSaved(save);
          toast(t('Identité enregistrée'));
        } catch (e) { fail(e); }
        save.disabled = false;
      } }, t('Enregistrer'));
      out.push(h('div.setting.col', { 'data-save': '' }, h('span.setting-label', t('Identité d’envoi'), h('small', t('Le nom et l’adresse qui accompagnent les messages que vous envoyez.'))),
        h('div.two', h('label.stack', h('span', t('Nom affiché')), name), h('label.stack', h('span', t('Adresse')), email)), h('div', save)));
      out.push(otherSenders(me));
    }
    // « Faire de la place » : les messages les plus lourds, la corbeille et les indésirables, les infolettres (voir place.js).
    const room = ctx.makeRoom && h('div', h('button.btn', { type: 'button', onclick: () => ctx.makeRoom() }, icon('trash', 16), h('span', t('Faire de la place…'))));
    if (has(CAP.quota)) {
      const wait = h('p.muted', t('Chargement…')), box = h('div.setting.col', h('span.setting-label', t('Espace utilisé')), wait, room);
      out.push(box);
      whenShown(box, () => jmap([['Quota/get', { accountId: ctx.session.accountId, ids: null }, 'q']], [CAP.quota]).then((r) => {
        const q = r.q.list.find((x) => x.resourceType === 'octets');
        if (!q) return wait.replaceWith(h('p.muted', t('Aucune limite définie.')));
        const max = q.hardLimit || q.limit || q.softLimit || 0;
        const used = max ? t('{0} utilisés sur {1}', fmtSize(q.used), fmtSize(max)) : t('{0} utilisés', fmtSize(q.used));
        return wait.replaceWith(h('div', max ? h('progress.quota', { value: q.used, max, 'aria-label': t('Espace utilisé'), 'aria-valuetext': used }) : null, h('p.muted', used)));
      }).catch(() => (room ? wait.remove() : box.remove())));
    } else if (room) out.push(h('div.setting.col', h('span.setting-label', t('Faire de la place'), h('small', t('Les messages les plus lourds, la corbeille et les indésirables à vider, les infolettres.'))), room));
    if (awayKind()) {
      // Elle se règle d'un coup, avec « Enregistrer » : une case à cocher plutôt qu'un interrupteur, qui s'appliquerait aussitôt.
      const on = h('input.check', { type: 'checkbox' });
      const subject = h('input.field', { type: 'text', placeholder: t('Absent du bureau'), maxlength: '200' });
      const text = h('textarea.field', { rows: 5, placeholder: t('Votre message d’absence') });
      const from = h('input.field', { type: 'date' }), to = h('input.field', { type: 'date' });
      const said = h('p.form-error', { id: uid('e'), role: 'alert', hidden: true });
      // Ce qui ne va pas se dit sous les champs, et le champ en cause le sait (aria-invalid).
      const wrong = (el, msg) => { said.textContent = msg; said.hidden = !msg; for (const x of [text, to]) { if (x === el) x.setAttribute('aria-invalid', 'true'); else x.removeAttribute('aria-invalid'); } if (el) { el.setAttribute('aria-describedby', said.id); el.focus(); } };
      const save = h('button.btn.primary', { type: 'button', disabled: true, onclick: async () => {
        if (on.checked && !text.value.trim()) return wrong(text, t('Écrivez d’abord votre message d’absence.'));
        if (from.value && to.value && to.value < from.value) return wrong(to, t('La fin doit suivre le début.'));
        wrong(null, '');
        save.disabled = true;
        try {
          if (await writeAway(ctx.session.accountId, { on: on.checked, subject: subject.value.trim(), text: text.value, from: from.value, to: to.value })) { toast(on.checked ? t('Réponse automatique activée') : t('Réponse automatique désactivée')); ctx.away?.(); }
          markSaved(save);
        } catch (e) { fail(e); }
        save.disabled = false;
        return undefined;
      } }, t('Enregistrer'));
      const block = h('div.setting.col', { id: 'absence', 'data-save': '' }, h('span.setting-label', t('Réponse automatique d’absence'), h('small', awayKind() === 'harfang' ? t('Envoyée par Harfang, une fois par semaine à chaque personne qui vous écrit : en tout temps si ce compte est à l’écoute, sinon pendant que Harfang est ouvert.') : t('Envoyée une fois à chaque personne qui vous écrit pendant la période.'))),
        h('label.inline', on, h('span', t('Activer la réponse automatique'))),
        h('div.two', h('label.stack', h('span', t('Du')), from), h('label.stack', h('span', t('Au')), to)),
        h('label.stack', h('span', t('Objet')), subject), h('label.stack', h('span', t('Message')), text), said, h('div', save));
      out.push(block);
      whenShown(block, () => readAway(ctx.session.accountId).then((v) => {
        on.checked = v.on; subject.value = v.subject; text.value = v.text; from.value = v.from; to.value = v.to;
        save.disabled = false;
      }).catch((e) => { said.hidden = false; said.textContent = t('Impossible de lire la réponse automatique : {0}', t(e.message)); }));
    }
    // Les clés d'accès et les appareils connectés : en mode comptes locaux, ils sont dans « Profil et sécurité ».
    if (!ctx.extraSections) out.push(keysSetting(), devicesSetting());
    return out;
  }

  Object.assign(sections, ctx.extraSections || {});
  // Sans service de règles sur le serveur, ces deux sections n'auraient rien à montrer.
  if (!rulesAvailable()) { delete sections.junk; delete sections.rules; }
  if (ctx.noKeywords) delete sections.cats;
  if (!ctx.session.offline) delete sections.offline;
  // Une boîte partagée ouverte : ses règles et ce que l'appareil garde ne sont pas ceux de la personne.
  if (ctx.session.viewing) { delete sections.junk; delete sections.rules; delete sections.offline; }
  // Regroupées par sujet, pour s'y retrouver quand la liste s'allonge.
  const GROUPS = [
    [t('Affichage'), ['look', 'access', 'list', 'read']],
    [t('Courriel'), ['write', 'notif', 'offline', 'cats', 'junk', 'rules', 'account']],
    ['Harfang', ['accounts', 'profile', 'maison', 'admin', 'about']],
  ].map(([label, keys]) => [label, keys.filter((k) => sections[k])]).filter(([, keys]) => keys.length);
  let current = ctx.section && sections[ctx.section] ? ctx.section : 'look';
  // Écran large : les sections en onglets à gauche, la section choisie à droite. Au téléphone, ou dans une fenêtre étroite :
  // la liste des sections, puis la section choisie en pleine page, avec de quoi revenir à la liste (comme les réglages du
  // téléphone). Le bouton Retour et Échap y reviennent aussi, avant de fermer.
  const compact = matchMedia('(max-width: 860px)'), tabbed = () => !compact.matches;
  let step = ctx.section ? 'detail' : 'list', query = '', index = null, typing = 0, calm = 0;
  const said = h('p.sr', { role: 'status' });
  const state = h('span.set-state', { 'aria-hidden': 'true' });
  const back = h('button.btn.set-back', { type: 'button', 'aria-label': t('Retour aux paramètres'), onclick: () => toList() }, icon('chevLeft', 16), h('span', t('Paramètres')));
  const search = h('input.field.set-search', { type: 'search', placeholder: t('Rechercher un réglage'), 'aria-label': t('Rechercher dans les paramètres'), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const nav = h('div.set-nav'), found = h('div.set-found', { hidden: true }), body = h('div.set-section');
  const pane = h('div.set-pane', { id: 'set-pane' }, body);
  const side = h('div.set-side', h('div.set-find', icon('search', 16), search), nav);
  const root = h('div.settings2', side, pane);

  // ----- ce qui est écrit et pas encore enregistré (blocs à bouton Enregistrer : « data-save ») -----
  const dirty = new Set();
  root.addEventListener('input', (e) => { const b = e.target.closest?.('[data-save]'); if (b) dirty.add(b); });
  root.addEventListener('set-saved', (e) => dirty.delete(e.target));
  const unsaved = () => [...dirty].filter((b) => b.isConnected);
  const leaveOk = async () => {
    const open = unsaved();
    if (open.length && !(await confirmDialog(t('Abandonner vos changements ?'), t('Ce que vous avez changé dans « {0} » n’est pas enregistré.', nameOf(open[0]) || open[0].getAttribute('aria-label') || ''), t('Abandonner')))) return false;
    dirty.clear();
    return true;
  };
  // Sans rien à perdre, tout se fait aussitôt (sans attendre une promesse) : le curseur suit l'onglet choisi.
  const guard = (fn) => (unsaved().length ? leaveOk().then((ok) => ok && fn()) : fn());

  // ----- un réglage : son nom (sans l'aide), son aide ; un bloc à plusieurs commandes se lit comme un groupe nommé -----
  function nameOf(el) {
    const lab = el.querySelector(':scope > .setting-text .setting-label, :scope > .setting-label, :scope > summary');
    if (!lab) return '';
    const c = lab.cloneNode(true);
    c.querySelectorAll('small, .here').forEach((x) => x.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  }
  const helpOf = (el) => [...el.querySelectorAll(':scope > .setting-text > .setting-help, :scope > .setting-label > small, :scope > summary > small')].map((x) => x.textContent).join(' ');
  const tidy = (top) => {
    for (const block of top.querySelectorAll('div.setting.col')) {
      const lab = block.querySelector(':scope > .setting-label');
      if (!lab || block.hasAttribute('role')) continue;
      const tip = lab.querySelector(':scope > small');
      block.setAttribute('role', 'group');
      if (tip) { tip.id ||= uid('h'); block.setAttribute('aria-label', nameOf(block)); block.setAttribute('aria-describedby', tip.id); } else { lab.id ||= uid('g'); block.setAttribute('aria-labelledby', lab.id); }
    }
  };

  // ----- la liste des sections, et la section montrée -----
  const paintNav = () => {
    const tabs = tabbed(), had = nav.contains(document.activeElement);
    for (const [k, v] of Object.entries({ role: tabs ? 'tablist' : 'group', 'aria-orientation': tabs ? 'vertical' : null, 'aria-label': t('Sections des paramètres') })) { if (v) nav.setAttribute(k, v); else nav.removeAttribute(k); }
    nav.replaceChildren(...GROUPS.flatMap(([label, keys]) => [GROUPS.length > 1 && (tabs ? h('div.set-group', { 'aria-hidden': 'true' }, label) : h('h3.set-group', label)),
      ...keys.map((k) => h('button.set-tab', { type: 'button', id: `set-tab-${k}`, 'data-key': k, role: tabs ? 'tab' : null, 'aria-selected': tabs ? String(!query && k === current) : null,
        'aria-controls': tabs ? 'set-pane' : null, tabIndex: !tabs || k === current ? 0 : -1, onclick: () => go(k) },
      icon(sections[k][1], 16), h('span', sections[k][0]), h('span.set-chev', icon('chevRight', 16))))]).filter(Boolean));
    if (had) nav.querySelector(`[data-key="${current}"]`)?.focus({ preventScroll: true });
  };
  const paintPane = () => {
    const tabs = tabbed(), results = !!query && tabs;
    pane.setAttribute('role', tabs && !results ? 'tabpanel' : 'region');
    if (results) { pane.setAttribute('aria-label', t('Résultats de la recherche')); pane.removeAttribute('aria-labelledby'); } else { pane.removeAttribute('aria-label'); pane.setAttribute('aria-labelledby', tabs ? `set-tab-${current}` : 'set-title'); }
  };
  // Tout ce qui dépend de l'étape, de la recherche et de la largeur.
  const paint = () => {
    const tabs = tabbed();
    root.dataset.step = step;
    found.hidden = !query; body.hidden = !!query && tabs; nav.hidden = !!query && !tabs;
    (tabs ? pane : side).append(found);
    paintNav(); paintPane();
    if (query) paintFound(); else { found.replaceChildren(); said.textContent = ''; }
  };
  const show = (key) => {
    current = key; step = 'detail';
    body.replaceChildren(h('h3', { id: 'set-title', tabIndex: -1 }, sections[key][0]), ...sections[key][2]().filter(Boolean));
    tidy(body);
    paint();
    pane.scrollTop = 0;
    if (!tabbed()) body.querySelector('h3').focus({ preventScroll: true });
  };
  const clearSearch = () => { clearTimeout(typing); query = ''; search.value = ''; };
  // Une section : celle qui est déjà là garde ce qu'on y a fait ; une autre remplace la première, sans rien perdre en silence.
  const go = (key) => {
    if (key === current && body.childElementCount && (tabbed() || step === 'detail')) { clearSearch(); step = 'detail'; paint(); return true; }
    return guard(() => { clearSearch(); show(key); return true; });
  };
  const toList = () => guard(() => {
    step = 'list';
    body.replaceChildren();
    paint();
    const item = nav.querySelector(`[data-key="${current}"]`);
    item?.focus({ preventScroll: true }); item?.scrollIntoView({ block: 'nearest' });
  });
  // Flèches haut et bas pour passer d'un onglet à l'autre (écran large).
  nav.addEventListener('keydown', (e) => {
    if (!tabbed() || !['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    const tabs = [...nav.querySelectorAll('.set-tab')], i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault();
    go(tabs[j].dataset.key);
  });

  // ----- chercher un réglage, dans toutes les sections -----
  const fold = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  // Les sections sont construites sans être montrées : rien n'est demandé au serveur (voir whenShown).
  const indexAll = () => {
    const out = [], seen = new Set();
    for (const [key, [where, , make]] of Object.entries(sections)) {
      out.push({ key, name: '', where, words: fold(where) });
      let probe;
      try { probe = h('div', make()); } catch { continue; }
      for (const el of probe.querySelectorAll('.setting')) {
        const name = nameOf(el);
        if (!name || seen.has(key + '\n' + name)) continue;
        seen.add(key + '\n' + name);
        out.push({ key, name, where, words: fold([name, helpOf(el), ...[...el.querySelectorAll('option')].map((o) => o.textContent), where].join(' ')) });
      }
    }
    return out;
  };
  const paintFound = () => {
    index ||= indexAll();
    const terms = fold(query).split(/\s+/).filter(Boolean), named = (x) => terms.every((w) => fold(x.name || x.where).includes(w));
    const hits = index.filter((x) => terms.every((w) => x.words.includes(w))).sort((a, b) => named(b) - named(a)).slice(0, 50);
    const msg = !hits.length ? t('Aucun réglage ne correspond à « {0} ».', query) : hits.length > 1 ? t('{0} réglages trouvés', hits.length) : t('Un réglage trouvé');
    said.textContent = msg;
    found.replaceChildren(...[tabbed() && h('h3', t('Résultats de la recherche')), h('p.muted', { 'aria-hidden': 'true' }, msg),
      hits.length && h('div.set-hits', hits.map((x) => h('button.set-hit', { type: 'button', onclick: () => reach(x) }, icon(sections[x.key][1], 16),
        h('span.set-hit-text', h('strong', x.name || x.where), x.name && h('small', x.where)))))].filter(Boolean));
  };
  // Le réglage trouvé : sa section s'ouvre, il se montre un moment et reçoit le curseur.
  const reach = async (x) => {
    if (!(await go(x.key))) return;
    const el = x.name && [...body.querySelectorAll('.setting')].find((s) => nameOf(s) === x.name);
    if (!el) return body.querySelector('h3')?.focus();
    el.scrollIntoView({ block: 'center' });
    el.classList.add('is-found');
    setTimeout(() => el.classList.remove('is-found'), 2400);
    return (el.querySelector('input, select, textarea, button, summary, [contenteditable="true"]') || el).focus({ preventScroll: true });
  };
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { query = search.value.trim(); paint(); }, 150); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) { e.preventDefault(); clearSearch(); paint(); } // Échap vide d'abord la recherche
    else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(typing); query = search.value.trim(); paint(); found.querySelector('.set-hit')?.click(); }
    else if (e.key === 'ArrowDown' && found.querySelector('.set-hit')) { e.preventDefault(); found.querySelector('.set-hit').focus(); }
  });
  found.addEventListener('keydown', (e) => {
    const list = [...found.querySelectorAll('.set-hit')], i = list.indexOf(document.activeElement);
    if (i < 0 || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    (e.key === 'ArrowDown' ? list[i + 1] : list[i - 1] || search)?.focus();
  });

  // ----- l'enregistrement : chaque changement s'applique et s'enregistre de lui-même ; l'en-tête le dit -----
  const SYNC = { saving: t('Enregistrement…'), saved: t('Enregistré'), waiting: t('En attente du réseau') };
  onPrefsSync((s) => {
    clearTimeout(calm);
    state.textContent = SYNC[s] || ''; state.dataset.state = s;
    if (s === 'saved') calm = setTimeout(() => { state.textContent = ''; }, 3000);
    if (s === 'waiting') said.textContent = t('Vos réglages sont gardés sur cet appareil ; ils iront au serveur au retour du réseau.');
  });
  // La largeur change (téléphone tourné, fenêtre élargie) : la même section, à la manière de la nouvelle largeur.
  const relayout = () => { if (tabbed()) step = 'detail'; if (step === 'detail' && !body.childElementCount) show(current); else paint(); };
  compact.addEventListener('change', relayout);
  if (tabbed() || step === 'detail') show(current); else paint();
  const shown = dialog({ title: t('Paramètres'), body: root, ok: null, cancel: null, close: true, wide: true, className: 'settings-dlg', head: [back, state, said],
    // Retour et Échap, au téléphone : d'abord la liste des sections. Rien d'écrit ne se perd sans qu'on le dise.
    beforeClose: async (why) => {
      if (why !== 'x' && !tabbed() && step === 'detail') { await toList(); return false; }
      return leaveOk();
    },
    onOpen: () => {
      // Sur un grand écran : on peut chercher tout de suite. Au toucher, sans ouvrir le clavier de l'écran.
      const to = !tabbed() ? (step === 'list' ? nav.querySelector('.set-tab') : body.querySelector('h3'))
        : !ctx.section && !matchMedia('(pointer: coarse)').matches ? search : nav.querySelector('[aria-selected="true"]');
      to?.focus({ preventScroll: true });
      requestAnimationFrame(() => nav.querySelector(`[data-key="${current}"]`)?.scrollIntoView({ block: 'nearest' }));
    } });
  shown.finally(() => { compact.removeEventListener('change', relayout); onPrefsSync(null); clearTimeout(calm); clearTimeout(typing); });
  return shown;
}

// ----- règles : résumé lisible et éditeur -----
const FIELDS = [['from', 'De'], ['to', 'À ou Cc'], ['subject', 'Objet'], ['body', 'Corps du message']];
const OPS = [['contains', 'contient'], ['notcontains', 'ne contient pas'], ['is', 'est exactement']];
function describe(ctx, r) {
  const conds = (r.conds || []).filter((c) => c.value).map((c) => `${t(FIELDS.find((f) => f[0] === c.field)?.[1] || c.field)} ${t(OPS.find((o) => o[0] === c.op)?.[1] || c.op)} « ${c.value} »`);
  const acts = [];
  if (r.trash) acts.push(t('supprimer'));
  else if (r.move) acts.push(t('déplacer vers « {0} »', ctx.box(r.move) ? ctx.boxName(ctx.box(r.move)) : t('(dossier supprimé)')));
  if (r.read) acts.push(t('marquer comme lu'));
  if (r.flag) acts.push(t('ajouter un indicateur'));
  if (r.cat) acts.push(t('catégorie « {0} »', ctx.catName(r.cat)));
  return `${t('Si')} ${conds.join(r.match === 'any' ? ` ${t('ou')} ` : ` ${t('et')} `) || '…'} → ${acts.join(', ') || t('laisser dans la boîte de réception')}`;
}
// Ouvre l'éditeur ; renvoie true si la règle a été enregistrée. « fresh » : règle préremplie mais pas encore créée.
export async function editRule(ctx, rule, fresh = false) {
  const isNew = !rule || fresh;
  const r = JSON.parse(JSON.stringify(rule || { id: newId(), name: '', enabled: true, match: 'all', conds: [{ field: 'from', op: 'contains', value: '' }], stop: true }));
  const fail = (e) => toast(t(e?.message || 'Erreur'), { error: true });
  const sel = (options, value, onchange, extra = {}) => h('select.field', { onchange: (e) => onchange(e.target.value), ...extra }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
  const name = h('input.field', { type: 'text', value: r.name, placeholder: t('Nom de la règle'), maxlength: '80', oninput: () => { r.name = name.value; } });
  const condsEl = h('div.conds');
  const paintConds = () => condsEl.replaceChildren(...r.conds.map((c, i) => {
    const val = h('input.field', { type: 'text', value: c.value, placeholder: c.field === 'from' || c.field === 'to' ? 'nom@exemple.com' : t('texte à trouver'), oninput: () => { c.value = val.value; } });
    return h('div.cond',
      sel(FIELDS.map(([v, l]) => [v, t(l)]), c.field, (v) => { c.field = v; if (v === 'body') c.op = 'contains'; paintConds(); }, { 'aria-label': t('Champ') }),
      sel(OPS.filter(([v]) => c.field !== 'body' || v === 'contains').map(([v, l]) => [v, t(l)]), c.op, (v) => { c.op = v; }, { 'aria-label': t('Comparaison') }),
      val, ibtn('x', t('Retirer cette condition'), () => { r.conds.splice(i, 1); paintConds(); }, { disabled: r.conds.length === 1 }));
  }));
  paintConds();
  const boxes = ctx.flatBoxes().filter(({ box }) => box.role !== 'drafts');
  const check = (key, label) => h('label.inline', h('input.check', { type: 'checkbox', checked: !!r[key], onchange: (e) => { r[key] = e.target.checked; sync(); } }), h('span', label));
  const dest = sel([['', t('Ne pas déplacer')], ...boxes.map(({ box, depth }) => [box.id, '  '.repeat(depth) + ctx.boxName(box)])], r.move || '', (v) => { r.move = v || null; });
  const cat = sel([['', t('Aucune catégorie')], ...ctx.CATS.map(([key]) => [key, ctx.catName(key)])], r.cat || '', (v) => { r.cat = v || null; });
  const sync = () => { dest.disabled = !!r.trash; };
  sync();
  const save = async () => {
    const conds = r.conds.map((c) => ({ ...c, value: c.value.trim() })).filter((c) => c.value);
    if (!conds.length) { toast(t('Ajoutez au moins une condition avec un texte.'), { error: true }); condsEl.querySelector('input')?.focus(); return false; }
    try {
      if (!(await saveRule({ ...r, conds, name: r.name.trim() || conds[0].value }))) return false;
      toast(t('Règle « {0} » enregistrée', r.name.trim() || conds[0].value));
      return true;
    } catch (e) { fail(e); return false; }
  };
  return !!(await dialog({ title: isNew ? t('Nouvelle règle') : t('Modifier la règle'), ok: t('Enregistrer'), wide: true, save, onOpen: () => (r.name ? null : name.focus()),
    body: h('div.form-grid',
      h('label.stack', h('span', t('Nom')), name),
      h('div.stack', h('div.rule-when', h('span', t('Quand un message arrive et que')),
        sel([['all', t('toutes les conditions sont vraies')], ['any', t('au moins une condition est vraie')]], r.match, (v) => { r.match = v; }, { 'aria-label': t('Combinaison des conditions') })),
        condsEl, h('div', h('button.linkbtn', { type: 'button', onclick: () => { r.conds.push({ field: 'subject', op: 'contains', value: '' }); paintConds(); } }, t('+ Ajouter une condition')))),
      h('div.stack', h('span', t('Alors')),
        h('label.stack.thin', h('span.muted', t('Déplacer vers')), dest),
        h('label.stack.thin', h('span.muted', t('Catégoriser')), cat),
        h('div.checks', check('read', t('Marquer comme lu')), check('flag', t('Ajouter un indicateur')), check('trash', t('Supprimer (vers les éléments supprimés)')))),
      h('label.inline', h('input.check', { type: 'checkbox', checked: r.stop !== false, onchange: (e) => { r.stop = e.target.checked; } }), h('span', t('Ne pas appliquer les règles suivantes à ce message')))) }));
}

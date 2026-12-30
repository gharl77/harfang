// « Quoi de neuf » : ce qui change d'une version à l'autre, en mots simples et pour chacun — pas seulement pour l'administrateur.
// Montré une fois après une mise à jour (une notification « Voir »), et toujours dans Paramètres → À propos. Une nouveauté peut
// avoir un bouton « Essayer ».
// « for » : à qui elle parle — admin (l'administrateur, comptes locaux), gmail (un compte Gmail ouvert), imap (un serveur IMAP),
// offline (le mode hors ligne est offert), agenda (l'agenda ou les tâches), spell (le serveur a un correcteur), local (comptes locaux),
// home (Home Assistant permis). « go » : ce que fait « Essayer » (voir « newsAct » dans app.js). Les textes sont des
// clés de traduction (public/i18n.js).
import { h, t, toast, dialog, prefs, savePrefs } from './ui.js';

export const NEWS = [
  { version: '2026.12.19', items: [
    { title: 'Un agenda plus juste', text: 'Renommer une série renomme aussi ses dates déplacées, et ce que vous changez sur un autre appareil n’est plus perdu si la fiche était ouverte. Les répétitions rares tombent aux bonnes dates. Et une règle ou un expéditeur bloqué est réessayé si votre serveur de courriel était occupé.' },
  ] },
  { version: '2026.12.18', items: [
    { title: 'Des corrections un peu partout', text: 'Un message en attente, rouvert ou supprimé, ne part plus par erreur. Un déplacement refusé par le serveur est signalé. Les réunions répétées d’Outlook se modifient dans l’agenda, et déplacer une série n’en perd plus de dates.' },
  ] },
  { version: '2026.12.16', items: [
    { title: 'Prévenu quand un serveur ne répond plus', text: 'Si le serveur de courriel d’un compte qui vous prévient quand Harfang est fermé ne répond plus depuis quinze minutes, vos appareils le savent, puis apprennent son retour. Et Gmail s’ouvre plus vite après un redémarrage de Harfang.' },
  ] },
  { version: '2026.12.15', items: [
    { title: 'Les nouveaux courriels sans retard', text: 'Si un proxy placé devant votre serveur de courriel retenait les nouvelles, Harfang s’en aperçoit maintenant : les courriels s’affichent et s’annoncent sans tarder.' },
  ] },
  { version: '2026.12.14', items: [
    { title: 'Le bon nombre de non-lus, tout de suite', text: 'Le nombre de non-lus dans le titre de la fenêtre se corrige dès que vous revenez sur Harfang, même si votre serveur de courriel tarde à répondre.' },
  ] },
  { version: '2026.12.13', items: [
    { title: 'Des notifications plus fiables', text: 'Toucher une notification ouvre le message, même quand Harfang est déjà ouvert. Le nombre de non-lus dans le titre de la fenêtre suit ce que vous lisez ailleurs, et les rappels restent affichés jusqu’à ce que vous les traitiez.' },
  ] },
  { version: '2026.12.12', items: [
    { title: 'Plus de sécurité', text: 'Activer la validation en deux étapes, ou ajouter une clé d’accès sur une session ouverte depuis un moment, redemande maintenant votre mot de passe. Un courriel ne peut plus glisser d’image de pistage dans vos réponses, et le jeton Home Assistant se retire avec vos autres sessions quand vous changez de mot de passe.' },
  ] },
  { version: '2026.12.11', items: [
    { title: 'L’intégration Home Assistant', text: 'Plus de YAML : dans Home Assistant, ajoutez l’intégration Harfang (par le Marketplace) avec l’adresse et le jeton que Harfang vous donne. Elle les vérifie, et redemande le jeton s’il est remplacé.', for: 'home', go: 'settings:maison' },
  ] },
  { version: '2026.12.10', items: [
    { title: 'Ma journée', text: 'Le bouton soleil, en haut, ou la touche D : à droite de la boîte de réception, les événements, les tâches et les messages « À faire » du jour. Glissez-y un message pour en faire un événement ou une tâche.', go: 'journee' },
    { title: 'Le résumé du matin', text: 'Chaque matin, à l’heure que vous choisissez, une notification dit ce qui vous attend : événements, tâches, relances, non-lus. Un toucher ouvre « Ma journée ».', for: 'local', go: 'settings:notif' },
    { title: 'Home Assistant', text: 'Home Assistant peut afficher vos non-lus, vos événements et vos tâches du jour, ou réagir quand un courriel arrive de quelqu’un que vous suivez. Ajoutez-y l’intégration Harfang avec le jeton que Harfang vous donne.', for: 'home', go: 'settings:maison' },
  ] },
  { version: '2026.12.9', items: [
    { title: 'Les onglets de Gmail', text: 'Dans la boîte de réception, des onglets — Principale, Promotions, Réseaux sociaux, Notifications, Forums — montrent ce que Gmail a rangé dans chacun. Le bouton de tri les masque.', for: 'gmail', go: 'gmail' },
    { title: 'Ajouter en mots simples', text: 'Dans l’agenda et les tâches, écrivez « Dentiste mardi 14 h 30 » ou « Payer le loyer le 1er du mois » : Harfang comprend le jour, l’heure et la répétition, et vous les montre avant d’enregistrer.', for: 'agenda', go: 'agenda' },
    { title: 'Faire le ménage', text: 'Depuis un message, « Faire le ménage… » range tout ce que vous envoie un expéditeur, ou ne garde que son message le plus récent, ou ceux des derniers jours ; Harfang continue pour ce qui arrive ensuite.', go: 'settings:rules' },
    { title: 'Plusieurs adresses d’envoi', text: 'Pour un compte IMAP, ajoutez vos autres adresses — un alias de Gmail, par exemple — dans les réglages du compte : « De » les propose, et une réponse part de l’adresse qui a reçu le message.', for: 'imap', go: 'settings:account' },
    { title: 'Le correcteur', text: 'En écrivant, les fautes d’orthographe, de grammaire et de style sont soulignées ; un clic sur l’une d’elles, ou F7, propose quoi mettre à la place. C’est le correcteur LanguageTool de ce serveur.', for: 'spell', go: 'settings:write' },
    { title: 'Ouverture instantanée', text: 'Sur un appareil qui garde le courrier pour le mode hors ligne, Harfang s’ouvre aussitôt sur ce qu’il garde, puis se met à jour.', for: 'offline', go: 'settings:offline' },
    { title: 'Plus rapide après une mise à jour', text: 'Harfang se souvient de vos dossiers d’un démarrage à l’autre : après une mise à jour, il ne relit que ce qui a changé.', for: 'imap' },
    { title: 'La vitesse, mesurée', text: 'Administration dit combien de temps chacun attend pour ouvrir Harfang, une liste ou un courriel, chercher et envoyer.', for: 'admin', go: 'settings:admin' },
    { title: 'Les sauvegardes, copiées ailleurs', text: 'Chaque nuit, la sauvegarde peut partir vers un autre disque, un partage du réseau ou un serveur WebDAV, chiffrée si vous le voulez.', for: 'admin', go: 'settings:admin' },
  ] },
];

const parts = (v) => String(v || '').split('-')[0].split('.').map((n) => Number(n) || 0);
// « a » vient-elle après « b » ? (année.mois.numéro ; un « -beta » ne compte pas)
export const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const same = (a, b) => !newer(a, b) && !newer(b, a);
// Les nouveautés d'après « from » (sans elle ; toutes si elle manque) jusqu'à « to » comprise, la plus récente d'abord, et seulement
// celles qui parlent à cette personne.
export function newsFor(from, to, fits = () => true) {
  return NEWS.filter((n) => !newer(n.version, to) && (!from || newer(n.version, from)))
    .sort((a, b) => (newer(a.version, b.version) ? -1 : 1))
    .map((n) => ({ ...n, items: n.items.filter((i) => !i.for || fits(i.for)) })).filter((n) => n.items.length);
}
// Ce que la page sait faire pour « Essayer », et à qui parle chaque nouveauté : app.js les donne au démarrage.
export const newsHooks = { fits: () => true, act: () => {} };

export function showNews(list, act = newsHooks.act) {
  const body = list.map((n) => h('section.news-version', h('h3', t('Version {0}', n.version)),
    ...n.items.map((i) => h('div.news-item', h('b', t(i.title)), h('p', t(i.text)),
      i.go ? h('button.btn', { type: 'button', 'data-go': i.go, onclick: (e) => { e.currentTarget.closest('dialog')?.close(); act(i.go); } }, t('Essayer')) : null))));
  return dialog({ title: t('Quoi de neuf'), body, ok: t('Fermer'), cancel: false, close: true, className: 'news' });
}
// Après une mise à jour : une fois par personne (le repère suit la personne d'un appareil à l'autre), une notification « Voir ».
// Quelqu'un qui n'a encore rien vu voit les nouveautés de cette version-ci.
export function tellNews(version, fits = newsHooks.fits, act = newsHooks.act) {
  if (!version || !parts(version)[0]) return false;
  const seen = prefs.newsSeen || '';
  if (seen && !newer(version, seen)) return false;
  prefs.newsSeen = version; savePrefs();
  const list = seen ? newsFor(seen, version, fits) : newsFor('', version, fits).filter((n) => same(n.version, version));
  if (!list.length) return false;
  toast(t('Du nouveau dans Harfang {0}.', version), { timeout: 20000, action: { label: t('Voir'), fn: () => showNews(list, act) } });
  return true;
}

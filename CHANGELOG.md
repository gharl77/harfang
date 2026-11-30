# Journal des versions · Changelog

Les versions suivent le format `année.mois.numéro`. · Versions follow `year.month.number`.

## À venir · Unreleased

La correction de la 2026.11.6 était incomplète : elle ne traitait qu'une partie des messages coupés.

- **Message coupé** : un courriel s'affiche maintenant en entier même si son gabarit impose sa hauteur avec « !important », ou si une de ses images externes tarde ou ne répond jamais (Harfang attendait toutes les images avant d'ajuster le message). Une image reçue après coup est prise en compte aussitôt.
- **Message sans fin** : un courriel qui suit la hauteur de l'écran (« 100vh ») ne s'allonge plus indéfiniment.
- **Liste des messages** : un « 0 » apparaissait à la fin de chaque objet depuis la 2026.11.4 ; il a disparu, aussi des captures de la documentation.
- **Essais** : quatre contrôles ajoutés (38), joués sur les gabarits fautifs ; les messages qui leur servent ne paraissent pas dans la démonstration.

The fix in 2026.11.6 was incomplete: it only handled some of the messages that were cut off.

- **Message cut off**: an email is now shown in full even when its template forces its height with "!important", or when one of its external images is slow or never answers (Harfang waited for every image before sizing the message). An image that arrives later is taken into account at once.
- **Endless message**: an email that follows the height of the screen ("100vh") no longer grows forever.
- **Message list**: a "0" had been showing at the end of every subject since 2026.11.4; it is gone, from the documentation screenshots too.
- **Tests**: four checks added (38), run on the faulty templates; the messages they use do not appear in the demo.

## 2026.11.6 — 29 novembre 2026

- **Message coupé sur téléphone** : un courriel dont le gabarit impose une hauteur de 100 % à la page (avis bancaires, infolettres) s'affichait tronqué après son bandeau, ou s'allongeait sans fin. Il s'affiche maintenant en entier.

- **Message cut off on a phone**: an email whose template forces the page to 100% height (bank notices, newsletters) was shown truncated after its banner, or grew endlessly. It is now shown in full.

## 2026.11.5 — 29 novembre 2026

Version de consolidation, avec une nouvelle section dans les réglages.

- **Réglages → À propos** : la version de Harfang, le mode de fonctionnement, le compte ouvert et ce qu'il offre, les liens vers le guide, les nouveautés et le code source. Un bouton copie ce qu'il faut joindre à un signalement de problème, sans adresse ni nom.
- **Revue du code, côté serveur** : un message plus ancien n'est plus annoncé comme nouveau quand on lit le plus récent ; une validation en deux étapes active ne peut plus être remplacée sans mot de passe ; les demandes répétées du mot de passe sont limitées ; un refus passager du serveur ne coupe plus l'écoute d'un compte ; les réglages d'un compte restent accessibles quand son serveur ne répond pas ; la liste des serveurs permis vaut aussi pour les adresses de contacts et d'agenda ; renommer ou supprimer un dossier IMAP ne vide plus l'index d'un dossier voisin au nom plus long.
- **Revue du code, côté interface** : un envoi encore retenu par le délai d'annulation part avant un changement de compte, au lieu d'échouer ; fermer la page pendant ce délai demande confirmation ; reporter un message fonctionne aussi sur les serveurs qui rangent tous les dossiers sous la boîte de réception ; une date de report passée est signalée ; un lien « mailto: » mal encodé n'empêche plus d'écrire.
- **Essais de l'interface** dans un vrai navigateur (34 parcours), en plus des essais du serveur ; analyse statique de tout le code.
- **Code réorganisé** en modules plus petits, sans changement de comportement.

Consolidation release, with a new settings section.

- **Settings → About**: the Harfang version, how it is running, the open account and what it offers, links to the guide, the changelog and the source code. A button copies what to attach to a problem report, with no address or name.
- **Code review, server side**: an older message is no longer announced as new when the latest one is read; an active two-step verification can no longer be replaced without the password; repeated password prompts are rate-limited; a passing refusal from the server no longer stops an account from listening; an account's settings stay reachable when its server does not answer; the allowed-servers list also covers contacts and calendar addresses; renaming or deleting an IMAP folder no longer clears the index of a neighbour with a longer name.
- **Code review, interface side**: a send still held by the undo delay leaves before an account switch instead of failing; closing the page during that delay asks for confirmation; snoozing also works on servers that keep every folder under the inbox; a snooze date in the past is reported; a badly encoded "mailto:" link no longer prevents writing.
- **Interface tests** in a real browser (34 flows), on top of the server tests; static analysis of all the code.
- **Code reorganized** into smaller modules, with no change in behaviour.

## 2026.11.4 — 29 novembre 2026

- **Reporter un message** : il quitte la boîte de réception et y revient, non lu, à l'heure choisie.
- **Envois programmés** : la liste de ce qui attend, avec annulation.
- **Toutes les boîtes** : recherche avec les mêmes opérateurs que dans une boîte.
- **Plusieurs comptes** : un filet à la couleur du compte ouvert ; la signature suit le compte d'envoi.
- **Mémoire** : plafond de l'index d'un compte (`MAIL_INDEX_LIMIT`).
- **Documentation** : guide pas à pas pour la connexion par Microsoft ou Google.

- **Snoozing a message**: it leaves the inbox and comes back, unread, at the chosen time.
- **Scheduled sends**: the list of what is waiting, with cancellation.
- **All inboxes**: search with the same operators as in a mailbox.
- **Several accounts**: a line in the open account's color; the signature follows the sending account.
- **Memory**: a limit on one account's index (`MAIL_INDEX_LIMIT`).
- **Documentation**: a step-by-step guide to signing in through Microsoft or Google.

## 2026.11.3 — 29 novembre 2026

- **Téléphone** : la rangée des comptes ne se fait plus écraser par une longue liste de dossiers ; elle reste en haut du tiroir, et les comptes sont aussi offerts dans le menu en haut à droite.
- **Validation en deux étapes** : un code QR à lire avec l'application d'authentification.
- **Envoyer plus tard**, quand le serveur de courriel sait retenir un message (JMAP, par exemple Stalwart).
- **Toutes les boîtes** : « Annuler » après un archivage ou une suppression ; la vue et les non-lus des autres comptes se tiennent à jour seuls.
- **Comptes de courriel** : un compte qui ne s'ouvre pas est signalé sur place, sans quitter celui qu'on lisait ; ordre par glisser-déposer ; adresses des contacts et de l'agenda modifiables ; les pièces jointes suivent un changement de compte d'envoi.
- **Administration** : état du service (mémoire, comptes à l'écoute, appareils, dernières notifications, avertissements) ; restauration d'une sauvegarde depuis les réglages.
- **Règles sur un serveur IMAP** : les dossiers sont nommés avec le séparateur du serveur.
- **Documentation** : les trois façons d'installer, et la construction de l'image soi-même.

- **Phone**: the account row is no longer squashed by a long folder list; it stays at the top of the drawer, and accounts are also offered in the top-right menu.
- **Two-step verification**: a QR code to scan with the authenticator app.
- **Send later**, when the mail server can hold a message (JMAP, for example Stalwart).
- **All inboxes**: “Undo” after archiving or deleting; the view and the other accounts' unread counts refresh on their own.
- **Mail accounts**: an account that cannot be opened is reported in place, without leaving the one being read; drag-and-drop ordering; editable contacts and calendar addresses; attachments follow a change of sending account.
- **Administration**: service status (memory, listening accounts, devices, latest notifications, warnings); restoring a backup from the settings.
- **Rules on an IMAP server**: folders are named with the server's own separator.
- **Documentation**: the three ways to install, and building the image yourself.

## 2026.11.2 — 29 novembre 2026

Harfang s'ouvre aux autres serveurs de courriel et à plusieurs comptes. Une installation existante continue de fonctionner sans rien changer.

- **Comptes locaux et plusieurs boîtes** : sans `JMAP_URL` ni `IMAP_HOST`, chaque personne se connecte à Harfang et y rattache plusieurs comptes de courriel (JMAP ou IMAP), chacun avec un titre et une pastille de couleur ; barre de comptes, vue « Toutes les boîtes », administrateur qui crée et gère les personnes et peut limiter les serveurs permis. Les mots de passe de courriel sont gardés chiffrés dans une base SQLite. Connexion par Microsoft ou Google (OAuth) pour Outlook.com, Hotmail, Microsoft 365 et Gmail. Notifications application fermée pour tous les comptes, Gmail compris, envoyées par Harfang lui-même (option par compte). Validation en deux étapes, invitations par lien, journal des connexions, sauvegarde téléchargeable, reprise des réglages d'une installation à serveur fixé.
- **Serveurs IMAP et SMTP** : Harfang fonctionne maintenant avec Dovecot, mailcow, Mailu, Gmail, iCloud et la plupart des hébergeurs (`IMAP_HOST`, `SMTP_HOST`). Lecture, dossiers, conversations, recherche, catégories, brouillons, pièces jointes, envoi et arrivée en direct ; les règles passent par ManageSieve quand le serveur l'offre, les contacts et l'agenda par CardDAV et CalDAV quand leurs adresses sont indiquées.
- **Autres serveurs JMAP** : connexion par jeton d'accès (Fastmail), adresse de session complète acceptée dans `JMAP_URL`, adresses de téléchargement hors du serveur principal respectées.
- **Identité d'envoi** réglable dans Réglages → Compte en mode IMAP (nom affiché, adresse).
- **Réglages regroupés** par sujet (Affichage, Courriel, Harfang) ; les notifications ont leur propre section, et les sections sans objet pour le serveur sont masquées.
- `MAIL_TLS_INSECURE` remplace `JMAP_TLS_INSECURE` (toujours accepté).
- L'image contient maintenant deux bibliothèques (imapflow, nodemailer), utilisées seulement pour les comptes IMAP.
- **À savoir** : la connexion par Microsoft ou Google, les contacts et l'agenda d'iCloud et la remise des notifications par Apple et Google n'ont pas encore été essayés avec ces vrais services ; le reste est couvert par des essais automatiques contre de vrais serveurs (Dovecot, Radicale) et par l'usage sur Stalwart et Gmail.

Harfang opens up to other mail servers and to several accounts. An existing installation keeps working with nothing to change.

- **Local accounts and several mailboxes**: without `JMAP_URL` or `IMAP_HOST`, each person signs in to Harfang and attaches several mail accounts (JMAP or IMAP), each with a title and a colored badge; account bar, “All inboxes” view, an administrator who creates and manages people and can restrict the allowed servers. Mail passwords are kept encrypted in a SQLite database. Sign-in through Microsoft or Google (OAuth) for Outlook.com, Hotmail, Microsoft 365 and Gmail. Closed-app notifications for every account, Gmail included, sent by Harfang itself (a per-account option). Two-step verification, invitation links, sign-in log, downloadable backup, pick-up of the settings of a fixed-server installation.
- **IMAP and SMTP servers**: Harfang now works with Dovecot, mailcow, Mailu, Gmail, iCloud and most hosting providers (`IMAP_HOST`, `SMTP_HOST`). Reading, folders, conversations, search, categories, drafts, attachments, sending and live arrival; rules go through ManageSieve when the server offers it, contacts and calendar through CardDAV and CalDAV when their addresses are given.
- **Other JMAP servers**: sign-in with an access token (Fastmail), full session address accepted in `JMAP_URL`, download addresses outside the main server respected.
- **Sending identity** adjustable in Settings → Account in IMAP mode (display name, address).
- **Settings grouped** by subject (Display, Mail, Harfang); notifications have their own section, and sections that do not apply to the server are hidden.
- `MAIL_TLS_INSECURE` replaces `JMAP_TLS_INSECURE` (still accepted).
- The image now includes two libraries (imapflow, nodemailer), used only for IMAP accounts.
- **Good to know**: sign-in through Microsoft or Google, iCloud contacts and calendar, and notification delivery by Apple and Google have not yet been tried against those real services; the rest is covered by automated checks against real servers (Dovecot, Radicale) and by use on Stalwart and Gmail.

## 2026.11.1 — 28 novembre 2026

Première version publique.

- **Lecture** : trois volets (dossiers, liste, lecture), conversations regroupées, images externes bloquées par défaut, aperçu des pièces jointes, invitations de calendrier, désabonnement.
- **Organisation** : supprimer, archiver, déplacer, indésirable, indicateur, épingler, catégories de couleur, dossiers favoris, tri et filtres, avec « Annuler ».
- **Rédaction** : répondre, transférer, mise en forme, images dans le texte, pièces jointes, brouillons automatiques, signatures, modèles, annulation de l'envoi.
- **Règles** : classement automatique à plusieurs conditions et actions ; expéditeurs bloqués et approuvés ; réponse d'absence.
- **Recherche** dans le dossier ou partout, avec opérateurs.
- **Contacts et agenda** : carnet du serveur, import vCard, vues mois et semaine.
- **En direct** : nouveaux courriels sans recharger, notifications même application fermée.
- **Téléphone** : affichage plein écran, gestes, installation sur l'écran d'accueil.
- **Réglages** gardés sur le serveur et suivis d'un appareil à l'autre.
- **Look « BD »** : style nocturne et style clair, polices embarquées ; le contenu des courriels n'est jamais modifié.
- **Exploitation** : journal du conteneur à quatre niveaux, mode débogage dans le navigateur, rechargement automatique après une mise à jour.
- Interface bilingue (français / anglais).

First public release.

- **Reading**: three panes (folders, list, reading), grouped conversations, external images blocked by default, attachment preview, calendar invitations, unsubscribe.
- **Organizing**: delete, archive, move, junk, flag, pin, color categories, favorite folders, sorting and filters, with undo.
- **Writing**: reply, forward, formatting, images in the text, attachments, automatic drafts, signatures, templates, undo send.
- **Rules**: automatic filing with several conditions and actions; blocked and safe senders; out-of-office reply.
- **Search** in the folder or everywhere, with operators.
- **Contacts and calendar**: the server's address book, vCard import, month and week views.
- **Live**: new mail without reloading, notifications even when the app is closed.
- **Phone**: full-screen layout, gestures, Home Screen installation.
- **Settings** kept on the server and following you from one device to another.
- **Comic look**: night and light styles, embedded fonts; email content is never altered.
- **Operations**: four-level container log, browser debug mode, automatic reload after an update.
- Bilingual interface (English / French).

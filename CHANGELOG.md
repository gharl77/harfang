# Journal des versions · Changelog

Les versions suivent le format `année.mois.numéro`. · Versions follow `year.month.number`.

## 2026.12.19 — 30 décembre 2026

Douze corrections mineures, suite de la même relecture du code. · Twelve minor fixes, from the same code review.

- **Corrections** :
  - Règles et expéditeurs bloqués : un classement que le serveur ne peut pas faire sur le moment est repris aux passages suivants,
    pendant un jour. En IMAP, un dossier qui refuse un message ne retient plus ceux qui vont ailleurs.
  - Déplacer un message vers un autre compte qui l'a déjà, mais à la corbeille : il en est sorti avant que l'original parte.
  - Écoute coupée pendant une panne : la rallumer n'annonce plus un faux retour du serveur.
  - IMAP : le nombre de non-lus n'est plus trop bas un moment après l'effacement de messages par un autre logiciel.
  - Agenda, séries : renommer une série renomme aussi ses dates déplacées ; ce qu'un autre appareil a changé pendant que la fiche
    était ouverte n'est plus perdu ; une date qui a son propre fuseau se déplace à la bonne heure ; une série aux deux semaines
    ne se décale plus quand on change sa fin ; une date déclinée le reste.
  - Agenda, répétitions : une règle qui répète l'heure du début (`BYHOUR`) garde ses jours et sa fin ; les règles annuelles
    rares (« la semaine 20 », « le 100e jour », « tous les vendredis 13 ») donnent les bonnes dates.
  - Agendas importés : un accent coupé en deux par le repli des lignes est recollé.
- **Fixes**:
  - Rules and blocked senders: filing the server cannot do at that moment is tried again on later passes, for one day. With IMAP, a
    folder that refuses a message no longer holds back those going elsewhere.
  - Moving a message to another account that already has it, but in the trash: it is taken out before the original leaves.
  - Listening turned off during an outage: turning it back on no longer announces a false recovery.
  - IMAP: the unread count is no longer too low for a moment after another program expunges messages.
  - Calendar, series: renaming a series also renames its moved dates; what another device changed while the form was open is no
    longer lost; a date with its own time zone moves to the right time; a biweekly series no longer shifts when its end changes;
    a declined date stays declined.
  - Calendar, repeats: a rule that repeats the start time (`BYHOUR`) keeps its days and its end; rare yearly rules (“week 20”,
    “the 100th day”, “every Friday the 13th”) give the right dates.
  - Imported calendars: an accented letter split in two by line folding is put back together.

## 2026.12.18 — 30 décembre 2026

Dix-sept corrections, à la suite d'une relecture du code. · Seventeen fixes, following a code review.

- **Corrections** :
  - Courriels en attente (sans réseau) : un message rouvert par « Modifier » ou supprimé pendant que les autres partent ne part
    plus, et ne revient pas. Un message en train de partir ne se modifie ni ne se supprime.
  - Réponse perdue pendant le délai d'annulation : Harfang ne dit plus qu'un message n'est pas parti quand il n'en sait rien.
  - IMAP : un déplacement, une suppression ou une marque que le serveur refuse est signalé, au lieu de sembler réussi.
  - Écoute : une écoute retirée pendant sa première vérification s'arrête pour de bon (elle pouvait annoncer en double) ; une panne
    qui survient pendant l'écoute est annoncée, aussi en IMAP et derrière un proxy ; un avis de panne retardé ne part plus après
    le retour du serveur.
  - Règles : un message dont le texte ne peut pas être lu n'est plus classé par « ne contient pas » ; il est revu plus tard.
  - Ménage : plus de 500 messages d'un même expéditeur, ou plus de huit ménages, sont traités par étapes. Un refus du serveur
    s'écrit au journal (`menage.refus`).
  - Agenda : les séries d'Outlook (fuseaux « Eastern Standard Time ») se modifient ; un événement sans fuseau le reste ; un fuseau
    décrit par l'invitation est respecté ; déplacer une série n'en perd plus la dernière date et ne change plus de jour ses
    dates déplacées ; une date d'une journée entière dans une série à heure fixe (ou l'inverse) s'affiche bien.
- **Sécurité** (comptes locaux) :
  - Le serveur d'un compte ajouté par une autre personne que l'administrateur est vérifié à chaque connexion, et non seulement à
    l'ajout : si son nom se met à mener au réseau de la maison, la connexion est refusée (journal : `comptes.adresse-privee`).
    Un serveur d'agenda ou de contacts ne peut plus y renvoyer non plus. Les serveurs de la maison déjà en usage continuent.
- **Fixes**:
  - Waiting mail (offline): a message reopened with “Edit” or deleted while the others are leaving no longer leaves, and does not
    come back. A message being sent can be neither edited nor deleted.
  - Answer lost during the undo delay: Harfang no longer says a message was not sent when it cannot know.
  - IMAP: a move, deletion or flag the server refuses is reported, instead of looking successful.
  - Listening: a listener removed during its first check really stops (it could announce twice); an outage that begins while
    listening is announced, with IMAP and behind a proxy too; a delayed outage alert no longer goes out once the server is back.
  - Rules: a message whose text cannot be read is no longer filed by “does not contain”; it is looked at again later.
  - Clean-up: more than 500 messages from one sender, or more than eight clean-ups, are handled in steps. A refusal by the server
    is written to the log (`menage.refus`).
  - Calendar: Outlook series (“Eastern Standard Time” zones) can be changed; an event with no time zone keeps none; a zone
    described by the invitation is honoured; moving a series no longer loses its last date nor changes the day of its moved
    dates; an all-day date in a timed series (or the reverse) is shown properly.
- **Security** (local accounts):
  - The server of an account added by anyone other than the administrator is checked at each connection, not only when added: if
    its name starts leading to the home network, the connection is refused (log: `comptes.adresse-privee`). A calendar or contacts
    server can no longer redirect there either. Home servers already in use keep working.

## 2026.12.17 — 30 décembre 2026

Retour à l'écoute en direct sans appareil abonné. · Back to live listening with no subscribed device.

- **Corrections** :
  - Sans appareil abonné aux notifications, l'écoute reste en direct, comme avant 2026.12.16. La vérification toutes les
    cinq minutes se reconnectait chaque fois au serveur de courriel : environ 480 connexions par jour à Gmail, contre une
    quarantaine pour une connexion qui attend. Sans appareil, Harfang ne lit toujours ni n'envoie rien.
- **Fixes**:
  - With no device subscribed to notifications, listening stays live, as before 2026.12.16. The check every five minutes
    reconnected to the mail server each time: about 480 connections a day to Gmail, against about forty for one waiting
    connection. With no device, Harfang still reads and sends nothing.

## 2026.12.16 — 16 décembre 2026

Pannes signalées, écoute plus sobre, Gmail plus rapide après un redémarrage. · Outages reported, lighter listening, faster Gmail after a restart.

- **Améliorations** :
  - Comptes à l'écoute : si leur serveur de courriel ne répond plus depuis quinze minutes, vos appareils en sont prévenus,
    puis de son retour (journal : `ecoute.injoignable`, `ecoute.retablie`). Pendant la panne, Harfang réessaie moins souvent.
  - Sans appareil abonné aux notifications, Harfang ne garde plus de connexion ouverte au serveur de courriel : il passe
    toutes les cinq minutes, et l'écoute en direct reprend dès qu'un appareil s'abonne.
  - Gmail relié par OAuth, après un redémarrage : la mémoire des dossiers sert aussi à la boîte de réception que l'écoute
    avait déjà lue. La première ouverture n'a plus à tout relire chez Google.
- **Improvements**:
  - Listening accounts: if their mail server has not answered for fifteen minutes, your devices are told, then told when
    it is back (log: `ecoute.injoignable`, `ecoute.retablie`). During the outage, Harfang retries less often.
  - With no device subscribed to notifications, Harfang no longer keeps a connection open to the mail server: it checks
    every five minutes, and live listening resumes as soon as a device subscribes.
  - Gmail linked through OAuth, after a restart: the folder memory now also serves the inbox the listener had already read.
    The first opening no longer has to read everything again from Google.

## 2026.12.15 — 12 décembre 2026

Nouveaux courriels sans retard derrière un proxy. · New mail without delay behind a proxy.

- **Corrections** :
  - Serveur JMAP derrière un proxy qui retient le flux en direct (nginx et Nginx Proxy Manager, d'origine) : les nouveaux
    courriels s'affichent et s'annoncent sans tarder. Avant, les notifications pouvaient arriver cinq minutes en retard, et la
    page reprenait son flux toutes les deux minutes. Harfang le reconnaît, demande le flux autrement et l'écrit au journal
    (`direct.retenu`) ; la documentation dit quoi régler dans le proxy.
- **Fixes**:
  - JMAP server behind a proxy that holds back the live stream (nginx and Nginx Proxy Manager, by default): new mail shows up
    and is announced without delay. Before, notifications could be five minutes late, and the page reopened its stream every
    two minutes. Harfang notices, asks for the stream another way and logs it (`direct.retenu`); the documentation says what
    to set in the proxy.

## 2026.12.14 — 12 décembre 2026

Nombre de non-lus dans le titre. · Unread count in the title.

- **Corrections** :
  - Le nombre de non-lus du titre se corrige dès que l'on revient sur la page, sans attendre les règles ni le ménage. Si le
    serveur de courriel tarde ou échoue, il est redemandé quelques secondes plus tard ; avant, le titre pouvait garder un
    nombre périmé pendant cinq minutes ou plus. Page sous les yeux, les nombres sont relus chaque minute.
- **Fixes**:
  - The unread count in the title is corrected as soon as you come back to the page, retried within seconds when the mail
    server is slow or fails, and read again every minute while the page is visible.

## 2026.12.13 — 11 décembre 2026

Notifications et nombre de non-lus. · Notifications and unread count.

- **Corrections** :
  - Cliquer une notification alors que Harfang est déjà ouvert ouvre bien le message. Avant, si l'on avait cliqué dans le
    corps d'un message, Chrome, Opera et Edge transmettaient la demande à ce cadre plutôt qu'à Harfang, et rien ne s'ouvrait.
    Une mise à jour qui recharge la page à ce moment-là rouvre aussi le message demandé.
  - Le nombre de non-lus dans le titre de la fenêtre se met à jour : une page restée en arrière-plan relit les nombres de
    ses dossiers toutes les deux minutes, et en revenant au courrier depuis l'agenda, les tâches, les contacts ou
    « Toutes les boîtes ». Les messages marqués « supprimés » par un autre logiciel, mais pas encore effacés, ne comptent
    plus. Un message lu dans Harfang l'est aussitôt pour les autres appareils ouverts.
  - Le titre garde le nom de la vue ouverte (Agenda, Tâches, Contacts) au lieu de repasser à « Boîte de réception ».
  - Le nombre sur l'icône, avec plusieurs comptes, attend d'avoir relu tous les comptes ; celui qu'annonce une
    notification tient compte des messages rangés par le tri des nouveaux expéditeurs.
  - Les rappels (« Me rappeler si personne ne répond », « À faire ») ne disparaissent plus d'eux-mêmes quelques secondes
    après leur arrivée ; les notifications des autres comptes se retirent quand leur message est lu.
  - Une arrivée n'est plus perdue quand c'est une fenêtre de rédaction séparée qui a le focus.
- **Fixes**:
  - Clicking a notification while Harfang is already open does open the message. Before, if one had clicked inside a
    message's body, Chrome, Opera and Edge handed the request to that frame instead of Harfang, and nothing opened. An
    update that reloads the page at that moment also reopens the requested message.
  - The unread count in the window title stays current: a page left in the background rereads its folder counts every
    two minutes, and on coming back to mail from the calendar, tasks, contacts or "All inboxes". Messages marked
    "deleted" by another program, but not yet erased, no longer count. A message read in Harfang is at once read for the
    other open devices.
  - The title keeps the name of the open view (Calendar, Tasks, Contacts) instead of going back to "Inbox".
  - The number on the icon, with several accounts, waits until all accounts have been reread; the one a notification
    announces takes into account messages moved by new-sender screening.
  - Reminders ("Remind me if nobody replies", "To do") no longer vanish on their own a few seconds after arriving;
    notifications of other accounts are removed once their message is read.
  - An arrival is no longer lost when a separate compose window has the focus.

## 2026.12.12 — 9 décembre 2026

Audit de sécurité et de fiabilité. · Security and reliability audit.

- **Sécurité** :
  - Une personne autre que l'administrateur ne peut plus donner, pour un compte de courriel, de contacts ou d'agenda, un
    serveur du réseau de la maison ou ce serveur lui-même, sauf s'il est permis par son nom (ou avec `MAIL_PRIVATE=on`).
    Les adresses annoncées par un serveur JMAP, ses redirections et celles d'un serveur CardDAV/CalDAV ne mènent plus au
    réseau de la maison ni à un domaine étranger.
  - Le premier lancement fait depuis Internet demande le code d'installation écrit au journal (ou `SETUP_CODE`).
  - Activer la validation en deux étapes, et ajouter une clé d'accès sur une session ouverte depuis plus d'un quart
    d'heure, redemandent le mot de passe.
  - Le jeton Home Assistant est retiré avec les sessions (nouveau mot de passe, déconnexion des autres appareils,
    réinitialisation).
  - Un courriel ne peut plus glisser une image de pistage dans une réponse ou un transfert.
  - Une invitation ne sert qu'une fois, même envoyée deux fois en même temps.
  - Notifications : seuls les vrais services de notifications sont joints, sans suivre de redirection.
  - Copie de sauvegarde WebDAV en `http` : seulement vers un serveur du réseau local.
  - Les noms de fichiers envoyés en lien ne peuvent plus inverser leur sens d'affichage.
  - Des limites contre les demandes démesurées : vérifications de mots de passe en file, logos BIMI, en-têtes d'un
    courriel, lectures de messages en lot.
- **Fiabilité** :
  - Après « Annuler l'envoi », l'attente du résultat tournait sans fin et gardait les identifiants en mémoire.
  - Un fuseau horaire invalide dans les réglages d'une personne bloquait le résumé du matin des suivantes.
  - Transfert entre comptes : un message n'est jugé déjà copié que si sa taille concorde aussi.
- **Security**:
  - People other than the administrator can no longer give, for a mail, contacts or calendar account, a server on the
    home network or this server itself, unless allowed by name (or with `MAIL_PRIVATE=on`). Addresses announced by a JMAP
    server, its redirects and those of a CardDAV/CalDAV server no longer lead to the home network or a foreign domain.
  - A first launch done from the Internet asks for the setup code written in the log (or `SETUP_CODE`).
  - Turning on two-step verification, and adding a passkey on a session opened more than a quarter of an hour ago, ask
    for the password again.
  - The Home Assistant token is removed along with sessions (new password, signing out other devices, reset).
  - An email can no longer slip a tracking image into a reply or forward.
  - An invitation works only once, even when sent twice at the same time.
  - Notifications: only real push services are reached, without following redirects.
  - WebDAV backup copy over `http`: only to a server on the local network.
  - Names of files sent as links can no longer reverse their display direction.
  - Limits against oversized requests: queued password checks, BIMI logos, email headers, batch message reads.
- **Reliability**:
  - After "Undo send", waiting for the result looped forever and kept the credentials in memory.
  - An invalid time zone in one person's settings blocked the morning summary of the following ones.
  - Transfer between accounts: a message counts as already copied only if its size matches too.

## 2026.12.11 — 5 décembre 2026

- **Intégration Home Assistant** : Harfang s'ajoute depuis l'interface de Home Assistant, sans YAML (dépôt
  `gharl77/harfang-homeassistant`, par le Marketplace) : l'adresse et le jeton sont vérifiés avant d'être gardés, et un
  jeton remplacé est redemandé. **Paramètres → Home Assistant** en donne les étapes, l'adresse à copier (celle du réseau
  local, quand le nom public mène à une adresse Tailscale par exemple) et le jeton ; la configuration YAML n'y est plus.
- **Home Assistant integration**: Harfang is added from the Home Assistant interface, without YAML (repository
  `gharl77/harfang-homeassistant`, through the Marketplace): the address and token are checked before being kept, and a
  replaced token is asked for again. **Settings → Home Assistant** gives the steps, the address to copy (the local network
  one, when the public name leads to a Tailscale address for example) and the token; the YAML configuration is gone.

## 2026.12.10 — 5 décembre 2026

Trois nouveautés : Ma journée, le résumé du matin et Home Assistant.

- **Ma journée** : le bouton soleil, en haut (ou la touche `D`), ouvre à droite de la boîte de réception les événements du
  jour (tous les comptes, agendas abonnés et anniversaires, sans les calendriers cachés), les tâches dues ou en retard et
  les messages « À faire » du jour. Un message glissé sur « Agenda » ou « Tâches » ouvre le formulaire d'un événement ou
  d'une tâche, rempli d'après lui. Une colonne sur un écran large (le choix reste sur l'appareil) ; par-dessus, à la
  demande, sur un téléphone ou une fenêtre étroite.
- **Résumé du matin** (comptes locaux) : à l'heure choisie dans **Paramètres → Notifications** (de 6 h à 10 h), une
  notification par jour dit les événements du jour, les tâches dues ou en retard, les « À faire », les relances sans
  réponse et les non-lus ; un toucher ouvre Ma journée. Pour les comptes à l'écoute, même pendant les heures calmes ; un
  appareil qui ne montre que l'expéditeur, ou rien, ne reçoit que des nombres.
- **Home Assistant** (comptes locaux) : dans **Paramètres → Home Assistant**, un jeton qui ne permet que de lire, à
  `/api/maison`, les non-lus par compte, ceux de quelques expéditeurs suivis, les événements et les tâches du jour, les
  « À faire » et les relances ; Harfang donne la configuration à copier. Des nombres seulement, sauf si la personne permet
  de qui, l'objet et les titres. Seule l'empreinte du jeton est gardée ; `HOME_ASSISTANT=off` ferme la porte.

Three new features: My day, the morning summary and Home Assistant.

- **My day**: the sun button at the top (or the `D` key) opens, to the right of the inbox, today's events (all accounts,
  subscribed calendars and birthdays, without hidden calendars), tasks due or overdue and today's “To do” messages. A
  message dragged onto “Calendar” or “Tasks” opens the form of an event or a task, filled in from it. A column on a wide
  screen (the choice stays on the device); on top, on demand, on a phone or a narrow window.
- **Morning summary** (local accounts): at the time chosen in **Settings → Notifications** (6 to 10 a.m.), one notification
  a day says today's events, tasks due or overdue, “To do” messages, follow-ups without a reply and unread email; a tap opens
  My day. For listened-to accounts, even during quiet hours; a device that shows only the sender, or nothing, gets numbers
  only.
- **Home Assistant** (local accounts): in **Settings → Home Assistant**, a token that only allows reading, at `/api/maison`,
  unread email per account, that of a few followed senders, today's events and tasks, “To do” messages and follow-ups;
  Harfang gives the configuration to copy. Numbers only, unless the person allows senders, subjects and titles. Only a hash
  of the token is kept; `HOME_ASSISTANT=off` closes the door.

## 2026.12.9 — 5 décembre 2026

Dix nouveautés : la mémoire des dossiers IMAP gardée d'un démarrage à l'autre, une ouverture instantanée, la vitesse
mesurée, les onglets de Gmail, la copie des sauvegardes ailleurs, l'ajout en mots simples, le ménage, un correcteur,
plusieurs adresses d'envoi et « Quoi de neuf ». Le contenu des courriels reste tel qu'il est arrivé.

- **Mémoire des dossiers gardée sur le disque** (serveurs IMAP, Gmail compris) : après un redémarrage — une mise à
  jour —, Harfang ne demande au serveur que ce qui a changé depuis, au lieu de relire tous les dossiers (une boîte Gmail
  de 118 000 messages demandait deux minutes et demie). Sur un banc d'essai (20 000 messages derrière un serveur lent), la
  première liste après un redémarrage s'affiche en 1,8 s au lieu de 3,4 s, et une seule demande des changements remplace
  la relecture des 20 000 marques. Elle est chiffrée d'une clé tirée de celle du serveur et du mot
  de passe du compte (pour un compte relié par OAuth, de la clé personnelle qui protège déjà son jeton) ; elle ne garde
  jamais le texte entier d'un message, s'efface avec le compte ou après trente jours sans visite, et n'entre pas dans les
  sauvegardes. `MAIL_MEMORY=off` n'en garde aucune.
- **Vitesse** dans **Paramètres → Administration** : pour chaque serveur de courriel, le temps habituel et le temps lent
  pour ouvrir Harfang, afficher une liste, ouvrir un courriel, chercher et envoyer, mesurés dans le navigateur (réseau
  compris), avec entre parenthèses la part de Harfang et du serveur. Ni qui ni quoi : une sorte de demande et un temps.
  Le même résumé s'écrit dans le journal toutes les six heures (`vitesse.jour`).
- **Ouverture instantanée** sur un appareil où le mode hors ligne est activé : si le serveur tarde (après une mise à jour,
  sur un réseau lent), Harfang s'ouvre aussitôt sur ce que garde l'appareil — dossiers et liste —, le dit au-dessus de la
  liste, et la réponse du serveur prend sa place dès qu'elle arrive.
- **Catégories de Gmail** : dans la boîte de réception d'un compte Gmail, des onglets au-dessus des filtres — Toutes,
  Principale, Promotions, Réseaux sociaux, Notifications, Forums — montrent ce que Gmail a rangé dans chacune. C'est
  Gmail qui range (Harfang le lui demande, sans rien déplacer) ; les onglets se combinent avec les filtres, et le bouton
  de tri les masque.
- **Copie des sauvegardes ailleurs** : chaque nuit, la sauvegarde part aussi vers un autre disque, un partage du réseau ou un
  serveur WebDAV (Nextcloud, un NAS), en une archive `.tar.gz` qui s'ouvre sans Harfang — chiffrée au besoin d'une phrase de
  passe, et alors lisible avec `openssl`. Réglée dans **Paramètres → Administration** (votre mot de passe est redemandé) ou par
  `BACKUP_COPY` ; la destination est essayée avant d'être gardée ; quatorze jours et huit dimanches y restent. Un échec est dit
  dans Administration, à l'administrateur à l'ouverture de Harfang et dans le journal, et la copie est réessayée toutes les heures.
- **Ajouter en mots simples** : dans l'agenda et les tâches, « Dentiste mardi 14 h 30 », « Souper vendredi 18 h @ Chez Paul »,
  « Payer le loyer le 1er du mois » ou « Gym every monday 7pm » : le jour, l'heure, la fin ou la durée, la répétition et le lieu se
  lisent, en français ou en anglais, et se montrent sous le champ avant Entrée ; « Annuler » retire ce qui vient d'être ajouté,
  « Plus de détails… » ouvre le formulaire rempli, « Garder le texte tel quel » refuse la lecture. Tout se lit dans la page :
  rien ne part ailleurs.
- **Faire le ménage** : au clic droit sur un message (ou « ⋯ »), « Faire le ménage… » range tout ce qu'un expéditeur a dans ce
  dossier — une fois, ou aussi ce qui viendra —, ou n'y garde que son message le plus récent, ou ceux des derniers jours. Le reste
  va aux éléments supprimés, aux archives ou dans un dossier ; « Annuler » remet tout ; un message marqué d'un indicateur reste.
  Harfang le fait lui-même, pour tous les comptes (une fois par minute au plus quand du courrier arrive, et en tout temps si le
  compte est à l'écoute). Les ménages gardés : **Paramètres → Règles → Ménage automatique**.
- **Correcteur** : avec un LanguageTool installé à côté de Harfang (`SPELLCHECK_URL`), les fautes d'orthographe, de
  grammaire et de style sont soulignées pendant qu'on écrit, sans que le texte change. Un clic, ou `F7`, dit ce qui ne va
  pas et par quoi le remplacer ; « Ignorer » et « Ajouter au dictionnaire » (un dictionnaire personnel, sur tous les
  appareils). Le message cité et la signature ne partent pas ; rien n'est gardé. **Paramètres → Rédaction** l'éteint ; sans
  correcteur, ou s'il ne répond pas, celui du navigateur reste en place.
- **Plusieurs adresses d'envoi** (serveur IMAP) : **Paramètres → Compte → Autres adresses d'envoi** ajoute un alias ou une
  autre adresse à vous (vingt au plus) ; « De » les propose, chacune a sa signature, et une réponse part de l'adresse qui a
  reçu le message. Avec Gmail, l'adresse doit d'abord être dans « Envoyer des e-mails en tant que ».
- **Quoi de neuf** : après une mise à jour, une notification paraît une fois ; **Voir** montre les nouveautés en mots
  simples, seulement celles qui vous concernent, chacune avec un bouton **Essayer** qui y mène. Elles restent dans
  **Paramètres → À propos → Quoi de neuf**.
- **Corrigé** : avec un serveur IMAP, un message lu ailleurs (sur le téléphone, par exemple) pouvait rester « non lu »
  dans Harfang quand un autre message arrivait avant la vérification suivante.

Ten new features: IMAP folders remembered from one start to the next, instant opening, speed measured, Gmail's tabs,
backups copied elsewhere, adding in plain words, sweep, a spelling and grammar checker, several sending addresses and
“What's new”. The content of emails stays as it arrived.

- **Folders remembered on disk** (IMAP servers, Gmail included): after a restart — an update —, Harfang asks the server
  only for what changed since, instead of rereading every folder (a Gmail mailbox of 118,000 messages took two and a half
  minutes). On a test bench (20,000 messages behind a slow server), the first list after a restart shows in 1.8 s instead
  of 3.4 s, and a single request for the changes replaces rereading the 20,000 flags. This memory is encrypted with a key
  drawn from the server's key and the account's password (for an account linked through OAuth, from the personal key that
  already protects its token); it never keeps the whole text of a message, is erased with the account or after thirty
  days without a visit, and is not part of backups. `MAIL_MEMORY=off` keeps none.
- **Speed** in **Settings → Administration**: for each mail server, the usual time and the slow time to open Harfang,
  show a list, open an email, search and send, measured in the browser (network included), with Harfang's and the
  server's share in brackets. Neither who nor what: a kind of request and a time. The same summary is written to the log
  every six hours (`vitesse.jour`).
- **Instant opening** on a device where offline mode is on: if the server is slow (after an update, on a slow network),
  Harfang opens at once on what the device keeps — folders and list —, says so above the list, and the server's answer
  takes its place as soon as it arrives.
- **Gmail categories**: in a Gmail account's inbox, tabs above the filters — All, Primary, Promotions, Social, Updates,
  Forums — show what Gmail sorted into each. Gmail does the sorting (Harfang asks it, without moving anything); the tabs
  combine with the filters, and the sort button hides them.
- **Backups copied elsewhere**: every night, the backup also goes to another disk, a network share or a WebDAV server
  (Nextcloud, a NAS), as a `.tar.gz` archive that opens without Harfang — encrypted with a passphrase if you want, and then
  readable with `openssl`. Set in **Settings → Administration** (your password is asked again) or with `BACKUP_COPY`; the
  destination is tried before it is kept; fourteen days and eight Sundays stay there. A failure is reported in
  Administration, to the administrator when Harfang opens and in the log, and the copy is retried every hour.
- **Add in plain words**: in the calendar and tasks, “Dentist tuesday 2:30pm”, “Dinner friday 6pm @ Paul's” or “Gym every
  monday 7pm”: the day, the time, the end or the length, the repetition and the place are read, in French or in English,
  and shown under the field before Enter; “Undo” removes what was just added, “More details…” opens the filled-in form,
  “Keep the text as is” declines the reading. Everything is read in the page: nothing goes elsewhere.
- **Sweep**: right-click a message (or “⋯”), and “Sweep…” moves everything a sender has in that folder — once, or also
  what comes later —, or keeps only their latest message, or those of the last days. The rest goes to deleted items, the
  archive or a folder; “Undo” puts everything back; a flagged message stays. Harfang does it itself, for every account (at
  most once a minute when mail arrives, and at any time for an account that notifies you when Harfang is closed). Kept
  sweeps: **Settings → Rules → Automatic sweep**.
- **Spelling and grammar**: with a LanguageTool installed next to Harfang (`SPELLCHECK_URL`), spelling, grammar and style
  mistakes are underlined as you write, without the text changing. A click, or `F7`, says what is wrong and what to put
  instead; “Ignore” and “Add to dictionary” (a personal dictionary, on every device). The quoted message and the signature
  are not sent; nothing is kept. **Settings → Composing** turns it off; without a checker, or if it does not answer, the
  browser's own stays on.
- **Several sending addresses** (IMAP server): **Settings → Account → Other sending addresses** adds an alias or another
  address of yours (twenty at most); “From” offers them, each has its own signature, and a reply leaves from the address
  that received the message. With Gmail, the address must first be in “Send mail as”.
- **What's new**: after an update, a notice appears once; **Show** lists the new features in plain words, only those that
  concern you, each with a **Try it** button that takes you there. They stay in **Settings → About → What's new**.
- **Fixed**: with an IMAP server, a message read elsewhere (on the phone, for example) could stay “unread” in Harfang
  when another message arrived before the next check.

## 2026.12.8 — 4 décembre 2026

Avec Gmail et les autres serveurs IMAP, la liste et les messages s'ouvrent plus vite. Rien ne change à l'écran, et le
contenu des courriels reste tel qu'il est arrivé.

- **Deux connexions par compte** : le dossier affiché garde la sienne ; les envoyés (qu'une conversation montre avec vos
  réponses) et les autres dossiers passent par la seconde, ouverte d'avance. Avant, l'unique connexion changeait de dossier
  à chaque fois, ce qui est lent chez Gmail. Un serveur qui refuse la seconde s'en passe, comme avant.
- **Le haut de la liste est lu d'avance** : ses premières conversations sont lues comme la page les demande à
  l'ouverture, sans être marquées comme lues, et leur texte reste en mémoire (au plus 16 Mo par compte). Les ouvrir ne
  demande plus rien au serveur. Cette lecture s'arrête dès que vous demandez autre chose, et un très gros message attend
  qu'on l'ouvre.
- **Une conversation se lit d'un coup** : un aller-retour pour tous ses messages, plutôt qu'un par message.
- **Moins de vérifications** : quand la page demande plusieurs choses à la fois (la liste, les épinglés, ceux qui
  reviennent d'un report), le dossier n'est vérifié qu'une fois auprès du serveur et la liste des dossiers n'est relue
  qu'une fois ; un dossier qu'aucune connexion n'a ouvert se vérifie par sa signature (STATUS), sans l'ouvrir.
- **La connexion reste ouverte** tant qu'une page est là (une question brève toutes les quatre minutes la garde en vie) :
  revenir à la page après une pause ne demande ni nouvelle connexion ni identification.
- **Les nombres des dossiers** qui arrivent peu à peu (serveurs qui comptent dossier par dossier) ne font plus relire toute
  la liste : la page ne relit que ses dossiers.
- **Une liste filtrée** (les épinglés, ceux qui reviennent d'un report) ne lit plus les en-têtes de mille messages pour en
  trouver quelques-uns, épars.
- **Mesuré** sur un serveur Dovecot derrière un relais qui ajoute la latence d'un service distant (environ 50 ms
  aller-retour), la même page avant et après : la liste à la première ouverture, 3,3 s → 2,7 s ; une conversation qui
  compte une de vos réponses, 1,2 s → 0,3 s ; les messages suivants du haut de la liste, 0,1 à 0,5 s → 0,03 s ; l'onglet
  Envoyés, 0,9 s → 0,5 s ; le retour à la réception, 0,6 s → 0,2 s ; la page rechargée après une minute, 1,5 s → 0,7 s.
  Chez Gmail, où chaque changement de dossier coûte davantage, l'écart devrait être plus grand.
- **Tests** : un essai avec le faux serveur IMAP (la conversation et sa réponse envoyée, chacune sur sa connexion ; le haut
  de la liste lu d'avance, sans marquer lu, puis ouvert sans rien relire ; l'avis « dossiers seulement », puis « courriel »
  quand un message arrive).

With Gmail and other IMAP servers, the list and messages open faster. Nothing changes on screen, and the content of
emails stays as it arrived.

- **Two connections per account**: the folder on screen keeps its own; Sent (which a conversation shows with your
  replies) and the other folders go through the second one, opened ahead of time. Before, the single connection switched
  folders every time, which is slow at Gmail. A server that refuses the second one does without, as before.
- **The top of the list is read ahead**: its first conversations are read the way the page asks for them when opened,
  without being marked as read, and their text stays in memory (at most 16 MB per account). Opening them no longer asks the
  server anything. This reading stops as soon as you ask for something else, and a very large message waits until you open
  it.
- **A conversation is read in one go**: one round trip for all its messages, rather than one per message.
- **Fewer checks**: when the page asks for several things at once (the list, pinned messages, those coming back from a
  snooze), the folder is checked with the server only once and the folder list is read only once; a folder no connection
  has open is checked through its signature (STATUS), without opening it.
- **The connection stays open** while a page is there (a short question every four minutes keeps it alive): coming back
  to the page after a break needs neither a new connection nor signing in.
- **Folder counts** that arrive bit by bit (servers that count folder by folder) no longer make the whole list reload:
  the page only reloads its folders.
- **A filtered list** (pinned messages, those coming back from a snooze) no longer reads the headers of a thousand messages
  to find a few scattered ones.
- **Measured** on a Dovecot server behind a relay that adds the latency of a remote service (about 50 ms round trip), the
  same page before and after: the list at first opening, 3.3 s → 2.7 s; a conversation holding one of your replies,
  1.2 s → 0.3 s; the next messages at the top of the list, 0.1 to 0.5 s → 0.03 s; the Sent tab, 0.9 s → 0.5 s; back to
  the inbox, 0.6 s → 0.2 s; the page reloaded after a minute, 1.5 s → 0.7 s. At Gmail, where each change of folder costs
  more, the gap should be wider.
- **Tests**: a check with the fake IMAP server (the conversation and its sent reply, each on its connection; the top of
  the list read ahead, without marking it read, then opened without reading anything again; the “folders only” notice, then
  “email” when a message arrives).

## 2026.12.7 — 4 décembre 2026

Un nouveau visage, moins proche d'Outlook et toujours en bande dessinée. Les fonctions ne changent pas, et le contenu des
courriels reste tel qu'il est arrivé.

**L'allure**

- **La planche**, la nouvelle allure de départ : l'écran devient une page de BD. Un bandeau doré, cerné d'encre, porte le
  harfang, les modules (Courriel, Contacts, Agenda, Tâches) en onglets et la recherche ; « Écrire ! » éclate dans une étoile ;
  la liste et le message ouvert sont deux cases posées sur une gouttière tramée, le nom du dossier en cartouche, les actions en
  lettrage BD.
- **Plus de colonne de dossiers** : ceux de tous les jours (réception, à faire, favoris, brouillons, envoyés, archives,
  indésirables, corbeille, et celui qui est ouvert) deviennent des onglets au-dessus de la liste, avec leurs nombres. Les autres,
  les recherches enregistrées et les boîtes partagées sont dans le tiroir **Tous les dossiers**, qui s'ouvre aussi quand on y
  amène un message. Un message déposé sur un onglet y est rangé ; le clic droit d'un onglet donne le menu du dossier.
- **« Nouveau ! »** : un message pas encore lu, arrivé depuis moins d'un jour, porte une étoile dorée (jamais aux
  indésirables ni à la corbeille).
- **Les comptes locaux** : leurs pastilles se rangent au-dessus des onglets, avec leur nom et leurs non-lus.
- **Deux autres dispositions**, dans Paramètres → Apparence → **Disposition** (pour cet appareil) : **le fil**, une seule
  colonne comme un webtoon, les messages en bulles à côté du portrait de l'expéditeur, sous des cartouches (« Aujourd'hui »,
  « Hier »), chacun s'ouvrant à sa place, et « Écrire à quelqu'un… » en bulle ; **le kiosque**, un mur de cartes de collection
  (la couleur de l'expéditeur en tête, l'étoile « Nouveau ! » en coin), les dossiers en étiquettes de rayon, le message ouvert
  posé comme un album sur une pile de pages, sous une enseigne noir et or.
- **Sur téléphone** : les modules passent dans une barre en bas de l'écran, sous le pouce ; les onglets des dossiers défilent
  au-dessus de la liste ; le bouton pour écrire prend la forme de la disposition (étoile, billet doré, bulle). Les comptes
  restent en haut du tiroir.
- Les deux styles, BD nocturne et ligne claire, valent pour les trois dispositions.
- Dans une fenêtre basse (portable, grand téléphone couché), la bande se resserre pour laisser voir les messages.
- Au clavier, le tiroir des dossiers se referme avec Échap et rend la main au bouton qui l'a ouvert ; un dossier choisi dans
  le tiroir passe la main à son onglet ; le clavier reste sur le module qu'on vient de choisir. Les boutons qui ouvrent le
  tiroir disent s'il est ouvert. En contraste élevé (couleurs imposées), l'étoile et le billet redeviennent de simples
  boutons et l'onglet ouvert est surligné.
- **Tests** : deux parcours d'interface pour les dispositions (onglets, tiroir, étoiles « Nouveau ! », passage de l'une à
  l'autre, puis le téléphone : barre des modules, bouton pour écrire, lecture), d'autres pour le clavier dans le tiroir et
  sur les modules, les indésirables sans étoile, la fenêtre basse et l'onglet ouvert qui se montre sur téléphone ; les
  parcours existants suivent les modules, « Écrire ! » et les dossiers à leur nouvelle place.

A new face, less like Outlook and still a comic book. Nothing Harfang does changes, and the content of emails stays as it
arrived.

**The look**

- **The comic page**, the new starting look: the screen becomes a comic-book page. A golden masthead, outlined in ink,
  carries the owl, the modules (Mail, Contacts, Calendar, Tasks) as tabs and the search; “Write!” bursts out of a star; the
  list and the open message are two panels on a dotted gutter, the folder name in a caption box, the actions in comic
  lettering.
- **No more folder column**: the everyday folders (inbox, to do, favorites, drafts, sent, archive, junk, trash, and the open
  one) become tabs above the list, with their counts. The others, saved searches and shared mailboxes are in the **All
  folders** drawer, which also opens when you bring a message to it. A message dropped on a tab is filed there; right-clicking
  a tab gives the folder's menu.
- **“New!”**: a message still unread that arrived less than a day ago wears a golden star (never in junk or trash).
- **Local accounts**: their badges line up above the tabs, with their names and unread counts.
- **Two other layouts**, in Settings → Appearance → **Layout** (for this device): **the scroll**, a single column like a
  webtoon, messages as speech bubbles beside the sender's portrait, under captions (“Today”, “Yesterday”), each one opening in
  place, and “Write to someone…” as a bubble; **the newsstand**, a wall of collectible cards (the sender's color on top, the
  “New!” star in the corner), folders as shelf tags, the open message laid like an album on a pile of pages, under a black
  and gold sign.
- **On a phone**: the modules move to a bar at the bottom of the screen, under your thumb; the folder tabs scroll above the
  list; the button to write takes the layout's shape (star, golden ticket, bubble). Accounts stay at the top of the drawer.
- Both styles, night comic and clear line, work with all three layouts.
- In a short window (laptop, large phone held sideways), the band tightens so messages stay in view.
- With the keyboard, Escape closes the folder drawer and returns focus to the button that opened it; choosing a folder in
  the drawer moves focus to its tab; focus stays on the module just chosen. The buttons that open the drawer say whether
  it is open. In high contrast (forced colors), the star and the ticket become plain buttons and the open tab is
  highlighted.
- **Tests**: two interface flows for the layouts (tabs, drawer, “New!” stars, switching between them, then the phone:
  module bar, button to write, reading), and checks for the keyboard in the drawer and on the modules, junk without stars,
  short windows and the open tab coming into view on a phone; the existing flows follow the modules, “Write!” and the
  folders to their new places.

## 2026.12.6 — 4 décembre 2026

Le balayage au choix, et dix idées : un avis quand votre compte s'ouvre ailleurs, « Envoyer et archiver », les gros fichiers
envoyés en lien, vos disponibilités dans un message, des tâches qui se répètent, préviennent et naissent d'un message, la
recherche dite en mots de tous les jours, et une veille des failles. Aussi : le menu « ⋯ » s'ouvre en entier, les longues
listes des Paramètres se replient, et la limite d'essais de connexion ne se contourne plus avec un en-tête inventé.

**Lire et trier**

- **Le balayage, au choix** : Paramètres → Liste des messages → « Balayer vers la droite » et « Balayer vers la gauche » :
  archiver, supprimer, marquer comme lu ou non lu, l'indicateur, déplacer, reporter, à faire, épingler, indésirable, ou rien
  (d'usine : archiver et supprimer, comme avant). Le choix suit la personne d'un appareil à l'autre. Sous la ligne qui glisse,
  l'action paraît à sa couleur ; passé le seuil, son icône grossit, et lâcher la fait ; un geste que le système interrompt ne
  fait rien. « Toutes les boîtes » se balaie aussi : archiver, supprimer, lu ou non lu.
- **« envoyé par »** : un message envoyé au nom de quelqu'un d'autre (en-tête « Sender » : une adjointe, un service d'envoi,
  une liste de diffusion) le dit à côté de l'expéditeur ; le survol donne le détail. Le message n'est pas modifié.
- **Aucun rappel ne se perd** : au-delà de trois avis à la fois, le plus ancien disparaissait sans bruit, et un rappel avec lui.
  Ceux qui doivent rester (un rappel, un envoi refusé) attendent maintenant qu'une place se libère.

**Écrire**

- **Envoyer et archiver** : dans une réponse ou un transfert, un bouton à côté d'« Envoyer » (`Ctrl` + `Maj` + `Entrée`) envoie
  le message et range la conversation dans les archives ; l'avis offre « Désarchiver ». Il se retire dans Paramètres →
  Rédaction. Quand la barre de la rédaction manque de place, « Joindre », puis les autres boutons, gardent leur icône seule
  au lieu de pousser hors de vue celui qui ferme.
- **Gros fichiers, en lien** : un fichier trop gros pour le serveur de courriel part en lien, comme chez Gmail ou Outlook, mais
  gardé par votre serveur Harfang. Le message porte un lien de téléchargement, valable 1, 7 ou 30 jours. Le fichier monte par
  morceaux de 8 Mio et reprend où il en était après une coupure ; « Joindre un fichier en lien… » (options du message) le fait
  pour n'importe quel fichier. Paramètres → Rédaction → « Fichiers envoyés en lien » dit jusqu'à quand et combien de
  téléchargements, copie le lien, retire le fichier. La page du lien, publique, ne s'indexe pas, et le fichier part toujours en
  téléchargement. Réglages : `FILE_LINKS`, `FILE_LINKS_MAX` (2 Go), `FILE_LINKS_QUOTA` (10 Go par personne), et `PUBLIC_URL`
  pour l'adresse des liens ; la rédaction prévient quand un lien ne s'ouvrira que dans votre réseau.
- **Vos disponibilités** : le bouton « Disponibilités » de la rédaction cherche les moments libres de votre agenda (durée,
  période et heures au choix) et les écrit dans le message, avec le fuseau horaire. C'est du texte, qu'on relit ; l'agenda
  n'est montré à personne.

**Tâches**

- **Répéter** et **Rappel**, dans la fiche d'une tâche qui a une échéance : chaque jour, semaine, deux semaines, mois ou année ;
  à l'échéance, 15 minutes, 1 heure ou 1 jour avant (pour une tâche sans heure : le jour même à 9 h, ou la veille à 18 h). Le
  rappel paraît Harfang ouvert, avec un bouton « Tâches », et en notification Harfang fermé (comptes à l'écoute). Une tâche que
  Harfang garde, vue par plusieurs comptes, ne se rappelle qu'une fois. Sur un serveur CalDAV, les rappels s'écrivent dans la
  tâche ; un rappel fait ailleurs, que Harfang ne sait pas lire, reste tel quel, comme ceux qui partent par courriel.
- **Une tâche d'après un message** : « Créer une tâche… » (menu d'un message, ou d'une ligne) la remplit de l'objet, de la date
  dont parle le message et d'un lien qui le rouvre ; sa fiche a un bouton « Ouvrir le message ».

**Rechercher**

- **Chercher en le disant**, avec l'assistant : « les factures de Paul depuis septembre » remplit la recherche avancée, qu'on
  relit avant de la lancer. Seule la phrase part au modèle, avec la date du jour ; aucun message. Aussi dans la palette de
  commandes (« Chercher en le disant… »).

**Sécurité**

- **Avis de nouvelle connexion** : quand votre compte s'ouvre sur un appareil ou dans un navigateur où vous n'étiez jamais
  entré, un message arrive dans votre boîte de réception (l'appareil, l'heure, l'adresse IP) et, avec les comptes locaux, une
  notification sur vos autres appareils, qui mène aux appareils connectés. Rien la toute première fois, cinq au plus par heure ;
  le lien vient de `PUBLIC_URL` seulement. L'adresse IP n'est prise de l'en-tête `X-Forwarded-For` que s'il vient d'un
  mandataire du réseau local, et rien d'autre qu'une adresse IP ne s'écrit dans l'avis : qui se connecte ne peut pas y glisser
  son texte. L'interrupteur est en tête de « Appareils connectés ».
- **Veille des failles** : chaque lundi, GitHub vérifie les bibliothèques (`npm audit`), les paquets Alpine de l'image publiée
  et Node.js ; ce qui demande d'agir s'écrit dans un ticket « veille », un seul, fermé quand il n'y a plus rien. L'image
  applique maintenant les correctifs d'Alpine à sa construction (`apk upgrade`).
- **L'adresse des limites d'essais** : la limite d'essais de connexion par adresse IP lisait la première valeur de l'en-tête
  `X-Forwarded-For`, que n'importe qui écrit : en changer à chaque essai suffisait pour ne jamais l'atteindre (la limite par
  compte tenait toujours). L'adresse suit maintenant la règle de l'avis de connexion, pour ces limites comme pour les journaux
  et le journal des connexions ; une adresse IPv6 compte pour son réseau /64, qu'un appareil peut parcourir à volonté.

**Corrections**

- **Le menu « ⋯ » entier** : le menu d'un message (une vingtaine de choix) n'avait droit qu'à 520 pixels ; le reste défilait
  en dedans, sans barre visible sur le Mac, et le menu semblait coupé (« Imprimer », « Télécharger le message » hors de vue).
  Un menu a maintenant toute la hauteur de la fenêtre. S'il n'y tient pas, ses lignes se resserrent ; s'il n'y tient toujours
  pas, une flèche en haut ou en bas dit qu'il reste des choix, comme dans les menus du Mac, et un clic dessus fait défiler. Sur
  un téléphone, la feuille monte plus haut et montre la même flèche.
- **Les longues listes des Paramètres se replient** : les images toujours permises, les expéditeurs bloqués, approuvés ou sans
  avertissement, les conversations ignorées et les langues jamais traduites se replient, au-delà de cinq, derrière un bouton
  qui dit combien la liste compte ; dépliée, on y cherche. L'ajout reste au-dessus, et un mot le confirme quand la liste est
  repliée ; un retrait passe le clavier à la ligne suivante au lieu de le perdre. Les expéditeurs bloqués et approuvés se
  listent, comme les autres, du plus récent au plus ancien, et leur champ d'ajout a maintenant un nom pour les lecteurs
  d'écran.
- **« Actualiser » sans réseau** : quand la page croit Harfang injoignable, « Actualiser » réessaie tout de suite au lieu
  d'attendre le prochain essai (jusqu'à 15 secondes). C'est ce qu'attendait l'essai de Safari qui échouait de temps en temps
  (« session expirée sans rien en cours ») ; l'essai annonce aussi, comme un navigateur, que la page redevient visible.
- Trouvés par les essais avant d'arriver chez vous : un nom en double qui aurait arrêté les rappels de tâches du serveur, et
  les fichiers en lien qui empêchaient de démarrer quand le dossier de données est fermé en écriture (ils le notent au
  journal, `lien.dossier`, et Harfang démarre).
- **Essais** : des parcours d'interface pour chaque nouveauté (balayage, « Toutes les boîtes », envoyer et archiver, fichier en
  lien, disponibilités, recherche dite, tâches répétées et rappelées, tâche d'après un message, quatre rappels à la fois), et
  des essais du serveur (fichiers en lien de bout en bout, avis de nouvelle connexion, rappels de tâches, assistant). Aussi :
  le menu entier ou qui défile, la longue liste repliée ; et deux essais propres à Safari corrigés (l'heure s'y écrit
  « 20:44 » ; une date que l'essai efface y reste marquée invalide la première fois, ce que ne vit pas une personne qui
  l'efface au clavier).

Swipes your way, and ten ideas: a notice when your account is opened elsewhere, “Send and archive”, large files sent as links,
your availability in a message, tasks that repeat, remind you and come from a message, search described in everyday words,
and a vulnerability watch. Also: the “⋯” menu opens in full, long lists in Settings fold up, and the sign-in attempt limit
can no longer be dodged with a made-up header.

**Reading and sorting**

- **Swipes, your choice**: Settings → Message list → “Swipe right” and “Swipe left”: archive, delete, mark as read or unread,
  flag, move, snooze, to do, pin, junk, or nothing (out of the box: archive and delete, as before). The choice follows the
  person from one device to another. Under the sliding row, the action shows in its color; past the threshold, its icon grows,
  and letting go does it; a gesture the system interrupts does nothing. “All inboxes” can be swiped too: archive, delete, read
  or unread.
- **“sent by”**: a message sent on someone else's behalf (“Sender” header: an assistant, a mailing service, a mailing list)
  says so next to the sender; hovering gives the details. The message is not changed.
- **No reminder gets lost**: beyond three notices at once, the oldest quietly disappeared, and a reminder with it. Those that
  must stay (a reminder, a refused message) now wait until there is room.

**Writing**

- **Send and archive**: when replying or forwarding, a button next to “Send” (`Ctrl` + `Shift` + `Enter`) sends the message and
  files the conversation in the archive; the notice offers “Unarchive”. It can be removed in Settings → Writing. When the
  editor's bar is short of room, “Attach”, then the other buttons, keep their icon only instead of pushing the close button out
  of sight.
- **Large files, as a link**: a file too large for the mail server goes as a link, as with Gmail or Outlook, but kept by your
  Harfang server. The message carries a download link, valid for 1, 7 or 30 days. The file is uploaded in 8 MiB pieces and
  picks up where it was after a cut; “Attach a file as a link…” (message options) does it for any file. Settings → Writing →
  “Files sent as links” says until when and how many downloads, copies the link, removes the file. The link's page, public, is
  not indexed, and the file is always downloaded. Settings: `FILE_LINKS`, `FILE_LINKS_MAX` (2 GB), `FILE_LINKS_QUOTA` (10 GB per
  person), and `PUBLIC_URL` for the links' address; the editor warns when a link will only open on your network.
- **Your availability**: the editor's “Availability” button looks for free times in your calendar (length, period and hours
  of your choice) and writes them into the message, with the time zone. It is text, which you check; the calendar is shown to
  nobody.

**Tasks**

- **Repeat** and **Reminder**, in the card of a task that has a due date: every day, week, two weeks, month or year; when due,
  15 minutes, 1 hour or 1 day before (for a task without a time: that day at 9 am, or the day before at 6 pm). The reminder
  shows while Harfang is open, with a “Tasks” button, and as a notification while it is closed (accounts being watched). A
  task Harfang keeps, seen by several accounts, is reminded once only. On a CalDAV server, reminders are written into the task;
  a reminder made elsewhere that Harfang cannot read stays as it is, as do those sent by email.
- **A task from an email**: “Create a task…” (a message's menu, or a row's) fills it with the subject, the date the message
  mentions and a link that reopens it; its card has an “Open the message” button.

**Search**

- **Search by describing**, with the assistant: “invoices from Paul since September” fills in the advanced search, which you
  check before running it. Only the sentence goes to the model, with today's date; no message does. Also in the command palette
  (“Search by describing…”).

**Security**

- **New sign-in notice**: when your account is opened on a device or in a browser where you had never signed in, a message
  arrives in your inbox (the device, the time, the IP address) and, with local accounts, a notification on your other devices,
  which leads to the connected devices. Nothing the very first time, five per hour at most; the link comes from `PUBLIC_URL`
  only. The IP address is only taken from the `X-Forwarded-For` header when it comes from a proxy on the local network, and
  nothing but an IP address is written in the notice: whoever signs in cannot slip their own text into it. The switch is at
  the top of “Connected devices”.
- **Vulnerability watch**: every Monday, GitHub checks the libraries (`npm audit`), the Alpine packages of the published image
  and Node.js; what calls for action is written in a “veille” issue, a single one, closed when nothing is left. The image now
  applies Alpine's fixes when it is built (`apk upgrade`).
- **The address behind the attempt limits**: the per-IP sign-in attempt limit read the first value of the `X-Forwarded-For`
  header, which anyone can write: changing it at each attempt was enough never to reach it (the per-account limit still
  held). The address now follows the sign-in notice's rule, for these limits as for the logs and the sign-in log; an IPv6
  address counts for its /64 network, which a device can roam at will.

**Fixes**

- **The whole “⋯” menu**: a message's menu (some twenty choices) was only allowed 520 pixels; the rest scrolled inside it,
  with no visible scrollbar on a Mac, and the menu looked cut off (“Print”, “Download the message” out of sight). A menu now
  has the whole height of the window. If it does not fit, its rows tighten; if it still does not fit, an arrow at the top or
  bottom says more choices are there, as in Mac menus, and clicking it scrolls. On a phone, the sheet goes higher and shows the
  same arrow.
- **Long lists in Settings fold up**: images always allowed, blocked, safe senders and senders without warnings, ignored
  conversations and languages never translated fold up past five behind a button that says how many the list holds;
  unfolded, it can be searched. Adding stays above, and a word confirms it when the list is folded; removing an entry moves
  the keyboard to the next row instead of losing it. Blocked and safe senders are listed, like the others, newest first, and
  their adding field now has a name for screen readers.
- **“Refresh” without a network**: when the page believes Harfang is unreachable, “Refresh” tries again at once instead of
  waiting for the next try (up to 15 seconds). That is what the Safari test that failed now and then (“session expired with
  nothing going on”) was waiting for; the test also announces, as a browser does, that the page is visible again.
- Caught by the tests before reaching you: a duplicate name that would have stopped the server's task reminders, and files
  sent as links preventing startup when the data folder is not writable (they note it in the log, `lien.dossier`, and
  Harfang starts).
- **Tests**: interface runs for each new feature (swipes, “All inboxes”, send and archive, file sent as a link, availability,
  described search, repeating and reminded tasks, task from an email, four reminders at once), and server tests (files sent as
  links end to end, new sign-in notice, task reminders, assistant). Also: the whole or scrolling menu, the folded long list;
  and two Safari-only tests fixed (the time is written “20:44” there; a date the test clears stays marked invalid there the
  first time, which someone clearing it with the keyboard does not run into).

## 2026.12.5 — 3 décembre 2026

Deux corrections : une réponse rapide qui pouvait partir deux fois, et une bibliothèque signalée par `npm audit`.

- **Réponse rapide** : une réponse envoyée ne revient plus dans sa case quand la conversation se redessine pendant l'envoi
  (on aurait pu l'envoyer deux fois). Vu par les essais dans Safari, sur un poste lent ; un essai le provoque maintenant à
  coup sûr.

- **Sécurité** : `npm audit` signalait un défaut moyen dans @stablelib/ed25519 (signatures malléables,
  GHSA-x3ff-w252-2g7j), qu'apportait standardwebhooks, une bibliothèque de celle d'Anthropic. Elle revient à sa version
  1.3.0, qui s'en passe. Harfang n'utilisait pas la partie touchée (la vérification des webhooks) et l'assistant Claude
  marche comme avant ; `npm audit` ne trouve plus rien.

Two fixes: a quick reply that could be sent twice, and a library flagged by `npm audit`.

- **Quick reply**: a sent reply no longer comes back into its box when the conversation is redrawn while it is being sent
  (it could have been sent twice). Caught by the tests in Safari, on a slow machine; a test now makes it happen every time.

- **Security**: `npm audit` reported a moderate flaw in @stablelib/ed25519 (signature malleability, GHSA-x3ff-w252-2g7j),
  brought in by standardwebhooks, a library used by Anthropic's. It goes back to version 1.3.0, which does without it.
  Harfang did not use the affected part (webhook verification) and the Claude assistant works as before; `npm audit` now
  finds nothing.

## 2026.12.4 — 3 décembre 2026

Les images des gens que vous connaissez, sans question ; Google Agenda ; les clés d'accès (Face ID, Touch ID) ; les boîtes
partagées ; des idées prises aux autres messageries — codes à usage unique, liens sans pisteurs, cartes de réservation,
tâches, traduction… — et une fenêtre Paramètres refaite.

**Les images des courriels**

- **Plus de question pour les gens que vous connaissez** : par défaut, les images s'affichent d'elles-mêmes quand le message vient de votre carnet d'adresses, de quelqu'un à qui vous avez écrit ou d'un expéditeur approuvé. Pour les autres, le bandeau demande toujours. Paramètres → Lecture → Images externes : « Des personnes connues, sinon demander » (nouveau, par défaut), « Toujours demander », « Toujours afficher ». « Demander » devient une fois ce nouveau choix ; pour qu'on vous demande toujours, reprenez « Toujours demander ».
- **« Toujours pour… »** dans le bandeau : pour cette adresse, ou pour tout son domaine (« librairie.ca » pour « infolettre.librairie.ca »), jamais proposé pour Gmail, Outlook, iCloud et les autres services où chacun peut avoir une adresse. La liste suit la personne d'un appareil à l'autre et se revoit dans Paramètres → Lecture.
- **Garde-fous** : jamais d'elles-mêmes dans les indésirables, ni quand votre serveur n'a pas pu confirmer l'expéditeur. Votre propre adresse, la plus usurpée de toutes, ne suffit que si le serveur a confirmé le message (vos envois et vos brouillons, si). Les pixels espions (images minuscules ou cachées) ne sont jamais chargés.
- **Par le serveur Harfang**, comme chez Gmail, Fastmail ou Proton : l'expéditeur voit le serveur, pas votre appareil ni votre navigateur, ni l'endroit d'où vous lisez (à moins d'être là où est le serveur). Il peut encore savoir que le message a été ouvert. Ne passent que de vraies images (pas de SVG), de 10 Mo au plus, jamais d'une adresse du réseau local ; rien n'est demandé avant qu'on ouvre le message. `IMAGE_PROXY=off` laisse chaque appareil aller les chercher lui-même ; `IMAGE_PROXY_PRIVATE=on` permet les images du réseau local.
- Une réponse montre les images citées par le serveur aussi ; le message envoyé garde leur adresse d'origine.
- **Essais** : 19 parcours d'interface sur les images (aussi sous WebKit, le moteur de Safari), 11 essais de plus pour le relais (adresses de la maison, vraies images seulement, tailles, délais, redirections) et la liste des images permises.

**Google Agenda et agendas abonnés**

- **Votre Google Agenda s'ouvre** : l'adresse d'un agenda publié (`.ics`, Google Agenda compris) collée dans le champ « Agenda (CalDAV) » d'un compte ne pouvait pas marcher — ce champ attend un serveur CalDAV, et Gmail n'en a pas — et Harfang y envoyait le mot de passe du compte. Depuis la fenêtre du compte, elle devient maintenant un agenda abonné, et Harfang le dit ; celles déjà enregistrées le deviennent d'elles-mêmes à la prochaine ouverture de Harfang. Le serveur la refuse dans les réglages d'un compte.
- **Des messages clairs avec Google** : une adresse que Google ne donne pas (agenda privé, adresse secrète inexacte) dit où trouver « l'adresse secrète au format iCal » ; un refus de Google sur CalDAV dit de s'abonner plutôt.
- **Les gros agendas passent** : un agenda tenu depuis des années (Google en donne tout l'historique) était refusé au-delà de 5 Mo. Harfang lit maintenant jusqu'à 40 Mo et garde les séries et les deux dernières années : un agenda de dix ans et 20 000 événements (17 Mo) tient en 4,4 Mo, se lit trois fois plus vite et prend quatre fois moins de mémoire.
- **Moins de travail pour rien** : un agenda qui n'a pas changé n'est ni réécrit ni relu (Google change un horodatage à chaque lecture), et ceux qui sont gardés en mémoire ont une limite (60 agendas, 24 Mo).
- Le nom et la couleur d'un agenda devenu abonné viennent de son contenu, tant que vous ne les avez pas changés.
- **L'adresse secrète reste secrète** : l'adresse d'un agenda abonné est gardée chiffrée sur le serveur, par une clé qui n'est jamais dans les sauvegardes ; celles-ci ne la montrent plus. Une liste d'avant est chiffrée dès qu'elle est relue.
- **Des rappels pour les agendas abonnés**, au choix pour chacun (« Me rappeler ses événements », dans « Agendas abonnés… ») : ceux que l'agenda prévoit, sinon vos rappels habituels, Harfang ouvert ou fermé.
- **Un compte Gmail à mot de passe** ne montre plus les champs « Contacts (CardDAV) » et « Agenda (CalDAV) », qui ne pouvaient pas marcher, mais un bouton **Ajouter mon Google Agenda**, qui s'abonne à son adresse secrète.
- **Agenda et contacts Google, modifiables**, par la connexion Google, si l'administrateur le prévoit (`OAUTH_GOOGLE_AGENDA=on`, avec les API CalDAV et CardDAV de son projet Google Cloud). Harfang ne relie que ce que la personne permet. Vérifié avec un serveur simulé seulement.
- **Se reconnecter** : un compte relié par Microsoft ou Google que le fournisseur ne laisse plus entrer (application Google « en test », accès retiré) se reconnecte depuis ses réglages ou l'écran d'accueil, sans être retiré ; ses réglages restent.
- **Essais** : 4 de plus (adresse chiffrée, rappels au choix, permissions Google, jeton présenté à l'agenda), 6 pour les comptes (rappel d'un agenda abonné Harfang fermé, agenda relié par jeton, se reconnecter) et 2 parcours d'interface (rappel d'un agenda abonné, compte Gmail).

**Écrire**

- **Barré, surligneur et tableaux** dans la barre de mise en forme (et celle de la signature). Dans un tableau, Tab passe à la case suivante, Maj+Tab à la précédente, et une ligne s'ajoute après la dernière. Le style est écrit dans chaque case : le destinataire voit le même tableau.
- **Importance haute ou basse** (en-têtes « Importance » et « X-Priority », que lisent Outlook et les autres) et **demande d'accusé de lecture**, dans « Options du message » (le bouton « ⋯ » de la rédaction). Rappelées sous les destinataires, gardées avec le brouillon, la copie de secours et l'envoi hors ligne. Aussi en mode IMAP et comptes locaux.
- **À la lecture** : un « ! » rouge pour l'importance haute, une flèche pour la basse. Un accusé demandé se propose au-dessus du message, **Envoyer l'accusé** ou **Ne pas envoyer** : rien ne part tout seul, la question ne revient pas (mot-clé « $MDNSent », que lisent aussi Thunderbird et les autres), et l'adresse est dite si l'accusé irait ailleurs que chez l'expéditeur. Jamais pour un indésirable ni à la corbeille ; Paramètres → Lecture peut les refuser tous. L'accusé envoyé est en règle (RFC 8098) et ne reste pas dans les éléments envoyés.
- Un accusé qui revient se lit en clair : « … a ouvert votre message », ou l'a supprimé sans l'ouvrir.
- **Transférer en pièce jointe** (menu « ⋯ » d'un message) : le message entier part en .eml, en-têtes et pièces compris, sans citation.
- **Renvoyer ce message** (menu « ⋯ » d'un message envoyé) : il se rouvre comme un nouveau, destinataires, objet, texte, pièces et importance compris.
- **Essais** : 4 pour l'importance et les accusés (en-têtes, accusé écrit et relu), 2 pour l'envoi IMAP (ces en-têtes, un message joint en entier) ; 7 parcours d'interface (mise en forme, options gardées avec le brouillon, accusé envoyé, refusé, reçu, transfert en pièce jointe, renvoi).

**Ranger**

- **Personnes et Infolettres** : deux filtres de plus au-dessus de la liste, et dans le bouton de tri sous « Afficher ». « Infolettres » garde ce qui vient d'une liste de diffusion ou d'un envoi en nombre (en-têtes `List-Id` ou `List-Unsubscribe`) ; « Personnes », tout le reste. Aussi en mode IMAP, recherche dans tous les dossiers comprise.
- **Recherches enregistrées**, comme des dossiers : « Enregistrer la recherche » au-dessus des résultats ; elle paraît dans la colonne de gauche, sous « Recherches », et se relance d'un clic, dans son dossier ou dans tous. Clic droit pour la renommer ou la retirer.
- **Ignorer la conversation** (menu « ⋯ » d'un message), comme dans Outlook : elle va aux éléments supprimés, et ce qui la continue la rejoint. Harfang fermé, le serveur s'en charge pour les comptes à l'écoute, et n'en dit rien aux appareils. Ce que vous avez envoyé reste où il est. « Annuler » tout de suite ; « Ne plus ignorer la conversation » depuis les éléments supprimés, ou depuis Paramètres → Lecture, qui les liste.
- Ces deux listes (compte par compte) et le choix pour les accusés de lecture suivent la personne d'un appareil à l'autre.
- **Essais** : 2 de plus (filtre des listes en IMAP, avec Dovecot ; conversation reconnue à son numéro ou à ce à quoi le message répond), 1 pour les comptes à l'écoute (conversation ignorée, Harfang fermé) et 3 parcours d'interface (filtres, recherche enregistrée, conversation ignorée et sa liste dans les réglages).

**Aller vite**

- **Étapes rapides**, comme dans Outlook : plusieurs actions d'un seul geste (« Terminé » : lu, puis archivé ; « Répondre et supprimer » ; « Transférer à » une adresse choisie d'avance ; déplacer, catégoriser, épingler…). Créées dans Paramètres → Liste des messages, à partir d'un modèle ; lancées du bouton en forme d'éclair de la barre du haut, du clic droit, de la palette ou de `Ctrl+Maj+1` à `9`. Elles suivent la personne d'un appareil à l'autre, compte par compte.
- **Palette de commandes** (`Ctrl+K`, `⌘K` sur Mac) : aller à un dossier, agir sur le message ouvert, lancer une étape rapide, ouvrir une section des réglages, changer de style ou de compte, en quelques lettres, sans accents ni majuscules ; sinon, chercher ce texte dans le courrier. Accessible au clavier et aux lecteurs d'écran.
- Dans le texte d'un message, `Ctrl+K` insère un lien, comme dans un traitement de texte.
- **Essais** : 3 parcours d'interface (étape créée d'un modèle puis lancée par son raccourci, « Répondre et supprimer » au clic droit, palette : actions, dossiers, réglages, recherche et lien dans la rédaction).

**Contacts**

- **Des photos** : « Ajouter une photo » dans une fiche ; recadrée au centre et réduite (256 × 256, JPEG) avant d'être enregistrée, elle se montre à la place des initiales dans le carnet, la liste des messages et le message ouvert, demandée seulement pour les fiches qui se montrent. Une photo qui n'est qu'une adresse du Web n'est jamais chargée (le site saurait qu'on regarde la fiche) ; une photo importée trop lourde est réduite elle aussi.
- **Des groupes** : « Nouveau groupe… » (bouton « Plus d'actions » du carnet), avec des contacts choisis par leur nom et des adresses d'ailleurs. **Écrire au groupe** depuis sa fiche, ou son nom tapé dans « À » : chacun de ses membres devient destinataire. Une fiche montre ses groupes, et s'y ajoute ou s'en retire de son bouton « Groupes ».
- Importer un carnet **garde ses groupes** (ils étaient écartés) : ceux d'Apple (iCloud, Contacts de macOS) et de vCard 4, membres retrouvés par le numéro de leur fiche ; l'export les écrit des deux façons. Sur un serveur CardDAV, un groupe s'écrit à la façon de sa fiche (un nouveau, à la façon d'Apple), et seules les lignes qui changent sont récrites.
- **Fusionner les doublons** : Harfang trouve les fiches de la même personne (même adresse, même numéro, même nom dans un autre ordre ou sans accents), montre laquelle restera et y réunit le reste : adresses, numéros, notes bout à bout, photo, groupes. Les paquets se choisissent un à un.
- **Essais** : 9 de plus (photos en vCard 2.1, 3.0 et 4.0, groupes d'Apple et de vCard 4, aller-retour d'un fichier, lignes CardDAV, doublons et fusion) et 8 parcours d'interface (photo ajoutée puis montrée partout, même dans les lignes déjà dessinées ; groupe créé ; écrire au groupe ; groupes d'une fiche ; fusion ; import d'un carnet d'Apple ; carnet tenu par Harfang).

**Clés d'accès : Face ID, Touch ID**

- **Entrer sans mot de passe** sur les appareils où vous l'activez (Paramètres → Compte ; avec les comptes locaux, Profil et sécurité) : Face ID ou Touch ID sur iPhone, iPad et Mac, Windows Hello, l'empreinte d'un téléphone, une clé de sécurité. À l'écran de connexion, « Se connecter avec Face ID ou Touch ID » ; le mot de passe reste toujours possible. Il faut une adresse par nom, en HTTPS.
- **Ni visage ni empreinte ne quittent l'appareil.** Harfang garde la partie publique de la clé, et ce qu'elle ouvre — l'adresse et le mot de passe de courriel, ou, avec les comptes locaux, la clé de chiffrement de la personne — chiffré par un secret que seul l'appareil sait refaire (l'extension WebAuthn « PRF ») : une copie des données de Harfang ne permet pas d'entrer. Les clés sont vérifiées par Harfang lui-même, sans bibliothèque ajoutée : défi à usage unique, site, personne reconnue par l'appareil, compteur d'une clé copiée.
- **La liste des clés** dit quand chacune a servi ; « Retirer » en ôte une (un téléphone perdu, depuis un autre appareil). Un mot de passe de courriel changé : Harfang le dit, et « Activer sur cet appareil » remet la clé à jour. Avec les comptes locaux, une clé vaut la validation en deux étapes ; un mot de passe réinitialisé par l'administrateur retire les clés de la personne.
- **Essais** : 16 pour les clés (ES256, Ed25519 et RS256, signature retouchée, autre site, clé copiée, secret de l'appareil, registre, les deux modes par le serveur, limite des essais ratés) et 12 parcours d'interface avec un appareil imité par Chrome, dont la façon de Safari (le secret à la signature suivante ; la demande à l'appareil dans le clic même, son défi demandé d'avance) et un appareil qui ne sait pas le faire. Vérifié avec des appareils imités seulement.

**Boîtes partagées**

- **Les boîtes partagées avec vous** (« info@… », « ventes@… ») paraissent dans la colonne de gauche, sous « Boîtes partagées ». Sur un serveur IMAP (Dovecot, Cyrus…), leurs dossiers s'y déplient comme les vôtres, dossiers publics compris ; sur un serveur JMAP (Stalwart, Fastmail…), un clic ouvre la boîte à la place de la vôtre, et « Ma boîte » vous y ramène.
- **On y travaille comme chez soi** : ce qu'on y supprime va à sa corbeille, ce qu'on y archive à ses archives (sans dossier d'archives, Harfang le dit plutôt que de sortir le message de la boîte commune). **Écrire en son nom** : son adresse s'ajoute au choix « De », et la copie de ce qui part va à ses éléments envoyés ; ses pièces jointes viennent de son compte.
- **Ce qui reste à vous** : votre carnet, votre agenda, vos règles, votre réponse d'absence et ce que l'appareil garde hors ligne. Depuis une boîte ouverte à la place de la vôtre, l'agenda et les contacts vous ramènent d'abord chez vous.
- **Essais** : 5 pour le mode IMAP (dossiers d'autres personnes et dossiers publics, rôles, suppression vers leur corbeille, envoi en leur nom, identité qu'on ne modifie pas) et 5 parcours d'interface sur un serveur JMAP (ouverture, pièce jointe prise à son compte et refusée ailleurs, envoi avec pièce jointe, réglages, retour pour l'agenda).

**Messages revenus**

- **Les avis de non-remise en clair** : au-dessus d'un message revenu (« Undelivered Mail », « Delivery Status Notification »), à qui il n'a pas été remis et pourquoi, en français ou en anglais (adresse inexistante, domaine, boîte pleine ou fermée, message trop gros, refus faute de SPF, DKIM ou DMARC, filtre du destinataire…), avec la réponse exacte du serveur à déplier. Gmail, Microsoft, Postfix et les autres (RFC 3464 et 6533). L'avis lui-même n'est pas touché.
- **Corriger et renvoyer** : le message parti se rouvre comme un nouveau, avec son texte et ses pièces jointes ; les adresses refusées sont marquées en rouge. S'il n'est plus dans les éléments envoyés, celui que l'avis porte est repris comme brouillon.
- Un avis de retard se dit sans alarme, avec la date jusqu'où le serveur réessaie.
- **Essais** : 5 pour la lecture des avis (Gmail, Postfix, Microsoft, adresses en UTF-8, codes vagues) et 4 parcours d'interface (échec, renvoi corrigé, message joint repris, retard).

**Ce que font les autres**

- **Codes à usage unique** : quand un message donne un code à recopier (validation, connexion, mot de passe oublié), il paraît au-dessus du message avec **Copier le code** ; le message n'est pas touché. Il se lit aussi en premier dans la notification (« Code : 482913 »), dès qu'elle montre l'objet, avec un bouton **Copier le code** sur Android et sur ordinateur ; Harfang ouvert, son arrivée s'annonce dans la page. Les codes promo, postaux, clients, de suivi ou d'erreur, les numéros de téléphone et les messages douteux ou indésirables n'en proposent pas. Avec les comptes locaux, le code n'est envoyé qu'aux appareils qui montrent l'objet.
- **Liens sans pisteurs** : un lien ouvert depuis un message perd ses paramètres de suivi (`utm_source`, `fbclid`, `gclid`, `mc_eid`… une cinquantaine), et le détour par Google, Facebook, Instagram, YouTube, LinkedIn, Reddit, Slack ou Steam quand l'adresse visée y est écrite. Au clic, au clic du milieu comme au menu du lien ; le message garde les siens, et le reste de l'adresse est gardé tel qu'il est écrit. Les détours de sécurité (Safe Links, Proofpoint, Mimecast) restent. Paramètres → Lecture → « Ouvrir les liens sans leurs paramètres de suivi », éteint, s'en passe.
- **Modèles à champs** : écrits dans un modèle, `{prénom}`, `{nom}`, `{courriel}`, `{objet}`, `{date}`, `{jour}`, `{heure}` et `{moi}` se remplissent quand on l'insère, d'après le premier destinataire (son nom, sinon celui du carnet) et l'objet sans « RE : » ; ce qui n'a pas encore de valeur reste écrit, déjà choisi, et Harfang dit quoi remplir. En anglais : `{first name}`, `{subject}`… Le menu « Modèles » les rappelle.
- **« @ » pour mentionner** : dans le texte, « @ » et les premières lettres d'un nom ouvrent une courte liste de contacts ; celui qu'on choisit est écrit (« @Léa Fortin », un lien vers son adresse) et ajouté aux destinataires s'il n'y était pas. Échap laisse le « @ » tel quel ; une adresse tapée (« a@b.test ») n'ouvre rien.
- **Toutes les pièces jointes** : le menu du compte (ou la palette) montre les fichiers reçus et envoyés de tous les dossiers, les plus récents d'abord — par genre (images, PDF, documents, autres), reçus ou envoyés, et par recherche. Un fichier s'ouvre sur place ou se télécharge, et « Ouvrir le message » mène à son message. Les logos glissés dans le texte, les invitations, la corbeille et les brouillons n'y sont pas.
- **Faire de la place** : Paramètres → Compte (ou la palette) montre les messages les plus lourds de tous les dossiers — plus de 2, 5, 10 ou 25 Mo, la pièce jointe qui pèse —, à cocher et à mettre à la corbeille, avec « Annuler », et ceux qui en envoient le plus ; la corbeille et les indésirables s'y vident, et les infolettres sont à un clic. Une boîte pleine à 90 % le dit, une fois par jour. En mode IMAP, la recherche par taille passe par le serveur (`LARGER`, `SMALLER`).
- **Nouveaux expéditeurs à trier**, si on le veut (comme l'écran de HEY) : Paramètres → Lecture → « Trier d'abord les nouveaux expéditeurs ». Le premier message de quelqu'un qui ne vous a jamais écrit, et à qui vous n'avez jamais écrit, va dans un dossier « À trier », que Harfang crée ; un avis au-dessus de la boîte de réception le dit. **Accepter** ramène ses messages dans la boîte de réception, et les suivants y arrivent ; **Refuser** le bloque (règles du serveur) et range ses messages aux indésirables, ou, sans règles, aux éléments supprimés avec les suivants. Jamais un message qui donne un code à usage unique, ni quelqu'un de votre carnet ; seulement ce qui arrive après le choix. Harfang fermé, le serveur s'en charge pour les comptes à l'écoute, sans notification ; ce qu'il a retenu de quelqu'un du carnet, qu'il ne voit pas, revient à l'ouverture.
- **Réponse rapide** : sous le plus récent message d'une conversation, « Répondre à… » ; quelques mots et **Envoyer** (ou Ctrl + Entrée), sans quitter la conversation. Elle passe par la rédaction : signature, message cité, « Annuler l'envoi », « Répondre à tous » à cocher. Ce qui l'arrête (une pièce jointe annoncée mais absente, une adresse) ouvre la rédaction, le texte déjà écrit ; « Continuer dans la rédaction » aussi. Le texte tapé tient quand le volet se redessine.
- **La rédaction dans sa propre fenêtre** : sur ordinateur, « Ouvrir dans une nouvelle fenêtre » enregistre le brouillon et le reprend dans une fenêtre à part, seule, son objet pour titre. Elle se ferme d'elle-même une fois le message envoyé (après « Annuler l'envoi ») ou fermé. Avec les comptes locaux, elle s'ouvre dans le bon compte sans changer celui que Harfang rouvrira.
- **Réagir d'un emoji** : le bouton « Réagir » d'un message propose huit emoji ; la réaction part à tous, au format de Gmail (une partie `text/vnd.google.email-reaction+json`, avec un texte et une version HTML pour les autres logiciels). Les réactions reçues, de Gmail comme de Harfang, se lisent sous le message visé, par emoji, avec qui les a envoyées, au lieu d'encombrer la conversation ; une réaction mal formée redevient un message. Les limites de Gmail sont suivies : pas d'infolettre, pas de copie cachée, pas plus de 20 destinataires ni de 20 réactions.
- **Partager un dossier ou un calendrier** avec quelqu'un du même serveur : « Partager… » dans le menu d'un dossier, « Partager « … »… » dans les options de l'agenda. On cherche la personne dans l'annuaire du serveur (ou, en IMAP, on donne son adresse), puis « Peut lire », « Peut lire et classer » ou « Peut tout faire » ; la fenêtre montre avec qui c'est déjà partagé et retire quelqu'un d'un clic. Des droits posés ailleurs restent tels quels (« Droits particuliers »). Sur un serveur JMAP, le partage de JMAP (RFC 9670 et ses brouillons pour le courriel et l'agenda, comme chez Stalwart) ; sur un serveur IMAP, ses droits d'accès (RFC 4314), quand il les annonce.
- **Accessibilité** (Paramètres → Accessibilité) : la **taille du texte**, de 100 à 200 %, agrandit toute l'interface, icônes et messages compris, comme le zoom du navigateur ; une fenêtre devenue trop étroite prend la disposition du téléphone, et sur un téléphone la taille s'arrête là où tout tient encore. Une **police plus lisible**, ou **pour la dyslexie** (OpenDyslexic si l'appareil l'a, sinon Comic Neue, plus espacée, sans capitales ni italiques imposées) ; **mouvement réduit** ; **contraste élevé** (aussi quand le système le demande) ; le **lecteur d'écran** entend ce qui arrive dans la liste ouverte et le nombre de résultats d'une recherche. Les courriels reçus gardent leur police et leurs couleurs. La taille du texte est propre à chaque appareil ; le reste suit la personne. Le séparateur de la liste dit sa largeur au lecteur d'écran.
- **Traduire un message**, par un LibreTranslate que l'administrateur installe à côté de Harfang (`TRANSLATE_URL`, et `TRANSLATE_KEY` s'il demande une clé) : un message écrit dans une autre langue le dit au-dessus de son texte, avec **Traduire en français** ; la traduction prend sa place, mise en forme, liens et images compris, et **Afficher l'original** y revient. La langue se devine dans la page, sans rien envoyer ; « Ne plus le proposer pour cette langue » s'en souvient, et le menu « ⋯ » traduit toujours. Seul le texte part, par morceaux : les adresses des liens et des images, et les styles, attendent dans la page. Un morceau abîmé en route, ou dont le traducteur aurait ajouté un lien ou changé une adresse, reste dans sa langue ; ce que le traducteur refuse (trop long, trop à la fois) se redemande par moitiés. Paramètres → Lecture → « Proposer de traduire un message écrit dans une autre langue », « Traduire vers », les langues qu'on ne propose plus (ces choix suivent la personne).
- **Assistant**, si l'administrateur en choisit un : un modèle de langue qui tourne chez lui, derrière Ollama, llama.cpp, LM Studio ou vLLM (`ASSISTANT_URL`, `ASSISTANT_MODEL`), ou Claude, d'Anthropic (`ASSISTANT=claude`, `ANTHROPIC_API_KEY`), par sa bibliothèque officielle. L'étincelle de l'en-tête d'une conversation (ou « Résumer la conversation » dans le menu « ⋯ ») en écrit le résumé en tête de ses messages, au fil, à copier ou à refaire ; **Proposer une réponse…** (même menu, ou l'étincelle de la réponse rapide) écrit un brouillon d'après ce qu'on veut dire (« oui pour jeudi, demander l'heure »), qui passe dans la rédaction ou la réponse rapide, où on le relit avant de l'envoyer. Seule la conversation lue part, quand on le demande : le texte de ses messages sans l'historique cité ni les destinataires, les plus récents d'abord (`ASSISTANT_MAX_CHARS`). Les consignes disent au modèle que les courriels sont des données, non des ordres, et qu'un brouillon ne promet rien qu'on ne lui ait dit ; ce qu'il écrit s'affiche en texte, à part, sans sa « réflexion », jamais à la place d'un message. Ses refus (clé, modèle, surcharge, conversation trop longue) se disent en clair. Une demande à la fois par personne, trois en tout ; rien n'est gardé, et le journal ne note que des nombres. Paramètres → Lecture → « Proposer de résumer une conversation et de rédiger une réponse », éteint, le cache.
- **Tâches**, comme chez Outlook, Gmail ou Thunderbird : des choses à faire en dehors des courriels, dans leur propre module, à côté de l'agenda. Une ligne écrite en haut fait une tâche ; sa fiche lui donne une échéance (un jour, ou une heure), une priorité, des notes et une liste. Elles se rangent par échéance (en retard, aujourd'hui, demain, cette semaine, plus tard, sans échéance) ; cochée, une tâche s'en va, avec « Annuler », et celle qui se répète passe à sa prochaine date ; les faites se montrent sur demande, pour en rouvrir une. L'agenda montre celles qui ont une échéance et ouvre leur fiche. Ce sont celles du serveur d'agenda, que vos autres appareils et applications de tâches voient aussi : un serveur JMAP qui les offre (JMAP Tasks), sinon CalDAV (les VTODO de Nextcloud, Radicale…, et en mode JMAP celles de `CALDAV_URL`, avec le même accès) ; à défaut (Gmail…), Harfang les garde, par personne, dans `taches/`, sauvegardes comprises. Ce qu'une autre application y a mis (rappels, sous-tâches, catégories, répétitions, exceptions) est gardé tel quel. `TASKS=off` les laisse au seul serveur JMAP qui les offre.
- **Expéditeur vérifié** : quand le domaine de l'expéditeur a signé l'envoi (DMARC), ce domaine se lit à côté de son nom (« ✓ banque.com ») — c'est lui qu'il faut regarder, pas le nom affiché. Une marque qui protège son nom et publie son logo (BIMI) le voit remplacer ses initiales : le serveur le cherche une fois par jour, par le chemin du relais d'images, et ne laisse passer qu'un SVG sans rien qui s'exécute. Paramètres → Lecture → « Logos des expéditeurs vérifiés » ; `BIMI=off` pour l'administrateur. Le choix des liens ouverts et celui des logos suivent maintenant la personne d'un appareil à l'autre.
- **Cartes de réservation et de colis** : un message qui décrit un vol, un hôtel, une table au restaurant, un spectacle, une voiture, un train, un autobus ou un colis à la façon que lit Gmail (schema.org, en JSON-LD ou en microdonnées) a sa carte au-dessus de lui, aux heures du lieu : le numéro de réservation se copie, **Ajouter à l'agenda** ouvre un événement déjà rempli (titre, lieu, heures, numéro), **Suivre le colis** mène au transporteur. Une réservation annulée est barrée ; un message douteux ou indésirable n'en a pas.
- **Sous-adresses** : « vous+boutique@… » arrive chez vous, si le serveur les accepte (la plupart le font). Au bas de Paramètres → Règles, Harfang en fabrique une du nom d'un site, à copier, et « Ranger ce qui y arrive… » ouvre l'éditeur de règle avec la condition déjà remplie. Un message reçu à une sous-adresse le dit sous son en-tête, avec les mêmes boutons : si elle reçoit des pourriels, on sait qui l'a laissée filer.
- **winmail.dat** : ce fichier qu'Outlook joint quand il garde pour lui la mise en forme enferme les vraies pièces jointes ; Harfang les en sort, juste sous lui, et elles s'ouvrent comme les autres, avec les mêmes précautions (une page HTML n'est que téléchargée). S'il n'y en a pas, le texte mis en forme s'ouvre en « message.rtf ». Les noms gardent leurs accents, quel que soit l'alphabet d'Outlook ; un message joint ou un objet incrusté n'en sortent pas, et Harfang le dit. Le fichier lui-même reste là, tel qu'il est arrivé.
- **Essais** : 3 pour les codes (30 messages de vrais services, en français et en anglais, codes et faux amis ; la notification et ses boutons), 2 pour les comptes à l'écoute (le code envoyé, ou pas) et 4 parcours d'interface, dans une nouvelle suite, `ui-courrier` ; 2 pour les liens (douze adresses) et 3 parcours d'interface ; 2 pour les champs des modèles et les prénoms, et 4 parcours d'interface (modèle rempli, champ à remplir, mention, Échap) ; 3 pour winmail.dat (pièces, alphabets, texte RTF compressé selon l'exemple de Microsoft, fichier tronqué) et 3 parcours d'interface (pièces sorties, servies comme les autres, « message.rtf ») ; 2 pour les sous-adresses (reconnues, fabriquées, leur règle) et 2 parcours d'interface (le message qui le dit, Paramètres → Règles) ; 2 pour les réservations (vol, hôtel, colis, spectacle, annulée, doublon, JSON mal écrit, lien qui n'est pas une page web) et 3 parcours d'interface (les cartes, l'événement rempli, le colis et la table en microdonnées) ; 2 pour les logos BIMI (domaine qui protège son nom ou son parent, DMARC laxiste ou partiel, SVG qui agit ou pointe ailleurs, adresse http, mémoire, `BIMI=off`) et 2 parcours d'interface (le domaine vérifié, le logo demandé ou non) ; 2 pour la taille en IMAP, avec Dovecot (un dossier, tous) et 3 parcours d'interface (les gros messages et qui les envoie, la corbeille et « Annuler », vider ; un serveur qui ne trie pas par taille, l'avis d'une boîte pleine) ; 2 pour le genre des pièces et ce qui compte comme un fichier, 3 parcours d'interface (tous les dossiers, par genre, envoyées, recherche par nom, aperçu, ouvrir le message) ; 1 pour les nouveaux expéditeurs (jamais écrit ni reçu, code, accepté, carnet, brouillon, avant le choix, demande en échec, recherche qui se poursuit), 1 pour les comptes à l'écoute (retenu sans notification, avec Dovecot) et 2 parcours d'interface (le réglage, le dossier créé, l'avis, accepter, refuser et bloquer, la suite d'un accepté, ce que le serveur a retenu de quelqu'un du carnet) ; 3 parcours d'interface pour la réponse rapide (le texte qui tient, l'envoi sans rédaction, ce qui l'arrête, « Continuer dans la rédaction ») et 3 pour la fenêtre de rédaction (le brouillon enregistré, la fenêtre seule et son titre, l'envoi qui la ferme) ; 4 pour les réactions (l'emoji valable ou non, à quoi l'on peut réagir, le regroupement, le courriel envoyé), 1 avec Dovecot (la partie de réaction, sans trombone) et 2 parcours d'interface (une réaction reçue sous son message, réagir, ce qui ne le permet pas) ; 2 pour le partage (les trois niveaux et les droits IMAP, ce qui change), 4 avec Dovecot, dont les droits d'accès sont maintenant activés pour les essais (partager, à deux niveaux, retirer, refuser « tout le monde ») et 3 parcours d'interface (un dossier : chercher dans l'annuaire ou donner l'adresse, rouvrir, retirer ; un calendrier) ; 2 pour l'accessibilité (toute la feuille de style et ses seuils agrandis, de 100 à 200 % et selon la largeur) et une suite d'interface de plus, `ui-acces`, aussi dans Safari (200 % et la disposition du téléphone, 125 % sur grand écran, la liste et son séparateur, un menu là où l'on clique, le message à la taille du texte puis de retour ; la police pour la dyslexie, le mouvement, le contraste ; les annonces du lecteur d'écran ; un nom pour chaque commande et rien qui déborde, à 100 et à 200 %) ; 7 pour la traduction (la langue de 22 textes, les paragraphes d'un texte simple et ses adresses, le traducteur : sa clé, ses refus, ses moitiés, la langue déjà la bonne ou qu'il ne fait pas, les demandes de la page) et 2 parcours d'interface (proposer, traduire un message HTML puis revenir à l'original, ne plus proposer ; traduire un texte simple par le menu, puis reproposer une langue dans les réglages) ; 10 pour l'assistant (ses consignes, la « réflexion » cachée ; un modèle chez soi : au fil, d'un bloc, ses refus, muet, intarissable ; les demandes mal formées, trop longues, trop nombreuses ; Claude par la vraie bibliothèque d'Anthropic, contre un faux serveur : la demande, ses refus avant et après avoir commencé, ses clés ; éteint, et le journal sans contenu), 1 avec les comptes locaux (la session du compte le dit ; il ne répond qu'à la personne connectée) et 2 parcours d'interface (résumer : le modèle occupé puis réessayer, au fil, gardé, copié, fermé, masqué par le réglage ; proposer une réponse : par le menu vers la rédaction, par la réponse rapide, « Annuler » en chemin) ; 15 pour les tâches (des VTODO lus et réécrits sans rien perdre : fuseaux, jours, durée, faite puis rouverte, répétition écrite puis retirée ; la prochaine date, même au changement d'heure ; le rangement et les priorités ; la liste de Harfang : refus expliqués, fichier lisible de la personne seule, jamais remplacé s'il est abîmé, effacé avec elle ; qui les garde, panne comprise), 6 avec un vrai serveur Radicale (les listes, celle des rappels d'abord ; créer, cocher, renommer une tâche venue d'ailleurs, supprimer ; un serveur JMAP sans tâches, avec `CALDAV_URL`) et 8 parcours d'interface (le module et ses groupes, ajouter d'une ligne, cocher une tâche qui revient, cocher puis « Annuler », changer l'heure et la priorité, l'agenda qui les montre et ouvre leur fiche, les tâches faites, au téléphone).

**La fenêtre Paramètres, revue**

- **Chercher un réglage** : un champ en haut de la liste des sections cherche dans toutes à la fois — le nom d'un réglage, son aide et ses choix, sans se soucier des accents. `Entrée` ouvre le premier résultat : sa section s'ouvre, le réglage s'éclaire un instant et reçoit le curseur. Le nombre de résultats se dit au lecteur d'écran ; chercher ne demande rien au serveur.
- **Des interrupteurs** pour les choix à deux états (raccourcis, avatars, conversations, notifications, accusés de lecture, texte cité, liens, traduction, assistant, logos, nouveaux expéditeurs, pièces jointes oubliées, répondre à tous…), avec un nom qui dit ce qui est allumé ; leur aide, dessous, se lit aussi au lecteur d'écran. Les listes de choix ont toutes la même largeur.
- **Tout s'applique aussitôt, et l'en-tête le dit** : « Enregistrement… », puis « Enregistré » ; sans réseau, « En attente du réseau » (les réglages partent au retour du réseau). Plus de bouton « Fermer » en bas : un × en haut, comme ailleurs.
- **« Cet appareil seulement »** marque les réglages qui restent sur l'appareil (style, densité, langue, raccourcis, taille du texte…) ; les autres suivent la personne.
- **Rien d'écrit ne se perd sans qu'on le dise** : votre nom, votre mot de passe, la réponse automatique, l'identité d'envoi et les serveurs permis attendent leur bouton « Enregistrer » ; changer de section, `Échap` ou × demandent d'abord « Abandonner vos changements ? ». `Entrée` dans un champ ne ferme plus la fenêtre. La réponse automatique dit ses erreurs sous le champ en cause, qui reçoit le curseur.
- **La langue ne recharge plus tout d'un coup** : la choisir propose **Recharger maintenant**, quand on veut.
- **Au téléphone**, les paramètres prennent tout l'écran : la liste des sections, par groupes titrés, puis la section choisie, avec « ‹ Paramètres » pour revenir ; le bouton Retour et `Échap` y reviennent aussi, avant de fermer. Les interrupteurs restent à côté de leur nom.
- **Au clavier et au lecteur d'écran** (WCAG 2.2, motif « onglets » de l'ARIA APG) : sur un grand écran, les sections sont des onglets verticaux (flèches, Début, Fin) qui commandent le panneau, lequel porte le nom de la section ; le curseur va d'emblée à la recherche. Chaque réglage a une étiquette, ses blocs à plusieurs champs se lisent comme des groupes nommés. Les contours des champs, interrupteurs et cases se voient mieux sur fond sombre (3:1 au moins, WCAG 1.4.11).
- Le **mode débogage** est passé dans « À propos » ; « Voir les raccourcis » s'ouvre depuis le réglage des raccourcis.
- **Essais** : une nouvelle suite d'interface, `ui-reglages`, dans Chrome et dans Safari (20 contrôles : onglets et noms, interrupteurs et enregistrement, recherche sans le serveur, `Échap`, flèches, garde des changements, langue, téléphone).

**Tenue**

- **Une fuite corrigée en mode IMAP** : une demande qui dépendait d'une autre déjà en échec (l'agenda d'un compte qui n'en a pas, par exemple) laissait derrière elle une minuterie qui ne s'arrêtait jamais ; il s'en ajoutait une toutes les dix minutes par compte, chacune avec une erreur au journal.
- Les rappels d'agenda ne redemandent plus à un serveur qui a déjà dit non, et suivent les changements faits aux réglages d'un compte sans attendre un redémarrage.
- Un message montré pendant qu'une fenêtre de compte est ouverte ne disparaît plus avec elle.
- **Après une reconnexion en pleine rédaction**, le curseur revient dans le texte même quand Safari tient la page pour inerte un moment de plus (vu sur un Mac chargé) : Harfang l'y remet à intervalles, et la première touche tapée l'y ramène. La suite de ce qu'on tape ne se perd plus, et ne déclenche pas un raccourci.
- **Essais** : 7 de plus pour les agendas (gros, trop gros, Google qui ne change pas, adresses d'agendas publiés) et la fuite, 2 pour le passage d'une adresse vers les agendas abonnés, et 2 parcours d'interface (l'adresse d'un agenda Google mise dans le champ CalDAV d'un compte, les messages d'une fenêtre de compte).

**Entretien**

- **Appareils connectés** (Paramètres → Compte ; avec les comptes locaux, Profil et sécurité) : où Harfang est ouvert à votre nom — « iPhone · Safari », « Mac · Chrome » —, depuis quand, et sa dernière activité ; celui que vous tenez est marqué « cet appareil ». **Déconnecter** ferme Harfang sur un autre (un téléphone perdu, un ordinateur prêté) ; **Déconnecter mes autres appareils** les ferme tous sauf celui-ci, même ceux ouverts avant que la liste existe. Harfang ne garde de chacun ni adresse IP ni lieu : le genre d'appareil et de navigateur, et deux dates. Avec les comptes locaux, la liste remplace « Sessions ouvertes », et un appareil déconnecté ne reçoit plus de notifications.
- **Une nouvelle version se dit** : une fois, avec un lien vers ses nouveautés, puis dans Paramètres → À propos (avec les comptes locaux, aux administrateurs seulement, aussi dans Administration), avec la façon de mettre à jour. L'image Docker le demande à GitHub une fois par jour, sans rien envoyer d'autre que la version en marche ; `UPDATE_CHECK=off` s'en passe.
- **Une CI plus courte** : les essais se font sur plusieurs postes à la fois — le serveur, et l'interface en quatre parts de durée égale — et l'image ne se construit que si tout réussit. Safari a son propre parcours, à côté, sur un Mac de GitHub : il ne retient pas l'image, car ces Mac sont parfois tous pris. Une poussée plus récente sur la même branche arrête la précédente (sauf sur main et pour une version).
- **Safari dans les essais** : 14 des 16 suites de l'interface se jouent aussi dans WebKit, le moteur de Safari (iPhone, iPad, Mac), sur un Mac de GitHub ; ce que seul Chrome sait imiter (réseau coupé, clé d'accès, notifications accordées, toucher) y est sauté, en le disant. `npm run test:safari` fait de même sur un Mac. Ce qu'elles ont trouvé venait des essais, pas de Harfang : l'heure s'écrit « 11:56 » dans Safari, « 11 h 56 » dans Chrome ; une image collée n'y pèse pas le même poids.
- **Essais** : 11 pour les appareils connectés (liste et noms, nom corrigé par la page, un appareil déconnecté, tous les autres même absents de la liste, après un redémarrage, fichier sans nom ni adresse ; avec les comptes locaux, l'appareil d'un autre refusé) et 4 pour l'avis de nouvelle version (version plus récente, ce qui est envoyé, préversion et même version tues, `UPDATE_CHECK=off`, administrateurs seulement avec les comptes locaux) ; 7 parcours d'interface (avis dit une fois, « À propos », la liste, un appareil puis tous les autres déconnectés, comptes locaux). Corrigé dans les essais eux-mêmes : une attente qui ne vérifiait qu'une fois une condition demandée au serveur, un nettoyage qui n'attendait pas l'arrêt de Harfang, et un changement de personne où la page, en se rechargeant d'elle-même comme prévu, coupait l'essai en route ; une suite qui s'arrête dit maintenant à quelle étape.

Images from people you know, without asking; Google Calendar; passkeys (Face ID, Touch ID); shared mailboxes; ideas taken
from other mail apps — one-time codes, links without trackers, booking cards, tasks, translation… — and a reworked Settings
window.

**Images in emails**

- **No more asking for people you know**: by default, images show by themselves when the message comes from your address book, from someone you wrote to or from an approved sender. For others, the banner still asks. Settings → Reading → External images: “From people I know, otherwise ask” (new, the default), “Always ask”, “Always show”. “Ask” becomes this new choice once; to always be asked, choose “Always ask” again.
- **“Always for…”** in the banner: for that address, or for its whole domain (“bookshop.ca” for “news.bookshop.ca”), never offered for Gmail, Outlook, iCloud and the other services where anyone can get an address. The list follows the person from one device to another and can be reviewed under Settings → Reading.
- **Safeguards**: never by themselves in Junk, nor when your server could not confirm the sender. Your own address, the most forged of all, is enough only when the server confirmed the message (your sent messages and drafts, yes). Tracking pixels (tiny or hidden images) are never loaded.
- **Through the Harfang server**, as with Gmail, Fastmail or Proton: the sender sees the server, not your device or your browser, nor where you are reading from (unless you are where the server is). They can still tell that the message was opened. Only real images pass (no SVG), of 10 MB at most, never from an address on the local network; nothing is fetched before the message is opened. `IMAGE_PROXY=off` lets each device fetch them itself; `IMAGE_PROXY_PRIVATE=on` allows images from the local network.
- A reply shows quoted images through the server too; the message you send keeps their original address.
- **Tests**: 19 interface flows on images (also under WebKit, Safari's engine), 11 more tests for the relay (home addresses, real images only, sizes, delays, redirections) and the list of images always allowed.

**Google Calendar and subscribed calendars**

- **Your Google Calendar opens**: the address of a published calendar (`.ics`, Google Calendar included) pasted into an account's “Calendar (CalDAV)” field could not work — that field expects a CalDAV server, and Gmail has none — and Harfang sent the account's password to it. From the account window, it now becomes a subscribed calendar, and Harfang says so; those already saved become one by themselves the next time Harfang opens. The server refuses it in an account's settings.
- **Clear messages with Google**: an address Google does not give out (private calendar, inexact secret address) says where to find the “secret address in iCal format”; a refusal from Google over CalDAV says to subscribe instead.
- **Large calendars get through**: a calendar kept for years (Google gives its whole history) was refused above 5 MB. Harfang now reads up to 40 MB and keeps series and the last two years: a ten-year calendar with 20,000 events (17 MB) fits in 4.4 MB, is read three times faster and takes four times less memory.
- **Less work for nothing**: a calendar that has not changed is neither rewritten nor parsed again (Google changes a timestamp on every read), and those kept in memory have a limit (60 calendars, 24 MB).
- The name and color of a calendar that became a subscription come from its content, as long as you have not changed them.
- **The secret address stays secret**: the address of a subscribed calendar is kept encrypted on the server, with a key that is never in backups; backups no longer show it. An older list is encrypted as soon as it is read again.
- **Reminders for subscribed calendars**, chosen for each one (“Remind me of its events”, in “Subscribed calendars…”): those the calendar sets, otherwise your usual reminders, whether Harfang is open or closed.
- **A Gmail account with a password** no longer shows the “Contacts (CardDAV)” and “Calendar (CalDAV)” fields, which could not work, but an **Add my Google Calendar** button, which subscribes to its secret address.
- **Google calendar and contacts, editable**, through Google sign-in, if the administrator sets it up (`OAUTH_GOOGLE_AGENDA=on`, with the CalDAV and CardDAV APIs of their Google Cloud project). Harfang links only what the person allows. Checked against a simulated server only.
- **Reconnect**: an account linked through Microsoft or Google that the provider no longer lets in (Google application “in testing”, access revoked) reconnects from its settings or the welcome screen, without being removed; its settings stay.
- **Tests**: 4 more (encrypted address, reminders by choice, Google permissions, token shown to the calendar), 6 for accounts (subscribed calendar reminder with Harfang closed, calendar linked by token, reconnecting) and 2 interface flows (subscribed calendar reminder, Gmail account).

**Writing**

- **Strikethrough, highlighter and tables** in the formatting bar (and the signature's). In a table, Tab moves to the next cell, Shift+Tab to the previous one, and a row is added after the last one. The style is written in each cell: the recipient sees the same table.
- **High or low importance** (the “Importance” and “X-Priority” headers, read by Outlook and the others) and **read receipt request**, in “Message options” (the composer's “⋯” button). Recalled under the recipients, kept with the draft, the rescue copy and offline sending. Also in IMAP mode and local accounts.
- **When reading**: a red “!” for high importance, an arrow for low. A requested receipt is offered above the message, **Send the receipt** or **Don’t send**: nothing is sent by itself, the question does not come back (the “$MDNSent” keyword, also read by Thunderbird and the others), and the address is shown if the receipt would go somewhere other than the sender. Never for junk or in the trash; Settings → Reading can refuse them all. The receipt sent is a proper one (RFC 8098) and does not stay in sent items.
- A receipt that comes back reads plainly: “… opened your message”, or deleted it without opening it.
- **Forward as attachment** (a message's “⋯” menu): the whole message goes as an .eml, headers and attachments included, without quoting.
- **Resend this message** (the “⋯” menu of a sent message): it reopens as a new one, recipients, subject, text, attachments and importance included.
- **Tests**: 4 for importance and receipts (headers, receipt written and read back), 2 for IMAP sending (these headers, a whole message attached); 7 interface flows (formatting, options kept with the draft, receipt sent, refused, received, forward as attachment, resend).

**Organizing**

- **People and Newsletters**: two more filters above the list, and in the sort button under “Show”. “Newsletters” keeps what comes from a mailing list or a bulk sender (`List-Id` or `List-Unsubscribe` headers); “People”, everything else. Also in IMAP mode, searching all folders included.
- **Saved searches**, like folders: “Save the search” above the results; it appears in the left column, under “Searches”, and runs again in one click, in its folder or in all of them. Right-click to rename or remove it.
- **Ignore conversation** (a message's “⋯” menu), as in Outlook: it goes to Deleted Items, and what continues it joins it. With Harfang closed, the server takes care of it for watched accounts, and tells the devices nothing. What you sent stays where it is. “Undo” right away; “Stop ignoring conversation” from Deleted Items, or from Settings → Reading, which lists them.
- These two lists (account by account) and the choice for read receipts follow the person from one device to another.
- **Tests**: 2 more (list filter in IMAP, with Dovecot; conversation recognized by its number or by what the message replies to), 1 for watched accounts (ignored conversation, Harfang closed) and 3 interface flows (filters, saved search, ignored conversation and its list in settings).

**Going fast**

- **Quick steps**, as in Outlook: several actions in one go (“Done”: read, then archived; “Reply and delete”; “Forward to” an address chosen beforehand; move, categorize, pin…). Created under Settings → Message list, from a model; run from the lightning button in the top bar, by right-clicking, from the palette or with `Ctrl+Shift+1` to `9`. They follow the person from one device to another, account by account.
- **Command palette** (`Ctrl+K`, `⌘K` on a Mac): go to a folder, act on the open message, run a quick step, open a section of the settings, change style or account, in a few letters, regardless of accents and capitals; otherwise, search for that text in your mail. Usable with the keyboard and screen readers.
- In the text of a message, `Ctrl+K` inserts a link, as in a word processor.
- **Tests**: 3 interface flows (step created from a model then run by its shortcut, “Reply and delete” on right-click, palette: actions, folders, settings, search and link in the editor).

**Contacts**

- **Photos**: “Add a photo” in a card; cropped to the center and reduced (256 × 256, JPEG) before being saved, it shows in place of the initials in the address book, the message list and the open message, fetched only for the cards that show. A photo that is only a web address is never loaded (the site would know someone is looking at the card); an imported photo that is too heavy is reduced too.
- **Groups**: “New group…” (the address book's “More actions” button), with contacts chosen by name and addresses from elsewhere. **Write to the group** from its card, or its name typed in “To”: each of its members becomes a recipient. A card shows its groups, and is added to or removed from them with its “Groups” button.
- Importing an address book **keeps its groups** (they used to be left out): Apple's (iCloud, macOS Contacts) and vCard 4's, members found by the number of their card; exporting writes them both ways. On a CardDAV server, a group is written the way its card already is (a new one, Apple's way), and only the lines that change are rewritten.
- **Merge duplicates**: Harfang finds the cards of the same person (same address, same number, same name in another order or without accents), shows which one will remain and gathers the rest into it: addresses, numbers, notes end to end, photo, groups. Sets are chosen one by one.
- **Tests**: 9 more (photos in vCard 2.1, 3.0 and 4.0, Apple and vCard 4 groups, a file round trip, CardDAV lines, duplicates and merging) and 8 interface flows (photo added then shown everywhere, even in rows already drawn; group created; writing to the group; a card's groups; merging; importing an Apple address book; Harfang's own address book).

**Passkeys: Face ID, Touch ID**

- **Get in without a password** on the devices where you turn it on (Settings → Account; with local accounts, Profile and security): Face ID or Touch ID on iPhone, iPad and Mac, Windows Hello, a phone's fingerprint, a security key. On the sign-in screen, “Sign in with Face ID or Touch ID”; the password always remains an option. It takes an address by name, over HTTPS.
- **Neither face nor fingerprint leave the device.** Harfang keeps the public part of the passkey, and what it opens — the mail address and password, or, with local accounts, the person's encryption key — encrypted by a secret only the device can make again (the WebAuthn “PRF” extension): a copy of Harfang's data does not let anyone in. Passkeys are checked by Harfang itself, with no added library: single-use challenge, site, person recognized by the device, counter of a copied key.
- **The list of passkeys** says when each was last used; “Remove” takes one away (a lost phone, from another device). A changed mail password: Harfang says so, and “Turn on for this device” brings the passkey up to date. With local accounts, a passkey counts as two-step verification; a password reset by the administrator removes the person's passkeys.
- **Tests**: 16 for passkeys (ES256, Ed25519 and RS256, tampered signature, other site, copied key, the device's secret, registry, both modes through the server, failed-attempt limit) and 12 interface flows with a device imitated by Chrome, including Safari's way (the secret at the next signature; the request to the device made within the click itself, its challenge fetched ahead) and a device that cannot provide it. Checked with imitated devices only.

**Shared mailboxes**

- **Mailboxes shared with you** (“info@…”, “sales@…”) appear in the left column, under “Shared mailboxes”. On an IMAP server (Dovecot, Cyrus…), their folders unfold there like yours, public folders included; on a JMAP server (Stalwart, Fastmail…), a click opens the mailbox in place of yours, and “My mailbox” takes you back.
- **Work in them as at home**: what you delete goes to their trash, what you archive to their archive (without an archive folder, Harfang says so rather than take the message out of the common mailbox). **Write on their behalf**: their address joins the “From” choice, and the copy of what you send goes to their sent items; their attachments come from their account.
- **What stays yours**: your address book, your calendar, your rules, your out-of-office reply and what the device keeps offline. From a mailbox opened in place of yours, the calendar and contacts first take you back home.
- **Tests**: 5 for IMAP mode (other people's folders and public folders, roles, deleting to their trash, sending on their behalf, an identity that cannot be changed) and 5 interface flows on a JMAP server (opening, attachment taken from its account and refused elsewhere, sending with an attachment, settings, going back for the calendar).

**Returned messages**

- **Delivery failure reports made plain**: above a returned message (“Undelivered Mail”, “Delivery Status Notification”), to whom it was not delivered and why, in English or French (address does not exist, domain, mailbox full or closed, message too large, refused for lack of SPF, DKIM or DMARC, recipient's filter…), with the server's exact answer to unfold. Gmail, Microsoft, Postfix and the others (RFC 3464 and 6533). The report itself is not altered.
- **Fix and send again**: the message you sent reopens as a new one, with its text and attachments; refused addresses are marked in red. If it is no longer in your sent items, the copy the report carries is taken up as a draft.
- A delay report says so without alarm, with the date until which the server keeps trying.
- **Tests**: 5 for reading reports (Gmail, Postfix, Microsoft, UTF-8 addresses, vague codes) and 4 interface flows (failure, corrected resend, attached message taken up, delay).

**What others do**

- **One-time codes**: when a message gives a code to type in (verification, sign-in, forgotten password), it shows above the message with **Copy code**; the message is not touched. It is also read first in the notification (“Code: 482913”), as soon as it shows the subject, with a **Copy code** button on Android and on computers; with Harfang open, its arrival is announced in the page. Promo, postal, customer, tracking or error codes, phone numbers, and doubtful or junk messages offer none. With local accounts, the code is sent only to devices that show the subject.
- **Links without trackers**: a link opened from a message loses its tracking parameters (`utm_source`, `fbclid`, `gclid`, `mc_eid`… about fifty), and the detour through Google, Facebook, Instagram, YouTube, LinkedIn, Reddit, Slack or Steam when the target address is written in it. On click, middle click and the link's menu alike; the message keeps its own, and the rest of the address is kept as written. Security detours (Safe Links, Proofpoint, Mimecast) stay. Settings → Reading → “Open links without their tracking parameters”, turned off, does without it.
- **Templates with fields**: written in a template, `{first name}`, `{name}`, `{email}`, `{subject}`, `{date}`, `{day}`, `{time}` and `{me}` are filled in when you insert it, from the first recipient (their name, or the one in your contacts) and the subject without “RE:”; what has no value yet stays written, already selected, and Harfang says what to fill in. In French: `{prénom}`, `{objet}`… The “Templates” menu recalls them.
- **“@” to mention**: in the text, “@” and the first letters of a name open a short list of contacts; the one you pick is written (“@Léa Fortin”, a link to their address) and added to the recipients if they were not there. Escape leaves the “@” as it is; a typed address (“a@b.test”) opens nothing.
- **All attachments**: the account menu (or the palette) shows the files received and sent in all folders, newest first — by type (images, PDF, documents, others), received or sent, and by search. A file opens in place or downloads, and “Open the message” leads to its message. Logos placed in the text, invitations, the trash and drafts are left out.
- **Make room**: Settings → Account (or the palette) shows the heaviest messages in all folders — over 2, 5, 10 or 25 MB, the attachment that weighs —, to check and move to the trash, with “Undo”, and those who send the most of them; the trash and junk are emptied there, and the newsletters are one click away. A mailbox that is 90% full says so, once a day. In IMAP mode, searching by size goes through the server (`LARGER`, `SMALLER`).
- **New senders to screen**, if you want (like HEY's screener): Settings → Reading → “Screen new senders first”. The first message from someone who never wrote to you, and whom you never wrote to, goes to a “To screen” folder that Harfang creates; a notice above the inbox says so. **Accept** brings their messages back to the inbox, and the next ones arrive there; **Refuse** blocks them (server rules) and moves their messages to junk, or, without rules, to Deleted Items along with the next ones. Never a message that gives a one-time code, nor someone in your address book; only what arrives after the choice. With Harfang closed, the server takes care of it for watched accounts, without a notification; what it held from someone in the address book, which it does not see, comes back when Harfang opens.
- **Quick reply**: under the most recent message of a conversation, “Reply to…”; a few words and **Send** (or Ctrl + Enter), without leaving the conversation. It goes through the editor: signature, quoted message, “Undo send”, “Reply all” to tick. What stops it (an attachment announced but missing, an address) opens the editor with the text already written; so does “Continue in the editor”. The typed text holds when the pane is redrawn.
- **The editor in its own window**: on a computer, “Open in a new window” saves the draft and picks it up in a separate window, alone, with its subject as title. It closes by itself once the message is sent (after “Undo send”) or closed. With local accounts, it opens in the right account without changing the one Harfang will reopen.
- **React with an emoji**: a message's “React” button offers eight emoji; the reaction goes to everyone, in Gmail's format (a `text/vnd.google.email-reaction+json` part, with a text and an HTML version for other apps). Reactions received, from Gmail or Harfang, show under the message they answer, by emoji, with who sent them, instead of cluttering the conversation; a malformed one becomes a message again. Gmail's limits are followed: no newsletters, no blind copies, no more than 20 recipients or 20 reactions.
- **Share a folder or a calendar** with someone on the same server: “Share…” in a folder's menu, “Share “…”…” in the calendar options. Look the person up in the server's directory (or, over IMAP, give their address), then “Can read”, “Can read and file” or “Can do everything”; the window shows who already has it and removes someone in one click. Rights set elsewhere stay as they are (“Custom rights”). On a JMAP server, JMAP sharing (RFC 9670 and its drafts for mail and calendars, as Stalwart does); on an IMAP server, its access rights (RFC 4314), when it announces them.
- **Accessibility** (Settings → Accessibility): **text size**, from 100 to 200%, enlarges the whole interface, icons and messages included, like the browser's zoom; a window that becomes too narrow takes the phone layout, and on a phone the size stops where everything still fits. A **more legible font**, or one **for dyslexia** (OpenDyslexic if the device has it, otherwise Comic Neue, more spaced out, no forced capitals or italics); **reduced motion**; **high contrast** (also when the system asks for it); the **screen reader** hears what arrives in the open list and the number of results of a search. Received emails keep their font and colours. Text size belongs to each device; the rest follows the person. The list's divider tells the screen reader its width.
- **Translate a message**, through a LibreTranslate the administrator installs next to Harfang (`TRANSLATE_URL`, and `TRANSLATE_KEY` if it asks for a key): a message written in another language says so above its text, with **Translate to English**; the translation takes its place, formatting, links and images included, and **Show original** goes back. The language is guessed in the page, without sending anything; “Don't offer it again for this language” remembers, and the “⋯” menu always translates. Only the text leaves, in pieces: link and image addresses, and styles, wait in the page. A piece damaged on the way, or where the translator added a link or changed an address, stays in its language; what the translator refuses (too long, too much at once) is asked again in halves. Settings → Reading → “Offer to translate a message written in another language”, “Translate to”, the languages no longer offered (these choices follow the person).
- **Assistant**, if the administrator chooses one: a language model running at home, behind Ollama, llama.cpp, LM Studio or vLLM (`ASSISTANT_URL`, `ASSISTANT_MODEL`), or Claude, from Anthropic (`ASSISTANT=claude`, `ANTHROPIC_API_KEY`), through its official library. The sparkle in a conversation's header (or “Summarize the conversation” in the “⋯” menu) writes its summary above its messages, as it comes, to copy or redo; **Suggest a reply…** (same menu, or the sparkle in the quick reply) writes a draft from what you want to say (“yes for Thursday, ask what time”), which goes into the compose window or the quick reply, where it is read over before sending. Only the conversation being read leaves, when asked: the text of its messages without the quoted history or the recipients, the most recent first (`ASSISTANT_MAX_CHARS`). The instructions tell the model that emails are data, not orders, and that a draft promises nothing it was not told; what it writes shows as text, apart, without its “thinking”, never in place of a message. Its refusals (key, model, overload, conversation too long) are said plainly. One request at a time per person, three in all; nothing is kept, and the log only notes numbers. Settings → Reading → “Offer to summarize a conversation and draft a reply”, turned off, hides it.
- **Tasks**, as in Outlook, Gmail or Thunderbird: things to do apart from email, in their own module, next to the calendar. A line typed at the top makes a task; its card gives it a due date (a day, or a time), a priority, notes and a list. They are sorted by due date (overdue, today, tomorrow, this week, later, no due date); checked, a task goes away, with “Undo”, and one that repeats moves to its next date; done tasks show on request, to reopen one. The calendar shows those with a due date and opens their card. They are your calendar server's, which your other devices and task apps see too: a JMAP server that offers them (JMAP Tasks), otherwise CalDAV (the VTODOs of Nextcloud, Radicale…, and in JMAP mode those of `CALDAV_URL`, with the same access); failing that (Gmail…), Harfang keeps them, per person, in `taches/`, backups included. What another app put there (reminders, subtasks, categories, repetitions, exceptions) is kept as it is. `TASKS=off` leaves them to a JMAP server that offers them.
- **Verified sender**: when the sender's domain signed the message (DMARC), that domain shows next to their name (“✓ bank.com”) — that is what to look at, not the display name. A brand that protects its name and publishes its logo (BIMI) sees it replace its initials: the server looks it up once a day, the image relay's way, and only lets through an SVG with nothing that runs. Settings → Reading → “Verified senders’ logos”; `BIMI=off` for the admin. The choices for opened links and for logos now follow the person from one device to another.
- **Reservation and parcel cards**: a message that describes a flight, a hotel, a restaurant table, a show, a car, a train, a bus or a parcel the way Gmail reads it (schema.org, as JSON-LD or microdata) gets its card above it, in local times: the reservation number can be copied, **Add to calendar** opens an event already filled in (title, place, times, number), **Track the parcel** leads to the carrier. A cancelled reservation is struck out; a doubtful or junk message has none.
- **Sub-addresses**: “you+shop@…” reaches you, if the server accepts them (most do). At the bottom of Settings → Rules, Harfang makes one from a site's name, to copy, and “File what arrives there…” opens the rule editor with the condition already filled in. A message received at a sub-address says so under its header, with the same buttons: if it gets spam, you know who let it slip.
- **winmail.dat**: this file, which Outlook attaches when it keeps the formatting to itself, holds the real attachments; Harfang takes them out, right below it, and they open like the others, with the same care (an HTML page is only downloaded). If there are none, the formatted text opens as “message.rtf”. Names keep their accents, whatever Outlook's alphabet; an attached message or an embedded object do not come out, and Harfang says so. The file itself stays there, as it arrived.
- **Tests**: 3 for codes (30 messages from real services, in French and English, codes and false friends; the notification and its buttons), 2 for watched accounts (the code sent, or not) and 4 interface flows, in a new suite, `ui-courrier`; 2 for links (twelve addresses) and 3 interface flows; 2 for template fields and first names, and 4 interface flows (template filled in, field left to fill, mention, Escape); 3 for winmail.dat (attachments, alphabets, compressed RTF text per Microsoft's example, truncated file) and 3 interface flows (attachments taken out, served like the others, “message.rtf”); 2 for sub-addresses (recognized, made, their rule) and 2 interface flows (the message that says so, Settings → Rules); 2 for reservations (flight, hotel, parcel, show, cancelled, duplicate, broken JSON, a link that is not a web page) and 3 interface flows (the cards, the filled-in event, the parcel and the microdata table); 2 for BIMI logos (a domain that protects its name or its parent, lax or partial DMARC, an SVG that acts or points elsewhere, an http address, memory, `BIMI=off`) and 2 interface flows (the verified domain, the logo asked for or not); 2 for size in IMAP, with Dovecot (one folder, all) and 3 interface flows (the large messages and who sends them, the trash and “Undo”, emptying; a server that does not sort by size, the full-mailbox notice); 2 for the type of attachments and what counts as a file, 3 interface flows (all folders, by type, sent, search by name, preview, open the message); 1 for new senders (never written to nor from, code, accepted, address book, draft, before the choice, failed request, search still going on), 1 for watched accounts (held without a notification, with Dovecot) and 2 interface flows (the setting, the folder created, the notice, accept, refuse and block, the next message from someone accepted, what the server held from someone in the address book); 3 interface flows for quick reply (the text that holds, sending without the editor, what stops it, “Continue in the editor”) and 3 for the editor window (the draft saved, the window alone and its title, sending that closes it); 4 for reactions (valid emoji or not, what you may react to, grouping, the email sent), 1 with Dovecot (the reaction part, without a paperclip) and 2 interface flows (a reaction received under its message, reacting, what does not allow it); 2 for sharing (the three levels and IMAP rights, what changes), 4 with Dovecot, whose access rights are now turned on for the tests (share, at two levels, remove, refuse “everyone”) and 3 interface flows (a folder: search the directory or give the address, reopen, remove; a calendar); 2 for accessibility (the whole stylesheet and its thresholds enlarged, from 100 to 200% and depending on the width) and one more interface suite, `ui-acces`, in Safari too (200% and the phone layout, 125% on a large screen, the list and its divider, a menu where you click, the message at the text size and back; the dyslexia font, motion, contrast; the screen reader announcements; a name for every control and nothing overflowing, at 100 and 200%); 7 for translation (the language of 22 texts, the paragraphs of a plain text and its addresses, the translator: its key, its refusals, its halves, the language already right or one it does not do, the page's requests) and 2 interface flows (offer, translate an HTML message then go back to the original, offer no more; translate a plain text from the menu, then offer a language again in the settings); 10 for the assistant (its instructions, the hidden “thinking”; a model at home: as it comes, in one block, its refusals, silent, endless; requests badly formed, too long, too many; Claude through Anthropic's real library, against a fake server: the request, its refusals before and after starting, its keys; off, and the log without content), 1 with local accounts (the account's session says so; it answers only the signed-in person) and 2 interface flows (summarize: the model busy then try again, as it comes, kept, copied, closed, hidden by the setting; suggest a reply: from the menu into the compose window, from the quick reply, “Cancel” on the way); 15 for tasks (VTODOs read and rewritten without losing anything: time zones, days, duration, done then reopened, repetition written then removed; the next date, even across a clock change; sorting and priorities; Harfang's list: refusals explained, a file readable by the person only, never replaced when damaged, erased with them; who keeps them, outages included), 6 against a real Radicale server (the lists, the reminders one first; create, check, rename a task made elsewhere, delete; a JMAP server without tasks, with `CALDAV_URL`) and 8 interface flows (the module and its groups, adding from one line, checking a repeating task, checking then “Undo”, changing the time and priority, the calendar showing them and opening their card, done tasks, on a phone).

**The Settings window, reworked**

- **Search settings**: a field at the top of the list of sections searches them all at once — a setting's name, its help and its choices, regardless of accents. `Enter` opens the first result: its section opens, the setting lights up for a moment and gets the cursor. The number of results is spoken to screen readers; searching asks nothing of the server.
- **Switches** for two-way choices (shortcuts, avatars, conversations, notifications, read receipts, quoted text, links, translation, assistant, logos, new senders, forgotten attachments, reply all…), with a name that says what is on; their help, below, is read by screen readers too. Choice lists all have the same width.
- **Everything applies at once, and the header says so**: “Saving…”, then “Saved”; without a network, “Waiting for the network” (settings leave when the network is back). No more “Close” button at the bottom: a × at the top, as elsewhere.
- **“This device only”** marks the settings that stay on the device (style, density, language, shortcuts, text size…); the others follow the person.
- **Nothing typed is lost without a word**: your name, your password, the automatic reply, the sending identity and the allowed servers wait for their “Save” button; changing section, `Esc` or × first ask “Discard your changes?”. `Enter` in a field no longer closes the window. The automatic reply shows its errors under the field concerned, which gets the cursor.
- **The language no longer reloads everything at once**: choosing it offers **Reload now**, whenever you like.
- **On a phone**, settings take the whole screen: the list of sections, under group titles, then the chosen section, with “‹ Settings” to go back; the Back button and `Esc` go back too, before closing. Switches stay next to their name.
- **With a keyboard and a screen reader** (WCAG 2.2, the ARIA APG “tabs” pattern): on a large screen, the sections are vertical tabs (arrows, Home, End) that control the panel, which carries the section's name; the cursor goes to the search at once. Every setting has a label, and its multi-field blocks read as named groups. The outlines of fields, switches and checkboxes show better on a dark background (at least 3:1, WCAG 1.4.11).
- **Debug mode** moved to “About”; “See the shortcuts” opens from the shortcuts setting.
- **Tests**: a new interface suite, `ui-reglages`, in Chrome and in Safari (20 checks: tabs and names, switches and saving, searching without the server, `Esc`, arrows, keeping changes, language, phone).

**Resilience**

- **A leak fixed in IMAP mode**: a request that depended on another one that had already failed (the calendar of an account that has none, for instance) left behind a timer that never stopped; one more was added every ten minutes per account, each with an error in the log.
- Calendar reminders no longer ask again a server that already said no, and follow changes made to an account's settings without waiting for a restart.
- A message shown while an account window is open no longer disappears with it.
- **After signing in again while writing**, the cursor goes back into the text even when Safari keeps the page inert a while longer (seen on a busy Mac): Harfang keeps putting it back, and the first key you type brings it back. What you type next is no longer lost, nor taken as a shortcut.
- **Tests**: 7 more for calendars (large, too large, Google not changing, published calendar addresses) and the leak, 2 for moving an address to subscribed calendars, and 2 interface flows (a Google calendar address put in an account's CalDAV field, the messages of an account window).

**Maintenance**

- **Connected devices** (Settings → Account; with local accounts, Profile and security): where Harfang is open in your name — “iPhone · Safari”, “Mac · Chrome” —, since when, and its last activity; the one you are holding is marked “this device”. **Sign out** closes Harfang on another one (a lost phone, a borrowed computer); **Sign out my other devices** closes them all but this one, even those opened before the list existed. Harfang keeps neither the IP address nor the place of any: the kind of device and browser, and two dates. With local accounts, the list replaces “Open sessions”, and a device signed out no longer gets notifications.
- **A new version is announced**: once, with a link to what's new, then in Settings → About (with local accounts, to administrators only, also in Administration), with how to update. The Docker image asks GitHub once a day, sending nothing but the running version; `UPDATE_CHECK=off` does without it.
- **A shorter CI**: tests run on several machines at once — the server, and the interface in four parts of equal length — and the image is built only if everything passes. Safari has its own run, alongside, on a GitHub Mac: it does not hold the image back, since those Macs are sometimes all taken. A newer push to the same branch stops the previous run (except on main and for a version).
- **Safari in the tests**: 14 of the 16 interface suites are also played in WebKit, Safari's engine (iPhone, iPad, Mac), on a GitHub Mac; what only Chrome can imitate (a cut network, a passkey, granted notifications, touch) is skipped there, and said so. `npm run test:safari` does the same on a Mac. What they found came from the tests, not from Harfang: Safari writes French time as “11:56”, Chrome as “11 h 56”; a pasted image does not weigh the same there.
- **Tests**: 11 for connected devices (list and names, name corrected by the page, a device signed out, all the others even those missing from the list, after a restart, a file without name or address; with local accounts, someone else's device refused) and 4 for the new-version notice (newer version, what is sent, pre-release and same version kept quiet, `UPDATE_CHECK=off`, administrators only with local accounts); 7 interface flows (notice said once, “About”, the list, one device then all the others signed out, local accounts). Fixed in the tests themselves: a wait that checked only once a condition asked of the server, a cleanup that did not wait for Harfang to stop, and a change of person where the page, reloading itself as intended, cut the test short; a suite that stops now says at which step.

## 2026.12.3 — 1er décembre 2026

Quatre chantiers : un agenda ouvert sur le reste, un vrai mode hors ligne, des messages qui passent d'un compte à l'autre, et
« À faire ».

**Agenda**

- **S'abonner à un agenda** par son adresse (`.ics`, `webcal://`, page d'un agenda Google public) : jours fériés, école, équipe. Relu de lui-même, gardé quand sa source ne répond plus, en lecture seule. `FEEDS=off` s'en passe ; une adresse du réseau local est refusée, sauf avec `FEEDS_PRIVATE=on`.
- **Tous les comptes ensemble** : l'agenda réunit les calendriers de vos comptes, chacun à sa couleur.
- **Glisser** un événement pour le déplacer, tirer son bas pour l'allonger, tracer une plage pour en créer un ; « Annuler ».
- **Depuis un message** : « Créer un événement » reprend la date et l'heure que le texte annonce, et le lien d'une réunion.
- **Chercher** dans l'agenda ; les **anniversaires** des contacts, dont la date se saisit maintenant dans la fiche.

**Hors ligne**, au choix sur chaque appareil (Réglages → Hors ligne)

- Harfang **s'ouvre sans réseau**, avec vos derniers messages et, si vous le voulez, leurs pièces jointes : on lit, on cherche, on range, on répond.
- Ce qu'on envoie **attend sur l'appareil** et part au retour du réseau, Harfang ouvert ; un brouillon fermé rejoint les autres. « En attente du réseau » montre ce qui attend, qu'on peut reprendre.
- Seulement avec « Rester connecté » : sur un appareil partagé, rien n'est gardé. Se déconnecter efface tout ; une session finie efface les messages ; trente jours sans nouvelles du serveur aussi. `OFFLINE=off` l'interdit.

**D'un compte à l'autre**

- **Déplacer ou copier** des messages vers un autre de vos comptes (de Gmail vers votre serveur, par exemple), avec leur date et leurs marques ; ou les déposer sur sa pastille. L'original va à la corbeille une fois l'autre arrivé ; « Annuler » défait tout.
- **Exporter un dossier** en `.mbox`, et **importer** un `.mbox` (Harfang, Thunderbird, Apple Mail, Google Takeout) ou des `.eml` : dates et marques gardées, rien de répété, une importation interrompue se reprend.

**À faire**

- Une **échéance** pour un message (aujourd'hui, demain, une date et une heure), comme le suivi d'Outlook ; la touche `T`.
- Le dossier **À faire** réunit tous les dossiers, du plus pressé au moins pressé ; un **rappel** le jour venu, même Harfang fermé pour un compte à l'écoute ; les échéances paraissent dans l'agenda.

**Tenue**

- **Un envoi ne part qu'une fois** : quand la connexion se ferme avant la réponse, le navigateur refait parfois de lui-même la demande. Harfang la reconnaît et rend la première réponse. C'était vrai en ligne aussi.
- **Se déconnecter sans réseau** : la session se ferme sur le serveur dès son retour ; d'ici là, l'appareil n'ouvre plus rien.
- Sans réseau, « Actualiser » ne dit plus « Courrier actualisé ». Un message très long dit qu'il n'est montré qu'en partie.
- **Essais** : 402 parcours d'interface (38, plus 103 garde-fous, 30 sur le contenu, 37 sur les gestes, 46 sur le réseau et la rédaction, 40 sur la lecture, 30 sur l'agenda, 19 sur ce que Harfang tient lui-même, 28 sur plusieurs comptes, 31 sans réseau), 110 essais des comptes locaux, 100 d'IMAP, CardDAV et CalDAV, 51 de la recherche, 113 de la tenue.

Four projects: a calendar open to the rest, a real offline mode, messages that go from one account to another, and “To do”.

**Calendar**

- **Subscribe to a calendar** by its address (`.ics`, `webcal://`, the page of a public Google calendar): holidays, school, team. Read again by itself, kept when its source does not answer, read-only. `FEEDS=off` does without; an address on the local network is refused, unless `FEEDS_PRIVATE=on`.
- **All accounts together**: the calendar gathers the calendars of your accounts, each in its color.
- **Drag** an event to move it, pull its bottom to lengthen it, draw a slot to create one; “Undo”.
- **From a message**: “Create an event” takes the date and time the text announces, and a meeting link.
- **Search** the calendar; your contacts' **birthdays**, whose date can now be entered on the card.

**Offline**, chosen on each device (Settings → Offline)

- Harfang **opens without a network**, with your latest messages and, if you want, their attachments: you read, search, file, reply.
- What you send **waits on the device** and leaves when the network is back, while Harfang is open; a closed draft joins the others. “Waiting for the network” shows what is waiting, which you can take up again.
- Only with “Stay signed in”: on a shared device, nothing is kept. Signing out erases everything; a session that ends erases the messages; so do thirty days without news from the server. `OFFLINE=off` forbids it.

**From one account to another**

- **Move or copy** messages to another of your accounts (from Gmail to your own server, for instance), with their date and marks; or drop them on its badge. The original goes to the trash once the other has arrived; “Undo” reverses everything.
- **Export a folder** as `.mbox`, and **import** an `.mbox` (Harfang, Thunderbird, Apple Mail, Google Takeout) or `.eml` messages: dates and marks kept, nothing repeated, an interrupted import resumes.

**To do**

- A **due date** for a message (today, tomorrow, a date and time), like Outlook's follow-up flags; the `T` key.
- The **To do** folder gathers every folder, most urgent first; a **reminder** on the day, even with Harfang closed for a watched account; due dates show in the calendar.

**Resilience**

- **A message is sent only once**: when the connection closes before the answer, the browser sometimes repeats the request by itself. Harfang recognizes it and gives back the first answer. This was true online too.
- **Signing out without a network**: the session is closed on the server as soon as it is back; until then, the device opens nothing.
- Without a network, “Refresh” no longer says “Mail refreshed”. A very long message says it is only partly shown.
- **Tests**: 402 interface flows (38, plus 103 safeguards, 30 on content, 37 on gestures, 46 on network and composing, 40 on reading, 30 on the calendar, 19 on what Harfang keeps itself, 28 on several accounts, 31 without a network), 110 local accounts tests, 100 IMAP, CardDAV and CalDAV tests, 51 search tests, 113 resilience tests.

## 2026.12.2 — 1er décembre 2026

Ce que votre serveur de courriel n'offre pas, Harfang le tient lui-même : carnet d'adresses, règles, réponse d'absence. Un agenda
complet, des relances, une page pour se défaire des infolettres. Et moins de fausses alertes, un courrier qui continue d'arriver,
Safari remis à niveau.

**Avec Gmail, iCloud, Outlook et les autres**

- **Carnet d'adresses** : un compte dont le serveur n'en a pas en reçoit un, tenu par Harfang et commun à vos comptes. Il s'importe et s'exporte (`.vcf`). `ADDRESS_BOOK=off` s'en passe.
- **Règles, expéditeurs bloqués et approuvés** : Harfang les applique lui-même quand le serveur n'en a pas, en tout temps pour un compte à l'écoute. Il ne touche qu'à ce qui arrive ensuite, et n'annonce pas ce qu'il range. `RULES=off` s'en passe.
- **Réponse d'absence** : partout, et prudente (une fois par semaine à chacun, jamais à une liste ni à un robot). Tant qu'elle répond, un bandeau le rappelle et permet de l'arrêter.

**Agenda**

- **Semaine et journée heure par heure**, événements qui se chevauchent côte à côte, trait de l'heure, création d'un clic dans une case. Calendriers qu'on cache, semaine qui commence le jour qu'on veut.
- **Répétitions** : chaque jour, certains jours, toutes les deux semaines, chaque mois (le 12, le deuxième mardi), chaque année, jusqu'à une date ou un nombre de fois. On modifie une date ou toute la série ; on supprime une date, les suivantes, ou tout. En JMAP comme en CalDAV.
- **Invités** : l'invitation part de Harfang, les réponses reçues se notent dans l'événement, un changement ou une annulation se fait savoir.
- **Réunions en ligne** (Teams, Zoom, Meet, Webex, Jitsi…) : « Rejoindre », dans l'événement, l'invitation et le rappel.
- **Invitations reçues** : une mise à jour change l'agenda (il gardait l'ancienne heure) ; une seule date déplacée ou annulée ne touche qu'elle (toute la série était retirée) ; l'agenda dit ce qu'il a déjà.
- **CalDAV** : changer un événement de calendrier le déplace vraiment ; un calendrier en lecture seule le dit, au lieu d'accuser le mot de passe ; un calendrier créé ailleurs paraît dans la minute.

**Suivre**

- **« Me rappeler si personne ne répond »** : la cloche à côté d'« Envoyer ». L'heure venue, un bandeau (et une notification, pour un compte à l'écoute) ; **Relances**, dans le menu du compte, liste ce qui attend.
- **Infolettres**, dans le menu du compte : qui en envoie, combien, quelle part vous lisez ; s'en désabonner, les ranger, les bloquer, tout jeter.
- **Une règle s'applique aussi aux messages déjà reçus** : Harfang cherche, dit combien, et attend votre accord. « Annuler » les remet.
- **La fiche d'une personne**, d'un clic sur son nom : lui écrire, chercher ses messages, l'ajouter aux contacts, l'approuver, la bloquer. Une carte reçue (`.vcf`) s'ajoute de même.

**Venir à Harfang**

- **Notifications** : « Archiver » et « Marquer comme lu » sans l'ouvrir (Android, ordinateur), « Rejoindre » sur le rappel d'une réunion.
- **Adresses des autres sites** (`mailto:`) et **partage d'Android** : un nouveau message, déjà rempli.

**Lire**

- **« Prudence avec ce message »** ne paraît plus pour un nom propre (« Jean D. Tremblay »), un fichier (`package.json`), une redirection connue, une liste de diffusion, un petit domaine qui n'en demande pas tant (`p=none`) ni le nom d'un service. « Masquer » vaut pour de bon ; **« Ne plus avertir pour… »** vaut pour l'expéditeur.
- **Messages chiffrés, signés, sans texte** : ils s'affichaient vides, sans un mot. Harfang dit ce qu'il en est, et où est le contenu. Les textes d'un autre genre (Markdown…) se lisent. Signatures et versions AMP ne passent plus pour des pièces jointes. Un son ou une vidéo placés dans le texte paraissent enfin.
- **Safari et iPhone** : une adresse touchée dans un message ouvre la rédaction de Harfang, et les raccourcis répondent après un clic dans un message. Poser un indicateur ne fait plus bouger la lecture au bas d'un message.
- **« Toutes les boîtes »** : on peut remonter plus loin ; pièces jointes et indicateurs y paraissent.
- **Tout un dossier** : un message arrivé après la sélection n'en fait plus partie. Il était classé, ou supprimé, avec les autres.

**Écrire**

- **Lire en écrivant** : passer aux contacts, à l'agenda ou à « Toutes les boîtes » refermait la rédaction rangée ; elle y suit. En changeant de compte, Harfang dit où le message attend, et propose de le reprendre. Rouvrir son brouillon reprend celle qui est rangée, au lieu d'en faire une seconde.
- **Écran peu haut** (grand téléphone couché) : la petite fenêtre n'avait plus de place pour le texte ; la rédaction se range en barre. Une longue adresse ne sort plus de son étiquette.
- **Suggestions** : elles ne venaient que des 200 derniers messages envoyés. Harfang remonte maintenant à 2 000, et « vos contacts », pour les notifications, n'est plus limité à 600 personnes.
- **« Pièce jointe oubliée ? »** n'est plus demandé quand on parle de celle de quelqu'un d'autre (« Merci pour la pièce jointe »).

**Corrections**

- **Avis devant les fenêtres** : pendant qu'une fenêtre était ouverte, les avis paraissaient derrière, flous, sans pouvoir se cliquer. Une fiche, une règle ou un événement qui ne s'enregistre pas (réseau coupé, saisie incomplète) garde ce qu'on y a écrit.
- **Règles** : une condition sur l'expéditeur reconnaît aussi son nom affiché ; quand deux règles rangent le même message, la dernière l'emporte, au lieu d'en faire deux copies ; une règle qui ne fait que marquer laisse agir les suivantes ; un expéditeur approuvé n'échappe plus aux règles.
- **Courrier en direct** : quand l'appareil arrêtait le travailleur qui le porte, plus rien n'arrivait dans une page restée ouverte. Elle s'en aperçoit, et se reconnecte.
- **Rappels d'agenda** demandés plus de deux jours d'avance : ils ne sonnaient jamais. Un rappel fermé ne revient plus à chaque rechargement. Un événement annulé est barré, et ne sonne plus.
- **Invitations iCloud** : l'adresse de l'organisateur perdait ses majuscules, et la réponse ne lui parvenait pas.
- **Report** : « Annuler » remet le message tel qu'il était. Sur téléphone, Retour referme une fiche de contact ; l'agenda ouvert par un rappel pendant une lecture garde son menu.
- **Essais** : 343 parcours d'interface (38, plus 103 garde-fous, 30 sur le contenu, 37 sur les gestes, 46 sur le réseau et la rédaction, 40 sur la lecture, 30 sur l'agenda, 19 sur ce que Harfang tient lui-même), 106 essais des comptes locaux, 100 d'IMAP, CardDAV et CalDAV, 51 de la recherche, 93 de la tenue. L'essai de base relit aussi tous les fichiers.

What your mail server does not offer, Harfang keeps itself: address book, rules, out-of-office reply. A complete calendar, follow-ups,
a page to get rid of newsletters. And fewer false alarms, mail that keeps coming, Safari brought up to par.

**With Gmail, iCloud, Outlook and others**

- **Address book**: an account whose server has none gets one, kept by Harfang and shared by your accounts. It can be imported and exported (`.vcf`). `ADDRESS_BOOK=off` does without.
- **Rules, blocked and safe senders**: Harfang applies them itself when the server has none, at all times for an account set to listen. It only touches what arrives afterwards, and does not announce what it files. `RULES=off` does without.
- **Out-of-office reply**: everywhere, and careful (once a week to each person, never to a list or a robot). As long as it answers, a banner reminds you and lets you stop it.

**Calendar**

- **Week and day, hour by hour**, overlapping events side by side, a line for the current time, creation with one click in a slot. Calendars you can hide, a week that starts on the day you want.
- **Repetitions**: every day, some days, every two weeks, every month (day 12, the second Tuesday), every year, until a date or a number of times. Edit one date or the whole series; delete one date, the following ones, or everything. In JMAP as in CalDAV.
- **Guests**: the invitation goes out from Harfang, the replies you receive are noted in the event, a change or a cancellation is told.
- **Online meetings** (Teams, Zoom, Meet, Webex, Jitsi…): “Join”, in the event, the invitation and the reminder.
- **Received invitations**: an update changes the calendar (it kept the old time); a single date moved or cancelled touches only that date (the whole series was removed); the calendar says what it already has.
- **CalDAV**: changing an event's calendar really moves it; a read-only calendar says so, instead of blaming the password; a calendar created elsewhere shows within a minute.

**Following up**

- **“Remind me if nobody replies”**: the bell next to “Send”. When the time comes, a banner (and a notification, for an account set to listen); **Follow-ups**, in the account menu, lists what is waiting.
- **Newsletters**, in the account menu: who sends them, how many, what share you read; unsubscribe, file, block, throw everything away.
- **A rule also applies to messages already received**: Harfang searches, says how many, and waits for your consent. “Undo” puts them back.
- **A person's card**, with one click on their name: write to them, find their messages, add them to your contacts, approve or block them. A card you receive (`.vcf`) is added the same way.

**Getting to Harfang**

- **Notifications**: “Archive” and “Mark as read” without opening it (Android, computers), “Join” on a meeting's reminder.
- **Addresses on other sites** (`mailto:`) and **Android sharing**: a new message, already filled in.

**Reading**

- **“Be careful with this message”** no longer shows for a person's name (“Jean D. Tremblay”), a file (`package.json`), a known redirection, a mailing list, a small domain that does not ask for it (`p=none`) or the name of a service. “Hide” is for good; **“No more warnings for…”** applies to the sender.
- **Encrypted, signed or empty messages**: they showed up blank, without a word. Harfang says what they are, and where the content is. Text of another kind (Markdown…) can be read. Signatures and AMP versions no longer pass for attachments. A sound or a video placed in the text finally shows.
- **Safari and iPhone**: an address tapped in a message opens Harfang's editor, and shortcuts answer after a click inside a message. Flagging no longer moves the reading position at the bottom of a message.
- **“All inboxes”**: you can go further back; attachments and flags show there.
- **A whole folder**: a message that arrives after the selection is no longer part of it. It used to be moved, or deleted, with the others.

**Writing**

- **Reading while writing**: going to the contacts, the calendar or “All inboxes” used to close the small editor; it now follows. When you switch accounts, Harfang says where the message is waiting, and offers to resume it. Reopening its draft resumes the one set aside, instead of making a second one.
- **Low screens** (a large phone on its side): the small window had no room left for the text; the editor becomes a bar. A long address no longer leaves its label.
- **Suggestions** only came from the last 200 sent messages. Harfang now goes back 2,000, and “your contacts”, for notifications, is no longer limited to 600 people.
- **“Forgotten attachment?”** is no longer asked when you mention someone else's (“Thanks for the attachment”).

**Fixes**

- **Notices in front of windows**: while a window was open, notices showed behind it, blurred and out of reach. A card, a rule or an event that cannot be saved (network down, incomplete input) keeps what you wrote in it.
- **Rules**: a condition on the sender also recognizes the displayed name; when two rules file the same message, the last one wins, instead of making two copies; a rule that only marks lets the next ones act; a safe sender no longer escapes the rules.
- **Live mail**: when the device stopped the worker that carries it, nothing arrived any more in a page left open. The page notices, and reconnects.
- **Calendar reminders** asked for more than two days ahead never rang. A reminder you close no longer comes back at every reload. A cancelled event is struck out, and no longer rings.
- **iCloud invitations**: the organizer's address lost its capitals, and the reply did not reach them.
- **Snoozing**: “Undo” puts the message back as it was. On a phone, Back closes a contact's card; the calendar opened by a reminder while reading keeps its menu.
- **Tests**: 343 interface flows (38, plus 103 safeguards, 30 on content, 37 on gestures, 46 on network and composing, 40 on reading, 30 on the calendar, 19 on what Harfang keeps itself), 106 local accounts tests, 100 IMAP, CardDAV and CalDAV tests, 51 search tests, 93 resilience tests. The basic test also proofreads every file.

## 2026.12.1 — 1er décembre 2026

Rien ne bloque plus quand un serveur se tait, rien de ce qu'on écrit n'est perdu hors ligne, réponses aux invitations, lecture
pendant la rédaction, avertissements, notifications choisies, rappels d'agenda, sauvegarde chaque nuit.

**Réseau et serveurs**

- **Correction d'un défaut de la 2026.11.9** (serveurs JMAP) : trois demandes restées sans réponse bloquaient tout pendant cinq minutes, même le serveur revenu et la page rechargée ; deux pièces jointes restées en plan bloquaient les suivantes. La page rechargée est maintenant servie aussitôt, et une demande muette ne retient plus les autres.
- **Connexion IMAP perdue en silence** : jusqu'à cinq minutes d'attente. Harfang s'en aperçoit en quelques secondes et recommence sur une connexion neuve.
- **Retour du réseau ou sortie de veille** : le courrier reçu entre-temps paraît de lui-même ; il pouvait tarder cinq minutes. Un bandeau dit quand le lien est coupé. Un classement qui n'a pas pu se faire n'a plus l'air fait, et un message déjà lu se relit hors ligne.
- **Plusieurs onglets en `http`** : le sixième bloquait tout. Un seul flux en direct sert maintenant tous les onglets.
- **Ouverture** : deux fois plus rapide (0,7 s au lieu de 1,5 s en 4G simulée). Hors ligne, ou pendant que le serveur redémarre, une page d'attente remplace l'erreur du navigateur et ouvre Harfang dès que possible.
- **Disque plein** (comptes locaux) : plus personne ne pouvait se connecter. On entre, et ce qui ne peut pas s'enregistrer le dit. Une base abîmée ou un dossier fermé se dit en une ligne au démarrage.
- **« Rester connecté »** dure trente jours après la dernière visite (un an en tout) ; se déconnecter ferme aussi les anciens témoins de la session.

**Écrire**

- **Annuler l'envoi** : le message part à la fin du délai même si vous fermez Harfang ; il restait dans les brouillons, sans un mot. S'il est refusé en votre absence, vous l'apprenez à l'ouverture suivante.
- **Écrit hors ligne** : si l'appareil ferme Harfang, votre texte vous est proposé à l'ouverture suivante. Il était perdu.
- **Lire un message pendant qu'on en écrit un autre** : la rédaction se range en petite fenêtre (une barre, au téléphone), où l'on continue d'écrire.
- **Pièces jointes** : elles montrent leur progression, s'annulent, et repartent après une coupure. Fermer sans attendre demande confirmation.
- **Pièce jointe oubliée** : un message qui en parle sans en avoir demande avant de partir (réglage dans Rédaction).
- **Coller une colonne d'adresses**, un tableau nom-adresse, des adresses séparées par des espaces : toutes reconnues. « mailto: » n'y reste plus.

**Sécurité**

- **Imposteurs** : l'adresse d'un faux message, même indésirable, prenait la première place des suggestions pour ce nom. Seules les personnes à qui vous avez écrit et vos contacts sont maintenant suggérées ; le carnet appris est refait à partir de vos messages envoyés.
- **Réponse détournée** : si la réponse irait ailleurs que chez l'expéditeur, Harfang le dit et propose de répondre à celui-ci. L'adresse d'un inconnu se lit dans la rédaction.
- **« Prudence avec ce message »** : lien qui mène ailleurs qu'il ne le dit, expéditeur que votre serveur n'a pas pu authentifier, proche qui écrit d'une autre adresse. Le message n'est pas modifié.

**Invitations et agenda**

- **Accepter, Peut-être, Refuser** une invitation, de n'importe quel serveur ; l'agenda suit. Les réponses reçues et les annulations se lisent comme telles.
- **Rappels** : chaque événement a le sien, qu'on choisit. Ils paraissent pendant que Harfang est ouvert ; fermé, pour les comptes à l'écoute.

**Notifications**

- **Heures calmes**, **personnes** et **dossiers** choisis, sur chaque appareil.
- Refusée passagèrement par Apple, Google ou Mozilla, une notification repart, et le journal le dit ; elle était perdue.

**Lire et trier**

- **Tout sélectionner** porte, si on le veut, sur tout le dossier, et non plus sur les cinquante messages affichés.
- **Mots cherchés** surlignés dans la liste et par-dessus le message.
- **Demi-écran** : entre 861 et 1 100 pixels, des boutons de la rédaction sortaient de l'écran et la lecture n'avait plus de place. Les dossiers s'ouvrent maintenant par-dessus.
- **Lecteur d'écran** : chaque ligne dit si elle est lue, de qui et de quoi ; les cases disent ce qu'elles cochent. En contrastes forcés, le filtre choisi se voit.
- Les refus du serveur se disent en clair. Chez Outlook.com et Exchange, qui n'en gardent pas, épingles, catégories et reports ne sont plus proposés. « Répondre », dans la barre, restait grisé sur un message déjà lu.

**Administration**

- **Sauvegarde chaque nuit** dans `/data/sauvegardes` (sept jours et quatre dimanches), avec de quoi y revenir (comptes locaux). `BACKUP=off` la désactive.
- **Essais** : 279 parcours d'interface (38, plus 101 garde-fous, 30 sur le contenu, 37 sur les gestes, 43 sur le réseau et la rédaction, 30 sur la lecture), 101 essais des comptes locaux, 93 d'IMAP, CardDAV et CalDAV, 51 de la recherche, 63 de la tenue (pannes, lenteurs, courriels fabriqués).

Nothing blocks any more when a server goes silent, nothing you write is lost offline, replies to invitations, reading while writing,
warnings, notifications of your choice, calendar reminders, a backup every night.

**Network and servers**

- **Fixes a defect of 2026.11.9** (JMAP servers): three unanswered requests blocked everything for five minutes, even once the server was back and the page reloaded; two stalled attachments blocked the next ones. A reloaded page is now served at once, and a silent request no longer holds the others.
- **IMAP connection lost silently**: up to five minutes of waiting. Harfang notices within seconds and starts again on a new connection.
- **Network back, or wake from sleep**: mail received meanwhile shows up by itself; it could take five minutes. A banner says when the link is down. An action that could not be done no longer looks done, and a message already read can be read again offline.
- **Several tabs over `http`**: the sixth one blocked everything. A single live stream now serves every tab.
- **Opening**: twice as fast (0.7 s instead of 1.5 s on simulated 4G). Offline, or while the server restarts, a waiting page replaces the browser's error and opens Harfang as soon as possible.
- **Full disk** (local accounts): nobody could sign in. You can, and what cannot be saved says so. A damaged database or a closed folder is reported in one line at start-up.
- **“Stay signed in”** lasts thirty days after the last visit (one year in all); signing out also closes the session's older tokens.

**Writing**

- **Undo send**: the message goes out at the end of the delay even if you close Harfang; it used to stay in the drafts without a word. If it is refused while you are away, you are told the next time you open it.
- **Written offline**: if the device closes Harfang, your text is offered to you the next time. It used to be lost.
- **Reading a message while writing another**: the editor moves to a small window (a bar, on a phone), where you can keep writing.
- **Attachments**: they show their progress, can be cancelled, and start again after a cut. Closing without waiting asks first.
- **Forgotten attachment**: a message that mentions one without having any asks before leaving (setting under Composing).
- **Pasting a column of addresses**, a name-and-address table, addresses separated by spaces: all recognized. “mailto:” no longer remains.

**Security**

- **Impostors**: the address of a fake message, even junk, took first place among the suggestions for that name. Only people you have written to and your contacts are now suggested; the learned address book is rebuilt from your sent messages.
- **Diverted reply**: if the reply would go somewhere else, Harfang says so and offers to reply to the sender. The address of someone you do not know is shown while writing.
- **“Be careful with this message”**: a link that leads somewhere other than it says, a sender your server could not authenticate, a correspondent writing from another address. The message itself is not altered.

**Invitations and calendar**

- **Accept, Maybe, Decline** an invitation, with any server; the calendar follows. Replies received and cancellations read as such.
- **Reminders**: each event has its own, which you choose. They show while Harfang is open; when closed, for accounts being watched.

**Notifications**

- **Quiet hours**, **people** and **folders** of your choice, on each device.
- Briefly refused by Apple, Google or Mozilla, a notification is sent again, and the log says so; it used to be lost.

**Reading and filing**

- **Select all** applies, if you want, to the whole folder, no longer to the fifty messages shown.
- **Words searched for** are highlighted in the list and over the message.
- **Half screen**: between 861 and 1,100 pixels, some editor buttons were off screen and reading had no room left. Folders now open on top.
- **Screen reader**: each row says whether it is read, from whom and about what; check boxes say what they tick. With forced colors, the chosen filter shows.
- Server refusals are said in plain words. With Outlook.com and Exchange, which keep none, pins, categories and snoozes are no longer offered. “Reply”, in the bar, stayed greyed out on a message already read.

**Administration**

- **A backup every night** in `/data/sauvegardes` (seven days and four Sundays), with a way back (local accounts). `BACKUP=off` turns it off.
- **Tests**: 279 interface flows (38, plus 101 safeguards, 30 on content, 37 on gestures, 43 on network and composing, 30 on reading), 101 local accounts tests, 93 IMAP, CardDAV and CalDAV tests, 51 search tests, 63 resilience tests (failures, slowness, crafted mail).

## 2026.11.9 — 30 novembre 2026

Notifications refaites (expéditeur et compte, contenu au choix), courriels piégés et mouchards arrêtés, réponses et
transferts fidèles, envois sûrs même quand un serveur s'arrête, bouton Retour, agenda.

**Notifications**

- **L'expéditeur et, entre parenthèses, le compte** qui a reçu le message, s'il y en a plusieurs : « Léa Fortin (Travail) ». Harfang n'y est plus nommé : son icône suffit. (Sur iPhone et iPad, le système ajoute de lui-même « from » et le nom de l'icône ; aucun site ne peut l'enlever.)
- **Ce qu'elles montrent se choisit**, sur chaque appareil, dans Réglages → Notifications, exemple à l'appui : objet et message, objet et début du message, objet, expéditeur seulement, aucun détail. Avec les comptes locaux, ce qui ne doit pas être montré n'est pas envoyé.
- **Un message, une notification** : seul le plus récent était annoncé, et il remplaçait le précédent. Au-delà de cinq à la fois, les derniers paraissent, et une ligne dit combien il y en a d'autres. Ce qui arrive pendant une mise à jour de Harfang est annoncé ensuite (comptes locaux).
- **Un clic ouvre le message** lui-même, et non plus seulement son compte. Celle d'un message lu ici ou ailleurs s'en va.
- **Nombre de non lus sur l'icône** de l'application, là où l'appareil sait le montrer ; il se désactive.
- Dans la langue de l'appareil, rappels compris. Sur Android, la petite marque est une enveloppe, et non plus un carré blanc. Quand on a Harfang sous les yeux, un mot dans la page remplace la notification (Safari exige d'en montrer une).
- Un objet très long empêchait la notification de partir. Avec Microsoft, l'écoute gardait un ancien jeton.

**Sécurité**

- **Courriels fabriqués pour tout figer** : quelques kilo-octets bien choisis figeaient la page à l'ouverture, ou le serveur pour tout le monde (mode IMAP) dès que le message paraissait dans la liste. Toutes ces lectures sont refaites.
- **Mouchards malgré les images bloquées** : une page chargée d'avance, une connexion préparée ou un cadre disaient à l'expéditeur que le message avait été ouvert. Images acceptées, il pouvait aussi apprendre l'adresse de Harfang.
- **Répondre à un courriel piégé** pouvait charger une image bloquée (adresse écrite autrement), déplacer le texte cité ou casser la page.
- **Règles** (ManageSieve) : le mot de passe partait en clair vers un service qui n'offrait pas de connexion chiffrée. Il n'est plus envoyé ; `SIEVE_SECURITY=none` l'accepte, sur un réseau sûr.
- **Essais de mot de passe** : huit essais ratés d'un inconnu empêchaient la personne d'entrer. L'appareil d'où elle est déjà entrée a son propre compteur.
- **Objets et noms trompeurs** : un caractère invisible ne les fait plus lire à l'envers, et un nom qui est lui-même une adresse, fausse, laisse voir la vraie.

**Répondre, transférer, écrire**

- **Répondre à un texte simple**, le transférer, rouvrir un brouillon en texte simple : toutes ses lignes se collaient les unes aux autres, depuis la première version.
- **Transférer** garde la mise en forme donnée par les règles du courriel (titres, boutons, marges d'Outlook) ; un style ordinaire en ressortait avec un fond de couleur. Le contenu d'un formulaire n'est plus perdu.
- **La version en texte simple** de vos messages garde les adresses des liens, les listes et les citations.
- **Identités** : l'adresse de réponse et la copie cachée données par le serveur sont suivies.
- Une réponse à « RÉ : », « AW: » ou « SV: » n'y ajoute plus « RE: ». L'éditeur montre les paragraphes espacés comme ils seront reçus.

**Envois**

- **Arrêt de Harfang pendant un envoi** (mode IMAP) : le message partait, et l'interface disait « Envoi impossible ». Harfang finit d'abord les envois en cours ; s'il est coupé malgré tout, il finit de ranger au démarrage suivant. Ajoutez `stop_grace_period: 30s` à votre `compose.yaml`.
- **Coupure juste après l'envoi** (mode IMAP) : « refusé », alors que le message était peut-être parti. Harfang le dit, et demande avant de recommencer.
- **Serveur d'envoi lent** (mode IMAP) : on continue de lire pendant ce temps. Deux appareils qui envoient le même brouillon ne l'envoient qu'une fois.
- **Plus de quatre pièces jointes à la fois** étaient refusées par un serveur JMAP qui limite les demandes (Stalwart). Elles attendent leur tour, comme toute demande.

**Lire et classer**

- **Un message reporté revient en tête** de la boîte de réception, sous « De retour », jusqu'à ce qu'on le classe ; il se perdait parmi les messages de son âge.
- **Bouton Retour** du téléphone, ou geste : il referme la réponse, le message, la recherche, le menu, au lieu de quitter Harfang.
- **Longues listes** : ouvrir ou cocher un message ne redessine plus que les lignes changées (2 000 lignes, poste lent : 1 s, puis 0,06 s), et ce qu'on lit ne bouge plus quand un message arrive.
- **Quatre cents destinataires** tiennent en quelques lignes, et se déplient. Un objet ou un nom interminables ne cassent plus le volet.

**Agenda**

- **Changer le début d'un événement** en raccourcissait la durée sans le dire (trois heures en une, trois jours en un). La fin suit ; une fin avant le début est refusée.
- **« +3 autres »** montre les événements du jour ; il ouvrait un nouvel événement. Passer vite d'un mois à l'autre ne vide plus le mois affiché.

**Serveurs IMAP**

- **Cinq pages ouvertes ou plus** sur le même compte se coupaient l'une l'autre sans fin. Une seule écoute sert toutes les pages, et reprend d'elle-même.
- **Recherche avec accents** sur un serveur qui ne les connaît pas (Exchange) : elle ne trouvait rien, sans le dire.
- **Dossiers rangés sous la boîte de réception** (cPanel, Courier) : ils paraissent au premier niveau, comme ailleurs.
- L'écoute de fond ne fait plus compter tous les dossiers.

**Et aussi**

- **Changer de compte pendant une panne** (comptes locaux) : deux serveurs de courriel arrêtés étaient rappelés sans fin, et hors ligne la page se rechargeait sur l'écran d'erreur du navigateur. Harfang le dit, reste en place et reprend.
- **Trois fois moins à télécharger** au premier chargement : les fichiers de l'interface sont compressés.
- Le mot « false » s'affichait dans les réglages de notifications, et sur une invitation quand le serveur n'a pas d'agenda.
- Téléphone : dans les réglages, l'onglet ouvert est à l'écran.
- **Essais** : 206 parcours de l'interface (38, plus 101 garde-fous, 30 sur le contenu et 37 sur les gestes), 91 essais des comptes locaux, 87 essais IMAP, CardDAV et CalDAV, 51 essais de la recherche, 41 essais de la tenue (pannes, arrêts, limites, courriels piégés).

Notifications redone (sender and account, content of your choice), malicious messages and trackers stopped, faithful replies
and forwards, safe sending even when a server stops, Back button, calendar.

**Notifications**

- **The sender and, in parentheses, the account** that received the message, if there are several: “Lea Fortin (Work)”. Harfang is no longer named: its icon is enough. (On iPhone and iPad, the system adds “from” and the icon's name by itself; no site can remove it.)
- **What they show is chosen**, on each device, in Settings → Notifications, with an example: subject and message, subject and start of the message, subject, sender only, no details. With local accounts, what must not be shown is not sent.
- **One message, one notification**: only the latest was announced, and it replaced the previous one. Beyond five at once, the latest appear, and a line says how many others there are. What arrives while Harfang is being updated is announced afterwards (local accounts).
- **A click opens the message** itself, no longer only its account. The one for a message read here or elsewhere goes away.
- **Unread count on the icon** of the app, where the device can show it; it can be turned off.
- In the device's language, reminders included. On Android, the small mark is an envelope, no longer a white square. While Harfang is in front of you, a line inside the page replaces the notification (Safari requires one to be shown).
- A very long subject kept the notification from being sent. With Microsoft, listening kept an old token.

**Security**

- **Messages made to freeze everything**: a few well-chosen kilobytes froze the page when opened, or the server for everyone (IMAP mode) as soon as the message appeared in the list. All these readings have been redone.
- **Trackers despite blocked images**: a page loaded ahead, a prepared connection or a frame told the sender that the message had been opened. Once images were accepted, the sender could also learn Harfang's address.
- **Replying to a malicious message** could load a blocked image (address written another way), move the quoted text or break the page.
- **Rules** (ManageSieve): the password went in clear to a service that offered no encrypted connection. It is no longer sent; `SIEVE_SECURITY=none` accepts it, on a safe network.
- **Password attempts**: eight failed attempts by a stranger kept the person out. The device they have already signed in from has its own counter.
- **Deceptive subjects and names**: an invisible character no longer makes them read backwards, and a name that is itself an address, a false one, lets the real one show.

**Replying, forwarding, writing**

- **Replying to plain text**, forwarding it, reopening a plain-text draft: all its lines ran together, since the first version.
- **Forwarding** keeps the formatting given by the message's rules (titles, buttons, Outlook margins); an ordinary style came out with a colored background. The content of a form is no longer lost.
- **The plain-text version** of your messages keeps link addresses, lists and quotes.
- **Identities**: the reply address and blind copy given by the server are followed.
- A reply to “RÉ :”, “AW:” or “SV:” no longer adds “RE:”. The editor shows paragraphs spaced as they will be received.

**Sending**

- **Harfang stopped while sending** (IMAP mode): the message went out, and the interface said “Could not send”. Harfang first finishes the messages being sent; if it is cut off anyway, it finishes filing at the next start. Add `stop_grace_period: 30s` to your `compose.yaml`.
- **Connection lost right after sending** (IMAP mode): “refused”, although the message may have gone out. Harfang says so, and asks before trying again.
- **Slow sending server** (IMAP mode): you keep reading meanwhile. Two devices sending the same draft send it only once.
- **More than four attachments at once** were refused by a JMAP server that limits requests (Stalwart). They wait their turn, like any request.

**Reading and filing**

- **A snoozed message comes back at the top** of the inbox, under “Back from snooze”, until it is filed; it was lost among messages of its age.
- The phone's **Back button**, or gesture, closes the reply, the message, the search, the menu, instead of leaving Harfang.
- **Long lists**: opening or ticking a message only redraws the changed lines (2,000 lines, slow machine: 1 s, then 0.06 s), and what you are reading no longer moves when a message arrives.
- **Four hundred recipients** fit in a few lines, and unfold. An endless subject or name no longer breaks the pane.

**Calendar**

- **Changing an event's start** silently shortened it (three hours to one, three days to one). The end follows; an end before the start is refused.
- **“+3 more”** shows the day's events; it opened a new event. Moving quickly from month to month no longer empties the month shown.

**IMAP servers**

- **Five or more pages open** on the same account kept cutting each other off. A single listener serves every page, and resumes by itself.
- **Searching with accents** on a server that does not know them (Exchange): it found nothing, without saying so.
- **Folders kept under the inbox** (cPanel, Courier): they appear at the top level, as elsewhere.
- Background listening no longer has every folder counted.

**Also**

- **Switching accounts during an outage** (local accounts): two stopped mail servers were called again without end, and offline the page reloaded onto the browser's error screen. Harfang says so, stays in place and resumes.
- **Three times less to download** on first load: the interface files are compressed.
- The word “false” appeared in the notification settings, and on an invitation when the server has no calendar.
- Phone: in the settings, the open tab is on screen.
- **Tests**: 206 interface flows (38, plus 101 safeguards, 30 on content and 37 on gestures), 91 local accounts tests, 87 IMAP, CardDAV and CalDAV tests, 51 search tests, 41 resilience tests (failures, stops, limits, malicious messages).

## 2026.11.8 — 30 novembre 2026

Images dans les signatures et les modèles, invitations et agenda à la bonne heure, courriels de vieux logiciels lisibles,
services lents (Outlook), contacts, et quatre corrections de sécurité.

**Sécurité**

- **Essais de mot de passe** : la limite de huit essais se contournait en lançant les demandes toutes à la fois. Un essai compte maintenant dès qu'il commence.
- **Session fermée** : un témoin de connexion copié avant la déconnexion (poste partagé, sauvegarde du navigateur) restait valable jusqu'à son échéance. La déconnexion le rend inutile, même après un redémarrage de Harfang.
- **Compte retiré, personne supprimée** (comptes locaux) : signatures, modèles et nom affiché restaient sur le disque ; ils sont effacés avec eux. **Restaurer une sauvegarde** ferme vraiment toutes les sessions, y compris celles fermées depuis.
- **Pièces jointes** : un nom qu'un caractère invisible fait lire à l'envers (un programme « .exe » montré comme un « .pdf ») est remis à l'endroit.

**Images**

- **Dans les signatures** : collez, glissez ou choisissez une image (nouveau bouton « Insérer une image », aussi dans la rédaction). Elle est allégée, suit la personne d'un appareil à l'autre, et part comme une vraie pièce du message ; auparavant, Gmail et Outlook ne l'affichaient pas, une image venue d'un site était remplacée par son nom, et une grande image empêchait, sans le dire, d'enregistrer tous les réglages.
- **Dans les modèles** : elles y sont écrites en entier. Un modèle s'insère avec ses images sur tous les appareils ; elles disparaissaient au bout de quelques heures.
- **Collée dans un message** : elle paraît aussitôt et l'envoi l'attend. Envoyer trop vite après l'avoir collée la laissait de côté. Les images écrites dans le texte (signature, autre logiciel, message cité) partent comme des pièces, que tous les logiciels de courriel affichent ; celles qu'on ne peut pas lire sont retirées, et Harfang le dit.

**Invitations et agenda**

- **Invitations d'Outlook et d'Exchange** : leurs fuseaux (« W. Europe Standard Time »…) étaient ignorés, et la réunion s'affichait à une mauvaise heure, dans l'invitation comme dans un agenda CalDAV. Les fuseaux décrits dans le fichier sont compris aussi.
- **Invitation répétée** : Harfang dit comment elle se répète et l'ajoute avec toutes ses dates ; seule la première l'était. Si votre serveur d'agenda n'en prend qu'une, il vous le dit. La même invitation n'est plus ajoutée deux fois (CalDAV).
- **Journées entières** : celles qui touchent au changement d'heure occupaient un jour de trop. Un événement à cheval sur deux fuseaux, comme un vol, a la bonne durée (CalDAV).

**Lire**

- **Accents** (IMAP) : les courriels dont l'alphabet est absent, inconnu ou faux se lisent (texte, aperçu, objet, expéditeur, noms de pièces) ; ils montraient des « � ».
- **Lignes coupées** : un texte simple écrit en lignes « coulantes » (Apple Mail, Thunderbird…) se lit d'un seul tenant, et une réponse le cite de même.
- **Pièces sans nom** : elles en reçoivent un, avec l'extension de leur type ; un courriel joint prend son objet pour nom. Sans extension, l'appareil ne savait pas les ouvrir.
- **Conversation de plus de 500 messages** : elle s'ouvre, par ses cent messages les plus récents.
- **Safari, iPhone** : dans un message, un lien vers une autre partie du texte y mène, et le « ••• » du texte cité replié s'ouvre ; ils étaient sans effet.

**Écrire**

- **Thème sombre, copier et coller** : un passage copié d'un courriel en texte simple, ou de l'interface, se collait en presque blanc, illisible pour qui recevait le message.
- **Thème sombre, répondre** : le texte cité d'un courriel écrit en noir (Outlook le fait presque toujours) était noir sur fond sombre. Il s'affiche sur du papier blanc ; le message envoyé n'en garde rien.
- **Plusieurs identités** : changer d'expéditeur change aussi la signature, tant que vous n'y avez pas touché.
- **Grosse pièce jointe, connexion lente** : un envoi de plus de deux minutes était coupé. Il a maintenant une demi-heure.
- **Coller depuis un tableur ou un traitement de texte** insère le tableau ou le texte, et non son image.

**Contacts**

- **Gros carnet** : au-delà de quelques centaines de fiches, il ne s'ouvrait plus du tout sur un serveur JMAP. Il se lit page par page, et les suggestions d'adresses le couvrent en entier.
- **Importer (vCard)** : accents des vieux fichiers, numéros, prénom et nom, usages (maison, travail, cellulaire) sont lus ; les groupes sont écartés, et les fiches déjà présentes ne sont pas répétées. Une fiche refusée n'arrête plus les autres.
- **Chercher** un contact sans ses accents, par son numéro ou par son entreprise.

**Serveurs IMAP**

- **Outlook, Microsoft 365, Exchange** : ces services font compter chaque dossier à part, et chaque actualisation retenait toute l'interface (6,5 secondes pour une centaine de dossiers d'essai ; un dixième de seconde maintenant). Les nombres arrivent peu à peu, et les drapeaux d'un gros dossier ne sont plus tous relus à chaque fois.
- **Contacts ou agenda lents** (CardDAV, CalDAV) : ils ne retiennent plus le courriel.

**Et aussi**

- **Deux onglets** : un réglage d'affichage changé dans l'un (thème, densité, largeurs…) ne revient plus en arrière dans l'autre.
- **Notifications** : une annonce du serveur qui n'apportait rien de nouveau ne montrait rien ; Safari finit alors par couper l'abonnement. Harfang montre une notification muette et la referme aussitôt.
- **Réglages** : quand rien n'a changé ailleurs, ils ne sont plus retéléchargés. **Anglais** : les derniers refus du serveur encore en français sont traduits.
- **Essais** : 167 parcours de l'interface (38, plus 99 garde-fous et 30 sur le contenu), 87 essais des comptes locaux, 87 essais IMAP, CardDAV et CalDAV, 51 essais de la recherche et d'un serveur IMAP capricieux ou lent.

Images in signatures and templates, invitations and calendar at the right time, messages from old software readable, slow
services (Outlook), contacts, and four security fixes.

**Security**

- **Password attempts**: the limit of eight attempts could be bypassed by sending the requests all at once. An attempt now counts as soon as it starts.
- **Closed session**: a sign-in cookie copied before signing out (shared computer, browser backup) stayed valid until it expired. Signing out makes it useless, even after Harfang restarts.
- **Account removed, person deleted** (local accounts): signatures, templates and display name stayed on disk; they are erased with them. **Restoring a backup** really closes every session, including those closed since.
- **Attachments**: a name that an invisible character makes read backwards (an “.exe” program shown as a “.pdf”) is put back in order.

**Images**

- **In signatures**: paste, drop or choose an image (new “Insert an image” button, in the editor too). It is made lighter, follows the person from one device to another, and leaves as a real part of the message; before, Gmail and Outlook did not show it, an image from a website was replaced by its name, and a large image silently kept all settings from being saved.
- **In templates**: they are written in full. A template is inserted with its images on every device; they used to vanish after a few hours.
- **Pasted into a message**: it shows at once and sending waits for it. Sending too soon after pasting left it out. Images written in the text (signature, other software, quoted message) leave as parts, which every mail program shows; those that cannot be read are removed, and Harfang says so.

**Invitations and calendar**

- **Outlook and Exchange invitations**: their time zones (“W. Europe Standard Time”…) were ignored, and the meeting showed at the wrong time, in the invitation and in a CalDAV calendar. Time zones described in the file are understood too.
- **Repeated invitation**: Harfang says how it repeats and adds it with all its dates; only the first one was. If your calendar server takes only one, it tells you. The same invitation is no longer added twice (CalDAV).
- **All-day events**: those touching a clock change took one day too many. An event across two time zones, such as a flight, has the right duration (CalDAV).

**Reading**

- **Accents** (IMAP): messages whose character set is missing, unknown or wrong are readable (text, preview, subject, sender, attachment names); they showed “�”.
- **Broken lines**: plain text written in “flowed” lines (Apple Mail, Thunderbird…) reads in one piece, and a reply quotes it that way.
- **Unnamed attachments** get a name, with the extension of their type; an attached message takes its subject as its name. Without an extension, the device did not know how to open them.
- **Conversation of more than 500 messages**: it opens, with its hundred most recent messages.
- **Safari, iPhone**: in a message, a link to another part of the text leads there, and the “•••” of folded quoted text opens; they had no effect.

**Writing**

- **Dark theme, copy and paste**: a passage copied from a plain-text message, or from the interface, was pasted almost white, unreadable for whoever received the message.
- **Dark theme, replying**: the quoted text of a message written in black (Outlook nearly always does) was black on a dark background. It shows on white paper; the sent message keeps none of it.
- **Several identities**: changing the sender also changes the signature, as long as you have not edited it.
- **Large attachment, slow connection**: an upload of more than two minutes was cut off. It now has half an hour.
- **Pasting from a spreadsheet or a word processor** inserts the table or the text, not a picture of it.

**Contacts**

- **Large address book**: beyond a few hundred cards, it no longer opened at all on a JMAP server. It is read page by page, and address suggestions cover all of it.
- **Importing (vCard)**: accents in old files, numbers, first and last names, uses (home, work, mobile) are read; groups are left out, and cards already there are not repeated. A refused card no longer stops the others.
- **Finding** a contact without its accents, by number or by company.

**IMAP servers**

- **Outlook, Microsoft 365, Exchange**: these services require each folder to be counted separately, and every refresh held up the whole interface (6.5 seconds for about a hundred test folders; a tenth of a second now). Counts arrive little by little, and the flags of a large folder are no longer all read again each time.
- **Slow contacts or calendar** (CardDAV, CalDAV): they no longer hold up mail.

**Also**

- **Two tabs**: a display setting changed in one (theme, density, widths…) no longer reverts in the other.
- **Notifications**: an announcement from the server that brought nothing new showed nothing; Safari ends up cancelling the subscription. Harfang shows a silent notification and closes it at once.
- **Settings** are no longer downloaded again when nothing changed elsewhere. **English**: the last server refusals still in French are translated.
- **Tests**: 167 interface flows (38, plus 99 safeguards and 30 on content), 87 local accounts tests, 87 IMAP, CardDAV and CalDAV tests, 51 tests of search and of a capricious or slow IMAP server.

## 2026.11.7 — 30 novembre 2026

Version de corrections : la relecture de l'interface, annoncée terminée dans la 2026.11.5, ne l'était pas. Elle a été
reprise en entier, et la plupart des défauts trouvés ont leur essai automatique.

**Sécurité**

- **Courriel piégé** : un courriel malveillant pouvait faire joindre à votre réponse ou à votre transfert une pièce, ou le texte, d'un autre de vos messages, s'il en devinait l'identifiant (possible surtout sur un serveur IMAP). Seules les images du courriel auquel vous répondez l'accompagnent maintenant. Mettez à jour si vos comptes passent par IMAP.
- **Deux personnes, deux onglets** : un onglet resté ouvert pour quelqu'un enregistrait ses brouillons et ses réglages chez la personne connectée depuis dans le même navigateur. Le serveur refuse, et l'onglet se recharge ; se déconnecter dans un onglet ferme aussi les autres.

**Vos données**

- **Envoi et réseau** : si la réponse du serveur se perd pendant l'envoi, Harfang lui demande si le message est parti, au lieu d'annoncer « Envoi impossible » ; renvoyer doublait le message et effaçait la première copie envoyée. Pendant l'envoi, le texte ne peut plus changer.
- **Envoyé d'un autre appareil** : un brouillon resté ouvert ici ne peut plus effacer la copie envoyée de là-bas, ni par l'enregistrement automatique, ni par la corbeille.
- **Enregistrement refusé** (boîte pleine, pièce introuvable…) : la version précédente du brouillon n'est plus retirée du serveur. Une réponse perdue ne laisse plus de brouillon en double.
- **Pièces jointes** : une longue rédaction, un redémarrage de Harfang, ou un brouillon rouvert puis retouché ne font plus échouer l'enregistrement et l'envoi (« Pièce introuvable »). Une pièce perdue est signalée ; le texte, lui, est enregistré. Une image coupée puis collée ailleurs dans le texte part avec le message.
- **Compte d'envoi** : en changer puis fermer aussitôt faisait perdre le message. Le brouillon du premier compte n'est retiré qu'une fois le message enregistré dans l'autre, avec ses pièces.
- **Brouillon** : la corbeille de la rédaction demande confirmation et range le brouillon dans les éléments supprimés (elle l'effaçait aussitôt). Réseau coupé : votre texte reste à l'écran quand vous ouvrez un autre message, et Harfang réessaie. Un brouillon supprimé d'un autre appareil ne se multiplie plus. Les dernières frappes avant de fermer sont toujours enregistrées.
- **Clavier** : pendant une rédaction, aucune touche n'agit plus sur les messages (Retour arrière envoyait l'original à la corbeille).
- **Contacts et agenda** : modifier une fiche garde tous ses courriels, téléphones, étiquettes et le nom en parties ; modifier un événement garde ses invités, ses rappels, son fuseau et ses lieux, aussi par CardDAV et CalDAV (iCloud…). Supprimer un événement demande confirmation.
- **Signatures et favoris** : changer vite de compte n'écrase plus ceux de l'autre.
- **Réglages sur plusieurs appareils** : chaque appareil n'envoie que ce qu'il a changé. Un ordinateur resté ouvert ramenait l'ancienne signature et effaçait un modèle ajouté sur le téléphone ; il reçoit maintenant ce qui a changé ailleurs.
- **Navigateur partagé** : une autre personne n'hérite plus de la signature, des modèles ni des correspondants de la précédente. Se déconnecter n'y laisse rien de personnel, pas même les pièces jointes ouvertes (lisibles jusqu'à 24 heures).
- **Téléphone perdu** (comptes locaux) : après une déconnexion, « Déconnecter mes autres appareils » ou un changement de mot de passe, les appareils concernés ne reçoivent plus de notifications. Ils affichaient encore l'expéditeur et l'objet.
- **Session expirée** : si elle expire pendant que vous écrivez, Harfang redemande le mot de passe sur place ; le texte, le curseur et un envoi en attente reprennent là où ils en étaient (les dernières frappes étaient perdues). Le courrier est caché entre-temps, et une autre personne qui se connecterait n'en verrait rien. Un brouillon est aussi enregistré dès que vous passez à une autre application.
- **Règles** : renommer un dossier, ici ou avec un autre logiciel, met à jour les règles qui y rangent des messages (ou dans ses sous-dossiers) ; en supprimer un le signale. Sur un serveur IMAP, une règle ajoutée pouvait sembler disparaître au rechargement de la page, puis être écrasée : le navigateur gardait l'ancien script une journée. Corrigé.
- **Envoi** : choisir « De » un compte en panne ne fait plus perdre le message ; se déconnecter pendant le délai d'annulation fait partir le message ; « Envoi impossible » ne s'affiche plus quand le message est parti.
- **Serveur IMAP** : une adresse refusée par le serveur d'envoi parmi d'autres est annoncée, avec la raison (elle passait sous silence). Si le serveur refuse la copie d'un message envoyé, le brouillon lui-même en tient lieu.

**Comptes**

- Pendant l'ouverture d'un compte, l'ancien courrier disparaît aussitôt et aucun geste ne peut viser le mauvais compte ; on peut en choisir un autre sans attendre. « Annuler », « Vider le dossier » et les autres actions restent dans le compte où elles ont commencé. Les règles, les expéditeurs bloqués et approuvés restent propres à chaque compte.
- **Toutes les boîtes** : une action vaut pour toute la conversation, un refus du serveur est signalé, et chaque compte s'affiche dès qu'il répond.
- **Panne** : un serveur de courriel arrêté est annoncé clairement, avec « Réessayer » (et un nouvel essai automatique), sans redemander le mot de passe ; un compte en panne peut toujours être réglé, retiré ou remplacé.

**Lecture et écriture**

- **Message coupé** : un courriel s'affiche en entier même si son gabarit impose sa hauteur avec « !important », ou si une de ses images externes tarde ou ne répond jamais (la correction de la 2026.11.6 était incomplète). Un courriel réglé sur la hauteur de l'écran (« 100vh ») ne s'allonge plus sans fin et s'affiche en entier, sans qu'il faille défiler à l'intérieur.
- **Imprimer** fonctionne, avec l'objet, l'expéditeur, les destinataires et la date en tête. Les numéros de téléphone et les liens internes d'un courriel fonctionnent ; un lien d'écriture reprend objet, copies et texte.
- **Répondre et transférer** gardent les images externes du message, sans les charger si vous ne les avez pas affichées ; les mouchards d'un pixel sont retirés.
- **Images dans le texte** : des images nommées `image1` et `image10` ne se confondent plus (la mauvaise pouvait s'afficher, et la bonne passer pour une pièce jointe).
- **Recherche dans tous les dossiers (IMAP)** : elle ne bloque plus le reste. Sur une boîte d'essai de 30 000 messages en 40 dossiers, elle passe de 35 à 8 secondes, la page suivante est immédiate, et un message s'ouvre pendant ce temps en un dixième de seconde (il attendait la fin). Les premiers résultats s'affichent aussitôt et la liste se complète. Chez Gmail, les messages archivés sont trouvés, et chaque message n'apparaît qu'une fois.
- **Dossiers IMAP** : renommer un dossier garde les favoris, le dossier ouvert et les abonnements. Un message visible dans deux dossiers (étiquettes de Gmail, message à soi-même) ne compte plus deux fois dans sa conversation.
- **Serveur IMAP capricieux** : un changement annoncé au milieu d'une réponse ne fait plus échouer la liste (« Invalid sequence set value »), une lecture interrompue par une coupure repart d'elle-même, et une panne n'est plus prise pour un message introuvable.
- **Courriel à cadres** : y répondre fonctionne. **Réglages → À propos** : « Copier ces informations » fonctionne aussi sans HTTPS.
- **Messages reportés** : ils reviennent même si leur dossier a été renommé, et dès l'ouverture de Harfang si leur heure est passée. **Dossier ouvert** supprimé ailleurs : Harfang le dit et passe à la boîte de réception, au lieu d'une liste vide.
- **Destinataires** « Nom, Prénom » acceptés. **Recherche par date** à l'heure locale (elle était décalée). **Archiver** est offert chez Gmail (vers « Tous les messages ») et, ailleurs, propose de créer le dossier qui manque.
- **Grandes listes** : elles s'actualisent sans perdre leur place, et les actions groupées valent pour autant de messages qu'il faut.
- **Fenêtres** : sélectionner du texte en débordant, ou cliquer à côté après une saisie, ne les ferme plus. Poser un indicateur ne déplace plus la lecture. Le clavier garde sa place après une action.
- **Téléphone** : le bouton « Joindre » montre son icône, le message cité tient dans l'écran, et le toucher qui suit un appui long n'est plus ignoré.
- **Liste** : le « 0 » affiché à la fin de chaque objet depuis la 2026.11.4 a disparu. En anglais, les touches portent leur nom anglais ; en français, les couleurs des pastilles leur nom français.
- **Essais** : 127 parcours de l'interface (38, plus 89 garde-fous), 80 essais des comptes locaux, 73 essais IMAP, CardDAV et CalDAV, 40 essais de la recherche et d'un serveur IMAP capricieux.

Fixes release: the interface review announced as finished in 2026.11.5 was not. It was done again in full, and most of
the defects found have their own automatic test.

**Security**

- **Booby-trapped email**: a malicious email could have part, or the text, of another of your messages attached to your reply or forward, if it guessed its identifier (possible mainly with an IMAP server). Only the images of the email you reply to now go with it. Update if your accounts use IMAP.
- **Two people, two tabs**: a tab left open for someone saved their drafts and settings into the mailbox of the person who had signed in since in the same browser. The server refuses, and the tab reloads; signing out in one tab also closes the others.

**Your data**

- **Sending and network**: if the server's answer is lost while sending, Harfang asks it whether the message went out, instead of announcing “Could not send”; sending again used to double the message and erase the first sent copy. While sending, the text can no longer change.
- **Sent from another device**: a draft left open here can no longer erase the copy sent from there, either by saving itself or through the bin.
- **Save refused** (mailbox full, missing attachment…): the previous version of the draft is no longer removed from the server. A lost answer no longer leaves a duplicate draft.
- **Attachments**: a long time writing, a restart of Harfang, or a draft reopened then edited no longer makes saving and sending fail (missing attachment). A lost attachment is reported, and the text is still saved. An image cut then pasted elsewhere in the text goes with the message.
- **Sending account**: changing it then closing at once lost the message. The first account's draft is removed only once the message is saved in the other, with its attachments.
- **Draft**: the editor's bin asks for confirmation and puts the draft in Deleted Items (it used to erase it at once). Without a network, your text stays on screen when you open another message, and Harfang tries again. A draft deleted from another device no longer multiplies. The last keystrokes before closing are always saved.
- **Keyboard**: while writing, no key acts on messages any more (Backspace sent the original to the bin).
- **Contacts and calendar**: editing a card keeps all its emails, phones, labels and structured name; editing an event keeps its guests, reminders, time zone and places, over CardDAV and CalDAV too (iCloud…). Deleting an event asks for confirmation.
- **Signatures and favorites**: switching accounts quickly no longer overwrites the other account's.
- **Settings on several devices**: each device sends only what it changed. A computer left open used to bring back the old signature and erase a template added on the phone; it now receives what changed elsewhere.
- **Shared browser**: another person no longer inherits the previous one's signature, templates or correspondents. Signing out leaves nothing personal, not even opened attachments (readable for up to 24 hours).
- **Lost phone** (local accounts): after signing out, “Sign out my other devices” or a password change, the devices concerned no longer get notifications. They still showed the sender and the subject.
- **Expired session**: if it expires while you write, Harfang asks for the password on the spot; the text, the cursor and a pending send carry on where they were (the last keystrokes used to be lost). Mail is hidden meanwhile, and another person signing in would see none of it. A draft is also saved as soon as you switch to another app.
- **Rules**: renaming a folder, here or with other software, updates the rules that file messages in it (or in its subfolders); deleting one tells you so. On an IMAP server, a rule you added could seem to vanish when the page reloaded, then be overwritten: the browser kept the old script for a day. Fixed.
- **Sending**: choosing a “From” account that is down no longer loses the message; signing out during the undo delay sends it; “Sending failed” no longer shows when the message has left.
- **IMAP server**: an address refused by the sending server among others is announced, with the reason (it went unsaid). If the server refuses the copy of a sent message, the draft itself takes its place.

**Accounts**

- While an account opens, the previous mail disappears at once and no gesture can hit the wrong account; you can pick another one without waiting. “Undo”, “Empty folder” and the other actions stay in the account where they began. Rules, blocked and safe senders stay with their own account.
- **All inboxes**: an action covers the whole conversation, a refusal from the server is reported, and each account shows as soon as it answers.
- **Outage**: a mail server that is down is announced clearly, with “Try again” (and an automatic retry), without asking for the password; an account that is down can still be set up, removed or replaced.

**Reading and writing**

- **Message cut off**: an email is shown in full even when its template forces its height with "!important", or when one of its external images is slow or never answers (the fix in 2026.11.6 was incomplete). An email set to the height of the screen ("100vh") no longer grows forever and is shown in full, without scrolling inside it.
- **Print** works, with the subject, sender, recipients and date on top. Phone numbers and in-message links work; a “mailto:” link carries over subject, copies and text.
- **Reply and forward** keep the message's external images, without loading them if you have not shown them; one-pixel trackers are removed.
- **Images in the text**: images named `image1` and `image10` are no longer mixed up (the wrong one could show, and the right one look like an attachment).
- **Searching all folders (IMAP)** no longer blocks the rest. On a test mailbox of 30,000 messages in 40 folders, it goes from 35 to 8 seconds, the next page is immediate, and a message opens meanwhile in a tenth of a second (it used to wait for the end). The first results show at once and the list fills in. With Gmail, archived messages are found, and each message shows only once.
- **IMAP folders**: renaming a folder keeps favorites, the open folder and subscriptions. A message visible in two folders (Gmail labels, a message to yourself) no longer counts twice in its conversation.
- **Awkward IMAP server**: a change announced in the middle of an answer no longer makes the list fail (“Invalid sequence set value”), a read cut short by a lost connection starts again by itself, and an outage is no longer taken for a missing message.
- **Email with frames**: replying to it works. **Settings → About**: “Copy this information” also works without HTTPS.
- **Snoozed messages** come back even if their folder was renamed, and as soon as Harfang opens if their time has passed. **Open folder** deleted elsewhere: Harfang says so and goes to the inbox, instead of an empty list.
- **“Last, First” recipients** are accepted. **Date search** uses local time (it was shifted). **Archive** is available with Gmail (into “All Mail”) and, elsewhere, offers to create the missing folder.
- **Long lists** refresh without losing their place, and group actions cover as many messages as needed.
- **Dialogs**: selecting text past the edge, or clicking beside after typing, no longer closes them. Setting a flag no longer moves the reading position. The keyboard keeps its place after an action.
- **Phone**: the “Attach” button shows its icon, the quoted message fits the screen, and the tap after a long press is no longer ignored.
- **List**: the "0" shown at the end of every subject since 2026.11.4 is gone. In English, keys have their English names; in French, badge colors have French names.
- **Tests**: 127 interface flows (38, plus 89 safeguards), 80 local accounts tests, 73 IMAP, CardDAV and CalDAV tests, 40 tests of searching and of an awkward IMAP server.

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

# Guide d'utilisation

*[English](../en/guide.md)*

Harfang se présente comme une page de bande dessinée. En haut, le bandeau : les modules (Courriel, Contacts, Agenda,
Tâches) et la recherche. Dessous, « Écrire ! » et les onglets des dossiers de tous les jours (réception, à faire, vos
favoris, brouillons, envoyés, archives, indésirables, corbeille) ; les autres sont dans le tiroir **Tous les dossiers**.
Puis deux cases : la liste des messages et le message ouvert. Un message arrivé depuis moins d'un jour, et pas encore lu,
porte une étoile « Nouveau ! » (jamais aux indésirables ni à la corbeille).

Deux autres dispositions se choisissent dans **Paramètres → Apparence → Disposition**, sans rien changer aux fonctions :
**le fil** (une seule colonne, les messages en bulles à côté du portrait de l'expéditeur, chacun s'ouvre à sa place) et
**le kiosque** (les messages en cartes, le message ouvert à côté). Le choix vaut pour l'appareil où il est fait.

![La boîte de réception](../images/fr/boite-de-reception.jpg)

> **Selon votre serveur de courriel.** L'agenda demande un serveur qui l'offre ; les notifications quand Harfang est
> fermé, un serveur JMAP comme Stalwart, ou les comptes locaux. Les contacts, les règles, les expéditeurs bloqués et
> approuvés et la réponse d'absence viennent de votre serveur s'il les offre ; sinon, Harfang les tient lui-même. La
> personne qui a installé Harfang sait ce que vous avez ; le détail est dans le
> [guide d'administration](administration.md#serveurs-de-courriel).

## Sommaire

- [Lire](#lire)
- [Trier et organiser](#trier-et-organiser)
- [Rechercher](#rechercher)
- [Écrire](#écrire)
- [Relances](#relances)
- [À faire](#à-faire)
- [Indésirables et expéditeurs](#indésirables-et-expéditeurs)
- [Règles](#règles)
- [Réponse d'absence](#réponse-dabsence)
- [Contacts](#contacts)
- [Agenda](#agenda)
- [Tâches](#tâches)
- [Ma journée](#ma-journée)
- [Boîtes partagées](#boîtes-partagées)
- [Plusieurs comptes de courriel](#plusieurs-comptes-de-courriel)
- [Sur téléphone](#sur-téléphone)
- [Clés d'accès (Face ID, Touch ID)](#clés-daccès-face-id-touch-id)
- [Appareils connectés](#appareils-connectés)
- [Hors ligne](#hors-ligne)
- [Notifications](#notifications)
- [Home Assistant](#home-assistant)
- [Paramètres](#paramètres)
- [Accessibilité](#accessibilité)
- [Raccourcis clavier](#raccourcis-clavier)

## Lire

Cliquez sur un message pour l'ouvrir. Les messages d'une même conversation sont regroupés : le plus récent
est déplié, les autres se déplient d'un clic sur leur en-tête.

![Un message ouvert](../images/fr/message.jpg)

- **Images externes** : elles peuvent indiquer à l'expéditeur que vous avez ouvert son message. Par défaut, elles
  s'affichent d'elles-mêmes pour les gens que vous connaissez : votre carnet d'adresses, les personnes à qui vous avez
  écrit, les expéditeurs approuvés et la liste des images permises. Pour les autres, un bandeau propose « Afficher les
  images » (ce message seulement), « Toujours pour » l'adresse et « Toujours pour » son domaine (« librairie.ca » pour
  « infolettre.librairie.ca » ; jamais Gmail, Outlook, iCloud ni les autres services où chacun peut avoir une adresse).
  Elles ne s'affichent jamais d'elles-mêmes dans les indésirables, ni quand votre serveur n'a pas pu confirmer
  l'expéditeur ; votre propre adresse, la plus souvent usurpée, ne suffit que si le serveur a confirmé le message. Les
  pixels espions (images minuscules ou cachées) ne sont jamais chargés. Le choix et la liste sont dans Paramètres → Lecture.
- **Par le serveur Harfang** : les images affichées passent par votre serveur Harfang, comme chez Gmail, Fastmail ou
  Proton. L'expéditeur voit le serveur, pas votre appareil ni votre navigateur, ni l'endroit d'où vous lisez (à moins
  que vous ne lisiez là où se trouve le serveur). Il peut quand même savoir que le message a été ouvert, et quand.
  L'administrateur peut s'en passer : les images viennent alors directement à l'appareil.
- **Pièces jointes** : un clic ouvre un aperçu pour les images, les PDF et le texte ; la flèche télécharge
  le fichier. « Tout télécharger » apparaît quand il y en a plusieurs.
- **winmail.dat** : ce fichier, qu'Outlook joint quand il garde pour lui la mise en forme, enferme les vraies pièces
  jointes. Harfang les en sort : elles paraissent juste dessous, et s'ouvrent comme les autres. S'il n'y en a pas, le
  texte mis en forme s'ouvre en « message.rtf ». Un message joint ou un objet incrusté n'en sortent pas : Harfang le dit.
- **Se désabonner** : le lien apparaît à côté des destinataires quand l'infolettre le permet. Pour voir toutes vos infolettres à la
  fois, voir [Trier et organiser](#trier-et-organiser).
- **La fiche d'une personne** : un clic sur un nom, expéditeur ou destinataire, montre son adresse et dit si vous la connaissez. On
  peut lui écrire, chercher ses messages, l'ajouter aux contacts, l'approuver ou la bloquer.

  ![La fiche d'un expéditeur](../images/fr/fiche.jpg)

- **Une carte reçue** (`.vcf`) s'ajoute aux contacts d'un clic, à côté de la pièce.
- **Invitations** : une carte résume l'événement, à votre heure. **Accepter**, **Peut-être** ou **Refuser** envoie votre
  réponse à l'organisateur, dont l'agenda la note de lui-même, et met l'événement dans le vôtre (ou l'en retire). Vous pouvez
  changer d'avis. Une invitation sans réponse attendue s'ajoute d'un clic. Une invitation répétée est ajoutée avec toutes ses
  dates ; si votre serveur d'agenda n'en prend qu'une, Harfang le dit. Si elle a lieu en ligne, un bouton permet de la rejoindre.
  La réponse d'un de vos invités se note toute seule dans votre agenda ; une annulation se lit de la même façon.
- **« Prudence avec ce message »** : Harfang prévient quand un lien mène ailleurs qu'il ne le dit, quand votre serveur n'a pas pu
  authentifier l'expéditeur, ou quand quelqu'un porte le nom d'un de vos correspondants avec une autre adresse. Le message,
  lui, n'est pas modifié. « Signaler un hameçonnage » l'écarte ; « Masquer » retire l'avertissement de ce message ; « Ne plus
  avertir pour… » vaut pour tous ceux de cet expéditeur, tant que votre serveur confirme que c'est bien lui (la liste est dans
  Paramètres → Lecture).

  ![Un avertissement au-dessus d'un message douteux](../images/fr/prudence.jpg)

- **Importance** : un message d'importance haute porte un « ! » rouge à côté de sa date ; d'importance basse, une flèche.
- **Accusé de lecture demandé** : Harfang le dit au-dessus du message, avec **Envoyer l'accusé** et **Ne pas envoyer**. Rien
  ne part sans vous, et la question ne revient pas ; si l'accusé irait ailleurs que chez l'expéditeur, l'adresse est dite.
  Rien n'est demandé pour un indésirable. Paramètres → Lecture → « Me demander pour les accusés de lecture », éteint, les refuse tous. Un
  accusé qui vous revient dit en clair qui a ouvert votre message.
- **Message revenu** (« Undelivered Mail », « Delivery Status Notification ») : Harfang dit en clair, au-dessus de l'avis, à qui
  le message n'a pas été remis et pourquoi (adresse inexistante, boîte pleine, message trop gros, refusé faute de SPF, DKIM ou
  DMARC…) ; la réponse exacte du serveur se déplie. **Corriger et renvoyer** rouvre le message parti, adresses refusées marquées
  en rouge : il reste à les corriger. S'il n'est plus dans les éléments envoyés, celui que l'avis porte est repris comme
  brouillon. Un avis de retard (« le serveur réessaie ») le dit sans alarme, avec la date jusqu'où le serveur essaiera.
- **Code à usage unique** : quand un message donne un code à recopier (validation, connexion, mot de passe oublié), Harfang le
  montre au-dessus du message avec **Copier le code**. Les autres codes (promo, postal, client, de suivi, d'erreur) ne sont pas
  pris pour tels, et un message douteux ou indésirable n'en propose pas. Le message, lui, n'est pas modifié.
- **Expéditeur vérifié** : quand le domaine de l'expéditeur a signé l'envoi (DMARC), ce domaine se lit à côté de son nom
  (« ✓ banque.com ») : c'est lui qu'il faut regarder, pas le nom affiché, qui peut être n'importe quoi. Une marque qui protège
  son nom peut aussi publier son logo (BIMI) : il remplace alors ses initiales. Paramètres → Lecture → « Logos des expéditeurs
  vérifiés » s'en passe.
- **Envoyé par** : quand un message part au nom de quelqu'un sans venir de lui (une adjointe, un service d'envoi, une liste de
  diffusion : l'en-tête « Sender »), l'en-tête du message ouvert le dit, à côté de l'expéditeur : « envoyé par », et l'adresse de
  qui l'a vraiment envoyé. Le survol donne le détail. Le message lui-même n'est pas modifié.
- **Réservations et colis** : quand un message décrit un vol, un hôtel, une table au restaurant, un spectacle, une voiture de
  location, un train ou un colis à la façon que lit Gmail (schema.org), une carte le résume au-dessus du message : les heures
  sont celles du lieu (l'arrivée d'un vol, à l'heure d'arrivée), le numéro de réservation se copie, **Ajouter à l'agenda** ouvre
  un événement déjà rempli, et **Suivre le colis** mène au transporteur. Une réservation annulée est barrée. Un message douteux ou
  indésirable n'en a pas.
- **Liens** : une adresse de courriel ouvre la rédaction de Harfang ; un lien vers une autre partie du message y mène. Un lien vers
  une page web s'ouvre sans ses paramètres de suivi (`utm_source`, `fbclid`, `gclid`…), et sans le détour par Google, Facebook ou
  YouTube quand l'adresse visée y est écrite : le site ne sait pas de quelle infolettre vous venez. Le message, lui, garde ses liens,
  et les détours de sécurité voulus par une organisation (Safe Links d'Outlook) restent. Paramètres → Lecture → « Ouvrir les liens sans
  leurs paramètres de suivi », éteint, s'en passe.
- **Traduire** (si l'administrateur a installé un traducteur) : un message écrit dans une autre langue que celle de Harfang le
  dit au-dessus de son texte, avec **Traduire en français**. La traduction prend la place du texte, mise en forme, liens et
  images compris, et **Afficher l'original** y revient ; le message, lui, n'est pas modifié. « Ne plus le proposer pour cette
  langue » s'en souvient ; le menu « ⋯ » du message traduit toujours, même sans proposition. Seul le texte du message part au
  traducteur de votre serveur, rien ailleurs. Paramètres → Lecture → « Proposer de traduire un message écrit dans
  une autre langue », « Traduire vers », et les langues qu'on ne propose plus.
- **Assistant** (si l'administrateur en a choisi un) : l'étincelle de l'en-tête d'une conversation, ou « Résumer la
  conversation » dans le menu « ⋯ » d'un message, en écrit le résumé en tête de ses messages : quelques lignes, à copier ou à
  refaire. **Proposer une réponse…** (même menu, ou l'étincelle de la réponse rapide) écrit un brouillon d'après ce que vous
  voulez dire (« oui pour jeudi, demander l'heure ») ; **Répondre avec ce texte** le met dans la rédaction, au-dessus du message
  cité — ou dans la réponse rapide —, où vous le relisez avant d'envoyer. L'assistant peut se tromper : ce qu'il écrit se lit à
  part, jamais à la place d'un message. Seule la conversation que vous lisez part au modèle (sans l'historique cité ni les
  destinataires), et seulement quand vous le demandez ; le résumé dit qui l'a écrit. Paramètres → Lecture → « Proposer de résumer
  une conversation et de rédiger une réponse », éteint, le cache.
- **Message signé ou chiffré** : une signature (S/MIME ou PGP) se mentionne sous le message ; Harfang ne la vérifie pas. Un message
  chiffré ne se lit pas ici : Harfang le dit, et son contenu reste en pièce jointe. Un message sans texte le dit aussi.
- **Conversation très longue** : au-delà de ce que votre serveur rend d'un coup (500 messages d'ordinaire), ses
  cent messages les plus récents s'affichent.

![Une invitation reçue](../images/fr/invitation.jpg)

Le contenu d'un courriel est toujours affiché tel qu'il a été envoyé : l'habillage de Harfang ne le modifie
pas.

Le bouton « ⋯ » d'un message donne les autres actions : marquer comme non lu, déplacer, catégoriser,
bloquer ou approuver l'expéditeur, créer une règle, imprimer, télécharger le message. À l'impression, l'objet,
l'expéditeur, les destinataires et la date précèdent le message.

![Le menu d'un message](../images/fr/menu-message.jpg)

## Trier et organiser

La barre du haut agit sur le message ouvert, ou sur tous les messages cochés.

| Action | Effet |
|---|---|
| Supprimer | Envoie aux éléments supprimés ; depuis ce dossier, supprime pour de bon après confirmation |
| Archiver | Range dans Archives ; chez Gmail, dans « Tous les messages ». Si le compte n'a pas de dossier d'archives, Harfang propose de le créer |
| Déplacer | Vers le dossier de votre choix ; on peut aussi glisser un message sur un dossier |
| Indésirable / Non indésirable | Voir [Indésirables](#indésirables-et-expéditeurs) |
| Lu / Non lu, Indicateur | Marquent le message |
| Épingler | Garde le message en tête de la liste |
| Catégoriser | Applique une ou plusieurs couleurs |
| À faire | Donne au message une échéance : aujourd'hui, demain, une date et une heure, ou sans échéance (voir [À faire](#à-faire)) |
| Vers un autre compte | Dans « Déplacer » : le message passe dans un de vos autres comptes (voir [Plusieurs comptes](#plusieurs-comptes-de-courriel)) |
| Reporter | Depuis le menu « ⋯ » ou le clic droit : le message quitte la boîte de réception et y revient, non lu, à l'heure choisie. Il y reste en tête, sous « De retour », jusqu'à ce que vous le classiez (ou trois jours après l'avoir lu). En attendant, il est dans le dossier « Reportés », que vous pouvez renommer |
| Ignorer la conversation | Depuis le menu « ⋯ » d'un message : la conversation va aux éléments supprimés, et les réponses qui la continuent la rejoignent dès que Harfang les voit arriver. Harfang fermé, le serveur s'en charge pour les comptes à l'écoute (comptes locaux), sans notification. Ce que vous avez envoyé reste où il est. « Annuler » dans le bandeau ; depuis les éléments supprimés, « Ne plus ignorer la conversation » la ramène dans la boîte de réception. La liste se revoit dans Paramètres → Lecture |

Un bandeau « Annuler » apparaît après un déplacement ou une suppression.

**Étapes rapides**, comme dans Outlook : plusieurs actions d'un seul geste. Par exemple « Terminé » (marquer comme lu, puis
archiver), « Répondre et supprimer », ou « Transférer à » une adresse choisie d'avance. On les crée dans **Paramètres → Liste des
messages**, à partir d'un modèle ou d'une étape vierge, ou depuis le bouton en forme d'éclair de la barre du haut. On les lance
de ce bouton, du clic droit sur un message, de la palette (`Ctrl` + `K`) ou de leur raccourci, `Ctrl` + `Maj` + `1` à `9`. Quel que
soit l'ordre choisi, Harfang pose d'abord les marques (lu, indicateur, épingle, catégorie), ouvre ensuite la réponse ou le
transfert, puis range le message ; une réponse ou un transfert ne se fait que pour un message à la fois. Elles suivent la
personne d'un appareil à l'autre, compte par compte.

- **Sélection multiple** : cochez la case qui remplace l'avatar au survol, ou utilisez Ctrl/Cmd-clic et
  Maj-clic.
- **Tout un dossier** : la case du haut coche ce qui est affiché. Une ligne propose alors de « Sélectionner les 408 », y compris ce
  qui ne l'est pas : classer, supprimer, marquer comme lu ou ajouter un indicateur porte sur tout, après confirmation, et
  s'annule. Un message arrivé après la sélection n'en fait pas partie.
- **Filtres** : Tous, Non lus, Avec indicateur, Pièces jointes, Personnes, Infolettres, au-dessus de la liste (et dans le bouton
  de tri, sous « Afficher »). « Infolettres » garde ce qui vient d'une liste de diffusion ou d'un envoi en nombre (les messages qui
  portent un en-tête `List-Id` ou `List-Unsubscribe`) ; « Personnes », tout le reste.
- **Catégories de Gmail** : dans la boîte de réception d'un compte Gmail, une rangée d'onglets au-dessus des filtres —
  Toutes, Principale, Promotions, Réseaux sociaux, Notifications, Forums — montre les messages que Gmail a rangés dans
  chaque catégorie, comme les onglets de Gmail. C'est Gmail qui les range : Harfang le lui demande, sans rien déplacer.
  Les onglets se combinent avec les filtres (les non lus des Promotions, par exemple). Le bouton de tri les masque ou les
  remet (« Catégories de Gmail »), et ce choix suit la personne sur ses appareils.
- **Tri** : le bouton à droite du nom du dossier trie par date, expéditeur, objet ou taille, active ou non
  le regroupement par conversation, et filtre par catégorie.
- **Infolettres** (menu du compte, en haut à droite) : qui vous écrit en nombre, combien de messages, quelle part vous en lisez. De
  là, on se désabonne, on range l'expéditeur dans un dossier, on le bloque, ou on jette tous ses messages d'un coup, avec
  « Annuler ».

  ![Les infolettres](../images/fr/infolettres.jpg)

- **Pièces jointes** (menu du compte, ou la palette) : tous les fichiers reçus et envoyés, de tous les dossiers, les plus récents
  d'abord, sans avoir à retrouver le message qui les porte. Par genre (images, PDF, documents, autres), reçus ou envoyés, et par
  recherche (nom du fichier, expéditeur, objet). Un fichier s'ouvre sur place ou se télécharge ; « Ouvrir le message » mène au
  message. Ni la corbeille, ni les indésirables, ni les brouillons ; ni les logos glissés dans le texte, ni les invitations.
- **Faire de la place** (Paramètres → Compte, sous « Espace utilisé », ou la palette, `Ctrl` + `K`) : les messages les plus lourds
  de tous les dossiers (plus de 2, 5, 10 ou 25 Mo), avec la pièce jointe qui pèse ; on coche, on met à la corbeille, avec
  « Annuler ». Dessous, ceux qui envoient le plus de ces gros messages, à supprimer d'un coup. La corbeille et les
  indésirables se vident d'ici, et les infolettres sont à un clic. Une boîte pleine à 90 % le
  dit, une fois par jour, avec de quoi y remédier.
- **Nouveaux expéditeurs à trier** (Paramètres → Lecture → « Trier d'abord les nouveaux expéditeurs ») : le premier message
  de quelqu'un qui ne vous a jamais écrit, et à qui vous n'avez jamais écrit, va dans un dossier « À trier » plutôt que dans
  la boîte de réception. Un avis au-dessus de la boîte de réception dit combien attendent ; « Les trier » les montre, par
  expéditeur. **Accepter** ramène ses messages dans la boîte de réception, où arriveront les suivants ; **Refuser** le bloque
  (par les règles du serveur, s'il en a) et range ses messages aux indésirables — sinon aux éléments supprimés, et les
  suivants aussi. Un message qui donne un code à usage unique n'est jamais retenu, ni celui de quelqu'un de votre carnet
  d'adresses. Seuls les messages arrivés après le choix sont triés ; Harfang fermé, le serveur s'en charge pour les comptes à
  l'écoute (comptes locaux), sans notification.

- **Dossiers** : clic droit sur un dossier (ou son bouton « ⋯ ») pour créer un sous-dossier, renommer,
  supprimer, tout marquer comme lu, vider, ou l'ajouter aux **favoris**, qui deviennent des onglets au-dessus de la liste.
- **Partager un dossier** (même menu, « Partager… ») : quand votre serveur le permet (Stalwart, par exemple, ou un serveur IMAP
  qui connaît les droits d'accès), ouvrez un de vos dossiers à une autre personne du même serveur. Cherchez-la par son nom ou son
  adresse, puis choisissez « Peut lire », « Peut lire et classer » (ajouter, retirer, déplacer, marquer) ou « Peut tout faire »
  (aussi les sous-dossiers, renommer, supprimer, partager à son tour). Elle le retrouve parmi ses boîtes partagées. La même
  fenêtre montre avec qui il l'est déjà, et retire quelqu'un d'un clic. Selon le serveur, ce qu'elle lit peut paraître lu chez
  vous aussi.
- **Exporter, importer** : du même menu, « Exporter (.mbox) » met tout le dossier dans un fichier que les logiciels de courriel
  savent lire (Thunderbird, Apple Mail…). « Importer des messages… » prend un fichier `.mbox` (de Harfang, Thunderbird, Apple Mail,
  Google Takeout…) ou des messages `.eml` : chacun garde sa date et ses marques (lu, indicateur), et ceux que le dossier a déjà ne
  sont pas répétés, ce qui permet de reprendre une importation interrompue. Elle se suit au-dessus de la liste, s'arrête d'un
  bouton, et « Annuler » retire ce qui vient d'être importé.

## Rechercher

Tapez dans la barre de recherche et validez. La recherche porte sur le dossier courant ; « Tous les
dossiers » l'étend à toute la boîte.

Vous pouvez préciser avec des opérateurs, ou passer par le bouton de recherche avancée :

![La recherche avancée](../images/fr/recherche-avancee.jpg)

| Opérateur | Exemple |
|---|---|
| `de:` | `de:maude` |
| `à:` | `à:olivier@exemple.test` |
| `objet:` | `objet:"plan de la terrasse"` |
| `avant:` `après:` | `après:2026-11-01 avant:2026-12-01` (à partir de minuit, heure locale) |
| `pj` | `facture pj` (avec pièce jointe) |

Les mots cherchés sont surlignés dans la liste, et par-dessus le message ouvert ; rien n'y est changé.

**Chercher en le disant** (avec l'[assistant](#lire), s'il est offert) : en haut de la recherche avancée, décrivez ce que vous
cherchez en mots de tous les jours — « les factures reçues de Paul depuis septembre » —, puis `Entrée` ou **Remplir**.
L'assistant remplit les champs (de, à, objet, mots, dates, pièce jointe) : relisez-les, corrigez au besoin, puis
**Rechercher**. Seule votre phrase part au modèle, avec la date du jour (pour comprendre « la semaine dernière ») ; aucun
message. La palette de commandes y mène aussi : « Chercher en le disant… ».

**Recherches enregistrées** : une recherche que vous refaites souvent se garde comme un dossier. Après avoir cherché,
« Enregistrer la recherche », au-dessus des résultats, lui donne un nom ; elle paraît alors dans le tiroir « Tous les dossiers », sous
« Recherches », et se relance d'un clic, dans le même dossier ou dans tous les dossiers, comme au départ. Clic droit (ou « ⋯ »)
pour la renommer ou la retirer. Elles suivent la personne d'un appareil à l'autre, compte par compte.

Avec un serveur IMAP, chercher dans tous les dossiers d'une grosse boîte peut prendre quelques secondes : les
premiers résultats s'affichent aussitôt, la liste se complète dossier par dossier (une ligne sous le titre dit
où elle en est), et vous pouvez ouvrir un message entre-temps. Chez Gmail, les messages archivés sont trouvés
aussi.

## Écrire

« Écrire ! » (sur un téléphone, le bouton en bas à droite) ouvre la rédaction ; Répondre, Répondre à tous et Transférer reprennent le message
d'origine sous votre texte, images comprises. Si vous n'avez pas affiché les images externes de ce message,
elles gardent leur place dans la rédaction sans être chargées, et accompagnent quand même l'envoi. Affichées, elles
passent par le serveur Harfang dans la rédaction aussi ; le message envoyé garde leur adresse d'origine.

![La rédaction d'une réponse](../images/fr/redaction.jpg)

- **Destinataires** : tapez une adresse puis Entrée, une virgule ou un point-virgule. Les personnes à qui vous avez écrit (dans vos
  2 000 derniers messages envoyés) et celles de votre carnet sont suggérées ; pas celles qui vous écrivent, car un imposteur
  prendrait la place d'un proche.
  Les noms de la forme « Nom, Prénom » sont reconnus, et une colonne d'adresses copiée d'un tableur ou d'un texte aussi.
  L'adresse de quelqu'un que vous ne connaissez pas encore se lit à côté de son nom.
- **Réponse détournée** : si un expéditeur demande que les réponses aillent ailleurs que chez lui, Harfang le dit, et propose de
  lui répondre à lui.
- **Lire en écrivant** : ouvrez un autre message, la rédaction se range en petite fenêtre, où vous pouvez continuer d'écrire. Elle
  se réduit à une barre, ou reprend sa place. Au téléphone, le bouton « Réduire » (flèche vers le bas) la range de même. Elle vous
  suit dans les contacts, l'agenda et « Toutes les boîtes ». Un message tient à son compte : si vous en ouvrez un autre, il attend
  dans ses brouillons, et Harfang propose de le reprendre.

  ![Lire un message pendant qu'on en écrit un autre](../images/fr/lire-en-ecrivant.jpg)

- **Réponse rapide** : sous le plus récent message d'une conversation, « Répondre à… » attend quelques mots ; **Envoyer**
  (ou `Ctrl` + `Entrée`) les envoie sans quitter la conversation. La réponse part comme les autres : votre signature, le
  message cité dessous, « Annuler l'envoi ». « Répondre à tous » se coche quand il y a d'autres destinataires ; la flèche
  « Continuer dans la rédaction » y passe, le texte déjà écrit. Si quelque chose l'arrête (une pièce jointe annoncée mais
  absente, par exemple), la rédaction s'ouvre d'elle-même. Ce qui est tapé reste là tant qu'on ne l'a pas envoyé.
- **Dans sa propre fenêtre** : sur ordinateur, le bouton « Ouvrir dans une nouvelle fenêtre » de la rédaction l'enregistre,
  puis la reprend dans une fenêtre à part, à placer à côté de Harfang. Le titre de la fenêtre est l'objet du message ; elle se
  ferme d'elle-même quand le message est envoyé (après « Annuler l'envoi », s'il y en a un) ou fermé.
- **Réagir d'un emoji** : le bouton en forme de sourire, à côté de « Transférer », propose 👍 ❤️ 😂 😮 😢 🙏 🎉 👏. La
  réaction part tout de suite, à tous, comme chez Gmail : ceux qui lisent leur courriel dans Gmail (ou Harfang) la voient
  sous leur message ; les autres reçoivent un court message « … a réagi à votre message ». Les réactions qu'on vous envoie se
  lisent de même, sous le message, avec qui les a envoyées : elles n'encombrent pas la conversation. Un clic sur la réaction
  d'un autre la reprend à votre compte. Comme chez Gmail, pas de réaction à une infolettre, à un message reçu en copie
  cachée ou envoyé à plus de 20 personnes.

- **Plusieurs identités** : changer « De » change aussi la signature, tant que vous n'y avez pas touché. Si votre serveur
  donne à une identité une adresse de réponse ou une copie cachée, elles sont suivies ; la copie cachée se voit dans Cci,
  et peut s'y retirer.
- **Mise en forme** : gras, italique, souligné, barré, couleur, surligneur, taille, listes, lien, tableau. Dans un tableau,
  Tab passe à la case suivante (Maj+Tab : la précédente), et ajoute une ligne après la dernière. Un passage collé garde ses couleurs,
  sauf un texte presque blanc ou presque noir : il prend celle du message, pour rester lisible chez qui le reçoit.
  En thème sombre, un texte cité qui choisit ses couleurs s'affiche sur du papier blanc ; l'envoi n'en garde rien.
- **Pièces jointes** : bouton « Joindre », ou glissez des fichiers dans la fenêtre. Une image collée ou
  déposée dans le texte, ou choisie avec le bouton « Insérer une image », y reste, à l'endroit du curseur. Une pièce qui monte
  montre où elle en est, et s'annule ; coupée en route, elle repart quand le réseau revient. Si vous annoncez une pièce
  jointe et qu'il n'y en a pas, Harfang demande avant d'envoyer (à désactiver dans Paramètres → Rédaction). Une
  pièce reste valable aussi longtemps que vous
  écrivez. Si le serveur la perd malgré tout, elle est barrée et marquée « introuvable » : votre texte est
  quand même enregistré, mais le message ne part pas sans que vous l'ayez retirée ou jointe de nouveau.
- **Gros fichiers, en lien** (si l'administrateur le permet) : un fichier trop gros pour votre serveur de courriel n'est pas
  refusé ; Harfang propose de l'**envoyer en lien**. Le fichier monte sur le serveur Harfang, et le message porte un lien pour
  le télécharger (« Fichier : plan.pdf (1,2 Go), à télécharger d'ici le … »), valable 1, 7 ou 30 jours. Pour un fichier plus
  petit, « Joindre un fichier en lien… » est dans les options du message (« ⋯ »). Qui a le lien a le fichier jusqu'à ce qu'il
  expire : ne l'envoyez qu'à qui doit l'avoir. Retirer la pièce de la rédaction retire aussi le fichier du serveur ; coupé en
  route, l'envoi reprend où il en était. **Paramètres → Rédaction → Fichiers envoyés en lien** liste ce que vous avez envoyé,
  jusqu'à quand, et combien de fois chacun a été téléchargé : copiez un lien, ou retirez le fichier (son lien ne mène alors
  plus à rien).
- **Brouillon** : enregistré tout seul pendant que vous écrivez. Fermer la rédaction le garde dans
  Brouillons. Si le réseau manque, la rédaction reste ouverte avec votre texte, et Harfang réessaie ; si l'appareil ferme Harfang
  entre-temps, votre texte vous est proposé à l'ouverture suivante. Le bouton
  corbeille demande confirmation, puis range le brouillon dans les éléments supprimés, d'où l'on peut le
  rouvrir. Si votre session expire pendant que vous écrivez, Harfang redemande votre mot de passe sur place :
  une fois reconnecté, vous reprenez là où vous en étiez. Si le message a été envoyé entre-temps depuis un
  autre appareil, Harfang vous le dit ; la copie envoyée reste intacte, et ce que vous écrivez ici devient un
  nouveau brouillon.
- **Réseau coupé pendant l'envoi** : Harfang demande au serveur si le message est parti, et vous le dit. S'il
  ne peut pas le savoir, la rédaction reste ouverte (« Envoi à vérifier ») : envoyez de nouveau quand le réseau
  est revenu, il vérifiera d'abord. Rien ne part deux fois sans votre accord.
- **« Il est peut-être parti »** (serveur IMAP) : le serveur d'envoi a reçu tout le message, puis la connexion s'est
  coupée avant sa réponse. Personne ne peut dire s'il l'a envoyé ; Harfang demande avant de recommencer.
- **Adresse refusée** (serveur IMAP) : si le serveur d'envoi refuse une adresse parmi d'autres, le message part
  aux autres. Un avis nomme l'adresse refusée et reste affiché ; « Détails » donne la raison.
- **Modèles** : enregistrez un texte que vous réutilisez souvent, puis insérez-le d'un clic, images comprises,
  sur tous vos appareils. Écrits dans un modèle, `{prénom}`, `{nom}`, `{courriel}`, `{objet}`, `{date}`, `{jour}`,
  `{heure}` et `{moi}` se remplissent quand on l'insère, d'après le premier destinataire et l'objet ; ce qui n'a pas
  encore de valeur reste écrit, déjà choisi : tapez par-dessus. Les noms anglais (`{first name}`, `{subject}`…) marchent
  aussi.
- **Mentionner quelqu'un** : dans le texte, tapez « @ » puis les premières lettres d'un nom, et choisissez dans la liste
  (flèches, Entrée). La personne est écrite (« @Léa Fortin », un lien vers son adresse) et ajoutée aux destinataires si
  elle n'y était pas. Échap laisse le « @ » tel quel.
- **Correcteur** (si votre administrateur l'a installé) : pendant que vous écrivez, les fautes d'orthographe sont
  soulignées en rouge, celles de grammaire en bleu, et ce qui tient du style ou de la typographie en ocre. Cliquez sur un
  passage souligné, ou appuyez sur `F7`, pour voir ce que le correcteur en dit et par quoi le remplacer ; `F7` de nouveau
  passe à la faute suivante, et `Échap` vous rend au texte. **Ignorer** laisse ce passage tranquille dans ce message ;
  **Ajouter au dictionnaire** (un nom, un terme de votre métier) le fait accepter partout, sur tous vos appareils. Le
  correcteur reconnaît de lui-même la langue de ce que vous écrivez ; le message cité et la signature ne sont pas vérifiés.
  **Paramètres → Rédaction** l'éteint et montre votre dictionnaire. S'il ne répond pas, ou si votre navigateur ne sait pas
  souligner ainsi, le correcteur du navigateur reste en place.

  ![Une faute soulignée pendant qu'on écrit, et ce que le correcteur en dit](../images/fr/correcteur.jpg)

- **Proposer des moments** (avec un agenda) : le bouton **Disponibilités** de la rédaction cherche dans votre agenda les moments
  libres des jours de semaine. Choisissez la durée (de 30 minutes à 2 heures), la période (les 3 ou 7 prochains jours, les 2
  prochaines semaines) et les heures (de 9 h à 17 h, au départ) ; cochez ceux à proposer, puis **Insérer** : la liste s'écrit
  dans le message, avec le fuseau horaire. Un événement marqué « libre », annulé ou refusé ne compte pas ; une journée entière,
  seulement si elle se dit occupée. C'est du texte, que vous relisez avant d'envoyer : votre agenda n'est montré à personne, et
  rien n'y est réservé.

  ![Les moments libres de l'agenda, à proposer dans une réponse](../images/fr/disponibilites.jpg)

- **Options du message** (le bouton « ⋯ » de la rédaction) : **importance haute** ou **basse**, que Outlook et la plupart des
  logiciels montrent ; et **demander un accusé de lecture**. Ce qui est choisi se rappelle sous les destinataires, se retire
  d'un clic, et reste avec le brouillon. Un accusé n'est jamais garanti : le destinataire choisit de l'envoyer ou non.
- **Transférer en pièce jointe** (menu « ⋯ » d'un message) : le message entier part joint, en .eml, avec ses en-têtes et ses
  pièces ; le destinataire l'ouvre comme un courriel. Utile pour signaler un message à qui gère votre courriel.
- **Renvoyer ce message** (menu « ⋯ » d'un message que vous avez envoyé) : il se rouvre comme un nouveau, avec ses
  destinataires, son objet, son texte, ses pièces et son importance ; changez ce qu'il faut et envoyez.
- **Annuler l'envoi** : si vous activez ce délai dans les réglages, un bandeau permet de rattraper le
  message pendant quelques secondes. Il part ensuite même si vous avez fermé Harfang ; s'il est refusé en votre absence, vous
  l'apprenez à l'ouverture suivante. Changer de compte ou se déconnecter le fait partir tout de suite.

Ctrl + Entrée envoie le message.

- **Envoyer et archiver** : dans une réponse ou un transfert, ce bouton, à côté d'« Envoyer », envoie le message et range la
  conversation dans les archives : la boîte de réception ne garde que ce qui reste à faire (`Ctrl` + `Maj` + `Entrée`). Un
  avis le dit, avec **Désarchiver**. Le bouton se retire dans Paramètres → Rédaction.
- **Envoyer plus tard** : quand votre serveur de courriel sait retenir un message, un bouton en forme
  d'horloge, à côté de « Envoyer », propose « Dans une heure », « Demain matin » ou une date et une heure de
  votre choix. Le serveur l'envoie à ce moment-là, que Harfang soit ouvert ou non. D'ici là, **Envois
  programmés**, dans le menu en haut à droite, liste ce qui attend et permet de l'annuler : le message
  retourne dans les brouillons.

Avec un serveur IMAP, le nom qui accompagne vos messages est celui que vous indiquez dans **Paramètres →
Compte** : Harfang vous le rappelle une fois s'il manque.

**Autres adresses d'envoi** (serveur IMAP) : au même endroit, ajoutez un alias ou une autre adresse à vous (jusqu'à vingt).
« De » les propose, chacune peut avoir sa signature (**Paramètres → Rédaction**), et une réponse part de l'adresse qui a
reçu le message. Le serveur d'envoi doit les accepter : avec Gmail, ajoutez d'abord l'adresse dans **Paramètres → Comptes
et importation → Envoyer des e-mails en tant que** ; sinon, Gmail envoie depuis votre adresse principale. Sans nom, une
adresse ajoutée prend celui de votre identité principale.

## Relances

En écrivant, la cloche à côté de « Envoyer » demande à Harfang de vous prévenir **si personne ne répond** : dans deux jours, une
semaine, ou à la date de votre choix. (Pour un message déjà envoyé : son menu « ⋯ ».) Si une réponse arrive, ou si vous relancez vous-même,
rien ne se passe. Sinon, l'heure venue, un bandeau au-dessus de la boîte de réception le dit — et, pour un compte à l'écoute, une
notification. Une réponse automatique d'absence ou un avis d'échec ne comptent pas pour des réponses.

![Les relances](../images/fr/relances.jpg)

**Relances**, dans le menu du compte, liste ce qui attend : **Relancer** prépare un message à ceux à qui vous aviez écrit, **Plus
tard** remet le rappel, **Oublier** l'enlève. Ce choix tient à un mot-clé du message envoyé : il vaut sur tous vos appareils. (Pas
chez Outlook.com ni Exchange, qui ne gardent pas les mots-clés.)

## À faire

Un message à traiter reçoit une échéance, comme le suivi d'Outlook : bouton « À faire » de la barre, menu « ⋯ », clic droit,
ou touche `T`. Aujourd'hui, demain, cette semaine, la semaine prochaine, une date et une heure de votre choix, ou sans
échéance.

![La liste « À faire »](../images/fr/a-faire.jpg)

- L'échéance se voit sur la ligne et en tête du message, en rouge quand elle est passée. « Terminé » la retire ; « Annuler »
  revient en arrière.
- L'onglet **À faire**, au-dessus de la liste, réunit ceux de tous les dossiers, du plus pressé au moins pressé : en retard,
  aujourd'hui, demain, cette semaine, plus tard, sans échéance. Son nombre compte ce qui est pour aujourd'hui ou en retard ; la
  boîte de réception le rappelle aussi.
- **Le rappel** : le jour venu, à 9 h (ou à l'heure choisie), Harfang le dit, par une notification si la page n'est pas sous les
  yeux. Avec les comptes locaux, un compte à l'écoute prévient même quand Harfang est fermé.
- L'**agenda** montre les échéances à leur date ; un clic ouvre le message.
- L'échéance est notée sur le message lui-même, sur votre serveur : elle vous suit d'un appareil à l'autre. (Pas chez
  Outlook.com ni Exchange, qui ne gardent pas ces marques.)

## Indésirables et expéditeurs

- **Indésirable** déplace le message dans Courrier indésirable.
- **Non indésirable**, dans ce dossier ou dans le bandeau au-dessus du message, le remet dans la boîte de
  réception.
- **Bloquer un expéditeur** (menu « ⋯ ») : ses prochains messages iront directement aux indésirables.
- **Approuver un expéditeur** : ses images s'affichent toujours et ses messages ne vont jamais aux indésirables. Vos règles, elles,
  s'appliquent à lui comme aux autres.
- **Signaler un hameçonnage** : marque le message et l'écarte.

Les deux listes se gèrent dans **Paramètres → Indésirables**, par adresse ou par domaine (`@exemple.com`).

## Règles

Les règles classent automatiquement les nouveaux messages. Elles se trouvent dans **Paramètres → Règles**.

![L'éditeur de règle](../images/fr/regle.jpg)

- **Conditions** : De, À ou Cc, Objet, Corps du message ; « contient », « ne contient pas » ou « est
  exactement ». Vous pouvez en combiner plusieurs.
- **Actions**, cumulables : déplacer, catégoriser, marquer comme lu, ajouter un indicateur, supprimer.
- **Ordre** : les règles s'appliquent de haut en bas ; les flèches changent l'ordre, l'interrupteur
  désactive une règle sans la supprimer. Si deux règles rangent le même message, la dernière l'emporte.

![La liste des règles](../images/fr/regles.jpg)

Depuis un message, « ⋯ → Créer une règle… » ouvre l'éditeur avec l'expéditeur déjà rempli. Les règles
s'appliquent aux messages qui arrivent. Le bouton ▷ d'une règle l'applique aussi aux **messages déjà reçus** : Harfang cherche,
dit combien elle en toucherait, et ne fait rien sans votre accord ; « Annuler » les remet où ils étaient. Renommer un dossier met à jour
les règles qui y rangent des messages ; le supprimer le signale.

Si votre serveur de courriel n'a pas de règles (Gmail, iCloud, Outlook…), **Harfang les applique lui-même**, comme les expéditeurs
bloqués et approuvés : en tout temps si le compte est à l'écoute (voir [Plusieurs comptes](#plusieurs-comptes-de-courriel)), sinon
pendant que Harfang est ouvert. Il ne touche qu'à ce qui arrive après la création d'une règle ; un message que vous remettez
vous-même en place y reste.

**Sous-adresses** : « vous+boutique@exemple.com » arrive chez « vous@exemple.com », si votre serveur les accepte (la plupart le
font). Donnez-en une à chaque site : au bas de **Paramètres → Règles**, tapez son nom, copiez l'adresse, et « Ranger ce qui y
arrive… » ouvre l'éditeur avec la condition déjà remplie. Un message reçu à une sous-adresse le dit sous son en-tête (« Reçu à
vous+boutique@… »), avec les mêmes boutons. Si elle se met à recevoir des pourriels, vous saurez qui l'a laissée filer, et une
règle peut tout jeter.

**Faire le ménage** (ce qu'Outlook appelle « Balayer ») : au clic droit sur un message, ou dans son menu « ⋯ », « Faire le ménage… »
s'occupe de tout ce que cet expéditeur a dans ce dossier :

- **Tout ranger, maintenant** : une fois, sans rien garder pour la suite ;
- **Tout ranger, maintenant et à l'avenir** : ce qui arrive ensuite suit le même chemin ;
- **Garder seulement le plus récent** : l'infolettre de la semaine remplace celle de la semaine d'avant ;
- **Garder seulement ceux des derniers jours** (3, 7, 10, 30 ou 90) : les offres de plus de dix jours s'en vont d'elles-mêmes.

Ce qui part va dans les éléments supprimés, les archives ou le dossier choisi ; « Annuler » remet tout, et retire le ménage gardé.
Un message marqué d'un indicateur reste où il est. C'est Harfang qui fait le ménage, pour tous les comptes : quand Harfang est
ouvert et que du courrier arrive (une fois par minute au plus), et en tout temps si le compte est à l'écoute. Les ménages gardés se
lisent, et se retirent, au bas de **Paramètres → Règles** (« Ménage automatique »).

![Faire le ménage : d'une boutique qui écrit chaque semaine, garder seulement le plus récent](../images/fr/menage.jpg)

## Réponse d'absence

Dans **Paramètres → Compte** : un objet, un texte, et les dates s'il y en a. Tant qu'elle répond, un bandeau au-dessus de la boîte de
réception le rappelle, et permet de l'arrêter.

Quand le serveur de courriel n'en offre pas, Harfang répond lui-même, si le compte est à l'écoute ou pendant qu'il est ouvert : au
plus une fois par semaine à chaque personne, jamais à une liste ni à un robot, et seulement à qui vous écrit directement.

## Contacts

Les modules du bandeau (en bas de l'écran, sur un téléphone) passent du courriel aux contacts, à l'agenda et aux tâches.

![Les contacts](../images/fr/contacts.jpg)

Créer, modifier, supprimer, écrire à un contact, le chercher (sans ses accents s'il le faut, par son numéro ou son entreprise),
importer un carnet au format vCard (`.vcf`) et l'exporter. Les fiches déjà présentes ne sont pas répétées : un import interrompu se
reprend. Une fiche peut avoir autant de courriels et de téléphones qu'il faut ; l'adresse postale, l'anniversaire, le titre et le
site d'une fiche venue d'ailleurs s'affichent ; l'**anniversaire** se saisit, et paraît dans l'agenda. La modifier ne change que
ce que vous touchez : étiquettes et autres détails sont gardés.

- **Photo** : « Ajouter une photo », dans la fenêtre « Modifier » d'une fiche. Elle est recadrée au centre et réduite (256 × 256)
  avant d'être enregistrée, puis se montre à la place des initiales : dans le carnet, la liste des messages et le message ouvert.
  Une photo qui n'est qu'une adresse du Web n'est jamais chargée : le site saurait que vous regardez la fiche, et quand.
- **Groupes** : « Nouveau groupe… », dans le bouton « Plus d'actions » du carnet, réunit des contacts choisis par leur nom et des
  adresses d'ailleurs. **Écrire au groupe** (sur sa fiche), ou son nom tapé dans « À », fait de chacun de ses membres un
  destinataire. Le bouton « Groupes » d'une fiche l'ajoute à un groupe ou l'en retire. Les groupes d'Apple (iCloud, Contacts de
  macOS) et de vCard 4 s'importent et s'exportent avec le carnet. Sur un serveur CardDAV, un groupe est une fiche de groupe, comme
  chez Apple : une application qui ne connaît pas les groupes le montre comme une fiche ordinaire.
- **Fusionner les doublons** (bouton « Plus d'actions ») : Harfang trouve les fiches d'une même personne (même adresse, même
  numéro, même nom écrit autrement) et montre celle qui restera ; vous cochez les paquets à fusionner. Rien n'est perdu : adresses,
  numéros, notes, photo et groupes passent à la fiche gardée.

Si votre serveur de courriel n'offre pas de carnet (Gmail, Outlook…), **Harfang en tient un**, commun à ceux de vos comptes qui n'en
ont pas.

## Agenda

![L'agenda, une semaine](../images/fr/agenda.jpg)

- **Mois, semaine ou journée** : la semaine et la journée se lisent heure par heure, les journées entières en haut. Un clic sur une
  case propose un événement à cette heure ; sur le numéro d'un jour, montre ce jour. Au téléphone, le mois et la semaine sont en
  liste. Le bouton d'options choisit les **calendriers affichés** et le jour où **commence la semaine**.
- **Ajouter en mots simples** : dans le champ de la barre, écrivez « Dentiste mardi 14 h 30 », « Souper vendredi 18 h @ Chez
  Paul », « Yoga chaque lundi 18 h » ou « Vacances du 21 au 28 décembre ». Sous le champ, Harfang montre ce qu'il a compris — le
  jour, l'heure, la fin ou la durée (« de 9 h à 10 h 30 », « pendant 2 h »), la répétition (« tous les jours », « le 1er du mois »,
  « un lundi sur deux », « jusqu'au 20 décembre »), le lieu après « @ » — avant que vous n'appuyiez sur Entrée ; l'événement va
  alors dans votre calendrier par défaut, et « Annuler » le retire. « Plus de détails… » ouvre plutôt le formulaire, rempli ;
  « Garder le texte tel quel » refuse la lecture. Le français et l'anglais se comprennent (« Gym every monday 7pm »). « 2 h », sans
  plus, se lit 14 h ; écrivez « 2 h du matin » ou « 02 h » pour la nuit. Ce qui est entre guillemets ne se lit pas. Sans moment
  compris, Entrée ouvre le formulaire. Au téléphone, le champ se montre par le bouton d'options.
- **Un événement** : un clic l'ouvre. Changer son début déplace aussi sa fin : sa durée est gardée. Son **rappel** se choisit au même
  endroit ; Harfang prévient à l'heure dite (voir [Notifications](#notifications)).
- **Répéter** : chaque jour, certains jours de la semaine, toutes les deux semaines, chaque mois (le 12, ou le deuxième mardi), chaque
  année ; sans fin, jusqu'à une date, ou un nombre de fois. Un événement qui se répète s'ouvre en fiche : on modifie **cette date** ou
  **toute la série** ; on supprime une date, celle-ci **et les suivantes**, ou tout. Une répétition plus savante, faite ailleurs, est
  gardée telle quelle.

  ![Un événement, ses répétitions et ses invités](../images/fr/evenement.jpg)

- **Invités** : ajoutez des adresses, et Harfang envoie l'invitation en enregistrant. Leurs réponses se notent dans l'événement, quand
  vous ouvrez leur message. Si vous changez l'heure ou le lieu, si vous retirez quelqu'un ou si vous supprimez l'événement, Harfang
  propose de prévenir. Un événement organisé par quelqu'un d'autre se lit, sans se modifier.
- **Rejoindre** : si l'événement, son lieu ou sa description contient le lien d'une réunion en ligne (Teams, Zoom, Meet, Webex,
  Jitsi…), un bouton y mène, comme dans le rappel.
- **Tous vos comptes ensemble** : avec plusieurs comptes de courriel, l'agenda montre les calendriers de chacun, à leur couleur ;
  un nouvel événement va dans celui que vous choisissez. Le bouton d'options cache ou montre chaque calendrier.
- **S'abonner à un agenda** : bouton d'options → « S'abonner à un agenda… », puis son adresse : un fichier `.ics` (jours fériés,
  école, équipe sportive), un lien `webcal://`, ou la page d'un agenda Google public. Harfang le relit de lui-même (toutes les
  trente minutes, ou ce que l'agenda demande) et le garde : il se voit encore quand sa source ne répond plus. Il se lit sans se
  modifier ; « Agendas abonnés… » les renomme, change leur couleur, les relit ou les retire. Un agenda Google privé se suit par
  son « adresse secrète au format iCal » : dans Google Agenda, Paramètres → l'agenda → « Intégrer l'agenda ». Les événements
  uniques de plus de deux ans sont laissés de côté ; les séries restent.
- **Anniversaires** : ceux de vos contacts paraissent chaque année, s'ils ont une date de naissance.
- **Partager un calendrier** (bouton d'options → « Partager « … »… ») : sur un serveur JMAP qui le permet, ouvrez un de vos
  calendriers à quelqu'un du même serveur : « Peut voir », « Peut modifier » ou « Peut tout faire ». Il paraît dans son agenda.
- **Glisser** : dans la semaine et la journée, un événement se déplace en le glissant, vers une autre heure ou un autre jour, et
  s'allonge en tirant son bas ; tracer sur une plage vide crée un événement de cette durée. « Annuler » revient en arrière ; s'il a
  des invités, Harfang propose de les prévenir.
- **Chercher** : la loupe de l'agenda cherche par titre, lieu ou description, dans tous les calendriers, une année avant et après.
- **Depuis un message** : menu « ⋯ » d'un message → « Créer un événement ». Le titre, la date et l'heure que le texte annonce
  (« mardi 8 décembre à 14 h », « demain à midi », « Dec 8 at 2:30 pm »), le lien d'une réunion et le message sont repris ; rien
  n'est enregistré avant « Enregistrer ».
- **Les tâches** qui ont une échéance y paraissent à leur date (voir [Tâches](#tâches)) ; le bouton d'options les cache comme un
  calendrier.

## Tâches

Des choses à faire qui ne viennent pas d'un courriel : payer une facture, rappeler le plombier, sortir le recyclage. Bouton
**Tâches**, à côté de l'agenda. (Pour un message à traiter, voir [À faire](#à-faire).)

![Les tâches, rangées par échéance](../images/fr/taches.jpg)

- **Ajouter** : écrivez une ligne en haut de la liste, puis Entrée. Elle se lit en mots simples, comme dans l'agenda : « Payer le
  loyer vendredi », « Rappeler le plombier demain 9 h », « Sortir le recyclage chaque jeudi soir », « Remettre le rapport d'ici le
  20 » donnent l'échéance et la répétition, montrées sous le champ avant Entrée (« Garder le texte tel quel » les ignore).
  « Nouvelle tâche » donne aussi une priorité et des notes.
- **Rangées par échéance** : en retard, aujourd'hui, demain, cette semaine, plus tard, sans échéance. Un « ! » marque une priorité
  haute. Un clic sur une tâche ouvre sa fiche.
- **Cocher** une tâche la retire de la liste ; « Annuler » la remet. Une tâche qui **se répète** passe plutôt à sa prochaine date.
  Le bouton d'options montre aussi les **tâches faites**, pour en rouvrir une.
- **Plusieurs listes** (courses, maison…) : le menu du haut n'en montre qu'une, ou toutes ; une tâche change de liste dans sa fiche.
- **Dans l'agenda**, une tâche qui a une échéance paraît à sa date ; un clic ouvre sa fiche.
- **Où elles sont gardées** : sur votre serveur d'agenda, s'il garde des tâches (un serveur JMAP qui les offre, ou CalDAV :
  Nextcloud, Radicale…). Vos autres appareils et vos applications de tâches qui s'y branchent les voient aussi. Sinon (Gmail, par
  exemple), Harfang les garde pour vous : vous les retrouvez partout où vous ouvrez Harfang, mais pas ailleurs. Le bas de la liste
  dit lequel des deux.
- **Se répéter** : dans la fiche d'une tâche qui a une échéance, « Répéter » : chaque jour, chaque semaine (certains jours), toutes
  les deux semaines, chaque mois ou chaque année, sans fin, jusqu'à une date ou un nombre de fois.
- **Être prévenu** : « Rappel », dans la même fiche : à l'échéance, 15 minutes, 1 heure ou 1 jour avant ; pour une tâche sans
  heure, le jour même à 9 h ou la veille à 18 h. Une cloche le marque dans la liste. Le rappel paraît comme ceux de l'agenda,
  avec un bouton **Tâches** ; Harfang fermé, en notification, pour les comptes à l'écoute (voir [Notifications](#notifications)).

  ![La fiche d'une tâche : se répéter, être prévenu](../images/fr/tache-fiche.jpg)

- **D'après un message** : **Créer une tâche…**, dans le menu « ⋯ » d'un message (ou le menu d'une ligne de la liste), ouvre une
  tâche déjà remplie : l'objet du message pour titre, la date qu'il donne pour échéance (« d'ici le 15 janvier, 14 h »), et, dans
  les notes, qui l'a envoyé, quand, et un lien qui le rouvre. Rien n'est gardé avant « Enregistrer ». Une enveloppe la marque
  dans la liste ; sa fiche a un bouton **Ouvrir le message**.
- Une répétition ou un rappel faits ailleurs, que Harfang ne sait pas lire, restent tels quels (« Personnalisé (inchangé) »), de
  même que les sous-tâches et les catégories qu'une autre application y a mis.

## Ma journée

Le bouton **soleil**, en haut à droite (ou la touche `D`), ouvre **Ma journée** à droite de la boîte de réception : ce qui
vous attend aujourd'hui, sans quitter le courriel.

- **Agenda** : les événements du jour, de tous vos comptes, des agendas abonnés et les anniversaires — ceux que vous avez
  cachés dans l'agenda le restent ici. Ce qui est passé pâlit ; ce qui a lieu maintenant est mis en avant.
- **Tâches** : celles dont l'échéance est aujourd'hui, et celles en retard. Un clic en ouvre une.
- **À faire** : les messages « À faire » du jour ou en retard.

Glissez un message de la liste sur **Agenda** pour en faire un événement, ou sur **Tâches** pour en faire une tâche : le
formulaire s'ouvre, rempli d'après le message (son objet, la date dont il parle), et rien n'est gardé avant « Enregistrer ».

Sur un écran assez large, Ma journée est une colonne qui reste ouverte d'une visite à l'autre (sur cet appareil). Sur un
téléphone ou dans une fenêtre étroite, elle s'ouvre par-dessus, le temps d'y jeter un œil ; `Échap` la referme.

## Boîtes partagées

Une boîte que d'autres vous ont ouverte sur le serveur — « info@… », « ventes@… », un dossier public —
paraît dans le tiroir « Tous les dossiers », sous **Boîtes partagées**. Harfang ne crée pas ces partages : c'est
l'administrateur du serveur de courriel qui les donne.

- **Sur un serveur IMAP** (Dovecot, Cyrus…) : chaque boîte partagée se déplie sous son nom, avec ses
  dossiers ; un clic sur le nom la replie, et son nombre de non-lus reste en vue. Les dossiers publics y
  paraissent aussi.
- **Sur un serveur JMAP** (Stalwart, Fastmail…) : un clic ouvre la boîte à la place de la vôtre. Le haut du
  tiroir des dossiers le rappelle (« Boîte partagée : info@… ») ; **Ma boîte** vous y ramène.
- **On y travaille comme chez soi** : lire, classer, marquer. Ce qu'on y supprime va à *sa* corbeille (à la
  vôtre si elle n'en a pas) ; ce qu'on y archive, à *ses* archives — sans dossier d'archives, Harfang le dit
  plutôt que de sortir le message de la boîte commune.
- **Écrire en son nom** : l'adresse de la boîte s'ajoute au choix « De », et la copie de ce qui part va à ses
  éléments envoyés. Si le serveur d'envoi ne vous permet pas d'écrire de cette adresse, le message ne part
  pas et Harfang le dit.
- **Ce qui reste à vous** : votre carnet, votre agenda, vos règles, votre réponse d'absence et ce que
  l'appareil garde hors ligne. Depuis une boîte ouverte à la place de la vôtre, **Contacts** et **Agenda**
  vous ramènent d'abord chez vous ; un événement noté depuis un de ses messages va à votre agenda.

## Plusieurs comptes de courriel

Si votre Harfang a été installé avec ses propres comptes, vous vous connectez à Harfang lui-même, puis vous
y rattachez vos comptes de courriel — autant que vous voulez.

![Deux comptes de courriel dans la barre de comptes](../images/fr/comptes.jpg)

- **En ajouter un** : la pastille « + », ou **Paramètres → Comptes de courriel**. Choisissez le fournisseur,
  donnez au compte un **titre** et une **couleur de pastille**, puis saisissez son adresse et son mot de
  passe. Gmail et iCloud demandent un mot de passe d'application plutôt que votre mot de passe habituel.
  Les champs facultatifs « Contacts (CardDAV) » et « Agenda (CalDAV) » attendent l'adresse d'un serveur
  (iCloud, Nextcloud…) ; Gmail n'en a pas. L'adresse d'un agenda publié (`.ics`, Google Agenda compris)
  collée là devient un agenda abonné. Les réglages d'un compte Gmail offrent plutôt **Ajouter mon Google
  Agenda**, qui s'abonne à son adresse secrète.
  Outlook.com, Hotmail et Microsoft 365 vous envoient vous identifier chez Microsoft, si votre administrateur
  l'a prévu ; de même « Gmail (connexion Google) », qui peut aussi relier votre agenda et vos contacts Google,
  modifiables. Si le fournisseur ne laisse plus entrer Harfang, **Se reconnecter** suffit : le compte et ses
  réglages restent.

  ![L'ajout d'un compte de courriel](../images/fr/ajout-compte.jpg)
- **Passer de l'un à l'autre** : une pastille par compte, au-dessus de la liste, avec son titre et son
  nombre de non-lus. Un clic ouvre ce compte ; celui qui est ouvert est rappelé en haut du tiroir des dossiers. Leur
  ordre se change dans **Paramètres → Comptes de courriel**, en glissant un compte ou avec les flèches. Si un
  compte ne peut pas s'ouvrir, Harfang dit pourquoi et revient à celui que vous lisiez. Pendant l'ouverture
  d'un compte lent, vous pouvez en choisir un autre sans attendre.
- **Écrire depuis un autre compte** : dans un nouveau message, la ligne « De » liste vos comptes ; ce que
  vous avez déjà saisi suit, pièces jointes et images comprises. Le brouillon du premier compte n'est retiré
  qu'une fois le message enregistré dans l'autre. Si le compte choisi est en panne, le message reste où il
  était.
- **Toutes les boîtes** : la première pastille rassemble les arrivées récentes de tous les comptes, et
  recherche dans tous à la fois, avec les mêmes opérateurs que dans une boîte (`de:`, `objet:`, `avant:`…).
  Au survol d'un message : lu / non lu, archiver, supprimer, avec « Annuler » ; l'action vaut pour toute la
  conversation. Un clic ouvre le message dans son compte. Chaque compte s'affiche dès qu'il répond, et la vue se
  tient à jour seule.

  ![Toutes les boîtes](../images/fr/toutes-les-boites.jpg)
- **D'un compte à l'autre** : « Déplacer » → « Vers un autre compte… », ou glissez des messages sur la pastille d'un compte.
  Choisissez le compte, le dossier, puis déplacer ou copier. Chaque message garde sa date, son état lu et ses marques. Déplacé,
  l'original va à la corbeille de son compte, une fois seulement qu'il est arrivé ; « Annuler » défait tout. Plusieurs milliers de
  messages passent d'un coup, avec une ligne qui dit où on en est et un bouton pour arrêter. (Déménager toute une boîte se fait
  dossier par dossier, ou par [exportation et importation](#trier-et-organiser).)

  ![Vers un autre compte](../images/fr/passage.jpg)
- **Notifications quand Harfang est fermé** : dans **Paramètres → Comptes de courriel → Régler**, cochez « Me
  prévenir des nouveaux courriels de ce compte quand Harfang est fermé » pour les comptes voulus, puis
  activez les notifications dans **Paramètres → Notifications** sur chaque appareil. Cela vaut aussi pour Gmail.
- **Validation en deux étapes** : dans **Paramètres → Profil et sécurité**, vous pouvez exiger à chaque connexion
  un code à 6 chiffres donné par une application d'authentification. Lisez avec cette application le code QR
  que Harfang affiche, et conservez les codes de secours qu'il vous remet.
- **Changer un titre, une couleur ou un mot de passe** : **Paramètres → Comptes de courriel → Régler**.
- **Votre mot de passe Harfang** se change dans **Paramètres → Profil et sécurité**. Il protège aussi les mots de
  passe de vos comptes de courriel : s'il est un jour réinitialisé par l'administrateur, vous devrez les
  saisir de nouveau.

Un filet à la couleur du compte court sous la barre du haut : on sait toujours dans quel compte on est. Les
signatures et les dossiers favoris sont propres à chaque compte : un nouveau message prend la signature du
compte d'où il part. Sur téléphone, les pastilles sont en
haut du tiroir des dossiers.

<img src="../images/fr/telephone-comptes.jpg" alt="Les comptes sur téléphone" width="300">

## Sur téléphone

Harfang s'adapte à l'écran : la liste occupe toute la largeur, et un message s'ouvre en plein écran avec la
barre d'actions en bas. Les modules (Courriel, Contacts, Agenda, Tâches) sont dans une barre en bas de l'écran, sous le
pouce ; les onglets des dossiers défilent au-dessus de la liste, et le bouton ☰, en haut à gauche, ouvre le tiroir de tous
les dossiers.

<img src="../images/fr/telephone-liste.jpg" alt="La liste sur téléphone" width="300"> <img src="../images/fr/telephone-message.jpg" alt="Un message sur téléphone" width="300">

| Geste | Effet |
|---|---|
| Toucher un message | L'ouvre |
| Toucher l'avatar | Le sélectionne |
| Appui long | Ouvre le menu du message |
| Balayer vers la droite | Archive (à choisir) |
| Balayer vers la gauche | Supprime (à choisir) |
| Tirer la liste vers le bas | Actualise |

**Ce que fait un balayage** se choisit pour chaque sens, dans **Paramètres → Liste des messages** : archiver, supprimer, marquer
comme lu ou non lu, l'indicateur, déplacer, reporter, à faire, épingler, indésirable, ou rien. Sous la ligne qui glisse paraît
l'action, à sa couleur ; passé le seuil, son icône grossit, et lâcher la fait. Chaque action reste aussi dans le menu de la
ligne (appui long). Dans « Toutes les boîtes », un balayage archive, supprime ou marque lu ou non lu ; les autres choix n'y
font rien.

<img src="../images/fr/balayage.jpg" alt="Un balayage vers la droite : sous la ligne, l'action choisie, à sa couleur" width="300">

Le **bouton Retour** du téléphone, ou le geste, referme ce qui est ouvert, du plus récent au plus ancien : une réponse (elle
est gardée dans les brouillons), le message, une recherche, un dossier, le menu. Une fois tout refermé, il quitte Harfang.

**Sans réseau** : voir [Hors ligne](#hors-ligne). C'est surtout utile au téléphone.

**L'installer comme une application** : sur iPhone, dans Safari, bouton Partager → *Sur l'écran d'accueil*.
Sur Android, menu du navigateur → *Installer l'application*.

**Partager vers Harfang** (Android, une fois installé) : une photo, un fichier, un lien ou un texte partagé depuis une autre
application ouvre un nouveau message qui le contient.

## Clés d'accès (Face ID, Touch ID)

Sur un appareil où vous l'activez, Harfang s'ouvre sans mot de passe : votre visage, votre empreinte ou le code de
l'appareil suffisent — Face ID ou Touch ID sur iPhone, iPad et Mac, Windows Hello, l'empreinte d'un téléphone Android, une clé
de sécurité. Le mot de passe reste toujours possible.

- **L'activer** : **Paramètres → Compte** (avec les comptes locaux : **Profil et sécurité**) → **Activer sur cet appareil**.
  Certains navigateurs, dont Safari, demandent une seconde fois : **Confirmer avec Face ID ou Touch ID**.
- **Entrer** : à l'écran de connexion, **Se connecter avec Face ID ou Touch ID** (le nom suit l'appareil). Sur un appareil
  qui ne s'en est encore jamais servi ici — votre clé vient d'un trousseau partagé entre vos appareils, par exemple —, le lien
  **Utiliser une clé d'accès** fait de même.
- **Ce que Harfang garde** : la partie publique de la clé, et ce qu'elle ouvre (votre adresse et votre mot de passe de
  courriel ; avec les comptes locaux, votre clé de chiffrement) chiffré par un secret que seul votre appareil sait refaire. Ni
  votre visage ni votre empreinte ne quittent l'appareil, et une copie des données de Harfang ne permet pas d'entrer.
- **Avec les comptes locaux, elle vaut les deux étapes** : la validation en deux étapes n'est pas redemandée, puisque la clé
  demande à la fois l'appareil et votre visage, votre empreinte ou son code.
- **La liste** dit quand chaque clé a servi. **Retirer** en ôte une : un téléphone perdu se retire ainsi depuis un autre
  appareil.
- **Votre mot de passe de courriel a changé** : la clé ne peut plus entrer, et Harfang le dit. Connectez-vous avec le nouveau
  mot de passe ; **Activer sur cet appareil** remet alors la clé à jour.
- **Ce qu'il faut** : Harfang ouvert à une adresse par nom, en HTTPS (pas une adresse IP), et un appareil qui donne à Harfang
  le secret de la clé : iOS 18, iPadOS 18 ou macOS 15 au moins pour Face ID et Touch ID ; ailleurs, un navigateur récent.
  Sinon, Harfang le dit, et le mot de passe continue de servir.

## Appareils connectés

**Paramètres → Compte** (avec les comptes locaux : **Profil et sécurité**) → **Appareils connectés** : les appareils et
navigateurs où Harfang est ouvert à votre nom — « iPhone · Safari », « Mac · Chrome » —, avec le moment où chacun s'est
connecté et sa dernière activité. Celui que vous tenez est marqué **cet appareil**.

- **Déconnecter** ferme Harfang sur un autre appareil : un téléphone perdu, un ordinateur prêté. Il faudra s'y reconnecter
  pour l'ouvrir de nouveau ; avec les comptes locaux, il ne reçoit plus de notifications.
- **Déconnecter mes autres appareils** les ferme tous, sauf celui-ci, même ceux qui ne sont pas dans la liste (ouverts avant
  qu'elle existe, par exemple).
- **M'avertir quand mon compte s'ouvre sur un nouvel appareil** (en tête de la liste, activé d'office) : quand Harfang s'ouvre à
  votre nom sur un appareil ou dans un navigateur où vous n'étiez jamais entré, un message arrive dans votre boîte de réception
  (l'appareil, l'heure, et l'adresse IP d'où venait la connexion), que vos notifications de nouveaux courriels annoncent ; avec
  les comptes locaux, vos autres appareils reçoivent aussi une notification. Si ce n'était pas vous : déconnectez cet appareil,
  puis changez votre mot de passe. Rien n'est envoyé la toute première fois que vous entrez.
- Harfang ne garde de chacun ni l'adresse IP ni l'endroit : le genre d'appareil et de navigateur, et deux dates. (L'avis d'une
  nouvelle connexion donne l'adresse IP, mais Harfang ne la garde pas.)

## Hors ligne

Sans réseau, un bandeau le dit, les messages déjà lus se relisent, et ce que vous écrivez est gardé. Ce qui n'a pas pu se faire
reprend son aspect d'avant ; le réseau revenu, tout se remet à jour de lui-même. Ouvert sans réseau, ou pendant que son serveur
redémarre, Harfang attend et s'ouvre dès que possible.

Pour aller plus loin, **Paramètres → Hors ligne** propose de garder des messages sur cet appareil : « Les messages », ou « Messages et
pièces jointes ». Harfang s'ouvre alors même sans réseau — dans l'avion, dans le métro — avec vos derniers messages. Et quand le
serveur tarde à répondre (après une mise à jour, sur un réseau lent), il s'ouvre aussitôt sur ce que garde l'appareil ;
« Ce que garde cet appareil ; mise à jour… » s'affiche au-dessus de la liste le temps que la réponse du serveur prenne sa place.

![Hors ligne : les messages gardés sur l'appareil, et un message qui attend le réseau](../images/fr/hors-ligne.jpg)

- **Ce qui est gardé** : les 200 derniers messages de la boîte de réception et leurs conversations, les plus récents des
  brouillons, des envoyés, des archives, de vos favoris et du dossier ouvert, ce qui est à faire, et les messages que vous venez de
  lire ; pour vos autres comptes, leur boîte de réception. Les images des messages, et si vous le voulez leurs pièces jointes
  (jusqu'à 4 Mo chacune). Harfang le tient à jour tant qu'il est ouvert ; la section dit combien de messages, quelle place, et de
  quand.
- **Sans réseau**, on lit, on cherche parmi ce qui est gardé, on range, on marque, on supprime, et on écrit. Un message envoyé
  attend sur l'appareil et part au retour du réseau, **Harfang ouvert** ; un brouillon fermé rejoint les autres. « En attente du
  réseau », au-dessus de la liste et dans le menu du compte, montre ce qui attend : on le reprend ou on le supprime. Ce que vous
  avez rangé se fait sur le serveur au retour.
- **Une seule fois** : si le réseau lâche au milieu d'un envoi, Harfang vérifie au retour avant de recommencer. Un message ne part
  pas deux fois.
- Ce qui vise tout un dossier (tout marquer comme lu, vider), l'agenda, les contacts et les images externes demandent le réseau.
- **Votre vie privée** : ces messages sont gardés par le navigateur, sur cet appareil, sans chiffrement propre à Harfang.
  Choisissez-le sur un appareil qui est à vous, protégé par un code. Se déconnecter efface tout ; une session terminée efface
  les messages (ce qui attendait de partir reste pour votre retour). Sans nouvelles du serveur pendant trente jours, les messages
  gardés sont effacés. « Tout effacer » vide l'appareil sans attendre.
- Il faut une adresse `https`, et s'être connecté en cochant « Rester connecté sur cet appareil » : c'est dire que l'appareil est à
  vous. Une connexion sans elle efface ce qui était gardé, une fois parti ce qui attendait. L'administrateur peut ne pas offrir ce
  mode (voir [`OFFLINE`](administration.md#configuration)).

## Notifications

Dans **Paramètres → Notifications**, activez « Notifications de nouveaux courriels ». Vous êtes alors averti même
quand Harfang est fermé, si l'appareil le permet.

Sur iPhone et iPad, il faut d'abord installer Harfang sur l'écran d'accueil, puis activer le réglage depuis
cette icône. La ligne d'état sous l'interrupteur indique où en est l'abonnement, et « Afficher un essai »
vérifie que l'appareil sait afficher une notification.

![Les notifications dans les réglages](../images/fr/reglages-notifications.jpg)

Une notification dit qui écrit et, si vous avez plusieurs comptes, lequel a reçu le message, entre parenthèses :
**Léa Fortin (Travail)**. Ce qu'elle montre d'autre se choisit avec **Ce qu'elles montrent**, sur chaque appareil ; un exemple
change sous vos yeux.

| Choix | Ce qui paraît |
|---|---|
| Objet et message | L'objet, puis jusqu'à six cents caractères du message |
| Objet et début du message | L'objet, puis les premiers mots du message |
| Objet | L'objet (c'est le réglage de départ) |
| Expéditeur seulement | « Nouveau courriel » |
| Aucun détail | « Nouveau courriel », sans même l'expéditeur |

Ce que vous choisissez peut se lire sur l'écran verrouillé. Avec les comptes locaux, ce qui ne doit pas être montré
n'est pas envoyé à l'appareil.

- **Un clic ouvre le message** lui-même, dans son compte.
- **Un code à usage unique** se lit en premier (« Code : 482913 »), dès que la notification montre l'objet ; jamais avec
  « Expéditeur seulement » ni « Aucun détail ».
- **Des boutons**, sur Android et sur ordinateur : **Archiver** et **Marquer comme lu**, sans ouvrir Harfang ; **Copier le code** à la
  place d'« Archiver » quand le message en donne un (Harfang se met au premier plan et le copie) ; **Rejoindre**, sur le rappel d'une
  réunion en ligne. (Safari et les iPhone n'en montrent pas.) Harfang ouvert, l'arrivée d'un code s'annonce dans la page, avec
  **Copier le code**.
- **Un message, une notification.** S'il en arrive plus de cinq à la fois, les derniers sont montrés, et une ligne dit combien
  il y en a d'autres. Celle d'un message lu s'en va, ici ou à la prochaine arrivée.
- **Nombre de non lus sur l'icône** : sur l'icône de Harfang, une fois installé. Il se désactive au même endroit.
- **Heures calmes** : aucune notification de courriel pendant ces heures, sur cet appareil. Les rappels, eux, arrivent.
- **De qui** : tout le monde, vos contacts et les personnes à qui vous avez écrit, ou seulement certaines adresses (ou tout un
  domaine : `@exemple.com`).
- **Dossiers annoncés** : d'ordinaire la boîte de réception ; vous pouvez en ajouter, ou la retirer. (Avec un serveur IMAP, Harfang
  fermé, les autres dossiers sont regardés toutes les trois minutes.)
- **Rappels d'agenda** : ceux que l'événement demande (jusqu'à un mois d'avance), ou un délai que vous choisissez pour les autres ;
  ceux des [tâches](#tâches), d'après leur fiche. Ils paraissent pendant que Harfang est ouvert ; Harfang fermé, pour les comptes à
  l'écoute (comptes locaux). Un rappel que vous fermez ne revient pas. Trois avis se voient à la fois : s'il en vient plus, les
  autres attendent qu'on en ferme un. « Jamais » coupe aussi ceux des tâches.
- **Sur iPhone et iPad**, le système ajoute de lui-même « from » et le nom de l'icône sous le titre. Aucun site ne peut
  l'enlever ; ce nom se choisit en ajoutant Harfang à l'écran d'accueil (« Courriel », par exemple).

### Le résumé du matin

Avec des comptes locaux, **Paramètres → Notifications → Résumé du matin** choisit une heure (de 6 h à 10 h) : chaque jour à
cette heure, une seule notification dit ce qui vous attend — les événements du jour (les premiers avec leur heure), les
tâches dues ou en retard, les messages « À faire », les relances sans réponse et le nombre de non-lus. Un toucher ouvre
**Ma journée**. Elle arrive sur les appareils abonnés aux notifications, pour les comptes à l'écoute (« Me prévenir des
nouveaux courriels de ce compte quand Harfang est fermé »), même pendant les heures calmes : c'est vous qui avez choisi
l'heure. Un appareil réglé pour ne montrer que l'expéditeur, ou rien, ne reçoit que des nombres.

## Home Assistant

Avec des comptes locaux, **Paramètres → Home Assistant** permet à [Home Assistant](https://www.home-assistant.io) d'afficher
vos courriels non lus, les événements et les tâches du jour, ou de réagir quand un courriel arrive de quelqu'un que vous
suivez — un avis de colis, une facture.

**Avec l'intégration Harfang** (le plus simple, sans YAML) :

1. Dans Home Assistant, **Paramètres → Marketplace**, menu **⋮ → Dépôts personnalisés** : ajoutez
   `https://github.com/gharl77/harfang-homeassistant`, type **Intégration**. Téléchargez **Harfang**, puis redémarrez Home
   Assistant.
2. Dans Harfang, cliquez sur **Créer un jeton** et copiez-le.
3. Dans Home Assistant, **Paramètres → Appareils et services → Ajouter une intégration → Harfang** : collez l'adresse de
   Harfang et le jeton. Ils sont vérifiés avant d'être gardés ; si le jeton est remplacé plus tard, Home Assistant demande
   le nouveau.

**Adresse de Harfang pour Home Assistant** : d'ordinaire, celle de la page suffit (laissez vide). Si Home Assistant ne la
joint pas — son journal dit « Cannot connect to host », par exemple quand le nom mène à une adresse Tailscale —, mettez
l'adresse de Harfang sur votre réseau local, avec son port : `http://192.0.2.20:8780`.

**Ou par un fichier YAML**, sans l'intégration :

1. **Où coller la configuration** : `configuration.yaml`, ou, s'il contient déjà `rest: !include rest.yaml`, ce fichier
   `rest.yaml` (la configuration n'a alors pas de ligne `rest:`, et commence tout à gauche par `- resource:`).
2. Cliquez sur **Créer un jeton**. Il n'est montré qu'une fois : copiez-le, ou copiez directement **la configuration**
   (sans jeton, **Voir la configuration** la montre avec une place à remplir).
3. Collez-la dans Home Assistant, vérifiez-la (**Outils de développement → YAML → Vérifier la configuration**), puis
   redémarrez-le. Les capteurs « Harfang » paraissent dans les entités. Elle ressemble à ceci :

```yaml
rest:
  - resource: https://harfang.example.com/api/maison
    headers:
      Authorization: "Bearer hf_…"
    scan_interval: 60
    timeout: 30
    sensor:
      - name: "Harfang non lus"
        value_template: "{{ value_json.unread }}"
        json_attributes: [accounts, followed_unread, latest, followed_latest, events_today, next_event, tasks_due, tasks_late, todos_due, nudges, updated]
```

Ce jeton ne permet que de lire ces nombres, rien d'autre ; **Remplacer le jeton** en crée un nouveau (l'ancien cesse
aussitôt de valoir), **Retirer le jeton** coupe l'accès. D'ordinaire, Home Assistant ne reçoit que des nombres ;
**Montrer qui écrit, les objets et les titres** ajoute l'expéditeur et l'objet du dernier non-lu, et le titre du prochain
événement. Dans **Expéditeurs suivis**, une adresse ou un domaine par ligne (`postescanada.ca`) : leurs non-lus sont comptés à
part (`followed_unread`), parmi les quarante derniers non-lus de chaque boîte de réception — de quoi lancer une automatisation
quand le nombre augmente. Seuls les comptes à l'écoute comptent.

## Paramètres

Le bouton **Paramètres** (la roue dentée) est en haut à droite (sur téléphone : dans le menu du compte).

![Les paramètres](../images/fr/reglages.jpg)

Les sections sont regroupées par sujet, à gauche ; celles que votre serveur de courriel ne peut pas servir ne sont pas
affichées. Au clavier, les flèches passent d'une section à l'autre.

- **Rechercher un réglage**, en haut de la liste, cherche dans toutes les sections : le nom d'un réglage, son aide et ses
  choix, sans se soucier des accents (« accuse » trouve les accusés de lecture). `Entrée` ouvre le premier résultat : sa
  section s'ouvre, et le réglage s'éclaire un instant. `Échap` vide la recherche.
- **Tout s'applique aussitôt** et s'enregistre de lui-même : l'en-tête dit « Enregistrement… », puis « Enregistré ». Sans
  réseau, il dit « En attente du réseau » : vos réglages sont gardés sur l'appareil, et partent au serveur à son retour. Les
  choix à deux états sont des interrupteurs.
- **« Cet appareil seulement »** marque les réglages qui restent sur l'appareil où vous les faites (style, densité, langue,
  raccourcis, taille du texte…) ; les autres vous suivent d'un appareil à l'autre.
- Ce qui a son propre bouton **Enregistrer** (votre nom, votre mot de passe, la réponse automatique, l'identité d'envoi)
  attend ce bouton : changer de section ou fermer la fenêtre avant demande d'abord « Abandonner vos changements ? ».
- Les **listes** qui peuvent s'allonger (images toujours permises, expéditeurs bloqués, approuvés ou sans avertissement,
  conversations ignorées, traduction jamais proposée) se replient au-delà de cinq derrière un bouton qui dit combien elles
  comptent, par exemple « 23 adresses et domaines » : la fenêtre ne s'allonge pas d'autant. Dépliée, une liste offre
  « Chercher dans la liste » (`Échap` vide la recherche). L'ajout se fait au-dessus, liste repliée ou non, et un mot le
  confirme quand elle est repliée.
- La **langue** change au rechargement de la page : une fois choisie, **Recharger maintenant** l'applique, quand vous voulez.
- Sur un **téléphone**, les paramètres prennent tout l'écran : la liste des sections, puis la section choisie, avec
  « ‹ Paramètres » pour revenir (le bouton Retour et `Échap` y reviennent aussi).

| Groupe | Section | Contenu |
|---|---|---|
| Affichage | Apparence | Style (BD nocturne, ligne claire ou selon le système), disposition (la planche, le fil, le kiosque), densité, langue, raccourcis |
| | Accessibilité | Taille du texte (jusqu'à 200 %), police plus lisible ou pour la dyslexie, mouvement réduit, contraste élevé, annonces du lecteur d'écran |
| | Liste des messages | Aperçu du texte, avatars, regroupement par conversation, tri, actions rapides au survol, ce que fait un balayage vers la droite ou vers la gauche, étapes rapides |
| | Lecture | Volet de lecture, ordre dans une conversation, marquer comme lu, images externes et images toujours permises, accusés de lecture, texte cité replié, liens ouverts sans paramètres de suivi, traduction proposée, assistant, logos des expéditeurs vérifiés, nouveaux expéditeurs triés d'abord, expéditeurs sans avertissement, conversations ignorées |
| Courriel | Rédaction | Police, annulation de l'envoi, bouton « Envoyer et archiver », pièces jointes oubliées, répondre à tous par défaut, adresses des autres sites, signature, modèles et leurs champs, fichiers envoyés en lien |
| | Notifications | Notifications de nouveaux courriels sur cet appareil, ce qu'elles montrent, heures calmes, personnes et dossiers, nombre de non lus sur l'icône, rappels d'agenda et de tâches, et état de l'abonnement |
| | Hors ligne | Garder des messages, et leurs pièces jointes, sur cet appareil pour s'ouvrir sans réseau ; ce qui attend le réseau |
| | Catégories | Nom de chaque couleur (pas chez Outlook.com ni Exchange, qui ne gardent ni étiquettes, ni épingles, ni reports) |
| | Indésirables | Expéditeurs bloqués et approuvés |
| | Règles | Classement automatique, aussi sur ce qui est déjà reçu |
| | Compte | Espace utilisé et « Faire de la place », réponse automatique d'absence ; avec un serveur IMAP, votre nom affiché et votre adresse d'envoi ; les clés d'accès (Face ID, Touch ID) ; les appareils connectés et l'avis de nouvelle connexion |
| Harfang | Comptes de courriel | Avec les comptes locaux : vos comptes de courriel, leur titre, leur couleur et leur ordre |
| | Profil et sécurité | Votre nom, votre mot de passe Harfang, la validation en deux étapes, les clés d'accès (Face ID, Touch ID), les appareils connectés, leur déconnexion et l'avis de nouvelle connexion |
| | Administration | Administrateurs seulement : personnes, invitations, serveurs permis, sauvegardes, journal des connexions |
| | À propos | La version de Harfang (et l'avis quand une nouvelle est publiée), le mode de fonctionnement, le compte ouvert et ce qu'il offre, les liens vers l'aide, le mode débogage |

![La signature et sa barre de mise en forme](../images/fr/reglages-redaction.jpg)

Une **signature** peut contenir une image (un logo, une photo) : collez-la, glissez-la, ou choisissez-la avec le
bouton « Insérer une image ». Harfang l'allège ; elle vous suit d'un appareil à l'autre, et part comme une vraie
pièce du message, que tous les logiciels de courriel affichent. Une image copiée d'un site reste un lien vers ce
site. Signatures et modèles ont ensemble une place limitée (quelques images) : Harfang le dit quand elle est pleine.

La section **À propos** indique la version installée. Son bouton **Copier ces informations** prépare ce
qu'il faut joindre à un signalement de problème : version, mode, type de compte et navigateur — jamais
d'adresse ni de nom.

**Quoi de neuf.** Après une mise à jour de Harfang, une notification **Du nouveau dans Harfang** paraît une fois ; **Voir**
montre les nouveautés en mots simples — seulement celles qui vous concernent (les onglets de Gmail pour un compte Gmail, ce
qui touche l'administration pour l'administrateur) —, chacune avec un bouton **Essayer** qui y mène. Vous ne la voyez qu'une
fois, sur un appareil ou un autre. Le bouton **Quoi de neuf** de la section À propos les remontre quand vous voulez.

![La section À propos](../images/fr/a-propos.jpg)

**Adresses des autres sites** (Paramètres → Rédaction, là où le navigateur le permet) : cliquer une adresse de courriel ailleurs sur le
Web ouvre alors un nouveau message dans Harfang.

Vos signatures, modèles, favoris, catégories, préférences de lecture, étapes rapides, recherches enregistrées et conversations
ignorées vous suivent d'un appareil à l'autre, de même que vos réglages d'accessibilité : ce que vous changez sur l'un s'ajoute à ce que vous avez
changé sur l'autre. La largeur des volets, le style, la disposition, la taille du texte et les notifications restent propres à chaque appareil.

**Se déconnecter** arrête les notifications de cet appareil et n'y laisse rien de personnel : ni signature, ni
modèle, ni adresse apprise, ni pièce jointe, ni message gardé pour le hors ligne. Sans réseau, la session se ferme sur le serveur
dès son retour ; d'ici là, cet appareil n'ouvre plus rien. Si c'est vous qui revenez, les notifications reprennent. Une autre
personne qui se connecte sur le même navigateur n'hérite de rien.

Le style « Ligne claire » est le pendant clair du style par défaut :

![Le style Ligne claire](../images/fr/ligne-claire.jpg)

Les deux autres dispositions, à choisir dans **Apparence → Disposition** : le fil, une colonne de bulles, et le kiosque, un mur
de cartes.

![La disposition « le fil »](../images/fr/disposition-fil.jpg)

![La disposition « le kiosque »](../images/fr/disposition-kiosque.jpg)

## Accessibilité

Dans **Paramètres → Accessibilité** :

- **Taille du texte**, de 100 à 200 % : toute l'interface grandit, icônes et messages compris, comme avec le zoom du
  navigateur. Une fenêtre devenue trop étroite prend la disposition du téléphone ; sur un téléphone, la taille s'arrête là où
  tout tient encore (vers 120 % sur un écran de 390 points). Ce réglage est propre à chaque appareil.
- **Police de l'interface** : celle du style (le lettrage de bande dessinée), une plus lisible (celle de l'appareil), ou une
  pour la dyslexie : OpenDyslexic si elle est installée sur l'appareil, sinon Comic Neue, avec plus d'espace entre les
  lettres, les mots et les lignes, sans capitales ni italiques imposées. Les courriels reçus gardent leur police.
- **Mouvement réduit** : plus d'animations ni de transitions. Harfang suit déjà ce que demande le système.
- **Contraste élevé** : texte secondaire et bordures plus francs, contour du focus plus épais, liens soulignés ; de même
  quand le système demande plus de contraste.
- **Lecteur d'écran** : un message qui arrive dans la liste ouverte est annoncé (« Nouveau message de… »), comme le nombre de
  résultats d'une recherche, sans rien montrer à l'écran. On peut le couper.

Chaque bouton, champ, menu et fenêtre porte un nom que lit un lecteur d'écran (VoiceOver, NVDA, TalkBack), et tout se fait au
clavier (voir [Raccourcis clavier](#raccourcis-clavier)).

## Raccourcis clavier

| Touche | Action |
|---|---|
| `J` ou `↓`, `K` ou `↑` | Message suivant, précédent |
| `N` | Nouveau message |
| `R`, `A`, `F` | Répondre, répondre à tous, transférer |
| `E` | Archiver |
| `Suppr` | Supprimer |
| `V` | Déplacer |
| `U` | Lu / non lu |
| `S` | Indicateur |
| `T` | À faire |
| `X` | Sélectionner |
| `D` | Ma journée |
| `/` | Rechercher |
| `Ctrl` + `K` (`⌘` + `K` sur Mac) | Palette de commandes |
| `Ctrl` + `Maj` + `1` à `9` | Étapes rapides |
| `Ctrl` + `Entrée` | Envoyer |
| `Ctrl` + `Maj` + `Entrée` | Envoyer et archiver (en réponse) |
| `F7` | Dans la rédaction, avec un correcteur : la faute suivante |
| `Échap` | Fermer ou annuler |
| `?` | Afficher cette liste |

Les raccourcis à une seule touche se désactivent dans **Paramètres → Apparence**.

**Palette de commandes** (`Ctrl` + `K`, ou `⌘` + `K` sur Mac) : tapez quelques lettres de ce que vous voulez faire, puis
`Entrée`. Un dossier où aller, une action sur le message ouvert (« archiver », « déplacer vers projets »), une étape rapide, une
recherche enregistrée, une section des réglages, un style… Les accents et les majuscules ne comptent pas, et les flèches
choisissent. Si rien ne correspond, la palette propose de chercher ce texte dans le courrier. Dans le texte d'un message,
`Ctrl` + `K` insère plutôt un lien.

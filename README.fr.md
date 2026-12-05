# Harfang

[![Image Docker](https://github.com/gharl77/harfang/actions/workflows/docker.yml/badge.svg)](https://github.com/gharl77/harfang/actions/workflows/docker.yml)
![Version](https://img.shields.io/badge/version-2026.12.11-blue)
![Licence](https://img.shields.io/badge/licence-MIT-green)
![Plateformes](https://img.shields.io/badge/plateformes-linux%2Famd64%20%7C%20linux%2Farm64-lightgrey)

*[English](README.md)*

Harfang est un webmail auto-hébergé pour votre propre serveur de courriel : tout serveur **JMAP**
([Stalwart](https://stalw.art), Fastmail, Cyrus…) ou tout serveur **IMAP/SMTP** (Dovecot, mailcow, Gmail,
iCloud…). Il fonctionne comme les logiciels de courriel que vous connaissez — dossiers, liste des messages,
volet de lecture — dans un seul petit conteneur, sans base de données.

![La boîte de réception de Harfang](docs/images/fr/boite-de-reception.jpg)

**Documentation complète :** [guide d'utilisation](docs/fr/guide.md) ·
[guide d'administration](docs/fr/administration.md)

- **Lecture** : conversations regroupées, images externes bloquées sauf pour les gens que vous connaissez (et
  relayées par le serveur), aperçu des pièces jointes (même enfermées dans un winmail.dat), toutes les pièces jointes en
  un coup d'œil, réponse aux invitations, désabonnement en un clic, avertissement devant un lien trompeur ou un
  expéditeur douteux, codes à usage unique copiés d'un geste (aussi depuis la notification), liens ouverts sans leurs
  paramètres de suivi, cartes de réservation et de colis (vol, hôtel, restaurant…) à ajouter à l'agenda
- **Organisation** : supprimer, archiver, déplacer (menu ou glisser-déposer), indésirable, indicateur,
  épingler, catégories de couleur, dossiers favoris — sur un message, plusieurs ou tout un dossier, avec « Annuler » ;
  « À faire » avec échéance et rappel ; d'un compte à l'autre ; exporter et importer un dossier (`.mbox`) ; faire de la
  place (les plus gros messages, la corbeille à vider) ; si on le veut, les nouveaux expéditeurs attendent « À trier »
  qu'on les accepte ; partager un dossier ou un calendrier avec quelqu'un du même serveur ; faire le ménage (ranger
  tout ce qu'envoie un expéditeur, ou n'en garder que le dernier message ou ceux des derniers jours, maintenant et à l'avenir) ;
  les onglets de catégories de Gmail (Principale, Promotions…)
- **Rédaction** : répondre, répondre à tous, transférer, mise en forme, images dans le texte, pièces
  jointes, brouillons automatiques, signatures, modèles à champs (`{prénom}`, `{objet}`…), « @ » pour mentionner et
  ajouter quelqu'un, annulation de l'envoi ; lire un message pendant qu'on écrit ; réponse rapide sous la conversation ;
  rédaction dans sa propre fenêtre ; réactions d'un emoji, au format de Gmail ; « Envoyer et archiver » ; les gros fichiers
  envoyés en lien ; ses disponibilités, tirées de l'agenda ; plusieurs adresses d'envoi pour un compte IMAP (un alias
  de Gmail…)
- **Règles** : classement automatique à plusieurs conditions et actions, aussi sur ce qui est déjà reçu ; expéditeurs bloqués et
  approuvés ; sous-adresses (vous+boutique@) à donner aux sites ; réponse d'absence — par le serveur ou, s'il n'en offre pas,
  par Harfang
- **Suivi** : rappel si personne ne répond, report d'un message, page des infolettres pour s'en défaire
- **Recherche** : dossier courant ou partout, avec opérateurs (`de:` `à:` `objet:` `avant:` `après:`) ; ou dite en mots de tous
  les jours, avec l'assistant
- **Contacts** : le carnet d'adresses du serveur ou, s'il n'en a pas, celui que Harfang tient ; la fiche d'une personne d'un clic
- **Agenda** : mois, semaine et journée heure par heure, répétitions, invités, réunions en ligne, rappels ¹ ; ceux de tous vos
  comptes ensemble, agendas abonnés (`.ics`), anniversaires, glisser pour déplacer, un événement tiré d'un message ; ajouté
  en mots simples (« Dentiste mardi 14 h 30 », « Payer le loyer le 1er du mois »)
- **Tâches** : des choses à faire en dehors des courriels, par échéance, en plusieurs listes, montrées aussi dans l'agenda ; qui se
  répètent et préviennent à l'échéance ; tirées d'un message d'un clic ; celles de votre serveur d'agenda, que vos autres
  appareils voient, ou sinon une liste tenue par Harfang
- **En direct** : les nouveaux courriels arrivent sans recharger ; notifications même application fermée, qui
  montrent ce que vous voulez du message, quand vous voulez, de qui vous voulez ¹ ; chaque matin, à l'heure choisie, le résumé
  de votre journée
- **Ma journée** : à droite de la boîte de réception, les événements, les tâches et les « À faire » du jour ; un message
  glissé dessus devient un événement ou une tâche
- **Hors ligne** : rien de ce que vous écrivez n'est perdu, et tout reprend de soi-même ; au choix, l'appareil garde vos derniers
  messages : Harfang s'ouvre sans réseau — ou aussitôt quand le serveur tarde —, et ce que vous envoyez part au retour, une
  seule fois
- **Sur téléphone** : affichage plein écran, gestes (ce que fait un balayage, au choix), installation sur l'écran d'accueil
- **Accessibilité** : texte jusqu'à 200 %, police plus lisible ou pour la dyslexie, mouvement réduit, contraste élevé,
  annonces pour le lecteur d'écran
- **Traduction**, si on le veut : un message dans une autre langue se traduit d'un clic, par un LibreTranslate installé chez
  vous
- **Correcteur**, si on le veut : les fautes soulignées pendant qu'on écrit, avec quoi mettre à la place, par un
  LanguageTool installé chez vous ; un dictionnaire personnel
- **Assistant**, si on le veut : le résumé d'une longue conversation, un brouillon de réponse d'après ce qu'on veut dire, par un
  modèle de langue qui tourne chez vous (Ollama…) ou par Claude, d'Anthropic
- **Home Assistant** : vos non-lus, vos événements et vos tâches du jour, et les courriels de quelques expéditeurs suivis,
  par l'[intégration Harfang](https://github.com/gharl77/harfang-homeassistant) (sans YAML) et un jeton qui ne permet rien
  d'autre
- Des réglages qui vous suivent d'un appareil à l'autre ; « Quoi de neuf » après chaque mise à jour
- **Plusieurs comptes** : connexion locale facultative, avec autant de comptes de courriel par personne
  qu'on veut — chacun avec son titre et sa pastille de couleur — et un administrateur qui gère les personnes ;
  sauvegarde chaque nuit, copiée si on le veut sur un autre disque, un partage du réseau ou un serveur WebDAV (chiffrée au
  besoin) ; la vitesse qu'obtient chacun, mesurée ; les dossiers IMAP gardés en mémoire (chiffrée) d'un démarrage à
  l'autre : une mise à jour ne fait pas tout relire
- Interface bilingue (français / anglais), styles clair et sombre, raccourcis clavier

¹ Quand le serveur de courriel l'offre — Stalwart offre tout, ou, pour un serveur IMAP, quand on indique son agenda (CalDAV) ;
voir [ce qu'offre chaque mode](docs/fr/administration.md#serveurs-de-courriel).

## Mise en route

```yaml
services:
  harfang:
    image: ghcr.io/gharl77/harfang:latest
    container_name: harfang
    restart: unless-stopped
    stop_grace_period: 30s
    ports:
      - "8780:8080"
    environment:
      TZ: America/Toronto
      # Rien de plus : chaque personne se connecte à Harfang et y rattache ses comptes de courriel.
      # Ou un seul serveur pour tout le monde :
      # JMAP_URL: https://mail.example.com       # un serveur JMAP (Stalwart, Fastmail…)
      # IMAP_HOST: imap.example.com              # ou un serveur IMAP…
      # SMTP_HOST: smtp.example.com              # …et son serveur d'envoi
    volumes:
      - harfang-data:/data

volumes:
  harfang-data:
```

```bash
docker compose up -d
```

Ouvrez `http://<serveur>:8780`. Sans serveur indiqué, la première personne crée le compte administrateur,
puis ajoute ses comptes de courriel ; avec un serveur indiqué, connectez-vous avec l'adresse et le mot de
passe de votre compte de courriel (ou un mot de passe d'application si la double authentification est
activée). Pour construire l'image vous-même, voir le
[guide d'administration](docs/fr/administration.md#construire-limage-soi-même).

| Variable | Rôle |
|---|---|
| `JMAP_URL` | Adresse d'un serveur JMAP, celle qui répond à `/.well-known/jmap`. |
| `IMAP_HOST`, `SMTP_HOST` | Noms des serveurs IMAP et SMTP, à la place de `JMAP_URL`. Ports et sécurité sont [réglables](docs/fr/administration.md#configuration). |
| `LOG_LEVEL` | Détail du journal : `error`, `warn`, `info` (par défaut) ou `debug`. |
| `SESSION_SECRET` | Clé de chiffrement des sessions. Sinon, une clé est créée dans `/data/session.key`. |
| `MAIL_TLS_INSECURE=1` | Accepte un certificat auto-signé sur le serveur de courriel. Réseau local seulement. |

Exemples pour Stalwart, Fastmail, Dovecot, Gmail et iCloud, proxy inverse, mise à jour, journaux, sécurité et
dépannage sont décrits dans le
[guide d'administration](docs/fr/administration.md).

## La sécurité en bref

- Le mot de passe n'est jamais gardé dans le navigateur ni sur disque : il voyage dans un témoin chiffré,
  `HttpOnly`, `SameSite=Strict`.
- Entrer avec Face ID, Touch ID ou Windows Hello (clés d'accès), sur les appareils où on l'active : ni visage ni
  empreinte ne quittent l'appareil, et ce que la clé ouvre reste chiffré par un secret que seul l'appareil sait refaire.
- Les appareils connectés se voient dans les réglages (le genre d'appareil et de navigateur, sans adresse IP) : un
  téléphone perdu se déconnecte d'ailleurs. Un avis prévient quand le compte s'ouvre sur un nouvel appareil.
- Un gros fichier envoyé en lien s'ouvre par un lien de 192 bits tirés au hasard, qui expire (1, 7 ou 30 jours) ;
  `FILE_LINKS=off` s'en passe.
- Le contenu des courriels est affiché dans un cadre isolé, sans script ; tout chargement externe est
  bloqué tant que les images ne sont pas acceptées, et celles-ci passent alors par le serveur, qui ne laisse
  passer que de vraies images.
- Les pièces jointes ne sont jamais interprétées comme des pages de l'application.
- Le conteneur tourne sans privilège, avec un système de fichiers en lecture seule.

Voir [SECURITY.md](SECURITY.md) pour signaler une faille.

## Essayer sans serveur de courriel

```bash
npm run demo
```

Lance un faux serveur JMAP avec des messages d'exemple, puis Harfang sur `http://localhost:8780` (compte
`demo@exemple.test`, mot de passe `demo`). `npm test` exécute les contrôles de bout en bout sur ce même faux
serveur ; `npm run test:imap` exécute ceux du mode IMAP sur un Dovecot local (voir le guide d'administration).

## Versions

Les versions suivent le format `année.mois.numéro` ; voir le [journal des versions](CHANGELOG.md). La
branche `main` publie l'image `latest`, la branche `dev` l'image `test`, et chaque étiquette de version sa
propre image. L'image dit quand une nouvelle version est publiée : elle le demande à GitHub une fois par jour, sans
rien envoyer d'autre que sa version (`UPDATE_CHECK=off` s'en passe).

## Limites connues

Microsoft 365 et Outlook.com demandent une connexion chez le fournisseur (OAuth), offerte avec les comptes
locaux et pas encore essayée avec le vrai service de Microsoft. Hors ligne, ce que vous envoyez part au retour du réseau tant que
Harfang est ouvert : pas en arrière-plan. Déménager toute une boîte se fait dossier par dossier. Les règles passent par un script
Sieve nommé `harfang` ; s'il en existe un autre actif, Harfang demande avant de le remplacer.

## Licence

[MIT](LICENSE). Les polices embarquées (Bangers, Comic Neue) sont sous licence SIL Open Font License ; voir
`public/fonts/LICENCE.txt`.

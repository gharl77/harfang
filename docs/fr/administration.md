# Guide d'administration

*[English](../en/administration.md)*

Ce guide s'adresse à la personne qui installe et gère Harfang : installation, configuration, mise à jour,
journaux, sécurité et dépannage. Pour l'usage quotidien, voir le [guide d'utilisation](guide.md).

## Sommaire

- [Ce qu'il faut](#ce-quil-faut)
- [Installation](#installation)
- [Configuration](#configuration)
- [Serveurs de courriel](#serveurs-de-courriel)
- [Comptes locaux et plusieurs boîtes](#comptes-locaux-et-plusieurs-boîtes)
- [Derrière un proxy inverse](#derrière-un-proxy-inverse)
- [Première connexion](#première-connexion)
- [Mise à jour](#mise-à-jour)
- [Données et sauvegarde](#données-et-sauvegarde)
- [Journaux](#journaux)
- [Sécurité](#sécurité)
- [Dépannage](#dépannage)
- [Essayer sans serveur de courriel](#essayer-sans-serveur-de-courriel)

## Ce qu'il faut

- **Un serveur de courriel** joignable depuis le conteneur, au choix :
  - un serveur **JMAP** ([Stalwart](https://stalw.art), Fastmail, Cyrus…) — l'adresse qui répond à
    `/.well-known/jmap`, en général la même que celle de son interface web ;
  - un serveur **IMAP** pour lire et un serveur **SMTP** pour envoyer (Dovecot, mailcow, Mailu, Gmail,
    iCloud, la plupart des hébergeurs).

  JMAP donne l'expérience la plus complète ; voir [Serveurs de courriel](#serveurs-de-courriel) pour les
  différences.
- **Docker** (ou Portainer, Podman, etc.) sur une machine `amd64` ou `arm64`.
- **Une adresse en HTTPS** pour Harfang, si vous voulez les notifications et l'installation sur l'écran
  d'accueil d'un téléphone : les navigateurs réservent ces fonctions aux sites sécurisés.

Harfang ne contient ni base de données ni boîte de courriel : il affiche ce qui se trouve sur votre serveur
de courriel. Le supprimer ne supprime aucun courriel.

## Installation

### Avec Docker Compose

Créez un fichier `compose.yaml` :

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
      JMAP_URL: https://mail.example.com
    volumes:
      - harfang-data:/data
    read_only: true
    cap_drop: [ALL]
    security_opt:
      - no-new-privileges:true

volumes:
  harfang-data:
```

Choisissez comment Harfang atteint le courriel, en modifiant le bloc `environment` :

- **Comptes locaux** — retirez la ligne `JMAP_URL`. Chaque personne se connecte à Harfang et y rattache ses
  propres comptes de courriel ; c'est le mode à choisir pour plusieurs boîtes ou plusieurs fournisseurs. Voir
  [Comptes locaux](#comptes-locaux-et-plusieurs-boîtes).
- **Un serveur JMAP pour tout le monde** — gardez `JMAP_URL` et indiquez-y votre serveur.
- **Un serveur IMAP/SMTP pour tout le monde** — remplacez `JMAP_URL` par `IMAP_HOST` et `SMTP_HOST`
  (voir [Serveurs de courriel](#serveurs-de-courriel)).

Puis lancez :

```bash
docker compose up -d
```

Harfang répond alors sur `http://<serveur>:8780`.

### Avec Portainer

1. **Stacks → Add stack**, donnez-lui le nom `harfang`.
2. Collez le contenu de `compose.yaml` ci-dessus dans l'éditeur et indiquez l'adresse de votre serveur de
   courriel.
3. **Deploy the stack**.

### Images disponibles

| Étiquette | Contenu |
|---|---|
| `latest` | La dernière version publiée |
| `2026.12.18` | Une version précise (format `année.mois.numéro`) |
| `test` | La branche de développement, pour essayer avant une version |

### Construire l'image soi-même

Ce n'est pas nécessaire : l'image publiée est prête à l'emploi. Pour construire à partir du code, par exemple
pour essayer une modification :

```bash
git clone https://github.com/gharl77/harfang.git
```

```bash
cd harfang
```

```bash
docker build -t harfang:local .
```

Utilisez ensuite `image: harfang:local` dans votre `compose.yaml`. La construction part de `node:24-alpine`,
installe les trois bibliothèques de `package.json` — IMAP, envoi, et celle d'Anthropic pour l'assistant —, avec
ce dont elles dépendent, telles que les fixe `package-lock.json` (`npm ci --omit=dev --ignore-scripts` :
rien d'autre n'est téléchargé et aucun script d'installation ne s'exécute), puis copie `server.js`, `lib/` et
`public/`. La base de données utilise le SQLite intégré à Node : il n'y a rien à compiler. Node 24 ou plus
récent est requis.

Pour construire pour une autre famille de processeurs que celle de votre machine (un Raspberry Pi depuis un
PC, par exemple) :

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t harfang:local .
```

Sans Docker, Harfang fonctionne aussi directement avec Node 24 : `npm ci --omit=dev`, puis `node server.js`
avec les mêmes variables d'environnement et `DATA_DIR` pointant vers un dossier inscriptible.

## Configuration

Tout se règle par des variables d'environnement.

| Variable | Rôle | Valeur par défaut |
|---|---|---|
| `TZ` | Fuseau horaire du conteneur, pour l'heure des journaux et celle de la sauvegarde. | `Etc/UTC` |
| `LOG_LEVEL` | Détail du journal : `error`, `warn`, `info` ou `debug`. Voir [Journaux](#journaux). | `info` |
| `SESSION_SECRET` | Phrase secrète qui sert à chiffrer les sessions. Si elle est absente, une clé aléatoire est créée dans `/data/session.key`. | — |
| `MAIL_TLS_INSECURE` | `1` pour accepter un certificat auto-signé sur le serveur de courriel. À réserver à un réseau local de confiance. (`JMAP_TLS_INSECURE` reste accepté.) | — |
| `PORT` | Port d'écoute à l'intérieur du conteneur. | `8080` |
| `DATA_DIR` | Dossier des données à l'intérieur du conteneur. | `/data` |
| `UPDATE_CHECK` | `off` : ne pas demander à GitHub, une fois par jour, si une nouvelle version de Harfang est publiée. Rien d'autre n'est envoyé que la version en marche. La page le dit une fois par version, puis dans « À propos » ; avec les comptes locaux, aux administrateurs seulement. | `on` dans l'image Docker |
| `BACKUP` | `off` pour ne pas faire de sauvegarde chaque nuit (voir [Données et sauvegarde](#données-et-sauvegarde)). | — |
| `BACKUP_COPY` | Copier aussi chaque sauvegarde de la nuit ailleurs : le chemin d'un dossier monté dans le conteneur (un autre disque, un partage du réseau), ou l'adresse `https://` d'un dossier WebDAV (Nextcloud, un NAS…). Voir **Copie ailleurs** dans [Données et sauvegarde](#données-et-sauvegarde). Avec les comptes locaux, elle se règle aussi dans **Paramètres → Administration**. | — |
| `BACKUP_COPY_USER`, `BACKUP_COPY_PASSWORD` | Le nom et le mot de passe du dossier WebDAV de `BACKUP_COPY`. | — |
| `BACKUP_PASSPHRASE` | Une phrase de passe (12 caractères ou plus) qui chiffre les copies de `BACKUP_COPY`. Sans elle, elles ne s'ouvrent pas : gardez-la ailleurs. | — |
| `ADDRESS_BOOK` | `off` pour que Harfang ne tienne pas lui-même un carnet d'adresses quand le serveur de courriel n'en offre pas. | — |
| `TASKS` | `off` pour que Harfang ne s'occupe pas des [tâches](guide.md#tâches) : le module ne paraît alors que si le serveur JMAP les offre lui-même. Sinon, Harfang passe par le serveur d'agenda (CalDAV) s'il en garde, ou les garde lui-même. | — |
| `RULES` | `off` pour que Harfang n'applique pas lui-même les règles, les expéditeurs bloqués et approuvés et la réponse d'absence quand le serveur de courriel n'en offre pas. | — |
| `FEEDS` | `off` pour ne pas permettre de s'abonner à un agenda par son adresse (`.ics`). | — |
| `SETUP_CODE` | Le code d'installation demandé au premier lancement fait depuis Internet ([Comptes locaux](#comptes-locaux-et-plusieurs-boîtes)). Sans lui, Harfang en tire un au hasard et l'écrit au journal. | (au hasard) |
| `MAIL_PRIVATE` | `on` pour permettre à tous d'ajouter un serveur de courriel, de contacts ou d'agenda du réseau de la maison. | — |
| `HOME_ASSISTANT` | `off` pour ne pas permettre à Home Assistant de lire la journée des personnes ([Home Assistant](#home-assistant)). Comptes locaux seulement. | — |
| `FEEDS_PRIVATE` | `on` pour permettre de s'abonner à une adresse du réseau local (un serveur de la maison, par exemple). Par défaut, Harfang refuse d'aller chercher un agenda sur son propre réseau, redirections comprises : une adresse piégée ne doit pas lui servir à y frapper. | — |
| `OFFLINE` | `off` pour ne pas offrir le [mode hors ligne](guide.md#hors-ligne) : aucun appareil ne garde alors de messages, et ce qu'un appareil gardait s'efface à sa prochaine ouverture. | — |
| `IMAGE_PROXY` | `off` pour que chaque appareil aille chercher lui-même les images des courriels, au lieu de les faire passer par le serveur Harfang (voir [Sécurité](#sécurité)). L'expéditeur voit alors l'adresse et le navigateur de l'appareil. | — |
| `BIMI` | `off` pour ne pas chercher les logos des expéditeurs vérifiés (voir [Sécurité](#sécurité)). | — |
| `TRANSLATE_URL` | Adresse d'un [LibreTranslate](#traduction-libretranslate) qui traduira les messages à la demande : `http://libretranslate:5000`. Sans elle, Harfang ne propose pas de traduire. | — |
| `TRANSLATE_KEY` | La clé d'API, si ce LibreTranslate en demande une (`LT_API_KEYS`). | — |
| `SPELLCHECK_URL` | Adresse d'un [LanguageTool](#correcteur-languagetool) qui soulignera les fautes pendant qu'on écrit : `http://languagetool:8010`. Sans elle, c'est le correcteur du navigateur qui travaille. | — |
| `SPELLCHECK_USER`, `SPELLCHECK_KEY` | Le compte et la clé d'API, pour un LanguageTool qui en demande (LanguageTool Premium). | — |
| `ASSISTANT_URL` | Adresse d'un serveur de modèle de langue qui suit l'API « chat completions » (Ollama, llama.cpp, LM Studio, vLLM…) pour [l'assistant](#assistant-résumés-et-brouillons) : `http://ollama:11434/v1`. Sans elle (ni `ASSISTANT=claude`), Harfang ne propose pas d'assistant. | — |
| `ASSISTANT_MODEL` | Le modèle : `llama3.2`, par exemple (obligatoire avec `ASSISTANT_URL`). Avec Claude, `claude-opus-5-5` sans autre réglage. | — |
| `ASSISTANT_KEY` | La clé de ce serveur, s'il en demande une. | — |
| `ASSISTANT` | `claude` pour que l'assistant passe par Claude, d'Anthropic, avec `ANTHROPIC_API_KEY` ; `off` pour s'en passer même si `ASSISTANT_URL` est donnée. | — |
| `ANTHROPIC_API_KEY` | Avec `ASSISTANT=claude` : la clé d'API d'Anthropic. | — |
| `ASSISTANT_MAX_CHARS` | Ce qu'une demande peut envoyer au modèle, en caractères (de 2 000 à 400 000) : d'une longue conversation, les messages les plus récents, jusque-là. | `24000` |
| `IMAGE_PROXY_PRIVATE` | `on` pour permettre les images d'une adresse du réseau local. Par défaut, le relais d'images refuse les adresses de son propre réseau, redirections comprises : un courriel ne doit pas pouvoir s'en servir pour frapper à une porte de l'intérieur. | — |
| `FILE_LINKS` | `off` pour ne pas offrir d'[envoyer un gros fichier en lien](guide.md#écrire). Sinon, Harfang garde ces fichiers dans `/data/liens` jusqu'à leur expiration (1, 7 ou 30 jours, au choix de qui l'envoie), et le message porte un lien public pour les télécharger : voir [Sécurité](#sécurité). | — |
| `FILE_LINKS_MAX` | La taille permise d'un fichier envoyé en lien : `2G`, `500M`, ou un nombre d'octets. | `2G` |
| `FILE_LINKS_QUOTA` | Ce qu'une personne peut garder en tout en fichiers envoyés en lien (au moins `FILE_LINKS_MAX`). Quoi qu'il arrive, Harfang laisse 2 Go de libre sur le disque. | `10G` |
| `PUBLIC_URL` | L'adresse par laquelle on joint Harfang : `https://harfang.example.com`. Les fichiers envoyés en lien la prennent pour leur lien, comme l'avis de nouvelle connexion. Sans elle, un lien prend l'adresse de la page d'où on l'envoie (si c'est une adresse du réseau local, la rédaction prévient que seuls vos appareils l'ouvriront), et l'avis n'a pas de lien. Obligatoire pour [OAuth](#se-connecter-par-microsoft-ou-google-oauth). | — |

Puis **un seul** des deux groupes ci-dessous, selon votre serveur de courriel — ou **aucun**, pour que
chaque personne se connecte à Harfang et y rattache plusieurs comptes de courriel (voir
[Comptes locaux](#comptes-locaux-et-plusieurs-boîtes)).

**Serveur JMAP**

| Variable | Rôle | Valeur par défaut |
|---|---|---|
| `JMAP_URL` | Adresse du serveur : `https://mail.example.com` (Harfang y cherche alors `/.well-known/jmap`), ou l'adresse complète de sa ressource de session quand le fournisseur en donne une. | — |
| `CALDAV_URL` | Facultatif : le service d'agenda (CalDAV) du même serveur, pour les **tâches**, quand le serveur JMAP ne les offre pas lui-même mais que son agenda CalDAV en garde. Harfang s'y présente avec le même accès que pour JMAP ; il cherche `/.well-known/caldav` à cette adresse. Sans elle, Harfang garde les tâches lui-même. | — |

**Serveurs IMAP et SMTP**

| Variable | Rôle | Valeur par défaut |
|---|---|---|
| `IMAP_HOST` | Nom du serveur IMAP. | — |
| `IMAP_PORT` | Port IMAP. | `993` |
| `IMAP_SECURITY` | `tls`, `starttls` ou `none`. | `tls` sur le port 993, sinon `starttls` |
| `SMTP_HOST` | Nom du serveur qui sert à envoyer. | celui de `IMAP_HOST` |
| `SMTP_PORT` | Port d'envoi. | `587` |
| `SMTP_SECURITY` | `tls`, `starttls` ou `none`. | `tls` sur le port 465, sinon `starttls` |
| `SMTP_AUTH` | `login` pour se présenter au serveur d'envoi avec les identifiants de la personne, `none` pour un relais local qui n'en demande pas. | `login` |
| `SIEVE_HOST`, `SIEVE_PORT`, `SIEVE_SECURITY` | Service de règles (ManageSieve). Par défaut : le serveur IMAP, port `4190`, `starttls`. Le mot de passe n'est envoyé que sur une connexion chiffrée : un service qui ne l'offre pas est refusé, sauf avec `SIEVE_SECURITY=none`. `SIEVE_HOST=off` ne propose jamais les règles. | 
| `CARDDAV_URL`, `CALDAV_URL` | Adresses du service de contacts et d'agenda du même fournisseur, avec les mêmes identifiants. Sans la première, Harfang tient lui-même le carnet (voir `ADDRESS_BOOK`) ; sans la seconde, l'agenda est masqué. | —
| `MAIL_INDEX_LIMIT` | Plafond, en messages, de l'index en mémoire d'un compte. Au-delà, les dossiers visités il y a le plus longtemps sont oubliés, puis relus au besoin. | `600000`
| `MAIL_MEMORY` | `off` pour ne pas garder sur le disque la mémoire des dossiers de chaque compte (voir `memoire/` dans [Données et sauvegarde](#données-et-sauvegarde)) : après chaque démarrage, tout est alors relu du serveur. | — |
| `MAIL_DOMAIN` | Domaine ajouté pour former l'adresse d'envoi quand on se connecte avec un simple nom d'utilisateur (`alex` → `alex@example.com`). | — |

Si `JMAP_URL` et `IMAP_HOST` sont définies toutes les deux, JMAP est utilisé. Si aucune ne l'est, Harfang
fonctionne avec des comptes locaux. `none` fait circuler les mots
de passe en clair : à réserver à un serveur situé sur la même machine.

Les réglages personnels (thème, signature, règles, etc.) se font dans l'application, par chaque personne.

### Traduction (LibreTranslate)

Harfang peut traduire un message à la demande, par un [LibreTranslate](https://docs.libretranslate.com/) installé à côté de
lui : un traducteur libre qui tourne chez vous, sans rien envoyer ailleurs. Ajoutez-le au même fichier Compose, puis donnez son
adresse à Harfang :

```yaml
services:
  harfang:
    # … comme plus haut, avec :
    environment:
      TRANSLATE_URL: http://libretranslate:5000

  libretranslate:
    image: libretranslate/libretranslate:latest
    container_name: libretranslate
    restart: unless-stopped
    environment:
      LT_LOAD_ONLY: en,fr,es,de       # les langues voulues : moins de mémoire, démarrage plus rapide
      LT_UPDATE_MODELS: "true"
    volumes:
      - libretranslate-models:/home/libretranslate/.local   # les modèles, pour ne pas les retélécharger

volumes:
  libretranslate-models:
```

Au premier démarrage, LibreTranslate télécharge ses modèles de langue (quelques centaines de Mo par langue) : la traduction
s'offre quand il répond. Il n'a pas besoin d'être publié sur Internet, ni d'un port ouvert : Harfang lui parle sur le réseau
de Compose. Sans carte graphique, un long message peut prendre une minute ; Harfang attend jusqu'à deux minutes par envoi.
Si LibreTranslate demande des clés (`LT_API_KEYS`), donnez-en une à Harfang par `TRANSLATE_KEY`. Des limites
(`LT_CHAR_LIMIT`, `LT_BATCH_LIMIT`) ne gênent pas : Harfang envoie alors moins à la fois, et ce qui dépasse encore reste dans
la langue d'origine.

Seul le texte du message lu part au traducteur, par morceaux : ni les adresses des liens et des images, ni les styles, ni les
destinataires. Rien n'est gardé, ni par Harfang ni par LibreTranslate. Une adresse d'ailleurs (un service public) ferait
sortir ce texte de chez vous : préférez le vôtre.

### Correcteur (LanguageTool)

Harfang peut souligner, pendant qu'on écrit, les fautes d'orthographe, de grammaire et de style, par un
[LanguageTool](https://dev.languagetool.org/http-server) installé à côté de lui : un correcteur libre qui reconnaît le
français, l'anglais et bien d'autres langues. Ajoutez-le au même fichier Compose, puis donnez son adresse à Harfang :

```yaml
services:
  harfang:
    # … comme plus haut, avec :
    environment:
      SPELLCHECK_URL: http://languagetool:8010

  languagetool:
    image: erikvl87/languagetool:latest
    container_name: languagetool
    restart: unless-stopped
    environment:
      Java_Xms: 512m
      Java_Xmx: 1g       # la mémoire qu'il peut prendre
```

LanguageTool n'a pas besoin d'être publié sur Internet, ni d'un port ouvert : Harfang lui parle sur le réseau de Compose. Il
démarre en une minute environ et prend jusqu'à un Go de mémoire ; la première vérification d'une langue est un peu plus
lente. Cette image vient de la communauté ; toute autre qui sert l'API `/v2/check` de LanguageTool convient.

Le service public de LanguageTool (`https://api.languagetool.org`) marche aussi, avec ses limites ; LanguageTool Premium
(`https://api.languagetoolplus.com`) demande son compte : `SPELLCHECK_USER` (l'adresse du compte) et `SPELLCHECK_KEY` (la
clé d'API). Ce qu'on écrit sortirait alors de chez vous : préférez le vôtre.

Seul le texte qu'on écrit part au correcteur, sans le message cité ni la signature ; rien n'est gardé, et le journal ne note
que le nombre de caractères et de fautes, la langue et le temps. Chacun peut l'éteindre dans **Paramètres → Rédaction**.

### Home Assistant

Avec des comptes locaux, chaque personne peut créer, dans **Paramètres → Home Assistant**, un jeton qui ne permet que de
lire, à `GET /api/maison` (en-tête `Authorization: Bearer hf_…`), le résumé de sa journée : non-lus par compte, non-lus de
quelques expéditeurs choisis, événements et tâches du jour, messages « À faire », relances. Des nombres seulement, sauf si la
personne permet de qui, l'objet et les titres. Seule l'empreinte du jeton est gardée (réglages de la base) ; huit jetons
refusés de suite depuis une même adresse bloquent celle-ci dix minutes (journal : `maison.refus`). Les chiffres viennent
des comptes à l'écoute (notifications application fermée) ; une journée lue il y a plus de dix minutes est relue pour la
fois suivante. Le jeton suit les sessions de la personne : changer son mot de passe, « Déconnecter les autres appareils »
ou une réinitialisation par l'administrateur le retirent (Home Assistant demande alors le nouveau). `HOME_ASSISTANT=off` ferme cette porte. Derrière un proxy inverse, `/api/maison` doit passer comme le reste
de `/api/`. Home Assistant le lit par l'[intégration Harfang](https://github.com/gharl77/harfang-homeassistant), installée
depuis son Marketplace.

### Assistant (résumés et brouillons)

Harfang peut résumer une conversation et proposer un brouillon de réponse, quand la personne qui lit le demande. C'est éteint
tant que vous ne choisissez pas un modèle de langue, de l'une de ces deux façons.

**Un modèle qui tourne chez vous**, derrière un serveur qui suit l'API « chat completions » : Ollama, llama.cpp, LM Studio,
vLLM… Rien ne sort de chez vous. Avec Ollama, dans le même fichier Compose :

```yaml
services:
  harfang:
    # … comme plus haut, avec :
    environment:
      ASSISTANT_URL: http://ollama:11434/v1
      ASSISTANT_MODEL: llama3.2

  ollama:
    image: ollama/ollama:latest
    container_name: ollama
    restart: unless-stopped
    volumes:
      - ollama:/root/.ollama   # les modèles, pour ne pas les retélécharger

volumes:
  ollama:
```

Téléchargez ensuite le modèle, une fois : `docker exec ollama ollama pull llama3.2`. Ollama n'a pas besoin d'être publié sur
Internet, ni d'un port ouvert : Harfang lui parle sur le réseau de Compose. Sans carte graphique, un résumé peut prendre une
minute ; Harfang attend jusqu'à trois minutes le début de la réponse, puis deux minutes entre deux morceaux. Un modèle qui
« réfléchit » à voix haute (`<think>…</think>`) le fait sans qu'on le voie.

**Claude, d'Anthropic** : des résumés et des brouillons de meilleure qualité, mais le texte des messages concernés part alors
chez Anthropic (voir [Sécurité](#sécurité)). Il faut une clé d'API, à créer dans la console d'Anthropic :

```yaml
    environment:
      ASSISTANT: claude
      ANTHROPIC_API_KEY: sk-ant-…
```

Harfang passe par la bibliothèque officielle d'Anthropic (`@anthropic-ai/sdk`, dans l'image ; elle ne se charge qu'avec
`ASSISTANT=claude`). Il prend `claude-opus-5-5`, sauf si `ASSISTANT_MODEL` en nomme un autre (`claude-haiku-5-5`, plus rapide
et moins cher, par exemple) ; `ANTHROPIC_BASE_URL` fait passer les demandes par une passerelle, si vous en avez une. Chaque
demande est facturée par Anthropic, selon la longueur de la conversation envoyée et de ce qui est écrit.

Dans les deux cas, une demande envoie le texte des messages de la conversation lue, sans l'historique cité ni les
destinataires, les plus récents d'abord, jusqu'à `ASSISTANT_MAX_CHARS` caractères ; ce que le modèle écrit passe à la page au
fil, et rien n'est gardé. Une demande à la fois par personne, trois en tout. Chaque personne peut masquer l'assistant
(Paramètres → Lecture → « Proposer de résumer une conversation et de rédiger une réponse »). Un refus du modèle (clé, modèle introuvable, surcharge, conversation trop longue) se lit
dans la page et, avec sa raison, au journal (`assistant.refus`).

**Chercher en le disant** : avec l'assistant, la recherche avancée offre une ligne où décrire ce qu'on cherche en mots de tous
les jours. Seule cette phrase part au modèle, avec la date du jour ; il rend les champs de la recherche (expéditeur,
destinataire, objet, mots, dates, pièce jointe), que la personne relit avant de la lancer. Le modèle ne voit aucun message et
ne cherche rien lui-même : la recherche se fait comme d'habitude, sur le serveur de courriel.

## Serveurs de courriel

### Ce qu'offre chaque mode

| | JMAP | IMAP et SMTP |
|---|---|---|
| Lecture, dossiers, recherche, indicateurs, catégories, épingles | oui | oui |
| Conversations | formées par le serveur | formées par Harfang à partir des en-têtes |
| Rédaction, brouillons, pièces jointes, envoi | oui | oui |
| Nouveaux courriels en direct, page ouverte | oui | oui (boîte de réception) |
| Notifications quand Harfang est fermé | si le serveur offre Web Push (c'est le cas de Stalwart) | non |
| Règles, expéditeurs bloqués et approuvés | par le serveur, s'il offre Sieve ; sinon, par Harfang | par le serveur, s'il offre ManageSieve (Dovecot, Cyrus, mailcow…) ; sinon, par Harfang (Gmail, iCloud…) |
| Contacts | ceux du serveur, s'il en offre ; sinon, un carnet tenu par Harfang | ceux d'une adresse CardDAV (iCloud, mailcow, Nextcloud, Radicale…) ; sinon, un carnet tenu par Harfang (Gmail…) |
| Agenda | si le serveur l'offre | si une adresse CalDAV est indiquée (iCloud, mailcow, Nextcloud, Radicale… — pas Gmail, dont l'agenda se suit en agenda abonné, par son adresse iCal) |
| Tâches | celles du serveur, s'il les offre ; sinon celles de son agenda CalDAV (`CALDAV_URL`), s'il en garde ; sinon, une liste tenue par Harfang | celles de l'adresse CalDAV, si elle en garde (Nextcloud, Radicale, mailcow…) ; sinon, une liste tenue par Harfang (Gmail…) |
| Réponse automatique d'absence | par le serveur, s'il l'offre ; sinon, par Harfang | par le serveur, s'il offre ManageSieve ; sinon, par Harfang |
| Relances (« si personne ne répond ») | oui | si le serveur accepte les mots-clés (Gmail, Dovecot… — pas Outlook) |
| Espace utilisé | si le serveur l'indique | si le serveur l'indique |
| Envoi différé | si le serveur sait retenir un message (c'est le cas de Stalwart) | non |
| Partager un dossier avec quelqu'un du même serveur | si le serveur l'offre (c'est le cas de Stalwart), en cherchant la personne dans son annuaire ; un calendrier aussi | si le serveur connaît les droits d'accès (ACL : Dovecot avec son greffon `acl`, Cyrus…), en donnant l'adresse de la personne |
| Nom affiché et adresse d'envoi | fournis par le serveur | réglés par chaque personne dans **Paramètres → Compte** |

Harfang ne montre que ce que le serveur sait faire : les sections sans objet sont masquées ou expliquées.

En mode IMAP, Harfang ouvre une connexion par compte, une autre par page ouverte (nouveaux courriels en direct),
et jusqu'à deux de plus pendant une recherche dans tous les dossiers, rendues une minute après. Si le serveur
les refuse, la recherche se fait sur la première, un dossier à la fois.

### Exemples

**Stalwart** — le serveur avec lequel Harfang est développé et testé.

```yaml
      JMAP_URL: https://mail.example.com
```

**Fastmail** — connectez-vous avec votre adresse et un **jeton d'API** (réglages Fastmail → *Privacy &
Security* → *API tokens*) à la place du mot de passe. Harfang constate que le mot de passe est refusé et le
présente comme jeton.

```yaml
      JMAP_URL: https://api.fastmail.com/jmap/session
```

**Dovecot, mailcow, Mailu et la plupart des hébergeurs**

```yaml
      IMAP_HOST: mail.example.com
      SMTP_HOST: mail.example.com
```

**Gmail** — exige la validation en deux étapes et un
[mot de passe d'application](https://myaccount.google.com/apppasswords), utilisé à la place du mot de passe
du compte.

```yaml
      IMAP_HOST: imap.gmail.com
      SMTP_HOST: smtp.gmail.com
```

**iCloud Mail** — exige un mot de passe pour application créé sur account.apple.com.

```yaml
      IMAP_HOST: imap.mail.me.com
      SMTP_HOST: smtp.mail.me.com
```

**Microsoft 365, Outlook.com et Hotmail** n'acceptent plus de mot de passe en IMAP. Ils fonctionnent par une
connexion chez le fournisseur (OAuth), offerte avec les comptes locaux : voir
[Se connecter par Microsoft ou Google](#se-connecter-par-microsoft-ou-google-oauth).

### Ce qui a été vérifié

Les contrôles automatiques portent sur le protocole de Stalwart (JMAP) et sur un vrai serveur Dovecot
(IMAP), avec et sans les extensions IMAP facultatives ; les contacts, l'agenda et les tâches en CalDAV, sur un vrai serveur Radicale. Les autres serveurs ci-dessus suivent les mêmes
normes et devraient fonctionner, mais n'ont pas tous été essayés : si l'un d'eux se comporte mal, le journal
du conteneur (`LOG_LEVEL=debug`) montre quelle opération a été refusée.

### Bon à savoir en mode IMAP

- **Les messages reportés** attendent dans un dossier nommé « Reportés » (« Snoozed » en anglais) sur le
  serveur de courriel et reviennent dans la boîte de réception à l'heure choisie quand une page Harfang est
  ouverte ou quand le compte est à l'écoute Harfang fermé ; sinon, à la prochaine ouverture.
- **Mémoire** : Harfang garde en mémoire un index de chaque dossier ouvert (dates, indicateurs, et en-têtes
  des messages les plus récents) pour trier, paginer et regrouper les conversations rapidement. Rien de cet
  index n'est écrit sur disque ; il se reconstruit après un redémarrage. Comptez quelques centaines de
  mégaoctets pour de très grosses boîtes.
- **Première ouverture** d'un dossier de plusieurs dizaines de milliers de messages : quelques secondes ;
  ensuite, seuls les changements sont lus.
- **Connexions** : deux par compte pour lire et classer, plus une pour l'écoute de la boîte de réception. Le dossier
  affiché garde la sienne ; l'autre sert aux envoyés (pour les conversations) et aux autres dossiers, et elle est rendue
  au serveur après trois minutes sans servir. Un serveur qui refuse la seconde s'en passe : tout passe alors par une seule,
  comme avant. Les premières conversations de la liste sont lues d'avance, sans être marquées comme lues, et leur texte
  reste en mémoire (au plus 16 Mo par compte) : elles s'ouvrent sans rien demander au serveur.
- **Dossiers** : Brouillons, Envoyés et Corbeille sont créés à la première connexion si le serveur n'en a
  pas.
- **Boîtes partagées** : Harfang montre les espaces de noms que le serveur annonce pour les boîtes d'autres
  personnes et les dossiers publics (commande `NAMESPACE` ; chez Dovecot, un `namespace` de type `shared` et
  les droits ACL). Une boîte dont le nom est une adresse (« info@exemple.com ») devient aussi une adresse
  d'envoi : le serveur SMTP doit permettre à la personne d'écrire de cette adresse. (En mode JMAP : les
  comptes que la session du serveur ouvre à la personne, en plus du sien.)
- **Nombres de messages** : certains services (Outlook, Microsoft 365, Exchange) ne les donnent que dossier par
  dossier. Ils arrivent alors peu à peu après l'ouverture ; un dossier est recompté dès que vous y agissez, sinon
  toutes les cinq minutes.
- **Copies des envois** : Harfang range une copie de chaque message envoyé dans les envoyés — sauf avec
  Gmail, qui le fait lui-même.
- **Contacts et agenda** passent par CardDAV et CalDAV ; s'ils tardent, le courriel ne les attend pas. Une
  invitation ajoutée y est rangée telle qu'elle est écrite, sans ses invités ni ses rappels. Harfang lit et écrit les champs qu'il affiche (nom,
  courriels, téléphones, entreprise, note ; titre, heure, lieu, description, rappel, répétition, invités) et laisse intact le reste d'une
  fiche ou d'un événement. Les invitations partent par courriel, de Harfang : il demande au serveur d'agenda de ne pas écrire lui-même aux invités.
  Avec les comptes locaux, les deux adresses se saisissent à l'ajout du compte de
  courriel, et se changent ensuite dans ses réglages.
- **Les règles** passent par un service ManageSieve à côté du serveur IMAP, s'il y en a un. Les dossiers y sont nommés comme
  le serveur les nomme, quel que soit son séparateur de dossiers.
- **Sans ManageSieve**, Harfang applique les règles lui-même, quand un message arrive et qu'il est ouvert, ou en tout temps si le compte est à
  l'écoute. Elles ne valent donc pas pour vos autres logiciels de courriel quand Harfang ne tourne pas. Il ne touche qu'aux messages
  arrivés après leur création, et n'y revient pas. Une réponse d'absence part au plus une fois par semaine à chaque personne, jamais plus de quarante
  fois par jour, ni à une liste, ni à un robot, ni à qui n'écrit pas directement.
- **Catégories et épingles** sont enregistrées comme mots-clés IMAP. Quelques serveurs refusent les
  mots-clés personnalisés ; Harfang le signale alors.

## Comptes locaux et plusieurs boîtes

Sans `JMAP_URL` ni `IMAP_HOST`, Harfang tient ses propres comptes : chaque personne se connecte à Harfang,
puis y rattache autant de comptes de courriel qu'elle veut — une boîte Stalwart et une boîte Gmail, par
exemple — et passe de l'un à l'autre par une barre de pastilles de couleur.

```yaml
    environment:
      TZ: America/Toronto
    volumes:
      - harfang-data:/data
```

![Premier lancement](../images/fr/premier-lancement.jpg)

- **Premier lancement** : la première personne qui ouvre Harfang crée le compte **administrateur**. Faites-le
  dès le démarrage du conteneur. Depuis le réseau de la maison, rien d'autre n'est demandé ; depuis Internet
  (par le proxy inverse), Harfang demande aussi son **code d'installation**, écrit dans son journal tant
  qu'aucun compte n'existe (`docker logs harfang`, ligne `installation.code`), ou celui que vous fixez par
  `SETUP_CODE`. Ainsi, personne d'autre ne prend la place de l'administrateur d'un Harfang tout neuf.
- **Personnes** : l'administrateur crée les autres dans **Paramètres → Administration**, et peut changer leur
  rôle, les désactiver, réinitialiser leur mot de passe ou les supprimer. Le dernier administrateur ne peut
  pas se retirer ses propres droits.
- **Comptes de courriel** : chaque personne ajoute les siens dans **Paramètres → Comptes de courriel** — un
  serveur JMAP, Gmail, iCloud, Fastmail ou tout serveur IMAP — et donne à chacun un titre et une couleur de
  pastille. Harfang vérifie les identifiants avant d'enregistrer. L'administrateur ne peut pas lire le
  courriel des autres.
- **Serveurs permis** : par défaut, chacun peut ajouter n'importe quel serveur. Dans **Paramètres →
  Administration**, l'administrateur peut limiter les autres à une liste de noms de serveurs. Rappelez-vous
  que Harfang se connecte aux serveurs que les gens saisissent. Une adresse du réseau de la maison ou de ce
  serveur lui-même (routeur, Home Assistant, Docker…) est de toute façon refusée aux personnes autres que
  l'administrateur, sauf si son nom figure dans cette liste (une adresse IP s'y écrit aussi), ou avec
  `MAIL_PRIVATE=on`. La vérification se refait à chaque connexion : si le nom d'un serveur se met à mener au
  réseau de la maison, Harfang s'y refuse et l'écrit au journal (`comptes.adresse-privee`) ; ajoutez ce nom à
  la liste pour le permettre. Un serveur de la maison déjà en usage avant la version 2026.12.18 continue de
  servir. Les adresses qu'un serveur JMAP, d'agenda ou de contacts annonce, et ses redirections, ne mènent pas
  non plus au réseau de la maison, à moins que ce serveur y soit lui-même.
- **Invitations** : plutôt que de choisir vous-même le mot de passe de quelqu'un, créez un lien d'invitation
  dans **Paramètres → Administration**. La personne choisit son nom d'utilisateur et son mot de passe ; le lien
  sert une fois et expire après sept jours.
- **Validation en deux étapes** : chaque personne peut l'activer dans **Paramètres → Profil et sécurité** (un code
  à 6 chiffres donné par une application d'authentification, plus huit codes de secours). Si quelqu'un perd
  son téléphone, l'administrateur peut la retirer de son compte.
- **Journal des connexions** : les dernières connexions, acceptées et refusées, avec leur adresse, sont
  listées au bas de **Paramètres → Administration**.
- **État du service** : le haut de **Paramètres → Administration** montre la version, la durée de
  fonctionnement, la mémoire utilisée, le nombre de comptes à l'écoute et d'appareils abonnés, les dernières
  notifications envoyées et les avertissements récents — le premier endroit où regarder quand quelque chose
  semble clocher.
- **Vitesse** : dessous, **Vitesse, dernières 24 heures** dit, pour chaque serveur de courriel, combien de temps les
  personnes attendent pour ouvrir Harfang, afficher une liste, ouvrir un courriel, chercher et envoyer : le temps
  habituel (la médiane) et le temps « lent » (neuf fois sur dix, on attend moins). Le premier chiffre est mesuré dans le
  navigateur, réseau compris ; entre parenthèses, la part de Harfang et du serveur de courriel. Une attente pendant
  laquelle la page était cachée ne compte pas. Rien n'y dit qui ni quoi : une sorte de demande et un temps. La première
  liste après un démarrage est notée à part. Les mêmes chiffres s'écrivent dans le journal toutes les six heures
  (`vitesse.jour`), avec ou sans comptes locaux, et sont gardés d'un démarrage à l'autre dans `vitesse.json`.
- **Sauvegarde et restauration** : la même page télécharge une copie cohérente de la base, et en restaure
  une. Une restauration redemande votre mot de passe, remplace tout — personnes, comptes de courriel,
  réglages de sécurité — et ferme toutes les sessions, y compris celles ouvertes avant la sauvegarde ; la base précédente est gardée dans le
  volume sous le nom `harfang.db.avant-restauration`. Restaurée sur un autre serveur, ou avec un autre
  `SESSION_SECRET`, il faut réactiver l'écoute des comptes qui préviennent quand Harfang est fermé.
- **En venant d'une installation à serveur fixé** : gardez le même volume `/data` et retirez `JMAP_URL` (ou
  `IMAP_HOST`). Quand une personne ajoute le compte de courriel qu'elle utilisait, ses signatures, modèles,
  favoris et préférences sont repris.
- **Toutes les boîtes** : à partir de deux comptes, une première pastille montre ensemble les arrivées
  récentes de toutes les boîtes de réception, avec une recherche dans tous les comptes ; on peut y marquer
  lu, archiver ou supprimer un message, et un clic l'ouvre dans son compte.
- **Les notifications quand Harfang est fermé** : avec les comptes locaux, Harfang les envoie lui-même, pour
  tous les types de comptes — Gmail et les autres serveurs IMAP compris. Chaque personne choisit, compte par
  compte, **« Me prévenir des nouveaux courriels de ce compte quand Harfang est fermé »** (Paramètres → Comptes
  de courriel → Régler), puis active les notifications sur chaque appareil (Paramètres → Notifications). Un appareil
  est prévenu pour tous les comptes à l'écoute ; la notification nomme l'expéditeur et, entre parenthèses, le compte,
  et un clic ouvre le message. Chaque appareil choisit ce qu'elle montre, de « aucun détail » au texte du message.

  Si le serveur de courriel d'un compte à l'écoute ne répond plus depuis quinze minutes, les appareils en sont prévenus
  (sauf pendant leurs heures calmes), puis de son retour ; le journal dit `ecoute.injoignable`, puis `ecoute.retablie`.
  Tant que la personne n'a aucun appareil abonné, l'écoute continue (règles, ménage, messages reportés, Home Assistant),
  mais Harfang ne lit pas le texte des messages et n'envoie rien. Pour ne garder aucune connexion, désactivez l'option.

  Cela a un prix, et c'est pourquoi c'est un choix : pour écouter en l'absence de la personne, Harfang garde
  une seconde copie du mot de passe de ce compte, chiffrée avec une clé du serveur plutôt qu'avec la clé de
  la personne. Quelqu'un qui copierait tout le volume `/data` pourrait la lire. Les comptes où l'option est
  désactivée gardent toute la protection décrite plus bas. L'option est retirée quand le serveur de courriel
  refuse le mot de passe, et quand un administrateur réinitialise le mot de passe de la personne.

  Harfang doit pouvoir joindre en HTTPS les services de notifications des navigateurs (Apple, Google,
  Mozilla). Le contenu d'une notification est chiffré pour l'appareil : ces services ne peuvent pas le lire, et ce que
  l'appareil ne veut pas montrer ne lui est pas envoyé. `PUSH_CONTACT` (une adresse `mailto:` ou `https:`) leur indique qui gère cette
  installation. Un appareil n'est plus prévenu dès qu'on s'y déconnecte, que la personne choisit « Déconnecter mes
  autres appareils » ou change son mot de passe ; sans « Rester connecté », dès que sa session se termine.

![L'administration](../images/fr/administration.jpg)

### Se connecter par Microsoft ou Google (OAuth)

Outlook.com, Hotmail et Microsoft 365 n'acceptent plus de mot de passe en IMAP ; Gmail accepte un mot de
passe d'application mais offre aussi cette méthode. La personne s'identifie chez le fournisseur, qui remet un
jeton à Harfang : Harfang ne voit jamais le mot de passe. Il faut pour cela les comptes locaux, une adresse
en HTTPS, et enregistrer une fois votre Harfang auprès du fournisseur.

| Variable | Rôle |
|---|---|
| `PUBLIC_URL` | L'adresse par laquelle on joint Harfang, par exemple `https://harfang.example.com`. Obligatoire pour OAuth. |
| `OAUTH_MICROSOFT_CLIENT_ID` | Identifiant d'application (client) remis par Microsoft. Ajoute « Outlook.com, Hotmail, Microsoft 365 » aux fournisseurs. |
| `OAUTH_MICROSOFT_CLIENT_SECRET` | Secret client, si vous avez enregistré une application « Web ». |
| `OAUTH_MICROSOFT_TENANT` | `common` (par défaut) pour tout compte Microsoft, ou l'identifiant de votre organisation. |
| `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET` | Remis par Google. Ajoutent « Gmail (connexion Google) ». |
| `OAUTH_GOOGLE_AGENDA` | `on` : la connexion Google relie aussi l'agenda et les contacts, modifiables (voir le [guide pas à pas](oauth.md#agenda-et-contacts-google-facultatif)). |

**Microsoft** : dans le [centre d'administration Microsoft Entra](https://entra.microsoft.com), *Inscriptions
d'applications → Nouvelle inscription*. Choisissez les types de comptes à autoriser, et ajoutez l'URI de
redirection `<PUBLIC_URL>/api/oauth/callback` sous la plateforme *Web*. Dans *API autorisées*, ajoutez les
autorisations déléguées `IMAP.AccessAsUser.All` et `SMTP.Send` (Office 365 Exchange Online) et
`offline_access`. Créez un secret client dans *Certificats et secrets*.

**Google** : dans la [console Google Cloud](https://console.cloud.google.com), créez un projet, configurez
l'écran de consentement OAuth avec la portée `https://mail.google.com/`, puis créez un *ID client OAuth* de
type *Application Web* avec l'URI de redirection `<PUBLIC_URL>/api/oauth/callback`. Tant que l'application
est « en test », seuls les utilisateurs de test que vous listez peuvent se connecter, et Google leur
redemande de s'identifier tous les sept jours.

Un [guide pas à pas](oauth.md) détaille les deux inscriptions et les pièges habituels.

Ce parcours n'a été vérifié qu'avec un fournisseur simulé, pas encore avec les vrais services de Microsoft
ou de Google : attendez-vous à ajuster un réglage au premier essai, et regardez le journal du conteneur
(`compte.refus`) si le fournisseur ou le serveur de courriel refuse.

### Comment les mots de passe sont gardés

Tout se trouve dans une base SQLite, `/data/harfang.db`.

- Le mot de passe Harfang d'une personne n'est pas gardé : seulement son empreinte, lente et salée (scrypt,
  au coût que recommande l'OWASP). Il doit compter au moins 10 caractères. Chaque calcul demande environ
  130 Mo de mémoire pendant une fraction de seconde ; ils passent un par un, pour qu'une rafale de
  tentatives de connexion ne puisse pas épuiser la mémoire.
- Les mots de passe des comptes de courriel sont chiffrés (AES-256-GCM) avec une clé propre à la personne,
  elle-même verrouillée par une clé dérivée de son mot de passe Harfang. Une copie de la base ne suffit donc
  pas à lire un mot de passe de courriel.
- Pendant qu'une personne est connectée, sa clé voyage dans le témoin de session chiffré ; le serveur ne la
  garde que le temps d'un appel.
- **Conséquence** : quand l'administrateur réinitialise le mot de passe de quelqu'un, les mots de passe de
  courriel de cette personne ne peuvent plus être lus. Ses comptes restent listés et redemandent leur mot de
  passe. Changer soi-même son mot de passe ne perd rien.
- **Clés d'accès** (Face ID, Touch ID…) : la base garde la partie publique de chaque clé, et la clé de la
  personne chiffrée par un secret que seul son appareil sait refaire. Une réinitialisation du mot de passe par
  l'administrateur retire aussi ses clés d'accès.

Les signatures et les dossiers favoris sont gardés par compte de courriel ; les autres préférences suivent
la personne.

## Derrière un proxy inverse

Harfang parle **HTTP** sur son port ; c'est le proxy qui apporte HTTPS.

- **Schéma `http`** vers le conteneur, jamais `https` : sinon le proxy répond « 502 Bad Gateway ».
- **Transmettez `X-Forwarded-Proto`** : Harfang s'en sert pour marquer son témoin de session comme
  « Secure » et activer HSTS. La plupart des proxys le font d'eux-mêmes.
- **Transmettez `X-Forwarded-For`** (la plupart des proxys le font aussi) : c'est par lui que Harfang connaît l'adresse
  de la personne, pour ses journaux et ses limites d'essais de connexion. Il ne le croit que si la demande vient d'une
  adresse privée ou locale (réseaux privés IPv4, boucle locale, `fc00::/7`, `fe80::/10`), et y lit la dernière adresse
  qui n'est pas locale : celle que le proxy a ajoutée. Derrière un service comme Cloudflare, réglez le proxy pour qu'il
  retrouve l'adresse du visiteur (« real IP ») ; sinon Harfang voit celle du service.
- **Clés d'accès** (Face ID, Touch ID) : il leur faut HTTPS et une adresse par nom. Elles sont attachées à ce
  nom : servir Harfang sous un autre nom demande de les réactiver. Le proxy doit laisser passer l'en-tête
  `Origin` tel quel, ce que tous font d'ordinaire.
- **Ne mettez pas `/api/events` en tampon** : c'est le flux qui fait apparaître les nouveaux courriels en
  direct. Harfang envoie l'en-tête `X-Accel-Buffering: no` et un signal toutes les 20 secondes, ce qui suffit
  à nginx.
- **Un proxy devant votre serveur de courriel JMAP** (Stalwart, par exemple) : lui non plus ne doit pas mettre le flux en
  tampon, ce que nginx fait d'origine. Ajoutez `proxy_buffering off;` et `proxy_cache off;` à la configuration de cet hôte (dans
  Nginx Proxy Manager, sa configuration nginx personnalisée). Sans cela, Harfang s'en aperçoit au bout d'une minute environ
  et demande le flux autrement : les nouveaux courriels s'affichent et s'annoncent quand même. Le journal dit alors
  `direct.retenu`, une fois par démarrage.
- **Pièces jointes** : laissez passer des demandes d'au moins 25 Mo (`client_max_body_size` chez nginx, 1 Mo par
  défaut). Harfang laisse une demi-heure à un envoi sur une connexion lente.
- **Fichiers envoyés en lien** : ils montent par morceaux de 8 Mio, sous la limite de 25 Mo ci-dessus. Le chemin `/f/` est la
  page publique d'un lien : il doit rester joignable de là où sont les destinataires, sans connexion à Harfang (si une
  authentification protège Harfang devant le proxy, laissez `/f/` en dehors).
- **Cache des fichiers statiques** : sans risque. Les fichiers de l'interface portent un numéro de version
  dans leur adresse, et le fichier des notifications (`/sw`) est servi sans extension pour échapper aux
  caches. Harfang les compresse lui-même (Brotli ou gzip) : rien à régler dans le proxy.

**Nginx Proxy Manager** : *Proxy Hosts → Add Proxy Host*, *Scheme* `http`, l'adresse et le port du conteneur
(`8780` dans l'exemple), puis un certificat dans l'onglet *SSL* avec *Force SSL*.

## Première connexion

Ouvrez l'adresse de Harfang et connectez-vous avec l'adresse et le mot de passe de votre compte de courriel.

![Écran de connexion](../images/fr/connexion.jpg)

Si la double authentification est activée sur le compte, utilisez un **mot de passe d'application** créé
sur le serveur de courriel (ou un jeton d'API, chez les fournisseurs qui en délivrent).

« Rester connecté sur cet appareil » garde la session 30 jours après la dernière visite (un an en tout) ; sinon elle se termine avec le navigateur,
ou au bout d'une journée. Si elle expire pendant une rédaction, le mot de passe est redemandé sur place, sans
rien perdre ; sinon, l'écran de connexion revient.

## Mise à jour

```bash
docker compose pull
```

```bash
docker compose up -d
```

Dans Portainer : ouvrez le stack, **Update the stack**, cochez **Re-pull image**, puis validez.

Les pages déjà ouvertes détectent la nouvelle version et se rechargent d'elles-mêmes dès que cela ne
dérange pas ; si quelqu'un est en train d'écrire, un bandeau lui propose de recharger.

Quand une nouvelle version est publiée, Harfang le dit une fois, puis dans **Paramètres → À propos** (avec les
comptes locaux, aux administrateurs, aussi dans **Administration**), avec un lien vers ses nouveautés.
`UPDATE_CHECK=off` s'en passe.

**Correctifs de sécurité.** Chaque construction de l'image applique les correctifs d'Alpine publiés depuis l'image de Node.js
sur laquelle elle repose. Chaque lundi, une veille automatique (GitHub Actions) cherche une faille connue dans les
bibliothèques de Harfang, ou un correctif de sécurité publié depuis la construction de l'image (pour Alpine ou pour Node.js) ;
ce qu'elle trouve s'écrit dans un ticket « veille » du dépôt, ouvert tant qu'il y a quelque chose à faire.

Avant de s'arrêter, Harfang finit les envois en cours, et fait partir ceux qu'on pouvait encore annuler. Docker ne lui laisse que dix secondes ; `stop_grace_period: 30s`,
dans `compose.yaml`, lui donne le temps d'un message lourd ou d'un serveur lent. Ajoutez cette ligne si votre fichier, ou
votre stack Portainer, date d'avant la version 2026.11.9. S'il est coupé malgré tout juste après un envoi (mode IMAP), il
finit de le ranger au démarrage suivant.

## Données et sauvegarde

Le volume `/data` contient :

| Élément | Contenu |
|---|---|
| `session.key` | La clé qui chiffre les sessions. Si elle disparaît, tout le monde doit se reconnecter. |
| `sessions-fermees.json` | Les sessions fermées par une déconnexion, jusqu'à leur échéance : un témoin de connexion copié avant n'ouvre plus rien. |
| `vitesse.json` | Les temps d'attente des dernières 24 heures, par serveur de courriel (voir **Vitesse** plus haut) : une sorte de demande et un temps, ni personne ni contenu. |
| `appareils.json` | Les appareils connectés de chacun (Paramètres → Compte, ou Profil et sécurité) : le genre d'appareil et de navigateur, le début et la dernière activité de chaque session. Ni nom (la personne y est un numéro) ni adresse IP. |
| `prefs/` | Un fichier par personne : signatures et modèles (images comprises), dossiers favoris, noms des catégories, préférences de lecture. |
| `identities/` | Comptes IMAP seulement. Un fichier par personne : nom affiché et adresse d'envoi. |
| `memoire/` | Comptes IMAP seulement. Un fichier par compte : ce que Harfang sait de ses dossiers (numéros, dates, tailles et marques des messages ; pour les plus récents, expéditeurs, destinataires, objet et début du texte), pour qu'après un redémarrage — une mise à jour — il ne demande au serveur que ce qui a changé, au lieu de tout relire. Jamais le texte entier d'un message. Chiffré d'une clé tirée de `session.key` (ou `SESSION_SECRET`) et du mot de passe de courriel du compte ; pour un compte relié par OAuth (Gmail, Microsoft), de la clé personnelle qui protège déjà son jeton : sans les deux, illisible. Le nom du fichier ne dit pas l'adresse. Effacé quand le compte est retiré, ou après trente jours sans visite ; un mot de passe changé le rend illisible, et il se refait. Les sauvegardes de la nuit le laissent de côté. `MAIL_MEMORY=off` n'en garde aucun. |
| `carnets/` | Un fichier par personne : le carnet d'adresses que Harfang tient pour les comptes qui n'en ont pas, en clair (les noms, adresses et téléphones qu'elle y a mis). Lisible du seul utilisateur du conteneur. |
| `taches/` | Un fichier par personne : les tâches que Harfang garde pour les comptes dont ni le serveur de courriel ni le serveur d'agenda n'en gardent, en clair. Lisible du seul utilisateur du conteneur. |
| `liens/` | Les fichiers envoyés en lien (voir `FILE_LINKS`), et la fiche de chacun : nom, taille, expiration, nombre de téléchargements ; la personne n'y est pas nommée. Effacés à l'expiration, ou quand la personne les retire. Lisibles du seul utilisateur du conteneur. Les sauvegardes de la nuit les laissent de côté. |
| `regles/` | Un fichier par compte dont Harfang applique les règles : les règles, les expéditeurs bloqués et approuvés, la réponse d'absence et à qui elle a été envoyée. En clair ; lisible du seul utilisateur du conteneur. |
| `agendas/` | Un dossier par personne : la liste de ses agendas abonnés, et leur dernier contenu (des événements publics, en clair). La sauvegarde de la nuit garde la liste, pas le contenu, qui se relit au besoin. |
| `envois.json` | Comptes IMAP seulement, et seulement le temps de ranger un message qui vient de partir : où est son brouillon. Aucun contenu, aucune adresse. |
| `vapid.json` | Comptes locaux seulement. La paire de clés qui identifie ce Harfang auprès des services de notifications des navigateurs. Si elle est perdue, les appareils doivent réactiver les notifications. |
| `cles-acces.json` | Serveur fixe seulement. Les clés d'accès (Face ID, Touch ID…) : leur partie publique, et l'adresse et le mot de passe de courriel de chacune chiffrés par un secret que seul l'appareil de la personne sait refaire. Les personnes n'y sont pas nommées. Si `session.key` (ou `SESSION_SECRET`) change, ces clés sont à réactiver. |
| `harfang.db` | Comptes locaux seulement. Les personnes, leurs comptes de courriel et les mots de passe de courriel chiffrés. Sauvegardez avec elle ses fichiers compagnons `harfang.db-wal` et `harfang.db-shm`. |
| `sauvegardes/` | Les sauvegardes faites chaque nuit (voir ci-dessous). |

Aucun courriel n'y est écrit en clair (la mémoire des dossiers, `memoire/`, est chiffrée), ni aucun mot de passe sous une forme
lisible ; seuls les fichiers envoyés en lien (`liens/`) viennent des personnes. Avec les comptes locaux, retirer un compte de
courriel ou supprimer une personne efface aussi ses fichiers de `prefs/`, `identities/`, `memoire/`, `carnets/`, `taches/` et `regles/`, et supprimer une personne, ses fichiers envoyés en lien. Pour sauvegarder, copiez le volume ; pour repartir de zéro,
supprimez-le.

**Sauvegarde automatique.** Chaque nuit, après 3 h (heure du conteneur), Harfang range dans `/data/sauvegardes/harfang-AAAA-MM-JJ` une
copie cohérente de la base, des réglages, des carnets, des tâches et des règles de chacun (pas les fichiers envoyés en lien, qui expirent d'eux-mêmes, ni la mémoire des dossiers, qui se refait). Les sept derniers jours et quatre dimanches sont gardés. La clé
`session.key` n'y est pas : une copie égarée n'ouvre aucune session et ne permet pas de lire les mots de passe gardés pour
l'écoute. (Pour les garder après une panne, conservez `session.key` ou `SESSION_SECRET` à part.) Copiez ce dossier sur un autre
appareil, ou laissez Harfang le faire (ci-dessous) : il disparaîtrait avec le disque. Avec les comptes locaux, **Paramètres → Administration** les liste, en fait une tout de
suite, les télécharge, et permet d'y revenir. `BACKUP=off` les désactive.

**Copie ailleurs.** Une sauvegarde rangée sur le même disque disparaît avec lui. Chaque nuit, Harfang peut en déposer une copie
ailleurs : dans un dossier que vous montez dans le conteneur — un autre disque, ou un partage du réseau (un NAS, un autre serveur)
monté sur l'hôte —, ou dans un dossier WebDAV (Nextcloud, la plupart des NAS). Avec les comptes locaux, réglez-la dans
**Paramètres → Administration → Copie ailleurs** (votre mot de passe Harfang est redemandé) ; sinon, avec `BACKUP_COPY`. Harfang
essaie la destination avant de la garder, y dépose `harfang-AAAA-MM-JJ.tar.gz` (`.tar.gz.enc` si elle est chiffrée), garde là-bas
quatorze jours et huit dimanches, et ne touche à rien d'autre. Un dossier absent n'est pas créé : c'est que le montage manque. Si une
copie échoue, Harfang le dit dans **Administration**, une fois à l'administrateur quand il ouvre Harfang, et dans le journal
(`sauvegarde.copie-echec`), puis réessaie toutes les heures. Par exemple, avec un deuxième disque monté sur l'hôte en `/mnt/disque2` :

```yaml
    environment:
      BACKUP_COPY: /copies
    volumes:
      - harfang-data:/data
      - /mnt/disque2/harfang:/copies
```

Le dossier de l'hôte doit être inscriptible par l'utilisateur du conteneur (`node`, numéro 1000) :
`sudo mkdir -p /mnt/disque2/harfang && sudo chown 1000:1000 /mnt/disque2/harfang`.

Avec une phrase de passe (`BACKUP_PASSPHRASE`, ou dans **Administration**), les copies sont chiffrées (AES-256, à la façon
d'`openssl enc`) : elles s'ouvrent sans Harfang, avec la phrase.

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in harfang-2026-12-05.tar.gz.enc -out harfang-2026-12-05.tar.gz
tar -xzf harfang-2026-12-05.tar.gz
```

Pour revenir à une copie, déposez le dossier `harfang-AAAA-MM-JJ` qu'elle contient dans `sauvegardes/` du volume, puis
**Administration → Sauvegardes automatiques → Y revenir…**. Sur un serveur neuf, remettez plutôt son `harfang.db` et ses dossiers
(`prefs/`, `carnets/`, `taches/`…) dans le volume avant le premier démarrage : chacun se reconnecte avec son mot de passe. Si
`session.key` n'est plus la même, refaites aussi le réglage de la copie.

**Disque plein, base abîmée.** Harfang le dit dans l'interface et dans ses journaux. Disque plein, on peut encore se connecter et lire ;
rien ne s'enregistre. Si la base est abîmée ou si `/data` n'est pas inscriptible, il refuse de démarrer, en disant pourquoi
(`demarrage.impossible`) : remettez `harfang.db` d'une sauvegarde, ou rendez `/data` inscriptible à l'utilisateur du conteneur.

Tout le reste vit sur le serveur de courriel : courriels, dossiers, agenda, abonnements aux notifications et, quand il les offre, les
contacts, les règles (un script Sieve nommé `harfang`) et la réponse d'absence.

## Journaux

Harfang écrit une ligne par événement dans la sortie du conteneur :

```bash
docker logs -f harfang
```

```text
2026-11-29T02:11:49.061Z INFO  demarrage version=2026.12.18 port=8080 mode=jmap serveur=https://mail.example.com donnees=/data journal=info
2026-11-29T02:12:03.214Z INFO  connexion.ok utilisateur=ca…@example.com ip=203.0.113.7 duree=30j
2026-11-29T02:12:40.870Z WARN  connexion.echec utilisateur=ca…@example.com ip=203.0.113.7 raison="Identifiants refusés"
2026-11-29T02:13:02.553Z INFO  client.push-etat utilisateur=ca…@example.com detail="voulu=true etat=ok permission=granted …"
```

Les principaux événements :

| Événement | Signification |
|---|---|
| `demarrage`, `arret` | Démarrage et arrêt du service |
| `connexion.ok`, `connexion.echec`, `connexion.bloquee` | Connexion réussie, refusée, ou bloquée par la limite de tentatives |
| `deconnexion` | Déconnexion |
| `demarrage.impossible` | Base abîmée, ou `/data` non inscriptible : Harfang ne démarre pas, et dit pourquoi |
| `sauvegarde.faite`, `sauvegarde.echec` | La sauvegarde de la nuit s'est faite, ou n'a pas pu se faire |
| `sauvegarde.copiee`, `sauvegarde.copie-echec` | La copie ailleurs s'est faite (taille, `dossier` ou `webdav`, chiffrée ou non), ou n'a pas pu se faire (la raison) ; Harfang réessaie toutes les heures |
| `sauvegarde.copie-menage` | La copie est faite, mais les anciennes n'ont pas pu être retirées de la destination ; ce sera refait la nuit suivante |
| `base.ecriture` | Comptes locaux : la base n'a pas pu être écrite (disque plein, par exemple) ; la connexion a eu lieu quand même |
| `session.fermeture` | La liste des sessions fermées n'a pas pu être écrite dans `/data` : elle ne tiendra que jusqu'au redémarrage |
| `direct.interrompu` | Le flux en direct vers le serveur de courriel a été coupé |
| `direct.retenu` | Un proxy, devant le serveur de courriel, retient le flux en direct ; Harfang le demande autrement (voir [Derrière un proxy inverse](#derrière-un-proxy-inverse)) |
| `amont`, `jmap.refus` | Le serveur de courriel était injoignable ou a refusé une demande |
| `relais.refus` | Niveau `debug` : le relais a refusé une image (pas une image, trop grosse, trop lente, adresse du réseau local…) ; elle ne s'affiche simplement pas |
| `imap.erreur` | Mode IMAP : le serveur de courriel a refusé une opération (la ligne la nomme) |
| `imap.memoire-ecriture` | Mode IMAP : la mémoire d'un compte n'a pas pu être écrite dans `memoire/` (disque plein, par exemple) ; elle le sera plus tard, et rien d'autre n'en souffre. Au niveau `debug`, `imap.memoire-lue`, `imap.memoire-gardee` et `imap.memoire-illisible` disent quand elle sert, combien de messages elle garde, et pourquoi une mémoire n'a pas pu être relue (une autre clé : mot de passe changé) |
| `vitesse.jour` | Toutes les six heures : le temps habituel et le temps lent de chaque sorte de demande, par serveur de courriel, et la première liste après le démarrage (`froid`) |
| `envoi.ok`, `envoi.partiel`, `envoi.echec` | Mode IMAP : un message a été remis au serveur d'envoi, remis sauf à certains destinataires qu'il refuse, ou refusé par lui |
| `envoi.retenu-echec` | Un message parti à la fin du délai d'annulation a été refusé ; la personne l'apprend dans l'interface |
| `envoi.incertain` | Mode IMAP : le serveur d'envoi a reçu tout le message, puis la connexion s'est coupée avant sa réponse |
| `envoi.range-apres-coup` | Mode IMAP : un message parti juste avant un arrêt, ou une coupure, vient d'être rangé |
| `regles.sans-chiffrement` | Mode IMAP : le service de règles n'offre pas de connexion chiffrée ; le mot de passe ne lui a pas été envoyé |
| `envoi.sans-copie`, `envoi.classement` | Mode IMAP : le serveur a refusé la copie d'un message envoyé (boîte pleine, par exemple) ; le brouillon en a tenu lieu, ou n'a pas pu être rangé |
| `ecoute.push` | Comptes locaux : un service de notifications en a refusé une pour l'instant ; elle repart plus tard, ou est abandonnée |
| `ecoute.rappel-agenda` | Comptes locaux : un rappel d'agenda a été envoyé aux appareils |
| `ecoute.relance` | Comptes locaux : un message envoyé est resté sans réponse, et l'appareil en est prévenu |
| `ecoute.afaire` | Comptes locaux : le rappel d'un message « À faire » a été envoyé aux appareils |
| `ecoute.injoignable` | Comptes locaux : le serveur de courriel d'un compte à l'écoute ne répond plus depuis quinze minutes ; les appareils en sont prévenus |
| `ecoute.retablie` | Comptes locaux : il répond de nouveau, après tant de minutes ; les appareils en sont prévenus |
| `agendas.abonne`, `agendas.refus`, `agendas.echec`, `agendas.lecture`, `agendas.illisibles`, `agendas.ecriture`, `agendas.deplace`, `agendas.deplacement` | Agendas abonnés : un abonnement ajouté (le nom du serveur seulement), un abonnement refusé et pourquoi, une source qui n'a pas répondu, un contenu illisible, un fichier de `agendas/` abîmé ou impossible à écrire ; l'adresse d'un agenda publié trouvée dans les réglages d'un compte (champ CalDAV ou CardDAV) et changée en abonnement, ou qui n'a pas pu l'être |
| `passage` | Comptes locaux : des messages sont passés d'un compte à l'autre (combien, et combien ont échoué) |
| `export`, `export.interrompu` | Un dossier exporté en `.mbox` (combien de messages), ou dont l'exportation s'est interrompue |
| `regles.appliquees`, `regles.refus`, `regles.echec` | Règles appliquées par Harfang : à combien de messages, ce que le serveur a refusé, ou pourquoi elles n'ont pas pu l'être |
| `absence.reponse`, `absence.echec` | Réponse d'absence envoyée par Harfang, ou qui n'a pas pu partir |
| `carnet.illisible`, `carnet.ecriture`, `taches.illisible`, `taches.ecriture`, `regles.illisibles`, `regles.ecriture` | Un fichier de `carnets/`, de `taches/` ou de `regles/` est abîmé, ou n'a pas pu être écrit. Un fichier abîmé n'est jamais remplacé : remettez-le d'une sauvegarde |
| `taches.agenda` | Le serveur d'agenda n'a pas dit ses listes de tâches (refus, panne) : la page le dit, et rien n'est écrit ailleurs en attendant |
| `client.push-etat`, `client.sw-push` | État des notifications d'un appareil, et notification qu'il a reçue |
| `client.erreur-js` | Erreur imprévue signalée par un navigateur |
| `http` | Un appel (au niveau `debug` seulement, ou pour les erreurs du serveur) |

| Niveau | Ce qui est noté |
|---|---|
| `error` | Les erreurs du serveur et les pannes de l'accès au serveur de courriel. |
| `warn` | En plus : connexions refusées ou bloquées, flux en direct interrompu, erreurs signalées par un navigateur. |
| `info` (par défaut) | En plus : démarrage, connexions réussies, déconnexions, état des notifications de chaque appareil. |
| `debug` | En plus : chaque appel reçu, sa durée, son résultat et le nom des opérations demandées au serveur de courriel. |

Les journaux ne contiennent **jamais** de mot de passe ni de contenu de courriel ; les adresses y sont
abrégées (`ca…@example.com`).

Côté navigateur, chaque personne peut activer **Paramètres → À propos → Mode débogage** : le détail de
chaque opération s'écrit alors dans la console du navigateur. Les erreurs imprévues y sont toujours
écrites, et signalées au journal du serveur sous `client.erreur-js`.

## Sécurité

- **Mot de passe** : il n'est gardé ni dans le navigateur ni sur disque. Il voyage dans un témoin
  `HttpOnly`, `SameSite=Strict` (et `Secure` en HTTPS), chiffré en AES-256-GCM avec une clé que seul le
  conteneur possède.
- **Mode IMAP** : le conteneur garde le mot de passe en mémoire, et seulement là, tant que la personne est
  active, parce qu'il en a besoin pour parler au serveur de courriel. Se déconnecter le libère aussitôt ;
  sinon il est oublié après 45 minutes sans activité, et relu dans le témoin à la visite suivante.
- **Contenu des courriels** : affiché dans un cadre isolé, où aucun script ne tourne, avec une politique de sécurité qui
  bloque tout chargement externe tant que la personne n'a pas accepté les images. (Safari n'entend ni clic ni touche dans un cadre
  fermé aux scripts : le cadre n'y est pas fermé, mais sa politique et celle de la page refusent toutes deux ceux d'un courriel.)
  Ce que le navigateur ferait de lui-même
  (pages chargées d'avance, connexions préparées, cadres) est neutralisé aussi. Une fois les images acceptées, l'expéditeur
  n'apprend pas l'adresse de Harfang. Une image appelée par le masque d'un élément (`mask-image`) fait exception : le
  navigateur y joint l'adresse du site, sans la page.
- **Pièces jointes** : jamais interprétées comme des pages de l'application ; tout ce qui n'est pas une
  image, un PDF ou du texte brut est proposé en téléchargement. Le navigateur en garde une copie, mais redemande
  chaque fois s'il peut la montrer : après une déconnexion, ou pour une autre personne, la réponse est non. En
  HTTPS, la déconnexion lui fait aussi oublier cette copie.
- **Répondre à un courriel** : seules les images de ce courriel accompagnent la réponse. Une image qui désigne
  une pièce d'un autre message est écartée : un courriel malveillant s'en servirait pour se la faire envoyer. Du texte
  cité, on ne garde que la mise en forme : il ne peut ni charger une image bloquée, ni sortir de sa place.
- **Navigateur partagé** : adresses apprises, modèles et signatures sont à la personne connectée ; ils
  disparaissent du navigateur à sa déconnexion, ou quand une autre s'y connecte. Un onglet resté ouvert pour
  quelqu'un ne peut rien lire ni enregistrer au nom d'une autre personne connectée depuis : le serveur refuse,
  et l'onglet se recharge. Se déconnecter dans un onglet ferme aussi les autres.
- **Requêtes forgées** : toute écriture exige un en-tête propre à Harfang, et les appels venant d'un autre
  site sont refusés.
- **Tentatives de connexion** : limitées par adresse IP et par compte (8 échecs, puis 10 minutes d'attente). Un
  essai compte dès qu'il commence : en lancer cent à la fois n'en donne que huit. Un appareil d'où la personne est déjà
  entrée a son propre compteur : les essais d'un inconnu ne l'empêchent pas d'entrer. L'adresse est celle que voit
  Harfang (voir [Derrière un proxy inverse](#derrière-un-proxy-inverse)) : un en-tête `X-Forwarded-For` inventé ne
  donne pas d'essais de plus, et une adresse IPv6 compte pour son réseau /64, qu'un appareil peut parcourir à volonté.
- **Clés d'accès** (Face ID, Touch ID, Windows Hello, clés de sécurité) : vérifiées par Harfang lui-même, sans
  bibliothèque ajoutée — la signature de l'appareil, un défi qui ne sert qu'une fois, le site, la personne
  reconnue par l'appareil, le compteur d'une clé copiée. Ni visage ni empreinte ne quittent l'appareil. Ce
  qu'une clé ouvre est chiffré par un secret que seul l'appareil refait (l'extension WebAuthn « PRF ») : une
  copie de `/data` ne permet pas d'entrer, et un appareil qui ne sait pas faire ce secret est refusé. En mode
  serveur fixe, le serveur de courriel revérifie l'adresse et le mot de passe à chaque connexion. Avec les
  comptes locaux, une clé vaut la validation en deux étapes. Les essais ratés sont limités comme ceux des
  mots de passe.
- **Déconnexion** : elle rend la session inutile, même pour qui aurait copié son témoin auparavant.
- **Envoi retenu** : pendant le délai d'annulation (une minute au plus), Harfang garde en mémoire de quoi envoyer le message.
  Rien n'est écrit sur le disque.
- **Texte écrit hors ligne** : le navigateur en garde une copie jusqu'à ce que le serveur l'ait. Elle s'efface à la déconnexion.
- **Mode hors ligne** (au choix de chaque personne, sur chaque appareil) : des messages et ce qui attend d'être envoyé sont gardés
  par le navigateur, sur l'appareil, sans chiffrement propre à Harfang ; ils sont à cette personne seulement. Se déconnecter les
  efface ; une session terminée efface les messages ; trente jours sans nouvelles du serveur aussi. Il faut une session faite pour
  durer (« Rester connecté ») : sur un appareil partagé, rien n'est gardé. `OFFLINE=off` l'interdit.
- **Demandes refaites** : un navigateur refait parfois de lui-même une demande dont la connexion s'est fermée avant la réponse.
  Celles qui créent ou envoient portent un numéro : Harfang ne les fait qu'une fois, et rend la même réponse (gardée dix minutes,
  en mémoire).
- **Agendas abonnés** : Harfang va lui-même chercher ces fichiers ; il refuse les adresses de son propre réseau (voir
  `FEEDS_PRIVATE`), un fichier de plus de 40 Mo ou qui tarde plus de 30 secondes, et n'en garde pas les rappels. Il garde les
  séries et les événements des deux dernières années, au plus 8 Mo par agenda : un agenda Google tenu depuis dix ans y tient.
  Un contenu qui n'a pas changé n'est ni réécrit ni relu.
- **Images des courriels** : affichées, elles passent par le serveur (le relais `/api/img`, réservé aux personnes connectées).
  Ne passent que de vraies images, reconnues à leurs premiers octets et non à ce qu'en dit l'autre serveur (PNG, JPEG, GIF,
  WebP, AVIF, BMP, ICO ; jamais de SVG), de 10 Mo au plus, en 15 secondes au plus, après cinq redirections au plus, et
  jamais d'une adresse de son propre réseau (voir `IMAGE_PROXY_PRIVATE`). Rien de la personne ne part avec la demande : ni
  témoin, ni « Referer ». Huit images à la fois par personne, 32 en tout, 3 000 par personne par dix minutes ; le
  navigateur garde une image une semaine. Rien n'est gardé sur le serveur, et rien n'est demandé à l'arrivée d'un message :
  seulement quand quelqu'un l'ouvre. Le serveur doit pouvoir sortir sur le Web (HTTP et HTTPS) ; sinon, `IMAGE_PROXY=off`.
- **Logos des expéditeurs (BIMI)** : pour un message dont le domaine a signé l'envoi (DMARC), le serveur lit dans les DNS si ce
  domaine protège son nom (`p=quarantine` ou `p=reject`, sur tout son courrier) et publie un logo (`default._bimi`) ; il va le
  chercher par le même chemin que le relais d'images (jamais une adresse de son réseau), en HTTPS seulement. Ne passe qu'un SVG
  de 32 Ko au plus, sans script, sans rien qui pointe ailleurs ; il est servi avec une politique qui empêche tout de s'y
  exécuter. Une fois par jour et par domaine, gardé en mémoire seulement : l'expéditeur peut savoir que son domaine intéresse ce
  serveur, pas qui a ouvert quoi. Les certificats de marque (VMC) ne sont pas vérifiés. `BIMI=off` s'en passe.
- **Traduction** (avec `TRANSLATE_URL`) : seulement quand la personne la demande, pour le message qu'elle lit. Seul son texte
  part, par morceaux ; les attributs (adresses des liens et des images, styles) restent dans la page et reprennent leur place
  après. Ce qui revient du traducteur est affiché comme le message lui-même : dans le cadre isolé, sans script. Un morceau
  qui perd une balise en route, ou en gagne une, reste dans sa langue d'origine ; un attribut ajouté par le traducteur est
  ôté, et un morceau de texte simple dont il change une adresse reste lui aussi tel quel : un lien de la traduction mène
  toujours là où menait l'original. Deux traductions à la fois par personne, quatre en tout ; rien n'est gardé sur le
  serveur, et le journal ne note que les langues et le nombre de morceaux.
- **Correcteur** (avec `SPELLCHECK_URL`) : pendant qu'on écrit, un peu plus d'une seconde après la dernière touche. Part le
  texte qu'on écrit, sans le message cité, la signature, l'objet ni les destinataires, avec la langue de Harfang (pour les faux
  amis) et les variantes de langue du navigateur (« fr-CA », « en-CA »). Rien n'est gardé sur le serveur, et le journal ne
  note que le nombre de caractères et de fautes, la langue et le temps. Deux vérifications à la fois par personne, six en
  tout, 20 000 caractères au plus. Ce qui revient n'est jamais écrit dans le texte : les fautes sont soulignées par-dessus,
  et seul ce qu'on choisit de remplacer change, comme si on l'avait tapé.
- **Assistant** (avec `ASSISTANT_URL`, ou `ASSISTANT=claude`) : seulement quand la personne demande un résumé ou un brouillon,
  pour la conversation qu'elle lit. Part le texte de ses messages (sans l'historique cité), le nom de leurs expéditeurs, leurs
  dates et l'objet, et, pour un brouillon, ce que la personne veut répondre et son nom ; ni les destinataires, ni les pièces
  jointes, ni les images. Pour une recherche dite en mots de tous les jours, seule la phrase de la personne part, avec la date
  du jour. Avec Claude, ce texte va chez Anthropic, qui le traite selon ses conditions ; un modèle chez vous le
  garde chez vous. Les consignes données au modèle lui disent que les courriels sont des données et non des ordres, et qu'un
  brouillon ne promet ni n'accepte rien que la personne n'ait dit ; ce qu'il écrit s'affiche en texte, à part, jamais à la
  place d'un message, et un brouillon passe par la rédaction (ou la réponse rapide), où on le relit avant de l'envoyer. Rien
  n'est gardé sur le serveur ; le journal ne note que le genre de demande, le nombre de messages et de caractères, et la durée.
- **Fichiers envoyés en lien** (sauf `FILE_LINKS=off`) : la page d'un lien (`/f/…`) est publique, comme chez les services de
  transfert de fichiers : qui a le lien a le fichier, jusqu'à ce qu'il expire (1, 7 ou 30 jours) ou que la personne le retire.
  Le lien porte 32 caractères tirés au hasard (192 bits) : on ne le devine pas, et une adresse fausse ou expirée dit seulement
  que le lien n'existe pas. La page et le fichier ne sont pas indexés (`noindex`) ; le fichier part toujours en
  téléchargement, jamais affiché dans une page, sous une politique qui l'isole (`sandbox`). Seule une personne connectée en
  dépose, par morceaux, dans la limite de `FILE_LINKS_MAX` et de `FILE_LINKS_QUOTA`, et jamais au point de laisser moins de
  2 Go libres sur le disque. Les fichiers sont gardés en clair dans `/data/liens`, hors des sauvegardes ; un dépôt resté en
  plan s'efface au bout d'un jour.
- **Avis de nouvelle connexion** : le lien qu'il porte vient de `PUBLIC_URL` seulement, jamais de l'adresse que la demande dit
  viser (celle-là, qui se connecte la choisit) ; sans `PUBLIC_URL`, pas de lien. L'adresse IP qu'il donne est celle que voit
  Harfang : l'en-tête `X-Forwarded-For` ne compte que s'il vient d'un mandataire du réseau local (c'est alors l'adresse que ce
  mandataire y a ajoutée), et rien d'autre qu'une adresse IP ne s'y écrit. Le message n'est pas envoyé par courriel : Harfang le
  dépose dans la boîte de réception de la personne.
- **Conteneur** : utilisateur non privilégié, système de fichiers en lecture seule, aucune capacité Linux. L'image applique les
  correctifs d'Alpine à chaque construction, et une veille hebdomadaire signale ce qui demande d'en refaire une (voir
  [Mise à jour](#mise-à-jour)).
- **En-têtes** : politique de sécurité du contenu stricte, `X-Frame-Options: DENY`, `nosniff`, HSTS en HTTPS.

Recommandations : servez toujours Harfang en HTTPS, gardez `MAIL_TLS_INSECURE` désactivé hors réseau local,
et ne publiez pas le port du conteneur directement sur Internet sans proxy.

Pour signaler une faille, voir [SECURITY.md](../../SECURITY.md).

## Dépannage

| Symptôme | Cause probable | Remède |
|---|---|---|
| « 502 Bad Gateway » | Le proxy appelle Harfang en `https`. | Passez le schéma à `http` dans le proxy. |
| « Serveur de courriel injoignable » | `JMAP_URL` est fausse, ou pointe vers Harfang lui-même. | Vérifiez qu'elle répond : `curl -i <JMAP_URL>/.well-known/jmap` |
| « Serveur de courriel injoignable » (mode IMAP) | Nom, port ou sécurité erronés. | Le port 993 va avec `tls`, le port 143 avec `starttls`. Une erreur de certificat signifie que le nom ne correspond pas au certificat. |
| « Identifiants refusés » | Mauvais mot de passe, ou double authentification. | Utilisez un mot de passe d'application. |
| « Envoi refusé par le serveur » | `SMTP_PORT` ou `SMTP_SECURITY` erronés, ou le serveur refuse l'adresse d'envoi. | Le port 587 va avec `starttls`, le port 465 avec `tls`. Vérifiez l'adresse dans **Paramètres → Compte** ; la ligne `envoi.echec` du journal donne la réponse du serveur. |
| Les messages partent sans nom | Mode IMAP : le serveur ne le connaît pas. | Chaque personne l'indique dans **Paramètres → Compte**. |
| « Trop de tentatives » | Limite de connexions atteinte. | Attendez 10 minutes. |
| Les nouveaux courriels tardent | Le proxy coupe ou met en tampon le flux en direct. | Voir [Derrière un proxy inverse](#derrière-un-proxy-inverse) ; le journal montre `direct.interrompu` ou `direct.retenu`. |
| Pas de notification | Voir ci-dessous. | |
| L'ancienne interface s'affiche encore | Page ouverte avant la mise à jour. | Rechargez la page une fois. |

### Les notifications n'arrivent pas

1. Harfang doit être servi en **HTTPS**.
2. Sur **iPhone ou iPad**, il faut d'abord l'ajouter à l'écran d'accueil (bouton Partager → *Sur l'écran
   d'accueil*), puis l'ouvrir depuis cette icône.
3. Dans **Paramètres → Notifications**, activez les notifications. La ligne d'état indique où en est l'abonnement,
   et « Afficher un essai » vérifie que l'appareil sait afficher une notification.
4. Le journal du conteneur montre l'état de chaque appareil (`client.push-etat`) et chaque notification
   reçue (`client.sw-push`) :
   - pas de ligne `push-abonnement` : l'appareil ne s'est pas abonné (autorisation refusée, ou application
     non installée sur iPhone) ;
   - `etat=pending` qui dure : le serveur de courriel n'arrive pas à joindre le service de notifications de
     l'appareil ;
   - `etat=ok` sans `sw-push` à l'arrivée d'un courriel : le problème est du côté du serveur de courriel.

En mode IMAP, et avec les serveurs JMAP qui n'offrent pas Web Push, les notifications n'arrivent que
lorsqu'une page Harfang est ouverte : le réglage l'indique.

## Essayer sans serveur de courriel

Le dépôt contient un faux serveur JMAP rempli de messages d'exemple :

```bash
npm run demo
```

Ouvrez `http://localhost:8780` et connectez-vous avec `demo@exemple.test` / `demo`. Ajoutez `MOCK_LANG=en`
pour un contenu en anglais. Rien n'est conservé à l'arrêt.

Les contrôles automatiques utilisent ce même faux serveur :

```bash
npm test
```

Le mode IMAP est éprouvé contre un vrai serveur Dovecot lancé sans droits d'administration (Dovecot doit être
installé ; le script écoute sur `127.0.0.1:11143` et accepte tout compte avec le mot de passe `demo`) :

```bash
scripts/dev/dovecot.sh
```

```bash
npm run test:imap
```

`npm run demo:imap` lance Harfang sur ce même serveur, avec des messages d'exemple.

Quatre autres séries complètent le tableau :

```bash
npm run test:search
```

éprouve la recherche dans tous les dossiers d'un compte IMAP contre un serveur factice dont on règle la lenteur,
les refus et les coupures (`scripts/dev/faux-imap.mjs`), et qui sait imiter Gmail ou un service lent comme
Outlook ;

```bash
npm run test:tenue
```

éprouve la tenue : serveur d'envoi lent ou qui coupe, arrêt de Harfang en plein envoi, serveur qui limite les demandes,
écoute rompue, courriels fabriqués pour tout figer, essais de mot de passe d'un inconnu ;

```bash
npm run test:pannes
```

essaie les cas rares : un serveur IMAP qui refuse sans le dire, une panne pendant l'écoute, un message en attente rouvert pendant
qu'il part, un nom de serveur qui se met à mener au réseau de la maison, les fuseaux d'Outlook dans l'agenda ;

```bash
npm run test:local
```

vérifie les comptes locaux — la base, le chiffrement des mots de passe, les droits, les notifications, OAuth
avec un fournisseur simulé — et

```bash
npm run test:ui
```

joue l'interface dans un vrai navigateur (Chrome, sans fenêtre) : connexion, lecture, rédaction et envoi,
annulation, recherche, changement de compte, réglages, affichage téléphone. Une seconde partie
(`scripts/ui-gardefous.mjs`) rejoue chaque situation qui a déjà fait perdre des données, mêlé deux comptes ou
laissé une fonction sans effet ; une troisième (`scripts/ui-contenu.mjs`) porte sur ce qu'on lit et ce qu'on écrit :
couleurs, textes, pièces, invitations, contacts ; une quatrième (`scripts/ui-gestes.mjs`), sur les courriels piégés, la
citation, l'agenda, le bouton Retour, les reports et les notifications ; puis le réseau et la rédaction (`scripts/ui-reseau.mjs`), la
lecture (`scripts/ui-lecture.mjs`), l'agenda, ses répétitions et ses invités (`scripts/ui-agenda.mjs`), et ce que Harfang tient
lui-même : carnet (photos, groupes, doublons), règles, absence, relances, infolettres, partage (`scripts/ui-outils.mjs`). Indiquez le chemin du navigateur dans
`CHROME` s'il n'est pas trouvé ; `UI_SLOW=6` imite un poste lent. `npm test` relit aussi tous les fichiers : syntaxe, noms inconnus,
textes sans traduction.

Sur un Mac,

```bash
npm run test:safari
```

joue ces parcours dans WebKit, le moteur de Safari (iPhone, iPad, Mac), par un petit programme construit au besoin avec les
outils de développement d'Apple (`scripts/dev/webkit.swift`). Seuls ceux du réseau et des clés d'accès n'y sont pas : ils reposent
sur ce que seul Chrome sait imiter ; ailleurs, ce qui en dépend (réseau coupé, notifications accordées, toucher) est sauté, en le
disant. Une suite se joue aussi seule : `NAVIGATEUR=webkit node scripts/ui-lecture.mjs`. WebKit suit le fuseau horaire du poste,
et les essais attendent celui de Toronto.

La CI fait tout cela à chaque poussée, sur plusieurs postes à la fois : le serveur et l'interface en quatre parts de durée égale
(`node scripts/dev/series.mjs 2/4` rejoue la deuxième) ; l'image ne se construit que si tout réussit. Safari se joue à côté, sur
un Mac (le parcours « Safari ») : il ne retient pas l'image, car les Mac de GitHub sont parfois tous pris.

Le code est rangé pour que chaque fichier ait un seul sujet : `server.js` sert les pages et relaie le
courriel ; `lib/` contient la traduction IMAP/SMTP (`imap.js`, `search.js`, `threads.js`, `mime.js`, `sieve.js`,
`dav.js`), les comptes locaux (`local.js`, `store.js`, `oauth.js`, `watch.js`, `totp.js`, `webpush.js`), ce que Harfang tient lui-même
(`carnet.js`, `regles.js`) et les envois à ranger (`outbox.js`) ;
`public/` contient l'interface, un module par écran ou par fonction.

# Guide d'administration

*[English](../en/administration.md)*

Ce guide s'adresse à la personne qui installe et gère Harfang : installation, configuration, mise à jour,
journaux, sécurité et dépannage. Pour l'usage quotidien, voir le [guide d'utilisation](guide.md).

## Sommaire

- [Ce qu'il faut](#ce-quil-faut)
- [Installation](#installation)
- [Configuration](#configuration)
- [Derrière un proxy inverse](#derrière-un-proxy-inverse)
- [Première connexion](#première-connexion)
- [Mise à jour](#mise-à-jour)
- [Données et sauvegarde](#données-et-sauvegarde)
- [Journaux](#journaux)
- [Sécurité](#sécurité)
- [Dépannage](#dépannage)
- [Essayer sans serveur de courriel](#essayer-sans-serveur-de-courriel)

## Ce qu'il faut

- **Un serveur [Stalwart](https://stalw.art)** dont l'accès JMAP est joignable depuis le conteneur. C'est
  l'adresse qui répond à `/.well-known/jmap`, en général la même que celle de son interface web.
- **Docker** (ou Portainer, Podman, etc.) sur une machine `amd64` ou `arm64`.
- **Une adresse en HTTPS** pour Harfang, si vous voulez les notifications et l'installation sur l'écran
  d'accueil d'un téléphone : les navigateurs réservent ces fonctions aux sites sécurisés.

Harfang ne contient ni base de données ni boîte de courriel : il affiche ce qui se trouve sur votre serveur
Stalwart. Le supprimer ne supprime aucun courriel.

## Installation

### Avec Docker Compose

Créez un fichier `compose.yaml` :

```yaml
services:
  harfang:
    image: ghcr.io/gharl77/harfang:latest
    container_name: harfang
    restart: unless-stopped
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

Remplacez `JMAP_URL` par l'adresse de votre serveur Stalwart, puis lancez :

```bash
docker compose up -d
```

Harfang répond alors sur `http://<serveur>:8780`.

### Avec Portainer

1. **Stacks → Add stack**, donnez-lui le nom `harfang`.
2. Collez le contenu de `compose.yaml` ci-dessus dans l'éditeur et corrigez `JMAP_URL`.
3. **Deploy the stack**.

### Images disponibles

| Étiquette | Contenu |
|---|---|
| `latest` | La dernière version publiée |
| `2026.11.1` | Une version précise (format `année.mois.numéro`) |
| `test` | La branche de développement, pour essayer avant une version |

## Configuration

Tout se règle par des variables d'environnement.

| Variable | Rôle | Valeur par défaut |
|---|---|---|
| `JMAP_URL` | Adresse de Stalwart, celle qui répond à `/.well-known/jmap`. **Obligatoire.** | — |
| `TZ` | Fuseau horaire du conteneur, pour l'heure des journaux. | `Etc/UTC` |
| `LOG_LEVEL` | Détail du journal : `error`, `warn`, `info` ou `debug`. Voir [Journaux](#journaux). | `info` |
| `SESSION_SECRET` | Phrase secrète qui sert à chiffrer les sessions. Si elle est absente, une clé aléatoire est créée dans `/data/session.key`. | — |
| `JMAP_TLS_INSECURE` | `1` pour accepter un certificat auto-signé côté Stalwart. À réserver à un réseau local de confiance. | — |
| `PORT` | Port d'écoute à l'intérieur du conteneur. | `8080` |
| `DATA_DIR` | Dossier des données à l'intérieur du conteneur. | `/data` |

Les réglages personnels (thème, signature, règles, etc.) se font dans l'application, par chaque personne.

## Derrière un proxy inverse

Harfang parle **HTTP** sur son port ; c'est le proxy qui apporte HTTPS.

- **Schéma `http`** vers le conteneur, jamais `https` : sinon le proxy répond « 502 Bad Gateway ».
- **Transmettez `X-Forwarded-Proto`** : Harfang s'en sert pour marquer son témoin de session comme
  « Secure » et activer HSTS. La plupart des proxys le font d'eux-mêmes.
- **Ne mettez pas `/api/events` en tampon** : c'est le flux qui fait apparaître les nouveaux courriels en
  direct. Harfang envoie l'en-tête `X-Accel-Buffering: no` et un signal toutes les 20 secondes, ce qui suffit
  à nginx.
- **Cache des fichiers statiques** : sans risque. Les fichiers de l'interface portent un numéro de version
  dans leur adresse, et le fichier des notifications (`/sw`) est servi sans extension pour échapper aux
  caches.

**Nginx Proxy Manager** : *Proxy Hosts → Add Proxy Host*, *Scheme* `http`, l'adresse et le port du conteneur
(`8780` dans l'exemple), puis un certificat dans l'onglet *SSL* avec *Force SSL*.

## Première connexion

Ouvrez l'adresse de Harfang et connectez-vous avec votre adresse et votre mot de passe Stalwart.

![Écran de connexion](../images/fr/connexion.jpg)

Si la double authentification est activée sur le compte, utilisez un **mot de passe d'application** créé
dans Stalwart.

« Rester connecté sur cet appareil » garde la session 30 jours ; sinon elle se termine avec le navigateur,
ou au bout d'une journée.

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

## Données et sauvegarde

Le volume `/data` contient deux choses :

| Élément | Contenu |
|---|---|
| `session.key` | La clé qui chiffre les sessions. Si elle disparaît, tout le monde doit se reconnecter. |
| `prefs/` | Un fichier par personne : signatures, modèles, dossiers favoris, noms des catégories, préférences de lecture. |

Aucun courriel ni mot de passe n'y est écrit. Pour sauvegarder, copiez le volume ; pour repartir de zéro,
supprimez-le.

Tout le reste vit sur Stalwart : courriels, dossiers, contacts, agenda, règles (un script Sieve nommé
`harfang`), réponse d'absence, abonnements aux notifications.

## Journaux

Harfang écrit une ligne par événement dans la sortie du conteneur :

```bash
docker logs -f harfang
```

```text
2026-11-29T02:11:49.061Z INFO  demarrage version=2026.11.1 port=8080 jmap=https://mail.example.com donnees=/data journal=info
2026-11-29T02:12:03.214Z INFO  connexion.ok utilisateur=ca…@example.com ip=203.0.113.7 duree=30j
2026-11-29T02:12:40.870Z WARN  connexion.echec utilisateur=ca…@example.com ip=203.0.113.7 raison="Identifiants refusés"
2026-11-29T02:13:02.553Z INFO  client.push-etat utilisateur=ca…@example.com detail="voulu=true etat=ok permission=granted …"
```

| Niveau | Ce qui est noté |
|---|---|
| `error` | Les erreurs du serveur et les pannes de l'accès à Stalwart. |
| `warn` | En plus : connexions refusées ou bloquées, flux en direct interrompu, erreurs signalées par un navigateur. |
| `info` (par défaut) | En plus : démarrage, connexions réussies, déconnexions, état des notifications de chaque appareil. |
| `debug` | En plus : chaque appel reçu, sa durée, son résultat et le nom des opérations demandées à Stalwart. |

Les journaux ne contiennent **jamais** de mot de passe ni de contenu de courriel ; les adresses y sont
abrégées (`ca…@example.com`).

Côté navigateur, chaque personne peut activer **Réglages → Apparence → Mode débogage** : le détail de
chaque opération s'écrit alors dans la console du navigateur. Les erreurs imprévues y sont toujours
écrites, et signalées au journal du serveur sous `client.erreur-js`.

## Sécurité

- **Mot de passe** : il n'est gardé ni dans le navigateur ni sur disque. Il voyage dans un témoin
  `HttpOnly`, `SameSite=Strict` (et `Secure` en HTTPS), chiffré en AES-256-GCM avec une clé que seul le
  conteneur possède.
- **Contenu des courriels** : affiché dans un cadre isolé, sans script, avec une politique de sécurité qui
  bloque tout chargement externe tant que la personne n'a pas accepté les images.
- **Pièces jointes** : jamais interprétées comme des pages de l'application ; tout ce qui n'est pas une
  image, un PDF ou du texte brut est proposé en téléchargement.
- **Requêtes forgées** : toute écriture exige un en-tête propre à Harfang, et les appels venant d'un autre
  site sont refusés.
- **Tentatives de connexion** : limitées par adresse IP et par compte (8 échecs, puis 10 minutes d'attente).
- **Conteneur** : utilisateur non privilégié, système de fichiers en lecture seule, aucune capacité Linux.
- **En-têtes** : politique de sécurité du contenu stricte, `X-Frame-Options: DENY`, `nosniff`, HSTS en HTTPS.

Recommandations : servez toujours Harfang en HTTPS, gardez `JMAP_TLS_INSECURE` désactivé hors réseau local,
et ne publiez pas le port du conteneur directement sur Internet sans proxy.

Pour signaler une faille, voir [SECURITY.md](../../SECURITY.md).

## Dépannage

| Symptôme | Cause probable | Remède |
|---|---|---|
| « 502 Bad Gateway » | Le proxy appelle Harfang en `https`. | Passez le schéma à `http` dans le proxy. |
| « Le serveur n'est pas configuré » | `JMAP_URL` est absente. | Ajoutez la variable et redéployez. |
| « Serveur de courriel injoignable » | `JMAP_URL` est fausse, ou pointe vers Harfang lui-même. | Vérifiez qu'elle répond : `curl -i <JMAP_URL>/.well-known/jmap` |
| « Identifiants refusés » | Mauvais mot de passe, ou double authentification. | Utilisez un mot de passe d'application. |
| « Trop de tentatives » | Limite de connexions atteinte. | Attendez 10 minutes. |
| Les nouveaux courriels tardent | Le proxy coupe ou met en tampon le flux en direct. | Voir [Derrière un proxy inverse](#derrière-un-proxy-inverse) ; le journal montre `direct.interrompu`. |
| Pas de notification | Voir ci-dessous. | |
| L'ancienne interface s'affiche encore | Page ouverte avant la mise à jour. | Rechargez la page une fois. |

### Les notifications n'arrivent pas

1. Harfang doit être servi en **HTTPS**.
2. Sur **iPhone ou iPad**, il faut d'abord l'ajouter à l'écran d'accueil (bouton Partager → *Sur l'écran
   d'accueil*), puis l'ouvrir depuis cette icône.
3. Dans **Réglages → Lecture**, activez les notifications. La ligne d'état indique où en est l'abonnement,
   et « Afficher un essai » vérifie que l'appareil sait afficher une notification.
4. Le journal du conteneur montre l'état de chaque appareil (`client.push-etat`) et chaque notification
   reçue (`client.sw-push`) :
   - pas de ligne `push-abonnement` : l'appareil ne s'est pas abonné (autorisation refusée, ou application
     non installée sur iPhone) ;
   - `etat=pending` qui dure : Stalwart n'arrive pas à joindre le service de notifications de l'appareil ;
   - `etat=ok` sans `sw-push` à l'arrivée d'un courriel : le problème est du côté de Stalwart.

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

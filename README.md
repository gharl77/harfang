# Harfang

Webmail auto-hébergé pour un serveur [Stalwart](https://stalw.art), dans l'esprit des clients à trois volets : dossiers, liste des messages, volet de lecture. Un seul conteneur, aucune dépendance, interface en français et en anglais.

*Self-hosted webmail for a Stalwart server (JMAP): folders, message list and reading pane in one small container. The interface is available in French and English.*

## Ce que fait l'application

- **Lecture** : conversations regroupées, volet de lecture à droite ou en bas, images externes bloquées par défaut, pièces jointes (aperçu des images et PDF, téléchargement), impression, export `.eml`.
- **Tri** : supprimer, archiver, déplacer (menu ou glisser-déposer vers un dossier), indésirable, lu / non lu, indicateur — sur un message ou une sélection multiple, avec « Annuler ».
- **Rédaction** : nouveau message, répondre, répondre à tous, transférer, mise en forme, pièces jointes (bouton, glisser-déposer, coller), brouillons enregistrés automatiquement, signature, suggestions d'adresses.
- **Dossiers** : arborescence, compteurs, création, renommage, suppression, « tout marquer comme lu », vider la corbeille.
- **Recherche** dans le dossier courant ou partout ; filtres Non lus / Avec indicateur / Pièces jointes.
- **En direct** : les nouveaux courriels arrivent sans recharger (flux d'événements JMAP), notifications facultatives.
- **Organisation** : épingler, catégories de couleur, dossiers favoris, expéditeurs bloqués ou approuvés, règles de classement, recherche avancée (`de:` `à:` `objet:` `avant:` `après:` `pj`).
- **Contacts et agenda** : carnet d'adresses du serveur, vue mensuelle et événements simples.
- **Réglages** : liste, lecture, rédaction (signature par adresse, modèles, annulation de l'envoi), réponse d'absence.
- **Au quotidien** : notifications même application fermée, invitations de calendrier, désabonnement en un clic, aperçu des pièces jointes, images dans le texte.
- **Confort** : thème clair / sombre, densité, raccourcis clavier (`?` pour la liste), mise en page adaptée au téléphone, installable comme application.

## Mise en route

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
      JMAP_URL: https://mail.example.com   # l'adresse de Stalwart
    volumes:
      - harfang-data:/data

volumes:
  harfang-data:
```

L'image est privée : le serveur Docker doit d'abord être connecté à `ghcr.io` (dans Portainer : *Registries → Add registry → Custom*, adresse `ghcr.io`, votre nom d'utilisateur GitHub et un jeton ayant le droit `read:packages`).

Ouvrez ensuite `http://<serveur>:8780` et connectez-vous avec votre adresse et votre mot de passe Stalwart (ou un **mot de passe d'application** si la double authentification est activée).

| Variable | Rôle |
| --- | --- |
| `JMAP_URL` | Adresse de Stalwart, celle qui répond à `/.well-known/jmap`. Obligatoire. |
| `JMAP_TLS_INSECURE=1` | Accepte un certificat auto-signé côté Stalwart. À éviter hors réseau local. |
| `SESSION_SECRET` | Clé de chiffrement des sessions. Sinon, une clé est créée dans `/data/session.key`. |
| `PORT` | Port d'écoute dans le conteneur (8080). |

Derrière un proxy inverse, servez l'application en HTTPS et transmettez `X-Forwarded-Proto` ; le flux `/api/events` ne doit pas être mis en tampon.

## Sécurité

- Le mot de passe n'est jamais gardé dans le navigateur ni sur disque : il voyage dans un témoin `HttpOnly`, `SameSite=Strict`, chiffré (AES-256-GCM) avec une clé que seul le conteneur possède.
- Le HTML des courriels est affiché dans un cadre isolé, sans script, avec une politique qui bloque tout chargement externe tant que vous n'avez pas accepté les images.
- Les pièces jointes ne sont jamais interprétées comme des pages de l'application.
- Les tentatives de connexion sont limitées par adresse IP.

## Essayer sans serveur de courriel

```bash
npm run demo
```

Lance un faux serveur JMAP avec des messages d'exemple, puis Harfang sur `http://localhost:8780` (compte `demo@exemple.test`, mot de passe `demo`). `npm test` exécute les contrôles de bout en bout sur ce même faux serveur.

## Versions

Format `année.mois.numéro` (voir [CHANGELOG.md](CHANGELOG.md)). La branche `main` publie l'image `latest`, la branche `dev` l'image `test`, et chaque étiquette de version sa propre image.

## Limites connues

Une seule boîte par session. Les événements récurrents de l'agenda s'affichent mais ne se modifient pas. Les réglages personnels (signatures, modèles, favoris, catégories) sont gardés dans le volume `/data` du conteneur et suivent l'utilisateur d'un appareil à l'autre. Les règles passent par un script Sieve nommé `harfang` ; s'il en existe un autre actif, Harfang demande avant de le remplacer.

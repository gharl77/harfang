# Connexion par Microsoft ou Google, pas à pas

*[English](../en/oauth.md)*

Outlook.com, Hotmail et Microsoft 365 n'acceptent plus de mot de passe pour lire le courriel depuis un autre
logiciel. Ils demandent que la personne s'identifie chez eux, puis remettent à Harfang un jeton. Gmail offre
la même méthode, mais accepte aussi un mot de passe d'application, plus simple à mettre en place.

Pour que cela fonctionne, **vous** devez d'abord déclarer votre Harfang auprès du fournisseur. C'est gratuit,
cela se fait une fois, et cela prend une quinzaine de minutes. Ce guide vous y conduit.

> **État de cette fonction.** Le parcours a été vérifié de bout en bout avec un fournisseur simulé, pas
> encore avec les vrais services de Microsoft et de Google. Les étapes ci-dessous suivent leur documentation ;
> les libellés de leurs consoles changent parfois. Si une étape bloque, la ligne `compte.refus` du journal du
> conteneur donne la raison exacte.

## Ce qu'il vous faut

- Harfang en mode **comptes locaux** (ni `JMAP_URL` ni `IMAP_HOST`).
- Une **adresse en HTTPS** pour Harfang, par exemple `https://harfang.example.com`. Les fournisseurs
  refusent une adresse en `http://`, sauf `http://localhost`.
- Cette adresse dans la variable `PUBLIC_URL`.

L'**adresse de retour** que vous aurez à saisir chez le fournisseur est toujours :

```text
<PUBLIC_URL>/api/oauth/callback
```

Par exemple `https://harfang.example.com/api/oauth/callback`. Elle doit être recopiée exactement, sans barre
oblique à la fin.

## Microsoft : Outlook.com, Hotmail, Microsoft 365

### 1. Inscrire l'application

1. Ouvrez le [centre d'administration Microsoft Entra](https://entra.microsoft.com) et connectez-vous avec un
   compte Microsoft (un compte personnel suffit).
2. Allez dans **Identité → Applications → Inscriptions d'applications**, puis **Nouvelle inscription**.
3. **Nom** : `Harfang`, ou ce que vous voulez ; c'est ce que les gens verront sur l'écran de consentement.
4. **Types de comptes pris en charge** :
   - pour des adresses `@outlook.com`, `@hotmail.com`, `@live.com` : *Comptes dans un annuaire
     d'organisation et comptes Microsoft personnels* ;
   - pour une seule organisation Microsoft 365 : *Comptes dans cet annuaire d'organisation uniquement*.
5. **URI de redirection** : choisissez la plateforme **Web** et collez l'adresse de retour.
6. Cliquez sur **Inscrire**.

### 2. Relever l'identifiant

Sur la page **Vue d'ensemble** de l'application, copiez l'**ID d'application (client)** : c'est la valeur de
`OAUTH_MICROSOFT_CLIENT_ID`. Si vous avez choisi une seule organisation, copiez aussi l'**ID de l'annuaire
(locataire)** : c'est la valeur de `OAUTH_MICROSOFT_TENANT`.

### 3. Créer le secret

1. **Certificats et secrets → Nouveau secret client**.
2. Donnez-lui une description et une durée. Notez la date d'expiration : passé ce jour, il faudra en créer
   un nouveau et mettre à jour Harfang.
3. Copiez tout de suite la **Valeur** (et non l'« ID de secret ») : elle ne sera plus affichée. C'est la
   valeur de `OAUTH_MICROSOFT_CLIENT_SECRET`.

### 4. Autoriser la lecture et l'envoi

1. **API autorisées → Ajouter une autorisation**.
2. Onglet **API utilisées par mon organisation**, cherchez **Office 365 Exchange Online**.
3. **Autorisations déléguées** : cochez `IMAP.AccessAsUser.All` et `SMTP.Send`.
4. Ajoutez aussi, sous **Microsoft Graph → Autorisations déléguées** : `offline_access`, `openid`, `email`.
5. Dans une organisation, un administrateur peut cliquer sur **Accorder le consentement de l'administrateur**
   pour éviter que chacun ait à le donner.

Dans une organisation Microsoft 365, vérifiez aussi qu'IMAP et l'envoi authentifié (SMTP AUTH) sont activés
pour les boîtes concernées : ils sont parfois désactivés par défaut.

### 5. Brancher Harfang

```yaml
    environment:
      PUBLIC_URL: https://harfang.example.com
      OAUTH_MICROSOFT_CLIENT_ID: "00000000-0000-0000-0000-000000000000"
      OAUTH_MICROSOFT_CLIENT_SECRET: "la-valeur-du-secret"
      # OAUTH_MICROSOFT_TENANT: "identifiant-de-l-organisation"   # seulement pour une seule organisation
```

Redéployez. Dans Harfang, **Paramètres → Comptes de courriel → Ajouter un compte de courriel** propose alors
« Outlook.com, Hotmail, Microsoft 365 » dans la liste des fournisseurs.

![L'ajout d'un compte de courriel](../images/fr/ajout-compte.jpg)

Choisissez-le, donnez un titre et une couleur au compte, puis **Ajouter** : vous êtes conduit chez Microsoft
pour vous identifier et accepter, puis ramené dans Harfang, le compte ouvert.

## Google : Gmail

Avant de commencer : un **mot de passe d'application** donne le même résultat sans rien de ce qui suit
(voir le [guide d'administration](administration.md#serveurs-de-courriel)). La connexion Google n'a d'intérêt
que si vous ne voulez pas de mot de passe d'application.

1. Ouvrez la [console Google Cloud](https://console.cloud.google.com) et créez un **projet**.
2. **API et services → Bibliothèque** : activez l'**API Gmail**.
3. **API et services → Écran de consentement OAuth** : type **Externe**, un nom, votre adresse. Dans les
   **champs d'application**, ajoutez `https://mail.google.com/`. Dans **Utilisateurs de test**, ajoutez les
   adresses Gmail qui se connecteront.
4. **API et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**.
   Dans **URI de redirection autorisés**, collez l'adresse de retour.
5. Copiez l'**ID client** et le **code secret du client**.

```yaml
    environment:
      PUBLIC_URL: https://harfang.example.com
      OAUTH_GOOGLE_CLIENT_ID: "000000000000-xxxxxxxx.apps.googleusercontent.com"
      OAUTH_GOOGLE_CLIENT_SECRET: "le-code-secret"
```

Deux choses à savoir tant que l'application Google reste « en test » : seuls les utilisateurs de test peuvent
se connecter, et Google leur redemande de s'identifier **tous les sept jours**. Pour lever ces limites, il
faut « publier » l'application, et Google exige alors une vérification pour l'accès au courriel. Quand Google
redemande de s'identifier, le compte le dit dans Harfang : **Se reconnecter** suffit, ses réglages restent.

### Agenda et contacts Google (facultatif)

Avec un mot de passe d'application, Google ne laisse lire ni l'agenda ni les contacts : son agenda ne peut alors
que s'afficher, en lecture seule, par son « adresse secrète au format iCal » (bouton **Ajouter mon Google Agenda**
dans les réglages du compte). La connexion Google, elle, peut relier l'agenda et les contacts, **modifiables**
depuis Harfang :

1. Dans le même projet, **API et services → Bibliothèque** : activez l'**API CalDAV** et l'**API Google
   Contacts CardDAV**.
2. **Écran de consentement OAuth → champs d'application** : ajoutez `https://www.googleapis.com/auth/calendar`
   et `https://www.googleapis.com/auth/carddav`.
3. Ajoutez la variable :

```yaml
      OAUTH_GOOGLE_AGENDA: "on"
```

À la connexion, Google demande alors la permission pour le courriel, l'agenda et les contacts ; on peut refuser
l'agenda ou les contacts, Harfang ne relie que ce qui est permis. Un compte connecté avant : **Paramètres →
Comptes de courriel → Régler → Se reconnecter**.

Ce lien avec l'agenda et les contacts de Google n'a été vérifié qu'avec un serveur simulé.

## Si ça ne fonctionne pas

| Ce que vous voyez | Cause probable | Remède |
|---|---|---|
| Le fournisseur n'apparaît pas dans la liste | `PUBLIC_URL` ou l'identifiant client manquent. | Vérifiez les variables et redéployez. L'état du service, dans l'administration, indique si l'adresse publique est connue. |
| Chez le fournisseur : « l'URI de redirection ne correspond pas » | L'adresse de retour n'est pas exactement celle enregistrée. | Comparez-les caractère par caractère : `https`, pas de barre finale, bon nom de domaine. |
| « Le fournisseur a refusé la connexion » | Secret erroné ou expiré, ou autorisations manquantes. | Recréez le secret ; revérifiez l'étape des autorisations. |
| « Le serveur de courriel a refusé la connexion obtenue du fournisseur » | Le jeton est bon mais la boîte n'accepte pas IMAP. | Microsoft 365 : activez IMAP et SMTP AUTH pour la boîte. |
| « Cette demande de connexion a expiré » | Plus de quinze minutes entre le départ et le retour, ou Harfang a redémarré entre-temps. | Recommencez l'ajout du compte. |
| Tout fonctionne puis s'arrête au bout de quelques jours | Application Google « en test », ou secret Microsoft expiré. | Voir plus haut ; puis **Se reconnecter**, dans les réglages du compte. |
| « Le fournisseur refuse l'accès à cet agenda ou à ces contacts » | API CalDAV ou CardDAV non activée dans le projet, champ d'application absent de l'écran de consentement, ou permission refusée à la connexion. | Activez les deux API et ajoutez les champs d'application, puis **Se reconnecter** en permettant l'accès. |

Dans tous les cas, le journal du conteneur (`docker logs harfang`) contient une ligne `compte.refus` avec la
réponse exacte du fournisseur.

## Ce que Harfang garde

Jamais votre mot de passe Microsoft ou Google : il ne le voit pas. Il garde un **jeton de renouvellement**,
chiffré comme les mots de passe des autres comptes, qui lui permet d'obtenir des jetons d'accès d'une heure.
Vous pouvez le révoquer à tout moment depuis votre compte Microsoft ou Google, dans la liste des applications
autorisées ; il suffira ensuite de **Se reconnecter** depuis les réglages du compte dans Harfang.

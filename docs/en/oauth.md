# Signing in through Microsoft or Google, step by step

*[Français](../fr/oauth.md)*

Outlook.com, Hotmail and Microsoft 365 no longer accept a password for reading mail from other software. They
ask the person to sign in with them, then hand Harfang a token. Gmail offers the same method, but also
accepts an app password, which is simpler to set up.

For this to work, **you** must first declare your Harfang to the provider. It is free, done once, and takes
about fifteen minutes. This guide walks you through it.

> **Status of this feature.** The flow has been checked end to end with a simulated provider, not yet against
> Microsoft's and Google's real services. The steps below follow their documentation; the labels in their
> consoles change from time to time. If a step blocks, the `compte.refus` line of the container log gives the
> exact reason.

## What you need

- Harfang in **local accounts** mode (neither `JMAP_URL` nor `IMAP_HOST`).
- An **HTTPS address** for Harfang, for example `https://harfang.example.com`. Providers refuse an `http://`
  address, except `http://localhost`.
- That address in the `PUBLIC_URL` variable.

The **redirect address** you will enter at the provider is always:

```text
<PUBLIC_URL>/api/oauth/callback
```

For example `https://harfang.example.com/api/oauth/callback`. It must be copied exactly, with no trailing
slash.

## Microsoft: Outlook.com, Hotmail, Microsoft 365

### 1. Register the application

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com) and sign in with a Microsoft account
   (a personal one is enough).
2. Go to **Identity → Applications → App registrations**, then **New registration**.
3. **Name**: `Harfang`, or whatever you like; it is what people see on the consent screen.
4. **Supported account types**:
   - for `@outlook.com`, `@hotmail.com`, `@live.com` addresses: *Accounts in any organizational directory and
     personal Microsoft accounts*;
   - for a single Microsoft 365 organization: *Accounts in this organizational directory only*.
5. **Redirect URI**: choose the **Web** platform and paste the redirect address.
6. Click **Register**.

### 2. Note the identifier

On the application's **Overview** page, copy the **Application (client) ID**: it is the value of
`OAUTH_MICROSOFT_CLIENT_ID`. If you chose a single organization, also copy the **Directory (tenant) ID**: it
is the value of `OAUTH_MICROSOFT_TENANT`.

### 3. Create the secret

1. **Certificates & secrets → New client secret**.
2. Give it a description and a lifetime. Note the expiry date: after that day you will have to create a new
   one and update Harfang.
3. Copy the **Value** right away (not the “Secret ID”): it will not be shown again. It is the value of
   `OAUTH_MICROSOFT_CLIENT_SECRET`.

### 4. Allow reading and sending

1. **API permissions → Add a permission**.
2. **APIs my organization uses** tab, search for **Office 365 Exchange Online**.
3. **Delegated permissions**: tick `IMAP.AccessAsUser.All` and `SMTP.Send`.
4. Also add, under **Microsoft Graph → Delegated permissions**: `offline_access`, `openid`, `email`.
5. In an organization, an administrator can click **Grant admin consent** so that people do not each have to
   give it.

In a Microsoft 365 organization, also check that IMAP and authenticated sending (SMTP AUTH) are enabled for
the mailboxes concerned: they are sometimes off by default.

### 5. Connect Harfang

```yaml
    environment:
      PUBLIC_URL: https://harfang.example.com
      OAUTH_MICROSOFT_CLIENT_ID: "00000000-0000-0000-0000-000000000000"
      OAUTH_MICROSOFT_CLIENT_SECRET: "the-secret-value"
      # OAUTH_MICROSOFT_TENANT: "organization-id"   # only for a single organization
```

Redeploy. In Harfang, **Settings → Mail accounts → Add a mail account** then offers “Outlook.com, Hotmail,
Microsoft 365” in the list of providers.

![Adding a mail account](../images/en/ajout-compte.jpg)

Choose it, give the account a title and a color, then **Add**: you are taken to Microsoft to sign in and
accept, then brought back to Harfang with the account open.

## Google: Gmail

Before you start: an **app password** gives the same result with none of what follows (see the
[administration guide](administration.md#mail-servers)). Google sign-in is only worth it if you do not want
an app password.

1. Open the [Google Cloud console](https://console.cloud.google.com) and create a **project**.
2. **APIs & Services → Library**: enable the **Gmail API**.
3. **APIs & Services → OAuth consent screen**: type **External**, a name, your address. In **Scopes**, add
   `https://mail.google.com/`. In **Test users**, add the Gmail addresses that will sign in.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. In
   **Authorized redirect URIs**, paste the redirect address.
5. Copy the **Client ID** and the **Client secret**.

```yaml
    environment:
      PUBLIC_URL: https://harfang.example.com
      OAUTH_GOOGLE_CLIENT_ID: "000000000000-xxxxxxxx.apps.googleusercontent.com"
      OAUTH_GOOGLE_CLIENT_SECRET: "the-client-secret"
```

Two things to know while the Google application stays “in testing”: only test users can sign in, and Google
makes them sign in again **every seven days**. Lifting these limits means “publishing” the application, and
Google then requires a verification for mail access.

## If it does not work

| What you see | Likely cause | Fix |
|---|---|---|
| The provider is not in the list | `PUBLIC_URL` or the client ID is missing. | Check the variables and redeploy. The service status, in the administration, says whether the public address is known. |
| At the provider: “redirect URI mismatch” | The redirect address is not exactly the registered one. | Compare them character by character: `https`, no trailing slash, right domain name. |
| “The provider refused the sign-in” | Wrong or expired secret, or missing permissions. | Create the secret again; recheck the permissions step. |
| “The mail server refused the sign-in obtained from the provider” | The token is good but the mailbox does not accept IMAP. | Microsoft 365: enable IMAP and SMTP AUTH for the mailbox. |
| “This sign-in request has expired” | More than fifteen minutes between leaving and coming back, or Harfang restarted in between. | Add the account again. |
| Everything works, then stops after a few days | Google application “in testing”, or Microsoft secret expired. | See above. |

In every case, the container log (`docker logs harfang`) contains a `compte.refus` line with the provider's
exact answer.

## What Harfang keeps

Never your Microsoft or Google password: it does not see it. It keeps a **refresh token**, encrypted like the
passwords of the other accounts, which lets it obtain one-hour access tokens. You can revoke it at any time
from your Microsoft or Google account, in the list of authorized applications; the account will then ask to
be added to Harfang again.

# Administration guide

*[Français](../fr/administration.md)*

This guide is for whoever installs and runs Harfang: installation, configuration, updates, logs, security
and troubleshooting. For day-to-day use, see the [user guide](guide.md).

## Contents

- [What you need](#what-you-need)
- [Installation](#installation)
- [Configuration](#configuration)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [First sign-in](#first-sign-in)
- [Updating](#updating)
- [Data and backup](#data-and-backup)
- [Logs](#logs)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Trying it without a mail server](#trying-it-without-a-mail-server)

## What you need

- **A [Stalwart](https://stalw.art) server** whose JMAP endpoint is reachable from the container. That is
  the address that answers `/.well-known/jmap`, usually the same as its web interface.
- **Docker** (or Portainer, Podman, etc.) on an `amd64` or `arm64` machine.
- **An HTTPS address** for Harfang, if you want notifications and Home Screen installation on a phone:
  browsers only allow these on secure sites.

Harfang holds no database and no mailbox: it displays what lives on your Stalwart server. Removing it does
not remove any email.

## Installation

### With Docker Compose

Create a `compose.yaml` file:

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

Replace `JMAP_URL` with the address of your Stalwart server, then start it:

```bash
docker compose up -d
```

Harfang now answers on `http://<server>:8780`.

### With Portainer

1. **Stacks → Add stack**, name it `harfang`.
2. Paste the `compose.yaml` content above into the editor and fix `JMAP_URL`.
3. **Deploy the stack**.

### Available images

| Tag | Content |
|---|---|
| `latest` | The latest published version |
| `2026.11.1` | A specific version (`year.month.number` format) |
| `test` | The development branch, to try things before a release |

## Configuration

Everything is set through environment variables.

| Variable | Purpose | Default |
|---|---|---|
| `JMAP_URL` | Address of Stalwart, the one that answers `/.well-known/jmap`. **Required.** | — |
| `TZ` | Container time zone, for the time shown in logs. | `Etc/UTC` |
| `LOG_LEVEL` | Log detail: `error`, `warn`, `info` or `debug`. See [Logs](#logs). | `info` |
| `SESSION_SECRET` | Secret phrase used to encrypt sessions. Without it, a random key is created in `/data/session.key`. | — |
| `JMAP_TLS_INSECURE` | `1` to accept a self-signed certificate on the Stalwart side. Only for a trusted local network. | — |
| `PORT` | Listening port inside the container. | `8080` |
| `DATA_DIR` | Data folder inside the container. | `/data` |

Personal settings (theme, signature, rules, etc.) are made in the application, by each person.

## Behind a reverse proxy

Harfang speaks **HTTP** on its port; the proxy provides HTTPS.

- **`http` scheme** towards the container, never `https`: otherwise the proxy answers “502 Bad Gateway”.
- **Forward `X-Forwarded-Proto`**: Harfang uses it to mark its session cookie as “Secure” and turn on HSTS.
  Most proxies do this on their own.
- **Do not buffer `/api/events`**: this is the stream that makes new mail appear live. Harfang sends the
  `X-Accel-Buffering: no` header and a signal every 20 seconds, which is enough for nginx.
- **Static file caching**: safe. Interface files carry a version number in their address, and the
  notification file (`/sw`) is served without an extension so caches leave it alone.

**Nginx Proxy Manager**: *Proxy Hosts → Add Proxy Host*, *Scheme* `http`, the container address and port
(`8780` in the example), then a certificate in the *SSL* tab with *Force SSL*.

## First sign-in

Open Harfang's address and sign in with your Stalwart address and password.

![Sign-in screen](../images/en/connexion.jpg)

If two-factor authentication is enabled on the account, use an **app password** created in Stalwart.

“Stay signed in on this device” keeps the session for 30 days; otherwise it ends with the browser, or after
one day.

## Updating

```bash
docker compose pull
```

```bash
docker compose up -d
```

In Portainer: open the stack, **Update the stack**, tick **Re-pull image**, then confirm.

Pages that are already open detect the new version and reload on their own as soon as it is not disruptive;
if someone is writing, a banner offers to reload.

## Data and backup

The `/data` volume holds two things:

| Item | Content |
|---|---|
| `session.key` | The key that encrypts sessions. If it disappears, everyone must sign in again. |
| `prefs/` | One file per person: signatures, templates, favorite folders, category names, reading preferences. |

No email and no password is written there. To back up, copy the volume; to start over, delete it.

Everything else lives on Stalwart: email, folders, contacts, calendar, rules (a Sieve script named
`harfang`), out-of-office reply, notification subscriptions.

## Logs

Harfang writes one line per event to the container output:

```bash
docker logs -f harfang
```

```text
2026-11-29T02:11:49.061Z INFO  demarrage version=2026.11.1 port=8080 jmap=https://mail.example.com donnees=/data journal=info
2026-11-29T02:12:03.214Z INFO  connexion.ok utilisateur=ca…@example.com ip=203.0.113.7 duree=30j
2026-11-29T02:12:40.870Z WARN  connexion.echec utilisateur=ca…@example.com ip=203.0.113.7 raison="Identifiants refusés"
2026-11-29T02:13:02.553Z INFO  client.push-etat utilisateur=ca…@example.com detail="voulu=true etat=ok permission=granted …"
```

Event names are in French. The main ones:

| Event | Meaning |
|---|---|
| `demarrage`, `arret` | Service start and stop |
| `connexion.ok`, `connexion.echec`, `connexion.bloquee` | Sign-in succeeded, failed, or blocked by the attempt limit |
| `deconnexion` | Sign-out |
| `direct.interrompu` | The live update stream to Stalwart was cut |
| `amont`, `jmap.refus` | Stalwart was unreachable or refused a request |
| `client.push-etat`, `client.sw-push` | Notification status of a device, and a notification it received |
| `client.erreur-js` | An unexpected error reported by a browser |
| `http` | One request (only at `debug` level, or for server errors) |

| Level | What is logged |
|---|---|
| `error` | Server errors and failures reaching Stalwart. |
| `warn` | Also: refused or blocked sign-ins, interrupted live stream, errors reported by a browser. |
| `info` (default) | Also: start-up, successful sign-ins, sign-outs, notification status of each device. |
| `debug` | Also: every request received, its duration, its result and the names of the operations sent to Stalwart. |

Logs **never** contain a password or any email content; addresses are shortened (`ca…@example.com`).

On the browser side, each person can turn on **Settings → Appearance → Debug mode**: the detail of every
operation is then written to the browser console. Unexpected errors are always written there, and reported
to the server log as `client.erreur-js`.

## Security

- **Password**: it is stored neither in the browser nor on disk. It travels in an `HttpOnly`,
  `SameSite=Strict` cookie (`Secure` over HTTPS), encrypted with AES-256-GCM using a key only the container
  holds.
- **Email content**: shown in an isolated frame, without scripts, under a security policy that blocks every
  external load until the person accepts images.
- **Attachments**: never interpreted as pages of the application; anything that is not an image, a PDF or
  plain text is offered as a download.
- **Forged requests**: every write requires a Harfang-specific header, and calls coming from another site
  are refused.
- **Sign-in attempts**: limited per IP address and per account (8 failures, then a 10-minute wait).
- **Container**: unprivileged user, read-only file system, no Linux capabilities.
- **Headers**: strict content security policy, `X-Frame-Options: DENY`, `nosniff`, HSTS over HTTPS.

Recommendations: always serve Harfang over HTTPS, keep `JMAP_TLS_INSECURE` off outside a local network, and
do not expose the container port directly to the Internet without a proxy.

To report a vulnerability, see [SECURITY.md](../../SECURITY.md).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| “502 Bad Gateway” | The proxy calls Harfang over `https`. | Set the scheme to `http` in the proxy. |
| “The server is not configured” | `JMAP_URL` is missing. | Add the variable and redeploy. |
| “Mail server unreachable” | `JMAP_URL` is wrong, or points to Harfang itself. | Check that it answers: `curl -i <JMAP_URL>/.well-known/jmap` |
| “Incorrect username or password” | Wrong password, or two-factor authentication. | Use an app password. |
| “Too many attempts” | Sign-in limit reached. | Wait 10 minutes. |
| New mail is slow to appear | The proxy cuts or buffers the live stream. | See [Behind a reverse proxy](#behind-a-reverse-proxy); the log shows `direct.interrompu`. |
| No notification | See below. | |
| The old interface still shows | Page opened before the update. | Reload the page once. |

### Notifications do not arrive

1. Harfang must be served over **HTTPS**.
2. On **iPhone or iPad**, first add it to the Home Screen (Share button → *Add to Home Screen*), then open
   it from that icon.
3. In **Settings → Reading**, turn notifications on. The status line shows where the subscription stands,
   and “Show a test” checks that the device can display a notification.
4. The container log shows the status of each device (`client.push-etat`) and each notification received
   (`client.sw-push`):
   - no `push-abonnement` line: the device did not subscribe (permission denied, or app not installed on
     iPhone);
   - `etat=pending` that lasts: Stalwart cannot reach the device's notification service;
   - `etat=ok` with no `sw-push` when mail arrives: the problem is on the Stalwart side.

## Trying it without a mail server

The repository includes a fake JMAP server filled with sample messages:

```bash
npm run demo
```

Open `http://localhost:8780` and sign in with `demo@exemple.test` / `demo`. Add `MOCK_LANG=en` for English
content. Nothing is kept when it stops.

The automated checks use the same fake server:

```bash
npm test
```

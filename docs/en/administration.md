# Administration guide

*[Français](../fr/administration.md)*

This guide is for whoever installs and runs Harfang: installation, configuration, updates, logs, security
and troubleshooting. For day-to-day use, see the [user guide](guide.md).

## Contents

- [What you need](#what-you-need)
- [Installation](#installation)
- [Configuration](#configuration)
- [Mail servers](#mail-servers)
- [Local accounts and several mailboxes](#local-accounts-and-several-mailboxes)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [First sign-in](#first-sign-in)
- [Updating](#updating)
- [Data and backup](#data-and-backup)
- [Logs](#logs)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Trying it without a mail server](#trying-it-without-a-mail-server)

## What you need

- **A mail server** reachable from the container, either:
  - a **JMAP** server ([Stalwart](https://stalw.art), Fastmail, Cyrus…) — the address that answers
    `/.well-known/jmap`, usually the same as its web interface; or
  - an **IMAP** server for reading and an **SMTP** server for sending (Dovecot, mailcow, Mailu, Gmail,
    iCloud, most hosting providers).

  JMAP gives the most complete experience; see [Mail servers](#mail-servers) for the differences.
- **Docker** (or Portainer, Podman, etc.) on an `amd64` or `arm64` machine.
- **An HTTPS address** for Harfang, if you want notifications and Home Screen installation on a phone:
  browsers only allow these on secure sites.

Harfang holds no database and no mailbox: it displays what lives on your mail server. Removing it does not
remove any email.

## Installation

### With Docker Compose

Create a `compose.yaml` file:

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

Choose how Harfang reaches the mail, by editing the `environment` block:

- **Local accounts** — remove the `JMAP_URL` line. Each person signs in to Harfang and attaches their own
  mail accounts; this is the mode to choose for several mailboxes or several providers. See
  [Local accounts](#local-accounts-and-several-mailboxes).
- **One JMAP server for everyone** — keep `JMAP_URL` and set it to your server.
- **One IMAP/SMTP server for everyone** — replace `JMAP_URL` with `IMAP_HOST` and `SMTP_HOST`
  (see [Mail servers](#mail-servers)).

Then start it:

```bash
docker compose up -d
```

Harfang now answers on `http://<server>:8780`.

### With Portainer

1. **Stacks → Add stack**, name it `harfang`.
2. Paste the `compose.yaml` content above into the editor and set the address of your mail server.
3. **Deploy the stack**.

### Available images

| Tag | Content |
|---|---|
| `latest` | The latest published version |
| `2026.12.19` | A specific version (`year.month.number` format) |
| `test` | The development branch, to try things before a release |

### Building the image yourself

You do not need to: the published image is ready to use. To build from the source, for example to try a
change:

```bash
git clone https://github.com/gharl77/harfang.git
```

```bash
cd harfang
```

```bash
docker build -t harfang:local .
```

Then use `image: harfang:local` in your `compose.yaml`. The build starts from `node:24-alpine`, installs the
three libraries of `package.json` — IMAP, sending, and Anthropic's for the assistant —, with what they depend
on, as `package-lock.json` pins them (`npm ci --omit=dev --ignore-scripts`: nothing else is
downloaded and no install script runs), then copies `server.js`, `lib/` and `public/`. The database uses the
SQLite built into Node, so there is nothing to compile. Node 24 or later is required.

To build for another processor family than your machine's (a Raspberry Pi from a PC, for example):

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t harfang:local .
```

Without Docker, Harfang also runs directly with Node 24: `npm ci --omit=dev`, then `node server.js` with the
same environment variables and `DATA_DIR` pointing to a writable folder.

## Configuration

Everything is set through environment variables.

| Variable | Purpose | Default |
|---|---|---|
| `TZ` | Container time zone, for the time shown in logs and the time of the backup. | `Etc/UTC` |
| `LOG_LEVEL` | Log detail: `error`, `warn`, `info` or `debug`. See [Logs](#logs). | `info` |
| `SESSION_SECRET` | Secret phrase used to encrypt sessions. Without it, a random key is created in `/data/session.key`. | — |
| `MAIL_TLS_INSECURE` | `1` to accept a self-signed certificate on the mail server. Only for a trusted local network. (`JMAP_TLS_INSECURE` is still accepted.) | — |
| `PORT` | Listening port inside the container. | `8080` |
| `DATA_DIR` | Data folder inside the container. | `/data` |
| `UPDATE_CHECK` | `off`: do not ask GitHub, once a day, whether a new version of Harfang is out. Nothing is sent but the running version. The page says so once per version, then in “About”; with local accounts, to administrators only. | `on` in the Docker image |
| `BACKUP` | `off` to make no backup at night (see [Data and backup](#data-and-backup)). | — |
| `BACKUP_COPY` | Also copy each nightly backup elsewhere: the path of a folder mounted in the container (another disk, a network share), or the `https://` address of a WebDAV folder (Nextcloud, a NAS…). See **Copy elsewhere** in [Data and backup](#data-and-backup). With local accounts, it can also be set in **Settings → Administration**. | — |
| `BACKUP_COPY_USER`, `BACKUP_COPY_PASSWORD` | The user name and password of the `BACKUP_COPY` WebDAV folder. | — |
| `BACKUP_PASSPHRASE` | A passphrase (12 characters or more) that encrypts the `BACKUP_COPY` copies. Without it they do not open: keep it somewhere else. | — |
| `ADDRESS_BOOK` | `off` so that Harfang does not keep an address book itself when the mail server offers none. | — |
| `TASKS` | `off` so that Harfang does not deal with [tasks](guide.md#tasks): the module then shows only if the JMAP server offers them itself. Otherwise, Harfang goes through the calendar server (CalDAV) if it keeps tasks, or keeps them itself. | — |
| `RULES` | `off` so that Harfang does not apply rules, blocked and safe senders and the out-of-office reply itself when the mail server offers none. | — |
| `FEEDS` | `off` to forbid subscribing to a calendar by its address (`.ics`). | — |
| `SETUP_CODE` | The setup code asked at first launch when done from the Internet ([Local accounts](#local-accounts-and-several-mailboxes)). Without it, Harfang draws one at random and writes it to the log. | (random) |
| `MAIL_PRIVATE` | `on` to let everyone add a mail, contacts or calendar server on your home network. | — |
| `HOME_ASSISTANT` | `off` to keep Home Assistant from reading people's day ([Home Assistant](#home-assistant)). Local accounts only. | — |
| `FEEDS_PRIVATE` | `on` to allow subscribing to an address on the local network (a home server, for instance). By default, Harfang refuses to fetch a calendar on its own network, redirections included: a booby-trapped address must not let it knock there. | — |
| `OFFLINE` | `off` not to offer the [offline mode](guide.md#offline): no device keeps messages then, and what a device kept is erased the next time it opens. | — |
| `IMAGE_PROXY` | `off` to let each device fetch email images itself, instead of having them go through the Harfang server (see [Security](#security)). The sender then sees the device's address and browser. | — |
| `BIMI` | `off` not to look up verified senders' logos (see [Security](#security)). | — |
| `TRANSLATE_URL` | Address of a [LibreTranslate](#translation-libretranslate) that will translate messages on request: `http://libretranslate:5000`. Without it, Harfang does not offer to translate. | — |
| `TRANSLATE_KEY` | The API key, if that LibreTranslate asks for one (`LT_API_KEYS`). | — |
| `SPELLCHECK_URL` | Address of a [LanguageTool](#spelling-and-grammar-languagetool) that will underline mistakes as people write: `http://languagetool:8010`. Without it, the browser's own spellchecker does the work. | — |
| `SPELLCHECK_USER`, `SPELLCHECK_KEY` | The account and API key, for a LanguageTool that asks for them (LanguageTool Premium). | — |
| `ASSISTANT_URL` | Address of a language model server that follows the “chat completions” API (Ollama, llama.cpp, LM Studio, vLLM…) for [the assistant](#assistant-summaries-and-drafts): `http://ollama:11434/v1`. Without it (and without `ASSISTANT=claude`), Harfang offers no assistant. | — |
| `ASSISTANT_MODEL` | The model: `llama3.2`, for instance (required with `ASSISTANT_URL`). With Claude, `claude-opus-5-5` unless set. | — |
| `ASSISTANT_KEY` | That server's key, if it asks for one. | — |
| `ASSISTANT` | `claude` to have the assistant go through Claude, from Anthropic, with `ANTHROPIC_API_KEY`; `off` to do without it even when `ASSISTANT_URL` is given. | — |
| `ANTHROPIC_API_KEY` | With `ASSISTANT=claude`: the Anthropic API key. | — |
| `ASSISTANT_MAX_CHARS` | What one request may send to the model, in characters (2,000 to 400,000): of a long conversation, the most recent messages, up to that. | `24000` |
| `IMAGE_PROXY_PRIVATE` | `on` to allow images from an address on the local network. By default, the image relay refuses addresses of its own network, redirections included: an email must not be able to use it to knock on a door from the inside. | — |
| `FILE_LINKS` | `off` not to offer [sending a large file as a link](guide.md#writing). Otherwise Harfang keeps those files in `/data/liens` until they expire (1, 7 or 30 days, as the sender chooses), and the message carries a public link to download them: see [Security](#security). | — |
| `FILE_LINKS_MAX` | The size allowed for a file sent as a link: `2G`, `500M`, or a number of bytes. | `2G` |
| `FILE_LINKS_QUOTA` | What one person can keep in all as files sent as links (at least `FILE_LINKS_MAX`). Whatever happens, Harfang leaves 2 GB free on the disk. | `10G` |
| `PUBLIC_URL` | The address people use to reach Harfang: `https://harfang.example.com`. Files sent as links use it for their link, as does the new sign-in notice. Without it, a link takes the address of the page it is sent from (if that is a local-network address, the editor warns that only your devices will open it), and the notice has no link. Required for [OAuth](#signing-in-through-microsoft-or-google-oauth). | — |

Then **one** of the two groups below, depending on your mail server — or **neither**, to let each person
sign in to Harfang and attach several mail accounts (see
[Local accounts](#local-accounts-and-several-mailboxes)).

**JMAP server**

| Variable | Purpose | Default |
|---|---|---|
| `JMAP_URL` | Address of the server: `https://mail.example.com` (Harfang then looks for `/.well-known/jmap`), or the full address of its session resource when the provider gives one. | — |
| `CALDAV_URL` | Optional: the calendar service (CalDAV) of the same server, for **tasks**, when the JMAP server does not offer them itself but its CalDAV calendar keeps some. Harfang signs in there with the same access as for JMAP; it looks for `/.well-known/caldav` at this address. Without it, Harfang keeps the tasks itself. | — |

**IMAP and SMTP servers**

| Variable | Purpose | Default |
|---|---|---|
| `IMAP_HOST` | Name of the IMAP server. | — |
| `IMAP_PORT` | IMAP port. | `993` |
| `IMAP_SECURITY` | `tls`, `starttls` or `none`. | `tls` on port 993, otherwise `starttls` |
| `SMTP_HOST` | Name of the server used to send. | same as `IMAP_HOST` |
| `SMTP_PORT` | Sending port. | `587` |
| `SMTP_SECURITY` | `tls`, `starttls` or `none`. | `tls` on port 465, otherwise `starttls` |
| `SMTP_AUTH` | `login` to sign in to the sending server with the person's own credentials, `none` for a local relay that asks for none. | `login` |
| `SIEVE_HOST`, `SIEVE_PORT`, `SIEVE_SECURITY` | Rules service (ManageSieve). Defaults: the IMAP server, port `4190`, `starttls`. The password is only sent over an encrypted connection: a service that offers none is refused, except with `SIEVE_SECURITY=none`. `SIEVE_HOST=off` never offers rules. | 
| `CARDDAV_URL`, `CALDAV_URL` | Addresses of the contacts and calendar service of the same provider, signed in with the same credentials. Without the first one, Harfang keeps the address book itself (see `ADDRESS_BOOK`); without the second one, the calendar is hidden. | —
| `MAIL_INDEX_LIMIT` | Upper limit, in messages, of the in-memory index of one account. Beyond it, the folders visited longest ago are forgotten and read again when needed. | `600000`
| `MAIL_MEMORY` | `off` to keep no memory of each account's folders on disk (see `memoire/` in [Data and backup](#data-and-backup)): after each start, everything is then read again from the server. | — |
| `MAIL_DOMAIN` | Domain added to build the sending address when people sign in with a bare user name (`alex` → `alex@example.com`). | — |

If both `JMAP_URL` and `IMAP_HOST` are set, JMAP is used. If neither is set, Harfang runs with local
accounts. `none` sends passwords in clear text: keep it for
a server on the same machine.

Personal settings (theme, signature, rules, etc.) are made in the application, by each person.

### Translation (LibreTranslate)

Harfang can translate a message on request, through a [LibreTranslate](https://docs.libretranslate.com/) installed next to it:
a free translator that runs at home, without sending anything elsewhere. Add it to the same Compose file, then give Harfang
its address:

```yaml
services:
  harfang:
    # … as above, with:
    environment:
      TRANSLATE_URL: http://libretranslate:5000

  libretranslate:
    image: libretranslate/libretranslate:latest
    container_name: libretranslate
    restart: unless-stopped
    environment:
      LT_LOAD_ONLY: en,fr,es,de       # the languages you want: less memory, faster start
      LT_UPDATE_MODELS: "true"
    volumes:
      - libretranslate-models:/home/libretranslate/.local   # the models, so they are not downloaded again

volumes:
  libretranslate-models:
```

On its first start, LibreTranslate downloads its language models (a few hundred MB per language): translation is offered once
it answers. It does not need to be published on the Internet, nor an open port: Harfang talks to it on the Compose network.
Without a graphics card, a long message can take a minute; Harfang waits up to two minutes per request. If LibreTranslate asks
for keys (`LT_API_KEYS`), give Harfang one with `TRANSLATE_KEY`. Limits (`LT_CHAR_LIMIT`, `LT_BATCH_LIMIT`) are no trouble:
Harfang then sends less at a time, and what still goes beyond stays in the original language.

Only the text of the message being read goes to the translator, in pieces: neither link and image addresses, nor styles, nor
recipients. Nothing is kept, by Harfang or by LibreTranslate. An address elsewhere (a public service) would send that text
out of your home: prefer your own.

### Spelling and grammar (LanguageTool)

Harfang can underline spelling, grammar and style mistakes as people write, through a
[LanguageTool](https://dev.languagetool.org/http-server) installed next to it: a free checker that knows French, English and
many other languages. Add it to the same Compose file, then give Harfang its address:

```yaml
services:
  harfang:
    # … as above, with:
    environment:
      SPELLCHECK_URL: http://languagetool:8010

  languagetool:
    image: erikvl87/languagetool:latest
    container_name: languagetool
    restart: unless-stopped
    environment:
      Java_Xms: 512m
      Java_Xmx: 1g       # the memory it may take
```

LanguageTool does not need to be published on the Internet, nor an open port: Harfang talks to it on the Compose network. It
starts in about a minute and takes up to a gigabyte of memory; the first check in a language is a little slower. This image
comes from the community; any other that serves LanguageTool's `/v2/check` API will do.

LanguageTool's public service (`https://api.languagetool.org`) works too, within its limits; LanguageTool Premium
(`https://api.languagetoolplus.com`) needs its account: `SPELLCHECK_USER` (the account's address) and `SPELLCHECK_KEY` (the
API key). What people write would then leave your home: prefer your own.

Only the text being written goes to the checker, without the quoted message or the signature; nothing is kept, and the log
only notes the number of characters and mistakes, the language and the time. Everyone can turn it off in
**Settings → Writing**.

### Home Assistant

With local accounts, each person can create, in **Settings → Home Assistant**, a token that only allows reading, at
`GET /api/maison` (header `Authorization: Bearer hf_…`), a summary of their day: unread per account, unread from a few chosen
senders, today's events and tasks, “To do” messages, follow-ups. Numbers only, unless the person allows senders, subjects
and titles. Only a hash of the token is kept (database settings); eight refused tokens in a row from one address block it
for ten minutes (log: `maison.refus`). The figures come from listened-to accounts (closed-app notifications); a day read
more than ten minutes ago is read again for the next time. The token follows the person's sessions: changing their password, "Sign out other devices" or a reset by the
administrator remove it (Home Assistant then asks for the new one). `HOME_ASSISTANT=off` closes this door. Behind a reverse proxy,
`/api/maison` must pass like the rest of `/api/`. Home Assistant reads it through the
[Harfang integration](https://github.com/gharl77/harfang-homeassistant), installed from its Marketplace.

### Assistant (summaries and drafts)

Harfang can summarize a conversation and suggest a reply draft, when the person reading asks for it. It is off until you choose
a language model, in one of these two ways.

**A model running at home**, behind a server that follows the “chat completions” API: Ollama, llama.cpp, LM Studio, vLLM…
Nothing leaves your home. With Ollama, in the same Compose file:

```yaml
services:
  harfang:
    # … as above, with:
    environment:
      ASSISTANT_URL: http://ollama:11434/v1
      ASSISTANT_MODEL: llama3.2

  ollama:
    image: ollama/ollama:latest
    container_name: ollama
    restart: unless-stopped
    volumes:
      - ollama:/root/.ollama   # the models, so they are not downloaded again

volumes:
  ollama:
```

Then download the model, once: `docker exec ollama ollama pull llama3.2`. Ollama does not need to be published on the
Internet, nor an open port: Harfang talks to it on the Compose network. Without a graphics card, a summary can take a minute;
Harfang waits up to three minutes for the answer to begin, then two minutes between two pieces. A model that “thinks” out loud
(`<think>…</think>`) does so without being seen.

**Claude, from Anthropic**: better summaries and drafts, but the text of the messages concerned then goes to Anthropic (see
[Security](#security)). It needs an API key, created in Anthropic's console:

```yaml
    environment:
      ASSISTANT: claude
      ANTHROPIC_API_KEY: sk-ant-…
```

Harfang goes through Anthropic's official library (`@anthropic-ai/sdk`, in the image; it only loads with `ASSISTANT=claude`).
It takes `claude-opus-5-5`, unless `ASSISTANT_MODEL` names another one (`claude-haiku-5-5`, faster and cheaper, for instance);
`ANTHROPIC_BASE_URL` sends the requests through a gateway, if you have one. Anthropic bills each request, according to the
length of the conversation sent and of what is written.

Either way, a request sends the text of the messages of the conversation being read, without the quoted history or the
recipients, the most recent first, up to `ASSISTANT_MAX_CHARS` characters; what the model writes reaches the page as it is
written, and nothing is kept. One request at a time per person, three in all. Each person can hide the assistant
(Settings → Reading → “Offer to summarize a conversation and draft a reply”). A refusal from the model (key, model not found, overload, conversation too long) shows in
the page and, with its reason, in the log (`assistant.refus`).

**Search by describing**: with the assistant, the advanced search offers a line to describe what you are looking for in everyday
words. Only that sentence goes to the model, with today's date; it returns the search fields (sender, recipient, subject,
words, dates, attachment), which the person checks before running the search. The model sees no message and searches nothing
itself: the search runs as usual, on the mail server.

## Mail servers

### What each mode offers

| | JMAP | IMAP and SMTP |
|---|---|---|
| Reading, folders, search, flags, categories, pin | yes | yes |
| Conversations | built by the server | built by Harfang from message headers |
| Writing, drafts, attachments, sending | yes | yes |
| New mail live while a page is open | yes | yes (inbox) |
| Notifications when Harfang is closed | if the server offers Web Push (Stalwart does) | no |
| Rules, blocked and safe senders | by the server, if it offers Sieve; otherwise by Harfang | by the server, if it offers ManageSieve (Dovecot, Cyrus, mailcow…); otherwise by Harfang (Gmail, iCloud…) |
| Contacts | the server's, if it offers any; otherwise an address book kept by Harfang | those of a CardDAV address (iCloud, mailcow, Nextcloud, Radicale…); otherwise an address book kept by Harfang (Gmail…) |
| Calendar | if the server offers one | if a CalDAV address is given (iCloud, mailcow, Nextcloud, Radicale… — not Gmail, whose calendar is followed as a subscribed calendar, through its iCal address) |
| Tasks | the server's, if it offers them; otherwise those of its CalDAV calendar (`CALDAV_URL`), if it keeps some; otherwise, a list kept by Harfang | those of the CalDAV address, if it keeps some (Nextcloud, Radicale, mailcow…); otherwise, a list kept by Harfang (Gmail…) |
| Out-of-office reply | by the server, if it offers one; otherwise by Harfang | by the server, if it offers ManageSieve; otherwise by Harfang |
| Follow-ups (“if nobody replies”) | yes | if the server accepts keywords (Gmail, Dovecot… — not Outlook) |
| Storage used | if the server reports it | if the server reports it |
| Send later | if the server can hold a message (Stalwart can) | no |
| Sharing a folder with someone on the same server | if the server offers it (Stalwart does), looking the person up in its directory; a calendar too | if the server knows access rights (ACL: Dovecot with its `acl` plugin, Cyrus…), giving the person's address |
| Display name and sending address | from the server | set by each person in **Settings → Account** |

Harfang shows only what the server can do: sections that do not apply are hidden or explained.

In IMAP mode, Harfang opens one connection per account, another per open page (live new mail), and up to two more
during a search in all folders, given back a minute later. If the server refuses them, the search runs on the
first one, one folder at a time.

### Examples

**Stalwart** — the server Harfang is developed and tested against.

```yaml
      JMAP_URL: https://mail.example.com
```

**Fastmail** — sign in with your address and an **API token** (Fastmail settings → *Privacy & Security* →
*API tokens*) in place of the password. Harfang notices that the password is refused and presents it as a
token.

```yaml
      JMAP_URL: https://api.fastmail.com/jmap/session
```

**Dovecot, mailcow, Mailu and most hosting providers**

```yaml
      IMAP_HOST: mail.example.com
      SMTP_HOST: mail.example.com
```

**Gmail** — requires two-step verification and an [app password](https://myaccount.google.com/apppasswords),
used in place of the account password.

```yaml
      IMAP_HOST: imap.gmail.com
      SMTP_HOST: smtp.gmail.com
```

**iCloud Mail** — requires an app-specific password created at account.apple.com.

```yaml
      IMAP_HOST: imap.mail.me.com
      SMTP_HOST: smtp.mail.me.com
```

**Microsoft 365, Outlook.com and Hotmail** no longer accept a password over IMAP. They work through a
provider sign-in (OAuth), available with local accounts: see
[Signing in through Microsoft or Google](#signing-in-through-microsoft-or-google-oauth).

### What has been verified

The automated checks run against Stalwart's protocol (JMAP) and against a real Dovecot server (IMAP), with
and without the optional IMAP extensions; contacts, calendar and tasks over CalDAV against a real Radicale server. The other servers above follow the same standards and are expected
to work, but have not each been tried: if one misbehaves, the container log (`LOG_LEVEL=debug`) shows which
operation was refused.

### Good to know in IMAP mode

- **Snoozed messages** wait in a folder named “Snoozed” (“Reportés” in French) on the mail server and come
  back to the inbox at the chosen time when a Harfang page is open or when the account is set to listen
  while Harfang is closed; otherwise at the next opening.
- **Memory**: Harfang keeps an index of each opened folder in memory (dates, flags, and the headers of the
  most recent messages) to sort, page and group conversations quickly. Nothing of it is written to disk; it
  is rebuilt after a restart. Count a few hundred megabytes for very large mailboxes.
- **First opening** of a folder holding tens of thousands of messages takes a few seconds; afterwards only
  the changes are read.
- **Connections**: two per account to read and file, plus one to listen to the inbox. The folder on screen keeps its
  own; the other serves Sent (for conversations) and the other folders, and goes back to the server after three minutes
  without use. A server that refuses the second one does without: everything then goes through a single connection, as
  before. The first conversations of the list are read ahead, without being marked as read, and their text stays in memory
  (at most 16 MB per account): they open without asking the server anything.
- **Folders**: Drafts, Sent and Trash are created at first sign-in if the server has none.
- **Shared mailboxes**: Harfang shows the namespaces the server announces for other people's mailboxes and
  public folders (the `NAMESPACE` command; with Dovecot, a `namespace` of type `shared` and ACL rights). A
  mailbox named after an address (“info@example.com”) also becomes a sending address: the SMTP server must
  let the person send from it. (In JMAP mode: the accounts the server's session opens to the person,
  besides their own.)
- **Message counts**: some services (Outlook, Microsoft 365, Exchange) give them only folder by folder. They then
  arrive little by little after opening; a folder is counted again as soon as you act in it, otherwise every five
  minutes.
- **Sent copies**: Harfang files a copy of each sent message in Sent — except with Gmail, which does it
  itself.
- **Contacts and calendar** go through CardDAV and CalDAV; if they are slow, mail does not wait for them. An
  invitation you add is stored there as written, without its guests or its reminders. Harfang reads and writes the fields it shows
  (name, emails, phones, organization, note; title, time, place, description, reminder, repetition, guests) and leaves the rest of a card
  or an event untouched. Invitations go out by email, from Harfang: it asks the calendar server not to write to the guests itself.
  With local accounts, the two addresses are entered when adding the mail account, and can be
  changed afterwards in its settings.
- **Rules** go through a ManageSieve service next to the IMAP server, if there is one. Folders are named the way the server names
  them, whatever its folder separator.
- **Without ManageSieve**, Harfang applies the rules itself, when a message arrives and it is open, or at all times if the account is
  set to listen. They therefore do not hold for your other mail programs when Harfang is not running. It only touches messages that
  arrived after the rules were created, and does not come back to them. An out-of-office reply is sent at most once a week to each person,
  never more than forty times a day, nor to a list, a robot or anyone who does not write directly.
- **Categories and pins** are stored as IMAP keywords. A few servers refuse custom keywords; Harfang then
  says so.

## Local accounts and several mailboxes

Leave out both `JMAP_URL` and `IMAP_HOST`, and Harfang keeps its own accounts: each person signs in to
Harfang, then attaches as many mail accounts as they like — a Stalwart mailbox and a Gmail one, for example —
and switches between them from a bar of colored badges.

```yaml
    environment:
      TZ: America/Toronto
    volumes:
      - harfang-data:/data
```

![First launch](../images/en/premier-lancement.jpg)

- **First launch**: the first person to open Harfang creates the **administrator** account. Do this right
  after starting the container. From your home network nothing else is asked; from the Internet (through the
  reverse proxy), Harfang also asks for its **setup code**, written in its log while no account exists
  (`docker logs harfang`, line `installation.code`), or the one you set with `SETUP_CODE`. That way nobody
  else takes the administrator's place on a brand-new Harfang.
- **People**: the administrator creates the others in **Settings → Administration**, and can change their
  role, disable them, reset their password or delete them. The last administrator cannot remove their own
  rights.
- **Mail accounts**: each person adds their own in **Settings → Mail accounts** — a JMAP server, Gmail,
  iCloud, Fastmail or any IMAP server — and gives each one a title and a badge color. Harfang checks the
  credentials before saving. The administrator cannot read other people's mail.
- **Allowed servers**: by default anyone may add any server. In **Settings → Administration** the
  administrator can restrict the others to a list of server names. Remember that Harfang connects to the
  servers people enter. An address on your home network or on this server itself (router, Home Assistant,
  Docker…) is refused anyway to people other than the administrator, unless its name is in that list (an IP
  address can go there too), or with `MAIL_PRIVATE=on`. The check is made again at each connection: if a
  server's name starts leading to your home network, Harfang refuses and writes it to the log
  (`comptes.adresse-privee`); add that name to the list to allow it. A home server already in use before version
  2026.12.18 keeps working. The addresses a JMAP, calendar or contacts server announces, and its redirects, do
  not lead to your home network either, unless that server is on it itself.
- **Invitations**: instead of choosing someone's password yourself, create an invitation link in
  **Settings → Administration**. The person picks their own user name and password; the link works once and
  expires after seven days.
- **Two-step verification**: each person can turn it on in **Settings → Profile and security** (a 6-digit code
  from an authenticator app, plus eight recovery codes). If someone loses their phone, the administrator can
  remove it from their account.
- **Sign-in log**: the last sign-ins, accepted and refused, with their address, are listed at the bottom of
  **Settings → Administration**.
- **Service status**: the top of **Settings → Administration** shows the version, uptime, memory used, the
  number of listening accounts and subscribed devices, the latest notifications sent and the recent warnings
  — the first place to look when something seems wrong.
- **Speed**: below it, **Speed, last 24 hours** tells, for each mail server, how long people wait to open Harfang,
  show a list, open an email, search and send: the usual time (the median) and the “slow” time (nine times out of ten,
  the wait is shorter). The first figure is measured in the browser, network included; in brackets, the share of
  Harfang and the mail server. A wait during which the page was hidden does not count. Nothing in it says who or what:
  a kind of request and a time. The first list after a start is noted apart. The same figures go to the log every six
  hours (`vitesse.jour`), with or without local accounts, and are kept from one start to the next in `vitesse.json`.
- **Backup and restore**: the same page downloads a consistent copy of the database, and restores one. A
  restore asks for your password, replaces everything — people, mail accounts, security settings — and closes
  every session, including those opened before the backup; the previous database is kept in the volume as `harfang.db.avant-restauration`.
  Restored on another server, or with another `SESSION_SECRET`, the accounts set to listen while Harfang is
  closed must be switched on again.
- **Coming from a fixed-server installation**: keep the same `/data` volume and remove `JMAP_URL` (or
  `IMAP_HOST`). When a person adds the mail account they used before, their signatures, templates, favorites
  and preferences are picked up again.
- **All inboxes**: with two accounts or more, a first badge shows the recent arrivals of every inbox
  together, with a search across all accounts; a message can be read, archived or deleted from there, and a
  click opens it in its own account.
- **Notifications while Harfang is closed**: with local accounts, Harfang sends them itself, for every kind
  of account — Gmail and other IMAP servers included. Each person chooses, account by account, **“Notify me
  of new mail on this account while Harfang is closed”** (Settings → Mail accounts → Set up), then turns
  notifications on for each device (Settings → Notifications). One device is notified for all the listening
  accounts; the notification names the sender and, in parentheses, the account, and a click opens the message. Each device
  chooses what it shows, from “no details” to the text of the message.

  If the mail server of a listening account has not answered for fifteen minutes, the devices are told (except during
  their quiet hours), then told when it is back; the log says `ecoute.injoignable`, then `ecoute.retablie`. While the
  person has no subscribed device, listening goes on (rules, tidying, snoozed mail, Home Assistant), but Harfang reads no
  message text and sends nothing. To keep no connection at all, turn the option off.

  This has a cost, which is why it is a choice: to listen while the person is away, Harfang keeps a second
  copy of that account's password, encrypted with a key of the server rather than with the person's own key.
  Someone who copied the whole `/data` volume could read it. Accounts where the option is off keep the full
  protection described below. The option is removed when the mail server refuses the password, and when an
  administrator resets the person's password.

  Harfang needs outbound HTTPS access to the browsers' notification services (Apple, Google, Mozilla). The
  content of a notification is encrypted for the device and cannot be read by those services, and what the device does not
  want to show is not sent to it. `PUSH_CONTACT` (a `mailto:` or `https:` address) names who runs this installation to them. A device
  is no longer notified once someone signs out on it, chooses “Sign out my other devices” or changes the
  password; without “Stay signed in”, once its session ends.

![Administration](../images/en/administration.jpg)

### Signing in through Microsoft or Google (OAuth)

Outlook.com, Hotmail and Microsoft 365 no longer accept a password over IMAP; Gmail accepts an app password
but also offers this method. The person signs in at the provider, which hands Harfang a token: Harfang never
sees the password. This needs local accounts, an HTTPS address, and a one-time registration of your Harfang
with the provider.

| Variable | Purpose |
|---|---|
| `PUBLIC_URL` | The address people use to reach Harfang, for example `https://harfang.example.com`. Required for OAuth. |
| `OAUTH_MICROSOFT_CLIENT_ID` | Application (client) ID from Microsoft. Adds “Outlook.com, Hotmail, Microsoft 365” to the providers. |
| `OAUTH_MICROSOFT_CLIENT_SECRET` | Client secret, if you registered a “Web” application. |
| `OAUTH_MICROSOFT_TENANT` | `common` (default) for any Microsoft account, or your organization's tenant ID. |
| `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET` | From Google. Adds “Gmail (Google sign-in)”. |
| `OAUTH_GOOGLE_AGENDA` | `on`: Google sign-in also links the calendar and contacts, editable (see the [step-by-step guide](oauth.md#google-calendar-and-contacts-optional)). |

**Microsoft**: in the [Microsoft Entra admin center](https://entra.microsoft.com), *App registrations → New
registration*. Choose the account types you want to allow, and add the redirect URI
`<PUBLIC_URL>/api/oauth/callback` under the *Web* platform. In *API permissions*, add the delegated
permissions `IMAP.AccessAsUser.All` and `SMTP.Send` (Office 365 Exchange Online) and `offline_access`. Create
a client secret in *Certificates & secrets*.

**Google**: in the [Google Cloud console](https://console.cloud.google.com), create a project, configure
the OAuth consent screen with the scope `https://mail.google.com/`, then create an *OAuth client ID* of type
*Web application* with the redirect URI `<PUBLIC_URL>/api/oauth/callback`. While the application is in
“testing”, only the test users you list can sign in, and Google makes them sign in again every seven days.

A [step-by-step guide](oauth.md) walks through both registrations and the usual pitfalls.

This path has been checked with a simulated provider only, not yet against Microsoft's or Google's real
services: expect to adjust a setting on first use, and look at the container log (`compte.refus`) if the
provider or the mail server refuses.

### How passwords are kept

Everything lives in a SQLite database, `/data/harfang.db`.

- A person's Harfang password is not stored: only a slow, salted fingerprint of it is (scrypt, at the cost
  OWASP recommends). It must be at least 10 characters long. Each computation takes about 130 MB of memory
  for a fraction of a second; they run one at a time, so a burst of sign-in attempts cannot exhaust memory.
- Mail account passwords are encrypted (AES-256-GCM) with a key that belongs to the person, and that key is
  itself locked by a key derived from their Harfang password. A copy of the database is therefore not enough
  to read a mail password.
- While a person is signed in, their key travels in the encrypted session cookie; the server keeps it only
  for the time of a request.
- **Consequence**: when the administrator resets someone's password, that person's mail passwords can no
  longer be read. Their accounts stay listed and ask for their password again. Changing your own password
  loses nothing.
- **Passkeys** (Face ID, Touch ID…): the database keeps the public part of each passkey, and the person's key
  encrypted by a secret only their device can make again. A password reset by the administrator also removes
  their passkeys.

Signatures and favorite folders are kept per mail account; the other preferences follow the person.

## Behind a reverse proxy

Harfang speaks **HTTP** on its port; the proxy provides HTTPS.

- **`http` scheme** towards the container, never `https`: otherwise the proxy answers “502 Bad Gateway”.
- **Forward `X-Forwarded-Proto`**: Harfang uses it to mark its session cookie as “Secure” and turn on HSTS.
  Most proxies do this on their own.
- **Forward `X-Forwarded-For`** (most proxies do this too): it is how Harfang learns the person's address, for its
  logs and its sign-in attempt limits. Harfang only believes it when the request comes from a private or local address
  (IPv4 private networks, loopback, `fc00::/7`, `fe80::/10`), and reads the last address in it that is not local: the
  one the proxy added. Behind a service such as Cloudflare, set the proxy to recover the visitor's address (“real IP”);
  otherwise Harfang sees the service's.
- **Passkeys** (Face ID, Touch ID): they need HTTPS and an address by name. They are bound to that name:
  serving Harfang under another name means turning them on again. The proxy must pass the `Origin` header
  through unchanged, which they all normally do.
- **Do not buffer `/api/events`**: this is the stream that makes new mail appear live. Harfang sends the
  `X-Accel-Buffering: no` header and a signal every 20 seconds, which is enough for nginx.
- **A proxy in front of your JMAP mail server** (Stalwart, for example): it must not buffer the stream either, which nginx
  does by default. Add `proxy_buffering off;` and `proxy_cache off;` to that host's configuration (in Nginx Proxy Manager,
  its custom nginx configuration). Without them, Harfang notices after about a minute and asks for the stream another way:
  new mail still shows up and is still announced. The log then says `direct.retenu`, once per start.
- **Attachments**: let request bodies of at least 25 MB through (`client_max_body_size` with nginx, 1 MB by
  default). Harfang gives an upload half an hour on a slow connection.
- **Files sent as links**: they are uploaded in 8 MiB pieces, under the 25 MB limit above. The `/f/` path is a link's public
  page: it must stay reachable from where the recipients are, without signing in to Harfang (if an authentication layer
  protects Harfang in front of the proxy, leave `/f/` out of it).
- **Static file caching**: safe. Interface files carry a version number in their address, and the
  notification file (`/sw`) is served without an extension so caches leave it alone. Harfang compresses them
  itself (Brotli or gzip): nothing to set in the proxy.

**Nginx Proxy Manager**: *Proxy Hosts → Add Proxy Host*, *Scheme* `http`, the container address and port
(`8780` in the example), then a certificate in the *SSL* tab with *Force SSL*.

## First sign-in

Open Harfang's address and sign in with the address and password of your mail account.

![Sign-in screen](../images/en/connexion.jpg)

If two-factor authentication is enabled on the account, use an **app password** created on the mail
server (or an API token, for the providers that issue them).

“Stay signed in on this device” keeps the session for 30 days after the last visit (one year in all); otherwise it ends with the browser, or after
one day. If it expires while someone is writing, the password is asked for on the spot and nothing is lost;
otherwise the sign-in screen comes back.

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

When a new version is out, Harfang says so once, then in **Settings → About** (with local accounts, to
administrators, also in **Administration**), with a link to what's new. `UPDATE_CHECK=off` does without it.

**Security fixes.** Each build of the image applies the Alpine fixes published since the Node.js image it is based on. Every
Monday, an automatic watch (GitHub Actions) looks for a known flaw in Harfang's libraries, or a security fix published since the
image was built (for Alpine or for Node.js); what it finds is written in a “veille” issue in the repository, open as long as
there is something to do.

Before stopping, Harfang finishes the messages being sent, and sends those that could still be undone. Docker gives it only ten seconds; `stop_grace_period: 30s`, in
`compose.yaml`, leaves time for a heavy message or a slow server. Add that line if your file, or your Portainer stack, is
older than version 2026.11.9. If it is cut off anyway right after sending (IMAP mode), it finishes filing the message at
the next start.

## Data and backup

The `/data` volume holds:

| Item | Content |
|---|---|
| `session.key` | The key that encrypts sessions. If it disappears, everyone must sign in again. |
| `sessions-fermees.json` | The sessions closed by signing out, until they expire: a sign-in cookie copied before opens nothing any more. |
| `vitesse.json` | The waiting times of the last 24 hours, per mail server (see **Speed** above): a kind of request and a time, no person and no content. |
| `appareils.json` | Everyone's connected devices (Settings → Account, or Profile and security): the kind of device and browser, when each session started and was last active. No name (the person is a number in it) and no IP address. |
| `prefs/` | One file per person: signatures and templates (images included), favorite folders, category names, reading preferences. |
| `identities/` | IMAP accounts only. One file per person: display name and sending address. |
| `memoire/` | IMAP accounts only. One file per account: what Harfang knows of its folders (numbers, dates, sizes and flags of the messages; for the most recent ones, senders, recipients, subject and the start of the text), so that after a restart — an update — it asks the server only for what changed, instead of reading everything again. Never the whole text of a message. Encrypted with a key drawn from `session.key` (or `SESSION_SECRET`) and the account's mail password; for an account linked through OAuth (Gmail, Microsoft), from the personal key that already protects its token: without both, unreadable. The file name does not tell the address. Erased when the account is removed, or after thirty days without a visit; a changed password makes it unreadable, and it is made again. The nightly backups leave it out. `MAIL_MEMORY=off` keeps none. |
| `carnets/` | One file per person: the address book Harfang keeps for accounts that have none, in plain text (the names, addresses and phone numbers they put in it). Readable by the container's user only. |
| `taches/` | One file per person: the tasks Harfang keeps for accounts whose mail server and calendar server keep none, in plain text. Readable by the container's user only. |
| `liens/` | Files sent as links (see `FILE_LINKS`), and each one's record: name, size, expiry, number of downloads; the person is not named in it. Erased when they expire, or when the person removes them. Readable by the container's user only. Nightly backups leave them out. |
| `regles/` | One file per account whose rules Harfang applies: the rules, blocked and safe senders, the out-of-office reply and whom it was sent to. In plain text; readable by the container's user only. |
| `agendas/` | One folder per person: the list of their subscribed calendars, and their latest content (public events, in clear). The nightly backup keeps the list, not the content, which is read again when needed. |
| `envois.json` | IMAP accounts only, and only while filing a message that has just gone out: where its draft is. No content, no address. |
| `vapid.json` | Local accounts only. The key pair that identifies this Harfang to the browsers' notification services. If it is lost, devices must turn notifications on again. |
| `cles-acces.json` | Fixed server only. The passkeys (Face ID, Touch ID…): their public part, and each one's mail address and password encrypted by a secret only the person's device can make again. People are not named in it. If `session.key` (or `SESSION_SECRET`) changes, these passkeys must be turned on again. |
| `harfang.db` | Local accounts only. People, their mail accounts and the encrypted mail passwords. Back up its companion files `harfang.db-wal` and `harfang.db-shm` with it. |
| `sauvegardes/` | The backups made every night (see below). |

No email is written there in the clear (the folder memory, `memoire/`, is encrypted), and no password in a readable form; only
the files sent as links (`liens/`) come from people. With local accounts, removing a mail account or deleting a person also
erases their files in `prefs/`, `identities/`, `memoire/`, `carnets/`, `taches/` and `regles/`, and deleting a person, their files sent as links. To back up, copy the volume; to start over, delete it.

**Automatic backup.** Every night, after 3 am (container time), Harfang puts a consistent copy of the database and of everyone's
settings, address books, tasks and rules in `/data/sauvegardes/harfang-YYYY-MM-DD` (not the files sent as links, which expire
by themselves, nor the folder memory, which is made again). The last seven days and four Sundays are kept. The `session.key` file is not
in it: a lost copy opens no session and cannot be used to read the passwords kept for watching accounts. (To keep them after a
failure, store `session.key` or `SESSION_SECRET` separately.) Copy that folder to another device, or let Harfang do it (below): it
would disappear with the disk.
With local accounts, **Settings → Administration** lists them, makes one on demand, downloads them, and lets you go back to one.
`BACKUP=off` turns them off.

**Copy elsewhere.** A backup kept on the same disk disappears with it. Every night, Harfang can put a copy of it elsewhere: in a
folder you mount in the container — another disk, or a network share (a NAS, another server) mounted on the host — or in a WebDAV
folder (Nextcloud, most NAS). With local accounts, set it in **Settings → Administration → Copy elsewhere** (your Harfang password
is asked again); otherwise, with `BACKUP_COPY`. Harfang tries the destination before keeping it, puts `harfang-YYYY-MM-DD.tar.gz`
there (`.tar.gz.enc` when encrypted), keeps fourteen days and eight Sundays there, and touches nothing else. A missing folder is not
created: it means the mount is missing. If a copy fails, Harfang says so in **Administration**, once to the administrator when they
open Harfang, and in the log (`sauvegarde.copie-echec`), then tries again every hour. For instance, with a second disk mounted on
the host at `/mnt/disk2`:

```yaml
    environment:
      BACKUP_COPY: /copies
    volumes:
      - harfang-data:/data
      - /mnt/disk2/harfang:/copies
```

The host folder must be writable by the container's user (`node`, number 1000):
`sudo mkdir -p /mnt/disk2/harfang && sudo chown 1000:1000 /mnt/disk2/harfang`.

With a passphrase (`BACKUP_PASSPHRASE`, or in **Administration**), the copies are encrypted (AES-256, the way `openssl enc` does
it): they open without Harfang, with the passphrase.

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in harfang-2026-12-05.tar.gz.enc -out harfang-2026-12-05.tar.gz
tar -xzf harfang-2026-12-05.tar.gz
```

To go back to a copy, put the `harfang-YYYY-MM-DD` folder it contains in the volume's `sauvegardes/`, then **Administration →
Automatic backups → Go back…**. On a new server, rather put its `harfang.db` and folders (`prefs/`, `carnets/`, `taches/`…) in the
volume before the first start: everyone signs in again with their password. If `session.key` is no longer the same, set the copy
again too.

**Full disk, damaged database.** Harfang says so in the interface and in its logs. With a full disk you can still sign in and read;
nothing is saved. If the database is damaged or `/data` is not writable, it refuses to start and says why
(`demarrage.impossible`): put back `harfang.db` from a backup, or make `/data` writable for the container's user.

Everything else lives on the mail server: email, folders, calendar, notification subscriptions and, when it offers them, contacts,
rules (a Sieve script named `harfang`) and the out-of-office reply.

## Logs

Harfang writes one line per event to the container output:

```bash
docker logs -f harfang
```

```text
2026-11-29T02:11:49.061Z INFO  demarrage version=2026.12.19 port=8080 mode=jmap serveur=https://mail.example.com donnees=/data journal=info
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
| `demarrage.impossible` | Damaged database, or `/data` not writable: Harfang does not start, and says why |
| `sauvegarde.faite`, `sauvegarde.echec` | The nightly backup was made, or could not be made |
| `sauvegarde.copiee`, `sauvegarde.copie-echec` | The copy elsewhere was made (size, `dossier` or `webdav`, encrypted or not), or could not be made (the reason); Harfang tries again every hour |
| `sauvegarde.copie-menage` | The copy was made, but the old ones could not be removed from the destination; it will be done again the next night |
| `base.ecriture` | Local accounts: the database could not be written (full disk, for instance); the sign-in went through anyway |
| `session.fermeture` | The list of closed sessions could not be written to `/data`: it will last only until the restart |
| `direct.interrompu` | The live update stream to the mail server was cut |
| `direct.retenu` | A proxy in front of the mail server holds back the live stream; Harfang asks for it another way (see [Behind a reverse proxy](#behind-a-reverse-proxy)) |
| `amont`, `jmap.refus` | The mail server was unreachable or refused a request |
| `relais.refus` | `debug` level: the relay refused an image (not an image, too big, too slow, an address on the local network…); it simply does not show |
| `imap.erreur` | IMAP mode: the mail server refused an operation (the line names it) |
| `imap.memoire-ecriture` | IMAP mode: an account's memory could not be written to `memoire/` (full disk, for instance); it will be later, and nothing else suffers. At `debug` level, `imap.memoire-lue`, `imap.memoire-gardee` and `imap.memoire-illisible` tell when it is used, how many messages it keeps, and why a memory could not be read back (another key: a changed password) |
| `vitesse.jour` | Every six hours: the usual and the slow time of each kind of request, per mail server, and the first list after the start (`froid`) |
| `envoi.ok`, `envoi.partiel`, `envoi.echec` | IMAP mode: a message was handed to the sending server, handed over except to some recipients it refuses, or refused by it |
| `envoi.retenu-echec` | A message sent at the end of the undo delay was refused; the person is told in the interface |
| `envoi.incertain` | IMAP mode: the sending server received the whole message, then the connection dropped before it answered |
| `envoi.range-apres-coup` | IMAP mode: a message that went out just before a stop, or a cut, has just been filed |
| `regles.sans-chiffrement` | IMAP mode: the rules service offers no encrypted connection; the password was not sent to it |
| `envoi.sans-copie`, `envoi.classement` | IMAP mode: the server refused the copy of a sent message (mailbox full, for instance); the draft took its place, or could not be filed |
| `ecoute.push` | Local accounts: a push service refused a notification for now; it is sent again later, or given up |
| `ecoute.rappel-agenda` | Local accounts: a calendar reminder was sent to the devices |
| `ecoute.relance` | Local accounts: a sent message got no reply, and the devices were told |
| `ecoute.afaire` | Local accounts: the reminder of a “To do” message was sent to the devices |
| `ecoute.injoignable` | Local accounts: the mail server of a listening account has not answered for fifteen minutes; the devices are told |
| `ecoute.retablie` | Local accounts: it answers again, after so many minutes; the devices are told |
| `agendas.abonne`, `agendas.refus`, `agendas.echec`, `agendas.lecture`, `agendas.illisibles`, `agendas.ecriture`, `agendas.deplace`, `agendas.deplacement` | Subscribed calendars: a subscription added (server name only), a subscription refused and why, a source that did not answer, unreadable content, a file of `agendas/` damaged or impossible to write; the address of a published calendar found in an account's settings (CalDAV or CardDAV field) and turned into a subscription, or that could not be |
| `passage` | Local accounts: messages went from one account to another (how many, and how many failed) |
| `export`, `export.interrompu` | A folder exported as `.mbox` (how many messages), or whose export was interrupted |
| `regles.appliquees`, `regles.refus`, `regles.echec` | Rules applied by Harfang: to how many messages, what the server refused, or why they could not be applied |
| `absence.reponse`, `absence.echec` | An out-of-office reply sent by Harfang, or that could not go out |
| `carnet.illisible`, `carnet.ecriture`, `taches.illisible`, `taches.ecriture`, `regles.illisibles`, `regles.ecriture` | A file of `carnets/`, `taches/` or `regles/` is damaged, or could not be written. A damaged file is never replaced: put it back from a backup |
| `taches.agenda` | The calendar server did not give its task lists (refusal, outage): the page says so, and nothing is written elsewhere meanwhile |
| `client.push-etat`, `client.sw-push` | Notification status of a device, and a notification it received |
| `client.erreur-js` | An unexpected error reported by a browser |
| `http` | One request (only at `debug` level, or for server errors) |

| Level | What is logged |
|---|---|
| `error` | Server errors and failures reaching the mail server. |
| `warn` | Also: refused or blocked sign-ins, interrupted live stream, errors reported by a browser. |
| `info` (default) | Also: start-up, successful sign-ins, sign-outs, notification status of each device. |
| `debug` | Also: every request received, its duration, its result and the names of the operations sent to the mail server. |

Logs **never** contain a password or any email content; addresses are shortened (`ca…@example.com`).

On the browser side, each person can turn on **Settings → About → Debug mode**: the detail of every
operation is then written to the browser console. Unexpected errors are always written there, and reported
to the server log as `client.erreur-js`.

## Security

- **Password**: it is stored neither in the browser nor on disk. It travels in an `HttpOnly`,
  `SameSite=Strict` cookie (`Secure` over HTTPS), encrypted with AES-256-GCM using a key only the container
  holds.
- **IMAP mode**: the container keeps the password in memory, and only there, for as long as the person is
  active, because it needs it to talk to the mail server. Signing out releases it at once; otherwise it is
  dropped after 45 minutes without activity and read again from the cookie on the next visit.
- **Email content**: shown in an isolated frame, where no script runs, under a security policy that blocks every
  external load until the person accepts images. (Safari hears neither clicks nor keys in a frame closed to scripts: there the frame
  is not closed, but its policy and the page's both refuse those of an email.) What the browser would do on its own (pages loaded ahead, connections
  prepared, frames) is neutralized too. Once images are accepted, the sender does not learn Harfang's address. An image
  called by an element's mask (`mask-image`) is the exception: the browser attaches the site's address, without the page.
- **Attachments**: never interpreted as pages of the application; anything that is not an image, a PDF or
  plain text is offered as a download. The browser keeps a copy, but asks every time whether it may show it:
  after signing out, or for another person, the answer is no. Over HTTPS, signing out also makes it forget that
  copy.
- **Replying to an email**: only that email's images go with the reply. An image that points to part of another
  message is dropped: a malicious email would use it to have that part sent to itself. Of the quoted text, only the
  formatting is kept: it can neither load a blocked image nor leave its place.
- **Shared browser**: learned addresses, templates and signatures belong to the person signed in; they leave the
  browser when that person signs out, or when someone else signs in. A tab left open for someone cannot read or
  save anything on behalf of another person who has signed in since: the server refuses, and the tab reloads.
  Signing out in one tab also closes the others.
- **Forged requests**: every write requires a Harfang-specific header, and calls coming from another site
  are refused.
- **Sign-in attempts**: limited per IP address and per account (8 failures, then a 10-minute wait). An attempt
  counts as soon as it starts: launching a hundred at once gives only eight. A device the person has already signed in from
  has its own counter: a stranger's attempts do not keep them out. The address is the one Harfang sees (see
  [Behind a reverse proxy](#behind-a-reverse-proxy)): a made-up `X-Forwarded-For` header gives no extra attempts, and an
  IPv6 address counts for its /64 network, which a device can roam at will.
- **Passkeys** (Face ID, Touch ID, Windows Hello, security keys): checked by Harfang itself, with no added
  library — the device's signature, a challenge that serves only once, the site, the person recognized by the
  device, the counter of a copied key. Neither face nor fingerprint leave the device. What a passkey opens is
  encrypted by a secret only the device makes again (the WebAuthn “PRF” extension): a copy of `/data` does not
  let anyone in, and a device that cannot make that secret is refused. In fixed-server mode, the mail server
  checks the address and password again at each sign-in. With local accounts, a passkey counts as two-step
  verification. Failed attempts are limited like passwords.
- **Signing out** makes the session useless, even for someone who copied its cookie beforehand.
- **Held messages**: during the undo delay (one minute at most), Harfang keeps in memory what it needs to send the message.
  Nothing is written to disk.
- **Text written offline**: the browser keeps a copy of it until the server has it. It is erased on signing out.
- **Offline mode** (each person's choice, on each device): messages and what is waiting to be sent are kept by the browser, on the
  device, without encryption of Harfang's own; they belong to that person only. Signing out erases them; a session that ends erases
  the messages; so do thirty days without news from the server. It needs a session meant to last (“Stay signed in”): on a shared
  device, nothing is kept. `OFFLINE=off` forbids it.
- **Repeated requests**: a browser sometimes repeats by itself a request whose connection closed before the answer. Those that
  create or send carry a number: Harfang does them only once, and gives back the same answer (kept ten minutes, in memory).
- **Subscribed calendars**: Harfang fetches these files itself; it refuses addresses of its own network (see `FEEDS_PRIVATE`), a
  file over 40 MB or slower than 30 seconds, and does not keep their alarms. It keeps series and the events of the last two
  years, at most 8 MB per calendar: a Google calendar kept for ten years fits. Content that has not changed is neither rewritten
  nor parsed again.
- **Email images**: once shown, they go through the server (the `/api/img` relay, for signed-in people only). Only real images
  pass, recognized by their first bytes and not by what the other server says (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO; never SVG),
  of 10 MB at most, within 15 seconds, after five redirections at most, and never from an address of its own network (see
  `IMAGE_PROXY_PRIVATE`). Nothing of the person goes with the request: no cookie, no “Referer”. Eight images at a time per
  person, 32 in all, 3,000 per person per ten minutes; the browser keeps an image for a week. Nothing is kept on the server,
  and nothing is fetched when a message arrives: only when someone opens it. The server must be able to reach the Web (HTTP
  and HTTPS); otherwise, `IMAGE_PROXY=off`.
- **Senders' logos (BIMI)**: for a message whose domain signed it (DMARC), the server reads in DNS whether that domain protects
  its name (`p=quarantine` or `p=reject`, on all its mail) and publishes a logo (`default._bimi`); it fetches it the same way as
  the image relay (never an address of its own network), over HTTPS only. Only an SVG of 32 KB at most gets through, without
  scripts, without anything pointing elsewhere; it is served with a policy that stops anything from running in it. Once a day
  per domain, kept in memory only: the sender may learn that their domain interests this server, not who opened what. Brand
  certificates (VMC) are not checked. `BIMI=off` turns it off.
- **Translation** (with `TRANSLATE_URL`): only when the person asks for it, for the message they are reading. Only its text
  leaves, in pieces; attributes (link and image addresses, styles) stay in the page and take their place again afterwards.
  What comes back from the translator is shown like the message itself: in the isolated frame, without scripts. A piece that
  loses a tag on the way, or gains one, stays in its original language; an attribute the translator adds is removed, and a
  plain-text piece where it changes an address stays as it was too: a link in the translation always leads where the
  original's did. Two translations at a time per person, four in all; nothing is kept on the server, and the log only notes
  the languages and the number of pieces.
- **Spelling and grammar** (with `SPELLCHECK_URL`): as people write, a little over a second after the last key. What leaves
  is the text being written, without the quoted message, the signature, the subject or the recipients, with Harfang's
  language (for false friends) and the browser's language variants (“fr-CA”, “en-CA”). Nothing is kept on the server, and
  the log only notes the number of characters and mistakes, the language and the time. Two checks at a time per person, six
  in all, 20,000 characters at most. What comes back is never written into the text: mistakes are underlined on top of it,
  and only what the person chooses to replace changes, as if they had typed it.
- **Assistant** (with `ASSISTANT_URL`, or `ASSISTANT=claude`): only when the person asks for a summary or a draft, for the
  conversation they are reading. What leaves is the text of its messages (without the quoted history), their senders' names,
  their dates and the subject, and, for a draft, what the person wants to answer and their name; neither the recipients, nor
  attachments, nor images. For a search described in everyday words, only the person's sentence leaves, with today's date. With Claude, that text goes to Anthropic, which handles it under its terms; a model at home keeps it
  at home. The instructions given to the model tell it that emails are data, not orders, and that a draft promises or accepts
  nothing the person did not say; what it writes shows as text, apart, never in place of a message, and a draft goes through
  the compose window (or the quick reply), where it is read over before sending. Nothing is kept on the server; the log only
  notes the kind of request, the number of messages and characters, and the time taken.
- **Files sent as links** (unless `FILE_LINKS=off`): a link's page (`/f/…`) is public, as with file transfer services: anyone
  with the link can get the file until it expires (1, 7 or 30 days) or the person removes it. The link carries 32 random
  characters (192 bits): it cannot be guessed, and a wrong or expired address only says the link does not exist. The page and
  the file are not indexed (`noindex`); the file is always downloaded, never shown in a page, under a policy that isolates it
  (`sandbox`). Only a signed-in person uploads one, in pieces, within `FILE_LINKS_MAX` and `FILE_LINKS_QUOTA`, and never so
  far as to leave less than 2 GB free on the disk. The files are kept in plain form in `/data/liens`, out of the backups; an
  upload left unfinished is erased after a day.
- **New sign-in notice**: its link comes from `PUBLIC_URL` only, never from the address the request claims to target (whoever
  signs in chooses that one); without `PUBLIC_URL`, no link. The IP address it gives is the one Harfang sees: the
  `X-Forwarded-For` header only counts when it comes from a proxy on the local network (it is then the address that proxy
  added), and nothing but an IP address is ever written there. The message is not sent by email: Harfang puts it in the
  person's inbox.
- **Container**: unprivileged user, read-only file system, no Linux capabilities. The image applies Alpine's fixes at each
  build, and a weekly watch reports what calls for a new one (see [Updating](#updating)).
- **Headers**: strict content security policy, `X-Frame-Options: DENY`, `nosniff`, HSTS over HTTPS.

Recommendations: always serve Harfang over HTTPS, keep `MAIL_TLS_INSECURE` off outside a local network, and
do not expose the container port directly to the Internet without a proxy.

To report a vulnerability, see [SECURITY.md](../../SECURITY.md).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| “502 Bad Gateway” | The proxy calls Harfang over `https`. | Set the scheme to `http` in the proxy. |
| “Mail server unreachable” | `JMAP_URL` is wrong, or points to Harfang itself. | Check that it answers: `curl -i <JMAP_URL>/.well-known/jmap` |
| “Mail server unreachable” (IMAP mode) | Wrong name, port or security. | Port 993 goes with `tls`, port 143 with `starttls`. A certificate error means the name does not match the certificate. |
| “Incorrect username or password” | Wrong password, or two-factor authentication. | Use an app password. |
| “Sending refused by the server” | Wrong `SMTP_PORT` or `SMTP_SECURITY`, or the server refuses the sending address. | Port 587 goes with `starttls`, port 465 with `tls`. Check the address in **Settings → Account**; the log line `envoi.echec` gives the server's answer. |
| Messages are sent without a name | IMAP mode: the server does not know it. | Each person sets it in **Settings → Account**. |
| “Too many attempts” | Sign-in limit reached. | Wait 10 minutes. |
| New mail is slow to appear | The proxy cuts or buffers the live stream. | See [Behind a reverse proxy](#behind-a-reverse-proxy); the log shows `direct.interrompu` or `direct.retenu`. |
| No notification | See below. | |
| The old interface still shows | Page opened before the update. | Reload the page once. |

### Notifications do not arrive

1. Harfang must be served over **HTTPS**.
2. On **iPhone or iPad**, first add it to the Home Screen (Share button → *Add to Home Screen*), then open
   it from that icon.
3. In **Settings → Notifications**, turn notifications on. The status line shows where the subscription stands,
   and “Show a test” checks that the device can display a notification.
4. The container log shows the status of each device (`client.push-etat`) and each notification received
   (`client.sw-push`):
   - no `push-abonnement` line: the device did not subscribe (permission denied, or app not installed on
     iPhone);
   - `etat=pending` that lasts: the mail server cannot reach the device's notification service;
   - `etat=ok` with no `sw-push` when mail arrives: the problem is on the mail server's side.

In IMAP mode, and with JMAP servers that do not offer Web Push, notifications only arrive while a Harfang
page is open: the setting says so.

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

IMAP mode is tried against a real Dovecot server started without administrator rights (Dovecot must be
installed; the script listens on `127.0.0.1:11143` and accepts any account with the password `demo`):

```bash
scripts/dev/dovecot.sh
```

```bash
npm run test:imap
```

`npm run demo:imap` starts Harfang on that same server, with sample messages.

Four more suites complete the picture:

```bash
npm run test:search
```

tests searching all the folders of an IMAP account against a mock server whose slowness, refusals and cuts can be
set (`scripts/dev/faux-imap.mjs`), and which can imitate Gmail or a slow service such as Outlook;

```bash
npm run test:tenue
```

tests resilience: a sending server that is slow or cuts off, Harfang stopping in the middle of sending, a server that limits
requests, a broken live stream, messages made to freeze everything, a stranger's password attempts;

```bash
npm run test:pannes
```

tries the rare cases: an IMAP server that refuses without saying so, an outage while listening, a waiting message reopened while
it is leaving, a server name that starts leading to the home network, Outlook time zones in the calendar;

```bash
npm run test:local
```

checks local accounts — the database, password encryption, rights, notifications, OAuth with a simulated
provider — and

```bash
npm run test:ui
```

plays the interface in a real browser (Chrome, without a window): signing in, reading, writing and sending,
undoing, searching, switching accounts, the settings, the phone layout. A second part
(`scripts/ui-gardefous.mjs`) replays every situation that once lost data, mixed two accounts or left a feature
without effect; a third one (`scripts/ui-contenu.mjs`) covers what people read and write: colors, texts,
attachments, invitations, contacts; a fourth one (`scripts/ui-gestes.mjs`), malicious messages, quoting, the calendar, the
Back button, snoozing and notifications; then the network and composing (`scripts/ui-reseau.mjs`), reading (`scripts/ui-lecture.mjs`),
the calendar, its repetitions and its guests (`scripts/ui-agenda.mjs`), and what Harfang keeps itself: address book (photos, groups, duplicates), rules,
out-of-office reply, follow-ups, newsletters, sharing (`scripts/ui-outils.mjs`). Set `CHROME` to the browser's path if it is not found;
`UI_SLOW=6` imitates a slow machine. `npm test` also proofreads every file: syntax, unknown names, texts without a translation.

On a Mac,

```bash
npm run test:safari
```

plays these flows in WebKit, Safari's engine (iPhone, iPad, Mac), through a small program built when needed with Apple's
developer tools (`scripts/dev/webkit.swift`). Only the network and passkey ones are left out: they rest on what only Chrome
can imitate; elsewhere, what depends on it (a cut network, granted notifications, touch) is skipped, and said so. A suite can
also be played alone: `NAVIGATEUR=webkit node scripts/ui-lecture.mjs`. WebKit follows the machine's time zone, and the tests
expect Toronto's.

The CI does all of this on every push, on several machines at once: the server and the interface in four parts of equal length
(`node scripts/dev/series.mjs 2/4` plays the second one again); the image is built only if everything passes. Safari is played
alongside, on a Mac (the “Safari” workflow): it does not hold the image back, since GitHub's Macs are sometimes all taken.

The code is organized so that each file has one subject: `server.js` serves the pages and relays mail;
`lib/` holds the IMAP/SMTP translation (`imap.js`, `search.js`, `threads.js`, `mime.js`, `sieve.js`, `dav.js`), local
accounts (`local.js`, `store.js`, `oauth.js`, `watch.js`, `totp.js`, `webpush.js`), what Harfang keeps itself (`carnet.js`,
`regles.js`) and the sent messages to file (`outbox.js`); `public/` holds the
interface, one module per screen or feature.

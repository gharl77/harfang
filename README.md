# Harfang

[![Docker image](https://github.com/gharl77/harfang/actions/workflows/docker.yml/badge.svg)](https://github.com/gharl77/harfang/actions/workflows/docker.yml)
![Version](https://img.shields.io/badge/version-2026.12.12-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platforms](https://img.shields.io/badge/platforms-linux%2Famd64%20%7C%20linux%2Farm64-lightgrey)

*[Français](README.fr.md)*

Harfang is a self-hosted webmail for your own mail server: any **JMAP** server ([Stalwart](https://stalw.art),
Fastmail, Cyrus…) or any **IMAP/SMTP** server (Dovecot, mailcow, Gmail, iCloud…). It works the way the mail
software you already know does — folders, message list, reading pane — in one small container with no
database.

![The Harfang inbox](docs/images/en/boite-de-reception.jpg)

**Full documentation:** [user guide](docs/en/guide.md) · [administration guide](docs/en/administration.md)

- **Reading**: grouped conversations, external images blocked except from people you know (and relayed by the
  server), attachment preview (even inside a winmail.dat), all attachments at a glance, replies to invitations, one-click
  unsubscribe, a warning before a misleading link or a doubtful sender, one-time codes copied in one click (also from the
  notification), links opened without their tracking parameters, reservation and parcel cards (flight, hotel,
  restaurant…) to add to the calendar
- **Organizing**: delete, archive, move (menu or drag and drop), junk, flag, pin, color categories, favorite
  folders — on one message, many, or a whole folder, with undo; “To do” with due dates and reminders; from one account to
  another; folder export and import (`.mbox`); making room (the largest messages, the trash to empty); if you want, new
  senders wait in “To screen” until you accept them; share a folder or a calendar with someone on the same server; sweep
  (move everything a sender sent, or keep only their latest message or the last few days, now and from now on); Gmail's
  category tabs (Primary, Promotions…)
- **Writing**: reply, reply all, forward, formatting, images in the text, attachments, automatic drafts,
  signatures, templates with fields (`{first name}`, `{subject}`…), “@” to mention and add someone, undo send; read a
  message while writing another; quick reply under the conversation; the editor in its own window; emoji
  reactions, in Gmail's format; “Send and archive”; large files sent as links; your availability, taken from the calendar;
  several sending addresses for an IMAP account (a Gmail alias…)
- **Rules**: automatic filing with several conditions and actions, also of what is already there; blocked and safe senders;
  sub-addresses (you+shop@) to give to sites; out-of-office reply — by the server or, if it offers none, by Harfang
- **Following up**: a reminder if nobody replies, snoozing, a newsletters page to get rid of them
- **Search**: current folder or everywhere, with operators (`from:` `to:` `subject:` `before:` `after:`); or described in
  everyday words, with the assistant
- **Contacts**: the server's address book or, if it has none, one kept by Harfang; a person's card with one click
- **Calendar**: month, week and day hour by hour, repetitions, guests, online meetings, reminders ¹; all your accounts'
  together, subscribed calendars (`.ics`), birthdays, drag to move, an event taken from a message; added in plain words
  (“Dentist Tuesday 2:30 pm”, “Gym every monday 7pm”)
- **Tasks**: things to do apart from email, by due date, in several lists, also shown in the calendar; repeating, with a
  reminder when due; taken from a message in one click; those of your calendar server, which your other devices see, or else a
  list kept by Harfang
- **Live**: new mail appears without reloading; notifications even when the app is closed, showing as much of the
  message as you choose, when you choose, from whom you choose ¹; every morning, at the time you choose, a summary of
  your day
- **My day**: to the right of the inbox, today's events, tasks and “To do” messages; a message dragged onto it becomes an
  event or a task
- **Offline**: nothing you write is lost, and everything picks up by itself; if you choose, the device keeps your latest
  messages: Harfang opens without a network — or at once when the server is slow —, and what you send leaves when it is
  back, only once
- **On a phone**: full-screen layout, gestures (what a swipe does is your choice), installable on the Home Screen
- **Accessibility**: text up to 200%, a more legible or dyslexia font, reduced motion, high contrast, screen reader
  announcements
- **Translation**, if you want it: a message in another language translates in one click, through a LibreTranslate you host
- **Spelling and grammar**, if you want it: mistakes underlined as you write, with what to put instead, through a
  LanguageTool you host; a personal dictionary
- **Assistant**, if you want it: a long conversation summarized, a reply draft from what you want to say, by a language model
  you host (Ollama…) or by Claude, from Anthropic
- **Home Assistant**: your unread email, today's events and tasks, and the emails of a few followed senders, through the
  [Harfang integration](https://github.com/gharl77/harfang-homeassistant) (no YAML) and a token that allows nothing else
- Settings that follow you from one device to another; “What's new” after each update
- **Several accounts**: optional local sign-in, with as many mail accounts per person as you like — each
  with its own title and colored badge — and an administrator who manages the people; a backup every night, copied if you
  want to another disk, a network share or a WebDAV server (encrypted if you want); the speed people get, measured; IMAP
  folders remembered (encrypted) from one start to the next, so an update does not mean rereading everything
- Bilingual interface (English / French), light and dark styles, keyboard shortcuts

¹ When the mail server offers it — Stalwart offers all of it — or, for an IMAP server, when its calendar (CalDAV) is given; see
[what each mode offers](docs/en/administration.md#mail-servers).

## Quick start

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
      # Nothing more: each person signs in to Harfang and attaches their mail accounts.
      # Or one server for everyone:
      # JMAP_URL: https://mail.example.com       # a JMAP server (Stalwart, Fastmail…)
      # IMAP_HOST: imap.example.com              # or an IMAP server…
      # SMTP_HOST: smtp.example.com              # …and its sending server
    volumes:
      - harfang-data:/data

volumes:
  harfang-data:
```

```bash
docker compose up -d
```

Open `http://<server>:8780`. With no server set, the first person creates the administrator account, then
adds their mail accounts; with a server set, sign in with the address and password of your mail account (or
an app password if two-factor authentication is on). To build the image yourself, see the
[administration guide](docs/en/administration.md#building-the-image-yourself).

| Variable | Purpose |
|---|---|
| `JMAP_URL` | Address of a JMAP server, the one that answers `/.well-known/jmap`. |
| `IMAP_HOST`, `SMTP_HOST` | Names of the IMAP and SMTP servers, in place of `JMAP_URL`. Ports and security are [adjustable](docs/en/administration.md#configuration). |
| `LOG_LEVEL` | Log detail: `error`, `warn`, `info` (default) or `debug`. |
| `SESSION_SECRET` | Key used to encrypt sessions. Otherwise one is created in `/data/session.key`. |
| `MAIL_TLS_INSECURE=1` | Accept a self-signed certificate on the mail server. Local networks only. |

Examples for Stalwart, Fastmail, Dovecot, Gmail and iCloud, reverse proxy, updates, logs, security and
troubleshooting are covered in the
[administration guide](docs/en/administration.md).

## Security in brief

- The password is never stored in the browser or on disk: it travels in an encrypted, `HttpOnly`,
  `SameSite=Strict` cookie.
- Sign in with Face ID, Touch ID or Windows Hello (passkeys), on the devices where you turn it on: neither face nor
  fingerprint leave the device, and what the passkey opens stays encrypted by a secret only the device can make again.
- Connected devices show in the settings (the kind of device and browser, no IP address): a lost phone signs out
  from elsewhere. A notice warns when the account is opened on a new device.
- A large file sent as a link opens through a link of 192 random bits, which expires (1, 7 or 30 days);
  `FILE_LINKS=off` does without it.
- Email content is rendered in an isolated, script-free frame; external loads are blocked until images are
  accepted, and those then go through the server, which lets only real images through.
- Attachments are never interpreted as pages of the application.
- The container runs unprivileged, with a read-only file system.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Try it without a mail server

```bash
npm run demo
```

Starts a fake JMAP server with sample messages, then Harfang on `http://localhost:8780` (account
`demo@exemple.test`, password `demo`). `npm test` runs the end-to-end checks against the same fake server;
`npm run test:imap` runs the IMAP ones against a local Dovecot (see the administration guide).

## Versions

Versions follow `year.month.number`; see the [changelog](CHANGELOG.md). The `main` branch publishes the
`latest` image, the `dev` branch publishes `test`, and each version tag publishes its own image. The image says
when a new version is out: it asks GitHub once a day, sending nothing but its version (`UPDATE_CHECK=off` does
without it).

## Known limits

Microsoft 365 and Outlook.com need a provider sign-in (OAuth), available with local accounts and not yet tried against Microsoft's
real service. Offline, what you send leaves when the network is back while Harfang is open: not in the background. Moving a whole
mailbox is done folder by folder. Rules go through a Sieve script named `harfang`; if another script is active, Harfang asks before
replacing it.

## License

[MIT](LICENSE). The embedded fonts (Bangers, Comic Neue) are under the SIL Open Font License; see
`public/fonts/LICENCE.txt`.

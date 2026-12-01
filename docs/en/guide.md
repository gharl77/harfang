# User guide

*[Français](../fr/guide.md)*

Harfang reads like most mail software: folders on the left, the message list in the middle, the open
message on the right.

![The inbox](../images/en/boite-de-reception.jpg)

> **Depending on your mail server.** Rules, blocked and safe senders, contacts, calendar, the
> out-of-office reply and notifications while Harfang is closed need a server that offers them (a JMAP
> server such as Stalwart). With an IMAP server, Harfang reads, files, searches and sends, and hides the
> rest. Whoever installed Harfang can tell you which one you have; the details are in the
> [administration guide](administration.md#mail-servers).

## Contents

- [Reading](#reading)
- [Sorting and organizing](#sorting-and-organizing)
- [Searching](#searching)
- [Writing](#writing)
- [Junk and senders](#junk-and-senders)
- [Rules](#rules)
- [Contacts and calendar](#contacts-and-calendar)
- [Several mail accounts](#several-mail-accounts)
- [On a phone](#on-a-phone)
- [Notifications](#notifications)
- [Settings](#settings)
- [Keyboard shortcuts](#keyboard-shortcuts)

## Reading

Click a message to open it. Messages of the same conversation are grouped: the most recent one is expanded,
the others expand with a click on their header.

![An open message](../images/en/message.jpg)

- **External images**: blocked by default, because they can tell the sender that you opened the message.
  “Show images” loads them for that message.
- **Attachments**: a click opens a preview for images, PDFs and text; the arrow downloads the file.
  “Download all” appears when there are several.
- **Unsubscribe**: the link appears next to the recipients when the newsletter allows it.
- **Invitations**: a card summarizes the event, at your time. **Accept**, **Maybe** or **Decline** sends your reply to the
  organizer, whose calendar records it by itself, and puts the event in yours (or takes it out). You can change your mind. An
  invitation that expects no reply is added with one click. A repeated invitation is added with all its dates; if your calendar
  server takes only one, Harfang says so. A guest's reply, or a cancellation, reads the same way.
- **“Be careful with this message”**: Harfang warns you when a link leads somewhere other than it says, when your server could not
  authenticate the sender, or when someone bears the name of one of your correspondents with another address. The message
  itself is not altered. “Report phishing” sets it aside; “Hide” removes the warning from this message; “No more warnings for…”
  applies to everything from that sender, as long as your server confirms it is really them (the list is under Settings → Reading).

  ![A warning above a doubtful message](../images/en/prudence.jpg)

- **Links**: an email address opens Harfang's editor; a link to another part of the message leads there.
- **Signed or encrypted message**: a signature (S/MIME or PGP) is mentioned below the message; Harfang does not verify it. An
  encrypted message cannot be read here: Harfang says so, and its content stays as an attachment. A message without text says so too.
- **Very long conversation**: beyond what your server returns at once (500 messages as a rule), its hundred most
  recent messages are shown.

![A received invitation](../images/en/invitation.jpg)

The content of an email is always shown as it was sent: Harfang's look does not alter it.

The “⋯” button of a message gives the other actions: mark as unread, move, categorize, block or approve the
sender, create a rule, print, download the message. When printing, the subject, sender, recipients and date come
before the message.

![A message's menu](../images/en/menu-message.jpg)

## Sorting and organizing

The top bar acts on the open message, or on every checked message.

| Action | Effect |
|---|---|
| Delete | Sends to Deleted Items; from that folder, deletes for good after confirmation |
| Archive | Files into Archive; with Gmail, into “All Mail”. If the account has no archive folder, Harfang offers to create it |
| Move | To the folder you choose; you can also drag a message onto a folder |
| Junk / Not junk | See [Junk](#junk-and-senders) |
| Read / Unread, Flag | Mark the message |
| Pin | Keeps the message at the top of the list |
| Categorize | Applies one or more colors |
| Snooze | From the “⋯” or right-click menu: the message leaves the inbox and comes back, unread, at the time you choose. It stays at the top, under “Back from snooze”, until you file it (or three days after you read it). Meanwhile it waits in the “Snoozed” folder, which you can rename |

An “Undo” banner appears after a move or a deletion.

- **Multiple selection**: tick the box that replaces the avatar on hover, or use Ctrl/Cmd-click and
  Shift-click.
- **A whole folder**: the box at the top ticks what is shown. A line then offers to “Select all 408”, including what is not shown:
  moving, deleting, marking as read or flagging applies to everything, after confirmation, and can be undone. A message that
  arrives after the selection is not part of it.
- **Filters**: All, Unread, Flagged, Attachments, above the list.
- **Sorting**: the button to the right of the folder name sorts by date, sender, subject or size, turns
  conversation grouping on or off, and filters by category.
- **Folders**: right-click a folder (or its “⋯” button) to create a subfolder, rename, delete, mark all as
  read, empty, or add it to the **favorites** shown at the top.

## Searching

Type in the search bar and press Enter. The search covers the current folder; “All folders” extends it to
the whole mailbox.

You can narrow it with operators, or use the advanced search button:

![Advanced search](../images/en/recherche-avancee.jpg)

| Operator | Example |
|---|---|
| `from:` | `from:maude` |
| `to:` | `to:olivier@exemple.test` |
| `subject:` | `subject:"deck plan"` |
| `before:` `after:` | `after:2026-11-01 before:2026-12-01` (from midnight, local time) |
| `has:attachment` | `bill has:attachment` |

The words searched for are highlighted in the list, and over the open message; nothing in it is changed.

With an IMAP server, searching all the folders of a large mailbox can take a few seconds: the first results
show at once, the list fills in folder by folder (a line under the title says how far it is), and you can open
a message meanwhile. With Gmail, archived messages are found too.

## Writing

“New message” opens the editor; Reply, Reply all and Forward include the original message under your text,
images included. If you have not shown that message's external images, they keep their place in the editor
without being loaded, and still go with what you send.

![Writing a reply](../images/en/redaction.jpg)

- **Recipients**: type an address then Enter, a comma or a semicolon. People you have written to (in your last 2,000 sent messages)
  and those in your address book are suggested; not those who write to you, as an impostor would take a friend's place. Names in the “Last, First” form
  are recognized, and so is a column of addresses copied from a spreadsheet or a text. The address of someone you do not know
  yet shows next to their name.
- **Diverted reply**: if a sender asks for replies to go somewhere else, Harfang says so, and offers to reply to the sender instead.
- **Reading while writing**: open another message and the editor moves to a small window, where you can keep writing. It can be
  reduced to a bar, or put back. On a phone, the “Minimize” button (down arrow) does the same. It follows you to the contacts, the
  calendar and “All inboxes”. A message belongs to its account: if you open another one, it waits in that account's drafts, and
  Harfang offers to resume it.

  ![Reading a message while writing another](../images/en/lire-en-ecrivant.jpg)

- **Several identities**: changing “From” also changes the signature, as long as you have not edited it. If your server
  gives an identity a reply address or a blind copy, they are followed; the blind copy shows in Bcc, where it can be
  removed.
- **Formatting**: bold, italic, underline, color, size, lists, link. A pasted passage keeps its colors, except
  nearly white or nearly black text: it takes the message's, to stay readable for whoever receives it. In the dark
  theme, quoted text that chooses its colors is shown on white paper; what you send keeps none of it.
- **Attachments**: the “Attach” button, or drag files into the window. An image pasted or dropped into the
  text, or chosen with the “Insert an image” button, stays there, at the cursor. An attachment being uploaded shows its progress and can be
  cancelled; if it is cut off, it starts again when the network is back. If you announce an attachment and there is none, Harfang
  asks before sending (Settings → Composing turns this off). An attachment stays valid for as long as you write. If the server loses it
  anyway, it is struck through and marked “missing”: your text is still saved, but the message does not leave
  until you have removed it or attached it again.
- **Draft**: saved on its own while you write. Closing the editor keeps it in Drafts. Without a network, the
  editor stays open with your text, and Harfang tries again; if the device closes Harfang meanwhile, your text is offered to you the
  next time it opens. The bin button asks for confirmation, then puts
  the draft in Deleted Items, where it can be opened again. If your session expires while you write, Harfang
  asks for your password on the spot: once signed in again, you carry on where you were. If the message was
  sent meanwhile from another device, Harfang tells you; the sent copy stays untouched, and what you write here
  becomes a new draft.
- **Network lost while sending**: Harfang asks the server whether the message went out, and tells you. If it
  cannot know, the editor stays open (“Sending to be checked”): send again once the network is back, and it
  checks first. Nothing goes out twice without your agreement.
- **“It may have gone out”** (IMAP server): the sending server received the whole message, then the connection dropped
  before it answered. Nobody can tell whether it was sent; Harfang asks before trying again.
- **Refused address** (IMAP server): if the sending server refuses one address among others, the message goes
  to the others. A notice names the refused address and stays on screen; “Details” gives the reason.
- **Templates**: save a text you reuse often, then insert it with one click, images included, on all your
  devices.
- **Undo send**: if you turn this delay on in the settings, a banner lets you take the message back for a
  few seconds. It is then sent even if you have closed Harfang; if it is refused while you are away, you are told the next time you
  open it. Switching accounts or signing out sends it at once.

Ctrl + Enter sends the message.

- **Send later**: when your mail server can hold a message, a clock button next to “Send” offers “In one
  hour”, “Tomorrow morning” or a date and time of your choice. The server sends it at that time, whether
  Harfang is open or not. Until then, **Scheduled sends**, in the top-right menu, lists what is waiting and
  lets you cancel it: the message goes back to Drafts.

With an IMAP server, the name that goes with your messages is the one you enter in **Settings → Account**:
Harfang reminds you once if it is missing.

## Junk and senders

- **Junk** moves the message to Junk Email.
- **Not junk**, in that folder or in the banner above the message, puts it back in the Inbox.
- **Block a sender** (“⋯” menu): their next messages go straight to Junk.
- **Approve a sender**: their images always show and their messages stay in the Inbox.
- **Report phishing**: marks the message and sets it aside.

Both lists are managed in **Settings → Junk**, by address or by domain (`@example.com`).

## Rules

Rules file new messages automatically. They are in **Settings → Rules**.

![The rule editor](../images/en/regle.jpg)

- **Conditions**: From, To or Cc, Subject, Message body; “contains”, “does not contain” or “is exactly”.
  You can combine several.
- **Actions**, which can be combined: move, categorize, mark as read, flag, delete.
- **Order**: rules apply from top to bottom; the arrows change the order, the switch turns a rule off
  without deleting it.

![The list of rules](../images/en/regles.jpg)

From a message, “⋯ → Create a rule…” opens the editor with the sender already filled in. Rules apply to
incoming messages; they do not refile messages already received. Renaming a folder updates the rules that file
messages in it; deleting it tells you so.

## Contacts and calendar

The buttons under “New message” switch between mail, contacts and calendar, if your server offers them.

![Contacts](../images/en/contacts.jpg)

**Contacts**: create, edit, delete, write to a contact, find one (without its accents if need be, by number or by
company), and import an existing address book in vCard format (`.vcf`). Cards already there are not repeated: an
interrupted import can be resumed. A card can hold as many emails and phones as needed. Editing it only changes what you touch: labels,
photo, addresses and other details coming from elsewhere are kept.

![The calendar](../images/en/agenda.jpg)

**Calendar**: month or week view. Clicking a day creates an event; clicking an event edits it, without touching
its guests. Its **reminder** is chosen in the same place; Harfang tells you when the time comes (see
[Notifications](#notifications)). Changing its start also moves its end: its duration is kept. A busy day shows its first
events; “+3 more” shows them all. Recurring events are shown but are edited in your calendar application.

## Several mail accounts

If your Harfang was installed with its own accounts, you sign in to Harfang itself, then attach your mail
accounts — as many as you like.

![Two mail accounts in the account bar](../images/en/comptes.jpg)

- **Adding one**: the “+” badge, or **Settings → Mail accounts**. Choose the provider, give the account a
  **title** and a **badge color**, then enter its address and password. Gmail and iCloud ask for an app
  password rather than your usual one. Outlook.com, Hotmail and Microsoft 365 send you to Microsoft to sign
  in, if your administrator has set this up.

  ![Adding a mail account](../images/en/ajout-compte.jpg)
- **Switching**: the bar on the left shows one badge per account, with its title and its unread count. A
  click opens that account; the open one is recalled above the folders. Their order is changed in
  **Settings → Mail accounts**, by dragging an account or with the arrows. If an account cannot be opened,
  Harfang says why and goes back to the one you were reading. While a slow account opens, you can pick another
  one without waiting.
- **Writing from another account**: in a new message, the “From” line lists your accounts; what you already
  typed follows, attachments and images included. The first account's draft is removed only once the message is
  saved in the other. If the chosen account is down, the message stays where it was.
- **All inboxes**: the first badge gathers the recent arrivals of every account, and searches all of them at
  once, with the same operators as in a mailbox (`from:`, `subject:`, `before:`…). Hovering a message offers read/unread, archive and delete, with “Undo”; the action
  covers the whole conversation. A click opens the message in its own account. Each account shows as soon as it
  answers, and the view refreshes on its own.

  ![All inboxes](../images/en/toutes-les-boites.jpg)
- **Notifications while Harfang is closed**: in **Settings → Mail accounts → Set up**, tick “Notify me of
  new mail on this account while Harfang is closed” for the accounts you want, then turn notifications on in
  **Settings → Notifications** on each device. This works for Gmail too.
- **Two-step verification**: in **Settings → Profile and security**, you can require a 6-digit code from an
  authenticator app at each sign-in. Scan the QR code Harfang shows with that app, and keep the recovery
  codes it gives you.
- **Changing a title, a color or a password**: **Settings → Mail accounts → Set up**.
- **Your Harfang password** is changed in **Settings → Profile and security**. It also protects the passwords of
  your mail accounts: if it is ever reset by the administrator, you will have to enter those again.

A thin line in the account's color runs under the top bar, so you always know which account you are in.
Signatures and favorite folders belong to each account: a new message takes the signature of the account it
leaves from. On a phone, the badges are at the top of the folder
drawer.

<img src="../images/en/telephone-comptes.jpg" alt="The accounts on a phone" width="300">

## On a phone

Harfang adapts to the screen: the list takes the full width, and a message opens full screen with the
action bar at the bottom.

<img src="../images/en/telephone-liste.jpg" alt="The list on a phone" width="300"> <img src="../images/en/telephone-message.jpg" alt="A message on a phone" width="300">

| Gesture | Effect |
|---|---|
| Tap a message | Opens it |
| Tap the avatar | Selects it |
| Long press | Opens the message menu |
| Swipe right | Archives |
| Swipe left | Deletes |
| Pull the list down | Refreshes |

The phone's **Back button**, or the gesture, closes what is open, most recent first: a reply (kept in the drafts), the
message, a search, a folder, the menu. Once everything is closed, it leaves Harfang.

**Offline**: a banner says so, messages already read can be read again, and what you write is kept. What could not be done goes
back to the way it was. Once the network is back, the list updates by itself. Opened without a network, or while its server
restarts, Harfang waits and opens as soon as it can.

**Installing it like an app**: on iPhone, in Safari, Share button → *Add to Home Screen*. On Android,
browser menu → *Install app*.

## Notifications

In **Settings → Notifications**, turn on “New email notifications”. You are then notified even when Harfang is
closed, if the device allows it.

On iPhone and iPad, first install Harfang on the Home Screen, then turn the setting on from that icon. The
status line under the switch shows where the subscription stands, and “Show a test” checks that the device
can display a notification.

![Notifications in the settings](../images/en/reglages-notifications.jpg)

A notification says who is writing and, if you have several accounts, which one received the message, in parentheses:
**Lea Fortin (Work)**. What else it shows is chosen with **What they show**, on each device; an example changes before
your eyes.

| Choice | What appears |
|---|---|
| Subject and message | The subject, then up to six hundred characters of the message |
| Subject and start of the message | The subject, then the first words of the message |
| Subject | The subject (this is the starting choice) |
| Sender only | “New email” |
| No details | “New email”, without even the sender |

What you choose can be read on the lock screen. With local accounts, what must not be shown is not sent to the device.

- **A click opens the message** itself, in its account.
- **One message, one notification.** If more than five arrive at once, the latest are shown, and a line says how many others
  there are. The one for a message you have read goes away, here or at the next arrival.
- **Unread count on the icon**: on Harfang's icon, once installed. It is turned off in the same place.
- **Quiet hours**: no email notifications during these hours, on this device. Reminders still come through.
- **From whom**: everyone, your contacts and people you have written to, or only certain addresses (or a whole domain:
  `@example.com`).
- **Folders announced**: usually the inbox; you can add others, or remove it. (With an IMAP server and Harfang closed, the other
  folders are checked every three minutes.)
- **Calendar reminders**: those the event asks for (up to a month ahead), or a delay you choose for the others. They show while
  Harfang is open; with Harfang closed, for accounts being watched (local accounts). A reminder you close does not come back.
- **On iPhone and iPad**, the system adds “from” and the icon's name below the title by itself. No site can remove it;
  that name is chosen when adding Harfang to the Home Screen (“Mail”, for example).

## Settings

The settings button is at the top right (on a phone: in the account menu).

![Settings](../images/en/reglages.jpg)

The sections are grouped by subject. Those your mail server cannot serve are not shown.

| Group | Section | Content |
|---|---|---|
| Display | Appearance | Style (night comic, clear line or match system), density, language, shortcuts, debug mode |
| | Message list | Message preview, avatars, conversation grouping, sorting, quick actions on hover |
| | Reading | Reading pane, order within a conversation, mark as read, external images, quoted text, senders without warnings |
| Mail | Composing | Font, undo send, forgotten attachment, default reply, signature, templates |
| | Notifications | New email notifications on this device, what they show, quiet hours, people and folders, unread count on the icon, calendar reminders, and where the subscription stands |
| | Categories | Name of each color (not with Outlook.com or Exchange, which keep neither tags, pins nor snoozes) |
| | Junk | Blocked and safe senders |
| | Rules | Automatic filing |
| | Account | Storage used, automatic out-of-office reply; with an IMAP server, your display name and sending address |
| Harfang | Mail accounts | With local accounts: your mail accounts, their title, color and order |
| | Profile and security | Your name, your Harfang password, two-step verification, signing out your other devices |
| | Administration | Administrators only: people, invitations, allowed servers, backups, sign-in log |
| | About | The Harfang version, how it is running, the open account and what it offers, links to help |

![The signature and its formatting bar](../images/en/reglages-redaction.jpg)

A **signature** can hold an image (a logo, a photo): paste it, drop it, or choose it with the “Insert an image”
button. Harfang makes it lighter; it follows you from one device to another, and leaves as a real part of the
message, which every mail program shows. An image copied from a website stays a link to that site. Signatures and
templates share a limited room (a few images): Harfang says so when it is full.

The **About** section shows the installed version. Its **Copy this information** button prepares what to
attach to a problem report: version, mode, account type and browser — never an address or a name.

![The About section](../images/en/a-propos.jpg)

Your signatures, templates, favorites, categories and reading preferences follow you from one device to
another: what you change on one adds to what you changed on the other. Pane widths, style and notifications stay
specific to each device.

**Signing out** stops this device's notifications and leaves nothing personal on it: no signature, template,
learned address or attachment. If you are the one coming back, notifications resume. Another person signing in
with the same browser inherits nothing.

The “Clear line” style is the light counterpart of the default style:

![The Clear line style](../images/en/ligne-claire.jpg)

## Keyboard shortcuts

| Key | Action |
|---|---|
| `J` or `↓`, `K` or `↑` | Next, previous message |
| `N` | New message |
| `R`, `A`, `F` | Reply, reply all, forward |
| `E` | Archive |
| `Delete` | Delete |
| `V` | Move |
| `U` | Read / unread |
| `S` | Flag |
| `X` | Select |
| `/` | Search |
| `Ctrl` + `Enter` | Send |
| `Esc` | Close or cancel |
| `?` | Show this list |

Single-key shortcuts can be turned off in **Settings → Appearance**.

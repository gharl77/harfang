# User guide

*[Français](../fr/guide.md)*

Harfang looks like a comic-book page. At the top, the masthead: the modules (Mail, Contacts, Calendar, Tasks) and the
search. Below it, “Write!” and tabs for the everyday folders (inbox, to do, your favorites, drafts, sent, archive, junk,
trash); the others are in the **All folders** drawer. Then two panels: the message list and the open message. A message
that arrived less than a day ago, and is still unread, wears a “New!” star (never in junk or trash).

Two other layouts can be picked in **Settings → Appearance → Layout**, with no change to what Harfang does: **the scroll**
(a single column, messages as speech bubbles beside the sender's portrait, each one opening in place) and **the
newsstand** (messages as cards, the open message beside them). The choice applies to the device where it is made.

![The inbox](../images/en/boite-de-reception.jpg)

> **Depending on your mail server.** The calendar needs a server that offers one; notifications while Harfang is closed
> need a JMAP server such as Stalwart, or local accounts. Contacts, rules, blocked and safe senders and the out-of-office
> reply come from your server if it offers them; otherwise Harfang keeps them itself. Whoever installed Harfang can tell
> you what you have; the details are in the [administration guide](administration.md#mail-servers).

## Contents

- [Reading](#reading)
- [Sorting and organizing](#sorting-and-organizing)
- [Searching](#searching)
- [Writing](#writing)
- [Follow-ups](#follow-ups)
- [To do](#to-do)
- [Junk and senders](#junk-and-senders)
- [Rules](#rules)
- [Out-of-office reply](#out-of-office-reply)
- [Contacts](#contacts)
- [Calendar](#calendar)
- [Tasks](#tasks)
- [My day](#my-day)
- [Shared mailboxes](#shared-mailboxes)
- [Several mail accounts](#several-mail-accounts)
- [On a phone](#on-a-phone)
- [Passkeys (Face ID, Touch ID)](#passkeys-face-id-touch-id)
- [Connected devices](#connected-devices)
- [Offline](#offline)
- [Notifications](#notifications)
- [Home Assistant](#home-assistant)
- [Settings](#settings)
- [Accessibility](#accessibility)
- [Keyboard shortcuts](#keyboard-shortcuts)

## Reading

Click a message to open it. Messages of the same conversation are grouped: the most recent one is expanded,
the others expand with a click on their header.

![An open message](../images/en/message.jpg)

- **External images**: they can tell the sender that you opened the message. By default, they show by themselves for
  people you know: your address book, people you have written to, approved senders and the list of images always
  allowed. For others, a banner offers “Show images” (this message only), “Always for” the address and “Always for” its
  domain (“bookshop.ca” for “news.bookshop.ca”; never Gmail, Outlook, iCloud or the other services where anyone can get
  an address). They never show by themselves in Junk, nor when your server could not confirm the sender; your own
  address, the one most often forged, is enough only when the server confirmed the message. Tracking pixels (tiny or
  hidden images) are never loaded. The choice and the list are under Settings → Reading.
- **Through the Harfang server**: the images you show go through your Harfang server, as with Gmail, Fastmail or Proton.
  The sender sees the server, not your device or your browser, nor where you are reading from (unless you are reading
  where the server is). They can still tell that the message was opened, and when. The administrator can turn this
  off: images then come straight to the device.
- **Attachments**: a click opens a preview for images, PDFs and text; the arrow downloads the file.
  “Download all” appears when there are several.
- **winmail.dat**: this file, which Outlook attaches when it keeps the formatting to itself, holds the real
  attachments. Harfang takes them out: they show right below, and open like the others. If there are none, the
  formatted text opens as “message.rtf”. An attached message or an embedded object do not come out: Harfang says so.
- **Unsubscribe**: the link appears next to the recipients when the newsletter allows it. To see all your newsletters at once, see
  [Sorting and organizing](#sorting-and-organizing).
- **A person's card**: clicking a name, sender or recipient, shows their address and says whether you know them. You can write to
  them, find their messages, add them to your contacts, approve or block them.

  ![A sender's card](../images/en/fiche.jpg)

- **A card you receive** (`.vcf`) is added to your contacts with one click, next to the attachment.
- **Invitations**: a card summarizes the event, at your time. **Accept**, **Maybe** or **Decline** sends your reply to the
  organizer, whose calendar records it by itself, and puts the event in yours (or takes it out). You can change your mind. An
  invitation that expects no reply is added with one click. A repeated invitation is added with all its dates; if your calendar
  server takes only one, Harfang says so. If it takes place online, a button lets you join it. The reply of one of your guests is
  noted by itself in your calendar; a cancellation reads the same way.
- **“Be careful with this message”**: Harfang warns you when a link leads somewhere other than it says, when your server could not
  authenticate the sender, or when someone bears the name of one of your correspondents with another address. The message
  itself is not altered. “Report phishing” sets it aside; “Hide” removes the warning from this message; “No more warnings for…”
  applies to everything from that sender, as long as your server confirms it is really them (the list is under Settings → Reading).

  ![A warning above a doubtful message](../images/en/prudence.jpg)

- **Importance**: a high-importance message carries a red “!” next to its date; a low-importance one, an arrow.
- **Read receipt requested**: Harfang says so above the message, with **Send the receipt** and **Don’t send**. Nothing is
  sent without you, and the question does not come back; if the receipt would go somewhere other than the sender, the
  address is shown. Nothing is asked for junk. Settings → Reading → “Ask me about read receipts”, turned off, refuses them all. A
  receipt that comes back to you says plainly who opened your message.
- **Returned message** (“Undelivered Mail”, “Delivery Status Notification”): above the report, Harfang says plainly to whom the
  message was not delivered and why (address does not exist, mailbox full, message too large, refused for lack of SPF, DKIM or
  DMARC…); the server's exact answer unfolds. **Fix and send again** reopens the message you sent, refused addresses marked in
  red: you only need to correct them. If it is no longer in your sent items, the copy the report carries is taken up as a draft.
  A delay report (“the server is trying again”) says so without alarm, with the date until which the server will keep trying.
- **One-time code**: when a message gives a code to type in (verification, sign-in, forgotten password), Harfang shows it
  above the message with **Copy code**. Other codes (promo, postal, customer, tracking, error) are not taken for one, and a
  doubtful or junk message offers none. The message itself is not changed.
- **Verified sender**: when the sender's domain signed the message (DMARC), that domain shows next to their name (“✓ bank.com”):
  that is what to look at, not the display name, which can be anything. A brand that protects its name can also publish its
  logo (BIMI): it then replaces the initials. Settings → Reading → “Verified senders’ logos” turns them off.
- **Sent by**: when a message goes out on someone's behalf without coming from them (an assistant, a mailing service, a mailing
  list: the “Sender” header), the header of the open message says so, next to the sender: “sent by”, and the address of whoever
  really sent it. Hovering gives the details. The message itself is not changed.
- **Reservations and parcels**: when a message describes a flight, a hotel, a restaurant table, a show, a rental car, a train or a
  parcel the way Gmail reads it (schema.org), a card sums it up above the message: times are local to the place (a flight's
  arrival, in arrival time), the reservation number can be copied, **Add to calendar** opens an event already filled in, and
  **Track the parcel** leads to the carrier. A cancelled reservation is struck out. A doubtful or junk message has none.
- **Links**: an email address opens Harfang's editor; a link to another part of the message leads there. A link to a web page
  opens without its tracking parameters (`utm_source`, `fbclid`, `gclid`…), and without the detour through Google, Facebook or
  YouTube when the target address is written in it: the site does not learn which newsletter you came from. The message itself
  keeps its links, and security detours an organization wants (Outlook Safe Links) stay. Settings → Reading → “Open links without their
  tracking parameters”, turned off, does without it.
- **Translate** (if the administrator installed a translator): a message written in another language than Harfang's says so
  above its text, with **Translate to English**. The translation takes the text's place, formatting, links and images included,
  and **Show original** goes back; the message itself is not changed. “Don't offer it again for this language” remembers;
  the message's “⋯” menu always translates, even without an offer. Only the message's text goes to your server's translator,
  nowhere else. Settings → Reading → “Offer to translate a message written in another language”, “Translate to”, and the languages
  no longer offered.
- **Assistant** (if the administrator chose one): the sparkle in a conversation's header, or “Summarize the conversation” in a
  message's “⋯” menu, writes its summary above its messages: a few lines, to copy or redo. **Suggest a reply…** (same menu, or
  the sparkle in the quick reply) writes a draft from what you want to say (“yes for Thursday, ask what time”); **Reply with
  this text** puts it in the compose window, above the quoted message — or in the quick reply —, where you read it over before
  sending. The assistant can be wrong: what it writes is read apart, never in place of a message. Only the conversation you are
  reading goes to the model (without the quoted history or the recipients), and only when you ask; the summary says who wrote
  it. Settings → Reading → “Offer to summarize a conversation and draft a reply”, turned off, hides it.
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
| To do | Gives the message a due date: today, tomorrow, a date and a time, or none (see [To do](#to-do)) |
| To another account | In “Move”: the message goes to one of your other accounts (see [Several accounts](#several-mail-accounts)) |
| Snooze | From the “⋯” or right-click menu: the message leaves the inbox and comes back, unread, at the time you choose. It stays at the top, under “Back from snooze”, until you file it (or three days after you read it). Meanwhile it waits in the “Snoozed” folder, which you can rename |
| Ignore conversation | From a message's “⋯” menu: the conversation goes to Deleted Items, and the replies that continue it join it as soon as Harfang sees them arrive. With Harfang closed, the server takes care of it for watched accounts (local accounts), without a notification. What you sent stays where it is. “Undo” in the banner; from Deleted Items, “Stop ignoring conversation” brings it back to the inbox. The list can be reviewed under Settings → Reading |

An “Undo” banner appears after a move or a deletion.

**Quick steps**, as in Outlook: several actions in one go. For instance “Done” (mark as read, then archive), “Reply and delete”,
or “Forward to” an address chosen beforehand. You create them under **Settings → Message list**, from a model or a blank step, or
from the lightning button in the top bar. You run them from that button, by right-clicking a message, from the palette (`Ctrl` +
`K`) or with their shortcut, `Ctrl` + `Shift` + `1` to `9`. Whatever the order chosen, Harfang first sets the marks (read, flag,
pin, category), then opens the reply or forward, then files the message; a reply or forward is only done for one message at a
time. They follow the person from one device to another, account by account.

- **Multiple selection**: tick the box that replaces the avatar on hover, or use Ctrl/Cmd-click and
  Shift-click.
- **A whole folder**: the box at the top ticks what is shown. A line then offers to “Select all 408”, including what is not shown:
  moving, deleting, marking as read or flagging applies to everything, after confirmation, and can be undone. A message that
  arrives after the selection is not part of it.
- **Filters**: All, Unread, Flagged, Attachments, People, Newsletters, above the list (and in the sort button, under “Show”).
  “Newsletters” keeps what comes from a mailing list or a bulk sender (messages with a `List-Id` or `List-Unsubscribe`
  header); “People”, everything else.
- **Gmail categories**: in the inbox of a Gmail account, a row of tabs above the filters — All, Primary, Promotions,
  Social, Updates, Forums — shows the messages Gmail sorted into each category, like Gmail's own tabs. Gmail does the
  sorting: Harfang asks it, and moves nothing. The tabs combine with the filters (unread Promotions, for instance). The
  sort button hides or shows them (“Gmail categories”), and that choice follows the person across devices.
- **Sorting**: the button to the right of the folder name sorts by date, sender, subject or size, turns
  conversation grouping on or off, and filters by category.
- **Newsletters** (account menu, top right): who writes to you in numbers, how many messages, what share of them you read. From there
  you can unsubscribe, file the sender in a folder, block them, or throw away all their messages at once, with “Undo”.

  ![Newsletters](../images/en/infolettres.jpg)

- **Attachments** (account menu, or the palette): every file received and sent, from all folders, newest first, without having
  to find the message that carries it. By type (images, PDF, documents, others), received or sent, and by search (file name,
  sender, subject). A file opens in place or downloads; “Open the message” leads to the message. Not the trash, junk or
  drafts; not the logos placed in the text, nor invitations.
- **Make room** (Settings → Account, under “Storage used”, or the palette, `Ctrl` + `K`): the heaviest messages in all folders
  (over 2, 5, 10 or 25 MB), with the attachment that weighs the most; check them, move them to the trash, with “Undo”.
  Below, those who send the most of these large messages, to delete at once. The trash and junk are emptied from there, and the newsletters are one click away. A mailbox that is 90% full says so, once a
  day, with a way to fix it.
- **New senders to screen** (Settings → Reading → “Screen new senders first”): the first message from someone who
  never wrote to you, and whom you never wrote to, goes to a “To screen” folder rather than the inbox. A notice above the
  inbox says how many are waiting; “Screen them” shows them, by sender. **Accept** brings their messages back to the inbox,
  where the next ones will arrive; **Refuse** blocks them (with the server's rules, if it has them) and moves their messages
  to junk — or else to Deleted Items, and the next ones too. A message that gives a one-time code is never held, nor one from
  someone in your address book. Only messages arriving after the choice are screened; with Harfang closed, the server takes
  care of it for watched accounts (local accounts), without a notification.

- **Folders**: right-click a folder (or its “⋯” button) to create a subfolder, rename, delete, mark all as
  read, empty, or add it to the **favorites**, which become tabs above the list.
- **Sharing a folder** (same menu, “Share…”): when your server allows it (Stalwart, for instance, or an IMAP server that knows
  access rights), open one of your folders to another person on the same server. Look them up by name or address, then pick
  “Can read”, “Can read and file” (add, remove, move, flag) or “Can do everything” (also subfolders, rename, delete, share in
  turn). They find it among their shared mailboxes. The same window shows who already has it, and removes someone in one
  click. Depending on the server, what they read may show as read for you too.
- **Export, import**: from the same menu, “Export (.mbox)” puts the whole folder in a file that mail programs can read
  (Thunderbird, Apple Mail…). “Import messages…” takes an `.mbox` file (from Harfang, Thunderbird, Apple Mail, Google Takeout…) or
  `.eml` messages: each keeps its date and its marks (read, flag), and those the folder already has are not repeated, so an
  interrupted import can be resumed. It is followed above the list, stops with a button, and “Undo” removes what was just imported.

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

**Search by describing** (with the [assistant](#reading), when it is offered): at the top of the advanced search, describe what
you are looking for in everyday words — “invoices from Paul since September” —, then `Enter` or **Fill in**. The assistant fills
in the fields (from, to, subject, words, dates, attachment): check them, correct them if needed, then **Search**. Only your
sentence goes to the model, with today's date (to understand “last week”); no message does. The command palette leads there
too: “Search by describing…”.

**Saved searches**: a search you run often can be kept like a folder. After searching, “Save the search”, above the results,
gives it a name; it then appears in the “All folders” drawer, under “Searches”, and runs again in one click, in the same folder or in all
folders, as it did at first. Right-click (or “⋯”) to rename or remove it. They follow the person from one device to another,
account by account.

With an IMAP server, searching all the folders of a large mailbox can take a few seconds: the first results
show at once, the list fills in folder by folder (a line under the title says how far it is), and you can open
a message meanwhile. With Gmail, archived messages are found too.

## Writing

“Write!” (on a phone, the button at the bottom right) opens the editor; Reply, Reply all and Forward include the original message under your text,
images included. If you have not shown that message's external images, they keep their place in the editor
without being loaded, and still go with what you send. Once shown, they go through the Harfang server in the editor too;
the message you send keeps their original address.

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

- **Quick reply**: under the most recent message of a conversation, “Reply to…” waits for a few words; **Send** (or `Ctrl` +
  `Enter`) sends them without leaving the conversation. The reply goes like any other: your signature, the message quoted
  below, “Undo send”. “Reply all” can be ticked when there are other recipients; the “Continue in the editor” arrow moves
  there, with the text already written. If something stops it (an attachment announced but missing, for instance), the editor
  opens by itself. What you type stays there until it is sent.
- **In its own window**: on a computer, the editor's “Open in a new window” button saves it, then picks it up in a separate
  window, to place next to Harfang. The window's title is the message's subject; it closes by itself once the message is sent
  (after “Undo send”, if there is one) or closed.
- **React with an emoji**: the smiley button, next to “Forward”, offers 👍 ❤️ 😂 😮 😢 🙏 🎉 👏. The reaction goes at once,
  to everyone, as in Gmail: people who read their mail in Gmail (or Harfang) see it under their message; others receive a
  short “… reacted to your message” email. Reactions sent to you read the same way, under the message, with who sent them:
  they do not clutter the conversation. Clicking someone else's reaction adds yours. As in Gmail, there is no reaction to a
  newsletter, to a message you received as a blind copy, or to one sent to more than 20 people.

- **Several identities**: changing “From” also changes the signature, as long as you have not edited it. If your server
  gives an identity a reply address or a blind copy, they are followed; the blind copy shows in Bcc, where it can be
  removed.
- **Formatting**: bold, italic, underline, strikethrough, color, highlighter, size, lists, link, table. In a table, Tab
  moves to the next cell (Shift+Tab: the previous one), and adds a row after the last one. A pasted passage keeps its colors, except
  nearly white or nearly black text: it takes the message's, to stay readable for whoever receives it. In the dark
  theme, quoted text that chooses its colors is shown on white paper; what you send keeps none of it.
- **Attachments**: the “Attach” button, or drag files into the window. An image pasted or dropped into the
  text, or chosen with the “Insert an image” button, stays there, at the cursor. An attachment being uploaded shows its progress and can be
  cancelled; if it is cut off, it starts again when the network is back. If you announce an attachment and there is none, Harfang
  asks before sending (Settings → Writing turns this off). An attachment stays valid for as long as you write. If the server loses it
  anyway, it is struck through and marked “missing”: your text is still saved, but the message does not leave
  until you have removed it or attached it again.
- **Large files, as a link** (if the administrator allows it): a file too large for your mail server is not refused; Harfang
  offers to **send it as a link**. The file is uploaded to the Harfang server, and the message carries a link to download it
  (“File: plan.pdf (1.2 GB), download by …”), valid for 1, 7 or 30 days. For a smaller file, “Attach a file as a link…” is in
  the message options (“⋯”). Anyone with the link can get the file until it expires: only send it to whoever should have it.
  Removing the attachment from the editor also removes the file from the server; cut off on the way, the upload picks up where
  it was. **Settings → Writing → Files sent as links** lists what you sent, until when, and how many times each was downloaded:
  copy a link, or remove the file (its link then leads nowhere).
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
  devices. Written in a template, `{first name}`, `{name}`, `{email}`, `{subject}`, `{date}`, `{day}`, `{time}` and
  `{me}` are filled in when you insert it, from the first recipient and the subject; what has no value yet stays
  written, already selected: type over it. The French names (`{prénom}`, `{objet}`…) work too.
- **Mention someone**: in the text, type “@” then the first letters of a name, and pick from the list (arrows, Enter).
  The person is written (“@Léa Fortin”, a link to their address) and added to the recipients if they were not there.
  Escape leaves the “@” as it is.
- **Spelling and grammar** (if your administrator installed a checker): as you write, spelling mistakes are underlined in
  red, grammar mistakes in blue, and style or typography issues in ochre. Click an underlined passage, or press `F7`, to see
  what the checker says about it and what to put instead; `F7` again moves to the next mistake, and `Escape` takes you back
  to the text. **Ignore** leaves that passage alone in this message; **Add to dictionary** (a name, a term from your work)
  makes it accepted everywhere, on all your devices. The checker recognises the language you write in by itself; the quoted
  message and the signature are not checked. **Settings → Writing** turns it off and shows your dictionary. If it does not
  answer, or if your browser cannot underline this way, the browser's own spellchecker stays on.

  ![A mistake underlined as you write, and what the checker says about it](../images/en/correcteur.jpg)

- **Offering times** (with a calendar): the editor's **Availability** button looks in your calendar for free times on weekdays.
  Choose the length (30 minutes to 2 hours), the period (the next 3 or 7 days, the next 2 weeks) and the hours (9 am to 5 pm, at
  first); tick those to offer, then **Insert**: the list is written into the message, with the time zone. An event marked
  “free”, cancelled or declined does not count; an all-day event, only if it says it is busy. It is text, which you check
  before sending: your calendar is shown to nobody, and nothing is booked in it.

  ![Free times from the calendar, to offer in a reply](../images/en/disponibilites.jpg)

- **Message options** (the composer's “⋯” button): **high** or **low importance**, which Outlook and most mail apps show;
  and **request a read receipt**. What you chose is recalled under the recipients, removed with one click, and kept with the
  draft. A receipt is never guaranteed: the recipient chooses whether to send it.
- **Forward as attachment** (a message's “⋯” menu): the whole message goes attached, as an .eml, with its headers and
  attachments; the recipient opens it like an email. Handy to report a message to whoever runs your email.
- **Resend this message** (the “⋯” menu of a message you sent): it reopens as a new one, with its recipients, subject,
  text, attachments and importance; change what you need and send.
- **Undo send**: if you turn this delay on in the settings, a banner lets you take the message back for a
  few seconds. It is then sent even if you have closed Harfang; if it is refused while you are away, you are told the next time you
  open it. Switching accounts or signing out sends it at once.

Ctrl + Enter sends the message.

- **Send and archive**: when replying or forwarding, this button, next to “Send”, sends the message and files the conversation
  in the archive: the inbox keeps only what is left to do (`Ctrl` + `Shift` + `Enter`). A notice says so, with **Unarchive**.
  The button can be removed in Settings → Writing.
- **Send later**: when your mail server can hold a message, a clock button next to “Send” offers “In one
  hour”, “Tomorrow morning” or a date and time of your choice. The server sends it at that time, whether
  Harfang is open or not. Until then, **Scheduled sends**, in the top-right menu, lists what is waiting and
  lets you cancel it: the message goes back to Drafts.

With an IMAP server, the name that goes with your messages is the one you enter in **Settings → Account**:
Harfang reminds you once if it is missing.

**Other sending addresses** (IMAP server): in the same place, add an alias or another address of yours (up to twenty).
“From” offers them, each can have its own signature (**Settings → Writing**), and a reply goes from the address that
received the message. The sending server must accept them: with Gmail, first add the address under **Settings → Accounts
and Import → Send mail as**; otherwise, Gmail sends from your main address. With no name, an added address takes the one
of your main identity.

## Follow-ups

While writing, the bell next to “Send” asks Harfang to tell you **if nobody replies**: within two days, a week, or on the date you
choose. (For a message already sent: its “⋯” menu.) If a reply arrives, or if you follow up yourself, nothing happens. Otherwise,
when the time comes, a banner above the inbox says so — and, for an account set to listen, a notification. An out-of-office reply or
a delivery failure does not count as a reply.

![Follow-ups](../images/en/relances.jpg)

**Follow-ups**, in the account menu, lists what is waiting: **Follow up** prepares a message to those you had written to, **Later**
postpones the reminder, **Forget** removes it. The choice is a keyword on the sent message: it holds on all your devices. (Not with
Outlook.com or Exchange, which do not keep keywords.)

## To do

A message to deal with gets a due date, like Outlook's follow-up flags: the “To do” button of the bar, the “⋯” menu, a right-click,
or the `T` key. Today, tomorrow, this week, next week, a date and time of your choice, or no due date.

![The “To do” list](../images/en/a-faire.jpg)

- The due date shows on the row and at the top of the message, in red once it has passed. “Done” removes it; “Undo” goes back.
- The **To do** tab, above the list, gathers those of every folder, most urgent first: overdue, today, tomorrow, this week, later, no
  due date. Its number counts what is due today or overdue; the inbox reminds you too.
- **The reminder**: on the day, at 9 a.m. (or at the time you chose), Harfang tells you, with a notification if the page is not in
  front of you. With local accounts, a watched account notifies even when Harfang is closed.
- The **calendar** shows due dates on their day; a click opens the message.
- The due date is written on the message itself, on your server: it follows you from one device to another. (Not with Outlook.com
  or Exchange, which do not keep these marks.)

## Junk and senders

- **Junk** moves the message to Junk Email.
- **Not junk**, in that folder or in the banner above the message, puts it back in the Inbox.
- **Block a sender** (“⋯” menu): their next messages go straight to Junk.
- **Approve a sender**: their images always show and their messages never go to Junk. Your rules still apply to them as to anyone
  else.
- **Report phishing**: marks the message and sets it aside.

Both lists are managed in **Settings → Junk**, by address or by domain (`@example.com`).

## Rules

Rules file new messages automatically. They are in **Settings → Rules**.

![The rule editor](../images/en/regle.jpg)

- **Conditions**: From, To or Cc, Subject, Message body; “contains”, “does not contain” or “is exactly”.
  You can combine several.
- **Actions**, which can be combined: move, categorize, mark as read, flag, delete.
- **Order**: rules apply from top to bottom; the arrows change the order, the switch turns a rule off
  without deleting it. If two rules file the same message, the last one wins.

![The list of rules](../images/en/regles.jpg)

From a message, “⋯ → Create a rule…” opens the editor with the sender already filled in. Rules apply to
incoming messages. A rule's ▷ button also applies it to **messages already received**: Harfang searches, tells you how many it would
touch, and does nothing without your consent; “Undo” puts them back. Renaming a folder updates the rules that file
messages in it; deleting it tells you so.

If your mail server has no rules (Gmail, iCloud, Outlook…), **Harfang applies them itself**, as well as blocked and safe senders: at
all times if the account is set to listen (see [Several mail accounts](#several-mail-accounts)), otherwise while Harfang is open. It
only touches what arrives after a rule was created; a message you put back yourself stays there.

**Sub-addresses**: “you+shop@example.com” reaches “you@example.com”, if your server accepts them (most do). Give one to each
site: at the bottom of **Settings → Rules**, type its name, copy the address, and “File what arrives there…” opens the editor with
the condition already filled in. A message received at a sub-address says so under its header (“Received at you+shop@…”), with
the same buttons. If it starts getting spam, you will know who let it slip, and a rule can throw it all away.

**Sweep** (as in Outlook): right-click a message, or open its “⋯” menu, and “Sweep…” deals with everything this sender has in this
folder:

- **Move everything, now**: once, keeping nothing for later;
- **Move everything, now and from now on**: what arrives later goes the same way;
- **Keep only the latest**: this week's newsletter replaces last week's;
- **Keep only those from the last days** (3, 7, 10, 30 or 90): offers older than ten days go away on their own.

What is moved goes to deleted items, the archive or the folder you choose; “Undo” puts everything back, and removes the kept
sweep. A flagged message stays where it is. Harfang does the sweeping, for every account: while Harfang is open and mail arrives
(at most once a minute), and at all times if the account is set to listen. Kept sweeps are listed, and can be removed, at the
bottom of **Settings → Rules** (“Automatic sweep”).

![Sweep: from a shop that writes every week, keep only the latest](../images/en/menage.jpg)

## Out-of-office reply

In **Settings → Account**: a subject, a text, and dates if any. As long as it answers, a banner above the inbox reminds you, and lets
you stop it.

When the mail server offers none, Harfang replies itself, if the account is set to listen or while it is open: at most once a week to
each person, never to a list or a robot, and only to those who write to you directly.

## Contacts

The modules in the masthead (at the bottom of the screen, on a phone) switch between mail, contacts, calendar and tasks.

![Contacts](../images/en/contacts.jpg)

Create, edit, delete, write to a contact, find one (without its accents if need be, by number or by company), import an address book
in vCard format (`.vcf`) and export it. Cards already there are not repeated: an interrupted import can be resumed. A card can hold as
many emails and phones as needed; the postal address, title and website of a card coming from elsewhere are shown; the **birthday**
can be entered, and shows in the calendar. Editing it only changes what you touch: labels and other details are kept.

- **Photo**: “Add a photo”, in a card's “Edit” window. It is cropped to the center and reduced (256 × 256) before being saved, then
  shows in place of the initials: in the address book, the message list and the open message. A photo that is only a web address is
  never loaded: the site would know you are looking at the card, and when.
- **Groups**: “New group…”, in the address book's “More actions” button, gathers contacts chosen by name and addresses from
  elsewhere. **Write to the group** (on its card), or its name typed in “To”, makes each of its members a recipient. A card's
  “Groups” button adds it to a group or removes it. Apple groups (iCloud, macOS Contacts) and vCard 4 groups are imported and
  exported with the address book. On a CardDAV server, a group is a group card, as at Apple: an application that does not know
  groups shows it as an ordinary card.
- **Merge duplicates** (“More actions” button): Harfang finds the cards of the same person (same address, same number, same name
  written another way) and shows the one that will remain; you tick the sets to merge. Nothing is lost: addresses, numbers, notes,
  photo and groups move to the card kept.

If your mail server offers no address book (Gmail, Outlook…), **Harfang keeps one**, shared by those of your accounts that have none.

## Calendar

![The calendar, one week](../images/en/agenda.jpg)

- **Month, week or day**: the week and the day read hour by hour, all-day events at the top. Clicking a slot offers an event at that
  time; clicking a day's number shows that day. On a phone, the month and the week are lists. The options button chooses the
  **calendars shown** and the day the **week starts** on.
- **Add in plain words**: in the field of the bar, type “Dentist tuesday 2:30pm”, “Dinner friday 6pm @ Paul's”, “Gym every monday
  7pm” or “Holidays Dec 21-28”. Under the field, Harfang shows what it understood — the day, the time, the end or the length
  (“from 9 to 10:30am”, “for 2 hours”), the repetition (“every day”, “monthly on the 1st”, “every other monday”, “until Dec 20”),
  the place after “@” — before you press Enter; the event then goes into your default calendar, and “Undo” removes it. “More
  details…” opens the form instead, filled in; “Keep the text as is” refuses the reading. French and English are both understood
  (« Dentiste mardi 14 h 30 »). A time from 1 to 6 with no “am”/“pm” is read as the afternoon. What is between quotes is not
  read. With no time understood, Enter opens the form. On a phone, the options button shows the field.
- **An event**: click to open it. Changing its start also moves its end: its duration is kept. Its **reminder** is chosen in the same
  place; Harfang tells you when the time comes (see [Notifications](#notifications)).
- **Repeat**: every day, some days of the week, every two weeks, every month (on day 12, or the second Tuesday), every year; with no
  end, until a date, or a number of times. A repeating event opens as a card: edit **this date** or **the whole series**; delete one
  date, this one **and the following ones**, or everything. A more elaborate repetition, made elsewhere, is kept as it is.

  ![An event, its repetition and its guests](../images/en/evenement.jpg)

- **Guests**: add addresses, and Harfang sends the invitation when you save. Their replies are noted in the event when you open their
  message. If you change the time or place, remove someone or delete the event, Harfang offers to tell them. An event organized by
  someone else can be read, not edited.
- **Join**: if the event, its place or its description holds the link of an online meeting (Teams, Zoom, Meet, Webex, Jitsi…), a
  button leads to it, as in the reminder.
- **All your accounts together**: with several mail accounts, the calendar shows the calendars of each, in their colors; a new event
  goes to the one you choose. The options button hides or shows each calendar.
- **Subscribing to a calendar**: options button → “Subscribe to a calendar…”, then its address: an `.ics` file (holidays, school,
  sports team), a `webcal://` link, or the page of a public Google calendar. Harfang reads it again by itself (every thirty minutes,
  or what the calendar asks for) and keeps it: it still shows when its source does not answer. It can be read, not edited;
  “Subscribed calendars…” renames them, changes their color, refreshes or removes them. A private Google calendar is followed
  through its “secret address in iCal format”: in Google Calendar, Settings → the calendar → “Integrate calendar”. One-off events
  more than two years old are left out; series stay.
- **Birthdays**: those of your contacts show every year, if they have a date of birth.
- **Sharing a calendar** (options button → “Share “…”…”): on a JMAP server that allows it, open one of your calendars to someone
  on the same server: “Can view”, “Can edit” or “Can do everything”. It shows in their calendar.
- **Dragging**: in the week and the day, an event moves when dragged to another time or day, and grows when its bottom edge is
  pulled; drawing on an empty slot creates an event that long. “Undo” goes back; if it has guests, Harfang offers to tell them.
- **Searching**: the calendar's magnifier searches titles, places and descriptions, in every calendar, a year before and after.
- **From a message**: a message's “⋯” menu → “Create an event”. The title, the date and time the text announces (“Tuesday,
  December 8 at 2 pm”, “tomorrow at noon”, “mardi 8 décembre à 14 h”), a meeting link and the message are carried over; nothing is
  saved before “Save”.
- **Tasks** with a due date show on their day (see [Tasks](#tasks)); the options button hides them like a calendar.

## Tasks

Things to do that do not come from an email: pay a bill, call the plumber back, take out the recycling. The **Tasks** button, next
to the calendar. (For a message to deal with, see [To do](#to-do).)

![Tasks, sorted by due date](../images/en/taches.jpg)

- **Adding**: type a line at the top of the list, then Enter. It is read in plain words, as in the calendar: “Pay rent friday”,
  “Call the plumber tomorrow 9am”, “Take out the recycling every thursday evening”, “Finish the report by the 20th” give the due
  date and the repetition, shown under the field before Enter (“Keep the text as is” ignores them). “New task” also gives a
  priority and notes.
- **Sorted by due date**: overdue, today, tomorrow, this week, later, no due date. A “!” marks a high priority. Clicking a task opens
  its card.
- **Checking** a task removes it from the list; “Undo” puts it back. A task that **repeats** moves to its next date instead. The
  options button also shows **done tasks**, to reopen one.
- **Several lists** (groceries, home…): the menu at the top shows one, or all; a task changes list in its card.
- **In the calendar**, a task with a due date shows on its day; a click opens its card.
- **Where they are kept**: on your calendar server, if it keeps tasks (a JMAP server that offers them, or CalDAV: Nextcloud,
  Radicale…). Your other devices and the task apps connected to it see them too. Otherwise (Gmail, for instance), Harfang keeps them
  for you: you find them wherever you open Harfang, but not elsewhere. The bottom of the list says which.
- **Repeating**: in the card of a task that has a due date, “Repeat”: every day, every week (on some days), every two weeks,
  every month or every year, forever, until a date or a number of times.
- **Getting a reminder**: “Reminder”, in the same card: when due, 15 minutes, 1 hour or 1 day before; for a task without a
  time, that day at 9 am or the day before at 6 pm. A bell marks it in the list. The reminder shows like the calendar's, with a
  **Tasks** button; with Harfang closed, as a notification, for accounts being watched (see [Notifications](#notifications)).

  ![A task's card: repeating, getting a reminder](../images/en/tache-fiche.jpg)

- **From an email**: **Create a task…**, in a message's “⋯” menu (or a list row's menu), opens a task already filled in: the
  message's subject as title, the date it gives as due date (“by January 15, 2 pm”), and, in the notes, who sent it, when, and
  a link that reopens it. Nothing is saved before “Save”. An envelope marks it in the list; its card has an **Open the
  message** button.
- A repetition or a reminder made elsewhere that Harfang cannot read stays as it is (“Custom (unchanged)”), as do the subtasks
  and categories another app put there.

## My day

The **sun** button at the top right (or the `D` key) opens **My day** to the right of the inbox: what awaits you today,
without leaving your email.

- **Calendar**: today's events, from all your accounts, subscribed calendars and birthdays — those you hid in the calendar
  stay hidden here. What is over fades; what is happening now stands out.
- **Tasks**: those due today, and those overdue. A click opens one.
- **To do**: “To do” messages due today or overdue.

Drag a message from the list onto **Calendar** to make it an event, or onto **Tasks** to make it a task: the form opens,
filled in from the message (its subject, the date it mentions), and nothing is kept before “Save”.

On a wide enough screen, My day is a column that stays open from one visit to the next (on this device). On a phone or in
a narrow window, it opens on top, for a quick look; `Esc` closes it.

## Shared mailboxes

A mailbox others opened to you on the server — “info@…”, “sales@…”, a public folder — appears in the
“All folders” drawer, under **Shared mailboxes**. Harfang does not create these shares: the mail server's
administrator grants them.

- **On an IMAP server** (Dovecot, Cyrus…): each shared mailbox unfolds under its name, with its folders; a
  click on the name folds it, and its unread count stays in view. Public folders appear there too.
- **On a JMAP server** (Stalwart, Fastmail…): a click opens the mailbox in place of yours. The top of the
  folder drawer says so (“Shared mailbox: info@…”); **My mailbox** takes you back.
- **Work in it as at home**: read, file, mark. What you delete there goes to *its* trash (to yours if it has
  none); what you archive, to *its* archive — without an archive folder, Harfang says so rather than take
  the message out of the common mailbox.
- **Write on its behalf**: the mailbox's address joins the “From” choice, and the copy of what you send goes
  to its sent items. If the sending server does not let you write from that address, the message does not
  go and Harfang says so.
- **What stays yours**: your address book, your calendar, your rules, your out-of-office reply and what the
  device keeps offline. From a mailbox opened in place of yours, **Contacts** and **Calendar** first take you
  back home; an event noted from one of its messages goes to your calendar.

## Several mail accounts

If your Harfang was installed with its own accounts, you sign in to Harfang itself, then attach your mail
accounts — as many as you like.

![Two mail accounts in the account bar](../images/en/comptes.jpg)

- **Adding one**: the “+” badge, or **Settings → Mail accounts**. Choose the provider, give the account a
  **title** and a **badge color**, then enter its address and password. Gmail and iCloud ask for an app
  password rather than your usual one. The optional “Contacts (CardDAV)” and “Calendar (CalDAV)” fields
  expect a server address (iCloud, Nextcloud…); Gmail has none. The address of a published calendar (`.ics`,
  Google Calendar included) pasted there becomes a subscribed calendar. The settings of a Gmail account offer
  **Add my Google Calendar** instead, which subscribes to its secret address. Outlook.com, Hotmail and
  Microsoft 365 send you to Microsoft to sign in, if your administrator has set this up; so does “Gmail (Google
  sign-in)”, which can also link your Google calendar and contacts, editable. If the provider no longer lets
  Harfang in, **Reconnect** is enough: the account and its settings stay.

  ![Adding a mail account](../images/en/ajout-compte.jpg)
- **Switching**: one badge per account, above the list, with its title and its unread count. A
  click opens that account; the open one is recalled at the top of the folder drawer. Their order is changed in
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
- **From one account to another**: “Move” → “To another account…”, or drag messages onto an account's badge. Choose the account,
  the folder, then move or copy. Each message keeps its date, its read state and its marks. When moved, the original goes to its
  account's trash, only once it has arrived; “Undo” reverses everything. Several thousand messages go at once, with a line saying how
  far along it is and a button to stop. (Moving a whole mailbox is done folder by folder, or by
  [exporting and importing](#sorting-and-organizing).)

  ![To another account](../images/en/passage.jpg)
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
action bar at the bottom. The modules (Mail, Contacts, Calendar, Tasks) sit in a bar at the bottom of the screen, under
your thumb; the folder tabs scroll above the list, and the ☰ button, top left, opens the drawer with every folder.

<img src="../images/en/telephone-liste.jpg" alt="The list on a phone" width="300"> <img src="../images/en/telephone-message.jpg" alt="A message on a phone" width="300">

| Gesture | Effect |
|---|---|
| Tap a message | Opens it |
| Tap the avatar | Selects it |
| Long press | Opens the message menu |
| Swipe right | Archives (your choice) |
| Swipe left | Deletes (your choice) |
| Pull the list down | Refreshes |

**What a swipe does** is chosen for each direction, in **Settings → Message list**: archive, delete, mark as read or unread,
flag, move, snooze, to do, pin, junk, or nothing. Under the sliding row the action shows, in its color; past the threshold,
its icon grows, and letting go does it. Each action is also in the row's menu (long press). In “All inboxes”, a swipe
archives, deletes or marks as read or unread; the other choices do nothing there.

<img src="../images/en/balayage.jpg" alt="A swipe to the right: under the row, the chosen action, in its color" width="300">

The phone's **Back button**, or the gesture, closes what is open, most recent first: a reply (kept in the drafts), the
message, a search, a folder, the menu. Once everything is closed, it leaves Harfang.

**Without a network**: see [Offline](#offline). It is mostly useful on a phone.

**Installing it like an app**: on iPhone, in Safari, Share button → *Add to Home Screen*. On Android,
browser menu → *Install app*.

**Sharing to Harfang** (Android, once installed): a photo, a file, a link or a text shared from another application opens a new
message that holds it.

## Passkeys (Face ID, Touch ID)

On a device where you turn it on, Harfang opens without a password: your face, your fingerprint or the device's passcode is
enough — Face ID or Touch ID on iPhone, iPad and Mac, Windows Hello, an Android phone's fingerprint, a security key. The
password always remains an option.

- **Turning it on**: **Settings → Account** (with local accounts: **Profile and security**) → **Turn on for this device**.
  Some browsers, Safari among them, ask a second time: **Confirm with Face ID or Touch ID**.
- **Getting in**: on the sign-in screen, **Sign in with Face ID or Touch ID** (the name follows the device). On a device that
  has never used it here — your passkey comes from a keychain shared between your devices, for example —, the **Use a
  passkey** link does the same.
- **What Harfang keeps**: the public part of the passkey, and what it opens (your mail address and password; with local
  accounts, your encryption key) encrypted by a secret only your device can make again. Neither your face nor your fingerprint
  leave the device, and a copy of Harfang's data does not let anyone in.
- **With local accounts, it counts as two-step verification**: the code is not asked again, since the passkey takes both the
  device and your face, fingerprint or its passcode.
- **The list** says when each passkey was last used. **Remove** takes one away: a lost phone is removed this way from another
  device.
- **Your mail password changed**: the passkey can no longer get in, and Harfang says so. Sign in with the new password; **Turn
  on for this device** then brings the passkey up to date.
- **What it takes**: Harfang opened at an address by name, over HTTPS (not an IP address), and a device that gives Harfang the
  passkey's secret: iOS 18, iPadOS 18 or macOS 15 at least for Face ID and Touch ID; elsewhere, a recent browser. Otherwise
  Harfang says so, and the password keeps working.

## Connected devices

**Settings → Account** (with local accounts: **Profile and security**) → **Connected devices**: the devices and browsers where
Harfang is open in your name — “iPhone · Safari”, “Mac · Chrome” —, with when each one signed in and its last activity. The
one you are holding is marked **this device**.

- **Sign out** closes Harfang on another device: a lost phone, a borrowed computer. You will need to sign in there again to
  open it; with local accounts, it no longer gets notifications.
- **Sign out my other devices** closes them all, except this one, even those missing from the list (opened before it
  existed, for example).
- **Tell me when my account is opened on a new device** (at the top of the list, on from the start): when Harfang opens in your
  name on a device or in a browser where you had never signed in, a message arrives in your inbox (the device, the time, and the
  IP address the sign-in came from), which your new email notifications announce; with local accounts, your other devices also
  get a notification. If it wasn't you: sign that device out, then change your password. Nothing is sent the very first time
  you sign in.
- Harfang keeps neither the IP address nor the place of any of them: the kind of device and browser, and two dates. (The notice
  of a new sign-in gives the IP address, but Harfang does not keep it.)

## Offline

Without a network, a banner says so, messages already read can be read again, and what you write is kept. What could not be done
goes back to the way it was; once the network is back, everything updates by itself. Opened without a network, or while its server
restarts, Harfang waits and opens as soon as it can.

To go further, **Settings → Offline** offers to keep messages on this device: “Messages”, or “Messages and attachments”. Harfang
then opens even without a network — on a plane, in the subway — with your latest messages. And when the server is slow to
answer (after an update, on a slow network), it opens at once on what the device keeps; “What this device keeps; updating…”
shows above the list until the server's answer takes its place.

![Offline: the messages kept on the device, and a message waiting for the network](../images/en/hors-ligne.jpg)

- **What is kept**: the latest 200 inbox messages and their conversations, the most recent drafts, sent items, archives,
  favorites and open folder, what is to do, and the messages you just read; for your other accounts, their inbox. The messages'
  images and, if you want, their attachments (up to 4 MB each). Harfang keeps it up to date while it is open; the section says how
  many messages, how much room, and from when.
- **Without a network**, you read, search what is kept, file, mark, delete, and write. A sent message waits on the device and
  leaves when the network is back, **while Harfang is open**; a closed draft joins the others. “Waiting for the network”, above
  the list and in the account menu, shows what is waiting: you can take it up again or delete it. What you filed is done on the
  server when you are back.
- **Only once**: if the network drops in the middle of a send, Harfang checks when it is back before trying again. A message is
  never sent twice.
- What concerns a whole folder (mark all as read, empty), the calendar, the contacts and external images need the network.
- **Your privacy**: these messages are kept by the browser, on this device, without encryption of Harfang's own. Choose this on a
  device that is yours, protected by a passcode. Signing out erases everything; a session that ends erases the messages (what was
  waiting to leave stays for when you are back). With no news from the server for thirty days, the kept messages are erased.
  “Erase everything” empties the device at once.
- It needs an `https` address, and a sign-in with “Stay signed in on this device” ticked: that says the device is yours. A sign-in
  without it erases what was kept, once what was waiting has left. The administrator may not offer this mode (see
  [`OFFLINE`](administration.md#configuration)).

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
- **A one-time code** is read first (“Code: 482913”), as soon as the notification shows the subject; never with “Sender only” or
  “No details”.
- **Buttons**, on Android and on computers: **Archive** and **Mark as read**, without opening Harfang; **Copy code** instead of
  “Archive” when the message gives one (Harfang comes to the front and copies it); **Join**, on the reminder of an online meeting.
  (Safari and iPhones show none.) With Harfang open, a code's arrival is announced in the page, with **Copy code**.
- **One message, one notification.** If more than five arrive at once, the latest are shown, and a line says how many others
  there are. The one for a message you have read goes away, here or at the next arrival.
- **Unread count on the icon**: on Harfang's icon, once installed. It is turned off in the same place.
- **Quiet hours**: no email notifications during these hours, on this device. Reminders still come through.
- **From whom**: everyone, your contacts and people you have written to, or only certain addresses (or a whole domain:
  `@example.com`).
- **Folders announced**: usually the inbox; you can add others, or remove it. (With an IMAP server and Harfang closed, the other
  folders are checked every three minutes.)
- **Calendar reminders**: those the event asks for (up to a month ahead), or a delay you choose for the others; those of
  [tasks](#tasks), from their card. They show while Harfang is open; with Harfang closed, for accounts being watched (local
  accounts). A reminder you close does not come back. Three notices show at a time: if more come, the others wait until one
  is closed. “Never” turns off those of tasks too.
- **On iPhone and iPad**, the system adds “from” and the icon's name below the title by itself. No site can remove it;
  that name is chosen when adding Harfang to the Home Screen (“Mail”, for example).

### The morning summary

With local accounts, **Settings → Notifications → Morning summary** picks a time (6 a.m. to 10 a.m.): every day at that time,
one notification says what awaits you — today's events (the first ones with their time), tasks due or overdue, “To do”
messages, follow-ups without a reply and the number of unread emails. A tap opens **My day**. It reaches the devices
subscribed to notifications, for listened-to accounts (“Notify me of new mail on this account while Harfang is closed”),
even during quiet hours: you chose the time. A device set to show only the sender, or nothing, gets numbers only.

## Home Assistant

With local accounts, **Settings → Home Assistant** lets [Home Assistant](https://www.home-assistant.io) show your unread
email, today's events and tasks, or react when an email arrives from someone you follow — a parcel notice, a bill.

**With the Harfang integration** (the simplest, no YAML):

1. In Home Assistant, **Settings → Marketplace**, menu **⋮ → Custom repositories**: add
   `https://github.com/gharl77/harfang-homeassistant`, type **Integration**. Download **Harfang**, then restart Home
   Assistant.
2. In Harfang, click **Create a token** and copy it.
3. In Home Assistant, **Settings → Devices & services → Add integration → Harfang**: paste Harfang's address and the
   token. They are checked before being kept; if the token is replaced later, Home Assistant asks for the new one.

**Harfang's address for Home Assistant**: usually the page's own is enough (leave it empty). If Home Assistant cannot
reach it — its log says “Cannot connect to host”, for example when the name leads to a Tailscale address —, enter
Harfang's address on your local network, with its port: `http://192.0.2.20:8780`.

**Or with a YAML file**, without the integration:

1. **Where to paste the configuration**: `configuration.yaml`, or, if it already has `rest: !include rest.yaml`, that
   `rest.yaml` file (the configuration then has no `rest:` line, and starts at the far left with `- resource:`).
2. Click **Create a token**. It is shown only once: copy it, or copy **the configuration** directly (without a token,
   **Show the configuration** shows it with a blank to fill in).
3. Paste it into Home Assistant, check it (**Developer tools → YAML → Check configuration**), then restart it. The
   “Harfang” sensors appear among the entities. It looks like this:

```yaml
rest:
  - resource: https://harfang.example.com/api/maison
    headers:
      Authorization: "Bearer hf_…"
    scan_interval: 60
    timeout: 30
    sensor:
      - name: "Harfang non lus"
        value_template: "{{ value_json.unread }}"
        json_attributes: [accounts, followed_unread, latest, followed_latest, events_today, next_event, tasks_due, tasks_late, todos_due, nudges, updated]
```

This token only allows reading these numbers, nothing else; **Replace the token** makes a new one (the old one stops working
at once), **Remove the token** cuts access. By default Home Assistant only gets numbers; **Show senders, subjects and
titles** adds the sender and subject of the latest unread email and the title of the next event. In **Followed senders**,
one address or domain per line (`canadapost.ca`): their unread email is counted apart (`followed_unread`), among the latest
forty unread in each inbox — enough to start an automation when the number goes up. Only listened-to accounts count.

## Settings

The **Settings** button (the gear) is at the top right (on a phone: in the account menu).

![Settings](../images/en/reglages.jpg)

The sections are grouped by subject, on the left; those your mail server cannot serve are not shown. With the keyboard, the
arrow keys move from one section to the next.

- **Search settings**, at the top of the list, looks through every section: a setting's name, its help and its choices,
  regardless of accents. `Enter` opens the first result: its section opens, and the setting lights up for a moment. `Esc`
  clears the search.
- **Everything applies at once** and saves itself: the header says “Saving…”, then “Saved”. Without a network it says
  “Waiting for the network”: your settings are kept on the device, and reach the server when the network is back. Two-way
  choices are switches.
- **“This device only”** marks the settings that stay on the device where you make them (style, density, language,
  shortcuts, text size…); the others follow you from one device to another.
- What has its own **Save** button (your name, your password, the automatic reply, the sending identity) waits for that
  button: changing section or closing the window first asks “Discard your changes?”.
- **Lists** that can grow long (images always allowed, blocked, safe senders or senders without warnings, ignored
  conversations, translation never offered) fold up past five behind a button that says how many they hold, for example
  “23 addresses and domains”: the window does not grow with them. Unfolded, a list offers “Search the list” (`Esc` clears the
  search). Adding is done above it, folded or not, and a word confirms it when the list is folded.
- The **language** changes when the page reloads: once chosen, **Reload now** applies it, whenever you like.
- On a **phone**, settings take the whole screen: the list of sections, then the chosen section, with “‹ Settings” to go
  back (the Back button and `Esc` go back too).

| Group | Section | Content |
|---|---|---|
| Display | Appearance | Style (night comic, clear line or match system), layout (the comic page, the scroll, the newsstand), density, language, shortcuts |
| | Accessibility | Text size (up to 200%), more legible or dyslexia font, reduced motion, high contrast, screen reader announcements |
| | Message list | Message preview, avatars, conversation grouping, sorting, quick actions on hover, what a swipe right or left does, quick steps |
| | Reading | Reading pane, order within a conversation, mark as read, external images and images always allowed, read receipts, folded quoted text, links opened without tracking parameters, translation offer, assistant, verified senders’ logos, new senders screened first, senders without warnings, ignored conversations |
| Mail | Writing | Font, undo send, “Send and archive” button, forgotten attachments, reply all by default, addresses on other sites, signature, templates and their fields, files sent as links |
| | Notifications | New email notifications on this device, what they show, quiet hours, people and folders, unread count on the icon, calendar and task reminders, and where the subscription stands |
| | Offline | Keep messages, and their attachments, on this device to open without a network; what is waiting for the network |
| | Categories | Name of each color (not with Outlook.com or Exchange, which keep neither tags, pins nor snoozes) |
| | Junk | Blocked and safe senders |
| | Rules | Automatic filing, also of what is already there |
| | Account | Storage used and “Make room”, automatic out-of-office reply; with an IMAP server, your display name and sending address; passkeys (Face ID, Touch ID); connected devices and the new sign-in notice |
| Harfang | Mail accounts | With local accounts: your mail accounts, their title, color and order |
| | Profile and security | Your name, your Harfang password, two-step verification, passkeys (Face ID, Touch ID), connected devices, signing them out and the new sign-in notice |
| | Administration | Administrators only: people, invitations, allowed servers, backups, sign-in log |
| | About | The Harfang version (and the notice when a new one is out), how it is running, the open account and what it offers, links to help, debug mode |

![The signature and its formatting bar](../images/en/reglages-redaction.jpg)

A **signature** can hold an image (a logo, a photo): paste it, drop it, or choose it with the “Insert an image”
button. Harfang makes it lighter; it follows you from one device to another, and leaves as a real part of the
message, which every mail program shows. An image copied from a website stays a link to that site. Signatures and
templates share a limited room (a few images): Harfang says so when it is full.

The **About** section shows the installed version. Its **Copy this information** button prepares what to
attach to a problem report: version, mode, account type and browser — never an address or a name.

**What’s new.** After Harfang is updated, a **New in Harfang** notification appears once; **Show** lists the new features in
plain words — only those that concern you (the Gmail tabs for a Gmail account, what touches administration for the
administrator) — each with a **Try it** button that takes you there. You see it only once, on one device or another. The
**What’s new** button of the About section shows them again whenever you want.

![The About section](../images/en/a-propos.jpg)

**Addresses on other sites** (Settings → Writing, where the browser allows it): clicking an email address elsewhere on the Web then
opens a new message in Harfang.

Your signatures, templates, favorites, categories, reading preferences, quick steps, saved searches and ignored conversations
follow you from one device to another, and so do your accessibility settings: what you change on one adds to what you changed on the other.
Pane widths, style, layout, text size and notifications stay specific to each device.

**Signing out** stops this device's notifications and leaves nothing personal on it: no signature, template,
learned address, attachment or message kept for offline use. Without a network, the session is closed on the server as soon as it
is back; until then, this device opens nothing. If you are the one coming back, notifications resume. Another person signing in
with the same browser inherits nothing.

The “Clear line” style is the light counterpart of the default style:

![The Clear line style](../images/en/ligne-claire.jpg)

The two other layouts, chosen in **Appearance → Layout**: the scroll, a column of speech bubbles, and the newsstand, a wall of
cards.

![The “scroll” layout](../images/en/disposition-fil.jpg)

![The “newsstand” layout](../images/en/disposition-kiosque.jpg)

## Accessibility

In **Settings → Accessibility**:

- **Text size**, from 100 to 200%: the whole interface grows, icons and messages included, as with the browser's zoom. A
  window that becomes too narrow takes the phone layout; on a phone, the size stops where everything still fits (around 120%
  on a 390-point screen). This setting belongs to each device.
- **Interface font**: the style's own (the comic lettering), a more legible one (the device's), or one for dyslexia:
  OpenDyslexic if it is installed on the device, otherwise Comic Neue, with more space between letters, words and lines, and
  no forced capitals or italics. Received emails keep their font.
- **Reduced motion**: no more animations or transitions. Harfang already follows what the system asks.
- **High contrast**: stronger secondary text and borders, a thicker focus outline, underlined links; likewise when the
  system asks for more contrast.
- **Screen reader**: a message arriving in the open list is announced (“New message from…”), as is the number of results of
  a search, without showing anything on screen. It can be turned off.

Every button, field, menu and window carries a name that a screen reader reads (VoiceOver, NVDA, TalkBack), and everything
can be done from the keyboard (see [Keyboard shortcuts](#keyboard-shortcuts)).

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
| `T` | To do |
| `X` | Select |
| `D` | My day |
| `/` | Search |
| `Ctrl` + `K` (`⌘` + `K` on a Mac) | Command palette |
| `Ctrl` + `Shift` + `1` to `9` | Quick steps |
| `Ctrl` + `Enter` | Send |
| `Ctrl` + `Shift` + `Enter` | Send and archive (when replying) |
| `F7` | While writing, with a checker: the next mistake |
| `Esc` | Close or cancel |
| `?` | Show this list |

Single-key shortcuts can be turned off in **Settings → Appearance**.

**Command palette** (`Ctrl` + `K`, or `⌘` + `K` on a Mac): type a few letters of what you want to do, then `Enter`. A folder to
go to, an action on the open message (“archive”, “move to projects”), a quick step, a saved search, a section of the settings, a
style… Accents and capitals do not matter, and the arrows choose. If nothing matches, the palette offers to search for that text
in your mail. In the text of a message, `Ctrl` + `K` inserts a link instead.

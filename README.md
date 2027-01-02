# RDC case tracker

Tracks Ain Al Reem Properties L.L.C.'s Rental Disputes Centre (RDC) cases.
Each dispute is one file showing every case number in it, the judgments, court activity and our own updates.

The app is Node.js (20.12 or later) with PostgreSQL (14 or later). Its dependencies are `express`, `pg`, `imapflow` and `mailparser` (email), and `@anthropic-ai/sdk` (AI chat). There is no build step.

## What's where

| Path | What it is |
|---|---|
| `server.js` | The web server: pages, login, API |
| `lib/` | Database, login/sessions, case logic, server-rendered pages |
| `public/` | The main page, `app.js` and `app.css` |
| `db/schema.sql` | The database tables |
| `scripts/init-db.js` | Creates the tables |
| `scripts/import.js` | Loads cases from JSON files: the demo seed, or your own export |
| `scripts/create-user.js` | Creates or resets a login from the command line |
| `db/seed/` | Demo data: 12 made-up cases in 6 disputes, to try the app |
| `data/import/` | Your real case export. It holds personal data, is git-ignored and is never committed. |
| `SYNC.md` | How the portal sync will work (phase 2) |

## Install (local)

1. Create a database and a user for it:
   ```sql
   CREATE ROLE rdc_tracker LOGIN PASSWORD 'a-long-random-password';
   CREATE DATABASE rdc_tracker OWNER rdc_tracker ENCODING 'UTF8' TEMPLATE template0;
   ```
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Run these:
   ```sh
   npm install
   npm run db:init                 # creates the tables
   npm run seed                    # optional: loads the made-up demo cases
   npm start
   ```
4. Open http://localhost:3000. The first visit shows **Set up**, where you create the first admin account. That page closes once an account exists.

## Data: demo seed or your real cases

- **Demo:** run `npm run seed`. It loads 12 made-up cases from `db/seed/`, covering every state the app shows: open, closed, deleted, won, lost, settled, a flag, and the automatic "needs attention" rules. Every party, unit and case number in it is invented.
- **Real cases:** put your export in `data/import/` (one JSON file per case in `cases/`, plus `meta.json`), then run:
  ```sh
  npm run import -- --dry-run     # checks the data, writes nothing
  npm run import                  # loads it
  ```
  `data/` is git-ignored, so real tenant data never reaches GitHub.
- Running either one again is safe: it updates the same case numbers and doesn't touch your own updates. Use a separate database if you don't want demo cases mixed in with real ones.

## Staff accounts

- **admin** can add and edit cases, add updates, mark saifsys, and manage staff.
- **viewer** can read only.

Admins manage accounts on the **Staff accounts** page, linked in the header. From the command line, use:
`npm run user -- <username> <admin|viewer> "<Full name>"`

## Put it online

The app needs a host that runs **Node.js** and can reach a **PostgreSQL** database.

**Hostinger:** shared web hosting runs Node.js apps but gives you **MySQL only, not PostgreSQL**. So pick one of these:
- a **Hostinger VPS**, where you install PostgreSQL yourself, or
- a managed PostgreSQL service (for example Neon or Supabase), with `DATABASE_SSL=true`.

Set these environment variables in the host's panel:

| Variable | Value |
|---|---|
| `DATABASE_URL` | `postgres://user:password@host:5432/dbname` |
| `DATABASE_SSL` | `true` for most managed databases |
| `SESSION_SECURE` | `true`, because the site must run on https |
| `HOST` | `0.0.0.0` if the host needs it (most do) |
| `PORT` | Usually set by the host |

The start command is `npm start`. Run `npm run db:init` and `npm run import` once against the live database. You can run them from your own computer, with `DATABASE_URL` pointing at the live database.

## Backups

Everything is in the database. Back it up daily:

```sh
pg_dump "$DATABASE_URL" > rdc-$(date +%F).sql
```

## Themes

Click **Theme** in the top bar. There are 13 themes:
- **saifsys Legal:** matches the saifsys Legal Department module.
- **Dark:** Ember (the default), Midnight, Emerald, Graphite, Aubergine, Ocean and High contrast.
- **Light:** Paper, Snow, Sage, Blush and Slate.

Each computer remembers its own choice. The themes are defined in `public/assets/app.css`, and the picker list is in `public/assets/app.js`.

## AI chat and email

Menu → **AI chat**. Ask about your disputes in plain words, e.g. *"which open cases need attention?"* or *"what did RDC email about 02/12345/2026?"*. Claude looks things up in the tracker, and in your mailbox if you connected one, and says where each fact came from. Under each answer, **lookups** lists what it checked.

- **Lex, the legal buddy:** the round button at the bottom right of every page opens the same chat in a small window, so you can ask without leaving what you're doing. It knows which dispute you have open ("sum up this dispute"), knows how the app works ("how do I add a case?"), and can explain general Dubai rental law (marked as general guidance). The conversation is shared with the AI chat page and carries on as you move between pages; the ⤢ button opens it full screen.
- **How I want answers** (button on the chat page): write how you want replies, e.g. "a table with case number, status, next step; overdue first; under 10 lines". It is saved for your login and used in every chat.
- **Email** (menu → Email): connect your own mailbox with its address and password. Any IMAP mailbox works (Titan, Zoho, cPanel hosting, Gmail with an app password, Yahoo); the server is found from the address, or set it under **Advanced**. The login is tested before anything is saved. Each person's mailbox is used only in their own chats.
- **Read-only, always.** The chat cannot change a case, and it cannot send, move or delete email or mark it as read. Mail is fetched when asked for and never copied into the database. It can open PDFs (RDC notices and judgments, even scanned), images and text attachments.
- The conversation stays in that browser tab; the server keeps no chat log. Mailbox passwords are stored encrypted with `EMAIL_KEY`.

Set these on the server (see `.env.example`), then run `npm run db:init` once to add the two new tables:

| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Your Claude API key. Every question is billed to it. |
| `EMAIL_KEY` | 32 random bytes, base64: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Changing it means everyone reconnects their email. |
| `CHAT_MODEL` | Optional. Default `claude-opus-5-5`. |

The mailbox code is ported from the Reem app's email connector (`~/Sites/jarvis/server/imap.js`), keeping only the reading part.

## Rules built into the app

- Status and case type use the portal's exact words.
- "Follows case" is never filled in automatically. It's set only by the import (links already confirmed in the prototype) or by a person in the edit form. The form shows the portal's related-case lines to help.
- Typing a case number fills in the type from its prefix: 01 Conciliation, 02 First Instance, 03 Appeal, 04 Enforcement, 09 Offer And Deposit.
- Needs attention is the yellow box. It shows your own flags, plus two automatic checks:
  - an appeal or enforcement with no "follows" link
  - an appeal or enforcement in a dispute with no first-instance or conciliation case

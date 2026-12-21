<div align="center">

<img src="src/app/icon.svg" width="72" alt="Robin logo: a halftone R" />

# Robin

**Your spontaneous job applications, on autopilot. Self-hosted, open source, your keys.**

[![CI](https://github.com/SachaMrsse/Robin/actions/workflows/ci.yml/badge.svg)](https://github.com/SachaMrsse/Robin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-orange.svg)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-orange.svg)](CONTRIBUTING.md)

[How it works](#how-it-works) · [Quick start](#quick-start) · [Docs](#documentation) · [Contributing](#contributing) · [Discussions](https://github.com/SachaMrsse/Robin/discussions)

</div>

Robin finds companies that fit your profile, the recruiters and partners who work there (LinkedIn and email),
writes each of them a personal email with your CV, sends it at the best time, and tracks every reply until the
interview. Your data, your keys, your server.

![Prospecting: three rounds, from companies to emails](docs/screenshots/prospecting.jpg)

> **Status: beta.** Used daily by its author. The interface speaks **English and French**: switch in the
> account menu or in Settings > Appearance. Emails go out in each company's language.

## Why

Applying only to published offers means competing with hundreds of people for the same post. Writing to a company
before it publishes often works better, but it is slow: find the company, find the right person, guess the email,
write something personal, attach the right CV, remember to follow up. Robin does that loop with you.

## How it works

**Prospecting** runs in three rounds. Every search stays within what your profile says (sectors, roles, cities):

1. **Companies.** Search by sector, role, place and size, or only among companies **hiring right now**
   (LinkedIn Jobs, Trade Me, Seek, Welcome to the Jungle…). Tick the ones you like, they join your list.
2. **People and emails.** For the companies of your last search, Exa finds talent acquisition, HR, partners or
   founders on LinkedIn. Emails come cheapest first:
   - one known address teaches the company's format for free: `jane.d@acme.com` gives `tim.p@acme.com` for
     Tim Parker (marked as guessed);
   - Robin also looks for a public address on the web to learn that format;
   - Robin reads the company's team page (funds and advisory firms list theirs) for names, roles and the format;
   - Hunter is used only for the companies you mark **Core**, within your monthly credits;
   - a bounce notice in Gmail marks the address rejected and tries the next common format, and a website that
     may belong to another company is flagged before any address is guessed on it.
3. **Write.** A hook written from the company's latest news, why this company, who you are and what you are
   looking for, your CV and recommendation letter attached. Send now, keep as a draft, or **schedule at the best
   time**: Tuesday to Thursday 8 to 10 a.m. or Friday 4:30 p.m., in the company's time zone.

**Tracking** then shows every email and application on one board. A spontaneous email moves to _Sent_ as soon
as it is sent or saved to your drafts. When a company writes back, its card says so: **Sort with AI** reads the mail and prefills Reply, Call or No with
the date, you confirm. The date goes straight into the Calendar app of your Mac (or an `.ics` file elsewhere).
Ten days without an answer, round 3 offers **one short follow-up** in the same Gmail thread, scheduled at the best
time and cancelled if they reply first.
Duplicates are merged, old dead ends are archived automatically, and an **Offer scoop** finds job posts that
match your profile, with a fit score.

![Tracking: every reply, and when](docs/screenshots/tracking.jpg)

|              |                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------- |
| **Home**     | What to do today, replies to sort, **what works** (answer rate by person, sector, day).       |
| **Contacts** | People and companies with filters (role, country, sector), one-click search for missing info. |
| **Tools**    | A mailbox that shows only mail from your contacts, and a writing assistant (CV, letters).     |
| **Excel**    | Import your tracking file and contacts (duplicates detected), export everything to `.xlsx`.   |

<p>
  <img src="docs/screenshots/dashboard.jpg" width="49%" alt="Home: numbers and flow of applications" />
  <img src="docs/screenshots/contacts.jpg" width="49%" alt="Contacts with filters" />
</p>

## Principles

- **Your data, your keys, your server.** No central service, no tracking. Keys are encrypted at rest
  (AES-256-GCM) and never sent back to the browser. Passwords are never stored, only a salted scrypt
  hash; mailboxes connect with OAuth (Gmail, Outlook), so Robin never sees your mailbox password.
- **No API bill required.** Use your Claude subscription through the local Claude Code CLI, or bring Anthropic,
  OpenAI or Gemini keys. Exa and Hunter are optional.
- **Spend credits once.** Free methods first; Hunter only for Core companies, never retried in a loop.
- **Nothing leaves without your click.** Emails are sent or scheduled only when you ask.
- **Real numbers only.** Demo data is flagged and removable in one click.

## Quick start

Requirements: Node 22+, pnpm, PostgreSQL 15+ (or Docker).

```bash
git clone https://github.com/SachaMrsse/Robin.git robin && cd robin
pnpm install
cp .env.example .env.local   # set DATABASE_URL, BETTER_AUTH_SECRET, ENCRYPTION_KEY (commands inside)
pnpm db:migrate
pnpm dev                     # http://localhost:3000
```

The first account you create owns the instance. On Home, **Load demo data** fills it
with fictional data so you can try everything first.

With Docker: `cp .env.example .env && docker compose up -d`. Details in
[getting started](docs/getting-started.md) and [self-hosting](docs/self-hosting.md).

Then open **Paramètres > Key & Connect** and connect what you need: an AI (the Claude CLI needs nothing else), a
mailbox (Gmail in a few clicks) and optionally Exa and Hunter. Each card says what it does and what it
costs. `pnpm backup` saves the database and your files, to an external drive if you like.

## Documentation

- [Getting started](docs/getting-started.md) · [Self-hosting](docs/self-hosting.md)
- [Integrations: AI, Gmail, Outlook, IMAP, Exa, Hunter](docs/integrations.md)
- [Architecture](docs/architecture.md) · [Database](docs/database.md) · [Roadmap](docs/roadmap.md)
- [Add an AI provider](docs/adding-an-ai-provider.md)

## Stack

Next.js 16 (App Router, server actions) · TypeScript · Tailwind CSS 4 · PostgreSQL + Drizzle · Better Auth ·
Exa · Hunter · Vitest

## Contributing

Issues and pull requests are welcome, from typo fixes to new job boards or an English UI. Read
[CONTRIBUTING.md](CONTRIBUTING.md) to get set up in a few minutes. Questions and ideas go to
[Discussions](https://github.com/SachaMrsse/Robin/discussions). Security problems: see [SECURITY.md](SECURITY.md),
please do not open a public issue.

## Author

Built by **Sacha Mairesse** ([LinkedIn @sachamrsse](https://www.linkedin.com/in/sachamrsse)). If Robin helps you land
an interview, a message or a star means a lot.

## Credits

The robin is a halftone print of [Rotkehlchen (März 2025)](<https://commons.wikimedia.org/wiki/File:Rotkehlchen_(M%C3%A4rz_2025).jpg>),
a CC0 photo from Wikimedia Commons.

## License

[MIT](LICENSE). Provider costs (Anthropic, OpenAI, Exa, Hunter) are billed to your own accounts.

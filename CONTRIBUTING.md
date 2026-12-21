# Contributing

Thanks for helping! Start with the [local setup](docs/getting-started.md).

## Workflow

1. Fork, then create a branch: `feat/<short-name>` or `fix/<short-name>`.
2. Keep changes small and focused. One topic per pull request.
3. Before pushing: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
4. Database change? Edit `src/lib/db/schema/*`, run `pnpm db:generate`, commit the new file in `drizzle/`.

## Code layout

| Path                   | Responsibility                                           |
| ---------------------- | -------------------------------------------------------- |
| `src/app`              | Pages, layouts, server actions (UI and request handling) |
| `src/components`       | Reusable UI components                                   |
| `src/lib/db`           | Drizzle schema and database client                       |
| `src/lib/stats`        | Pure business logic (tested)                             |
| `src/lib/outreach`     | Prospecting: discovery, contacts, emails, scheduling     |
| `src/lib/ai`           | AI provider abstraction                                  |
| `src/lib/search`       | Search provider abstraction                              |
| `src/lib/integrations` | Integration registry, encrypted credentials              |

## Good first contributions

- Add a language: copy `src/lib/i18n/en.ts`, translate the values, and register it in `src/lib/i18n/core.ts`.
- Add a job board to `JOB_BOARDS` in `src/lib/outreach/job-finder.ts`, with a test for its job-page URL shape.
- Add a time zone to `timeZoneOf` in `src/lib/outreach/send-time.ts`.
- Improve the docs: anything that slowed you down during setup is worth a pull request.

Open an issue first for anything bigger, so we can agree on the approach before you spend time on it.

## Rules

- Never commit secrets. `.env*` files are ignored, except `.env.example`.
- Never fake a result: a feature that is not built shows what is planned, not a button that does nothing.
- Demo data must be flagged `is_demo` and shown as such.
- Code and comments in English. UI text is written in French in the code and wrapped in `t("…")` (or `<T>…</T>`
  in components shared by server and client); add its English in `src/lib/i18n/en.ts` in the same pull request.

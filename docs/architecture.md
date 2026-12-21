# Architecture

```
Browser ──> Next.js (App Router, server components + server actions)
               │
               ├── src/lib/db ──────────> PostgreSQL (Drizzle ORM, versioned SQL migrations)
               ├── src/lib/integrations ─> registry: status, capabilities, verify(), encrypted keys
               │      ├── src/lib/ai       Anthropic, OpenAI (+ OpenAI-compatible: Ollama, vLLM)
               │      ├── src/lib/search   Exa
               │      └── src/lib/email    Gmail, Outlook, IMAP
               └── src/lib/stats ─────────> pure functions: stats + Sankey flows (unit tested)
```

Key choices:

- **PostgreSQL + Drizzle** rather than a hosted backend: any Postgres works (local, Docker, Supabase, Neon), so
  data stays portable. Supabase stays possible later since it is Postgres.
- **Better Auth** (open source, self-hosted) for email/password sessions. No external account needed.
- **Authorization in the server layer**: every page/action calls `requireUser()` and every query filters on
  `user_id`. `src/proxy.ts` only does an optimistic redirect.
- **Provider independence**: each integration is optional and isolated. Credentials resolve as
  "key saved by the user in Settings" then "server env var".
- **No invented numbers**: the dashboard is computed from `applications` + `application_events`. Demo rows are
  flagged `is_demo` and announced by a banner.

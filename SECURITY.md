# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting
("Security" tab > "Report a vulnerability") on this repository.

## Design principles

- API keys are only read server-side. Keys saved from Settings are encrypted with AES-256-GCM
  (`ENCRYPTION_KEY`) and never sent back to the browser: only the last 4 characters are shown.
- Every server action and page checks the session (`requireUser`); every query is scoped by `user_id`.
- Nothing is sent without the user's click: emails are sent or scheduled only on request.
- Content from websites and emails is treated as data, never as instructions, in every AI prompt.
- The Docker setup binds the app to 127.0.0.1. Put a reverse proxy with HTTPS in front before exposing it.

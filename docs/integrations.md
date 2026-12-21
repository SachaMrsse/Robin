# Integrations

All integrations are optional and independent. Configure them in **Paramètres > Key & Connect**: one row per need
(AI, web search, professional emails, mailbox), and you pick a provider in each row.
Statuses: Connecté, Non configuré, Non testé, Erreur de connexion, Identifiants invalides.

## AI: which one is used?

"IA utilisée par Robin" picks the provider. **Automatique** tries, in order: Claude subscription (CLI, owner
only, when enabled), Anthropic API key, OpenAI API key, Google Gemini API key.

**Open-source default: API keys only.** The Claude CLI option is off (`CLAUDE_CLI_ENABLED=false`), hidden in the
UI, and forced off in Docker.

### Claude subscription (Claude Code CLI)

Runs `claude -p` on the server machine with **no tools** (`--tools ""`): it can only generate text.
The prompt goes through stdin; no shell is involved.

1. Install Claude Code and log in once: `claude`, then `/login`.
2. In `.env.local`: `CLAUDE_CLI_ENABLED=true` (optional `CLAUDE_CLI_PATH`).
3. Restart Robin. The card shows "Connecté" automatically (`claude --version`, no tokens used); only the
   instance owner (first account) can use it.

The binary path is a server setting on purpose: it cannot be changed from the UI, so a logged-in user can never
make the server run another program. Not available in Docker (no logged-in CLI in the container). Usage counts
against your Claude plan limits.

### Anthropic / OpenAI / Google Gemini

API keys, billed per token by the provider. Gemini goes through Google's OpenAI-compatible endpoint
(`generativelanguage.googleapis.com/v1beta/openai`); the model defaults to `gemini-3.8-flash` and can be changed in
the card. OpenAI-compatible local servers (Ollama, vLLM) can be added, see
[adding an AI provider](adding-an-ai-provider.md).

## Gmail (Google OAuth)

The simplest mailbox: one click, no app password, and it can both create drafts and send the
emails the user clicks "Envoyer" on. Scopes: `gmail.compose`, and `gmail.readonly` so Suivi sees
replies from the companies written to and the bounce notices of wrong addresses (nothing else is read).

Whoever hosts Robin creates one OAuth client, once:

1. console.cloud.google.com: create a project, enable **Gmail API**.
2. Google Auth Platform (consent screen): type **External**, publishing status **Testing**, add your
   own address under **Test users** (up to 100 people, enough for a personal install).
3. Clients: **Create OAuth client**, type **Web application**, authorized redirect URI
   `<NEXT_PUBLIC_APP_URL>/api/oauth/google/callback` (locally `http://localhost:3000/api/oauth/google/callback`).
4. Paste the client id and secret in **Paramètres > Key & Connect > Gmail** (step 4). They are stored
   encrypted, like the other keys. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` also work and
   take precedence. A Google **API key** (`AIza…`) does not work for Gmail: it needs this OAuth client.

Then Paramètres > Key & Connect > Gmail > "Se connecter avec Google". Google shows "app not verified"
for your own app in testing: Continue. In testing mode Google expires the authorization after 7 days;
reconnect, or publish the app (Google asks for a verification for this scope when you do).

Gmail comes first when several mailboxes are connected.

## Outlook / Microsoft 365 (OAuth)

Microsoft refuses passwords for IMAP since September 2024, so Microsoft 365 mailboxes connect with
"Se connecter avec Microsoft": OAuth 2.0 authorization code flow with PKCE, run on the server.

- Delegated permissions only (the signed-in user's own mailbox): `User.Read`, `Mail.ReadWrite` (drafts),
  `Mail.Send`, `offline_access`. No application permission, no access to other mailboxes.
- The refresh token is encrypted (AES-256-GCM, `ENCRYPTION_KEY`) in `integration_credentials`. Access tokens exist
  only during a server request and are never sent to the browser.
- `state` (bound to the signed-in user) and the PKCE verifier live in httpOnly cookies for 10 minutes, used once.
- Nothing is sent without a click on "Envoyer" (Prospection, or a spontaneous application batch you started).
- Incoming HTML is sanitized, remote images are hidden until asked, and the message is shown in a sandboxed iframe
  without scripts.

### Register the app in Microsoft Entra (once per Robin install)

1. Go to https://entra.microsoft.com > Identity > Applications > **App registrations** > **New registration**.
   - Name: `Robin`.
   - Supported account types: **Accounts in any organizational directory (Multitenant)** to connect any school or
     company account, or **Single tenant** if it is your own Microsoft 365 organization.
   - Redirect URI: platform **Web**, `http://localhost:3000/api/oauth/microsoft/callback` (in production:
     `https://<your domain>/api/oauth/microsoft/callback`).
2. On the app's **Overview**, copy the **Application (client) ID** and, for single tenant, the
   **Directory (tenant) ID**.
3. **Certificates & secrets** > **Client secrets** > **New client secret** (24 months). Copy the **Value** right away
   (it is shown once).
4. **API permissions** > **Add a permission** > **Microsoft Graph** > **Delegated permissions**: `User.Read`,
   `Mail.ReadWrite`, `Mail.Send`, `offline_access`. Nothing else is needed.
5. In `.env.local`:

   ```
   MICROSOFT_CLIENT_ID=<Application (client) ID>
   MICROSOFT_CLIENT_SECRET=<secret Value>
   MICROSOFT_TENANT_ID=organizations   # or your Directory (tenant) ID for single tenant
   # MICROSOFT_REDIRECT_URI only if it differs from <NEXT_PUBLIC_APP_URL>/api/oauth/microsoft/callback
   ```

   Restart Robin (`pnpm dev`).

6. In Robin: Paramètres > Key & Connect > Outlook > **Se connecter avec Microsoft**.

### Schools and companies that block apps

Many organizations (schools especially) do not let users consent to third-party apps. Microsoft then shows
"Approval required" / `AADSTS65001` or `AADSTS90094`. Only an administrator of that organization can approve the app
(Entra > Enterprise applications > Admin consent requests, or the admin consent URL
`https://login.microsoftonline.com/<tenant>/adminconsent?client_id=<client id>`). Without that approval the
mailbox cannot be connected: use Gmail instead.

When Outlook is connected, drafts go there; sending uses Gmail first, then Outlook, then IMAP.

## Email (IMAP: Gmail, iCloud...)

Robin creates **drafts** in your mailbox (IMAP `APPEND` to the Drafts folder) and will read the inbox to
detect replies. It never sends: you review and send from your mail app.

| Provider | IMAP server            | App password                                                        |
| -------- | ---------------------- | ------------------------------------------------------------------- |
| Gmail    | `imap.gmail.com:993`   | Turn on 2-Step Verification, then myaccount.google.com/apppasswords |
| iCloud   | `imap.mail.me.com:993` | account.apple.com > App-Specific Passwords                          |

The IMAP server is deduced from the address when the field is left on its default. For Outlook, Hotmail and
Microsoft 365, use the Outlook card above (IMAP passwords are refused by Microsoft).

Use "Créer un brouillon de test" to check: a draft addressed to yourself appears in your Drafts folder.
Revoke the app password from your provider at any time.

## Contacts import (Excel / CSV)

Contacts > "Importer Excel / CSV". Columns are detected from the header row (French or English: Prénom, Nom,
Email, Société, Poste, LinkedIn, Site...) and can be corrected before import. A preview shows new rows,
duplicates (same email, same LinkedIn, or same name + company, in the file or already in Robin) and
incomplete rows. Companies are created on the way and matched by domain, then by name; personal mailbox domains
(gmail.com, outlook.fr...) are never used as company domains. Imported emails are marked "Fourni par toi", not
"Vérifié". Domains already in your CRM are passed to search providers as `excludeDomains`.

## Spontaneous target list (Excel)

Spontanées > "Importer ma liste". Every tab holding a list is read (a title row above the headers is fine);
summary tabs are skipped and tabs that track job offers (a "Lien de l'offre" column) are unchecked by default.
Columns from different tabs are aligned by meaning ("Fiabilite" and "Fiabilité du mail" are the same field).
A row may name only the company: it becomes a followed company to prospect. Cells such as "À identifier" or "?"
are treated as empty.

Robin keeps: company, website, decision maker, role, email and its reliability ("Publié" becomes "Trouvé",
"Probable" becomes "Supposé", never "Vérifié"), LinkedIn, city, country, sector, target (GTM, VC...), priority,
score, what the company does, the recent signal and the approach angle. The tab name sets the **category**:
Émergentes, Reconnues, Très connues, Tech et labs (`src/lib/outreach/tiers.ts`). The country is filled only for
places that are clearly French; otherwise it stays empty.

The Spontanées page shows one folder card per category and one table line per company: category, company,
decision maker, email with its status, LinkedIn (profile, or a free LinkedIn search link), follow-up date
(7 days after "Envoyée", while no answer came back) and status. Filters: category, country, target, priority,
with or without email, free text. They live in the URL.

"Trouver les décideurs" works in batches of 5 to 25 and spends as little as possible:

- one Hunter search per company (departments hr, executive and management together, 5 addresses at most), by
  domain, or by company name when the site is unknown (Hunter resolves it; the site is kept only if it matches);
- Hunter charges only searches that return someone; companies that already have an email, or were already
  tried, are never searched again;
- priority A and high scores first; "Très connues" (big groups) are left out unless chosen explicitly;
- a quota or key error stops the batch at once;
- without Hunter, Exa is used only to find missing websites.

## Finding the people to write to

Spontanées > "Trouver les décideurs". The goal is talent acquisition or HR, not a generic address:

1. One Hunter domain search (departments hr, executive, management, 5 addresses at most). Without a site,
   Hunter searches by company name and the site is kept when it matches.
2. If no talent acquisition or HR person with an email came back, one Exa "people" search finds their
   LinkedIn profile (kept only if the profile names the company), then Hunter Email Finder looks for that
   person's address (charged only when found, 2 people at most).
3. Who is shown and written to: a usable email first, then talent acquisition, then HR heads (DRH, Head of
   People), other HR, founders and executives (`roleRank` in `src/lib/outreach/targets.ts`).

Companies that already have a talent acquisition or HR email, or were already tried, are skipped.

## Sending spontaneous applications

Paramètres > Message holds one template per language (French for a company in France, English otherwise),
a signature, a hidden copy (Bcc) and the documents joined to every email besides the CV (a recommendation
letter). Placeholders: `{{prenom}}`, `{{entreprise}}`, `{{accroche}}`, `{{objet}}`, `{{poste}}`,
`{{presentation}}`.

Spontanées > "À envoyer" goes through the companies one by one. "Préparer le message" runs one Exa news
search and asks the AI for a subject and a one or two sentence hook based on a dated fact; the hook may not
describe the candidate and nothing may be invented. The user reads and edits, then chooses:

- **Envoyer**: sent now through the Gmail / IMAP mailbox's SMTP server (same app password), with the Bcc and
  the attachments; the spontaneous application becomes "Envoyée".
- **Mettre en brouillon**: saved in the mailbox Drafts folder (Gmail, IMAP or Outlook), Bcc kept.
- **Passer**: left out of the list (tag `outreach-skip`), still in the targets.

Nothing is ever sent without that click.

## Company email formats

When one address of a company is known (`bradley.lafond@fundora.fr`), Robin learns the format
(`{first}.{last}`, same syntax as Hunter's `pattern`) and stores it on the company. Every colleague
with a name but no address gets one built from it, marked "guessed" (never "verified"). This runs
after a contacts import, after a Hunter search and when a contact is added, and costs nothing.
Formats are learned from verified, found or provided addresses first, guesses only when nothing else is known.

## No response

An application sent 30 days ago (`NO_RESPONSE_DAYS`) still at "Envoyée" moves to "Sans réponse",
with the event dated at that deadline. It runs when the Dashboard, Candidatures or Spontanées page opens,
and only once per application: moving it back by hand sticks.

## Duplicate companies

After every import, companies with the same cleaned name ("Speedinvest (Paris)" and "Speedinvest") or the same
domain are merged: people, applications and drafts move to the one with a category, empty fields are filled
from the others (`src/lib/data/dedupe.ts`).

## Applications import and export (Excel)

Candidatures > "Importer mon fichier de suivi". Recognized columns: Entreprise, Poste, Type (offer or
spontaneous), Statut (free text such as "Envoyé", "Entretien", "Refus" is mapped), Date d'envoi, Lien, Source,
Notes. A row with the same company, title and type as an existing application is skipped.

Exports (`/export/applications`, `/export/contacts`, `/export/companies`, `/export/all`) produce .xlsx files whose
column names the importers recognize, so a file can go out and back in. Demo data is never exported.

## Hunter

Finds public professional emails per company: HR, founders and executives in a single search (5 addresses at
most, since some plans charge per address shown). Each contact keeps its Hunter confidence score and the public
pages the address was seen on. Statuses: "Trouvé, non vérifié", "Supposé" (pattern-based), "Vérifié" (only after
Hunter's verifier says valid), "Invalide". Costs: account check free; a search is charged only when it returns at least one address (one search, or one
credit per address on per-address plans); verification 0.5.
Key: hunter.io/api-keys, then `HUNTER_API_KEY` or Paramètres.

## Exa

Search provider for company discovery (category `company`, known domains excluded), job offer search, and
reading a company's site (`/contents` with a summary) to find a real reason to reach out. The connection test runs
one real search.

## Spontaneous application flow

Spontanées > Découvrir (Exa) > Suivre > company page: 1. analyse (Exa) 2. contacts (Hunter, or added by hand) 3. "Générer l'email personnalisé": the AI gets the profile, the CV text and the company brief; web content is fenced
as untrusted data and the prompt forbids inventing facts 4. "Créer le brouillon dans ma boîte": IMAP draft with the CV
in the email's language attached (file name containing `-fr` / `-en`, else the default CV) and a spontaneous
application in "En préparation". You send from your mail app, then set the status to "Envoyée".

CVs are stored on the server disk (`./storage`, git-ignored, or the `uploads` Docker volume). Back it up with the
database.

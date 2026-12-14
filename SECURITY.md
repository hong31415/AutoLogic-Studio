# Security and privacy

## Credentials

- Store personal credentials only in `backend/.env`.
- Never commit `.env`, access tokens, passwords, SDK login files, private databases, runtime logs, or personal market searches.
- Use `backend/.env.example` as the public template.
- If a key is ever committed, revoke it at the provider immediately and remove it from Git history before publishing.

## Local-only configuration

The backend reads credentials from environment variables or `backend/.env`. The API Settings page can send credentials to the backend for saving; saved values are masked when displayed and are not placed in frontend source code. Do not expose credential entry over plain HTTP. Set `SUBDFA_CONFIG_ADMIN_TOKEN` before enabling remote configuration.

## Data and DFA caches

The repository may include derived, provider-neutral DFA artifacts needed for an offline demonstration. Personal queries, user-authored DFAs, raw corpora, private evidence, reports, personal database files, and source-machine paths are excluded.

The only bundled database is `backend/evidence/seed_evidence_cache.db`. It contains demonstration snapshots and no saved reports or user traces. Do not substitute a working database for this file.

## Reporting a vulnerability

Please use GitHub Security Advisories after the repository is published. Do not include real credentials or private datasets in an issue.

# Security and privacy

## Credentials

- Keep personal credentials in `backend/.env` for native installations or the private `studio-data` volume for Compose.
- Never commit `.env`, access tokens, passwords, SDK login files, private databases, runtime logs, or personal market searches.
- Use `backend/.env.example` as the public template.
- If a key is ever committed, revoke it at the provider immediately and remove it from Git history before publishing.

## Local-only configuration

The backend reads credentials from environment variables or its local settings file. Compose sets `SUBDFA_ENV_FILE=/app/backend/data/.env` and publishes only the frontend on the host loopback address. The API Settings page masks saved values. The settings file contains plaintext secrets, so protect access to the Docker daemon, volumes and backups. Set `SUBDFA_CONFIG_ADMIN_TOKEN` and require HTTPS before enabling remote configuration.

## Data and DFA caches

The repository may include derived, provider-neutral DFA artifacts needed for an offline demonstration. Personal queries, user-authored DFAs, raw corpora, private evidence, reports, personal database files, and source-machine paths are excluded.

The only bundled database is `backend/evidence/seed_evidence_cache.db`. It contains demonstration snapshots and no saved reports or user traces. Do not substitute a working database for this file.

## Reporting a vulnerability

Please use GitHub Security Advisories after the repository is published. Do not include real credentials or private datasets in an issue.

# Database migrations

The baseline revision (`0001_baseline`) captures the schema before this foundation work. For an existing database, inspect it read-only first, then stamp that revision; do not run the baseline DDL against an existing schema.

This repository's `Backend/.env` is currently configured for the owner-confirmed throwaway Neon database. Use only that target for the commands below. Never point these commands at production.

```powershell
cd Backend
.\venv\Scripts\python.exe -m alembic stamp 0001_baseline
.\venv\Scripts\python.exe -m alembic upgrade head
```

The follow-up revisions are additive and preserve the existing plaintext application key column for a later owner-managed removal. They fill SHA-256 digests and the first-eight-character key prefix before credential verification uses the digest. New applications and key rotations leave the legacy plaintext column null. Existing `incident_events` rows and `agent_outputs` data are retained; legacy text outputs are converted into JSON string values and the old descriptive columns remain. Downgrade restores `agent_outputs.output` as text, removes only the new columns and indexes, and leaves all tables and their records in place. `applications.api_key` stays nullable after downgrade so records created while the new code was active remain valid.

Incident correlation prefers a user identifier when a firing rule also has an IP key; otherwise it uses the IP. Events merge into the matching open incident inside a rolling 60-minute window. If the next qualifying event arrives after that quiet period, the prior open incident is marked resolved for inactivity and a new incident is created, preserving the one-open-incident-per-application-and-subject invariant.

After reviewing the generated migration, the owner can try it on a Neon branch. This run does not deploy or migrate production.

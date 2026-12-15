# Local runbook

## Local development

1. Use a disposable local PostgreSQL database. Copy `Backend/.env.example` to `Backend/.env` and set `DATABASE_URL` and `TEST_DATABASE_URL` to local databases. Copy `Frontend/.env.local.example` to `Frontend/.env.local`; use `BACKEND_URL=http://127.0.0.1:8000`, `DASHBOARD_AUTH=on`, and the same local analyst token as the backend. Never put a production URL in these files.
2. From `Backend/`, run `python -m alembic upgrade head`. Create a local owner row if the database is fresh; `python scripts/seed.py` creates one synthetic workspace and application and prints its application key once.
3. In `Backend/`, start the API with `uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`. In `Frontend/`, install the lockfile dependencies and run `npm run dev`.
4. Send the takeover sequence using the emitted application ID and key: five `LOGIN_FAILED`, one `LOGIN_SUCCESS` from the new IP, then an `ORDER_PLACED` event with `payment_method: COD`, `new_shipping_address: true`, and `items_total_server` at or above `COD_HIGH_VALUE_THRESHOLD`. Set the order's `user_identifier` to the same user as the successful login. The contract-valid direct scenario runner can post and check the sequence:

   ```sh
   python -m pip install -r harness/requirements.txt
   SENTINEL_ANALYST_TOKEN=<local analyst token> python harness/run.py --direct --sentinel-url http://127.0.0.1:8000 --app-id <synthetic app id> --api-key <application key>
   ```

5. In a browser at `http://127.0.0.1:3000`, sign in and check Overview, Incidents and incident detail, Logs, Forensics, and Applications. The browser calls Next's same-origin proxy; it does not receive the backend token.

For a fresh database, seed requires an owner row first. A local-only bootstrap example is `INSERT INTO users (full_name,email,password_hash) VALUES ('Local Seed Owner','local-owner@example.test','local-only');`; the row is only used as the workspace owner.

## Render environment (backend)

| Variable | Value |
|---|---|
| `DATABASE_URL` | Render PostgreSQL connection string |
| `ADMIN_API_TOKEN` | Secret admin token |
| `ANALYST_API_TOKEN` | Shared analyst token; match Vercel |
| `CORS_ORIGINS` | Dashboard origin(s) |
| `COD_HIGH_VALUE_THRESHOLD` | COD order threshold; default `5000` |
| `INCIDENT_MIN_SCORE` | Incident threshold; default `40` |
| `GROQ_API_KEY` | Optional investigation provider key |
| `GROQ_MODEL` | Provider model |
| `GROQ_TIMEOUT_SECONDS` | Provider request timeout |
| `SENTINEL_ID_SECRET` | HMAC secret for unknown identities |

## Vercel environment (frontend)

| Variable | Value |
|---|---|
| `BACKEND_URL` | Private server-side backend URL |
| `DASHBOARD_AUTH` | `on` (default) or `off` |
| `ANALYST_API_TOKEN` | Required for login validation in `on` mode; required on the frontend server in `off` mode and must match Render |

## Production database changes

Follow [Backend/docs/migrations.md](../Backend/docs/migrations.md): create and verify a backup branch, stamp the existing database at `0001_baseline`, upgrade to head, and verify the revision and schema. Never stamp a new empty database; use `alembic upgrade head` there.

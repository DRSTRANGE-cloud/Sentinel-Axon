# Database migration procedure

## Existing production database

1. Create a database backup branch in the managed PostgreSQL provider and verify that it is available before changing the primary database.
2. Confirm the application is connected to the intended existing database and inspect its schema. Do not run the baseline against an empty database as a stamp operation.
3. Stamp the existing schema at the baseline revision: `alembic stamp 0001_baseline`.
4. Review the pending revisions, then run `alembic upgrade head` against the intended database.
5. Verify the Alembic revision is `0005_agent_output_runs`, confirm expected columns and tables, and exercise read-only health and incident reads.
6. Keep the backup branch until the deployment has been verified and the owner approves its removal.

For a new local or disposable database, use `alembic upgrade head` directly; do not stamp it.

# PostgreSQL setup

Use SQLite for development. Use PostgreSQL 16 with PostGIS for staging and production.

## Set up

1. Copy `infra/.env.example` to `infra/.env` and set a password.
2. Start the database:
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   ```
3. Copy `services/api/.env.example` to `services/api/.env`. Fill in `SECRET_KEY` and `DATABASE_URL`.
4. Create the tables and the first administrator:
   ```bash
   cd services/api
   ../../.venv/bin/alembic upgrade head
   ../../.venv/bin/python -m app.create_admin --phone 9XXXXXXXXX --name "Full Name"
   ```
5. Sign in as admin, then add hubs, crops, prices, drivers and vehicles. Hubs have no form yet: use `POST /api/v1/hubs` at `/docs`.

The sample data script does not run on PostgreSQL, so invented accounts cannot reach production.

## Migrations

| Number | Content |
|---|---|
| `0001`–`0005` | Accounts, hubs, listings, orders, trips, stock, logins, delivery records, settlements |
| `0006` | Remaining platform tables, map points and indexes |
| `0007` | People, crops, hubs and vehicles cannot be deleted while orders, trips, stock or payments name them |

- `alembic current` shows the version of the database.
- `alembic check` confirms that models and migrations agree.
- Back up before `upgrade` in production.

## Tests on PostgreSQL

Use an **empty, separate database**. Every test wipes all its tables.

```bash
cd services/api
export TEST_DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/krishilink_test
DATABASE_URL=$TEST_DATABASE_URL ../../.venv/bin/alembic upgrade head
../../.venv/bin/python -m pytest -q
```

Run these before each release. Some rules, such as two people changing the same stock at once, behave fully only on PostgreSQL.

## Looking after it

- Daily backup, kept for 30 days in another place. Restore one every month as a test.
- Give the application its own database user, without administrator rights.
- Do not expose port 5432 to the internet.
- `location_pings` grows fastest. Agree how long to keep it and delete older rows.
- Never edit `stock_ledger`, `ledger_entries` or `audit_log` by hand.

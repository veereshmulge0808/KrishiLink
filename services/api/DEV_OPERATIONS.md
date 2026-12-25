# Working on the API

Setup and start commands are in the main `README.md`. Run the commands below inside `services/api`, with the project's Python environment active.

## Settings

Without a `.env` file the API runs in development mode on `services/api/krishilink.db`. For anything else copy `.env.example` to `.env`.

| Variable | Purpose |
|---|---|
| `ENVIRONMENT` | `development` or `production`. Production refuses to start without its own `SECRET_KEY` |
| `DEBUG` | `false` in production |
| `SECRET_KEY` | Signs logins, at least 32 characters. Changing it signs everyone out. In development a random one is kept in `.local-secret-key` |
| `ALLOWED_ORIGINS` | Web addresses that may call the API, separated by commas |
| `DATABASE_URL` | `postgresql+psycopg://user:password@host:5432/name` |
| `ML_SERVICE_URL` | Address of the forecasting service |
| `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS` | 120 and 30 by default |
| `STAFF_ACCESS_TOKEN_MINUTES`, `STAFF_SESSION_HOURS` | 30 and 12 by default, for admin and hub staff |
| `STAFF_PASSWORD` | Password for the sample staff of a throwaway test database |
| `MOCK_OTP` | Login codes without SMS, development only |

Business rules such as cut-off times and fees are **not** environment settings. An admin changes them on the Settings screen.

## Commands

| Command | Purpose |
|---|---|
| `python -m app.seed_local` | Add missing sample data. Works only on a local SQLite database |
| `python -m app.create_admin --phone … --name …` | Create an administrator, or hub staff with `--hub "Hub name"`. Asks for a password of at least 12 characters |
| `python -m app.create_admin --phone … --new-password` | Replace a forgotten staff password |
| `python -m uvicorn app.main:app --reload` | API only |
| `python -m pytest -q` | Tests, in memory |
| `python -m pytest -q tests/test_delivery_flow.py` | One file |

To run the tests on PostgreSQL, see `DATABASE_INTEGRATION_REQUIREMENTS.md`.

## Where things are

```
app/
├─ routers/    addresses, role checks, input and output
├─ services/   business rules: trips, orders, stock, transfers, settlements
├─ models/     tables
├─ schemas/    request and response fields
├─ core/       errors, tokens, staff sessions, India clock
└─ seed_local.py, create_admin.py
```

## Rules for changes

- Put business rules in `services/`, not in `routers/`.
- Use `app/core/clock.py` for "today". The server clock may not be in India time.
- Raise the errors in `app/core/exceptions.py`, with a message the user can act on.
- Change stock only through the stock ledger functions, so a history remains.
- Write important admin actions to the audit log.
- Add a test for the main path and for one refusal.
- Every new address is private until it is added to `PUBLIC` in `tests/test_staff_access.py` on purpose.
- After changing a model, add a migration.

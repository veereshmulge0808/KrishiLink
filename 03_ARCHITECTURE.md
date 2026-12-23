# 03 — Architecture

## 1. The parts

```mermaid
flowchart LR
    Web["Web app<br/>React + Vite<br/>port 5173"] -->|"REST + live events"| API["API<br/>FastAPI<br/>port 8000"]
    API --> DB[("PostgreSQL + PostGIS<br/>or SQLite for development")]
    API -->|"internal only"| ML["Forecasts and routing<br/>FastAPI<br/>port 8001"]
    ML --> OSRM["OSRM road times"]
    ML --> Sources["Mandi prices, weather"]
    Web --> Tiles["Map tiles"]
```

| Part | Folder | Job |
|---|---|---|
| Web app | `src/` | One app with buyer, farmer, driver and admin areas, in English and Kannada |
| API | `services/api/` | Accounts, business rules, all data. The only part that decides who may do what |
| Forecasts and routing | `krishilink-ml/` | Price ranges, demand, travel times, route plans. Never called by the browser |
| Database | `infra/` | PostgreSQL 16 with PostGIS in production, a local SQLite file for development |

There is no message queue, cache server or separate realtime server. The pilot does not need one.

## 2. Technology

| Area | Used |
|---|---|
| Web | React 18, TypeScript, Vite 8, Tailwind 3, React Router 7, TanStack Query, Zustand, react-i18next, Leaflet, Recharts |
| API | Python, FastAPI, SQLAlchemy 2, Pydantic 2, Alembic |
| Forecasts | LightGBM, pandas |
| Routing | Google OR-Tools, OSRM |
| Tests | pytest, and Playwright with Chrome for the screens |

## 3. Keeping screens up to date

- Most screens ask the API again every 5–30 seconds.
- `GET /api/v1/events/stream` sends new crops, listings and prices at once (server-sent events). It works within **one API process** and carries no login, so it must hold only public information.
- The driver's phone sends its location during a running trip, while the app is open. Browsers stop this when the screen is locked.
- `src/lib/realtime/useChannel.ts` is used by the demo version only.

## 4. Weak networks

The driver's actions are saved in the browser and sent in order when the network returns (`src/lib/offlineQueue.ts`). Pickup weights carry a unique event ID, so sending twice does not record twice. The page itself still needs a network to **open**: there is no service worker yet (`08_FRONTEND.md`).

## 5. Money, weight and time

- Money is stored in paise as whole numbers. Published prices are the exception: rupees per kg.
- Weight is in kilograms with decimals.
- Stock is never overwritten. It is the sum of entries in `stock_ledger`.
- Farmer payouts are also written as matching debit and credit entries.
- Times are stored in UTC. The business day is always India time (`app/core/clock.py`).

## 6. Security

**In place**
- Passwords stored as salted scrypt hashes. Signed access tokens (2 hours) and refresh tokens (30 days).
- Every API route checks the role, and drivers, buyers, farmers and hub staff reach only their own records.
- Public registration creates buyers and farmers only.
- The API refuses to start in production with the default secret key.
- Price changes, order decisions, settings and payouts are written to `audit_log`.
- Delivery codes are stored as hashes.

**Missing, needed before real customers use it**

| Gap | Risk |
|---|---|
| No limit on password attempts | Passwords can be guessed |
| No password reset | An admin cannot help a locked-out user from the app |
| Logging out does not cancel issued tokens | A stolen token works until it expires |
| Tokens are kept in browser storage | A script injection could read them |
| "Approved" is not enforced | Anyone who registers can order or list |
| Location history is never deleted | More personal data kept than needed |

An older version of this repository contained a database file with sample accounts and email addresses. It is removed from the current files but remains in the git history.

## 7. Running it for real

Smallest sensible setup: one server in an Indian region, holding the web files, API and ML service behind a proxy with HTTPS, plus a managed or well-backed-up PostgreSQL.

1. Create the database and apply the migrations (`services/api/DATABASE_INTEGRATION_REQUIREMENTS.md`).
2. Fill in `services/api/.env` from `.env.example`: new secret key, web address, database.
3. Build the web app with `VITE_API_BASE_URL` set to the public API address.
4. Keep port 8001 closed to the internet.
5. Set `ML_DATABASE_URL` on the ML service so it learns from real orders, and `DATA_GOV_IN_API_KEY` for daily prices.
6. Schedule daily database backups, and test restoring one.
7. Create the first administrator with `python -m app.create_admin`.

**Replace the free public servers first.** Map tiles come from OpenStreetMap's public server, whose [usage policy](https://operations.osmfoundation.org/policies/tiles/) limits heavy use, and road times come from the public OSRM demo server. Use a paid tile provider, and your own OSRM (`OSRM_BASE_URL`).

## 8. When to grow

| Sign | Change |
|---|---|
| A second API process is needed | Share live events through PostgreSQL or Redis |
| Location table becomes large | Delete or archive pings older than 30 days |
| Drivers need tracking with the screen locked | Build a small native driver app |
| Several clusters | Separate ML jobs from the web-facing ML service |

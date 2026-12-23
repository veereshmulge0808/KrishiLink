# 04 — Database

The tables are defined in `services/api/app/models/` and created in PostgreSQL by the migrations in `services/api/alembic/versions/` (`0001` to `0006`). Those files are the source of truth. This page explains what each table is for.

SQLite is used for development and tests. It stores map points as text.

## 1. Conventions

- IDs are UUIDs, except long log tables, which use numbers.
- Money is in paise (whole numbers). `published_prices` and `market_prices` are in rupees per kg.
- Weights are kilograms with decimals. Times are UTC.
- Map points are PostGIS geography in PostgreSQL.

## 2. People

| Table | Holds |
|---|---|
| `users` | Phone (unique), role, name, language, active |
| `password_credentials` | Password hash, optional contact email |
| `farmers` | Village, map point, nearest hub, smallest load, UPI ID, approved |
| `farmer_crop_thresholds` | Smallest load per farmer and crop |
| `buyers` | Business name and type, address, map point, delivery hub, credit fields (unused), approved |
| `drivers` | Licence, vehicle, home hub, on duty |
| `vehicles` | Registration, type, capacity, own or rented |
| `hubs`, `hub_staff` | Places, and who works where |

Roles: `buyer`, `farmer`, `driver`, `hub_staff`, `admin`, `super_admin`.

## 3. Crops and prices

| Table | Holds |
|---|---|
| `crops` | Names in English and Kannada, category, organic, shelf life, smallest order |
| `published_prices` | One row per day and crop: low, high, **reference** (the price used), who published it, reason for a change |
| `market_prices` | Reserved. Mandi prices are kept in the ML service's own file |
| `price_forecasts`, `demand_forecasts` | Written by the ML service when it has the database address |
| `weather_daily` | Reserved for weather |

## 4. From listing to delivery

| Table | Holds |
|---|---|
| `farmer_listings` | Farmer, crop, day, estimated kg, ready times, status |
| `orders`, `order_items` | Delivery day and time, address, total. Per crop: ordered, confirmed, delivered and rejected kg, and the fixed price |
| `trips` | Type, status, driver, vehicle, hubs, planned distance and time |
| `trip_stops` | Order of stops, linked to a listing, an order or a hub |
| `pickup_receipts` | Weight and grade at the farm, farmer confirmation, unique event ID |
| `hub_receipts` | Weight and grades at the hub, one per trip and crop |
| `location_pings` | Vehicle positions during trips |
| `transfer_requests` | Stock moved between hubs: requested, sent, received |

| Status of | Values |
|---|---|
| Listing | `DRAFT` `INELIGIBLE` `ELIGIBLE` `SCHEDULED` `COLLECTED` `CANCELLED` `EXPIRED` |
| Order | `PLACED` `CONFIRMED` `PARTIAL` `ASSIGNED` `OUT_FOR_DELIVERY` `DELIVERED` `CANCELLED` |
| Trip | `ASSIGNED` `ACKNOWLEDGED` `STARTED` `AT_HUB` `RETURNED` `CLOSED` `CANCELLED` `INCIDENT` |
| Stop | `PLANNED` `EN_ROUTE` `ARRIVED` `IN_PROGRESS` `COMPLETED` `SKIPPED` |
| Transfer | `SUGGESTED` `REQUESTED` `APPROVED` `ASSIGNED` `IN_TRANSIT` `RECEIVED` `REJECTED` `CANCELLED` |

`PARTIAL`, `EXPIRED`, `INCIDENT` and `SUGGESTED` exist but no screen sets them yet.

## 5. Stock

| Table | Holds |
|---|---|
| `stock_ledger` | Every change in kg, with reason: pickup, transfer in or out, sale, waste, correction, return |
| `hub_stock_status` | The staff's button: `OUT`, `LOW` or `SUFFICIENT` |
| `hub_stock_status_history` | Earlier button values |

Stock at a hub is the sum of its ledger entries. Never edit or delete old entries: add a correcting one.

## 6. Money

| Table | Holds |
|---|---|
| `payments` | Money in or out, status, bank or UPI reference |
| `settlements` | One farmer and day: accepted kg, gross, deductions, net. `DRAFT` → `APPROVED` → `PAID` |
| `ledger_entries` | Matching debits and credits for farmer payouts |

Buyer payments are not yet written to `ledger_entries`, so it is not a complete set of accounts.

## 7. Running the platform

| Table | Holds |
|---|---|
| `settings` | Business rules changed on the Settings screen |
| `audit_log` | Who changed what, before and after |
| `events` | Reserved for a change history |
| `incidents`, `notifications` | Tables exist. No screen or provider writes to them yet |

## 8. Changing the database

```bash
cd services/api
../../.venv/bin/alembic revision --autogenerate -m "what changes"
../../.venv/bin/alembic upgrade head
../../.venv/bin/alembic check      # models and migrations agree
```

Read the generated file before applying it. Run these against PostgreSQL. A local SQLite file is simply deleted and created again.

**Changes the roadmap will need:** a selling price separate from the farm price, smallest order per delivery, repeating orders, problem reports with photos, and password-reset codes.

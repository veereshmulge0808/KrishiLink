# KrishiLink (ಕೃಷಿಲಿಂಕ್)

> A full-stack agri-logistics platform connecting **smallholder farmers** across Karnataka with **bulk buyers** in Bengaluru through a network of **village mini hubs**, a **central Bengaluru hub**, **ML price/demand forecasting**, and **Google OR-Tools + OSRM route optimization**.

![React](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TypeScript%20%2B%20Vite-61DAFB?style=flat-square&logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/Core%20API-FastAPI%20%2B%20SQLAlchemy%202-009688?style=flat-square&logo=fastapi&logoColor=white)
![ML](https://img.shields.io/badge/ML%20%26%20Routing-LightGBM%20%2B%20OR--Tools%20%2B%20OSRM-FF6F00?style=flat-square)
![Database](https://img.shields.io/badge/Database-PostgreSQL%20%2B%20PostGIS%20%7C%20SQLite-336791?style=flat-square&logo=postgresql&logoColor=white)
![Maps](https://img.shields.io/badge/Maps-Leaflet%20%2B%20OpenStreetMap-199900?style=flat-square&logo=leaflet&logoColor=white)

---

## System Architecture

KrishiLink runs as a three-service local stack behind a single Core API gateway (`http://localhost:8000`):

```mermaid
flowchart LR
    Web["React + Vite + Leaflet UI<br/>http://localhost:5173"] -->|REST / JWT| Core["FastAPI Core Gateway<br/>http://localhost:8000"]
    Core -->|SQLAlchemy 2 / Alembic| DB[("PostgreSQL + PostGIS<br/>or SQLite krishilink.db")]
    Core -->|Proxies /pricing, /demand, /ml, /routing| ML["ML & OR-Tools Worker<br/>http://127.0.0.1:8001"]
    ML -->|Road Matrix & Polylines| OSRM["OSRM Routing Engine<br/>(OpenStreetMap)"]
```

- **Daily Operating Rhythm (`02_WORKFLOWS.md`):**
  - **D-1 16:00 IST:** ML price bands published (P10 / P50 / P90) with admin review.
  - **D-1 18:00 IST:** Farmer listing cutoff ("What I have today").
  - **D-1 20:00 IST:** Bulk buyer order cutoff, stock reconciliation, and OR-Tools route assignment.
  - **D 04:00–06:30 IST:** First-mile pickups (farms → village mini hubs) and middle-mile transfers to Yeshwanthpur Main Hub.
  - **D 07:00–09:00 IST:** Last-mile deliveries to Bengaluru restaurants, caterers, hostels, and wholesalers.

---

## Core Features by Role

| Role | Workspace | Key Capabilities |
|---|---|---|
| **Buyer** | `/buyer` | Blinkit-style vegetable catalogue with search, category/organic filters, live P10–P90 price ranges, cart & delivery-slot checkout, and live order tracking with driver ETA & masked call. |
| **Farmer** | `/farmer` | Kannada-first (`en` / `kn`) icon grid to declare ready kg, per-crop minimum threshold validation (`ELIGIBLE` / `INELIGIBLE`), live pickup tracking map, and settlement statements. |
| **Driver** | `/driver` | Admin-assigned trip itinerary on Leaflet, stop-by-stop status progression (`ACKNOWLEDGE` → `START` → `ARRIVED` → `PICKED` / `DELIVERED`), and actual kg + grade (`A` / `B` / `REJECT`) entry. |
| **Admin / Ops** | `/admin` | Multi-tier **Control Tower** map with live OSRM road polylines & moving fleet simulation, **Dispatch & Routes** console (OR-Tools VRPTW + Departure/Rainfall controls + driver assignment), **Hub Stock Board**, **Pricing & ML**, **Demand Forecasts**, and **Transfers**. |
| **Hub Staff** | `/admin/hubs` | Three-state stock status matrix (**OUT** / **LOW** / **SUFFICIENT**) backed by an append-only `stock_ledger`, inbound weigh-in grading, and lateral inter-hub transfer requests. |

---

## ML & Optimization Engine (`krishilink-ml/`)

| Module | Script | Output & Key Design Rules |
|---|---|---|
| **Price Range Forecaster** | `ml/step3_price_model.py` | Conformal-calibrated LightGBM quantile bands (**P10 / P50 / P90** INR/kg) + 7-day sparklines, enforced **6 PM D-1 no-lookahead cutoff**, and derived premium pricing for Organic Tomato. |
| **Per-Hub Demand Forecaster** | `ml/step4_demand_model.py` | Quantile demand (**Q10 / Q50 / Q90** kg) trained on `requested_kg` with automatic WAPE-gated promotion (`v1_baseline` / `v2_lgbm`) and reconciled **04:00–10:00 IST** cumulative curves. |
| **Travel-Time ETA Model** | `ml/step4b_eta_model.py` | Zone × hour × rainfall (`mm`) traffic multipliers correcting raw OSRM durations into `ml_corrected` median and P90 ETAs. |
| **VRPTW Route Solver** | `routing/vrptw_solver.py` | **Google OR-Tools** Capacitated VRPTW with time windows, per-stop `service_minutes`, and **OSRM** road matrices + GeoJSON polylines (`haversine_fallback` when offline). |

---

## Repository Structure

```text
KrishiLink/
├─ src/                        # React 18 + TypeScript + Vite frontend (4 role dashboards)
│  ├─ components/              # LiveMap (Leaflet), CropIcon, HubStockMatrix, DispatchPool, etc.
│  ├─ features/                # React Query hooks (pricing, hubs, trips, orders, listings)
│  ├─ hooks/                   # useRouteSimulation (road-snapped truck motion & stop dwell)
│  ├─ layouts/                 # Role layouts (Buyer, Farmer, Driver, Admin)
│  ├─ lib/api/                 # API client (client.ts) + typed domain adapters (index.ts)
│  ├─ pages/                   # Role pages & Auth (Login, VerifyOtp, Onboarding)
│  └─ stores/                  # Zustand stores (authStore, cartStore, uiStore)
├─ services/api/               # Modular FastAPI Core Gateway (port 8000)
│  ├─ app/                     # Config, SQLAlchemy 2 models, routers, services, schemas
│  │  ├─ routers/ml_proxy.py   # Gateway proxy to krishilink-ml (port 8001)
│  │  └─ main.py               # FastAPI app entrypoint (app.main:app)
│  ├─ alembic/                 # Database migrations (0001–0005)
│  ├─ tests/                   # Backend pytest suites & smoke tests
│  └─ main.py                  # Legacy single-file API entrypoint
├─ krishilink-ml/              # ML & OR-Tools VRPTW Service (port 8001)
│  ├─ ml/                      # Daily pipeline (step1_ingest .. step5_publish, run.py)
│  ├─ routing/vrptw_solver.py  # OR-Tools VRPTW + OSRM + ML ETA engine
│  ├─ integration/api_server.py# FastAPI ML & routing worker (port 8001)
│  ├─ artifacts/published/     # Published JSON forecast snapshots
│  └─ tests/test_pipeline.py   # ML & pipeline unit tests
├─ database/                   # PostgreSQL + PostGIS DDL (01_schema.sql), seeds & SQLite fallback
├─ infra/                      # docker-compose.yml (PostGIS + Redis) & .env.example
├─ start_windows.ps1           # One-click Windows PowerShell launcher (all 3 services)
├─ start_all.sh                # Linux/Ubuntu launcher script
├─ CREDENTIALS.md              # Full user & role credentials directory
└─ 01_BUSINESS_PLAN.md .. 10_ROADMAP_TEAM.md
```

---

## Quick Start Guide

### Prerequisites
- **Python 3.11+** (tested on Python 3.14)
- **Node.js 20+ & npm**
- *(Optional)* **Docker** (`docker compose -f infra/docker-compose.yml up -d`) for PostgreSQL + PostGIS and Redis — otherwise the backend runs cleanly on local SQLite (`services/api/krishilink.db` / `database/krishilink.db`).

### Option A: Windows (PowerShell)

**1. First-Time Setup**
```powershell
# Create & activate Python virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install Core API + ML/OR-Tools dependencies
pip install -r services\api\requirements.txt
pip install -r krishilink-ml\requirements.txt
pip install fastapi uvicorn httpx python-dotenv passlib[bcrypt]

# Install krishilink-ml in editable mode and run daily forecast publish
pip install -e .\krishilink-ml --no-deps
Push-Location krishilink-ml; python -m ml.run --daily; Pop-Location

# Install Frontend dependencies
npm install
```

**2. Launch All 3 Services (One Command)**
```powershell
.\start_windows.ps1
```

### Option B: Ubuntu / Linux (Bash)

**1. First-Time Setup**
```bash
python3 -m venv .venv
source .venv/bin/activate

pip install -r services/api/requirements.txt
pip install -r krishilink-ml/requirements.txt
pip install fastapi uvicorn httpx python-dotenv "passlib[bcrypt]"
pip install -e ./krishilink-ml --no-deps

(cd krishilink-ml && python -m ml.run --daily)
npm install
```

**2. Run All 3 Services**

*Three terminals:*
```bash
# Terminal 1 — ML & OR-Tools Worker (port 8001)
cd krishilink-ml && ../.venv/bin/uvicorn integration.api_server:app --host 127.0.0.1 --port 8001

# Terminal 2 — Core FastAPI Gateway (port 8000)
cd services/api && ML_SERVICE_URL=http://127.0.0.1:8001 ../../.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 3 — Vite Frontend (port 5173)
npm run dev -- --port 5173
```

*Single terminal (background workers + foreground Vite):*
```bash
(cd krishilink-ml && ../.venv/bin/uvicorn integration.api_server:app --host 127.0.0.1 --port 8001) &
(cd services/api && ML_SERVICE_URL=http://127.0.0.1:8001 ../../.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) &
npm run dev -- --port 5173
```

### Live Service URLs
- **Frontend App:** http://localhost:5173
- **Core API Swagger Docs:** http://localhost:8000/docs
- **Core API Health:** http://localhost:8000/api/v1/health
- **ML & Routing Worker Health:** http://127.0.0.1:8001/health

---

## Demo Login Credentials

All 5 roles are pre-seeded for local testing (universal password: **`123456`**). See [`CREDENTIALS.md`](CREDENTIALS.md) for the complete directory.

| Role | Phone | Password | Dashboard Route |
|---|---|---|---|
| **Buyer** | `9876543201` | `123456` | `/buyer` |
| **Farmer** | `9876543202` | `123456` | `/farmer` |
| **Driver** | `9876543203` | `123456` | `/driver` |
| **Admin** | `9876543204` | `123456` | `/admin` |
| **Hub Staff** | `9876543205` | `123456` | `/admin/hubs` |

---

## Key API Endpoints

All frontend traffic targets the unified Core API Gateway (`http://localhost:8000/api/v1`):

| Domain | Method & Path | Purpose |
|---|---|---|
| **Auth** | `POST /api/v1/auth/login` | Phone + password login returning JWT + user profile |
| **Auth** | `POST /api/v1/auth/register` | Register new Buyer or Farmer account |
| **Auth** | `GET /api/v1/me` | Fetch current authenticated user & role profile |
| **Catalog** | `GET /api/v1/crops` | Searchable crop catalog with live prices & hub availability |
| **Hubs** | `GET /api/v1/hubs`, `GET /api/v1/hubs/stock-matrix` | Hub network and 3-state stock matrix (`OUT` / `LOW` / `SUFFICIENT`) |
| **Hubs** | `PUT /api/v1/hubs/{hub_id}/stock-status/{crop_id}` | Update hub crop stock status |
| **Orders** | `GET /api/v1/orders`, `POST /api/v1/orders` | List and place next-day bulk buyer orders |
| **Trips** | `GET /api/v1/driver/me/trips`, `POST /api/v1/admin/assign` | Driver trip itinerary & admin trip assignment |
| **ML Pricing** | `GET /api/v1/pricing/bands?hub_id=hub_blr_main` | P10 / P50 / P90 price bands + 7-day sparklines (proxied to `8001`) |
| **ML Demand** | `GET /api/v1/demand/dashboard` | Per-hub Q10 / Q50 / Q90 forecasts & 04:00–10:00 IST curves |
| **ML ETA** | `POST /api/v1/ml/eta/predict`, `POST /api/v1/ml/eta/matrix` | Traffic & rainfall-adjusted ETA predictions |
| **Routing** | `POST /api/v1/routing/optimize` | OR-Tools VRPTW solver returning ordered stops, ETAs & OSRM geometry |

---

## Testing & Verification

```powershell
# 1. ML & Pipeline Tests (krishilink-ml)
Push-Location krishilink-ml; ..\.venv\Scripts\python.exe -m pytest; Pop-Location

# 2. Core Backend API Tests (services/api)
Push-Location services\api; ..\..\.venv\Scripts\python.exe -m pytest -q --tb=short; Pop-Location

# 3. Frontend TypeScript Check & Production Build
npx tsc --noEmit
npm run build
```

---

## Documentation Index

| Document | Topic |
|---|---|
| [`01_BUSINESS_PLAN.md`](01_BUSINESS_PLAN.md) | Unit economics, commission model, hub & vehicle strategy |
| [`02_WORKFLOWS.md`](02_WORKFLOWS.md) | Daily timeline, actor flows, cutoffs & exception handling |
| [`03_ARCHITECTURE.md`](03_ARCHITECTURE.md) | System components, realtime tracking & security |
| [`04_DATABASE_SCHEMA.md`](04_DATABASE_SCHEMA.md) | PostgreSQL + PostGIS relational schema & stock ledger |
| [`05_API_SPEC.md`](05_API_SPEC.md) | REST & WebSocket API contracts |
| [`06_ML_PLAN.md`](06_ML_PLAN.md) | Price bands, demand forecasting, procurement & ETA models |
| [`07_ROUTING_AND_OPTIMIZATION.md`](07_ROUTING_AND_OPTIMIZATION.md) | First/middle/last-mile VRPTW, OSRM & hub placement |
| [`08_FRONTEND.md`](08_FRONTEND.md) | Dashboard routes, components, i18n (`en`/`kn`) & offline queue |
| [`09_OPERATIONS_SOP.md`](09_OPERATIONS_SOP.md) | Ground SOPs for drivers, hub staff, onboarding & weigh-in |
| [`10_ROADMAP_TEAM.md`](10_ROADMAP_TEAM.md) | Sprint plan, KPIs, testing strategy & decision log |
| [`CREDENTIALS.md`](CREDENTIALS.md) | Pre-seeded demo user directory |

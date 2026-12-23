# KrishiLink (ಕೃಷಿಲಿಂಕ್)

KrishiLink helps small farms near Bengaluru sell vegetables to bulk kitchens. Farmers list what is ready, kitchens order the evening before, and the team collects, weighs and delivers the next morning.

One web app with four areas, in English and Kannada:

| Area | What people do there |
|---|---|
| **Buyer** `/buyer` | Order vegetables, pay by UPI, follow the delivery on a map |
| **Farmer** `/farmer` | List today's harvest, see the pickup, check weights and payments |
| **Driver** `/driver` | Run the trip stop by stop, weigh produce, deliver with a code, also with weak network |
| **Admin and hub staff** `/admin` | Publish prices, confirm orders, plan routes, weigh loads, pay farmers |

**Status:** the full path from a farmer's listing to the farmer's payout works and is tested. Online payment, bank payouts, text messages and hidden-number calls are **not connected**, so those steps are done by hand. Check which trade licence you need before taking a paid order.

## Start it on your computer

You need Python 3.11 or newer and Node.js 22.12 or newer. No database setup is needed: sample data goes into a local SQLite file.

**Linux or macOS**
```bash
python3 -m venv .venv
.venv/bin/pip install -r services/api/requirements.txt -r krishilink-ml/requirements.txt
npm ci
./start_all.sh
```

**Windows (PowerShell)**
```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r services\api\requirements.txt -r krishilink-ml\requirements.txt
npm ci
.\start_windows.ps1
```

Open <http://localhost:5173>. The API description is at <http://localhost:8000/docs>.

Sample logins, password `123456`: buyer `9876543201`, farmer `9876543202`, driver `9876543203`, admin `9876543204`, hub staff `9876543205`.

| Task | Linux or macOS |
|---|---|
| Stop everything | Ctrl+C in the same terminal |
| See what is running | `./status.sh` |
| Start with fresh sample data | Stop, delete `services/api/krishilink.db`, start again |
| Open it on a phone on the same Wi-Fi | `WEB_HOST=0.0.0.0 API_HOST=0.0.0.0 ./start_all.sh`, then open `http://<computer address>:5173`. Phones share their location only with HTTPS sites, so driver arrival will not work this way |
| Only the web app, with data in the browser | `VITE_API_DEMO_MODE=true ./start_frontend.sh` |

## Test it

| What | Command |
|---|---|
| Types and build | `npm run build` |
| API | `cd services/api && ../../.venv/bin/python -m pytest -q` |
| Forecasts and routes | `cd krishilink-ml && ../.venv/bin/python -m pytest -q` |
| One order through all four areas | `npm run test:journey` |
| Main screens on phone and computer | `npm run test:screens` |
| Watch a test lorry drive live (sample data only) | `npm run drive` |

The journey and screen tests open Google Chrome. All of the last three need the app running. `test:journey` also needs **fresh sample data**. Set `APP_URL` if the app is not on port 5173.

## How it fits together

```mermaid
flowchart LR
    Web["Web app, 5173"] --> API["API, 8000"]
    API --> DB[("Database")]
    API --> ML["Forecasts and routes, 8001"]
```

```text
src/              web app (React, TypeScript, Tailwind)
services/api/     API, business rules, database migrations (FastAPI)
krishilink-ml/    price and demand forecasts, travel times, route planning
infra/            PostgreSQL for production-like testing
e2e/              browser tests
```

## How good are the forecasts?

| Forecast | Based on | Result |
|---|---|---|
| Price, with prices up to 4 days old | Real market prices | ₹1.81/kg average error. The same as using the last price, with a better price range |
| Price, with prices up to 45 days old | Real market prices | ₹4.57/kg average error, 15% better than using the last price |
| Demand and travel time | **Simulated data** | Not proven until real orders and trips exist |

Seven of the ten crops have no real price after April 2026. A free data.gov.in key fixes this.

## Go live

The first administrator is created on the server:

```bash
cd services/api
../../.venv/bin/python -m app.create_admin --phone 9XXXXXXXXX --name "Full Name"
```

## Documents

`services/api/*.md` covers development, database setup, providers, screens and API calls.

## Data credits

- **Prices:** AGMARKNET, Ministry of Agriculture & Farmers Welfare, Government of India, through data.gov.in, under the Government Open Data License – India. History came from public compilations: [mandi-india-daily-prices-2001-2026](https://huggingface.co/datasets/DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026) (compiled by Manas Khandelwal, [Kaggle](https://www.kaggle.com/datasets/khandelwalmanas/daily-commodity-prices-india)) and [india-onion-tomato-potato-mandi-prices](https://www.kaggle.com/datasets/adrianmcmahon/india-onion-tomato-potato-mandi-prices).
- **Weather:** [Open-Meteo](https://open-meteo.com). Check its terms before commercial use.
- **Holidays:** the Python `holidays` package.

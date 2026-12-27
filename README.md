# KrishiLink (ಕೃಷಿಲಿಂಕ್)

**Fresh vegetables from small farms near Bengaluru, in restaurant and hostel kitchens by morning.**

Farmers list what they will harvest. Kitchens order in the evening at a price fixed for the day. Overnight the team plans the lorry routes, and by 11:30 the next morning the vegetables are collected, weighed twice and delivered. KrishiLink is the website that runs all of it, in English and Kannada.

### [Open the live site: krishilink-1lcc.onrender.com](https://krishilink-1lcc.onrender.com)

Everything on it is sample data. Look around as a buyer (`9876543201`), a farmer (`9876543202`) or a driver (`9876543203`), all with the password `123456`. The free server sleeps when nobody uses it, so the first page can take about a minute.

![The KrishiLink landing page: a painted lorry drives from the evening order to the morning delivery](docs/images/one-night.webp)

[What it solves](#what-it-solves) · [One night, step by step](#one-night-step-by-step) · [Who uses it](#who-uses-it) · [Built-in checks](#built-in-checks) · [Start it](#start-it-on-your-computer) · [Test it](#test-it) · [How it is built](#how-it-is-built)

## What it solves

| Problem | What KrishiLink does |
|---|---|
| A small harvest is not worth a lorry of its own | Farms near each other share one lorry, on a planned route |
| Farmers cannot see how their money was worked out | The weight is agreed at the farm. The statement shows the accepted weight and what it is worth, and the farmer gets all of it |
| Kitchens do not know what will arrive, or when | They order from what is really available, and follow the lorry on a map |
| Prices change between ordering and paying | The price per kg is fixed when the order is placed. Buyers pay only for the weight they accept |

## One night, step by step

| Time | What happens |
|---|---|
| By 6 pm | **Farmers** list tomorrow's harvest by counting crates of 20 kg |
| By 8 pm | **Kitchens** place their orders and pay by UPI. The team checks the payment and confirms the weights |
| By 10 pm | **The team** plans the routes and gives each one to a driver |
| From 4:30 am | **The driver** sets out, and weighs the crates at the first farm about 5 am. The farmer agrees to the weight before it is saved |
| About 7:30 am | **Hub staff** weigh and grade the load again, and pack it for each kitchen |
| 8:30 to 11:30 am | **The buyer** checks the goods and gives the driver a four-digit code. Returned vegetables come off the bill |
| Afterwards | **The farmer** gets a statement and is paid for the accepted weight |

These hours come from the route planner: one vehicle, five farms near Kolar and five kitchens in Bengaluru, in slow traffic and rain. The roads are real, but the traffic is an estimate until the first trips have been driven.

## Who uses it

<table>
<tr>
<td width="25%"><img src="docs/images/buyer.webp" alt="Buyer screen: the order arrives about 9:30 am, 50 km to go, with the lorry on a map"></td>
<td width="25%"><img src="docs/images/farmer.webp" alt="Farmer screen in Kannada: 180 kg of tomatoes listed for tomorrow, and pictures of crops to add"></td>
<td width="25%"><img src="docs/images/driver.webp" alt="Driver screen: 2 kg returned as damaged, and the buyer's four-digit delivery code"></td>
<td width="25%"><img src="docs/images/statement.webp" alt="Farmer statement: accepted weight, value of the harvest, nothing taken off, stamped Paid"></td>
</tr>
<tr>
<td align="center"><b>Buyer</b><br>follows the lorry</td>
<td align="center"><b>Farmer</b><br>lists a harvest, in Kannada</td>
<td align="center"><b>Driver</b><br>delivers with a code</td>
<td align="center"><b>Farmer</b><br>gets the full price</td>
</tr>
</table>

*Screens from a test run with sample data. The people, orders and amounts are made up.*

**Buyers** (`/buyer`)
- See today's prices, with the delivery cost included, and which vegetables come from farmers
- Repeat the last order in one tap
- Follow the lorry on the real road, with the kilometres left and the arrival time
- See refunds for anything returned or cancelled after payment

**Farmers** (`/farmer`)
- List a harvest by tapping a picture and counting crates, or suggest a new crop
- Set the smallest load worth a pickup, for all crops or for each one
- See which lorry is coming, and call the driver
- Open a printed-looking slip for every day's money

**Drivers** (`/driver`)
- Get one large button for the next step, with directions and a call button at each stop
- Keep working on a weak network: arrivals, farm weights and skipped stops are saved on the phone and sent later. A delivery needs a connection, because the buyer's code is checked at once

**Admin and hub staff** (`/admin`)
- See open work, live vehicles and anything that needs attention on one page
- Review suggested prices and publish them. Nothing is published without a person
- Confirm orders, plan routes on a map, weigh loads and move stock between hubs
- Record farmer payouts and buyer refunds
- Change cut-off times, fees and limits without touching the code

![Admin screen: two farms chosen, one route planned on the map, and a button to give it to a driver](docs/images/plan-routes.webp)

### The look

The site is painted like a Karnataka lorry, with signboard lettering, crates, a weighing dial and yellow printed slips. The lorry sways on its springs, and in the app things move to show what just happened: a crop flies into the basket, a paid statement is stamped. Each opening of the site brings a lorry in another colour. The vegetables are photographs, and the team's menu is a farm road from above on which the lorry drives to the open page. All movement stops for people who ask their device for less motion.

## Built-in checks

| Check | How it works |
|---|---|
| Arrival | The driver's phone must be near the stop (150 m, plus some room for a weak GPS signal). Only the team can record an arrival without this, with a written reason |
| Weight | Weighed at the farm and again at the hub. A difference of more than 2% raises an alert |
| Delivery | Needs the buyer's four-digit code. Five wrong codes lock it until the buyer asks for a new one |
| Money | Farmers get the full published price. Buyers pay one fee for service and delivery: ₹9 per kg, ₹8 from 100 kg, ₹7 from 250 kg. The fee of an order never goes up after it is placed |
| Privacy | Buyers and farmers see only the road from the lorry to their own address, never the other stops |
| Access | Each role opens only its own area. Hub staff handle loads and stock only at their own hubs |

These numbers are the starting values. An admin can change the distance, the difference, the fees and the cut-off times in Settings.

## What works today

The full path from a farmer's listing to the farmer's payout works and is tested.

**Not connected yet:** online payment, bank payouts, text messages and hidden-number calls. Those steps are done by hand: buyers pay by UPI and the team records it. Check which trade licence you need before taking a paid order.

## Start it on your computer

You need Python 3.11 or newer and Node.js 22.12 or newer. If you use nvm, run `nvm install` in this folder once; `start_all.sh` then picks that version. No database setup is needed: sample data goes into a local SQLite file.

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
| Every other option of every area | `npm run test:options` |
| Main screens on phone and computer | `npm run test:screens` |
| Watch a test lorry drive live (sample data only) | `npm run drive` |

The journey, options and screen tests open Google Chrome. All of the last four need the app running. `test:journey` and `test:options` also need **fresh sample data**, each its own. Set `APP_URL` if the app is not on port 5173.

## How it is built

```mermaid
flowchart LR
    Web["Web app<br/>React, TypeScript"] --> API["API<br/>FastAPI"]
    API --> DB[("SQLite or PostgreSQL")]
    API --> ML["Forecasts and routes<br/>LightGBM, OR-Tools"]
    ML --> Roads["Road distances<br/>OSRM"]
    Web --> Map["Map pictures<br/>OpenStreetMap"]
```

| Part | Port | Folder | Built with |
|---|---|---|---|
| Web app | 5173 | `src/` | React, TypeScript, Vite, Tailwind, TanStack Query, Leaflet |
| API and business rules | 8000 | `services/api/` | FastAPI, SQLAlchemy, Alembic |
| Forecasts and routes | 8001 | `krishilink-ml/` | LightGBM, Google OR-Tools, FastAPI |
| Production-like database | 5432 | `infra/` | PostgreSQL with PostGIS, in Docker |
| Browser tests | | `e2e/` | Playwright with Google Chrome |

## How good are the forecasts?

| Forecast | Based on | Result |
|---|---|---|
| Price, with prices up to 4 days old | Real market prices | ₹1.81/kg average error. The same as using the last price, with a better price range |
| Price, with prices up to 45 days old | Real market prices | ₹4.57/kg average error, 15% better than using the last price |
| Demand and travel time | **Simulated data** | Not proven until real orders and trips exist |

Seven of the ten crops have no real price after April 2026. A free data.gov.in key fixes this.

## Show it online for free

`render.yaml` and the `Dockerfile` put the whole platform, with sample data, on [Render](https://render.com)'s free plan. The live site <https://krishilink-1lcc.onrender.com> runs this way. To put up a copy of your own:

1. In the Render dashboard choose **New > Blueprint** and connect this repository.
2. Type a password of at least 8 characters for `STAFF_PASSWORD`. It opens the admin and hub staff logins. The other sample logins keep the password `123456`, because everything in this copy is invented.
3. Choose **Deploy Blueprint** and open the address that Render shows.

The free server sleeps after 15 minutes without visitors and needs about a minute to wake up. **Each time it starts again with fresh sample data**, so it is for showing the platform, not for real orders. To try the same container on your computer:

```bash
docker build -t krishilink .
docker run --rm -p 10000:10000 -e SECRET_KEY="$(openssl rand -base64 48)" -e STAFF_PASSWORD=choose-one krishilink
```

## Go live

Use PostgreSQL, and copy `services/api/.env.example` to `services/api/.env` with your own secret key. The API refuses to start in production without one. OSRM and OpenStreetMap run public servers that are for light use only, so plan your own or a paid service for real traffic.

The first administrator is created on the server:

```bash
cd services/api
../../.venv/bin/python -m app.create_admin --phone 9XXXXXXXXX --name "Full Name"
```

Add `--hub "Hub name"` to create a hub staff login for that hub. A forgotten staff password is replaced with `--phone 9XXXXXXXXX --new-password`.

## Who can open the admin and hub screens

- **Only staff accounts.** Nobody can register as staff. The server refuses every admin and hub address to buyers, farmers, drivers and visitors, and hub staff see only their own hub. A test tries every address, so a new one cannot be left open by accident.
- **For now, a prototype.** Staff log in like everybody else. Stricter rules for staff (a private password for each computer, a lock after five tries, short sessions) were built and taken out again. They are in commit `bea0830` for when real people use the platform.

## More documents

| File in `services/api/` | About |
|---|---|
| [DEV_OPERATIONS.md](services/api/DEV_OPERATIONS.md) | Settings, commands and rules for changing the API |
| [DATABASE_INTEGRATION_REQUIREMENTS.md](services/api/DATABASE_INTEGRATION_REQUIREMENTS.md) | Setting up PostgreSQL |
| [INTEGRATION_REPORT.md](services/api/INTEGRATION_REPORT.md) | Outside services, connected and not |
| [FRONTEND_CONTRACT_AUDIT.md](services/api/FRONTEND_CONTRACT_AUDIT.md) | Which screen uses which API call |

## Data credits

- **Prices:** AGMARKNET, Ministry of Agriculture & Farmers Welfare, Government of India, through data.gov.in, under the Government Open Data License – India. History came from public compilations: [mandi-india-daily-prices-2001-2026](https://huggingface.co/datasets/DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026) (compiled by Manas Khandelwal, [Kaggle](https://www.kaggle.com/datasets/khandelwalmanas/daily-commodity-prices-india)) and [india-onion-tomato-potato-mandi-prices](https://www.kaggle.com/datasets/adrianmcmahon/india-onion-tomato-potato-mandi-prices).
- **Weather:** [Open-Meteo](https://open-meteo.com). Check its terms before commercial use.
- **Holidays:** the Python `holidays` package.
- **Maps and roads:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, with routes by [OSRM](https://project-osrm.org).

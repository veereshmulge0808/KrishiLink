# 10 — Roadmap, team and decisions

The business stages and their stop rules are in `01_BUSINESS_PLAN.md` §5. This page lists the work for each stage.

## 1. Where the product stands

**Working and tested:** one order travels through the real screens from farm to payment: listing, order, collection plan, weighing, hub check, delivery with a code, and farmer payout. See `README.md` for how to run the tests.

**Not connected yet:**

| Missing | What we do meanwhile | Needed by |
|---|---|---|
| Online payment | Buyer pays to our UPI ID, admin types in the reference | Stage 2 |
| Automatic payouts | Admin pays from a bank or UPI app and records the reference | Stage 2 |
| Text messages and login by code | Password login, phone calls, a WhatsApp group | Stage 2 |
| Hidden phone numbers on calls | Normal phone links | Stage 3 |
| Daily market prices | Admin checks and publishes prices by hand | **Stage 1** |

## 2. Work by stage

### Stage 0 — weeks 1–4
| Business | Product |
|---|---|
| Lawyer's answer on the trade route | Agree the redesign in `08_FRONTEND.md` |
| 15 farmer and 20 kitchen interviews | Get a free data.gov.in key and turn on daily prices |
| Three vehicle quotes, put into the cost table | Build redesign steps 1 and 2 (foundation, buyer) |
| Choose cluster, delivery area and crops | Replace real restaurant names in the demo data |

### Stage 1 — weeks 5–8
| Business | Product |
|---|---|
| Ten trial runs | Host the app on a real server with HTTPS, PostgreSQL and backups |
| Measure cost, time and losses per run | Limit repeated password attempts, add password reset |
| Agree quality cards with kitchens | Redesign steps 3 and 4 (farmer, driver) |
| Pay every farmer the next day | Report a problem with a photo. Minimum weight per order |

### Stage 2 — months 3–6
| Business | Product |
|---|---|
| Daily runs, growing to 1,500 kg | Repeating orders |
| Standing orders with the best kitchens | Online payment and payouts, message provider |
| Weekly review of cost per kg | Separate buying and selling prices. Invoices |
| Hire and train | Own map and routing servers. Forecasts trained on real orders |

### Stage 3 — after month 6
Second cluster, village hub, transfers between hubs, buyer credit through a partner. The hub and transfer screens already exist and can stay unused until then.

## 3. Not now

Cold rooms, bought vehicles, a native driver app, photo grading, chat assistants, route planning across many hubs, farmer loans and data products. None of them helps ten trial runs succeed.

## 4. Roles

| Role | Owner | Main responsibility |
|---|---|---|
| Buyer sales | *name* | Kitchens, prices, repeat orders |
| Farmer relations | *name* | Cluster, onboarding, trust |
| Daily operations | *name* | Prices, routes, drivers, closing the day |
| Product and engineering | *name* | App, hosting, data |
| Money and compliance | *name* | Licences, payouts, books |

In a small team one person may hold two roles, but each role has exactly one owner. The morning run needs one named person on call.

**Rhythm:** a 10-minute check after each run, one weekly review of the numbers in `01_BUSINESS_PLAN.md` §8, and a go or no-go meeting at the end of each stage.

## 5. Decisions

"Proposed" means this plan assumes it until the team decides otherwise.

| # | Decision | Proposal | Status |
|---|---|---|---|
| D1 | Legal route | Licensed trader (A), otherwise a licensed partner (B) | **Open, blocks paid deliveries** |
| D2 | Who pays our fee | Buyer only, about ₹8/kg. No farmer deduction | Proposed. Confirm in interviews |
| D3 | Buying model | Collect only against paid orders | Proposed |
| D4 | First cluster | Within about 40 km, 20+ farms within 10 km, a team contact there | **Open** |
| D5 | First delivery area | One 5 km circle with 50+ kitchens | **Open** |
| D6 | First crops | Five or six, no leafy greens | Proposed |
| D7 | Vehicles | Hire per trip | Proposed |
| D8 | Village hubs | None until Stage 3 | Proposed |
| D9 | Payment | Prepaid only | Proposed, and enforced in the app |
| D10 | Smallest order | 50 kg per delivery | Proposed, not yet enforced in the app |
| D11 | Smallest farm load | 20 kg by default, set per farmer and crop | Built |
| D12 | Cut-off times | Farmers 18:00, buyers 20:00 | Built. Review after five runs |
| D13 | Organic produce | Leave out until certificates can be checked | Proposed |
| D14 | Privacy text and data retention | Written with the advisor | **Open** |

## 6. When is a feature done?

- It works on a 390 px phone and a 1440 px screen, in English and Kannada.
- Loading, empty and error states are handled, with messages a user can act on.
- The server checks who may do it, and a test covers the main path and one failure.
- `npm run check`, the API tests, `test:journey` and `test:screens` pass.
- The matching document is updated.

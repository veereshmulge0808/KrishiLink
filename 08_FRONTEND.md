# 08 — Web app: today and the redesign

Part 1 describes the app as it is. Part 2 is the proposed redesign, in build order.

---

# Part 1 — What exists

## 1. Screens

| Area | Screens | Main device |
|---|---|---|
| Public | Landing `/`, login `/auth/login`, code entry `/auth/verify` (development only) | Phone |
| Buyer `/buyer` | Market, crop, cart, checkout, orders, tracking, account | Phone and computer |
| Farmer `/farmer` | Today, smallest load, pickup, money, profile | Phone |
| Driver `/driver` | Trips, trip, stop, history, profile | Phone |
| Admin `/admin` | Control tower, orders, dispatch, trips, trip, hubs, hub, transfers, farmers, buyers, drivers, pricing, forecasts, payments, settings | Computer |

All of them use real data in live mode. Which API call each screen uses is listed in `services/api/FRONTEND_CONTRACT_AUDIT.md`. Hub staff see only the hub screens.

## 2. Code

```
src/
├─ pages/        one file per screen, by role
├─ layouts/      header and navigation. PortalLayout is shared by farmer and driver
├─ components/   ui (button, dialog, sheet), forms, map, crop, trip, stock, common
├─ features/     data hooks per topic (orders, trips, hubs, pricing…)
├─ lib/          API client, formats, offline queue, demo data (lib/api/mock)
├─ stores/       login, cart, theme
├─ i18n/         en.json, kn.json
└─ routes/       addresses and role checks
```

| Setting | Meaning |
|---|---|
| `VITE_API_BASE_URL` | API address, for example `https://api.example.com/api/v1`. Default: same computer, port 8000 |
| `VITE_API_DEMO_MODE` | `true` runs without a server, on sample data in the browser |

Put them in `.env.local` at the project root, or set them when building.

## 3. Tests

| Command | Checks |
|---|---|
| `npm run check` | Types |
| `npm run build` | Types and production build |
| `npm run test:journey` | One order from farm to payout through all four areas. **Needs fresh sample data**: delete `services/api/krishilink.db` and start again |
| `npm run test:screens` | 27 main screens at phone and computer size: errors, failed requests, overflow |

The last two need the app running and Google Chrome installed. Add a folder name after `--` to save screenshots.

---

# Part 2 — The redesign

## 4. What is wrong today

Seen in the current screens and code:

| Problem | Why it matters |
|---|---|
| On a phone, a buyer passes six blocks (address, notice, farmer posts, search, filters, notes) before the first **Add** button | Kitchens reorder the same items every day. It should take seconds |
| No "order again" | The most common task has no shortcut |
| Market prices leave out our fee, which first appears in the cart | The fee is our income. Showing the delivered price from the start avoids a surprise |
| The landing page says "Efficiency, Sustainability, Growth" and "Explore Our Solutions" | It does not tell a kitchen or farmer what to do next |
| Farmer Today shows 12 crops first and the farmer's own listing after them on a phone | A farmer grows two or three crops |
| Two greens (`#16A34A` and Tailwind emerald) and blue for drivers | Looks like several products |
| Emoji for crops. French beans show a kidney bean, cauliflower shows broccoli | Wrong pictures hurt trust, most of all where people rely on pictures |
| Text is translated in two ways: about 290 inline checks and about 90 uses of the language files | Kannada is hard to check or correct. Most admin text is English only |
| Map tiles sometimes stay grey | They come from a free public server that limits use |
| Fonts load from Google | Slow or missing on weak networks |
| The page needs a network to open. The app icon is an emoji | Drivers lose the app in areas without signal |
| Zoom is switched off (`user-scalable=no`) | People with weak eyesight cannot enlarge text |
| Large files: `lib/api/index.ts` (1,384 lines), `FarmerToday.tsx` (1,093), `LandingPage.tsx` (652) | Slow and risky to change |

## 5. Principles

1. **One main action per screen**, always visible without scrolling on a phone.
2. **Show the next step.** "Your driver arrives at 6:10" is better than a status name.
3. **Real numbers only.** If a value is unknown, say so.
4. **Farmers:** pictures, few words, Kannada first, large buttons, figures that match what was said at the scale.
5. **Drivers:** usable with one hand, in sunlight, without network.
6. **Buyers:** repeat yesterday's order in three taps.
7. **Admin:** a worklist first, charts second.

## 6. Visual base

| Element | Proposal |
|---|---|
| Main colour | One green, `#15803D` for buttons with white text (contrast 5.0:1). Remove emerald |
| Meaning colours | Red for problems, amber for waiting, blue for information. Always with an icon or word |
| Background | Warm off-white instead of blue-grey, white cards, thin borders, few shadows |
| Type | Inter and Noto Sans Kannada, served from our own site. Body 16 px, farmer and driver 18 px |
| Sizes | Buttons at least 48 px high. Spacing in steps of 4 px. One corner radius for cards, one for buttons |
| Pictures | Real crop photos on a plain background, one style, small files |
| Numbers | Even-width digits, right-aligned in tables |
| Movement | Only to explain a change. Respect the reduced-motion setting |

Before building, agree on **two or three style samples** of one buyer screen and one farmer screen. Choosing from real samples is quicker than describing a style.

## 7. New screens by role

### Buyer: order again in three taps
```
┌──────────────────────────────┐
│ Tomorrow, 7–9 am · HSR     ▾ │
│ Order within 2 h 14 min      │
├──────────────────────────────┤
│ Your usual order             │
│ Tomato 40 · Beans 15 · +3    │
│ ₹3,480 delivered             │
│ [ Order again ]   Change     │
├──────────────────────────────┤
│ Search                       │
│ Tomato   ₹34/kg   [ − 40 + ] │
│ Beans    ₹46/kg   [  Add   ] │
├──────────────────────────────┤
│ 5 items · 92 kg    ₹3,480  → │
└──────────────────────────────┘
```
- A compact list instead of large cards on phones.
- Price per kg **including** our fee, with the split shown at checkout.
- Tracking: arrival time first, code second, map third.
- Works now by copying a past order into the cart. Automatic repeating orders need new API work.

### Farmer: what, how much, when
- Top: next pickup or next payment, in one sentence.
- Then the farmer's own crops from earlier listings. All other crops behind "Other crop".
- Listing in three steps: crop, kilograms, ready time. Then one confirmation screen.
- Money: "₹4,200 arrives today", then weight × price for each crop, as agreed at the scale.

### Driver: the next stop only
- One card: name, distance, time, **Navigate** and **Call**. One large button for the next step.
- Weighing: number pad, one crop per screen, then show the total to the farmer.
- A clear mark for "3 actions waiting to send".
- Opens without a network, and keeps the screen on during a trip.

### Admin: the evening worklist
- The control tower becomes a checklist: publish prices → confirm orders → plan routes → weigh in → pay farmers, each with a count and a link.
- For each run: vehicle fill and money left per kg, the two numbers that decide the business.
- Order confirmation in one table, without opening each order.
- Transfers, forecasts and extra hubs move under "More" until there is a second hub.

### Landing page
- Headline for kitchens, one line for farmers, two buttons: **Order for my kitchen** and **Sell my harvest**.
- How it works in three steps, areas served, a phone number, real photos from the first runs.
- No customer logos, ratings or totals until they are real.

## 8. Build order

Each step is one pull request that leaves the app working.

| Step | Content | Finished when |
|---|---|---|
| **1. Foundation** | Style samples agreed. Colours, type and spacing in one place. Fonts, Leaflet style and crop photos served by us. Zoom allowed. All text in the language files. Split the large API file | Screens look the same or better, all tests pass, no inline language checks |
| **2. Buyer** | Market, order again, cart, checkout, tracking | A repeat order takes three taps on a phone |
| **3. Farmer** | Today, listing, pickup, money | Five farmers list a crop without help |
| **4. Driver** | Next stop, weighing, delivery. Offline opening and app icon | A full trip works in flight mode after opening once |
| **5. Admin** | Worklist, orders table, dispatch, run result | The evening routine takes one person 30 minutes or less |
| **6. Landing** | New page | Loads in under 3 seconds on a slow phone connection |

Do steps 1 and 2 before the kitchen interviews end, because kitchens decide whether the business works. Show each step to two real users before starting the next.

**Keep as it is:** API client, offline queue, data hooks, role checks, forms and the accessible dialog. The redesign changes how screens look and flow, not how data moves.

## 9. New API work the design needs

| Need | For | When |
|---|---|---|
| Smallest weight per order | Buyer | Stage 1 |
| Password reset and login limit | Everyone | Stage 1 |
| Report a problem with a photo | Buyer, driver | Stage 1 |
| Cost and money left per run | Admin | Stage 1 |
| Separate buying and selling price | Buyer, admin | Stage 2 |
| Repeating orders | Buyer | Stage 2 |
| Messages (SMS, WhatsApp or push) | Everyone | Stage 2 |

## 10. Limits to keep

- First load for a phone: today about 240 KB compressed code. Aim for under 180 KB by loading maps only on screens that show one.
- No sideways scrolling at 360 px.
- Contrast of at least 4.5:1 for text. Everything reachable by keyboard.
- Every new text in English and Kannada, checked by a Kannada speaker.

# 02 — How a day works

This describes what the app does today. Ideas that are not built are marked **Not built**.

## 1. People

| Who | Does what | Signs in at |
|---|---|---|
| Buyer | Orders, pays, gives the delivery code | `/buyer` |
| Farmer | Lists the harvest, confirms the weight, sees payments | `/farmer` |
| Driver | Runs trips, weighs at farms, delivers | `/driver` |
| Hub staff | Weigh and grade loads, mark stock | `/admin/hubs` |
| Admin | Prices, orders, routes, money, accounts | `/admin` |

Buyers and farmers can register themselves. An admin adds farmers and drivers. The first admin is created from the command line (see `README.md`).

The app stores an "approved" mark for farmers and buyers. It is shown to admins but does **not** block unapproved accounts yet.

## 2. The daily clock (India time)

| Time | What happens | Who |
|---|---|---|
| Day before, 16:00 | Check and publish tomorrow's prices | Admin |
| by 18:00 | Farmers list what will be ready | Farmer |
| by 20:00 | Buyers order and pay | Buyer |
| 20:00–21:00 | Confirm payments and quantities | Admin |
| 21:00–22:00 | Plan routes, give them to drivers | Admin |
| Delivery day, from 05:00 | Collect from farms | Driver |
| on arrival | Weigh and grade at the hub | Hub staff |
| before 10:00 | Deliver to kitchens | Driver |
| 10:00–12:00 | Close trips, calculate farmer payments | Admin |
| next day | Pay farmers and record the reference | Admin |

Cut-off times are set in **Admin → Settings**.
- Orders after the buyer cut-off move to the following day automatically.
- Farmers cannot change or cancel a listing after their cut-off. New listings are still accepted late, on purpose, while we learn farm routines.

## 3. Prices

1. The Pricing screen shows a suggested low, middle and high price, and how old the market data is.
2. The admin publishes one exact price per crop and day. Changing the suggestion needs a reason, which is recorded.
3. Buyers see and pay the newest price published for any day up to tomorrow. It is fixed when they order.
4. Farmers are paid from the price published **for the day of their listing**.

> **Publish a price for every crop, every day.** If a day's price is missing, buyers see an older one and that day's farmer payments cannot be calculated.

The app has one price per crop. Our margin is the delivery fee plus any farmer deductions (`01_BUSINESS_PLAN.md` §4). Separate buying and selling prices are **not built**.

## 4. Farmer

```
Choose crop → enter kg → choose ready time → submit
  ├─ below the minimum weight → saved, marked too small for a pickup
  └─ enough → can be planned
Planned → driver on the way → weighed and confirmed → payment statement → paid
```

- The minimum weight comes from the farmer's own setting for that crop, then their general setting, then the crop, then 20 kg.
- A pickup needs the farm's location on the map.
- The weighed amount counts, not the listed amount.

## 5. Buyer

```
Add crops → checkout (address and time) → pay to our UPI ID → order placed
→ admin confirms payment and quantities → on the way (map) → give the 4-digit code → delivered
```

- Every crop has a smallest quantity. A smallest total per order is **not built**.
- Only prepaid orders are accepted.
- If less is available, the admin confirms a smaller quantity and the total falls with it. Any difference already paid must be returned by hand.
- An order can be cancelled until it is on a vehicle. A paid order then appears as a refund due.
- The driver records delivered and rejected kilograms per crop, with a reason.
- Reporting a problem with a photo and repeating orders are **not built**.

## 6. Planning and driving

1. **Dispatch** lists farms to collect from and orders to deliver.
2. The admin ticks stops, sets the earliest leaving time, and asks for routes.
3. The planner uses as few vehicles as possible within capacity and time limits. Stops that do not fit are listed.
4. The admin gives each route to a driver. Manual assignment also works.

**Trip:** `ASSIGNED → ACKNOWLEDGED → STARTED → AT_HUB → RETURNED → CLOSED`. It can be cancelled only before it starts.

**Stop:** `PLANNED → ARRIVED → IN_PROGRESS → COMPLETED`, or `SKIPPED` with a reason.

Rules that protect the records:
- Arrival is accepted within 150 m of the stop, with extra room for weak GPS. An admin can record an arrival without GPS by giving a reason.
- A farm stop needs weight, grade and the farmer's confirmation.
- A collection trip cannot return until the hub has weighed every crop.
- A delivery trip cannot return until every stop is delivered or skipped.
- Delivery stock leaves the hub when the trip starts, so the hub weigh-in must come first.
- If a vehicle breaks down, the admin can release the remaining stops and plan them again.

The driver's phone saves actions while offline and sends them in order later. Reporting an incident from the phone is **not built**: drivers call.

## 7. Hub

1. Open the arrived trip and weigh each crop.
2. Enter grade A, grade B and rejected kilograms. They must add up to the total.
3. Grades A and B go into stock. A difference of more than 2% from the driver's weight raises an alert.
4. Stock buttons (out, low, enough) are set by staff. The app shows its own suggestion from recorded weights.
5. Stock corrections, for example for waste, can be recorded through the API. A screen for this is **not built**.

**Transfers** between hubs: request → approve → assign to a transfer trip → send with measured weight → receive with measured weight. Not needed while there is one hub.

## 8. Money

**From buyers:** the admin records the UPI or bank reference when confirming the order.

**To farmers:** `accepted kg × published price − commission − logistics share`. Under the proposed plan both deductions are zero.
1. **Calculate** for a day. Farmers whose hub weights do not match the farm weights are held back for checking.
2. **Approve** the statement.
3. Pay from the bank or UPI app, then **record the reference**. The farmer sees it as paid.

If several farmers' loads of one crop share a trip, the hub's grade totals must match the farm records exactly, or that crop's payments wait. Keep each farmer's crates labelled and weigh them separately.

## 9. When something goes wrong

| Problem | What to do |
|---|---|
| Farmer has less than listed | Record the real weight. Confirm smaller quantities before delivery |
| Farmer not there | Wait 10 minutes, call twice, skip with a reason |
| Vehicle breaks down | Release the remaining stops, give them to another driver |
| Weight gap above 2% | Weigh again together, photograph, note the cause |
| Buyer rejects goods | Record rejected kg and reason. Agree a refund or replacement by phone |
| Not enough stock to deliver | The app stops the trip. Finish the weigh-in or reduce the order |
| No network | Keep working. The driver's phone sends saved actions later |
| App is down | Paper form for weights, enter them the same day |

## 10. Messages

The app shows changes on screen but does not send text messages, WhatsApp messages or push notifications. Until a provider is connected, the admin calls drivers and farmers after planning, and messages buyers when the vehicle leaves.

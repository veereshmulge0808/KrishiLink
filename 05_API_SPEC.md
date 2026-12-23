# 05 — API

The exact request and response fields are always current at `http://localhost:8000/docs` while the API runs. This page is the map.

Base address: `/api/v1`. Send `Authorization: Bearer <access token>`. Money is in paise unless the field says otherwise.

## 1. Errors

```json
{ "error": { "code": "CUTOFF_PASSED", "message": "Text for the user", "details": {} } }
```

| Status | Meaning |
|---|---|
| 400, 422 | Something in the request is wrong |
| 401 | Not signed in, or the token expired: call `/auth/refresh` |
| 403 | Signed in, but not allowed |
| 404 | Not found |
| 409 | Does not fit the current state, for example already assigned |
| 501 | Provider not connected |
| 503 | Database or forecasting service unavailable |

## 2. Accounts

| Call | Purpose |
|---|---|
| `POST /auth/register` | New buyer or farmer |
| `POST /auth/login` | Phone and password |
| `POST /auth/refresh`, `POST /auth/logout` | New token. Logout only tells the app to forget it |
| `GET, PUT /me` | Own account |
| `POST /auth/otp/request`, `/auth/otp/verify` | Development only, no SMS provider |

## 3. Public catalogue

| Call | Purpose |
|---|---|
| `GET /crops`, `/crops/{id}`, `/catalog/crops/{id}` | Crops with price and availability |
| `POST /crops` | Add a crop (farmer or admin) |
| `GET /prices/today` | Current prices |
| `GET /marketplace/listings`, `/catalog/crops/{id}/listings` | What farmers have listed |
| `GET /hubs`, `/hubs/{id}`, `/hubs/{id}/stock-status` | Hubs |
| `GET /events/stream` | Live changes to crops, listings and prices |

`/marketplace/listings` shows farmer names and villages to anyone. Review this before launch.

## 4. Farmer

| Call | Purpose |
|---|---|
| `GET, PUT /farmers/me` | Profile, map point, UPI ID |
| `GET, PUT /farmers/me/threshold` | Smallest loads |
| `GET, POST /farmers/me/listings`, `PUT, DELETE …/{id}` | Listings |
| `GET /farmers/me/pickup` | Current pickup |
| `GET /farmers/me/payments`, `/settlements`, `/receipts` | Money and weights |

## 5. Buyer

| Call | Purpose |
|---|---|
| `GET, PUT /buyers/me` | Profile and address |
| `POST /orders/checkout` | Place an order. The server chooses the day and the price |
| `GET /orders/history`, `/orders/history/{id}` | Own orders |
| `GET /orders/{id}/tracking` | Status and vehicle position |
| `POST /orders/{id}/cancel` | Cancel before dispatch |
| `POST /orders/{id}/delivery-code` | Show a new 4-digit code |
| `POST /orders/{id}/confirm-delivery` | Confirm quantities with the code |

`POST /orders`, `GET /orders` and `GET /orders/{id}` are the older forms. New screens should use the calls above.

## 6. Driver and trips

| Call | Purpose |
|---|---|
| `GET /driver/me`, `PUT /driver/me/duty` | Profile, on or off duty |
| `GET /driver/me/trips`, `/driver/me/trips/{id}` | Own trips |
| `POST /driver/location` | Position during a running trip |
| `POST /trips/{id}/acknowledge`, `/start`, `/reached-hub`, `/return`, `/close` | Trip steps |
| `POST /trips/{id}/stops/{stop}/arrive` | Needs a position |
| `POST …/receipt`, `…/complete-pickup` | Farm weight, then finish. Send a `client_event_id` |
| `POST …/deliver` | Quantities and code |
| `POST …/skip` | With a reason |

## 7. Hub staff

| Call | Purpose |
|---|---|
| `GET /hubs/me`, `/hubs/{id}/inbound-trips`, `/hubs/{id}/stock-ledger` | Own hubs, arriving trips, stock history |
| `GET /hubs/stock-matrix`, `PUT /hubs/{id}/stock-status/{crop}` | Stock buttons |
| `POST /admin/trips/{id}/hub-receive` | Weigh and grade a load |
| `POST /hubs/{id}/receipts`, `/hubs/{id}/stock-adjust` | Direct weigh-in, correction |
| `GET, POST /transfers`, `POST /transfers/{id}/…` | `approve`, `reject`, `eligible-trips`, `assign`, `dispatch`, `receive` |

## 8. Admin

| Call | Purpose |
|---|---|
| `GET /admin/overview`, `/admin/alerts`, `/admin/map/live` | Control tower |
| `GET, POST /admin/prices` | Read or publish prices |
| `GET /admin/orders`, `POST /admin/orders/{id}/allocate`, `…/cancel` | Confirm payment and quantities |
| `GET /admin/dispatch/pool`, `/admin/drivers/available`, `POST /admin/assign` | Dispatch |
| `GET /admin/trips`, `/admin/trips/{id}`, `POST …/cancel` | Trips |
| `GET /admin/settlements`, `POST …/calculate`, `…/{id}/approve`, `…/{id}/mark-paid` | Farmer payouts |
| `GET /admin/receivables` | Unpaid buyer money |
| `GET, POST /admin/farmers`, `/admin/drivers`; `PUT …/{id}` | Farmers and drivers |
| `GET, POST /admin/vehicles` | Vehicles |
| `GET /admin/buyers`, `PUT /admin/buyers/{id}` | Buyers |
| `GET, PUT /admin/settings` | Business rules |

## 9. Forecasts and routes

For signed-in admins and hub staff, passed on to the ML service.

| Call | Purpose |
|---|---|
| `GET /pricing/bands` | Suggested prices |
| `GET /demand/dashboard` | Expected demand |
| `POST /ml/refresh` | Fetch new data and forecast again (admin) |
| `POST /routing/optimize` | Plan routes (admin) |
| `POST /ml/eta/predict`, `/ml/eta/matrix`, `GET /ml/eta/profile` | Travel times |

## 10. Not available

`POST /calls/masked` answers 501. There are no calls yet for online payment, refunds, file upload, notifications, password reset, incidents or repeating orders.

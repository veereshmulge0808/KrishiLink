# Which screen uses which API call

Addresses are below `/api/v1`. All calls go through `src/lib/api/client.ts`, which adds the login, refreshes it when it expires and turns errors into messages. The full list of calls is at `/docs` on the running API.

## Sign in

| Screen | Calls |
|---|---|
| Login | `/auth/login`, `/auth/register`, `/me`, `/closing-times` |
| Code entry (development only) | `/auth/otp/request`, `/auth/otp/verify` |

## Buyer

| Screen | Calls |
|---|---|
| Market | `/crops`, `/marketplace/listings`, `/buyers/me`, `/fees`, `/closing-times`, `/events/stream` |
| Crop | `/catalog/crops/{id}`, `/marketplace/listings`, `/events/stream` |
| Cart, checkout | `/buyers/me`, `/crops`, `/fees`, `POST /orders/checkout` |
| Orders | `/orders/history`, `/crops` |
| Tracking | `/orders/{id}/tracking`, `…/delivery-code`, `…/cancel` |
| Account | `GET, PUT /buyers/me`, `PUT /me` |

## Farmer

| Screen | Calls |
|---|---|
| Today | `/crops`, `/farmers/me/listings`, `/farmers/me/threshold`, `/closing-times`, `/events/stream` |
| Smallest load | `GET, PUT /farmers/me/threshold` |
| Pickup | `/farmers/me/pickup` |
| Money | `/farmers/me/settlements` |
| Profile | `GET, PUT /farmers/me`, `PUT /me` |

## Driver

| Screen | Calls |
|---|---|
| Trips, history | `/driver/me`, `/driver/me/trips`, `/driver/me/duty`, `/trips/{id}/acknowledge` |
| Trip | `/driver/me/trips/{id}`, `/trips/{id}/start`, `/reached-hub`, `/return`, `…/arrive`, `/driver/location` |
| Stop | `…/receipt`, `…/complete-pickup`, `…/deliver`, `…/skip` |

Trip and stop actions go through the offline queue.

## Admin

| Screen | Calls |
|---|---|
| Control tower | `/admin/overview`, `/admin/alerts`, `/admin/trips`, `/hubs` |
| Orders | `/admin/orders`, `…/allocate`, `…/cancel` |
| Dispatch | `/admin/dispatch/pool`, `/admin/drivers/available`, `/routing/optimize`, `/admin/assign`, `/admin/settings` |
| Trips, trip | `/admin/trips`, `/admin/trips/{id}`, `…/cancel`, `/trips/{id}/close`, `…/arrive`, `…/skip` |
| Hubs, hub | `/hubs`, `/hubs/{id}`, `/hubs/stock-matrix`, `/hubs/{id}/stock-status/{crop}`, `/hubs/{id}/inbound-trips`, `/admin/trips/{id}/hub-receive` |
| Transfers | `/transfers`, `/transfers/{id}/…`, `/admin/assign` |
| Pricing | `/pricing/bands`, `GET, POST /admin/prices` |
| Forecasts | `/demand/dashboard` |
| Payments | `/admin/settlements`, `…/calculate`, `…/approve`, `…/mark-paid`, `/admin/receivables` |
| Farmers, buyers, drivers | `/admin/farmers`, `/admin/buyers`, `/admin/drivers`, `/admin/vehicles` |
| Settings | `/admin/settings`, `/crops` |

## In the API but without a screen

`/hubs/{id}/stock-adjust`, `/hubs/{id}/stock-ledger`, `/hubs/{id}/receipts`, `POST /hubs`, `/admin/map/live`, `/ml/refresh`, `/farmers/me/receipts`, `/farmers/me/payments`, `/orders/{id}/confirm-delivery`.

The redesign should add screens for the first two: correcting stock after waste, and stock history.

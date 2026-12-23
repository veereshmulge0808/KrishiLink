# What is connected and what is not

## Works

| Path | Covered by |
|---|---|
| Register, sign in, roles, refresh | API tests |
| Farmer listing → collection trip → farm weight → hub weigh-in → stock | API tests and browser journey |
| Order → confirmed payment → delivery trip → code → delivered | API tests and browser journey |
| Farmer payment: calculate, approve, record as paid | API tests and browser journey |
| Transfers between hubs | API tests |
| Price suggestions, demand, route planning | ML tests and browser journey |
| Driver actions saved while offline | Built, but not covered by an automated test yet. Check it in the rehearsal (`09_OPERATIONS_SOP.md` §12) |

## Needs an outside provider

| Service | Today | What connecting it takes |
|---|---|---|
| Buyer payments | Buyer pays to the UPI ID in Settings, admin enters the reference | Payment provider account, payment call at checkout, signed confirmation from the provider, refunds |
| Farmer payouts | Admin pays outside the app and enters the reference | Payout provider or bank file, signed confirmation, failed-payment handling |
| Login codes and messages | Password login. No messages | SMS or WhatsApp provider, approved message templates, delivery log in `notifications` |
| Hidden-number calls | Normal phone links. `POST /calls/masked` answers 501 | Telephony provider with virtual numbers |
| Daily market prices | Code ready, not tested with a real key | `DATA_GOV_IN_API_KEY` for the ML service |
| Road times | Public OSRM demo server | Own OSRM server, `OSRM_BASE_URL` |
| Map pictures | Public OpenStreetMap server | Paid tile provider, address in `LiveMap.tsx` |
| Photos | Not built | File storage, upload call, size and type checks |

## Rules when connecting money

1. Mark money as received or paid only after the provider's signed confirmation, never from the browser.
2. Store the provider's reference and make every confirmation safe to receive twice.
3. Compare the provider's daily report with `payments` and `settlements`.
4. Keep keys in the server's environment, never in this repository.

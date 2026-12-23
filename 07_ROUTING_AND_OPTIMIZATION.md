# 07 — Route planning

Transport is the largest cost per kilogram, so full vehicles and short routes decide whether we make money.

## 1. How it works

1. The admin chooses stops on the Dispatch screen: farms to collect from, or kitchens to deliver to.
2. The planner gets road distances and times from OSRM. If OSRM does not answer, it estimates from straight-line distance, and Dispatch shows a warning. These estimates can be far off, so plan again before sending a driver.
3. Travel times are adjusted for hour, weekday, area and rain. This model has only seen simulated trips.
4. Google OR-Tools looks for the cheapest set of routes. It searches for a few seconds, so the result is good but not guaranteed to be the best possible.
5. The admin checks the result on the map and gives each route to a driver.

The code is in `krishilink-ml/routing/vrptw_solver.py`.

## 2. What it respects

| Rule | Value |
|---|---|
| Vehicle capacity | From the vehicle record |
| Time window per stop | Farm ready time, or the buyer's delivery time |
| Longest route | 6 hours |
| Time per stop | 10 minutes unless given |
| Leaving time | Not before the time the admin sets. Later if that avoids waiting |
| Stops that cannot fit | Left out and listed, never silently dropped |
| Stops no road reaches | Left out and listed separately, so the map location can be corrected |
| Size of one plan | Up to 60 stops and 20 vehicles |

## 3. What it minimises

Cost in rupees, using rates for a hired small goods vehicle:

| Setting (environment variable) | Default | Meaning |
|---|---|---|
| `ROUTE_COST_PER_VEHICLE` | 600 | Each vehicle sent out |
| `ROUTE_COST_PER_KM` | 12 | Fuel and wear |
| `ROUTE_COST_PER_MINUTE` | 2 | Driver time, including waiting |

These are **assumptions**. Replace them after the first vehicle quotes. The vehicle cost matters most: without it, the planner once used two vehicles for two small farms that fitted in one.

`OSRM_BASE_URL` points to the road-time server. The default is the public demo server, suitable for testing only.

## 4. Check before sending a vehicle

| Vehicle fill | Decision |
|---|---|
| 80% or more | Go |
| 65–80% | Go, but look for one more farm or kitchen |
| 50–65% | Combine with another day or route if promises allow |
| Below 50% | Go only to keep a promise, and record the loss |

Dispatch shows how full each planned vehicle is, and warns when a load is below the smallest useful load in Settings (150 kg by default). It does not block the route. Raise the setting to about 65% of your vehicle's capacity for the pilot.

## 5. Not built

- Collecting and delivering in one trip.
- Different hire rates per vehicle.
- Replanning by itself after a breakdown. Release the remaining stops and plan again.
- Suggesting hub locations. In the first cluster, choose the site by visiting it.
- Volume limits. Light, bulky crops such as cauliflower may fill a vehicle before its weight limit.

## 6. What to measure on every trip

Planned and real minutes, planned and real kilometres, fill, minutes per stop, stops left out, and cost per kg. After about 30 trips, correct the default rates and stop times. After several hundred trip legs, train the travel-time model on real data.

## 7. For production

Run your own OSRM with a map extract for southern India, set `OSRM_BASE_URL`, and refresh the map every few months. The tests in `krishilink-ml/tests/test_routing.py` check capacity, time windows and vehicle use.

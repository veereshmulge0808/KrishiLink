"""Generate SIMULATED hub orders so the demand model can run before the app has order history.

These are not real sales. They are driven by the real inputs that matter in practice (real
Bengaluru weather, real festival dates, real mandi prices) plus random noise, so the pipeline
is exercised properly. Once the app database holds enough order days, training switches to
those orders (see ``ingest_orders``) and this file is no longer used.
"""

from __future__ import annotations

from datetime import date, timedelta

import numpy as np
import pandas as pd

from ml.config import ACTIVE_TRAINABLE_CROPS, DATA_RAW_DIR, HUBS, REFERENCE_MARKET
from ml.step1_ingest import ingest_holidays, ingest_market_prices, ingest_weather

HUB_DEMAND_SCALE = {
    "hub_blr_main": 1.00,
    "hub_hsr": 0.45,
    "hub_whitefield": 0.35,
    "hub_kolar": 0.25,
    "hub_chikkaballapur": 0.20,
}

CROP_DEMAND_BASE_KG = {
    "tomato": 350.0,
    "onion": 300.0,
    "potato": 250.0,
    "carrot": 120.0,
    "french_beans": 90.0,
    "cabbage": 110.0,
    "cauliflower": 95.0,
    "brinjal": 80.0,
    "green_chilli": 45.0,
    "capsicum": 60.0,
}

DAILY_NOISE_SD = 0.10  # unpredictable day-to-day variation; sets the best score any model can reach
PRICE_ELASTICITY = -0.25


def generate_orders(n_days: int = 730, end_date: date | None = None, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    end = end_date or (date.today() - timedelta(days=1))
    days = pd.date_range(end - timedelta(days=n_days - 1), end, freq="D")

    rain = ingest_weather()[0].set_index("date")["rainfall_mm"].reindex(days).fillna(0.0).to_numpy()
    calendar = ingest_holidays()[0]
    festivals = set(calendar.loc[calendar["demand_flag"] == 1, "date"])
    prices, _ = ingest_market_prices()

    dow = days.day_of_week.to_numpy()
    weekday_mult = np.where(np.isin(dow, (4, 5)), 1.22, np.where(dow == 6, 0.88, 1.0))
    # Buying peaks on the day before a festival and stays high on the day itself.
    festival_mult = np.array(
        [1.35 if d + pd.Timedelta(days=1) in festivals else 1.15 if d in festivals else 1.0 for d in days]
    )
    rain_mult = np.where(rain > 25, 0.85, np.where(rain > 12, 0.93, 1.0))
    growth = np.linspace(0.85, 1.10, n_days)

    rows = []
    for hub_id in HUBS:
        for crop_id in ACTIVE_TRAINABLE_CROPS:
            ref = prices[(prices["crop_id"] == crop_id) & (prices["market"] == REFERENCE_MARKET[crop_id])]
            level = ref.set_index("date")["modal_inr_per_kg"]
            level = level.reindex(pd.date_range(level.index.min(), days[-1])).ffill()
            relative = (level / level.rolling(60, min_periods=10).mean()).shift(1).reindex(days).fillna(1.0)
            price_mult = np.clip(relative.to_numpy(), 0.4, 2.5) ** PRICE_ELASTICITY

            drift = np.zeros(n_days)  # customers come and go slowly
            for i in range(1, n_days):
                drift[i] = 0.98 * drift[i - 1] + rng.normal(0, 0.02)

            expected = (
                CROP_DEMAND_BASE_KG[crop_id] * HUB_DEMAND_SCALE[hub_id]
                * weekday_mult * festival_mult * rain_mult * growth * price_mult * np.exp(drift)
            )
            requested = np.maximum(2.0, expected * rng.normal(1.0, DAILY_NOISE_SD, n_days))
            short = rng.random(n_days) < 0.25  # supply sometimes caps what was confirmed
            confirmed = requested * np.where(short, rng.uniform(0.82, 0.95, n_days), 1.0)
            rows.append(
                pd.DataFrame(
                    {
                        "hub_id": hub_id,
                        "crop_id": crop_id,
                        "delivery_date": days.strftime("%Y-%m-%d"),
                        "requested_kg": requested.round(2),
                        "confirmed_kg": confirmed.round(2),
                    }
                )
            )
    orders = pd.concat(rows, ignore_index=True)
    orders.to_csv(DATA_RAW_DIR / "orders_daily.csv", index=False)
    return orders


if __name__ == "__main__":
    df = generate_orders()
    print(f"{len(df)} simulated order rows, {df['delivery_date'].min()} to {df['delivery_date'].max()}")

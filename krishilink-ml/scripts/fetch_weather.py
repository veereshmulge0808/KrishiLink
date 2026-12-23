"""Fetch real Bengaluru weather history and the short forecast from Open-Meteo (no key needed)."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import requests

from ml.config import DATA_RAW_DIR, HUBS

HISTORY_START = date(2020, 12, 1)
WEATHER_PATH = DATA_RAW_DIR / "weather_daily.csv"
_DAILY = "precipitation_sum,temperature_2m_min,temperature_2m_max,temperature_2m_mean"


def _request(url: str, **params: object) -> pd.DataFrame:
    hub = HUBS["hub_blr_main"]
    resp = requests.get(
        url,
        params={
            "latitude": hub.lat,
            "longitude": hub.lon,
            "daily": _DAILY,
            "timezone": "Asia/Kolkata",
            **params,
        },
        timeout=30,
    )
    resp.raise_for_status()
    daily = resp.json()["daily"]
    return pd.DataFrame(
        {
            "location_id": "bengaluru",
            "date": daily["time"],
            "rainfall_mm": daily["precipitation_sum"],
            "temp_min_c": daily["temperature_2m_min"],
            "temp_max_c": daily["temperature_2m_max"],
            "temp_mean_c": daily["temperature_2m_mean"],
        }
    )


def fetch_weather(path: Path = WEATHER_PATH, start: date = HISTORY_START, today: date | None = None) -> pd.DataFrame:
    """Refresh a weather file. Only days missing from it are requested again."""
    today = today or date.today()
    source = path if path.exists() else WEATHER_PATH
    existing = pd.read_csv(source) if source.exists() else pd.DataFrame()
    if not existing.empty and str(existing["date"].min()) <= start.isoformat():
        # Re-read the last ten days: the newest archive values are still being corrected.
        start = max(start, date.fromisoformat(str(existing["date"].max())) - timedelta(days=10))
        start = min(start, today - timedelta(days=10))
    history = _request(
        "https://archive-api.open-meteo.com/v1/archive",
        start_date=start.isoformat(),
        end_date=(today - timedelta(days=1)).isoformat(),
    ).dropna(subset=["temp_mean_c"])
    forecast = _request("https://api.open-meteo.com/v1/forecast", forecast_days=4, past_days=5)

    # Later parts win: old file < forecast model < archive
    merged = (
        pd.concat([existing, forecast, history], ignore_index=True)
        .drop_duplicates(subset=["date"], keep="last")
        .sort_values("date")
        .reset_index(drop=True)
    )
    merged.to_csv(path, index=False)
    return merged


if __name__ == "__main__":
    df = fetch_weather()
    print(f"{len(df)} weather days, {df['date'].min()} to {df['date'].max()}")

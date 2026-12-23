"""Build and update the real mandi price store used by the price model.

The store is ``data/raw/mandi_prices.csv.gz``: one row per market, crop and day, in INR/kg.

Sources (all originate from AGMARKNET, Ministry of Agriculture & Farmers Welfare, Government
of India, published on data.gov.in under the Government Open Data License - India):

* files: any CSV or Parquet export with state / market / commodity / date / price columns
    python -m scripts.import_mandi_prices --files a.parquet b.csv
* data.gov.in API: needs a free key from https://data.gov.in (set DATA_GOV_IN_API_KEY)
    python -m scripts.import_mandi_prices --api --days 7
"""

from __future__ import annotations

import argparse
from datetime import date, timedelta
import logging
import os
from pathlib import Path
import re
import time
from typing import Iterable

import pandas as pd
import requests

from ml.config import ACTIVE_TRAINABLE_CROPS, AGMARKNET_CROP_MAP, DATA_RAW_DIR, MARKET_ALIASES

logger = logging.getLogger("krishilink.mandi_import")

STORE_PATH = DATA_RAW_DIR / "mandi_prices.csv.gz"
STORE_COLUMNS = ["date", "market", "crop_id", "min_inr_per_kg", "max_inr_per_kg", "modal_inr_per_kg"]
API_URL = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24"
API_PAGE_SIZE = 1000

_COLUMN_ALIASES = {
    "date": ("arrival_date", "date", "reported_date"),
    "state": ("state", "state_name"),
    "market": ("market", "market_name"),
    "commodity": ("commodity", "crop", "cmdt_name"),
    "min": ("min_price", "min_x0020_price"),
    "max": ("max_price", "max_x0020_price"),
    "modal": ("modal_price", "modal_x0020_price"),
}


def normalise_market(name: object) -> str | None:
    key = re.sub(r"\bapmc\b", "", str(name).lower())
    return MARKET_ALIASES.get(re.sub(r"\s+", " ", key).strip())


def normalise_rows(raw: pd.DataFrame) -> pd.DataFrame:
    """Turn any Agmarknet-style table (INR per quintal) into store rows (INR per kg)."""
    lookup = {re.sub(r"[\s]+", "_", str(c).strip().lower()): c for c in raw.columns}
    cols: dict[str, str] = {}
    for target, names in _COLUMN_ALIASES.items():
        found = next((lookup[n] for n in names if n in lookup), None)
        if found is None:
            raise ValueError(f"Price table has no '{target}' column. Columns found: {list(raw.columns)}")
        cols[target] = found

    df = raw[raw[cols["state"]].astype(str).str.strip().str.lower() == "karnataka"]
    dates = df[cols["date"]]
    if not pd.api.types.is_datetime64_any_dtype(dates):
        text = dates.astype(str).str.strip()
        iso = text.str.match(r"\d{4}-\d{2}-\d{2}")
        dates = pd.to_datetime(text.where(iso), format="ISO8601", errors="coerce").fillna(
            pd.to_datetime(text.where(~iso), dayfirst=True, errors="coerce")
        )
    out = pd.DataFrame(
        {
            "date": pd.to_datetime(dates).astype("datetime64[ns]"),
            "market": df[cols["market"]].map(normalise_market),
            "crop_id": df[cols["commodity"]].astype(str).str.strip().str.lower().map(AGMARKNET_CROP_MAP),
            "min_inr_per_kg": pd.to_numeric(df[cols["min"]], errors="coerce").astype(float) / 100.0,
            "max_inr_per_kg": pd.to_numeric(df[cols["max"]], errors="coerce").astype(float) / 100.0,
            "modal_inr_per_kg": pd.to_numeric(df[cols["modal"]], errors="coerce").astype(float) / 100.0,
        }
    )
    out = out.dropna(subset=["date", "market", "crop_id", "modal_inr_per_kg"])
    out = out[out["crop_id"].isin(ACTIVE_TRAINABLE_CROPS) & (out["modal_inr_per_kg"] > 0)]
    # Several varieties and grades are reported per day; the median is one stable daily price.
    return out.groupby(["date", "market", "crop_id"], as_index=False).median(numeric_only=True)


def read_file(path: Path) -> pd.DataFrame:
    if path.suffix == ".parquet":
        return pd.read_parquet(path)
    return pd.read_csv(path)


def fetch_from_api(days: Iterable[date], api_key: str) -> pd.DataFrame:
    """Download Karnataka rows for the given days from the official data.gov.in API."""
    frames: list[pd.DataFrame] = []
    for day in days:
        offset = 0
        while True:
            resp = requests.get(
                API_URL,
                params={
                    "api-key": api_key,
                    "format": "json",
                    "limit": API_PAGE_SIZE,
                    "offset": offset,
                    "filters[State]": "Karnataka",
                    "filters[Arrival_Date]": day.strftime("%d/%m/%Y"),
                },
                timeout=30,
            )
            if resp.status_code != 200:
                # Never echo the URL: it contains the API key.
                raise RuntimeError(f"data.gov.in returned HTTP {resp.status_code} for {day}")
            records = resp.json().get("records", [])
            if records:
                frames.append(pd.DataFrame(records))
            if len(records) < API_PAGE_SIZE:
                break
            offset += API_PAGE_SIZE
            time.sleep(0.3)
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


def merge_into_store(new_rows: list[pd.DataFrame], store_path: Path = STORE_PATH) -> pd.DataFrame:
    """
    Merge rows into the store. When a day is present twice, the later source wins.

    A live store also picks up anything newer in the committed store.
    """
    parts = [pd.read_csv(p, parse_dates=["date"]) for p in dict.fromkeys((STORE_PATH, store_path)) if p.exists()]
    parts.extend(new_rows)
    merged = pd.concat(parts, ignore_index=True)
    merged = merged.drop_duplicates(["date", "market", "crop_id"], keep="last")
    merged = merged[merged["date"] <= pd.Timestamp(date.today())]
    merged = merged[STORE_COLUMNS].sort_values(["crop_id", "market", "date"]).reset_index(drop=True)
    price_cols = STORE_COLUMNS[3:]
    merged[price_cols] = merged[price_cols].round(2)
    merged.to_csv(
        store_path, index=False, date_format="%Y-%m-%d", compression={"method": "gzip", "mtime": 0}
    )
    return merged


def update_from_api(days_back: int = 7, store_path: Path = STORE_PATH) -> int | None:
    """Refresh the last few days. Returns rows fetched, or None when no API key is configured."""
    api_key = os.getenv("DATA_GOV_IN_API_KEY")
    if not api_key:
        return None
    today = date.today()
    raw = fetch_from_api((today - timedelta(days=i) for i in range(days_back)), api_key)
    if raw.empty:
        return 0
    rows = normalise_rows(raw)
    merge_into_store([rows], store_path)
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--files", nargs="*", type=Path, default=[], help="CSV or Parquet exports, oldest source first")
    parser.add_argument("--api", action="store_true", help="Fetch recent days from data.gov.in")
    parser.add_argument("--days", type=int, default=7, help="Days to look back with --api")
    args = parser.parse_args()
    if not args.files and not args.api:
        parser.error("Give --files, --api, or both")

    if args.files:
        store = merge_into_store([normalise_rows(read_file(p)) for p in args.files])
        print(f"Store now has {len(store)} rows")
    if args.api:
        count = update_from_api(args.days)
        if count is None:
            raise SystemExit("Set DATA_GOV_IN_API_KEY first (free key from https://data.gov.in)")
        print(f"Fetched {count} rows from data.gov.in")

    store = pd.read_csv(STORE_PATH, parse_dates=["date"])
    print(store.groupby("crop_id")["date"].agg(["min", "max", "size"]).to_string())


if __name__ == "__main__":
    main()

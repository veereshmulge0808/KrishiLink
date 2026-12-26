"""Step 1: Data ingestion, unit standardisation, cleaning, and quality logging."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
import logging
from pathlib import Path
from typing import Dict

import numpy as np
import pandas as pd

from ml.config import (
    ACTIVE_TRAINABLE_CROPS,
    CROPS,
    DATA_PROCESSED_DIR,
    DATA_RAW_DIR,
    HUBS,
    MIN_ORDER_DAYS_FOR_ML,
    REFERENCE_MARKET,
    backend_hub_to_hub_id,
    backend_slug_to_crop_id,
    current_source,
)

logger = logging.getLogger("krishilink.ingest")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


@dataclass
class IngestBundle:
    market_prices: pd.DataFrame
    weather: pd.DataFrame
    holidays: pd.DataFrame
    orders: pd.DataFrame
    orders_source: str = "simulated"  # "app_database" once real orders are used
    quality_report: Dict[str, Dict[str, int]] = field(default_factory=dict)


def ingest_market_prices(
    csv_path: Path | None = None,
    as_of_date: date | None = None,
) -> tuple[pd.DataFrame, Dict[str, int]]:
    """
    Load real mandi prices: one row per (crop_id, market, date) in INR/kg.

    Days without a report stay absent. They are never filled here, so the age of the
    newest real price is always known downstream.
    """
    path = csv_path or current_source("mandi_prices.csv.gz")
    df = pd.read_csv(path)
    stats: Dict[str, int] = {"raw_rows": len(df)}

    required = {"date", "market", "crop_id", "modal_inr_per_kg"}
    missing_cols = required - set(df.columns)
    if missing_cols:
        raise ValueError(f"Price store is missing columns: {sorted(missing_cols)}")

    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    stats["dropped_bad_dates"] = int(df["date"].isna().sum())
    df = df.dropna(subset=["date"])

    future = df["date"] > pd.Timestamp(as_of_date or date.today())
    stats["dropped_future_rows"] = int(future.sum())
    df = df[~future]

    known = df["crop_id"].isin(ACTIVE_TRAINABLE_CROPS)
    stats["dropped_inactive_crops"] = int((~known).sum())
    df = df[known].copy()

    for col in ("min_inr_per_kg", "max_inr_per_kg", "modal_inr_per_kg"):
        df[col] = pd.to_numeric(df[col], errors="coerce") if col in df.columns else np.nan
    lower = df["crop_id"].map(lambda c: CROPS[c].min_plausible_inr_kg)
    upper = df["crop_id"].map(lambda c: CROPS[c].max_plausible_inr_kg)
    plausible = df["modal_inr_per_kg"].between(lower, upper)
    stats["dropped_implausible_prices"] = int((~plausible).sum())
    df = df[plausible].drop_duplicates(["crop_id", "market", "date"], keep="last")
    df = df.sort_values(["crop_id", "market", "date"]).reset_index(drop=True)

    # Unit slips (a price typed 10x too high or low) stand out against the recent median.
    # The window only looks back, so later data can never change an earlier decision.
    recent = df.groupby(["crop_id", "market"])["modal_inr_per_kg"].transform(
        lambda s: s.rolling(15, min_periods=3).median()
    )
    ratio = df["modal_inr_per_kg"] / recent
    slip = (ratio > 4.0) | (ratio < 0.25)
    stats["dropped_unit_slips"] = int(slip.sum())
    df = df[~slip].reset_index(drop=True)

    stats["clean_rows"] = len(df)
    logger.info("Market prices ingested: %s", stats)
    return df[["crop_id", "market", "date", "min_inr_per_kg", "max_inr_per_kg", "modal_inr_per_kg"]], stats


def ingest_weather(csv_path: Path | None = None) -> tuple[pd.DataFrame, Dict[str, int]]:
    """Load daily weather history and forecast."""
    path = csv_path or current_source("weather_daily.csv")
    df = pd.read_csv(path)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df = df.dropna(subset=["date"]).copy()
    for col in ("rainfall_mm", "temp_min_c", "temp_max_c", "temp_mean_c"):
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.drop_duplicates(subset=["date"], keep="last").sort_values("date").reset_index(drop=True)
    stats = {"clean_rows": len(df)}
    logger.info("Weather ingested: %s", stats)
    return df, stats


def ingest_holidays(csv_path: Path | None = None) -> tuple[pd.DataFrame, Dict[str, int]]:
    """Load Karnataka holiday & festival reference table."""
    path = csv_path or (DATA_RAW_DIR / "holidays.csv")
    if not path.exists():
        return pd.DataFrame(columns=["date", "name", "is_festival", "demand_flag"]), {"clean_rows": 0}
    df = pd.read_csv(path)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df = df.dropna(subset=["date"]).drop_duplicates(subset=["date"], keep="last")
    df["is_festival"] = df["is_festival"].fillna(0).astype(int)
    df["demand_flag"] = df["demand_flag"].fillna(0).astype(int)
    stats = {"clean_rows": len(df)}
    logger.info("Holidays ingested: %s", stats)
    return df, stats


def _read_app_orders(db_url: str) -> pd.DataFrame:
    """Real orders from the app database, keyed by the ML hub and crop ids."""
    from sqlalchemy import create_engine, text

    query = text(
        """
        SELECT h.name AS hub_name, c.slug AS crop_slug, o.delivery_date,
               SUM(i.qty_kg) AS requested_kg, SUM(COALESCE(i.confirmed_kg, 0)) AS confirmed_kg
        FROM order_items i
        JOIN orders o ON o.id = i.order_id
        JOIN hubs h ON h.id = o.delivery_hub_id
        JOIN crops c ON c.id = i.crop_id
        WHERE o.status <> 'CANCELLED'
        GROUP BY h.name, c.slug, o.delivery_date
        """
    )
    engine = create_engine(db_url)
    try:
        with engine.connect() as conn:
            df = pd.DataFrame(conn.execute(query).mappings().all())
    finally:
        engine.dispose()
    if df.empty:
        return pd.DataFrame(columns=["hub_id", "crop_id", "delivery_date", "requested_kg", "confirmed_kg"])
    df["hub_id"] = df["hub_name"].map(backend_hub_to_hub_id)
    df["crop_id"] = df["crop_slug"].map(backend_slug_to_crop_id)
    df["delivery_date"] = pd.to_datetime(df["delivery_date"])
    df = df.dropna(subset=["hub_id"])

    # A day on which a hub ordered none of a crop it normally buys is a real zero.
    days = pd.date_range(df["delivery_date"].min(), df["delivery_date"].max(), freq="D")
    pairs = df[["hub_id", "crop_id"]].drop_duplicates()
    grid = pairs.merge(pd.DataFrame({"delivery_date": days}), how="cross")
    values = df.groupby(["hub_id", "crop_id", "delivery_date"], as_index=False)[["requested_kg", "confirmed_kg"]].sum()
    return grid.merge(values, how="left").fillna({"requested_kg": 0.0, "confirmed_kg": 0.0})


def ingest_orders(
    csv_path: Path | None = None,
    db_url: str | None = None,
    as_of_date: date | None = None,
) -> tuple[pd.DataFrame, Dict[str, int], str]:
    """
    Load daily requested kg per hub and crop.

    App orders are used as soon as they cover enough days to learn from. Until then the
    simulated file is used and reported as such.
    """
    source = "simulated"
    df = pd.DataFrame()
    if db_url:
        app_orders = _read_app_orders(db_url)
        if as_of_date is not None:
            app_orders = app_orders[app_orders["delivery_date"] <= pd.Timestamp(as_of_date)]
        # Only days with a real order count, not the zeros filled in between them
        real = (app_orders["requested_kg"] > 0) & app_orders["crop_id"].isin(ACTIVE_TRAINABLE_CROPS)
        order_days = app_orders.loc[real, "delivery_date"].nunique()
        if order_days >= MIN_ORDER_DAYS_FOR_ML:
            df, source = app_orders, "app_database"
        else:
            logger.info(
                "App database has %d order days (needs %d); using simulated orders",
                order_days,
                MIN_ORDER_DAYS_FOR_ML,
            )
    if source == "simulated":
        df = pd.read_csv(csv_path or (DATA_RAW_DIR / "orders_daily.csv"))

    stats: Dict[str, int] = {"raw_rows": len(df)}
    df["delivery_date"] = pd.to_datetime(df["delivery_date"], errors="coerce")
    df = df.dropna(subset=["delivery_date"]).copy()

    # Reject unknown hub IDs and inactive crops
    valid_hubs = set(HUBS.keys())
    unknown_hubs = int((~df["hub_id"].isin(valid_hubs)).sum())
    df = df[df["hub_id"].isin(valid_hubs) & df["crop_id"].isin(ACTIVE_TRAINABLE_CROPS)].copy()
    stats["dropped_unknown_hub_or_inactive_crop"] = unknown_hubs

    # Enforce cutoff: exclude future deliveries beyond as_of_date when loading historical training data
    if as_of_date is not None:
        df = df[df["delivery_date"] <= pd.Timestamp(as_of_date)].copy()

    df["requested_kg"] = pd.to_numeric(df["requested_kg"], errors="coerce")
    df["confirmed_kg"] = pd.to_numeric(df.get("confirmed_kg", np.nan), errors="coerce")
    df = df[df["requested_kg"] >= 0].copy()

    df = (
        df.groupby(["hub_id", "crop_id", "delivery_date"], as_index=False)
        .agg(requested_kg=("requested_kg", "sum"), confirmed_kg=("confirmed_kg", "sum"))
        .sort_values(["hub_id", "crop_id", "delivery_date"])
        .reset_index(drop=True)
    )
    stats["clean_rows"] = len(df)
    logger.info("Orders ingested (%s): %s", source, stats)
    return df, stats, source


def run_ingest(
    as_of_date: date | None = None,
    db_url: str | None = None,
    save_processed: bool = True,
) -> IngestBundle:
    """Run all ingestion steps and optionally persist cleaned CSVs."""
    prices, p_stats = ingest_market_prices(as_of_date=as_of_date)
    weather, w_stats = ingest_weather()
    holidays, h_stats = ingest_holidays()
    orders, o_stats, orders_source = ingest_orders(db_url=db_url, as_of_date=as_of_date)

    if save_processed:
        reference = prices[prices["market"] == prices["crop_id"].map(REFERENCE_MARKET)]
        reference.to_csv(DATA_PROCESSED_DIR / "market_prices_clean.csv", index=False)
        weather.to_csv(DATA_PROCESSED_DIR / "weather_clean.csv", index=False)
        holidays.to_csv(DATA_PROCESSED_DIR / "holidays_clean.csv", index=False)
        orders.to_csv(DATA_PROCESSED_DIR / "orders_clean.csv", index=False)

    return IngestBundle(
        market_prices=prices,
        weather=weather,
        holidays=holidays,
        orders=orders,
        orders_source=orders_source,
        quality_report={
            "market_prices": p_stats,
            "weather": w_stats,
            "holidays": h_stats,
            "orders": o_stats,
        },
    )


if __name__ == "__main__":
    run_ingest()

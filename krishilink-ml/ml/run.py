"""CLI entry point for the KrishiLink ML pipelines (--daily and --weekly)."""

from __future__ import annotations

import argparse
from datetime import date, timedelta
import hashlib
import logging
from typing import Any, Dict

from ml.config import current_source
from ml.step1_ingest import run_ingest
from ml.step3_price_model import PRICE_ARTIFACT_PATH, predict_price_bands, train_price_model
from ml.step4_demand_model import DEMAND_ARTIFACT_PATH, predict_demand_and_curves, train_demand_model
from ml.step4b_eta_model import train_eta_model
from ml.step5_publish import publish_to_database, publish_to_json

logger = logging.getLogger("krishilink.run")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


def refresh_prices(days_back: int = 7) -> str:
    """Pull the newest mandi prices and say how it went. A failure never stops the forecast."""
    from ml.config import DATA_LIVE_DIR
    from scripts.import_mandi_prices import STORE_PATH, update_from_api

    try:
        count = update_from_api(days_back, store_path=DATA_LIVE_DIR / STORE_PATH.name)
        return "no DATA_GOV_IN_API_KEY set" if count is None else f"{count} rows fetched"
    except Exception as exc:  # network or upstream trouble
        logger.warning("Price refresh failed: %s", exc)
        return f"failed: {type(exc).__name__}"


def price_data_version() -> str:
    """Changes whenever the stored mandi prices do. The same prices always give the same file."""
    return hashlib.sha256(current_source("mandi_prices.csv.gz").read_bytes()).hexdigest()[:16]


def refresh_sources() -> Dict[str, str]:
    """Pull the newest real prices and weather. A failed source never stops the forecast."""
    from ml.config import DATA_LIVE_DIR
    from scripts.fetch_weather import WEATHER_PATH, fetch_weather

    status: Dict[str, str] = {"prices": refresh_prices()}
    try:
        status["weather"] = f"updated to {fetch_weather(DATA_LIVE_DIR / WEATHER_PATH.name)['date'].max()}"
    except Exception as exc:
        status["weather"] = f"failed: {type(exc).__name__}"
        logger.warning("Weather refresh failed: %s", exc)
    return status


def run_weekly(db_url: str | None = None) -> Dict[str, Any]:
    """Sunday 11 PM job: retrain every model and re-check that each beats its baseline."""
    # Orders for later days are still coming in and would look like a fall in demand
    bundle = run_ingest(as_of_date=date.today(), db_url=db_url, save_processed=True)
    price = train_price_model(bundle.market_prices, bundle.holidays)
    demand = train_demand_model(
        bundle.orders, bundle.weather, bundle.holidays, bundle.market_prices, bundle.orders_source
    )
    eta = train_eta_model()
    result = {
        name: {"version": art["model_version"], "metrics": art["metrics"]}
        for name, art in (("price", price), ("demand", demand), ("eta", eta))
    }
    logger.info("Weekly retrain complete: %s", {k: v["version"] for k, v in result.items()})
    return result


def run_daily(
    delivery_date: date | None = None, db_url: str | None = None, refresh: bool = False
) -> Dict[str, Any]:
    """Daily 6 PM job: publish next-day price bands, demand forecasts and hub curves."""
    import joblib

    target_date = delivery_date or (date.today() + timedelta(days=1))
    as_of = target_date - timedelta(days=1)
    sources = refresh_sources() if refresh else {}
    price_data = price_data_version()

    bundle = run_ingest(as_of_date=as_of, db_url=db_url, save_processed=True)
    if not PRICE_ARTIFACT_PATH.exists():
        train_price_model(bundle.market_prices, bundle.holidays)
    if not DEMAND_ARTIFACT_PATH.exists():
        train_demand_model(
            bundle.orders, bundle.weather, bundle.holidays, bundle.market_prices, bundle.orders_source
        )
    price_art, demand_art = joblib.load(PRICE_ARTIFACT_PATH), joblib.load(DEMAND_ARTIFACT_PATH)

    price_bands = predict_price_bands(bundle.market_prices, bundle.holidays, target_date, price_art)
    demand_forecasts, demand_curves = predict_demand_and_curves(
        bundle.orders, bundle.weather, bundle.holidays, bundle.market_prices, target_date, demand_art
    )
    latest_price = bundle.market_prices.groupby("crop_id")["date"].max()
    meta = {
        "as_of_date": as_of.isoformat(),
        "sources": sources,
        "price_data": price_data,
        "latest_price_date": {str(k): str(v.date()) for k, v in latest_price.items()},
        "orders_source": demand_art["orders_source"],
        "metrics": {"price": price_art["metrics"], "demand": demand_art["metrics"]},
        "quality_report": bundle.quality_report,
    }
    out_dir = publish_to_json(target_date, price_bands, demand_forecasts, demand_curves, meta)
    if db_url:
        publish_to_database(db_url, target_date, price_bands, demand_forecasts)

    return {
        "delivery_date": target_date.isoformat(),
        "published_dir": out_dir.name,
        "price_bands": len(price_bands),
        "demand_forecasts": len(demand_forecasts),
        "demand_curve_points": len(demand_curves),
        "sources": sources,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="KrishiLink ML Pipeline Runner")
    parser.add_argument("--weekly", action="store_true", help="Retrain price, demand and ETA models")
    parser.add_argument("--daily", action="store_true", help="Refresh sources and publish tomorrow's forecasts")
    parser.add_argument("--offline", action="store_true", help="With --daily: skip downloading prices and weather")
    parser.add_argument("--date", type=str, default=None, help="Delivery date YYYY-MM-DD (default: tomorrow)")
    parser.add_argument("--db-url", type=str, default=None, help="App database URL (reads orders, writes forecasts)")
    args = parser.parse_args()
    if not args.weekly and not args.daily:
        parser.error("Specify at least one of --weekly or --daily")

    if args.weekly:
        run_weekly(db_url=args.db_url)
    if args.daily:
        target = date.fromisoformat(args.date) if args.date else None
        print(f"Daily publish succeeded: {run_daily(target, args.db_url, refresh=not args.offline)}")


if __name__ == "__main__":
    main()

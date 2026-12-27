"""Step 5: Publish validated ML outputs as JSON snapshots and into the app database."""

from __future__ import annotations

from datetime import date, datetime, timezone
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from ml.config import ARTIFACTS_DIR, backend_hub_to_hub_id, backend_slug_to_crop_id
from ml.schemas import DemandCurvePoint, DemandForecastRecord, PriceBandRecord

logger = logging.getLogger("krishilink.publish")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

PUBLISHED_DIR = ARTIFACTS_DIR / "published"
PUBLISHED_DIR.mkdir(parents=True, exist_ok=True)


def _dump_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # Swapped in when complete: the app may be reading while a new forecast is published
    draft = path.with_suffix(".tmp")
    with draft.open("w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, default=str)
    draft.replace(path)


def publish_to_json(
    delivery_date: date,
    price_bands: List[PriceBandRecord],
    demand_forecasts: List[DemandForecastRecord],
    demand_curves: List[DemandCurvePoint],
    run_meta: Optional[Dict[str, Any]] = None,
) -> Path:
    """Write validated JSON snapshots for a delivery date and update `latest/`."""
    # Re-validate via Pydantic serialization
    price_payload = [r.model_dump(mode="json") for r in price_bands]
    demand_payload = [r.model_dump(mode="json") for r in demand_forecasts]
    curve_payload = [r.model_dump(mode="json") for r in demand_curves]

    summary = {
        "delivery_date": delivery_date.isoformat(),
        "published_at": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "price_bands": len(price_payload),
            "demand_forecasts": len(demand_payload),
            "demand_curve_points": len(curve_payload),
        },
        "meta": run_meta or {},
    }

    for folder in (PUBLISHED_DIR / delivery_date.isoformat(), PUBLISHED_DIR / "latest"):
        _dump_json(folder / "price_bands.json", price_payload)
        _dump_json(folder / "demand_forecasts.json", demand_payload)
        _dump_json(folder / "demand_curves.json", curve_payload)
        _dump_json(folder / "run_summary.json", summary)

    logger.info("Published JSON snapshots to %s", PUBLISHED_DIR / delivery_date.isoformat())
    return PUBLISHED_DIR / delivery_date.isoformat()


def publish_to_database(
    db_url: str,
    delivery_date: date,
    price_bands: List[PriceBandRecord],
    demand_forecasts: List[DemandForecastRecord],
) -> Dict[str, int]:
    """
    Replace the delivery date's rows in the app's ``price_forecasts`` and ``demand_forecasts``.

    Crops and hubs the app does not have are skipped. Works on SQLite and PostgreSQL.
    """
    from sqlalchemy import MetaData, Table, create_engine, delete, insert, select

    engine = create_engine(db_url)
    try:
        meta = MetaData()
        crops, hubs, price_table, demand_table = (
            Table(name, meta, autoload_with=engine)
            for name in ("crops", "hubs", "price_forecasts", "demand_forecasts")
        )
        now = datetime.now(timezone.utc)
        with engine.begin() as conn:
            crop_ids = {backend_slug_to_crop_id(slug): id_ for id_, slug in conn.execute(select(crops.c.id, crops.c.slug))}
            hub_ids: Dict[str, Any] = {}
            for id_, name in conn.execute(select(hubs.c.id, hubs.c.name)):
                hub_ids.setdefault(str(backend_hub_to_hub_id(name)), id_)

            price_rows = [
                {
                    "date": delivery_date, "crop_id": crop_ids[r.crop_id], "market": "Bengaluru",
                    "p10": r.p10, "p50": r.p50, "p90": r.p90, "model_version": r.model_version, "created_at": now,
                }
                for r in price_bands
                if r.hub_id == "hub_blr_main" and r.crop_id in crop_ids
            ]
            demand_rows = [
                {
                    "date": delivery_date, "hub_id": hub_ids[r.hub_id], "crop_id": crop_ids[r.crop_id],
                    "q10": r.q10_kg, "q50": r.q50_kg, "q90": r.q90_kg, "model_version": r.model_version, "created_at": now,
                }
                for r in demand_forecasts
                if r.hub_id in hub_ids and r.crop_id in crop_ids and not r.is_cold_start
            ]
            for table, rows in ((price_table, price_rows), (demand_table, demand_rows)):
                conn.execute(delete(table).where(table.c.date == delivery_date))
                if rows:
                    conn.execute(insert(table), rows)
    finally:
        engine.dispose()
    logger.info("Stored %d price and %d demand forecasts in the app database", len(price_rows), len(demand_rows))
    return {"price_forecasts": len(price_rows), "demand_forecasts": len(demand_rows)}

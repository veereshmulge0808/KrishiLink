"""Internal FastAPI service with KrishiLink ML predictions. The backend is its only client."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
import json
import logging
import os
import threading
import time
from typing import Any, Dict, Optional

from fastapi import FastAPI, HTTPException, Query
import joblib
import pandas as pd
from pydantic import BaseModel, Field

from integration.ml_client import MLClient
from ml.config import current_source
from ml.run import price_data_version, refresh_prices, run_daily, run_weekly
from ml.step1_ingest import ingest_orders
from ml.step3_price_model import PRICE_ARTIFACT_PATH
from ml.step4_demand_model import DEMAND_ARTIFACT_PATH
from ml.step4b_eta_model import (
    ARTIFACT_PATH as ETA_ARTIFACT_PATH,
    PUBLISHED_PROFILE_PATH as ETA_PROFILE_PATH,
    predict_eta,
    predict_eta_batch,
)
from ml.step5_publish import PUBLISHED_DIR
from routing.vrptw_solver import road_line, solve_vrptw

logger = logging.getLogger("krishilink.ml_api")
AUTO_PUBLISH = os.getenv("ML_AUTO_PUBLISH", "true").lower() in ("1", "true", "yes")
AUTO_PUBLISH_CHECK_SECONDS = 900
PRICE_CHECK_SECONDS = 3600
RETRAIN_AFTER_DAYS = 7
_publish_lock = threading.Lock()
_prices_checked_at = float("-inf")


def publish_if_missing(target: date) -> bool:
    """Publish the forecasts for a day unless they already exist. Returns True when it published."""
    with _publish_lock:
        if (PUBLISHED_DIR / target.isoformat() / "run_summary.json").exists():
            return False
        run_daily(delivery_date=target, db_url=os.getenv("ML_DATABASE_URL"), refresh=True)
        return True


def publish_newer_prices(target: date) -> bool:
    """Publish a day's forecasts again if mandi prices arrived after they were made.

    The first forecast is made just after midnight and the markets report during the day, so new
    prices are looked for every hour. Prices added from a file count too. Returns True when it published.
    """
    global _prices_checked_at
    with _publish_lock:
        if time.monotonic() - _prices_checked_at >= PRICE_CHECK_SECONDS:
            _prices_checked_at = time.monotonic()
            refresh_prices(days_back=2)
        summary = json.loads((PUBLISHED_DIR / target.isoformat() / "run_summary.json").read_text(encoding="utf-8"))
        if summary["meta"].get("price_data") == price_data_version():
            return False
        run_daily(delivery_date=target, db_url=os.getenv("ML_DATABASE_URL"))
        return True


def _has_new_orders(today: date) -> bool:
    """True when the app holds enough real orders to learn from and the demand model has not seen them all."""
    db_url = os.getenv("ML_DATABASE_URL")
    if not db_url or not DEMAND_ARTIFACT_PATH.exists():
        return False
    orders, _, source = ingest_orders(db_url=db_url, as_of_date=today)
    if source == "simulated":
        return False
    model = joblib.load(DEMAND_ARTIFACT_PATH)
    return model["orders_source"] != source or str(orders["delivery_date"].max().date()) > model.get("trained_through", "")


def retrain_if_due(now: datetime | None = None) -> bool:
    """Train again once a week, but only on something new: newer real prices, or newer orders from the app.

    Returns True when it trained.
    Training scores every model on later data than it learnt from, and keeps the simple rule
    wherever the model does not beat it.
    """
    if not PRICE_ARTIFACT_PATH.exists():
        return False
    model = joblib.load(PRICE_ARTIFACT_PATH)
    now = now or datetime.now(timezone.utc)
    if now - datetime.fromisoformat(model["trained_at"]) < timedelta(days=RETRAIN_AFTER_DAYS):
        return False
    newest = pd.read_csv(current_source("mandi_prices.csv.gz"), usecols=["date"])["date"].max()
    if str(newest)[:10] <= model["trained_through"] and not _has_new_orders(now.astimezone().date()):
        return False
    with _publish_lock:
        run_weekly(db_url=os.getenv("ML_DATABASE_URL"))
    return True


def _keep_published(stop: threading.Event) -> None:
    while not stop.is_set():
        try:
            tomorrow = date.today() + timedelta(days=1)
            if publish_if_missing(tomorrow):
                retrain_if_due()  # once a day, after the newest prices were fetched
            else:
                publish_newer_prices(tomorrow)
        except Exception:
            logger.exception("Automatic forecast publish or training failed; will retry")
        stop.wait(AUTO_PUBLISH_CHECK_SECONDS)


@asynccontextmanager
async def lifespan(_: FastAPI):
    stop = threading.Event()
    if AUTO_PUBLISH:
        threading.Thread(target=_keep_published, args=(stop,), daemon=True, name="auto-publish").start()
    yield
    stop.set()


# Only the backend calls this service, so it sends no cross-origin (browser) headers.
app = FastAPI(title="KrishiLink ML service", version="0.2.0", lifespan=lifespan)

client = MLClient()


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/v1/pricing/bands")
def get_pricing_bands(
    delivery_date: Optional[date] = Query(default=None, alias="date"),
    hub_id: Optional[str] = Query(default="hub_blr_main"),
) -> Dict[str, Any]:
    target = delivery_date or (date.today() + timedelta(days=1))
    return client.get_price_bands(target, hub_id=hub_id)


@app.get("/api/v1/demand/dashboard")
def get_demand_dashboard(
    delivery_date: Optional[date] = Query(default=None, alias="date"),
    hub_id: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    target = delivery_date or (date.today() + timedelta(days=1))
    data = client.get_demand_dashboard(target, hub_id=hub_id)

    # Attach latest model metrics (coverage & WAPE) for the KPI cards
    metrics = {}
    summary_path = PUBLISHED_DIR / "latest" / "run_summary.json"
    if summary_path.exists():
        with summary_path.open("r", encoding="utf-8") as f:
            metrics = json.load(f)
    data["summary"] = metrics
    return data


@app.post("/api/v1/ml/refresh")
def trigger_daily_refresh(
    delivery_date: Optional[date] = Query(default=None, alias="date"),
) -> Dict[str, Any]:
    """Fetch the newest sources and publish again for the delivery date."""
    target = delivery_date or (date.today() + timedelta(days=1))
    with _publish_lock:
        return run_daily(delivery_date=target, db_url=os.getenv("ML_DATABASE_URL"), refresh=True)


class ETARequest(BaseModel):
    osrm_base_minutes: float = Field(..., gt=0)
    distance_km: float = Field(..., gt=0)
    zone_id: str = "bengaluru_central"
    hour: int = Field(..., ge=0, le=23)
    day_of_week: int = Field(1, ge=0, le=6)
    route_kind: str = "delivery"
    rainfall_mm: float = Field(0.0, ge=0)


class ETAMatrixRequest(BaseModel):
    legs: list[ETARequest] = Field(max_length=2500)


_ETA_ARTIFACT_CACHE = None
_ETA_ARTIFACT_MTIME = None


def _get_eta_artifact():
    """Load the model once, and again when the weekly job has replaced the file."""
    global _ETA_ARTIFACT_CACHE, _ETA_ARTIFACT_MTIME
    if ETA_ARTIFACT_PATH.exists() and ETA_ARTIFACT_PATH.stat().st_mtime != _ETA_ARTIFACT_MTIME:
        _ETA_ARTIFACT_CACHE = joblib.load(ETA_ARTIFACT_PATH)
        _ETA_ARTIFACT_MTIME = ETA_ARTIFACT_PATH.stat().st_mtime
    return _ETA_ARTIFACT_CACHE


@app.post("/api/v1/ml/eta/predict")
def api_predict_eta(req: ETARequest):
    """Single-leg ETA prediction for live Buyer/Farmer tracking."""
    artifact = _get_eta_artifact()
    if artifact is None:
        raise HTTPException(503, "ETA model not trained yet. Run: python -m ml.step4b_eta_model")
    return predict_eta(
        osrm_base_minutes=req.osrm_base_minutes,
        distance_km=req.distance_km,
        zone_id=req.zone_id,
        hour=req.hour,
        day_of_week=req.day_of_week,
        route_kind=req.route_kind,
        rainfall_mm=req.rainfall_mm,
        artifact=artifact,
    )


@app.post("/api/v1/ml/eta/matrix")
def api_predict_eta_matrix(req: ETAMatrixRequest):
    """Batch ETA predictions for OR-Tools VRPTW routing matrices."""
    artifact = _get_eta_artifact()
    if artifact is None:
        raise HTTPException(503, "ETA model not trained yet")
    results = predict_eta_batch([leg.model_dump() for leg in req.legs], artifact)
    return {"count": len(results), "legs": results}


@app.get("/api/v1/ml/eta/profile")
def api_eta_profile():
    """Published Bengaluru zone x hour traffic multipliers (dry vs rain)."""
    if not ETA_PROFILE_PATH.exists():
        raise HTTPException(404, "ETA profile not found")
    return json.loads(ETA_PROFILE_PATH.read_text())

class LocationNode(BaseModel):
    id: str
    name: str | None = None
    lat: float
    lon: float


class RouteStopInput(LocationNode):
    demand_kg: float = Field(..., ge=0)
    window_start: str = "07:00"
    window_end: str = "09:00"
    service_minutes: int = 10


class VehicleInput(BaseModel):
    id: str
    capacity_kg: float = Field(1000.0, gt=0)


class OptimizeRouteRequest(BaseModel):
    hub: LocationNode
    stops: list[RouteStopInput] = Field(max_length=60)
    vehicles: list[VehicleInput] = Field(max_length=20)
    route_kind: str = "delivery"
    departure_time: str = "06:30"
    zone_id: str = "bengaluru_central"
    day_of_week: int = Field(2, ge=0, le=6)
    rainfall_mm: float = Field(0.0, ge=0)
    use_p90_buffer: bool = True


@app.post("/api/v1/routing/optimize")
def api_optimize_routes(req: OptimizeRouteRequest):
    """Solve VRPTW using OSRM road distances + live ML ETA model + Google OR-Tools."""
    return solve_vrptw(
        hub=req.hub.model_dump(),
        stops=[s.model_dump() for s in req.stops],
        vehicles=[v.model_dump() for v in req.vehicles],
        route_kind=req.route_kind,
        departure_time=req.departure_time,
        zone_id=req.zone_id,
        day_of_week=req.day_of_week,
        rainfall_mm=req.rainfall_mm,
        use_p90_buffer=req.use_p90_buffer,
    )


class RoadLineRequest(BaseModel):
    points: list[tuple[float, float]] = Field(..., min_length=2, max_length=60, description="(lat, lon) in driving order")


@app.post("/api/v1/routing/line")
def api_road_line(req: RoadLineRequest):
    """The road through the points, for the live map. 503 when the road service does not answer."""
    road = road_line(req.points, timeout=5)
    if road is None:
        raise HTTPException(503, "The road service did not answer")
    return road

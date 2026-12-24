"""Business rules an administrator can change without a deployment."""
import re
from datetime import time
from typing import Any

from sqlalchemy.orm import Session

from app.config import settings
from app.core.exceptions import BusinessRuleException
from app.models.platform import Setting

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_UPI = re.compile(r"^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,31}$")
# Number settings and the range each one may take.
_RANGES = {
    "default_farmer_threshold_kg": (1, 10_000),
    "min_route_payload_kg": (0, 20_000),
    "variance_tolerance_pct": (0, 50),
    "farmer_wait_minutes": (0, 120),
    "arrival_geofence_m": (20, 5_000),
    "commission_pct": (0, 40),
    "logistics_share_pct": (0, 40),
    "delivery_fee_per_kg": (0, 100),
}


def default_settings() -> dict[str, Any]:
    return {
        "listing_cutoff_time": f"{settings.LISTING_CUTOFF_HOUR_IST:02d}:00",
        "order_cutoff_time": f"{settings.ORDER_CUTOFF_HOUR_IST:02d}:00",
        "default_farmer_threshold_kg": settings.DEFAULT_FARMER_THRESHOLD_KG,
        "min_route_payload_kg": 150.0,
        "variance_tolerance_pct": settings.WEIGHT_VARIANCE_TOLERANCE_PCT,
        "farmer_wait_minutes": 10,
        "arrival_geofence_m": settings.ARRIVAL_GEOFENCE_METERS,
        "commission_pct": 5.0,
        "logistics_share_pct": 3.0,
        "delivery_fee_per_kg": 1.5,
        "payment_upi_id": "",
    }


def get_settings(db: Session) -> dict[str, Any]:
    defaults = default_settings()
    stored = {row.key: row.value for row in db.query(Setting).all() if row.key in defaults}
    return {**defaults, **stored}


def get_setting(db: Session | None, key: str) -> Any:
    row = db.get(Setting, key) if db is not None else None
    return row.value if row is not None else default_settings()[key]


def get_time_setting(db: Session | None, key: str) -> time:
    return time.fromisoformat(get_setting(db, key))


def validate_settings(values: dict[str, Any]) -> dict[str, Any]:
    clean = {}
    for key, value in values.items():
        if key in ("listing_cutoff_time", "order_cutoff_time"):
            if not isinstance(value, str) or not _TIME.match(value):
                raise BusinessRuleException(f"{key} must be a time such as 18:00")
            clean[key] = value
        elif key == "payment_upi_id":
            text = str(value or "").strip()
            if text and not _UPI.match(text):
                raise BusinessRuleException("payment_upi_id must look like name@bank")
            clean[key] = text
        elif key in _RANGES:
            low, high = _RANGES[key]
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
                raise BusinessRuleException(f"{key} must be a number from {low} to {high}")
            clean[key] = value
        else:
            raise BusinessRuleException(f"Unknown setting: {key}")
    return clean

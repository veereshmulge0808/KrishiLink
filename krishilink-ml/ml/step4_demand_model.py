"""Step 4: Per-hub demand forecast (Q10/Q50/Q90 of requested kg) and reconciled hourly curve."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from ml.config import (
    ARTIFACTS_DIR,
    CALIBRATION_COVERAGE,
    CROPS,
    DEFAULT_HOURLY_CUMULATIVE_PROFILE,
    DEMAND_CURVE_HOURS_IST,
    HUBS,
    MIN_DEMAND_HISTORY_DAYS,
    MIN_ORDER_DAYS_FOR_ML,
    QUANTILES,
)
from ml.schemas import DemandCurvePoint, DemandForecastRecord
from ml.step2_features import DEMAND_FEATURE_COLS, build_demand_features, build_demand_inference_rows

logger = logging.getLogger("krishilink.demand_model")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

DEMAND_ARTIFACT_PATH = ARTIFACTS_DIR / "demand_model.joblib"

N_FOLDS = 6
FOLD_DAYS = 30
_PARAMS: Dict[str, Any] = {
    "objective": "quantile",
    "n_estimators": 350,
    "learning_rate": 0.03,
    "num_leaves": 8,
    "min_child_samples": 60,
    "subsample": 0.8,
    "subsample_freq": 1,
    "colsample_bytree": 0.7,
    "reg_lambda": 5.0,
    "random_state": 42,
    "n_jobs": 2,
    "verbosity": -1,
}


def wape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Weighted Absolute Percentage Error = sum(|y - y_hat|) / sum(y)."""
    denom = float(np.sum(np.abs(y_true)))
    return 0.0 if denom <= 1e-6 else float(np.sum(np.abs(y_true - y_pred)) / denom)


def _weekday_average(rows: pd.DataFrame) -> np.ndarray:
    """Baseline: mean of the last four same weekdays, else the 28-day level."""
    return rows["same_weekday_kg"].fillna(rows["base_kg"]).fillna(0.0).to_numpy(dtype=float)


def _fit(train: pd.DataFrame) -> Dict[float, lgb.LGBMRegressor]:
    target = train["requested_kg"] / train["base_kg"]
    weight = np.sqrt(train["base_kg"])  # large hub-crop pairs matter more for procurement

    def one(q: float) -> lgb.LGBMRegressor:
        return lgb.LGBMRegressor(alpha=q, **_PARAMS).fit(train[DEMAND_FEATURE_COLS], target, sample_weight=weight)

    with ThreadPoolExecutor(len(QUANTILES)) as pool:
        return dict(zip(QUANTILES, pool.map(one, QUANTILES)))


def _predict(models: Dict[float, lgb.LGBMRegressor], rows: pd.DataFrame) -> np.ndarray:
    ratio = np.column_stack([models[q].predict(rows[DEMAND_FEATURE_COLS]) for q in QUANTILES])
    return np.sort(np.maximum(ratio, 0.0), axis=1) * rows["base_kg"].to_numpy(dtype=float)[:, None]


def _band_scale(y: np.ndarray, bands: np.ndarray) -> Tuple[float, float]:
    """Stretch each side of the band so it contains the promised share of outcomes."""
    tail = (1.0 - CALIBRATION_COVERAGE) / 2.0
    q10, q50, q90 = bands.T
    floor = np.maximum(0.02 * q50, 0.1)
    below = np.quantile((q50 - y) / np.maximum(q50 - q10, floor), 1.0 - tail)
    above = np.quantile((y - q50) / np.maximum(q90 - q50, floor), 1.0 - tail)
    return float(max(below, 0.0)), float(max(above, 0.0))


def _stretch(bands: np.ndarray, scale: Tuple[float, float]) -> np.ndarray:
    q10, q50, q90 = bands.T
    floor = np.maximum(0.02 * q50, 0.1)
    low = np.maximum(q50 - scale[0] * np.maximum(q50 - q10, floor), 0.0)
    return np.column_stack([low, q50, q50 + scale[1] * np.maximum(q90 - q50, floor)])


def _baseline_bands(rows: pd.DataFrame, spread: Tuple[float, float]) -> np.ndarray:
    mid = _weekday_average(rows)
    return np.column_stack([mid * spread[0], mid, mid * spread[1]])


def _baseline_spread(train: pd.DataFrame) -> Tuple[float, float]:
    mid = _weekday_average(train)
    ratio = train["requested_kg"].to_numpy(dtype=float)[mid > 0] / mid[mid > 0]
    tail = (1.0 - CALIBRATION_COVERAGE) / 2.0
    return float(min(1.0, np.quantile(ratio, tail))), float(max(1.0, np.quantile(ratio, 1.0 - tail)))


def train_demand_model(
    orders: pd.DataFrame,
    weather: pd.DataFrame,
    holidays: pd.DataFrame,
    market_prices: pd.DataFrame,
    orders_source: str = "simulated",
    save_path: Path | None = None,
) -> Dict[str, Any]:
    """
    Train the LightGBM demand model and promote it only if it beats the weekday average
    in walk-forward tests (train on the past, test on the following 30 days, repeated).
    """
    feats = build_demand_features(orders, weather, holidays, market_prices)
    feats = feats.sort_values("delivery_date").reset_index(drop=True)
    history = orders.groupby(["hub_id", "crop_id"])["delivery_date"].nunique()
    n_days = feats["delivery_date"].nunique()
    now = datetime.now(timezone.utc)
    artifact: Dict[str, Any] = {
        "use_model": False,
        "models": None,
        "band_scale": (1.0, 1.0),
        "baseline_spread": _baseline_spread(feats) if len(feats) else (0.7, 1.3),
        "history_days": {(str(h), str(c)): int(n) for (h, c), n in history.items()},
        "orders_source": orders_source,
        "trained_through": str(orders["delivery_date"].max().date()),
        "trained_at": now.isoformat(),
    }

    folds = min(N_FOLDS, (n_days - MIN_ORDER_DAYS_FOR_ML) // FOLD_DAYS)
    if folds >= 2:
        last = feats["delivery_date"].max() + pd.Timedelta(days=1)
        rows, model_bands, base_bands = [], [], []
        for k in range(folds, 0, -1):
            start = last - pd.Timedelta(days=FOLD_DAYS * k)
            train = feats[feats["delivery_date"] < start]
            test = feats[(feats["delivery_date"] >= start) & (feats["delivery_date"] < start + pd.Timedelta(days=FOLD_DAYS))]
            rows.append(test.assign(fold=folds - k))
            model_bands.append(_predict(_fit(train), test))
            base_bands.append(_baseline_bands(test, _baseline_spread(train)))
        tested, model, base = pd.concat(rows, ignore_index=True), np.vstack(model_bands), np.vstack(base_bands)
        y = tested["requested_kg"].to_numpy(dtype=float)
        fold = tested["fold"].to_numpy()

        # Fold 0 only calibrates; every later fold is calibrated on the folds before it.
        calibrated = np.full_like(model, np.nan)
        for i in range(1, folds):
            calibrated[fold == i] = _stretch(model[fold == i], _band_scale(y[fold < i], model[fold < i]))
        scored = fold >= 1
        model_wape, base_wape = wape(y[scored], calibrated[scored, 1]), wape(y[scored], base[scored, 1])

        def coverage(b: np.ndarray) -> float:
            return round(float(np.mean((y[scored] >= b[scored, 0]) & (y[scored] <= b[scored, 2]))), 4)

        artifact["use_model"] = bool(model_wape < base_wape)
        artifact["band_scale"] = _band_scale(y, model)
        artifact["metrics"] = {
            "model_wape_pct": round(model_wape * 100, 2),
            "baseline_wape_pct": round(base_wape * 100, 2),
            "model_coverage": coverage(calibrated),
            "baseline_coverage": coverage(base),
            "test_rows": int(scored.sum()),
            "test_from": str(tested.loc[scored, "delivery_date"].min().date()),
            "test_to": str(tested.loc[scored, "delivery_date"].max().date()),
            "orders_source": orders_source,
            "promoted": artifact["use_model"],
        }
        if artifact["use_model"]:
            artifact["models"] = _fit(feats)
    else:
        artifact["metrics"] = {"promoted": False, "orders_source": orders_source, "reason": f"only {n_days} usable order days"}

    kind = "v2_lgbm" if artifact["use_model"] else "v1_baseline"
    artifact["model_version"] = f"demand_{kind}_{now.strftime('%Y%m%dT%H%M%SZ')}"
    joblib.dump(artifact, save_path or DEMAND_ARTIFACT_PATH, compress=3)
    logger.info("Demand model saved (%s): %s", artifact["model_version"], artifact["metrics"])
    return artifact


def predict_demand_and_curves(
    orders: pd.DataFrame,
    weather: pd.DataFrame,
    holidays: pd.DataFrame,
    market_prices: pd.DataFrame,
    delivery_date: date,
    artifact: Optional[Dict[str, Any]] = None,
) -> Tuple[List[DemandForecastRecord], List[DemandCurvePoint]]:
    """
    Per-(hub, crop) forecasts plus 04:00-10:00 IST cumulative hub curves whose final value
    equals the sum of the hub's crop forecasts.
    """
    art = artifact or joblib.load(DEMAND_ARTIFACT_PATH)
    rows = build_demand_inference_rows(orders, weather, holidays, market_prices, delivery_date)
    bands = _baseline_bands(rows, art["baseline_spread"])
    usable = rows["base_kg"].notna().to_numpy()
    if art["use_model"] and usable.any():
        bands[usable] = _stretch(_predict(art["models"], rows[usable]), art["band_scale"])
    bands = np.sort(np.maximum(bands, 0.0), axis=1)

    now_utc = datetime.now(timezone.utc)
    forecasts: List[DemandForecastRecord] = []
    for i, (hub_id, crop_id) in enumerate(zip(rows["hub_id"], rows["crop_id"])):
        q10, q50, q90 = (round(float(v), 2) for v in bands[i])
        crop_cfg = CROPS[crop_id]
        cold = art["history_days"].get((hub_id, crop_id), 0) < MIN_DEMAND_HISTORY_DAYS
        forecasts.append(
            DemandForecastRecord(
                hub_id=hub_id,
                hub_name_en=HUBS[hub_id].name_en,
                crop_id=crop_id,
                crop_name_en=crop_cfg.name_en,
                delivery_date=delivery_date,
                q10_kg=q10,
                q50_kg=q50,
                q90_kg=q90,
                buffer_lambda=crop_cfg.buffer_lambda,
                suggested_procurement_kg=round(q50 + crop_cfg.buffer_lambda * (q90 - q50), 2),
                is_cold_start=cold,
                model_type="v2_lgbm" if art["use_model"] and usable[i] and not cold else "v1_baseline",
                orders_source=art["orders_source"],
                model_version=art["model_version"],
                generated_at=now_utc,
            )
        )

    curve_points: List[DemandCurvePoint] = []
    for hub_id in HUBS:
        hub_rows = [f for f in forecasts if f.hub_id == hub_id and not f.is_cold_start]
        totals = [sum(getattr(r, q) for r in hub_rows) for q in ("q10_kg", "q50_kg", "q90_kg")]
        for hour in DEMAND_CURVE_HOURS_IST:
            q10, q50, q90 = (round(t * DEFAULT_HOURLY_CUMULATIVE_PROFILE[hour], 2) for t in totals)
            curve_points.append(
                DemandCurvePoint(hub_id=hub_id, delivery_date=delivery_date, hour_ist=hour, q10_kg=q10, q50_kg=q50, q90_kg=q90)
            )
    return forecasts, curve_points

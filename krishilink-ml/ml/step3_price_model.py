"""Step 3: Next-day price bands (P10/P50/P90) for the Bengaluru market of each crop.

Three tiers, chosen per crop by how old its newest real price is:

* fresh     - up to FRESH_MAX_GAP_DAYS: next-day LightGBM quantile model
* late      - up to LATE_MAX_GAP_DAYS: LightGBM trained on delayed data, so bands widen with age
* seasonal  - older than that: what the crop cost at this time of year in earlier years

Every tier is scored walk-forward (train on the past, test on the next quarter) against the
hardest simple rule there is: "tomorrow's price is the last price", with a calibrated band.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from ml.config import (
    ACTIVE_ALL_CROPS,
    ACTIVE_TRAINABLE_CROPS,
    ARTIFACTS_DIR,
    CALIBRATION_COVERAGE,
    CROPS,
    FRESH_MAX_GAP_DAYS,
    HUBS,
    LATE_MAX_GAP_DAYS,
    ORGANIC_PREMIUM_PCT,
    PUBLISH_TRIM_PCT,
    QUANTILES,
    REFERENCE_MARKET,
    TARGET_COVERAGE_MAX,
    TARGET_COVERAGE_MIN,
)
from ml.schemas import PriceBandRecord, SparklinePoint
from ml.step2_features import PRICE_FEATURE_COLS, build_price_features, build_price_inference_rows

logger = logging.getLogger("krishilink.price_model")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

PRICE_ARTIFACT_PATH = ARTIFACTS_DIR / "price_model.joblib"

LATE_HORIZONS: Tuple[int, ...] = (3, 7, 14, 21, 30, 40)
SEASONAL_WINDOW_DAYS = 21
MIN_CALIBRATION_ROWS = 60

_COMMON_PARAMS: Dict[str, Any] = {
    "objective": "quantile",
    "subsample": 0.8,
    "subsample_freq": 1,
    "colsample_bytree": 0.6,
    "reg_lambda": 5.0,
    "random_state": 42,
    "n_jobs": 2,
    "verbosity": -1,
}
FRESH_PARAMS = {**_COMMON_PARAMS, "n_estimators": 400, "learning_rate": 0.03, "num_leaves": 7, "min_child_samples": 80}
LATE_PARAMS = {**_COMMON_PARAMS, "n_estimators": 250, "learning_rate": 0.05, "num_leaves": 15, "min_child_samples": 200, "max_bin": 127}


# ---------------------------------------------------------------------------
# Metrics & helpers
# ---------------------------------------------------------------------------
def pinball_loss(y_true: np.ndarray, y_pred: np.ndarray, q: float) -> float:
    err = y_true - y_pred
    return float(np.mean(np.maximum(q * err, (q - 1.0) * err)))


def score_bands(y: np.ndarray, bands: np.ndarray) -> Dict[str, float]:
    """Accuracy of P50 plus quality and width of the P10-P90 band."""
    p10, p50, p90 = bands.T
    err = np.abs(y - p50)
    tol = 1e-9
    return {
        "mae_inr": round(float(err.mean()), 3),
        "wape_pct": round(float(err.sum() / y.sum() * 100), 2),
        "median_ape_pct": round(float(np.median(err / y) * 100), 2),
        "pinball": round(float(np.mean([pinball_loss(y, bands[:, i], q) for i, q in enumerate(QUANTILES)])), 4),
        "coverage": round(float(np.mean((y >= p10 - tol) & (y <= p90 + tol))), 4),
        "median_width_pct": round(float(np.median((p90 - p10) / p50) * 100), 1),
    }


def enforce_monotonic_prices(arr: np.ndarray) -> np.ndarray:
    """Ensure 1.0 <= p10 <= p50 <= p90 row-wise."""
    return np.sort(np.maximum(arr, 1.0), axis=1)


def compute_published_target(p10: float, p50: float, p90: float) -> Tuple[int, int]:
    """Deterministic inward trim from [P10, P90] toward P50, rounded to whole INR."""
    low_raw = p10 + PUBLISH_TRIM_PCT * (p50 - p10)
    high_raw = p90 - PUBLISH_TRIM_PCT * (p90 - p50)
    mid = max(1, int(round(p50)))
    pub_low = max(1, min(int(round(low_raw)), mid))
    pub_high = max(mid, int(round(high_raw)))
    return pub_low, pub_high


# ---------------------------------------------------------------------------
# Models work on the log change from the last real price
# ---------------------------------------------------------------------------
def _fit_quantiles(train: pd.DataFrame, params: Dict[str, Any]) -> Dict[float, lgb.LGBMRegressor]:
    weight = np.where(train["is_reference"], 2.0, 1.0)

    def fit(q: float) -> lgb.LGBMRegressor:
        model = lgb.LGBMRegressor(alpha=q, **params)
        return model.fit(train[PRICE_FEATURE_COLS], train["target"], sample_weight=weight)

    with ThreadPoolExecutor(len(QUANTILES)) as pool:
        return dict(zip(QUANTILES, pool.map(fit, QUANTILES)))


def _predict_change(models: Dict[float, lgb.LGBMRegressor], rows: pd.DataFrame) -> np.ndarray:
    return np.sort(np.column_stack([models[q].predict(rows[PRICE_FEATURE_COLS]) for q in QUANTILES]), axis=1)


def _persistence_offsets(train: pd.DataFrame) -> Dict[Tuple[str, int], np.ndarray]:
    """Baseline band: spread of past log changes per crop and data age, centred on the last price."""
    out = {}
    for key, g in train[train["is_reference"]].groupby(["crop_id", "horizon"]):
        lo, hi = np.quantile(g["target"], [QUANTILES[0], QUANTILES[-1]])
        out[(str(key[0]), int(key[1]))] = np.array([min(lo, 0.0), 0.0, max(hi, 0.0)])
    return out


def _predict_persistence(offsets: Dict[Tuple[str, int], np.ndarray], rows: pd.DataFrame) -> np.ndarray:
    horizons = sorted({h for _, h in offsets})
    fallback = np.median(np.array(list(offsets.values())), axis=0)
    out = []
    for crop_id, horizon in zip(rows["crop_id"], rows["horizon"]):
        nearest = min(horizons, key=lambda h: abs(h - horizon))
        out.append(offsets.get((str(crop_id), nearest), fallback))
    return np.array(out)


def _calibration_scale(change: np.ndarray, target: np.ndarray) -> Tuple[float, float]:
    """Conformal stretch of each side of the band so it contains the promised share of outcomes."""
    p10, p50, p90 = change.T
    tail = (1.0 - CALIBRATION_COVERAGE) / 2.0
    floor = 0.004  # half a percent: keeps sticky prices from producing a zero-width band
    below = (p50 - target) / np.maximum(p50 - p10, floor)
    above = (target - p50) / np.maximum(p90 - p50, floor)
    level = min(1.0, (1.0 - tail) * (1.0 + 1.0 / len(target)))
    return float(max(0.0, np.quantile(below, level))), float(max(0.0, np.quantile(above, level)))


def _apply_scale(change: np.ndarray, scale: Tuple[float, float]) -> np.ndarray:
    p10, p50, p90 = change.T
    floor = 0.004
    return np.column_stack(
        [p50 - scale[0] * np.maximum(p50 - p10, floor), p50, p50 + scale[1] * np.maximum(p90 - p50, floor)]
    )


def _fit_calibration(rows: pd.DataFrame, change: np.ndarray) -> Dict[str, Tuple[float, float]]:
    """One stretch per crop (falls back to all crops together when a crop has little data)."""
    target = rows["target"].to_numpy(dtype=float)
    scales = {"__all__": _calibration_scale(change, target)}
    for crop_id in rows["crop_id"].unique():
        mask = (rows["crop_id"] == crop_id).to_numpy()
        if mask.sum() >= MIN_CALIBRATION_ROWS:
            scales[str(crop_id)] = _calibration_scale(change[mask], target[mask])
    return scales


def _calibrate(rows: pd.DataFrame, change: np.ndarray, scales: Dict[str, Tuple[float, float]]) -> np.ndarray:
    out = np.empty_like(change)
    for crop_id in rows["crop_id"].unique():
        mask = (rows["crop_id"] == crop_id).to_numpy()
        out[mask] = _apply_scale(change[mask], scales.get(str(crop_id), scales["__all__"]))
    return out


def _to_prices(rows: pd.DataFrame, change: np.ndarray) -> np.ndarray:
    return enforce_monotonic_prices(np.exp(change) * rows["last_price"].to_numpy(dtype=float)[:, None])


# ---------------------------------------------------------------------------
# Walk-forward evaluation
# ---------------------------------------------------------------------------
def _walk_forward(
    train_pool: pd.DataFrame,
    params: Dict[str, Any],
    boundaries: Sequence[pd.Timestamp],
) -> Tuple[pd.DataFrame, np.ndarray, np.ndarray]:
    """Out-of-sample predictions: every row is predicted by models that saw only earlier dates."""

    def one_fold(i: int) -> Tuple[pd.DataFrame, np.ndarray, np.ndarray]:
        start, end = boundaries[i], boundaries[i + 1]
        train = train_pool[train_pool["date"] < start]
        test = train_pool[(train_pool["date"] >= start) & (train_pool["date"] < end) & train_pool["is_reference"]]
        test = test.assign(fold=i)
        return test, _predict_change(_fit_quantiles(train, params), test), _predict_persistence(_persistence_offsets(train), test)

    with ThreadPoolExecutor(2) as pool:
        parts = list(pool.map(one_fold, range(len(boundaries) - 1)))
    rows = pd.concat([p[0] for p in parts], ignore_index=True)
    return rows, np.vstack([p[1] for p in parts]), np.vstack([p[2] for p in parts])


def _calibrated_scores(rows: pd.DataFrame, change: np.ndarray, first_scored_fold: int) -> Tuple[np.ndarray, np.ndarray]:
    """Calibrate each fold with earlier folds only, exactly as production would."""
    prices = np.full_like(change, np.nan)
    fold = rows["fold"].to_numpy()
    for i in range(first_scored_fold, fold.max() + 1):
        past, now = fold < i, fold == i
        if now.any():
            scales = _fit_calibration(rows[past], change[past])
            prices[now] = _to_prices(rows[now], _calibrate(rows[now], change[now], scales))
    return prices, fold >= first_scored_fold


def _train_tier(
    name: str,
    pool: pd.DataFrame,
    params: Dict[str, Any],
    fold_months: int,
    n_folds: int,
) -> Dict[str, Any]:
    last = pool["date"].max() + pd.Timedelta(days=1)
    # Keep at least a year of history in front of the first test period.
    months_available = (last - pool["date"].min()).days / 30.44 - 12
    n_folds = max(3, min(n_folds, int(months_available // fold_months)))
    boundaries = [last - pd.DateOffset(months=fold_months * k) for k in range(n_folds, 0, -1)] + [last]
    rows, model_change, base_change = _walk_forward(pool, params, boundaries)

    model_prices, scored = _calibrated_scores(rows, model_change, first_scored_fold=2)
    base_prices, _ = _calibrated_scores(rows, base_change, first_scored_fold=2)
    # The last price is a very strong P50 when data is fresh. Use the model's P50 only if it wins.
    actual = rows["actual"].to_numpy(dtype=float)
    model_metrics = score_bands(actual[scored], model_prices[scored])
    base_metrics = score_bands(actual[scored], base_prices[scored])
    anchor_p50 = model_metrics["mae_inr"] > base_metrics["mae_inr"]
    if anchor_p50:
        model_change = _anchor(model_change)
        model_prices, _ = _calibrated_scores(rows, model_change, first_scored_fold=2)
        model_metrics = score_bands(actual[scored], model_prices[scored])

    coverage_ok = TARGET_COVERAGE_MIN <= model_metrics["coverage"] <= TARGET_COVERAGE_MAX
    promoted = bool(coverage_ok and model_metrics["pinball"] < base_metrics["pinball"])
    live_prices, live_change = (model_prices, model_change) if promoted else (base_prices, base_change)

    inside = (actual >= live_prices[:, 0] - 1e-9) & (actual <= live_prices[:, 2] + 1e-9)
    coverage = pd.Series(inside[scored]).groupby(rows["crop_id"].to_numpy()[scored]).mean()
    by_horizon = {
        int(h): {
            "model": score_bands(actual[scored & (rows["horizon"] == h)], model_prices[scored & (rows["horizon"] == h)]),
            "baseline": score_bands(actual[scored & (rows["horizon"] == h)], base_prices[scored & (rows["horizon"] == h)]),
        }
        for h in sorted(rows["horizon"].unique())
    }
    metrics = {
        "model": model_metrics,
        "baseline_last_price": base_metrics,
        "promoted": promoted,
        "p50_is_last_price": bool(anchor_p50),
        "test_rows": int(scored.sum()),
        "test_from": str(rows.loc[scored, "date"].min().date()),
        "test_to": str(rows.loc[scored, "date"].max().date()),
    }
    if len(by_horizon) > 1:
        metrics["by_days_late"] = by_horizon
    logger.info("Price tier %s: %s", name, {k: v for k, v in metrics.items() if k != "by_days_late"})
    return {
        "use_model": promoted,
        "anchor_p50": bool(anchor_p50),
        "models": _fit_quantiles(pool, params) if promoted else None,
        "persistence": _persistence_offsets(pool),
        "calibration": _fit_calibration(rows, live_change),
        "coverage_pct": {str(k): round(float(v) * 100, 1) for k, v in coverage.items()},
        "overall_coverage_pct": round(float(inside[scored].mean()) * 100, 1),
        "metrics": metrics,
    }


def _anchor(change: np.ndarray) -> np.ndarray:
    """Keep the model's band but use the last price as the middle."""
    return np.column_stack([np.minimum(change[:, 0], 0.0), np.zeros(len(change)), np.maximum(change[:, 2], 0.0)])


# ---------------------------------------------------------------------------
# Seasonal estimate
# ---------------------------------------------------------------------------
def _seasonal_band(series: pd.Series, delivery: pd.Timestamp) -> np.ndarray | None:
    """Price quantiles around the same calendar date in earlier years."""
    samples = []
    for years_back in range(1, 8):
        centre = delivery - pd.DateOffset(years=years_back)
        window = series[(series.index >= centre - pd.Timedelta(days=SEASONAL_WINDOW_DAYS)) & (series.index <= centre + pd.Timedelta(days=SEASONAL_WINDOW_DAYS))]
        if len(window) >= 5:
            samples.append(window.to_numpy(dtype=float))
    if not samples:
        return None
    values = np.concatenate(samples)
    tail = (1.0 - CALIBRATION_COVERAGE) / 2.0
    return np.quantile(values, [tail, 0.5, 1.0 - tail])


def _reference_series(market_prices: pd.DataFrame, crop_id: str) -> pd.Series:
    ref = market_prices[(market_prices["crop_id"] == crop_id) & (market_prices["market"] == REFERENCE_MARKET[crop_id])]
    return ref.set_index("date")["modal_inr_per_kg"].sort_index()


def _evaluate_seasonal(market_prices: pd.DataFrame) -> Dict[str, Any]:
    """Score the seasonal estimate on the last two years, pretending the past 180 days are missing."""
    actuals, bands, last_prices, crops = [], [], [], []
    for crop_id in ACTIVE_TRAINABLE_CROPS:
        series = _reference_series(market_prices, crop_id)
        recent = series[series.index >= series.index.max() - pd.DateOffset(years=2)]
        for day, price in recent.iloc[::5].items():
            known = series[series.index < day - pd.Timedelta(days=180)]
            band = _seasonal_band(known, day)
            if band is not None:
                actuals.append(price)
                bands.append(band)
                last_prices.append(known.iloc[-1])
                crops.append(crop_id)
    y, b = np.array(actuals), np.array(bands)
    inside = (y >= b[:, 0]) & (y <= b[:, 2])
    return {
        "metrics": {
            "model": score_bands(y, b),
            "last_price_mae_inr": round(float(np.abs(y - np.array(last_prices)).mean()), 3),
            "test_rows": len(y),
        },
        "coverage_pct": {str(k): round(float(v) * 100, 1) for k, v in pd.Series(inside).groupby(crops).mean().items()},
        "overall_coverage_pct": round(float(inside.mean()) * 100, 1),
    }


# ---------------------------------------------------------------------------
# Training
# ---------------------------------------------------------------------------
def train_price_model(
    market_prices: pd.DataFrame,
    holidays: pd.DataFrame,
    save_path: Path | None = None,
) -> Dict[str, Any]:
    """Train, evaluate and save the three price tiers."""
    fresh_rows = build_price_features(market_prices, holidays, horizons=(1,))
    fresh_rows = fresh_rows[fresh_rows["is_reference"] & (fresh_rows["gap_days"] <= 10)].reset_index(drop=True)
    if fresh_rows["date"].nunique() < 400:
        raise ValueError(f"Need at least 400 days of price history, found {fresh_rows['date'].nunique()}")
    late_rows = build_price_features(market_prices, holidays, horizons=LATE_HORIZONS)
    late_rows = late_rows[late_rows["gap_days"] <= LATE_MAX_GAP_DAYS]
    # Nearby markets only add variety to training, so a third of their days is enough.
    third = late_rows["date"].dt.day_of_year % 3 == 0
    late_rows = late_rows[late_rows["is_reference"] | third].reset_index(drop=True)

    tiers = {
        "fresh": _train_tier("fresh", fresh_rows, FRESH_PARAMS, fold_months=3, n_folds=10),
        "late": _train_tier("late", late_rows, LATE_PARAMS, fold_months=6, n_folds=5),
        "seasonal": _evaluate_seasonal(market_prices),
    }
    version = f"price_real_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"
    artifact = {
        "model_version": version,
        "tiers": tiers,
        "metrics": {name: tier["metrics"] for name, tier in tiers.items()},
        "trained_through": str(market_prices["date"].max().date()),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    # Written beside the old file and swapped in, so a stopped training never leaves half a model
    target = save_path or PRICE_ARTIFACT_PATH
    draft = target.with_suffix(".tmp")
    joblib.dump(artifact, draft, compress=3)
    draft.replace(target)
    logger.info("Price model saved (%s)", version)
    return artifact


# ---------------------------------------------------------------------------
# Daily 6 PM inference
# ---------------------------------------------------------------------------
def _tier_band(tier: Dict[str, Any], rows: pd.DataFrame) -> np.ndarray:
    if tier["use_model"]:
        change = _predict_change(tier["models"], rows)
        if tier["anchor_p50"]:
            change = _anchor(change)
    else:
        change = _predict_persistence(tier["persistence"], rows.assign(horizon=rows["gap_days"]))
    return _to_prices(rows, _calibrate(rows, change, tier["calibration"]))


def predict_reference_bands(
    market_prices: pd.DataFrame, holidays: pd.DataFrame, delivery_date: date, artifact: Dict[str, Any]
) -> pd.DataFrame:
    """P10/P50/P90 per crop at its reference market, with the tier and data age used."""
    rows = build_price_inference_rows(market_prices, holidays, delivery_date)
    gap = rows["gap_days"].to_numpy()
    tier_name = np.where(gap <= FRESH_MAX_GAP_DAYS, "fresh", np.where(gap <= LATE_MAX_GAP_DAYS, "late", "seasonal"))
    bands = np.full((len(rows), 3), np.nan)
    for name in ("fresh", "late"):
        mask = tier_name == name
        if mask.any():
            bands[mask] = _tier_band(artifact["tiers"][name], rows[mask].reset_index(drop=True))
    for i in np.flatnonzero(tier_name == "seasonal"):
        series = _reference_series(market_prices, str(rows.at[i, "crop_id"]))
        band = _seasonal_band(series[series.index < pd.Timestamp(delivery_date)], pd.Timestamp(delivery_date))
        last = float(rows.at[i, "last_price"])
        bands[i] = band if band is not None else (last * 0.6, last, last * 1.6)
    bands = enforce_monotonic_prices(bands)
    return pd.DataFrame(
        {
            "crop_id": rows["crop_id"],
            "tier": tier_name,
            "p10": bands[:, 0],
            "p50": bands[:, 1],
            "p90": bands[:, 2],
            "last_price": rows["last_price"],
            "last_price_date": rows["last_date"],
            "data_age_days": gap,
        }
    ).set_index("crop_id")


def _build_sparkline(
    series: pd.Series, delivery_date: date, tomorrow_p50: float, hub_offset: float, scale_mult: float = 1.0
) -> List[SparklinePoint]:
    """Last six real market prices, then the P50 for the delivery date."""
    history = series[series.index < pd.Timestamp(delivery_date)].tail(6)
    points = [
        SparklinePoint(date=day.date(), p50_inr_per_kg=round(max(1.0, (float(price) + hub_offset) * scale_mult), 2))
        for day, price in history.items()
    ]
    return [*points, SparklinePoint(date=delivery_date, p50_inr_per_kg=round(tomorrow_p50, 2))]


def predict_price_bands(
    market_prices: pd.DataFrame,
    holidays: pd.DataFrame,
    delivery_date: date,
    artifact: Optional[Dict[str, Any]] = None,
    hub_offsets_override: Optional[Dict[Tuple[str, str], float]] = None,
) -> List[PriceBandRecord]:
    """Validated price records for all active crops and hubs on the delivery date."""
    art = artifact or joblib.load(PRICE_ARTIFACT_PATH)
    reference = predict_reference_bands(market_prices, holidays, delivery_date, art)
    now_utc = datetime.now(timezone.utc)
    records: List[PriceBandRecord] = []

    for hub_id, hub_cfg in HUBS.items():
        for crop_id in ACTIVE_ALL_CROPS:
            crop_cfg = CROPS[crop_id]
            derived = crop_cfg.is_organic_derived and crop_cfg.base_crop_id
            base_id = str(crop_cfg.base_crop_id) if derived else crop_id
            if base_id not in reference.index:
                continue
            ref = reference.loc[base_id]
            tier = art["tiers"][ref["tier"]]
            mult = 1.0 + ORGANIC_PREMIUM_PCT if derived else 1.0
            offset = (hub_offsets_override or {}).get((hub_id, crop_id), hub_cfg.default_price_offset_inr)
            p10, p50, p90 = np.maximum.accumulate(
                [round(max(1.0, (float(ref[q]) + offset) * mult), 2) for q in ("p10", "p50", "p90")]
            )

            is_fallback = ref["tier"] == "seasonal" or not tier.get("use_model", False)
            if ref["tier"] == "seasonal":
                mode = "seasonal_fallback"
            elif not tier["use_model"]:
                mode = "baseline_fallback"
            elif ref["tier"] == "late":
                mode = "late_data"
            else:
                mode = "derived_premium" if derived else "ml_default"

            pub_low, pub_high = compute_published_target(p10, p50, p90)
            records.append(
                PriceBandRecord(
                    crop_id=crop_id,
                    crop_name_en=crop_cfg.name_en,
                    crop_name_kn=crop_cfg.name_kn,
                    hub_id=hub_id,
                    delivery_date=delivery_date,
                    p10=p10,
                    p50=p50,
                    p90=p90,
                    published_low=pub_low,
                    published_high=pub_high,
                    coverage_pct=tier["coverage_pct"].get(base_id, tier["overall_coverage_pct"]),
                    pricing_mode=mode,
                    is_fallback=is_fallback,
                    last_price_date=ref["last_price_date"].date(),
                    last_price_inr_per_kg=round(float(ref["last_price"]), 2),
                    data_age_days=int(ref["data_age_days"]),
                    sparkline_7d=_build_sparkline(
                        _reference_series(market_prices, base_id), delivery_date, p50, offset, mult
                    ),
                    model_version=art["model_version"],
                    generated_at=now_utc,
                )
            )
    return records

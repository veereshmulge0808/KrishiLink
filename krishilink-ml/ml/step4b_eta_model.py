"""Step 4b: Travel-Time (ETA) traffic multiplier model with promotion gate."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from ml.config import ARTIFACTS_DIR, DATA_RAW_DIR

RAW_LEGS_PATH = DATA_RAW_DIR / "trip_legs.csv"
ARTIFACT_PATH = ARTIFACTS_DIR / "eta_model.joblib"
PUBLISHED_PROFILE_PATH = ARTIFACTS_DIR / "published" / "eta_zone_profile.json"
P90_TARGET = 0.90

ZONES = [
    "bengaluru_central",
    "bengaluru_east",
    "bengaluru_south",
    "bengaluru_north",
    "kolar_corridor",
    "chikkaballapur_corridor",
]
ROUTE_KINDS = ["pickup", "delivery", "transfer"]


def _build_features(df: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    out["hour"] = df["hour"].astype(int)
    out["hour_sin"] = np.sin(2 * np.pi * out["hour"] / 24.0)
    out["hour_cos"] = np.cos(2 * np.pi * out["hour"] / 24.0)
    out["day_of_week"] = df["day_of_week"].astype(int)
    out["is_weekend"] = df["is_weekend"].astype(int)
    out["distance_km"] = df["distance_km"].astype(float)
    out["osrm_base_minutes"] = df["osrm_base_minutes"].astype(float)
    out["rainfall_mm"] = df["rainfall_mm"].astype(float)
    out["is_raining"] = (out["rainfall_mm"] > 1.0).astype(int)

    for z in ZONES:
        out[f"zone_{z}"] = (df["zone_id"] == z).astype(int)
    for rk in ROUTE_KINDS:
        out[f"kind_{rk}"] = (df["route_kind"] == rk).astype(int)
    return out


def _fit_v1_baseline(train_df: pd.DataFrame) -> dict[str, Any]:
    grouped = (
        train_df.groupby(["zone_id", "hour", "is_weekend"])["traffic_multiplier"]
        .agg(p50="median", p90=lambda s: float(np.quantile(s, 0.90)))
        .reset_index()
    )
    lookup = {
        (row.zone_id, int(row.hour), int(row.is_weekend)): (float(row.p50), float(row.p90))
        for row in grouped.itertuples(index=False)
    }
    global_p50 = float(train_df["traffic_multiplier"].median())
    global_p90 = float(train_df["traffic_multiplier"].quantile(0.90))
    return {"lookup": lookup, "global_p50": global_p50, "global_p90": global_p90}


def _predict_v1_baseline(baseline: dict[str, Any], df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    lookup = baseline["lookup"]
    gp50, gp90 = baseline["global_p50"], baseline["global_p90"]
    p50_list, p90_list = [], []
    for row in df.itertuples(index=False):
        m50, m90 = lookup.get((row.zone_id, int(row.hour), int(row.is_weekend)), (gp50, gp90))
        p50_list.append(m50)
        p90_list.append(m90)
    return np.array(p50_list), np.array(p90_list)


def _fit_models(train: pd.DataFrame) -> tuple[lgb.LGBMRegressor, lgb.LGBMRegressor]:
    x, y = _build_features(train), train["traffic_multiplier"]
    common = {
        "n_estimators": 250, "learning_rate": 0.04, "num_leaves": 12, "min_child_samples": 60,
        "reg_lambda": 2.0, "random_state": 42, "verbose": -1,
    }
    weight = train["osrm_base_minutes"]  # errors are judged in minutes, so long legs count more
    p50 = lgb.LGBMRegressor(objective="regression_l1", **common).fit(x, y, sample_weight=weight)
    p90 = lgb.LGBMRegressor(objective="quantile", alpha=P90_TARGET, **common).fit(x, y, sample_weight=weight)
    return p50, p90


def _predict_models(models: tuple[lgb.LGBMRegressor, lgb.LGBMRegressor], df: pd.DataFrame, p90_shift: float) -> tuple[np.ndarray, np.ndarray]:
    x = _build_features(df)
    m50 = np.clip(models[0].predict(x), 0.85, 3.0)
    m90 = np.maximum(m50, np.clip(models[1].predict(x) + p90_shift, 0.85, 3.2))
    return m50, m90


def _p90_shift(models: tuple[lgb.LGBMRegressor, lgb.LGBMRegressor], df: pd.DataFrame) -> float:
    """Shift that makes 'arrive by the P90 time' true for 90% of recent unseen legs."""
    miss = df["traffic_multiplier"].to_numpy() - models[1].predict(_build_features(df))
    return float(np.quantile(miss, min(1.0, P90_TARGET * (1 + 1 / len(df)))))


def train_eta_model(legs_path: Path = RAW_LEGS_PATH, save_path: Path | None = None) -> dict[str, Any]:
    """Train on the oldest 60% of legs, calibrate P90 on the next 20%, score on the newest 20%."""
    if not legs_path.exists():
        raise FileNotFoundError(f"Missing {legs_path}. Run: python -m scripts.generate_eta_data")

    df = pd.read_csv(legs_path)
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date", kind="stable").reset_index(drop=True)
    days = np.sort(df["date"].unique())
    calibrate_from, test_from = days[int(len(days) * 0.6)], days[int(len(days) * 0.8)]
    train = df[df["date"] < calibrate_from]
    calibrate = df[(df["date"] >= calibrate_from) & (df["date"] < test_from)]
    test = df[df["date"] >= test_from]

    base_min, actual = test["osrm_base_minutes"].to_numpy(), test["actual_minutes"].to_numpy()
    v1 = _fit_v1_baseline(df[df["date"] < test_from])
    v1_p50, v1_p90 = _predict_v1_baseline(v1, test)
    models = _fit_models(train)
    v2_p50, v2_p90 = _predict_models(models, test, _p90_shift(models, calibrate))
    v1_mae = float(np.abs(actual - base_min * v1_p50).mean())
    v2_mae = float(np.abs(actual - base_min * v2_p50).mean())

    promoted = v2_mae < v1_mae
    active_model, method = ("v2_lightgbm", "ml_corrected") if promoted else ("v1_zone_hour_baseline", "baseline")
    # Production models learn from everything except the newest slice, which sets the P90 shift.
    final_models = _fit_models(df[df["date"] < test_from])
    now = datetime.now(timezone.utc)
    artifact = {
        "model_version": f"eta_{active_model}_{now.strftime('%Y%m%d_%H%M')}",
        "active_model": active_model,
        "method": method,
        "legs_source": "simulated",
        "v1_baseline": _fit_v1_baseline(df),
        "models": final_models,
        "p90_shift": _p90_shift(final_models, test),
        "metrics": {
            "baseline_mae_minutes": round(v1_mae, 3),
            "model_mae_minutes": round(v2_mae, 3),
            "baseline_p90_on_time": round(float(np.mean(actual <= base_min * v1_p90)), 4),
            "model_p90_on_time": round(float(np.mean(actual <= base_min * v2_p90)), 4),
            "test_rows": len(test),
            "promoted": bool(promoted),
        },
        "trained_at": now.isoformat(),
    }
    joblib.dump(artifact, save_path or ARTIFACT_PATH, compress=3)
    if save_path is None:
        _publish_zone_profile(artifact)
    print(f"[INFO] ETA model trained -> {active_model}: {artifact['metrics']}")
    return artifact


def predict_eta_batch(legs: Sequence[dict[str, Any]], artifact: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """ETA for many legs in one model call. Each leg needs the same fields as ``predict_eta``."""
    if not legs:
        return []
    artifact = artifact or joblib.load(ARTIFACT_PATH)
    df = pd.DataFrame(
        [
            {
                "hour": int(leg["hour"]) % 24,
                "day_of_week": int(leg.get("day_of_week", 1)) % 7,
                "is_weekend": int(int(leg.get("day_of_week", 1)) % 7 >= 5),
                "zone_id": leg["zone_id"] if leg.get("zone_id") in ZONES else "bengaluru_central",
                "route_kind": leg["route_kind"] if leg.get("route_kind") in ROUTE_KINDS else "delivery",
                "distance_km": float(leg["distance_km"]),
                "osrm_base_minutes": float(leg["osrm_base_minutes"]),
                "rainfall_mm": float(leg.get("rainfall_mm", 0.0)),
            }
            for leg in legs
        ]
    )
    if artifact["active_model"] == "v2_lightgbm":
        m50, m90 = _predict_models(artifact["models"], df, artifact["p90_shift"])
    else:
        m50, m90 = _predict_v1_baseline(artifact["v1_baseline"], df)
    return [
        {
            "zone_id": row.zone_id,
            "hour": int(row.hour),
            "osrm_base_minutes": round(row.osrm_base_minutes, 2),
            "traffic_multiplier_p50": round(float(a), 3),
            "traffic_multiplier_p90": round(float(b), 3),
            "eta_minutes": round(row.osrm_base_minutes * float(a), 1),
            "eta_p90_minutes": round(row.osrm_base_minutes * float(b), 1),
            "method": artifact["method"],
            "model_version": artifact["model_version"],
        }
        for row, a, b in zip(df.itertuples(index=False), m50, m90)
    ]


def predict_eta(
    osrm_base_minutes: float,
    distance_km: float,
    zone_id: str,
    hour: int,
    day_of_week: int = 1,
    route_kind: str = "delivery",
    rainfall_mm: float = 0.0,
    artifact: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """ETA for a single leg."""
    leg = {
        "osrm_base_minutes": osrm_base_minutes, "distance_km": distance_km, "zone_id": zone_id, "hour": hour,
        "day_of_week": day_of_week, "route_kind": route_kind, "rainfall_mm": rainfall_mm,
    }
    return predict_eta_batch([leg], artifact)[0]


def _publish_zone_profile(artifact: dict[str, Any]) -> None:
    profile = []
    for zone in ZONES:
        for hour in range(4, 13):
            dry = predict_eta(30.0, 15.0, zone, hour, day_of_week=2, rainfall_mm=0.0, artifact=artifact)
            rain = predict_eta(30.0, 15.0, zone, hour, day_of_week=2, rainfall_mm=15.0, artifact=artifact)
            profile.append({
                "zone_id": zone,
                "hour": f"{hour:02d}:00",
                "dry_multiplier": dry["traffic_multiplier_p50"],
                "rain_multiplier": rain["traffic_multiplier_p50"],
                "p90_dry_multiplier": dry["traffic_multiplier_p90"],
            })

    payload = {
        "model_version": artifact["model_version"],
        "active_model": artifact["active_model"],
        "method": artifact["method"],
        "metrics": artifact["metrics"],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "zone_hourly_profile": profile,
    }
    PUBLISHED_PROFILE_PATH.parent.mkdir(parents=True, exist_ok=True)
    PUBLISHED_PROFILE_PATH.write_text(json.dumps(payload, indent=2))


if __name__ == "__main__":
    train_eta_model()

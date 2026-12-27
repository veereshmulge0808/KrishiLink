"""Tests for the KrishiLink ML pipelines. None of them write into the project's artifacts."""

from __future__ import annotations

from datetime import date, timedelta
import sqlite3

import joblib
import numpy as np
import pandas as pd
import pytest

from integration.ml_client import MLClient
from ml import run as pipeline
from ml import step5_publish
from ml.config import HUBS, REFERENCE_MARKET
from ml.step1_ingest import _read_app_orders, ingest_market_prices, ingest_orders
from ml.step2_features import build_demand_inference_rows, build_price_inference_rows
from ml.step3_price_model import (
    PRICE_ARTIFACT_PATH,
    compute_published_target,
    predict_price_bands,
    predict_reference_bands,
)
from ml.step4_demand_model import DEMAND_ARTIFACT_PATH, predict_demand_and_curves
from ml.step4b_eta_model import predict_eta, predict_eta_batch, train_eta_model
from scripts.import_mandi_prices import merge_into_store, normalise_rows


# --- Data import -----------------------------------------------------------
def _raw(**overrides) -> dict:
    row = {
        "State": "Karnataka", "District": "Bangalore", "Market": "Binny Mill (F&V), Bangalore APMC",
        "Commodity": "Tomato", "Arrival_Date": "05/12/2026",
        "Min_Price": "1000", "Max_Price": "3000", "Modal_Price": "2000",
    }
    return {**row, **overrides}


def test_import_normalises_names_units_and_day_first_dates() -> None:
    rows = normalise_rows(
        pd.DataFrame(
            [
                _raw(),
                _raw(Modal_Price="2400", Arrival_Date="2026-12-05"),  # second variety, ISO date
                _raw(State="Kerala"),
                _raw(Commodity="Sweet Potato"),  # must not be mistaken for potato
                _raw(Market="Unknown Town"),
            ]
        )
    )
    assert len(rows) == 1
    row = rows.iloc[0]
    assert (row["market"], row["crop_id"]) == ("Binny Mill", "tomato")
    assert row["date"] == pd.Timestamp("2026-12-05")
    assert row["modal_inr_per_kg"] == pytest.approx(22.0)


def test_store_merge_keeps_latest_source_and_is_repeatable(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr("scripts.import_mandi_prices.STORE_PATH", tmp_path / "none.csv.gz")
    store = tmp_path / "prices.csv.gz"
    merge_into_store([normalise_rows(pd.DataFrame([_raw()]))], store)
    merged = merge_into_store([normalise_rows(pd.DataFrame([_raw(Modal_Price="2500")]))], store)
    assert merged["modal_inr_per_kg"].tolist() == [25.0]
    first = store.read_bytes()
    merge_into_store([], store)
    assert store.read_bytes() == first


def test_ingest_drops_unit_slips_and_future_rows(tmp_path) -> None:
    days = pd.date_range("2026-01-01", periods=20)
    prices = pd.DataFrame({"date": days, "market": "Kolar", "crop_id": "tomato", "modal_inr_per_kg": 20.0})
    prices.loc[10, "modal_inr_per_kg"] = 200.0
    path = tmp_path / "p.csv"
    prices.to_csv(path, index=False)
    clean, stats = ingest_market_prices(path, as_of_date=date(2026, 1, 15))
    assert stats["dropped_unit_slips"] == 1
    assert stats["dropped_future_rows"] == 5
    assert clean["modal_inr_per_kg"].max() == 20.0


# --- No lookahead ----------------------------------------------------------
def test_price_features_ignore_prices_from_delivery_day_on(bundle, recent_prices) -> None:
    delivery = date(2026, 3, 10)
    before = build_price_inference_rows(recent_prices, bundle.holidays, delivery)
    changed = recent_prices.copy()
    changed.loc[changed["date"] >= pd.Timestamp(delivery), "modal_inr_per_kg"] = 999.0
    pd.testing.assert_frame_equal(before, build_price_inference_rows(changed, bundle.holidays, delivery))


def test_demand_features_ignore_orders_from_delivery_day_on(bundle) -> None:
    delivery = date(2026, 11, 10)
    args = (bundle.weather, bundle.holidays, bundle.market_prices, delivery)
    before = build_demand_inference_rows(bundle.orders, *args)
    changed = bundle.orders.copy()
    changed.loc[changed["delivery_date"] >= pd.Timestamp(delivery), "requested_kg"] = 1e6
    pd.testing.assert_frame_equal(before, build_demand_inference_rows(changed, *args))


# --- Price model -----------------------------------------------------------
def test_published_target_ordering() -> None:
    low, high = compute_published_target(20.0, 25.0, 32.0)
    assert 20 <= low <= 25 <= high <= 32


def test_shipped_price_model_beats_last_price_rule() -> None:
    """The committed model must have won its own walk-forward test on real prices."""
    metrics = joblib.load(PRICE_ARTIFACT_PATH)["metrics"]
    for tier in ("fresh", "late"):
        result = metrics[tier]
        assert result["promoted"]
        assert result["model"]["pinball"] < result["baseline_last_price"]["pinball"]
        assert result["model"]["mae_inr"] <= result["baseline_last_price"]["mae_inr"]
        assert 0.80 <= result["model"]["coverage"] <= 0.95


def test_tier_follows_data_age_and_bands_widen(bundle, recent_prices, models) -> None:
    last = recent_prices[
        (recent_prices["crop_id"] == "tomato") & (recent_prices["market"] == REFERENCE_MARKET["tomato"])
    ]["date"].max()

    def tomato(days_later: int) -> pd.Series:
        day = (last + pd.Timedelta(days=days_later)).date()
        return predict_reference_bands(recent_prices, bundle.holidays, day, models.price).loc["tomato"]

    fresh, late, old = tomato(1), tomato(21), tomato(200)
    assert (fresh["tier"], late["tier"], old["tier"]) == ("fresh", "late", "seasonal")
    assert (fresh["data_age_days"], late["data_age_days"], old["data_age_days"]) == (1, 21, 200)
    assert late["p90"] - late["p10"] > fresh["p90"] - fresh["p10"]


def test_price_records_cover_every_hub_and_mark_organic_as_derived(bundle, models) -> None:
    prices = bundle.market_prices
    art = joblib.load(PRICE_ARTIFACT_PATH)
    bands = predict_price_bands(prices, bundle.holidays, date(2026, 4, 10), artifact=art)
    assert len(bands) == 55  # 5 hubs x 11 active crops
    assert all(b.p10 <= b.p50 <= b.p90 for b in bands)
    at_main = {b.crop_id: b for b in bands if b.hub_id == "hub_blr_main"}
    assert at_main["tomato_organic"].pricing_mode == "derived_premium"
    assert at_main["tomato_organic"].p50 > at_main["tomato"].p50
    assert at_main["tomato"].last_price_date < date(2026, 4, 10)


# --- Demand model ----------------------------------------------------------
def test_demand_model_beats_weekday_average(models) -> None:
    metrics = models.demand["metrics"]
    assert metrics["promoted"]
    assert metrics["model_wape_pct"] < metrics["baseline_wape_pct"]
    assert 0.78 <= metrics["model_coverage"] <= 0.95


def test_curves_add_up_and_new_pairs_are_cold_start(bundle, models) -> None:
    orders = bundle.orders[~((bundle.orders["hub_id"] == "hub_kolar") & (bundle.orders["crop_id"] == "capsicum"))]
    history = {k: v for k, v in models.demand["history_days"].items() if k != ("hub_kolar", "capsicum")}
    forecasts, curves = predict_demand_and_curves(
        orders, bundle.weather, bundle.holidays, bundle.market_prices, date.today() + timedelta(days=1),
        artifact={**models.demand, "history_days": history},
    )
    cold = [f for f in forecasts if f.is_cold_start]
    assert [(f.hub_id, f.crop_id) for f in cold] == [("hub_kolar", "capsicum")]
    for hub_id in HUBS:
        total = sum(f.q50_kg for f in forecasts if f.hub_id == hub_id and not f.is_cold_start)
        curve = [c for c in curves if c.hub_id == hub_id]
        # Kitchens are served from 8:30 to 11:30. Nothing is delivered before, everything by the end
        assert (curve[0].hour_ist, curve[0].q50_kg, curve[-1].hour_ist) == ("08:30", 0.0, "11:30")
        assert np.isclose(total, curve[-1].q50_kg, atol=0.05)


# --- App database ----------------------------------------------------------
@pytest.fixture
def app_db(tmp_path) -> str:
    path = tmp_path / "app.db"
    with sqlite3.connect(path) as db:
        db.executescript(
            """
            CREATE TABLE hubs (id TEXT, name TEXT);
            CREATE TABLE crops (id TEXT, slug TEXT);
            CREATE TABLE orders (id TEXT, delivery_hub_id TEXT, delivery_date DATE, status TEXT);
            CREATE TABLE order_items (order_id TEXT, crop_id TEXT, qty_kg NUMERIC, confirmed_kg NUMERIC);
            CREATE TABLE price_forecasts (date DATE, crop_id TEXT, market TEXT, p10 NUMERIC, p50 NUMERIC,
                p90 NUMERIC, model_version TEXT, created_at DATETIME);
            CREATE TABLE demand_forecasts (date DATE, hub_id TEXT, crop_id TEXT, q10 NUMERIC, q50 NUMERIC,
                q90 NUMERIC, model_version TEXT, created_at DATETIME);
            INSERT INTO hubs VALUES ('h1', 'Yeshwanthpur Main Hub'), ('h2', 'HSR Layout City Hub');
            INSERT INTO crops VALUES ('c1', 'tomato'), ('c2', 'french-beans');
            INSERT INTO orders VALUES ('o1', 'h1', '2026-12-01', 'DELIVERED'), ('o2', 'h1', '2026-12-03', 'PLACED'),
                ('o3', 'h1', '2026-12-02', 'CANCELLED');
            INSERT INTO order_items VALUES ('o1', 'c1', 40, 40), ('o2', 'c1', 25, 0), ('o3', 'c1', 99, 0);
            """
        )
    return f"sqlite:///{path}"


def test_app_orders_fill_missing_days_with_zero_and_skip_cancelled(app_db) -> None:
    orders = _read_app_orders(app_db).sort_values("delivery_date")
    assert orders["requested_kg"].tolist() == [40.0, 0.0, 25.0]
    assert set(orders["hub_id"]) == {"hub_blr_main"}
    # Three days is far too little to learn from, so the simulated file is used and labelled.
    assert ingest_orders(db_url=app_db)[2] == "simulated"


def test_publish_to_database_replaces_the_day(app_db, bundle, models) -> None:
    day = date(2026, 4, 10)
    bands = predict_price_bands(bundle.market_prices, bundle.holidays, day, joblib.load(PRICE_ARTIFACT_PATH))
    forecasts, _ = predict_demand_and_curves(
        bundle.orders, bundle.weather, bundle.holidays, bundle.market_prices, day, models.demand
    )
    for _ in range(2):  # running the job twice must not duplicate rows
        counts = step5_publish.publish_to_database(app_db, day, bands, forecasts)
    assert counts == {"price_forecasts": 2, "demand_forecasts": 4}
    with sqlite3.connect(app_db.removeprefix("sqlite:///")) as db:
        assert db.execute("SELECT COUNT(*) FROM price_forecasts").fetchone() == (2,)


# --- Daily run and client --------------------------------------------------
def test_daily_run_publishes_and_client_flags_stale(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(step5_publish, "PUBLISHED_DIR", tmp_path)
    monkeypatch.setattr("ml.step1_ingest.DATA_PROCESSED_DIR", tmp_path)
    tomorrow = date.today() + timedelta(days=1)
    result = pipeline.run_daily(tomorrow)
    assert (result["price_bands"], result["demand_forecasts"]) == (55, 50)

    client = MLClient(tmp_path)
    live = client.get_price_bands(tomorrow, hub_id="hub_blr_main")
    assert live["is_stale"] is False and len(live["items"]) == 11
    far = tomorrow + timedelta(days=60)
    assert client.get_price_bands(far, hub_id="hub_blr_main")["is_stale"] is True
    assert client.get_demand_dashboard(far)["is_available"] is False


# --- ETA -------------------------------------------------------------------
def test_eta_model_beats_baseline_and_p90_is_honest(tmp_path) -> None:
    art = train_eta_model(save_path=tmp_path / "eta.joblib")
    assert art["metrics"]["promoted"]
    assert art["metrics"]["model_p90_on_time"] >= 0.88


def test_eta_batch_matches_single_and_rush_hour_is_slower() -> None:
    legs = [
        {"osrm_base_minutes": 30, "distance_km": 15, "zone_id": "bengaluru_central", "hour": h, "day_of_week": 2}
        for h in (5, 9)
    ]
    batch = predict_eta_batch(legs)
    assert batch[0] == predict_eta(**legs[0])
    assert batch[1]["eta_minutes"] > batch[0]["eta_minutes"]
    assert all(b["eta_p90_minutes"] >= b["eta_minutes"] for b in batch)

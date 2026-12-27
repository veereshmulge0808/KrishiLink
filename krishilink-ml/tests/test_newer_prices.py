"""A mandi price that arrives after midnight still reaches that day's price suggestion."""

from datetime import date, timedelta
import json

import joblib
import pandas as pd
import pytest

from integration import api_server
from ml import run, step1_ingest, step5_publish

TODAY = date(2026, 12, 4)
TOMORROW = TODAY + timedelta(days=1)


@pytest.fixture
def service(tmp_path, monkeypatch, models):
    """The forecast service on its own folders, with the real price history up to 3 December."""
    prices = tmp_path / "mandi_prices.csv.gz"
    pd.read_csv(step1_ingest.current_source("mandi_prices.csv.gz")).query("date < '2026-12-04'").to_csv(prices, index=False)
    for name, art in (("PRICE", models.price), ("DEMAND", models.demand)):
        joblib.dump(art, tmp_path / f"{name}.joblib")
        monkeypatch.setattr(run, f"{name}_ARTIFACT_PATH", tmp_path / f"{name}.joblib")
    source = step1_ingest.current_source
    for module in (run, step1_ingest):
        monkeypatch.setattr(module, "current_source", lambda name: prices if name == prices.name else source(name))
    for module in (api_server, step5_publish):
        monkeypatch.setattr(module, "PUBLISHED_DIR", tmp_path / "published")
    monkeypatch.setattr(step1_ingest, "DATA_PROCESSED_DIR", tmp_path)
    monkeypatch.setattr(run, "refresh_sources", dict)
    monkeypatch.setattr(api_server, "refresh_prices", lambda days_back: "nothing new")
    monkeypatch.setattr(api_server, "_prices_checked_at", float("-inf"))
    monkeypatch.delenv("ML_DATABASE_URL", raising=False)
    return prices


def tomato(folder) -> dict:
    bands = json.loads((folder / TOMORROW.isoformat() / "price_bands.json").read_text())
    return next(band for band in bands if band["crop_id"] == "tomato" and band["hub_id"] == "hub_blr_main")


def add_price(prices, price: float) -> None:
    row = {"date": TODAY.isoformat(), "market": "Binny Mill", "crop_id": "tomato",
           "min_inr_per_kg": price, "max_inr_per_kg": price, "modal_inr_per_kg": price}
    pd.concat([pd.read_csv(prices), pd.DataFrame([row])]).to_csv(prices, index=False)


def test_a_morning_price_changes_the_suggestion(service, tmp_path) -> None:
    folder = tmp_path / "published"
    assert api_server.publish_if_missing(TOMORROW)
    before = tomato(folder)
    assert before["last_price_date"] == "2026-12-03"
    assert not api_server.publish_newer_prices(TOMORROW), "nothing new, so nothing to publish"

    morning = round(before["last_price_inr_per_kg"] * 1.2, 2)
    add_price(service, morning)
    assert not api_server.publish_if_missing(TOMORROW)
    assert api_server.publish_newer_prices(TOMORROW)
    after = tomato(folder)
    assert (after["last_price_date"], after["last_price_inr_per_kg"]) == ("2026-12-04", morning)
    assert after["p50"] > before["p50"]
    assert not api_server.publish_newer_prices(TOMORROW), "the same price is not published twice"


def test_the_market_is_asked_once_an_hour(service, monkeypatch) -> None:
    api_server.publish_if_missing(TOMORROW)
    asked, clock = [], [0.0]
    monkeypatch.setattr(api_server, "refresh_prices", lambda days_back: asked.append(days_back))
    monkeypatch.setattr(api_server.time, "monotonic", lambda: clock[0])
    for clock[0] in (0, 900, 1800, 2700, 3600):
        api_server.publish_newer_prices(TOMORROW)
    assert len(asked) == 2

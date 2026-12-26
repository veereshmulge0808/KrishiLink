"""The service trains again by itself, but only when there is something new to learn."""

from datetime import date, datetime, timedelta, timezone
import sqlite3
from types import SimpleNamespace

import joblib
import pandas as pd
import pytest

from integration import api_server
from ml import run
from ml.step1_ingest import ingest_orders

NOW = datetime(2027, 1, 20, 12, tzinfo=timezone.utc)
OLD_PRICE = "2026-12-03"


def app_database(path, days: list[date]) -> str:
    """An app database in which one kitchen ordered tomatoes for each of the days."""
    with sqlite3.connect(path) as db:
        db.executescript(
            """
            CREATE TABLE hubs (id TEXT, name TEXT);
            CREATE TABLE crops (id TEXT, slug TEXT);
            CREATE TABLE orders (id TEXT, delivery_hub_id TEXT, delivery_date DATE, status TEXT);
            CREATE TABLE order_items (order_id TEXT, crop_id TEXT, qty_kg NUMERIC, confirmed_kg NUMERIC);
            INSERT INTO hubs VALUES ('h1', 'Yeshwanthpur Main Hub');
            INSERT INTO crops VALUES ('c1', 'tomato');
            """
        )
        db.executemany("INSERT INTO orders VALUES (?, 'h1', ?, 'DELIVERED')", [(str(i), day.isoformat()) for i, day in enumerate(days)])
        db.executemany("INSERT INTO order_items VALUES (?, 'c1', 40, 40)", [(str(i),) for i in range(len(days))])
    return f"sqlite:///{path}"


def every_day(count: int, last: date) -> list[date]:
    return [last - timedelta(days=i) for i in range(count)]


@pytest.fixture
def service(tmp_path, monkeypatch):
    """Sets what the models have seen and what is new, and counts the training runs."""
    runs: list = []

    def prepare(trained_days_ago=8, newest_price=OLD_PRICE, demand=("simulated", "2026-12-22"), order_days=()):
        joblib.dump(
            {"trained_at": (NOW - timedelta(days=trained_days_ago)).isoformat(), "trained_through": OLD_PRICE}, tmp_path / "price.joblib"
        )
        joblib.dump({"orders_source": demand[0], "trained_through": demand[1]}, tmp_path / "demand.joblib")
        pd.DataFrame({"date": [OLD_PRICE, newest_price]}).to_csv(tmp_path / "prices.csv.gz", index=False)
        if order_days:
            monkeypatch.setenv("ML_DATABASE_URL", app_database(tmp_path / "app.db", order_days))
        return runs

    monkeypatch.delenv("ML_DATABASE_URL", raising=False)
    monkeypatch.setattr(api_server, "PRICE_ARTIFACT_PATH", tmp_path / "price.joblib")
    monkeypatch.setattr(api_server, "DEMAND_ARTIFACT_PATH", tmp_path / "demand.joblib")
    monkeypatch.setattr(api_server, "current_source", lambda name: tmp_path / "prices.csv.gz")
    monkeypatch.setattr(api_server, "run_weekly", lambda db_url=None: runs.append(db_url))
    return prepare


@pytest.mark.parametrize(
    ("trained_days_ago", "newest_price", "trains"),
    [(3, "2027-01-19", False), (8, OLD_PRICE, False), (8, "2027-01-19", True)],
)
def test_retrains_weekly_with_newer_prices(service, trained_days_ago, newest_price, trains) -> None:
    runs = service(trained_days_ago, newest_price)
    assert api_server.retrain_if_due(NOW) is trains
    assert len(runs) == int(trains)


@pytest.mark.parametrize(
    ("trained_days_ago", "demand", "days", "trains"),
    [
        (8, ("simulated", "2026-12-22"), 60, True),  # the first real orders
        (8, ("app_database", "2027-01-12"), 70, True),  # a week of new orders
        (8, ("app_database", "2027-01-20"), 70, False),  # nothing new
        (8, ("simulated", "2026-12-22"), 59, False),  # still too few
        (3, ("app_database", "2027-01-12"), 70, False),  # trained this week
    ],
)
def test_retrains_weekly_on_new_orders_without_new_prices(service, trained_days_ago, demand, days, trains) -> None:
    runs = service(trained_days_ago, demand=demand, order_days=every_day(days, NOW.date()))
    assert api_server.retrain_if_due(NOW) is trains
    assert len(runs) == int(trains)


def test_sixty_order_days_means_days_with_orders(tmp_path) -> None:
    far_apart = app_database(tmp_path / "far.db", [date(2026, 9, 1), date(2026, 12, 1)])
    assert ingest_orders(db_url=far_apart)[2] == "simulated"
    sixty = app_database(tmp_path / "sixty.db", every_day(60, date(2026, 12, 1)))
    assert ingest_orders(db_url=sixty)[2] == "app_database"


def test_training_leaves_out_days_still_open_for_orders(tmp_path, monkeypatch) -> None:
    tomorrow = date.today() + timedelta(days=1)
    seen = {}
    result = {"model_version": "test", "metrics": {}}
    monkeypatch.setattr(run, "run_ingest", lambda **options: SimpleNamespace(
        market_prices=None, weather=None, holidays=None, orders_source="app_database",
        orders=ingest_orders(db_url=options["db_url"], as_of_date=options["as_of_date"])[0]))
    monkeypatch.setattr(run, "train_price_model", lambda *_: result)
    monkeypatch.setattr(run, "train_demand_model", lambda orders, *_: seen.update(last=orders["delivery_date"].max()) or result)
    monkeypatch.setattr(run, "train_eta_model", lambda: result)
    run.run_weekly(db_url=app_database(tmp_path / "app.db", every_day(70, tomorrow)))
    assert seen["last"].date() == date.today()

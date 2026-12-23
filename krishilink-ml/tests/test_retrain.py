"""The service trains again by itself, but only when there is something new to learn."""

from datetime import datetime, timedelta, timezone

import joblib
import pandas as pd
import pytest

from integration import api_server

NOW = datetime(2027, 1, 20, tzinfo=timezone.utc)


@pytest.mark.parametrize(
    ("trained_days_ago", "newest_price", "trains"),
    [(3, "2027-01-19", False), (8, "2026-12-03", False), (8, "2027-01-19", True)],
)
def test_retrains_weekly_only_with_newer_prices(tmp_path, monkeypatch, trained_days_ago, newest_price, trains) -> None:
    model = tmp_path / "price_model.joblib"
    joblib.dump({"trained_at": (NOW - timedelta(days=trained_days_ago)).isoformat(), "trained_through": "2026-12-03"}, model)
    prices = tmp_path / "mandi_prices.csv.gz"
    pd.DataFrame({"date": ["2026-12-03", newest_price]}).to_csv(prices, index=False)
    runs = []
    monkeypatch.setattr(api_server, "PRICE_ARTIFACT_PATH", model)
    monkeypatch.setattr(api_server, "current_source", lambda name: prices)
    monkeypatch.setattr(api_server, "run_weekly", lambda db_url=None: runs.append(db_url))

    assert api_server.retrain_if_due(NOW) is trains
    assert len(runs) == int(trains)

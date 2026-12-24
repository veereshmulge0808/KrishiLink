"""Shared data and small models, trained once per test run."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pandas as pd
import pytest

from ml.step1_ingest import run_ingest
from ml.step3_price_model import train_price_model
from ml.step4_demand_model import train_demand_model


@pytest.fixture(scope="session")
def bundle():
    return run_ingest(save_processed=False)


@pytest.fixture(scope="session")
def recent_prices(bundle) -> pd.DataFrame:
    """Three crops since 2023: enough to exercise every tier quickly."""
    prices = bundle.market_prices
    return prices[prices["crop_id"].isin(["tomato", "onion", "brinjal"]) & (prices["date"] >= "2023-01-01")]


@pytest.fixture(scope="session")
def models(bundle, recent_prices, tmp_path_factory) -> SimpleNamespace:
    folder: Path = tmp_path_factory.mktemp("models")
    return SimpleNamespace(
        price=train_price_model(recent_prices, bundle.holidays, save_path=folder / "price.joblib"),
        demand=train_demand_model(
            bundle.orders, bundle.weather, bundle.holidays, bundle.market_prices, save_path=folder / "demand.joblib"
        ),
    )

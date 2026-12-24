"""Step 2: Feature engineering with a strict 6:00 PM Day t cutoff (no lookahead)."""

from __future__ import annotations

from datetime import date
from typing import Iterable, List

import numpy as np
import pandas as pd

from ml.config import ACTIVE_TRAINABLE_CROPS, HUBS, REFERENCE_MARKET

MARKET_CATEGORIES: List[str] = sorted(
    {*REFERENCE_MARKET.values(), "Kolar", "Chikkaballapur", "Chintamani", "Ramanagara", "Bangarpet",
     "Malur", "Mulbagal", "Srinivasapur", "Doddaballapur", "Hoskote", "Gauribidanur"}
)
_CROP_CATEGORIES = sorted(ACTIVE_TRAINABLE_CROPS)
_HUB_CATEGORIES = sorted(HUBS.keys())

_MOMENTUM_LAGS = (1, 2, 3, 5, 10, 20)
_LEVEL_WINDOWS = (3, 7, 14, 30, 60)
_FEEDER_WINDOWS = (1, 3, 7)
MIN_SERIES_OBSERVATIONS = 200  # a market needs this many prices for a crop to be used for training

PRICE_FEATURE_COLS: List[str] = [
    "crop_cat",
    "market_cat",
    "gap_days",  # days from the last real price to the delivery date
    "last_log_price",
    *[f"momentum_{k}" for k in _MOMENTUM_LAGS],
    *[f"vs_mean_{k}" for k in _LEVEL_WINDOWS],
    "volatility_10",
    "volatility_30",
    "mean_abs_move_10",
    "unchanged_share_10",
    "reversal_share_20",
    "feeder_gap",  # nearby markets versus their usual distance from this market
    "feeder_gap_max",
    "feeder_gap_min",
    "feeder_count",
    *[f"feeder_momentum_{k}" for k in _FEEDER_WINDOWS],
    "price_rank_1y",
    "day_of_week",
    "last_day_of_week",
    "season_sin",
    "season_cos",
    "is_holiday",
]

DEMAND_FEATURE_COLS: List[str] = [
    "hub_cat",
    "crop_cat",
    "ratio_lag_1",
    "ratio_lag_7",
    "ratio_lag_14",
    "ratio_mean_3",
    "ratio_mean_7",
    "ratio_mean_28",
    "ratio_same_weekday",
    "ratio_std_14",
    "log_base",
    "rain_mm",
    "temp_mean_c",
    "day_of_week",
    "month",
    "festival_today",
    "festival_tomorrow",
    "days_to_festival",
    "price_vs_usual",
]


# ---------------------------------------------------------------------------
# Prices
# ---------------------------------------------------------------------------
def _market_state(prices: pd.Series, feeders: pd.DataFrame, calendar: pd.DatetimeIndex) -> pd.DataFrame:
    """Everything known about one market's price at the end of each calendar day."""
    log_price = np.log(prices)
    move = log_price.diff()
    state = pd.DataFrame(index=prices.index)
    state["last_log_price"] = log_price
    state["last_date"] = prices.index
    for k in _MOMENTUM_LAGS:
        state[f"momentum_{k}"] = log_price - log_price.shift(k)
    for k in _LEVEL_WINDOWS:
        state[f"vs_mean_{k}"] = log_price - log_price.rolling(k, min_periods=2).mean()
    state["volatility_10"] = move.rolling(10, min_periods=4).std()
    state["volatility_30"] = move.rolling(30, min_periods=8).std()
    state["mean_abs_move_10"] = move.abs().rolling(10, min_periods=4).mean()
    state["unchanged_share_10"] = (move == 0).astype(float).rolling(10, min_periods=3).mean()
    state["reversal_share_20"] = (move * move.shift(1) < 0).astype(float).rolling(20, min_periods=6).mean()
    state = state.reindex(calendar).ffill()

    own = state["last_log_price"].astype(float)
    distance = feeders.sub(own, axis=0)
    unusual = distance - distance.rolling(60, min_periods=15).mean()
    state["feeder_gap"] = unusual.median(axis=1)
    state["feeder_gap_max"] = unusual.max(axis=1)
    state["feeder_gap_min"] = unusual.min(axis=1)
    state["feeder_count"] = feeders.notna().sum(axis=1)
    for k in _FEEDER_WINDOWS:
        state[f"feeder_momentum_{k}"] = (feeders - feeders.shift(k)).mean(axis=1)
    state["price_rank_1y"] = own.rolling(365, min_periods=60).rank(pct=True)
    return state


def build_price_states(market_prices: pd.DataFrame, until: date | None = None) -> pd.DataFrame:
    """End-of-day price state for every (crop, market) pair and calendar day."""
    df = market_prices
    if until is not None:
        df = df[df["date"] <= pd.Timestamp(until)]
    end = pd.Timestamp(until) if until is not None else df["date"].max()
    calendar = pd.date_range(df["date"].min(), end, freq="D")

    frames = []
    for crop_id, crop_prices in df.groupby("crop_id"):
        wide = crop_prices.pivot(index="date", columns="market", values="modal_inr_per_kg")
        recent_log = np.log(wide.reindex(calendar)).ffill(limit=7)
        for market in wide.columns:
            series = wide[market].dropna()
            is_reference = market == REFERENCE_MARKET[str(crop_id)]
            if market not in MARKET_CATEGORIES or (len(series) < MIN_SERIES_OBSERVATIONS and not is_reference):
                continue
            state = _market_state(series, recent_log.drop(columns=market), calendar)
            state["crop_id"] = crop_id
            state["market"] = market
            state["as_of"] = calendar
            frames.append(state.reset_index(drop=True))
    return pd.concat(frames, ignore_index=True)


def _add_delivery_features(df: pd.DataFrame, holidays: pd.DataFrame) -> pd.DataFrame:
    df["gap_days"] = (df["date"] - df["last_date"]).dt.days
    df["day_of_week"] = df["date"].dt.day_of_week
    df["last_day_of_week"] = df["last_date"].dt.day_of_week
    angle = 2 * np.pi * df["date"].dt.day_of_year / 365.25
    df["season_sin"] = np.sin(angle)
    df["season_cos"] = np.cos(angle)
    df["is_holiday"] = df["date"].isin(holidays["date"]).astype(int)
    df["crop_cat"] = pd.Categorical(df["crop_id"], categories=_CROP_CATEGORIES)
    df["market_cat"] = pd.Categorical(df["market"], categories=MARKET_CATEGORIES)
    df["is_reference"] = df["market"] == df["crop_id"].map(REFERENCE_MARKET)
    return df


def build_price_features(
    market_prices: pd.DataFrame,
    holidays: pd.DataFrame,
    horizons: Iterable[int] = (1,),
) -> pd.DataFrame:
    """
    Training rows. ``horizon`` is how many days before delivery the newest data was seen.

    The target is the log change from the last real price, so one model serves cheap and
    expensive crops alike.
    """
    states = build_price_states(market_prices)
    target = market_prices[["crop_id", "market", "date", "modal_inr_per_kg"]].rename(
        columns={"modal_inr_per_kg": "actual"}
    )
    frames = []
    for horizon in horizons:
        rows = target.assign(horizon=horizon, as_of=target["date"] - pd.Timedelta(days=horizon))
        frames.append(rows.merge(states, on=["crop_id", "market", "as_of"], how="inner"))
    df = pd.concat(frames, ignore_index=True)
    df = df.dropna(subset=["last_log_price", "volatility_10", "vs_mean_30"])
    df = _add_delivery_features(df, holidays)
    df["last_price"] = np.exp(df["last_log_price"].astype(float))
    df["target"] = np.log(df["actual"]) - df["last_log_price"]
    return df.sort_values(["date", "crop_id", "market", "horizon"]).reset_index(drop=True)


def build_price_inference_rows(
    market_prices: pd.DataFrame,
    holidays: pd.DataFrame,
    delivery_date: date,
) -> pd.DataFrame:
    """One row per crop for its reference market, using only prices before the delivery date."""
    target = pd.Timestamp(delivery_date)
    states = build_price_states(market_prices, until=(target - pd.Timedelta(days=1)).date())
    rows = states[states["as_of"] == target - pd.Timedelta(days=1)].copy()
    rows["date"] = target
    rows = _add_delivery_features(rows, holidays)
    rows = rows[rows["is_reference"]].copy()
    rows["last_price"] = np.exp(rows["last_log_price"].astype(float))
    return rows.sort_values("crop_id").reset_index(drop=True)


# ---------------------------------------------------------------------------
# Demand
# ---------------------------------------------------------------------------
def _price_vs_usual(market_prices: pd.DataFrame, days: pd.DatetimeIndex) -> pd.DataFrame:
    """Yesterday's price relative to its 60-day average: buyers order less when a crop is dear."""
    frames = []
    for crop_id, market in REFERENCE_MARKET.items():
        ref = market_prices[(market_prices["crop_id"] == crop_id) & (market_prices["market"] == market)]
        if ref.empty:
            continue
        level = ref.set_index("date")["modal_inr_per_kg"]
        level = level.reindex(pd.date_range(level.index.min(), max(days.max(), level.index.max()))).ffill()
        relative = (level / level.rolling(60, min_periods=10).mean()).shift(1).reindex(days)
        frames.append(pd.DataFrame({"crop_id": crop_id, "delivery_date": days, "price_vs_usual": relative.to_numpy()}))
    return pd.concat(frames, ignore_index=True)


def build_demand_features(
    orders: pd.DataFrame,
    weather: pd.DataFrame,
    holidays: pd.DataFrame,
    market_prices: pd.DataFrame,
    drop_target_na: bool = True,
) -> pd.DataFrame:
    """
    No-lookahead demand rows per hub and crop.

    The target is always ``requested_kg`` (never the supply-capped ``confirmed_kg``), divided
    by the pair's own recent level. That lets small and large hubs share one model.
    """
    days = pd.date_range(orders["delivery_date"].min(), orders["delivery_date"].max(), freq="D")
    frames = []
    for (hub_id, crop_id), g in orders.groupby(["hub_id", "crop_id"]):
        s = g.set_index("delivery_date")["requested_kg"].reindex(days)
        past = s.shift(1)
        f = pd.DataFrame({"hub_id": hub_id, "crop_id": crop_id, "delivery_date": days, "requested_kg": s.to_numpy()})
        weekday_lags = pd.concat([s.shift(7 * k) for k in (1, 2, 3, 4)], axis=1)
        base = past.rolling(28, min_periods=7).mean().clip(lower=1.0)
        f["base_kg"] = base.to_numpy()
        f["same_weekday_kg"] = weekday_lags.mean(axis=1).to_numpy()
        for lag in (1, 7, 14):
            f[f"ratio_lag_{lag}"] = (s.shift(lag) / base).to_numpy()
        for window in (3, 7):
            f[f"ratio_mean_{window}"] = (past.rolling(window, min_periods=2).mean() / base).to_numpy()
        f["ratio_mean_28"] = (base / past.rolling(84, min_periods=14).mean().clip(lower=1.0)).to_numpy()
        f["ratio_same_weekday"] = f["same_weekday_kg"] / f["base_kg"]
        f["ratio_std_14"] = (past.rolling(14, min_periods=5).std() / base).to_numpy()
        frames.append(f)
    df = pd.concat(frames, ignore_index=True)
    df["log_base"] = np.log(df["base_kg"])

    rain = weather.set_index("date")
    df["rain_mm"] = df["delivery_date"].map(rain["rainfall_mm"])
    df["temp_mean_c"] = df["delivery_date"].map(rain["temp_mean_c"])

    festivals = pd.DatetimeIndex(sorted(holidays.loc[holidays["demand_flag"] == 1, "date"]))
    df["festival_today"] = df["delivery_date"].isin(festivals).astype(int)
    df["festival_tomorrow"] = (df["delivery_date"] + pd.Timedelta(days=1)).isin(festivals).astype(int)
    position = festivals.searchsorted(df["delivery_date"])
    padded = festivals.append(pd.DatetimeIndex([pd.Timestamp("2200-01-01")]))
    df["days_to_festival"] = np.minimum((padded[position] - pd.DatetimeIndex(df["delivery_date"])).days, 14)

    df["day_of_week"] = df["delivery_date"].dt.day_of_week
    df["month"] = df["delivery_date"].dt.month
    df = df.merge(_price_vs_usual(market_prices, days), on=["crop_id", "delivery_date"], how="left")
    df["hub_cat"] = pd.Categorical(df["hub_id"], categories=_HUB_CATEGORIES)
    df["crop_cat"] = pd.Categorical(df["crop_id"], categories=_CROP_CATEGORIES)

    if drop_target_na:
        df = df.dropna(subset=["requested_kg", "base_kg", "ratio_lag_7"])
    return df.reset_index(drop=True)


def build_demand_inference_rows(
    orders: pd.DataFrame,
    weather: pd.DataFrame,
    holidays: pd.DataFrame,
    market_prices: pd.DataFrame,
    delivery_date: date,
) -> pd.DataFrame:
    """Rows for every hub and active crop, using only orders before the delivery date."""
    target = pd.Timestamp(delivery_date)
    history = orders[orders["delivery_date"] < target]
    scaffold = pd.DataFrame(
        [
            {"hub_id": hub, "crop_id": crop, "delivery_date": target, "requested_kg": np.nan, "confirmed_kg": np.nan}
            for hub in HUBS
            for crop in ACTIVE_TRAINABLE_CROPS
        ]
    )
    known_prices = market_prices[market_prices["date"] < target]
    feats = build_demand_features(
        pd.concat([history, scaffold], ignore_index=True), weather, holidays, known_prices, drop_target_na=False
    )
    return feats[feats["delivery_date"] == target].reset_index(drop=True)

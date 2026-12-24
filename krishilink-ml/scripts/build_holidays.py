"""Write the Karnataka public-holiday table with the real date of each festival every year."""

from __future__ import annotations

from datetime import date

import holidays
import pandas as pd

from ml.config import DATA_RAW_DIR

# Festivals that visibly lift household and hotel buying; other holidays only close markets.
DEMAND_FESTIVALS = ("Sankranti", "Ugadi", "Ganesh", "Dussehra", "Diwali", "Id-ul-Fitr", "Bakrid", "Rajyotsava")


def build(first_year: int = 2020, last_year: int = date.today().year + 1) -> pd.DataFrame:
    calendar = holidays.India(subdiv="KA", years=range(first_year, last_year + 1), language="en_IN")
    rows = [
        {"date": day.isoformat(), "name": name, "is_festival": 1, "demand_flag": int(any(k in name for k in DEMAND_FESTIVALS))}
        for day, name in sorted(calendar.items())
    ]
    df = pd.DataFrame(rows)
    df.to_csv(DATA_RAW_DIR / "holidays.csv", index=False)
    return df


if __name__ == "__main__":
    table = build()
    print(f"{len(table)} holidays, {int(table['demand_flag'].sum())} with a demand effect")

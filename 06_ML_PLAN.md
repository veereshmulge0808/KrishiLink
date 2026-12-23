# 06 — Forecasts

The forecasts support the admin's decision. They never publish a price or place an order by themselves.

## 1. Where we stand

| Model | Trained on | Result on unseen data | Useful today? |
|---|---|---|---|
| Price range, fresh data (up to 4 days old) | Real mandi prices | Average error ₹1.81/kg (6.9%), **equal to using the last price**. Its range is 11% better by pinball score and narrower (27% wide against 37%) | Yes, for the range |
| Price range, late data (up to 45 days) | Real mandi prices | Average error ₹4.57/kg against ₹5.35 for the last price, 15% better | With care |
| Price, older data | Real mandi prices | Seasonal estimate. Average error ₹8.18/kg, very wide range | Only as a rough guide |
| Demand per hub | **Simulated orders** | 9.0% error against 11.7% for a simple rule | Not proven |
| Travel time | **Simulated trips** | 1.72 minutes average error against 2.14 | Not proven |

- Results come from testing on later periods than the training data. Price tests run to 3 December 2026.
- The price range contains the real price about 88% of the time for fresh and late data. The target is 85%.
- Earlier documents reported a price error of 4.11%. That was measured on made-up prices and cannot be compared.
- Demand and travel-time results only show that the software works. The simulated data follows rules we wrote ourselves.

## 2. The biggest improvement: fresh prices

| Crops | Newest real price |
|---|---|
| Onion, tomato, potato | 3 December 2026 |
| Carrot, beans, cabbage, cauliflower, brinjal, green chilli, capsicum | 19–20 April 2026 |

So most suggestions today use the "late" or "seasonal" method. More tuning cannot fix old data.

**To do now:** get a free key from [data.gov.in](https://data.gov.in) and set `DATA_GOV_IN_API_KEY` for the ML service. It then downloads new prices before each daily forecast. The connection is written but has not been tested with a real key.

**Until then:** the admin phones the market each afternoon and publishes by hand. The Pricing screen shows the age of the data.

## 3. How the price model works

1. Clean the mandi prices: remove impossible values and unit mistakes.
2. For each crop use one Bengaluru market: the main yard for onion and potato, Binny Mill for the rest.
3. Choose the method by the age of the newest price: fresh, late or seasonal.
4. Predict a low, middle and high price with LightGBM. For fresh data the middle is simply the last price, because nothing tested better.
5. Adjust the range so that it holds the real price as often as it claims.
6. Use a new model only if it beats the simple rule on unseen data.

Organic tomato is the normal price plus 35%, an assumption until real organic prices exist. Coriander has no model.

**Range limits:** the published low and high are pulled 8% towards the middle, so they are slightly tighter than the tested range.

## 4. Learning from our own business

| Model | Changes to real data when | Still to build |
|---|---|---|
| Demand | The app database holds 60 different order days. It switches by itself if `ML_DATABASE_URL` is set | — |
| Travel time | We have several hundred real trip legs | Reading recorded trips from the database |
| Price | Now | Using our own buying and selling prices as an extra input |

During the pilot, plan quantities from confirmed orders and not from the demand forecast. Suggested buying equals the middle forecast with no extra buffer.

## 5. Running it

Run these inside `krishilink-ml/`, using the project's Python environment.

| Command | What it does |
|---|---|
| `python -m ml.run --daily` | Download new data, forecast tomorrow |
| `python -m ml.run --daily --offline` | The same without downloads |
| `python -m ml.run --weekly` | Retrain all models (about one minute) |
| `python -m scripts.import_mandi_prices --files a.csv` | Add mandi prices from a file |
| `python -m scripts.build_holidays` | Rebuild the holiday table |
| `python -m pytest` | Tests |

While the ML service runs, it checks every 15 minutes that tomorrow's forecast exists and creates it if not. Weekly retraining needs a scheduled job on the server.

| Variable | Purpose |
|---|---|
| `DATA_GOV_IN_API_KEY` | Daily mandi prices |
| `ML_DATABASE_URL` | Read real orders, write forecasts to the app database |
| `ML_AUTO_PUBLISH` | `false` turns off the automatic daily forecast |

## 6. Rules

- Show the age and source of data next to every suggestion.
- A person approves every price. A changed price needs a reason.
- Report results per crop and against the simple rule, not only an average.
- Never mix simulated and real results in one number.
- Check weekly: forecast against published and market price, and how often the range was right. If the range is right less than 70% of the time for a week, publish by hand and retrain.

## 7. Next, in order

1. Daily price key.
2. Compare suggestion, published price and kitchen bills during the ten trial runs.
3. Travel times from real trips.
4. Demand from real orders after 60 order days.
5. Expected supply per village, once a season of listings exists.

Later, if there is a clear need: a language model could turn a spoken Kannada listing into a draft that the farmer confirms. Any provider would do. It must never save without confirmation, and numbers must come from the database.

## 8. Data credits

- **Prices:** AGMARKNET, Ministry of Agriculture & Farmers Welfare, Government of India, through data.gov.in, under the Government Open Data License – India. History came from public compilations: [mandi-india-daily-prices-2001-2026](https://huggingface.co/datasets/DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026) (compiled by Manas Khandelwal, [Kaggle](https://www.kaggle.com/datasets/khandelwalmanas/daily-commodity-prices-india)) and [india-onion-tomato-potato-mandi-prices](https://www.kaggle.com/datasets/adrianmcmahon/india-onion-tomato-potato-mandi-prices).
- **Weather:** [Open-Meteo](https://open-meteo.com). Check its terms before commercial use.
- **Holidays:** the Python `holidays` package.
- `data/raw/orders_daily.csv`, `data/raw/trip_legs.csv` and `data/raw_synthetic_backup/` are simulated.

# SafeRide NYC

**2nd CUNY AI Innovation Challenge, Fall 2026**
Track 3: AI Data Science | Theme: AI for Justice, Policy & Equity

Website: https://sites.google.com/view/bingchilling-datascience/home

## Team (LaGuardia Community College)
- Phyo Syn
- Xinlan Sun
- Jiaxin Lei
- Chenxu Sun

## Problem
Millions of New Yorkers ride the subway every day, but riders and community organizations have little clear,
fair information about when and where safety incidents are most likely. Raw incident counts make the busiest
stations look the most dangerous simply because more people pass through them.

## Our Solution
We combine NYPD subway complaint data with MTA ridership and daily weather to (Staten Island is excluded because
it is served by the Staten Island Railway, not the NYC Subway):
1. Compare stations fairly using **incidents per 100,000 riders**, by time of day.
2. Predict **daily subway incidents per borough** from weather, calendar, and ridership.
3. Show higher-risk stations that are **far from homeless drop-in centers**, to help plan outreach.

## Data Sources
| Dataset | Source | Use |
|---|---|---|
| NYPD Complaint Data Historic and Year to Date | NYC Open Data | Subway incidents (premises type "TRANSIT - NYC SUBWAY") |
| MTA Subway Hourly Ridership (2020 to 2024, Beginning 2025) | NY State Open Data | Daily ridership by borough, ridership by station and hour |
| Historical weather, Central Park | Open-Meteo | Daily high and low temperature, rain, snow |
| Directory of Homeless Drop-In Centers | NYC Open Data | Social services layer |

**Time period:** May 2023 to the latest 2026 date available in all sources.
**Train:** May 2023 to Dec 2025. **Test:** 2026 (held out, used once).

## Method
1. **Data** (`notebooks/01_data_download_cleaning.ipynb`): downloads only the rows we need through the Socrata API,
   cleans dates, boroughs, and coordinates, builds a full borough-by-day table (including zero-incident days),
   and matches each incident to the nearest station within 300 m. Station ridership by hour is estimated
   from 10 sample weeks scaled to real borough totals, because the full query times out on the MTA server.
2. **EDA** (`notebooks/02_eda.ipynb`): patterns by hour, weekday, month, weather, and borough, comparing raw
   counts with per-rider rates. Training period only.
3. **Model** (`notebooks/03_model.ipynb`): compares a baseline, Poisson regression, random forest, and gradient
   boosting with time-series cross-validation, then reports final results on 2026. Includes a fairness check
   by borough and an interpretable rate model (rate ratios for temperature, rain, snow, holidays).
4. **App** (`app/app.py`): Streamlit dashboard with the station map, service gap table, and model results.

## Key Findings (May 2023 to Sep 2026, 93,925 subway complaints)

**1. Most of the growth in subway "crime" is enforcement, not harm to riders.**
Enforcement complaints (mostly fare evasion, plus administrative code, drugs, weapons) rose from 19,181 in 2024
to 27,566 in 2025, while crimes against riders (assault, robbery, larceny, harassment, sex crimes) went from
6,683 to 6,256. We therefore use **crimes against riders** as our safety measure.

![Enforcement vs crimes against riders](images/00_enforcement_vs_rider_crimes.png)

**2. Late night is by far the riskiest time per rider.**
Late night (12am to 6am) has about 2.8 crimes against riders per 100,000 riders, roughly **9 times** the morning
rush rate (0.32).

![Time of day](images/06_time_of_day_rate.png)

**3. The busiest stations are not the riskiest per rider.**
Only 2 stations appear in both the top 12 by raw count and the top 12 by rate per rider. Times Sq has the most
incidents, but Broadway Junction and 149 St-Grand Concourse have the highest rates per rider.

![Stations: raw count vs per rider](images/05_stations_raw_vs_rate.png)

**4. Fewer riders, higher risk per rider.** Compared with Monday, the rate per rider is about 45% higher on
Saturday and 68% higher on Sunday, and 40% higher on federal holidays. Each inch of rain raises it about 11% and
each inch of snow about 8%. Temperature had no significant effect. These are the times when stations are
emptier, which matches the urban planning idea of "eyes on the street": fewer people around means less
natural supervision.

**5. The Bronx has the highest rate per rider** (about 1.0 per 100,000 riders, vs 0.43 in Manhattan), even though
Manhattan has the most incidents.

**6. Prediction model: honest result.** On 2026 data the model was never trained on, a simple borough and weekday
average (MAE 1.96 incidents per borough-day) was as accurate as Poisson regression (1.99), random forest (2.04),
and gradient boosting (2.06). A perfect model would still have an error of about 1.63 because daily counts are
small and random. Our models are close to that floor, so the main value is explaining **how conditions change
the rate per rider**, not exact daily forecasts. The model under-predicts the Bronx the most, which we report
as a fairness concern.

**7. Support services.** NYC lists only 8 homeless drop-in centers. Several higher-risk terminal stations,
such as Coney Island-Stillwell Av, Far Rockaway-Mott Av, and Wakefield-241 St, are 10 or more km from the nearest one.

## Ethics and Limitations
1. NYPD complaints only include **reported** incidents, and places with more police presence may record more.
2. Results show **correlation, not causation**.
3. One weather station represents the whole city.
4. Ridership is estimated from fare taps and excludes fare evasion.
5. 2026 data is partial because NYPD publishes it quarterly.
6. The tool is for trip planning and placing support services. It should not be used to label neighborhoods
   or the people who live in them.

## How to Run
**Google Colab:** open a notebook from `notebooks/` in Colab and run all cells in order (01, then 02, then 03).
The first cell clones this repo so all notebooks share the same `data/processed` folder.
After running 01, commit `data/processed/` back to GitHub so teammates can skip the download.

**Locally:**
```bash
pip install -r requirements.txt
jupyter notebook notebooks/          # run 01, 02, 03 in order
streamlit run app/app.py
```

## Repository Structure
```
notebooks/   01 data, 02 EDA, 03 model
app/         Streamlit dashboard
data/processed/   small cleaned files created by notebook 01
images/      charts saved by notebooks 02 and 03
```

## SafeRide Explorer web application

The React + TypeScript interactive subway explorer is in [`saferide-explorer/`](saferide-explorer/). It includes official MTA/NYC geography, station search and filters, research CSV/model imports, and an interactive phone showcase for embedding in Google Sites.

**Public app:** https://saferide-explorer.onrender.com/  
**Phone showcase / Google Sites embed:** https://saferide-explorer.onrender.com/showcase/

The Render deployment serves both the app and Ask SafeRide's private OpenAI backend. GitHub updates to `main` deploy automatically. The free service may take about a minute to wake after being idle. In Google Sites, add the showcase URL with **Insert → Embed**, then publish the Site to make the embed visible to visitors.

```bash
cd saferide-explorer
npm ci
npm run dev
```

Open `/showcase` for the phone presentation. See the [Explorer README](saferide-explorer/README.md) for research schemas, tests, builds, and deployment/embedding instructions. The bundled team station-day dataset loads automatically; fictional demo data is explicitly labeled. Ask SafeRide uses server-computed evidence from the bundled research and keeps the OpenAI key out of browser code.

## Features

- **CUNY Commute:** pick your CUNY campus, the station near home and your weekly class times. The page rates every trip to and from campus with the station model, highlights the riskiest one, and suggests class time windows that would make a risky trip safer. The schedule stays on your device.
- **Live mode:** the follow-my-location button opens the nearest station as you move, and the risk card switches time period on its own.

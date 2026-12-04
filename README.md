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
We combine NYPD subway complaint data with MTA ridership and daily weather to:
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
   and matches each incident to the nearest station within 300 m.
2. **EDA** (`notebooks/02_eda.ipynb`): patterns by hour, weekday, month, weather, and borough, comparing raw
   counts with per-rider rates. Training period only.
3. **Model** (`notebooks/03_model.ipynb`): compares a baseline, Poisson regression, random forest, and gradient
   boosting with time-series cross-validation, then reports final results on 2026. Includes a fairness check
   by borough and an interpretable rate model (rate ratios for temperature, rain, snow, holidays).
4. **App** (`app/app.py`): Streamlit dashboard with the station map, service gap table, and model results.

## Results
_To be added after running the notebooks: key charts from `images/`, test MAE vs baseline, main rate ratios._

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

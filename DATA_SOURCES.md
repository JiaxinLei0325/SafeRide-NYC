# Data Sources

SafeRide NYC uses four public data sources. All data is downloaded automatically by
`notebooks/01_data_download_cleaning.ipynb` through each source's API, so only the rows we need are downloaded.

**Time period:** May 1, 2023 to the latest 2026 date available in all sources
**Training set:** May 2023 to December 2025
**Test set:** January 2026 to the latest available date (held out and used once)

## Summary

| # | Dataset | Source | Link | Period Used | Purpose |
|---|---|---|---|---|---|
| 1 | NYPD Complaint Data Historic | NYC Open Data | https://data.cityofnewyork.us/d/qgea-i56i | May 2023 onward | Subway incidents |
| 2 | NYPD Complaint Data Current (Year To Date) | NYC Open Data | https://data.cityofnewyork.us/d/5uac-w243 | 2025 onward | Most recent subway incidents |
| 3 | MTA Subway Hourly Ridership: 2020-2024 | NY State Open Data | https://data.ny.gov/d/wujg-7c2s | May 2023 to Dec 2024 | Ridership for per-rider rates |
| 4 | MTA Subway Hourly Ridership: Beginning 2025 | NY State Open Data | https://data.ny.gov/d/5wq4-mkjj | 2025 onward | Ridership for per-rider rates |
| 5 | Historical Weather API (Central Park) | Open-Meteo | https://open-meteo.com/en/docs/historical-weather-api | May 2023 onward | Daily weather features |
| 6 | Directory of Homeless Drop-In Centers | NYC Open Data | https://data.cityofnewyork.us/d/bmxf-3rd4 | Current list | Social services layer |

## Details

### 1 and 2. NYPD Complaint Data (Historic and Year To Date)
- **What it contains:** Every valid felony, misdemeanor, and violation reported to the NYPD, with offense type,
  law category, date, time, borough, premises type, and coordinates.
- **How we use it:** We keep only complaints with premises type `TRANSIT - NYC SUBWAY`. The historic dataset is
  updated once a year, so we add the year-to-date dataset for the most recent period and remove duplicates
  by complaint number.
- **Fields used:** complaint number, date, time, borough, offense description, law category, latitude, longitude.
- **Two categories:** we label each complaint as a **crime against riders** (assault, felony assault, robbery,
  grand and petit larceny, harassment, sex crimes, offenses against the person, jostling) or **enforcement and
  other** (fare evasion and other theft-of-service offenses, administrative code, drugs, weapons, trespass, and
  similar). Our safety measure is crimes against riders, because enforcement counts mostly reflect police activity.
  Staten Island is excluded from modeling because it has the Staten Island Railway, not the NYC Subway.
- **Limitations:** Includes only reported incidents. Places with more police presence may record more complaints.
  Some records are missing coordinates or borough. The year-to-date dataset is updated quarterly, so the most
  recent months may not be available yet.

### 3 and 4. MTA Subway Hourly Ridership
- **What it contains:** Estimated subway ridership by station complex, hour, and fare payment type.
- **How we use it:** The MTA server sums the hourly data for us, so we download only:
  (a) daily ridership by borough, for the prediction model, and
  (b) ridership by station complex and hour of day, for the station map.
  Summing every hour of 32 months by station was too slow for the MTA server, so for (b) we download 10
  sample weeks (one per season, July 2023 to October 2025), calculate each station's share of its borough's
  riders by hour, and scale it to the real borough totals from (a). Station coordinates also come from this dataset.
- **Limitations:** Ridership is estimated from fare taps and does not include fare evasion. The data is split into
  two datasets by year, so we combine them.

### 5. Open-Meteo Historical Weather (Central Park)
- **What it contains:** Daily maximum and minimum temperature (°F), precipitation (inches), and snowfall (inches).
- **How we use it:** Weather features for the model and the EDA. Location: Central Park (40.7829, -73.9654).
- **Limitations:** One location represents the whole city, so local differences are not captured.

### 6. Directory of Homeless Drop-In Centers
- **What it contains:** Centers that provide homeless people with meals, showers, medical help, and a place to sleep.
- **How we use it:** We calculate the distance from each station to the nearest drop-in center, to find
  higher-risk stations with few nearby support services.
- **Limitations:** Small list that may not be fully up to date and does not include all outreach programs.

## How the Data Is Combined
1. **Daily borough table:** one row per borough per day, including days with zero incidents. Each row has the
   incident count, ridership, weather, and calendar features (day of week, month, weekend, federal holiday).
2. **Station rates:** each incident with coordinates is matched to the nearest station complex within 300 meters.
   We then calculate incidents per 100,000 riders for each station and time of day (training period only),
   using the estimated station ridership described above.
   Stations with very low ridership are flagged because a single incident can create a misleading rate.

## Processed Files (`data/processed/`)
| File | Description |
|---|---|
| `subway_incidents.csv` | Cleaned subway complaints, one row per incident |
| `daily_borough.csv` | Borough by day table used for modeling, with train/test label |
| `daily_citywide.csv` | Same as above, summed for the whole city |
| `station_rates.csv` | Incidents per 100,000 riders by station and time of day, with distance to nearest drop-in center |
| `dropin_centers.csv` | Drop-in center names and coordinates |
| `model_results.json` | Model scores, fairness check, and rate ratios (created by notebook 03) |
| `test_predictions.csv` | 2026 actual vs predicted incidents (created by notebook 03) |

## Datasets Considered but Not Used
SNAP Centers, Homebase Locations, MTA Major Felonies, NYPD Calls for Service, MTA Subway Stations, and
MTA Subway Entrances and Exits. We removed these to keep the project focused and finishable within the hackathon.

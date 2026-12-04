"""SafeRide NYC: Streamlit dashboard.

Run from the repository root:
    pip install -r requirements.txt
    streamlit run app/app.py
"""
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd
import pydeck as pdk
import streamlit as st

DATA = Path(os.environ.get("SAFERIDE_DATA", Path(__file__).resolve().parent.parent / "data" / "processed"))

st.set_page_config(page_title="SafeRide NYC", page_icon="🚇", layout="wide")


@st.cache_data
def load():
    stations = pd.read_csv(DATA / "station_rates.csv")
    dropin = pd.read_csv(DATA / "dropin_centers.csv") if (DATA / "dropin_centers.csv").exists() else pd.DataFrame()
    results = json.loads((DATA / "model_results.json").read_text()) if (DATA / "model_results.json").exists() else None
    preds = pd.read_csv(DATA / "test_predictions.csv", parse_dates=["date"]) if (DATA / "test_predictions.csv").exists() else None
    summary = json.loads((DATA / "data_summary.json").read_text()) if (DATA / "data_summary.json").exists() else {}
    return stations, dropin, results, preds, summary


stations, dropin, results, preds, summary = load()

st.title("🚇 SafeRide NYC")
st.caption("When and where are NYC subway riders most likely to experience a reported crime against them "
           "(assault, robbery, larceny, harassment, sex crimes)? "
           f"Station rates use NYPD complaint data from {summary.get('train_start', 'May 2023')} "
           f"to {summary.get('train_end', 'Dec 2025')}, divided by MTA ridership.")

tab_map, tab_gap, tab_model, tab_about = st.tabs(
    ["Station map", "Support service gaps", "Prediction model", "About the data"])

# ---------------------------------------------------------------- Station map
with tab_map:
    buckets = ["All day", "Morning rush (6am to 10am)", "Midday (10am to 4pm)",
               "Evening rush (4pm to 8pm)", "Night (8pm to 12am)", "Late night (12am to 6am)"]
    buckets = [b for b in buckets if b in stations["bucket"].unique()]
    c1, c2, c3 = st.columns([2, 2, 1])
    bucket = c1.selectbox("Time of day", buckets)
    boroughs = sorted(stations["borough"].dropna().unique())
    pick = c2.multiselect("Borough", boroughs, default=boroughs)
    hide_low = c3.checkbox("Hide low-ridership stations", value=True,
                           help="Stations with very few riders can show extreme rates from one or two incidents.")
    show_dropin = c3.checkbox("Show drop-in centers", value=len(dropin) > 0, disabled=len(dropin) == 0)

    d = stations[(stations["bucket"] == bucket) & (stations["borough"].isin(pick))].copy()
    if hide_low:
        d = d[~d["low_ridership"]]
    d = d.dropna(subset=["latitude", "longitude"])

    if d.empty:
        st.info("No stations match these filters.")
    else:
        # Color by percentile within the current view: green (lower) to red (higher)
        pct = d["rate_per_100k"].rank(pct=True).fillna(0)
        d["r"] = (60 + 195 * pct).astype(int)
        d["g"] = (180 - 150 * pct).astype(int)
        d["b"] = 60
        d["radius"] = 80 + 220 * pct
        d["rate_txt"] = d["rate_per_100k"].round(2).astype(str)
        d["riders_txt"] = (d["riders"] / 1e6).round(2).astype(str) + "M"

        layers = [pdk.Layer("ScatterplotLayer", d, get_position="[longitude, latitude]",
                            get_fill_color="[r, g, b, 190]", get_radius="radius", pickable=True)]
        if show_dropin and len(dropin):
            dl = dropin.assign(station="Drop-in center: " + dropin["name"].astype(str), borough="",
                               incidents="", riders_txt="", rate_txt="")
            layers.append(pdk.Layer("ScatterplotLayer", dl,
                                    get_position="[longitude, latitude]", get_fill_color="[40, 110, 200, 230]",
                                    get_radius=160, pickable=True))
        st.pydeck_chart(pdk.Deck(
            layers=layers,
            initial_view_state=pdk.ViewState(latitude=40.73, longitude=-73.94, zoom=10.2),
            tooltip={"html": "<b>{station}</b><br/>{borough}<br/>Incidents: {incidents}<br/>"
                             "Riders: {riders_txt}<br/>Per 100k riders: {rate_txt}"},
            map_style=None))
        st.caption("Green = lower rate, red = higher rate, compared with other stations in this view. "
                   "Blue dots = homeless drop-in centers.")

        left, right = st.columns(2)
        cols = {"station": "Station", "borough": "Borough", "incidents": "Incidents",
                "rate_per_100k": "Per 100k riders"}
        left.subheader("Highest rate per rider")
        left.dataframe(d.nlargest(10, "rate_per_100k")[list(cols)].rename(columns=cols).round(2),
                       hide_index=True, width="stretch")
        right.subheader("Most incidents (raw count)")
        right.dataframe(d.nlargest(10, "incidents")[list(cols)].rename(columns=cols).round(2),
                        hide_index=True, width="stretch")

# ---------------------------------------------------------------- Service gaps
with tab_gap:
    st.subheader("Higher-risk stations far from homeless drop-in centers")
    st.write("This view is for outreach teams and planners. It shows where support services could help, "
             "not where any group of people is to blame.")
    allday = stations[(stations["bucket"] == "All day") & (~stations["low_ridership"])]
    if allday["km_to_dropin"].notna().any():
        q = st.slider("Count a station as higher-risk if its rate is in the top ...", 10, 50, 25, step=5,
                      format="%d%%")
        cutoff = allday["rate_per_100k"].quantile(1 - q / 100)
        gap = (allday[allday["rate_per_100k"] >= cutoff]
               .sort_values("km_to_dropin", ascending=False)
               [["station", "borough", "incidents", "rate_per_100k", "km_to_dropin", "nearest_dropin"]]
               .rename(columns={"station": "Station", "borough": "Borough", "incidents": "Incidents",
                                "rate_per_100k": "Per 100k riders", "km_to_dropin": "Km to nearest drop-in center",
                                "nearest_dropin": "Nearest center"}))
        st.dataframe(gap.round(2), hide_index=True, width="stretch")
    else:
        st.info("Drop-in center locations were not available when the data was processed.")

# ---------------------------------------------------------------- Model
with tab_model:
    if results is None:
        st.info("Run notebook 03 to create model results.")
    else:
        st.subheader("Predicting daily subway incidents by borough")
        st.write(f"Trained on {results['train_period'][0]} to {results['train_period'][1]}, "
                 f"tested on {results['test_period'][0]} to {results['test_period'][1]} (data the model never saw).")
        m1, m2, m3 = st.columns(3)
        best = next(r for r in results["test_scores"] if r["model"] == results["selected_model"])
        m1.metric("Selected model", results["selected_model"])
        m2.metric("Average error (MAE), 2026", f"{best['MAE']:.2f} incidents/day")
        m3.metric("Best possible error (random noise only)", f"{results.get('noise_floor_mae', float('nan')):.2f} incidents/day")
        st.caption(f"Change vs simple baseline (borough x weekday average): {results['improvement_over_baseline']:+.1%}. "
                   "Day-to-day counts are close to the random-noise floor, so the main value of the model is "
                   "explaining how conditions change the rate per rider (table below), not exact daily forecasts.")

        st.markdown("**All models on the 2026 test set** (lower is better)")
        st.dataframe(pd.DataFrame(results["test_scores"]).round(3), hide_index=True, width="stretch")

        if preds is not None:
            city = preds.groupby("date")[["incidents", "predicted"]].sum().resample("W").sum()
            st.markdown("**Weekly incidents in 2026: actual vs predicted**")
            st.line_chart(city.rename(columns={"incidents": "Actual", "predicted": "Predicted"}))

        rr = pd.DataFrame(results["rate_model"]["rate_ratios"])
        st.markdown(f"**How conditions change the incident rate per rider** ({results['rate_model']['type']} model)")
        st.dataframe(rr[["factor", "change", "ci_low", "ci_high", "p_value"]]
                     .rename(columns={"factor": "Factor", "change": "Change in rate", "ci_low": "95% CI low",
                                      "ci_high": "95% CI high", "p_value": "p-value"}).round(3),
                     hide_index=True, width="stretch")

        st.markdown("**Fairness check: error by borough**")
        st.dataframe(pd.DataFrame(results["fairness_by_borough"]).round(3), hide_index=True,
                     width="stretch")

# ---------------------------------------------------------------- About
with tab_about:
    st.markdown("""
**Data sources**
- NYPD Complaint Data Historic and Year to Date (NYC Open Data), filtered to the subway
- MTA Subway Hourly Ridership (NY State Open Data)
- Open-Meteo historical weather, Central Park
- Directory of Homeless Drop-In Centers (NYC Open Data)

**Limitations**
1. NYPD complaints only include reported incidents, and places with more police presence may record more.
2. Patterns show correlation, not causation.
3. Incidents are matched to the nearest station within 300 meters, so a few may be assigned to the wrong station.
4. Ridership is estimated from fare taps and excludes fare evasion.
5. This tool is for trip planning and for placing support services. It should not be used to label neighborhoods
   or the people who live in them.
""")

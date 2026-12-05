# SafeRide Explorer

A React + TypeScript subway research application for **Bing Chilling**, Fall 2026 CUNY AI Innovation Challenge, AI Data Science track, CUNY Justice, Policy & Equity.

**Research data bundled:** `public/data/station_daily.csv` (crimes against riders per station per day, May 2023 to Sep 2026, with estimated station entries), `community_services.csv` (8 homeless drop-in centers, NYC Open Data), and `model_results.json` (station risk model tested on 2026). Station entries are estimated: each station's share of its borough's riders (from 10 MTA sample weeks) times real daily borough ridership. The map color scale tops out at the 95th percentile so one extreme station does not wash out the rest.

## Launch

Requires Node.js 22.18+ and npm.

```sh
cd saferide-explorer
npm ci
npm run dev
```

Open the printed local URL (normally http://localhost:5173). `/` is the explorer; `/showcase` is the functioning explorer rendered directly inside a phone frame. The frame disappears below 600px. Both presentations share the same components and data pipeline; there is no nested iframe.

```sh
npm test
npm run build
npm run preview
npm run build:single
```

Normal output: `dist/`. Self-contained output: `dist-single/index.html`. Build outputs and dependencies are ignored by Git. Do not use `npm run dev` as a production host.

## Included official geography

The application works without a research dataset. It ships actual coordinates, route geometries, and shoreline polygons, with no remote map tiles or paid API dependency. The team has subsequently bundled research and model files; remove those optional files to use geography-only mode.

| File in public/data | Contents | Official source |
| --- | --- | --- |
| stations.csv | 445 complexes, identifiers kept as strings, constituent route lists | [MTA Stations and Complexes](https://data.ny.gov/Transportation/MTA-Subway-Stations-and-Complexes/5f5g-n3cz) |
| subway_lines.geojson | 29 MTA service features, including shuttles and peak services | [MTA Subway Service Lines](https://data.ny.gov/Transportation/MTA-Subway-Service-Lines/s692-irgq) |
| boroughs.geojson | Five shoreline-clipped borough polygons | [NYC DCP Borough Boundaries](https://data.cityofnewyork.us/City-Government/Borough-Boundaries/gthc-hcne) |

See `public/data/provenance.json` for retrieval URLs, file digests, and snapshot date. These are bundled snapshots, **not live service information**. Dataset feature counts describe this snapshot, not a guarantee about future releases. Respect each publisher's terms. Older NYC line and boundary endpoints returned 404; current MTA/DCP endpoints were used instead.

GeoJSON uses WGS84 `[longitude, latitude]`; Leaflet receives `[latitude, longitude]`. The water-colored background plus shoreline polygons supplies local land/water context without external tiles. Station markers use official complex coordinates, not invented centroids. `parseStations` can also union constituent routes from repeated complex IDs. Shuttles SF/ST/SR use S colors; `5 Peak` uses route 5. Statistics have their own sequential blue scale, separate from subway route colors.

## Research files to supply

Place published files in `public/data/` and rebuild. Publicly bundled research will be downloadable by all visitors. Only publish datasets appropriate for public distribution. Optional files display pending states when absent. The current repository includes team-supplied observation, model, and community-resource files.

### station_daily.csv — primary research input

Required header:

```csv
station_complex_id,date,incidents,ridership,temperature,precipitation
```

- One row per **station complex per calendar day**. Join incidents and ridership to the same complex, timezone/day boundary, and observation period upstream.
- `station_complex_id`: exact string matching official `complex_id` in stations.csv. Trimming whitespace is allowed; leading zeros are never removed or added. Unmatched IDs reject the entire import with a row-specific error.
- `date`: real ISO `YYYY-MM-DD` calendar date. Weekly charts start Monday; date parsing and grouping use UTC to avoid client timezone shifts.
- `incidents`: nonnegative integer, or blank for missing. A blank never becomes zero.
- `ridership`: finite nonnegative number, or blank for missing. Zero is retained and explicitly reported.
- `temperature`: optional finite numeric degrees Celsius, including negatives; blank for missing.
- `precipitation`: optional finite nonnegative millimeters; blank for missing.
- Weather columns may be omitted entirely. Required column headers must exist even when individual values are missing. Quoted CSV values, commas in names, and BOM headers are supported by Papa Parse.
- Duplicate station/date rows reject the import. Sum categories upstream and join daily ridership **once**. Do not repeat the denominator for each category.
- Empty files, malformed CSV, invalid dates, unknown IDs, negative counts, and nonfinite values are rejected. An invalid local import leaves the previous dataset intact.

Use **Data & sources → Import research CSV or model JSON** to test a local file. Nothing uploads to a server; imports last for the current tab session. Reload restores bundled data. The entire import is validated before replacing current data.

`station_metrics.csv` is not used: headline metrics are derived directly from validated daily rows to avoid conflicting totals. Supply historical data through `station_daily.csv`.

### Normalization and completeness

`rate = sum(paired incidents) / sum(paired ridership) × 1,000,000`.

Only station-day records with both fields enter the numerator and denominator. Daily rates are never averaged. A pooled denominator of zero returns unavailable; a genuine zero incident count with positive entries returns zero. Paired zero-entry rows are counted explicitly in coverage text. Separate headline incident and entry totals use their respective available observations, so they can cover more rows than the pooled rate; the UI explains this.

Coverage reports paired records, available rows, and date extent. It **does not claim calendar completeness**: an absent day is unknown, and no absent rows are imputed. Borough/citywide summaries describe supplied observations, not all NYC stations automatically. Filters (query, route, borough, date) share the same selectors for map markers, station details, trends, and analysis. Reset clears all filters.

Daily, Monday-weekly, and monthly trends, weekday/weekend rates, and borough comparisons are available when source records exist. Hourly patterns and crime categories are marked unavailable because the provisional schema does not support them. Weather displays descriptive means of available station-day records, not causal effects or independent daily weather samples. Weather associations remain pending external validated results.

### model_results.json — externally generated ML and explanations

Export one combined, validated object from Python. This structural example contains placeholders and must be replaced with actual results; it is not bundled as research:

```json
{
  "model_name": "Your externally evaluated model",
  "explanation_method": "TreeSHAP or implemented AIX360 method",
  "evaluation_period": "YYYY-MM-DD to YYYY-MM-DD",
  "sample_size": 100,
  "scope": "global",
  "features": [{"name": "temperature", "importance": 0.1}],
  "metrics": {"mae": 0.5},
  "interpretation_notes": ["Explain feature scaling, target and interpretation."],
  "limitations": ["Document coverage, confounding and evaluation limitations."]
}
```

For station explanations use `"scope": "station"` and `"station_complex_id": "398"` (replace with the explained complex). A station-specific output appears only at that station; citywide Analysis displays global output only. Global explanations are explicitly labeled and never presented as station-specific. `sample_size` must be a positive integer; metric/importance values must be finite. Importance values are shown as supplied, with signed values allowed; document the method and units in interpretation notes.

AIX360 / TreeSHAP run **externally**, never in React. Use the same import control for JSON. `explanations.json` is not read separately: combine explanations and model metadata in `model_results.json` before export. Pending means no real output has been supplied. Actual model output is hidden in fictional demo mode to avoid mixing real explanations with fictional statistics.

### community_services.csv — optional resource overlay

```csv
name,category,latitude,longitude,source
```

Each row requires a documented name, category, valid WGS84 coordinates, and source string/URL. No locations are invented. The toggle is disabled until valid resources are supplied. Resources use separate teal markers with source popups. Their presence does not imply causation or anything about the people using them.

### Three data modes

1. **No research:** when the optional observation file is absent, official map/search/navigation remain fully usable; research cards show unavailable.
2. **Fictional demonstration:** explicit opt-in in Data & sources; deterministic fictional observations for the first 24 official complexes, Jan–Mar 2026. Persistent amber banner labels all views. Other stations remain unavailable. Model output stays pending in this mode.
3. **Research:** validated bundled or locally imported team data, with data file name and observation coverage displayed.

## Architecture and extending the schema

- `src/lib/data.ts`: CSV parsing, station matching, validation, shared filters, pooled statistics, temporal aggregation, optional file loading, demo data.
- `src/types/data.ts`: station, observation, model, resource, and geography contracts.
- `src/components/SubwayMap.tsx`: Leaflet geometry, selected/hover markers, labels, map controls, overlays and route colors.
- `src/components/StationDashboard.tsx`: shared desktop sidebar/mobile bottom sheet, with collapsed/medium/expanded controls and independent scroll containment.
- `src/components/DataCharts.tsx`: shared Recharts views, pending states, ML and environment sections.
- `src/App.tsx`: shared application state, search, Explorer/Analysis/About navigation, imports, phone showcase.
- `src/lib/embedded.ts`: build-time local file imports, used only by the single-HTML build.

To add a variable, extend `Row`, validate it in `validateResearch`, and add aggregations/selectors in `data.ts`. Components should consume those shared selectors, not parse CSV independently. Extra CSV columns currently are ignored. To add incident categories/hourly data, use a separate typed fact table keyed by complex/date/category or timestamp and maintain an independent unique ridership table; don't expand the daily denominator across categories. Add tests before enabling the corresponding analysis. Model JSON currently supports one global model or one station explanation per imported file; a multi-station explanation collection would need a schema extension.

## Deployment and Google Sites

The official hackathon website stays on **Google Sites**. Deploy this static app separately and embed its public HTTPS URL. No authentication, database, cookies, parent-window access, remote fonts, or API keys are required.

1. Run `npm ci && npm run build`.
2. Publish the **contents** of `dist/` to your static HTTPS host. `/showcase/index.html` is emitted with a correct relative base for hosts without SPA rewrites. A Netlify-style `_redirects` file is also supplied; other hosts may ignore it. For subpath hosting keep the app directory structure together. Vite uses relative asset paths.
3. Visit the live root and `/showcase/` directly. Confirm all three geography files load and a station can be selected.
4. In Google Sites choose **Insert → Embed → By URL** and paste `https://YOUR-HOST/showcase/`. Use an embed region around 1000px wide and 900px high to show the desktop presentation; a narrow region displays the natural mobile interface.
5. Publish Google Sites and verify the published embed on desktop and an actual phone. Check search, station tap, sheet controls, scrolling, chart tooltips, and Expand app.

Alternatively use Google's Embed code option:

```html
<iframe
  src="https://YOUR-HOST/showcase/"
  title="SafeRide Explorer — interactive subway research"
  width="100%"
  height="920"
  style="border:0"
  loading="lazy"
></iframe>
```

The host must permit framing. Do not send `X-Frame-Options: DENY` or `SAMEORIGIN`; if using CSP `frame-ancestors`, allow the actual Google Sites/Workspace origins used by your deployment. The app sets no restrictive framing headers, but cannot override hosting or school Workspace policies. Google Sites owns the outer frame height; this app does not access its parent to resize it. File-picker and new-tab behavior may depend on the embedding sandbox. No claim of tested Google Sites compatibility is made until a real hosted URL has been embedded and exercised.

Google documents [website embedding and HTML/CSS/JavaScript embedding](https://support.google.com/sites/answer/90569). Build/deploy guidance: [Vite static deployment](https://vite.dev/guide/static-deploy.html).

### Self-contained HTML investigation

`npm run build:single` successfully produces `dist-single/index.html` with JS, CSS, all three official geography files, and any additional files in `public/data/` inlined. Geography-only output was approximately **13.1 MB uncompressed**; with the team’s current research files and refreshed UI, the build is approximately **24.8 MB uncompressed**. Core map/data do not fetch network resources in this mode; no remote basemap is required. Rebuild after supplying permanent research files. This output can be served as one HTML file; sibling copied `data/` files are unnecessary for that build.

This demonstrates build feasibility, **not** direct Google Sites code-paste acceptance. Google may sanitize module scripts, apply sandbox/CSP restrictions or impose editor payload limits, and the large inline geometry makes direct code pasting impractical. No undocumented maximum payload is assumed. The inline build was served through a local static HTTP server and its map, 445 complexes, and missing-research state rendered successfully in Safari. Opening via `file://` and direct Google Sites code paste remain unverified. Use the hosted URL approach for the hackathon and test it in the actual published Google Site.

## Verification and remaining acceptance checks

Executed in this workspace:

- Vitest: validation (including quoted CSV), ID preservation/matching, combined filters, inclusive dates, missing/zero denominators, correct pooled rates, duplicate rejection, optional weather, temporal grouping, model scope validation, resource validation.
- Geography contract tests: 445 unique complexes, 29 line features, five borough polygons, valid NYC coordinate bounds, longitude-first geometry, transfer routes, official shuttle and peak-service mapping.
- TypeScript check and Vite production build.
- Self-contained build with inlined geography.
- Dependency audit after updating the test runner: zero reported vulnerabilities.

**Verified in native Safari:** initial borough/route/station rendering, default missing-research states, Times Square autocomplete and station dashboard selection, phone-showcase rendering, 77 St search and selection, expanded bottom-sheet controls, opt-in fictional mode with persistent labeling, Analysis navigation, chart rendering, and independent content scrolling inside the phone frame. HTTP smoke checks returned 200 for both app routes and all three geography files. Browser QA caught and fixed a development canvas lifecycle issue and the MTA Brooklyn `Bk` alias.

**Still unverified:** desktop hover, map marker taps/panning, actual smartphone touch gestures, all filter controls in-browser (their selectors have unit tests), file-picker imports, browser-console errors, real model output, and the published Google Sites iframe. Native Safari was available even though no Chrome/in-app browser connector was connected. Automated tests establish data contracts; the visual check confirms plausible official geometry alignment, not a GIS accuracy audit. Perform the remaining checks before public launch. The build uses official geometry, but rendered alignment still needs that visual check.

The repository now includes team-supplied `station_daily.csv`, `model_results.json`, and `community_services.csv` (added separately by the team). They load automatically when valid. Their research findings remain the team’s supplied outputs; the interface does not infer additional station-specific explanations or weather associations. No public web deployment was performed from this local workspace.

## Visual refresh and motion

The white interface uses elevated translucent panels, sliding navigation indicators, spring-driven station panels and dialogs, animated search/filter reveals, a selected-station map beacon, staged route badges, and subtle moving transit accents. The showcase has a new editorial layout and phone entrance. Drag the mobile sheet handle vertically or use its accessible expand/collapse buttons. No map geography or research values are changed by animation. Exact values are shown immediately, with a brief visual reveal on changes.

System reduced-motion preferences disable CSS entrance/decorative animations and Recharts animation; MotionConfig and map fly-to also respect that preference. Main content remains visible when browsers throttle background animation. Large research files are indexed by complex once per filtered observation set, and selecting a station reuses those summaries instead of repeatedly scanning the entire table.

Visual refresh checks: production build, 18 automated data tests (including the grouped summary regression), Safari preview with team data, and desktop rendering. Native UI verification was limited by concurrent user interaction; actual phone swipes and reduced-motion behavior should still be checked on a device.

## Display preferences

Use the moon/sun button in the app header to switch between white and dark themes. The map's land/water palette, statistical markers and legends, charts, popups, panels, and showcase all follow the selected theme; authentic subway service colors stay unchanged. White remains the default for new visitors.

The map introduction (“Every station. A closer look.”) has a minimize chevron. It retracts into a small **Explore NYC** pill; press that pill to restore it. This works in the phone showcase, actual mobile view, and desktop explorer. Theme and intro-card choices are saved locally across reloads. If an embedding policy blocks local storage, both controls still work for the current session.

Verified in Safari: minimize and restore actions with compact phone layout, dark-theme rendering including the geographic map, and both preferences persisting across reloads. Actual smartphone testing remains recommended.

## New features (Dec 5)

- **Risk right now:** each station dashboard shows the station model's predicted risk level (low, moderate, high, very high) for the current New York time window and weekday/weekend, its multiple of the citywide average per rider, its percentile, and the lowest-risk time at that station. Riders can check other times. Data: `public/data/risk_levels.csv`, made from the 04 station model (gradient boosting, trained May 2023 to Dec 2025, tested on 2026).
- **Find my nearest station:** the locate button in the search bar uses the browser's location (GPS) and opens the closest station. Browsers usually block location inside an embedded frame, so use "Expand app" from Google Sites to use it. Manual search still works.
- **Report form:** location (station list or GPS), date and time, category (theft, sexual harassment, robbery, assault/violence, other), and a description in any language. The app creates an English report, translating with the browser's built-in, on-device Translator API when available (recent desktop Chrome) and keeping the original text otherwise. **Nothing is sent to the NYPD**; the report is saved only on the user's device and links to 911, NYPD's how-to-report page, NYPD Online Reporting, and NYC 311.
- **Languages:** English, 中文, 한국어, Español from the language menu in the header (remembered on the device).

## Ask SafeRide chatbot

The app now includes an OpenAI-backed research chatbot. See **[ASK_SAFERIDE_SETUP.md](ASK_SAFERIDE_SETUP.md)** for the exact key location, local launch, and backend hosting instructions. Put the key in the ignored `saferide-explorer/.env` as `OPENAI_API_KEY=...`, then run `npm run dev:full`. No key belongs in React or GitHub. The chat uses server-computed summaries from the bundled team research and displays exact figures in separately sourced evidence cards. GitHub Pages needs a separately hosted backend for live answers; the static build alone cannot execute the API.

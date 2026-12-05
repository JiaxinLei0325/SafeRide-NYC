import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { enter, spring, TransitSignature } from "./components/Motion";
import {
  TrainFront,
  Search,
  Map,
  ChartNoAxesCombined,
  Info,
  Layers,
  SlidersHorizontal,
  X,
  Upload,
  RotateCcw,
  ExternalLink,
  Database,
  Check,
  Smartphone,
  MapPin,
  Moon,
  Sun,
  Globe,
  Flag,
  LocateFixed,
  GraduationCap,
  Navigation,
} from "lucide-react";
import type {
  Filters,
  Geography,
  Mode,
  Resource,
  Row,
  Station,
} from "./types/data";
import {
  aggregate,
  scaleCeiling,
  summarizeStations,
  demoRows,
  filterRows,
  filterStations,
  loadGeography,
  localText,
  parseResources,
  routeColors,
  validateResearch,
} from "./lib/data";
import SubwayMap from "./components/SubwayMap";
import type { Layer } from "./components/SubwayMap";
import StationDashboard from "./components/StationDashboard";
import IntroCard from "./components/IntroCard";
import AskSafeRide from "./components/AskSafeRide";
import { ThemeProvider, useTheme } from "./components/Theme";
import { LangProvider, LANGS, useLang, type Lang } from "./lib/i18n";
import {
  parseRisk,
  getPosition,
  nearestStation,
  formatDistance,
  shouldSwitch,
  watchPosition,
  distanceKm,
  type RiskTable,
} from "./lib/risk";
import ReportModal from "./components/ReportModal";
import CunyCommute from "./components/CunyCommute";
import {
  Empty,
  Patterns,
  Stats,
  Trend,
} from "./components/DataCharts";
const initial: Filters = {
  query: "",
  route: "",
  borough: "",
  start: "",
  end: "",
};
const blank: Geography = {
  stations: [],
  lines: null,
  boroughs: null,
  issues: [],
};
const isShowcase = location.pathname.replace(/\/$/, "").endsWith("/showcase");
function Explorer() {
  const { theme, toggleTheme } = useTheme();
  const { t, lang, setLang } = useLang();
  const [risk, setRisk] = useState<RiskTable | null>(null),
    [openReport, setOpenReport] = useState(false),
    [locating, setLocating] = useState(false),
    [following, setFollowing] = useState(false);
  const [geo, setGeo] = useState<Geography>(blank),
    [loading, setLoading] = useState(true),
    [rows, setRows] = useState<Row[]>([]),
    [mode, setMode] = useState<Mode>("none"),
    [resources, setResources] = useState<Resource[]>([]),
    [showResources, setShowResources] = useState(false),
    [filters, setFilters] = useState<Filters>(initial),
    [selected, setSelected] = useState<Station | null>(null),
    [screen, setScreen] = useState<"map" | "cuny" | "analysis" | "about">("map"),
    [layer, setLayer] = useState<Layer>("network"),
    [openFilters, setOpenFilters] = useState(false),
    [openData, setOpenData] = useState(false),
    [searchFocus, setSearchFocus] = useState(false),
    [reset, setReset] = useState(0),
    [message, setMessage] = useState(""),
    [fileName, setFileName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const researchRows = useRef<Row[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const g = await loadGeography();
      if (cancelled) return;
      setGeo(g);
      setLoading(false);
      try {
        const r = validateResearch(
          await localText("station_daily.csv"),
          g.stations,
        );
        if (!cancelled && r.length) {
          setRows(r);
          researchRows.current = r;
          setMode("research");
          setFileName("Bundled station_daily.csv");
        }
      } catch (e) {
        if (!String(e).includes("not supplied") && !cancelled)
          setMessage((e as Error).message);
      }
      try {
        const table = parseRisk(await localText("risk_levels.csv"));
        if (!cancelled && table.size) setRisk(table);
      } catch (e) {
        if (!String(e).includes("not supplied") && !cancelled)
          setMessage((e as Error).message);
      }
      try {
        const r = parseResources(await localText("community_services.csv"));
        if (!cancelled) setResources(r);
      } catch (e) {
        if (!String(e).includes("not supplied") && !cancelled)
          setMessage((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const stations = useMemo(
    () => filterStations(geo.stations, filters),
    [geo.stations, filters],
  );
  const visibleRows = useMemo(
    () => filterRows(rows, geo.stations, filters),
    [rows, geo.stations, filters],
  );
  const stationRows = useMemo(
    () =>
      selected
        ? visibleRows.filter((r) => r.station_complex_id === selected.id)
        : [],
    [selected, visibleRows],
  );
  const stats = useMemo(() => aggregate(visibleRows), [visibleRows]);
  const stationStats = useMemo(
    () => summarizeStations(visibleRows),
    [visibleRows],
  );
  const layerMax = useMemo(
    () =>
      layer === "network"
        ? 0
        : scaleCeiling([...stationStats.values()].map((s) => s[layer])),
    [stationStats, layer],
  );
  function update<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((f) => ({ ...f, [key]: value }));
    setSelected(null);
  }
  function selectStation(s: Station) {
    setSelected(s);
    setSearchFocus(false);
    setScreen("map");
  }
  async function locateMe() {
    setLocating(true);
    setMessage(t("locating"));
    try {
      const pos = await getPosition();
      const n = nearestStation(
        geo.stations,
        pos.coords.latitude,
        pos.coords.longitude,
      );
      if (n) {
        update("query", "");
        selectStation(n.station);
        setMessage(
          t("locateFound", {
            name: n.station.name,
            dist: formatDistance(n.km),
          }),
        );
      }
    } catch {
      setMessage(t("locateDenied"));
    }
    setLocating(false);
  }
  // Live mode: keep watching the device location and open the nearest station whenever it changes.
  const followRef = useRef<{ id: string | null; km: number | null }>({ id: null, km: null });
  const stationsRef = useRef(geo.stations);
  stationsRef.current = geo.stations;
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    if (!following) return;
    followRef.current = { id: null, km: null };
    setMessage(tRef.current("followOn"));
    const stop = watchPosition(
      (pos) => {
        const n = nearestStation(stationsRef.current, pos.coords.latitude, pos.coords.longitude);
        if (!n) return;
        const curId = followRef.current.id;
        const cur = curId ? stationsRef.current.find((s) => s.id === curId) : undefined;
        const curKm = cur ? distanceKm(pos.coords.latitude, pos.coords.longitude, cur.lat, cur.lng) : null;
        if (!shouldSwitch(curKm, n.km, curId === n.station.id)) return;
        followRef.current = { id: n.station.id, km: n.km };
        setFilters((f) => ({ ...f, query: "" }));
        setSelected(n.station);
        setScreen("map");
        setMessage(tRef.current("followSwitched", { name: n.station.name, dist: formatDistance(n.km) }));
      },
      (e) => {
        // A lost GPS fix (tunnel, timeout) is normal underground: keep watching. Stop only if access is refused.
        const code = (e as GeolocationPositionError | undefined)?.code;
        if (code === 2 || code === 3) return;
        setFollowing(false);
        setMessage(tRef.current("locateDenied"));
      },
    );
    return stop;
  }, [following]);
  function toggleFollow() {
    if (following) {
      setFollowing(false);
      setMessage(t("followOff"));
    } else setFollowing(true);
  }
  function resetAll() {
    setFilters(initial);
    setSelected(null);
    setLayer("network");
    setShowResources(false);
    setReset((n) => n + 1);
  }
  async function importFile(file: File | undefined) {
    if (!file) return;
    try {
      const next = validateResearch(await file.text(), geo.stations);
      if (!next.length) throw new Error("CSV contains no observations.");
      researchRows.current = next;
      setRows(next);
      setMode("research");
      setFileName(file.name);
      setMessage(
        `${next.length.toLocaleString()} station-day records validated. Local import stays in this browser session.`,
      );
      setFilters(initial);
      setSelected(null);
    } catch (e) {
      setMessage((e as Error).message);
    }
    if (input.current) input.current.value = "";
  }
  return (
    <div className="app-shell">
      <motion.header
        className="app-header"
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <a
          className="brand"
          href={isShowcase ? "#" : "./"}
          aria-label="SafeRide Explorer home"
        >
          <span className="brand-icon">
            <TrainFront size={23} />
          </span>
          <span>
            SafeRide<span className="brand-light"> Explorer</span>
            <small>NEW YORK CITY · RESEARCH EDITION</small>
          </span>
        </a>
        <nav className="desktop-nav">
          {[
            ["map", t("explore"), Map],
            ["cuny", t("cuny"), GraduationCap],
            ["analysis", t("analysis"), ChartNoAxesCombined],
            ["about", t("about"), Info],
          ].map(([id, label, Icon]) => (
            <button
              key={String(id)}
              className={screen === id ? "active" : ""}
              onClick={() => setScreen(id as typeof screen)}
            >
              {screen === id && (
                <motion.span
                  className="nav-pill"
                  layoutId="desktop-nav-pill"
                  transition={spring}
                />
              )}
              <span className="nav-label">
                {typeof Icon !== "string" && <Icon size={17} />} {String(label)}
              </span>
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <label className="lang-select" title={t("language")}>
            <Globe size={16} />
            <select
              aria-label={t("language")}
              value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}
            >
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="report-button"
            onClick={() => setOpenReport(true)}
            aria-label={t("report")}
          >
            <Flag size={16} />
            <span>{t("report")}</span>
          </button>
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
            aria-pressed={theme === "dark"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>{" "}
          <button
            aria-label="Data and sources"
            className="data-button"
            onClick={() => setOpenData(true)}
          >
            <Database size={16} />
            <span>{t("dataSources")}</span>
          </button>
        </div>
      </motion.header>
      <div className={"mode-banner " + (mode === "demo" ? "demo-banner" : "")}>
        <span>
          {mode === "demo"
            ? t("bannerDemo")
            : mode === "research"
              ? t("bannerResearch")
              : t("bannerNone")}
        </span>
        <p>
          {mode === "demo"
            ? "All statistics are fictional. Geography is official."
            : mode === "research"
              ? fileName
              : "Explore the network. Research statistics will appear when supplied."}
        </p>
        <button onClick={() => setOpenData(true)}>
          {t("viewDetails")} <Info size={13} />
        </button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {screen === "map" ? (
          <motion.main key="map" className="map-stage" {...enter}>
            <motion.div
              className="search-panel"
              initial={false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: 0.12 }}
            >
              <div className="search-field">
                <Search size={20} />
                <input
                  aria-label="Search stations or subway routes"
                  placeholder={t("searchPlaceholder")}
                  value={filters.query}
                  onFocus={() => setSearchFocus(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && stations[0])
                      selectStation(stations[0]);
                    if (e.key === "Escape") setSearchFocus(false);
                  }}
                  onChange={(e) => update("query", e.target.value)}
                />
                {filters.query && (
                  <button
                    aria-label="Clear search"
                    onClick={() => update("query", "")}
                  >
                    <X size={17} />
                  </button>
                )}
                <button
                  className="locate-trigger"
                  aria-label={t("locate")}
                  title={t("locate")}
                  disabled={locating}
                  onClick={locateMe}
                >
                  <LocateFixed size={19} />
                </button>
                <button
                  className={following ? "follow-trigger active" : "follow-trigger"}
                  aria-label={t("follow")}
                  aria-pressed={following}
                  title={t("follow")}
                  onClick={toggleFollow}
                >
                  <Navigation size={18} />
                </button>
                <button
                  className={
                    openFilters ? "filter-trigger active" : "filter-trigger"
                  }
                  aria-label="Toggle filters"
                  onClick={() => setOpenFilters(!openFilters)}
                >
                  <SlidersHorizontal size={19} />
                </button>
              </div>
              {searchFocus && filters.query && (
                <motion.div
                  className="search-results"
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={spring}
                >
                  <div className="section-heading">
                    <small>{stations.length} matching complexes</small>
                    <button
                      aria-label="Close search results"
                      onClick={() => setSearchFocus(false)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  {stations.slice(0, 30).map((s) => (
                    <button key={s.id} onClick={() => selectStation(s)}>
                      <MapPin size={17} />
                      <span>
                        <strong>{s.name}</strong>
                        <small>{s.borough}</small>
                      </span>
                      <span className="result-routes">
                        {s.routes.join(" · ")}
                      </span>
                    </button>
                  ))}
                  {!stations.length && (
                    <p>No stations match. Try resetting filters.</p>
                  )}
                </motion.div>
              )}
              {openFilters && (
                <motion.div
                  className="filters"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={spring}
                >
                  <label>
                    Borough
                    <select
                      value={filters.borough}
                      onChange={(e) => update("borough", e.target.value)}
                    >
                      <option value="">All boroughs</option>
                      {[
                        "Manhattan",
                        "Brooklyn",
                        "Queens",
                        "Bronx",
                        "Staten Island",
                      ].map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Subway route
                    <select
                      value={filters.route}
                      onChange={(e) => update("route", e.target.value)}
                    >
                      <option value="">All routes</option>
                      {Object.keys(routeColors).map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    From
                    <input
                      type="date"
                      aria-label="Start date"
                      max={filters.end || undefined}
                      value={filters.start}
                      onChange={(e) => update("start", e.target.value)}
                    />
                  </label>
                  <label>
                    To
                    <input
                      type="date"
                      aria-label="End date"
                      min={filters.start || undefined}
                      value={filters.end}
                      onChange={(e) => update("end", e.target.value)}
                    />
                  </label>
                  <button className="text-button" onClick={resetAll}>
                    <RotateCcw size={14} />
                    Reset filters
                  </button>
                </motion.div>
              )}
              <div className="search-caption">
                <span className="live-dot" />
                {loading
                  ? t("loadingGeo")
                  : t("stationComplexes", { n: stations.length })}
                <span>{t("officialGeo")}</span>
              </div>
            </motion.div>
            <SubwayMap
              geo={geo}
              stations={stations}
              selected={selected}
              onSelect={selectStation}
              stationStats={stationStats}
              layer={layer}
              route={filters.route}
              reset={reset}
              resources={showResources ? resources : []}
            />
            <motion.div
              className="layers-panel"
              initial={false}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...spring, delay: 0.22 }}
            >
              <label>
                <Layers size={17} />
                <span>{t("mapLayer")}</span>
                <select
                  aria-label="Map visualization layer"
                  value={layer}
                  onChange={(e) => setLayer(e.target.value as Layer)}
                >
                  <option value="network">{t("layerNetwork")}</option>
                  <option value="incidents" disabled={stats.incidents === null}>
                    {t("layerIncidents")}
                  </option>
                  <option value="ridership" disabled={stats.ridership === null}>
                    {t("layerRidership")}
                  </option>
                  <option value="rate" disabled={stats.rate === null}>
                    {t("layerRate")}
                  </option>
                </select>
              </label>
              <label className="resource-toggle">
                <input
                  type="checkbox"
                  disabled={!resources.length}
                  checked={showResources}
                  onChange={(e) => setShowResources(e.target.checked)}
                />
                {t("communityResources")}
                {!resources.length && <small>{t("pending")}</small>}
              </label>
            </motion.div>
            <AnimatePresence>
              {!selected && (
                <IntroCard
                  key="intro"
                  borough={filters.borough}
                  onBorough={(value) => update("borough", value)}
                />
              )}
            </AnimatePresence>
            {geo.issues.length > 0 && (
              <div className="geo-warning" role="status">
                {geo.issues.join(" · ")}
              </div>
            )}
            <div className="map-legend">
              {layer === "network" ? (
                <>
                  <span className="legend-line" />
                  {t("layerNetwork")} <span className="legend-dot" />
                  {t("stationComplex")}
                </>
              ) : (
                <>
                  <span className="legend-scale" />
                  <span>
                    0 –{" "}
                    {layerMax.toLocaleString(undefined, {
                      maximumFractionDigits: 2,
                    })}
                    +{" "}
                    {layer === "rate"
                      ? "crimes against riders / 1M entries"
                      : layer === "incidents"
                        ? "crimes against riders"
                        : "est. entries"}
                  </span>
                  <span className="legend-dot" />
                  No data
                </>
              )}
            </div>
            <div className="map-source">
              MTA · NYC Department of City Planning | WGS84
            </div>
            <AnimatePresence>
              {selected && (
                <StationDashboard
                  key={selected.id}
                  station={selected}
                  rows={stationRows}
                  risk={mode === "demo" ? null : risk}
                  live={following}
                  onClose={() => setSelected(null)}
                />
              )}
            </AnimatePresence>
          </motion.main>
        ) : screen === "cuny" ? (
          <motion.main key="cuny" className="content-page" {...enter}>
            <CunyCommute
              stations={geo.stations}
              risk={mode === "demo" ? null : risk}
              onOpenStation={(s) => {
                update("query", "");
                selectStation(s);
              }}
            />
          </motion.main>
        ) : screen === "analysis" ? (
          <motion.main key="analysis" className="content-page" {...enter}>
            <div className="eyebrow">THE BIGGER PICTURE</div>
            <h1>Citywide research</h1>
            <p className="page-lead">
              Historical patterns, grounded in transparent data.
            </p>
            <div className="analysis-filters">
              <label>
                Borough
                <select
                  value={filters.borough}
                  onChange={(e) => update("borough", e.target.value)}
                >
                  <option value="">All boroughs</option>
                  {[
                    "Manhattan",
                    "Brooklyn",
                    "Queens",
                    "Bronx",
                    "Staten Island",
                  ].map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input
                  type="date"
                  value={filters.start}
                  max={filters.end || undefined}
                  onChange={(e) => update("start", e.target.value)}
                />
              </label>
              <label>
                To
                <input
                  type="date"
                  value={filters.end}
                  min={filters.start || undefined}
                  onChange={(e) => update("end", e.target.value)}
                />
              </label>
              <button onClick={resetAll}>Reset all filters</button>
            </div>
            <p className="muted">
              {stations.length} matching complexes ·{" "}
              {filters.route ? "Route " + filters.route : "All routes"}{" "}
              {filters.query && `· Search: ${filters.query}`}. Summaries cover
              supplied observations only; coverage may be incomplete.
            </p>
            <Stats rows={visibleRows} />
            <div className="analysis-grid">
              <Trend rows={visibleRows} />
              <section className="data-section">
                <h3>Borough comparisons</h3>
                {visibleRows.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th>Borough</th>
                        <th>Paired records</th>
                        <th>Incidents / 1M</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        "Manhattan",
                        "Brooklyn",
                        "Queens",
                        "Bronx",
                        "Staten Island",
                      ].map((b) => {
                        const ids = new Set(
                            geo.stations
                              .filter((s) => s.borough === b)
                              .map((s) => s.id),
                          ),
                          a = aggregate(
                            visibleRows.filter((r) =>
                              ids.has(r.station_complex_id),
                            ),
                          );
                        return (
                          <tr key={b}>
                            <td>{b}</td>
                            <td>{a.paired}</td>
                            <td>{a.rate?.toFixed(2) ?? "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <Empty title="Comparisons pending">
                    Borough statistics will use pooled station-complex counts
                    and entries over the same observation period.
                  </Empty>
                )}
              </section>
              <Patterns rows={visibleRows} />

            </div>
          </motion.main>
        ) : (
          <motion.main
            key="about"
            className="content-page about-page"
            {...enter}
          >
            <div className="eyebrow">OUR RESEARCH, IN THE OPEN</div>
            <h1>Understand the ride.</h1>
            <p className="page-lead">
              An urban research explorer for New York's subway communities.
            </p>
            <section className="data-section">
              <h3>Built by Bing Chilling</h3>
              <p>
                Fall 2026 CUNY AI Innovation Challenge · AI Data Science
                <br />
                CUNY Justice, Policy & Equity
              </p>
              <p>
                SafeRide brings official subway geography together with NYPD
                subway complaints for crimes against riders (assault, robbery,
                larceny, harassment, sex crimes), estimated station ridership,
                and machine learning results from our Python analysis.
                Enforcement offenses such as fare evasion are excluded because
                they mainly show where police are active, not where riders are
                harmed.
              </p>
            </section>
            <section className="data-section method-section">
              <h3>How we built SafeRide</h3>
              <h4>1. The data</h4>
              <ul>
                <li>
                  <strong>NYPD complaints</strong> (<a href="https://data.cityofnewyork.us/Public-Safety/NYPD-Complaint-Data-Historic/qgea-i56i" target="_blank" rel="noreferrer">Historic</a> and <a href="https://data.cityofnewyork.us/Public-Safety/NYPD-Complaint-Data-Current-Year-To-Date-/5uac-w243" target="_blank" rel="noreferrer">Year to Date</a>, NYC Open Data): every complaint whose premises is the subway, May 2023 to Sep 2026. 93,925 records.
                </li>
                <li>
                  <strong>MTA Subway Hourly Ridership</strong> (<a href="https://data.ny.gov/Transportation/MTA-Subway-Hourly-Ridership-2020-2024/wujg-7c2s" target="_blank" rel="noreferrer">2020 to 2024</a> and <a href="https://data.ny.gov/Transportation/MTA-Subway-Hourly-Ridership-Beginning-2025/5wq4-mkjj" target="_blank" rel="noreferrer">2025 onward</a>, NY State Open Data): how many people enter each station each hour.
                </li>
                <li>
                  <strong>MTA Subway Stations</strong> (NY State Open Data): location, borough and lines of each station.
                </li>
                <li>
                  <strong>Homeless Drop-In Centers</strong> (<a href="https://data.cityofnewyork.us/Social-Services/Directory-of-Homeless-Drop-In-Centers/bmxf-3rd4" target="_blank" rel="noreferrer">NYC Open Data</a>): tested as a model feature. It did not improve predictions, so we left it out.
                </li>
              </ul>
              <h4>2. Cleaning and merging</h4>
              <ul>
                <li>We split complaints into <strong>crimes against riders</strong> (assault, robbery, larceny, harassment, sex crimes and other offenses against people) and <strong>enforcement</strong> (fare evasion and similar). Only crimes against riders count as risk, because enforcement mostly shows where police are active.</li>
                <li>NYPD records have coordinates, not station names, so we matched each complaint to the nearest station within 300 m.</li>
                <li>We estimated riders for each station and hour from 10 sample weeks, scaled to the real daily borough totals.</li>
                <li>We joined the two by station, time of day (five periods) and weekday or weekend: 426 stations × 5 × 2 = 4,260 cells. Each cell has a crime count and a rider count, so risk = crimes per 100,000 riders.</li>
                <li>Staten Island is not in the ridership data, so it is left out.</li>
              </ul>
              <h4>3. The model</h4>
              <ul>
                <li><strong>Gradient boosting with a Poisson loss</strong> (scikit-learn). It predicts crimes against riders per 100,000 riders for each cell, weighted by riders so busy cells count more.</li>
                <li>Inputs: time of day, weekday or weekend, station ridership, location, borough, number of lines and which lines.</li>
                <li>We picked it over a historical average and a Poisson regression on 2025 data, retrained it on May 2023 to Dec 2025, and tested it once on Jan to Sep 2026.</li>
                <li>Shuffling each input shows what matters most: time of day, by far, then location, weekday or weekend and ridership.</li>
              </ul>
              <h4>4. What we found</h4>
              <ul>
                <li>From 2024 to 2025, enforcement complaints rose 44% while crimes against riders fell 6%.</li>
                <li>Late at night (12 to 6 AM), each rider's risk is about 9 times the morning rush.</li>
                <li>The quietest stations are about twice as risky per rider as the busiest.</li>
                <li>The Bronx has 2.3 times Manhattan's crimes against riders per rider, but 5.6 times its enforcement.</li>
                <li>On 2026 data the model predicted 4,951 crimes against riders vs 5,131 actual (within 4%). The 10% of station-times it flagged held 0.7% of riders but 9.3% of crimes. It under-predicts the Bronx by 36%.</li>
              </ul>
              <h4>5. From findings to the app</h4>
              <ul>
                <li><strong>Risk depends on time and place</strong> → the risk card shows each station's predicted risk right now and its safest time, and live mode updates it as you move.</li>
                <li><strong>Quiet hours and evening rides are riskiest</strong> → CUNY Commute rates every trip in a student's weekly schedule and suggests safer class times.</li>
                <li><strong>Counts mislead; risk per rider does not</strong> → every level compares crimes per rider, never raw totals.</li>
                <li><strong>Reports are incomplete, and language is a barrier</strong> → riders can write a report in any language, get it in English, and text it to 911 or file it with NYPD Online or 311.</li>
              </ul>
            </section>
            <section className="data-section">
              <h3>What these numbers mean</h3>
              <p>
                <strong>Station entries are estimates.</strong> MTA publishes
                ridership by station and hour, but summing every hour for 32
                months timed out on the MTA server. We used 10 sample weeks (one
                per season, 2023 to 2025) to find each station's share of its
                borough's riders, then multiplied by the real daily borough
                totals from MTA. Borough and citywide totals are real;
                station-level entries are estimated.
              </p>
              <p>
                Crimes against riders per million entries = paired reported
                incidents ÷ paired entries × 1,000,000. Only records with both
                fields contribute to this pooled rate. Counts shown separately
                may cover more observations.
              </p>
              <p>
                Reports are not a complete record of all events. Differences in
                reporting, station usage, coverage, and data linkage affect
                comparisons. Risk levels are predictions for a station and time
                of day, not for any one person, and they are not a promise that
                a trip is safe.
              </p>
            </section>
            <section className="data-section">
              <h3>Official geography</h3>
              <p>
                <a
                  href="https://data.ny.gov/Transportation/MTA-Subway-Stations-and-Complexes/5f5g-n3cz"
                  target="_blank"
                  rel="noreferrer"
                >
                  MTA stations and complexes
                </a>{" "}
                ·{" "}
                <a
                  href="https://data.ny.gov/Transportation/MTA-Subway-Service-Lines/s692-irgq"
                  target="_blank"
                  rel="noreferrer"
                >
                  MTA service lines
                </a>{" "}
                ·{" "}
                <a
                  href="https://data.cityofnewyork.us/City-Government/Borough-Boundaries/gthc-hcne"
                  target="_blank"
                  rel="noreferrer"
                >
                  NYC borough boundaries
                </a>
              </p>
              <p>
                This is a historical research application, not live transit
                service information. Geography is a bundled snapshot; see data
                provenance for retrieval details.
              </p>
            </section>
            <a className="primary-button" href="./showcase">
              <Smartphone size={17} />
              Open the phone showcase
            </a>
          </motion.main>
        )}
      </AnimatePresence>
      <footer className="bottom-nav">
        {[
          ["map", t("explore"), Map],
          ["cuny", t("cuny"), GraduationCap],
          ["analysis", t("analysis"), ChartNoAxesCombined],
          ["about", t("about"), Info],
        ].map(([id, label, Icon]) => (
          <button
            key={String(id)}
            className={screen === id ? "active" : ""}
            onClick={() => setScreen(id as typeof screen)}
          >
            {screen === id && (
              <motion.span
                className="nav-pill"
                layoutId="mobile-nav-pill"
                transition={spring}
              />
            )}
            <span className="nav-label">
              {typeof Icon !== "string" && <Icon size={20} />}
              <span>{String(label)}</span>
            </span>
          </button>
        ))}
      </footer>
      <AskSafeRide
        station={selected}
        filters={filters}
        source={
          mode === "demo"
            ? "demo"
            : mode === "none"
              ? "none"
              : fileName === "Bundled station_daily.csv"
                ? "bundled"
                : "local"
        }
      />
      <AnimatePresence>
        {openData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="modal-backdrop"
            onClick={() => setOpenData(false)}
          >
            <motion.section
              initial={{ opacity: 0, y: 30, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.98 }}
              transition={spring}
              className="data-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Data and sources"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="icon-button close"
                aria-label="Close data panel"
                onClick={() => setOpenData(false)}
              >
                <X size={21} />
              </button>
              <span className="eyebrow">TRANSPARENCY BY DESIGN</span>
              <h2>
                Good research starts
                <br />
                with good data.
              </h2>
              <p>
                Official geography is bundled locally. Research statistics come
                only from validated imports or clearly labeled fictional
                demonstrations.
              </p>
              <div className="source-row">
                <Check size={19} />
                <span>
                  Official MTA & NYC geography
                  <small>
                    {geo.stations.length} station complexes ·{" "}
                    {geo.lines?.features.length ?? 0} service geometries
                  </small>
                </span>
              </div>
              <div className="source-row">
                <Database size={19} />
                <span>
                  {mode === "research"
                    ? fileName
                    : mode === "demo"
                      ? "Fictional demonstration"
                      : "Research dataset pending"}
                  <small>
                    {rows.length.toLocaleString()} station-day observations
                  </small>
                </span>
              </div>
              <input
                ref={input}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => importFile(e.target.files?.[0])}
              />
              <button
                className="primary-button"
                disabled={!geo.stations.length}
                onClick={() => input.current?.click()}
              >
                <Upload size={17} />
                Import research CSV
              </button>
              <p className="muted">
                Local imports stay in this tab. Required CSV columns:
                station_complex_id, date, incidents, ridership. Optional:
                temperature (°C), precipitation (mm).
              </p>
              <button
                className="secondary-button"
                disabled={!geo.stations.length}
                onClick={() => {
                  setRows(demoRows(geo.stations));
                  setMode("demo");
                  setFilters(initial);
                  setSelected(null);
                  setLayer("network");
                  setMessage(
                    "Fictional statistics loaded for 24 official station complexes, January–March 2026. Search these stations or open Analysis.",
                  );
                }}
              >
                Try explicitly fictional demo data
              </button>
              {mode !== "none" && (
                <button
                  className="text-button"
                  onClick={() => {
                    setRows(researchRows.current);
                    setMode(researchRows.current.length ? "research" : "none");
                    setLayer("network");
                    setMessage("Research mode restored.");
                  }}
                >
                  Exit demo / restore research data
                </button>
              )}
              {message && (
                <div className="notice" role="status">
                  {message}
                </div>
              )}
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {message && !openData && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={spring}
            className="toast"
            role="status"
          >
            {message}
            <button
              aria-label="Dismiss notification"
              onClick={() => setMessage("")}
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {openReport && (
          <ReportModal
            stations={geo.stations}
            initialStation={selected}
            onClose={() => setOpenReport(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
export default function App() {
  return (
    <ThemeProvider>
      <LangProvider>
        <MotionConfig reducedMotion="user">
          {isShowcase ? (
            <div className="showcase">
              <motion.div
                className="showcase-copy"
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className="showcase-tag">
                  <span />
                  NEW YORK, THROUGH A NEW LENS
                </span>
                <TransitSignature />
                <h1>
                  Your city.
                  <br />
                  <span>A closer look.</span>
                </h1>
                <p>
                  Every connection has a story. Explore the subway through
                  official geography and transparent urban research.
                </p>
                <a
                  href="./"
                  target="_blank"
                  rel="noreferrer"
                  className="primary-button"
                >
                  <ExternalLink size={17} />
                  Expand app
                </a>
                <div className="showcase-facts">
                  <span>
                    <MapPin size={16} />
                    445 station complexes
                  </span>
                  <span>
                    <Database size={16} />
                    Open research
                  </span>
                </div>
                <small>Bing Chilling · CUNY AI Innovation Challenge 2026</small>
              </motion.div>
              <motion.div
                className="phone-stage"
                initial={false}
                animate={{ opacity: 1, y: 0, rotate: 0 }}
                transition={{
                  duration: 1,
                  delay: 0.12,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <div className="phone-frame">
                  <div className="phone-camera" />
                  <Explorer />
                </div>
                <span className="showcase-caption">
                  <span />
                  REAL APP. GO AHEAD, EXPLORE.
                </span>
              </motion.div>
            </div>
          ) : (
            <Explorer />
          )}
        </MotionConfig>
      </LangProvider>
    </ThemeProvider>
  );
}

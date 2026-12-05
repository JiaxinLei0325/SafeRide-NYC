import Papa from "papaparse";
import type {
  Filters,
  Geography,
  Model,
  Resource,
  Row,
  Station,
} from "../types/data";
export const boroughNames: Record<string, string> = {
  M: "Manhattan",
  B: "Brooklyn",
  Bk: "Brooklyn",
  Bx: "Bronx",
  Q: "Queens",
  SI: "Staten Island",
};
export const routeColors: Record<string, string> = {
  A: "#0039A6",
  C: "#0039A6",
  E: "#0039A6",
  B: "#FF6319",
  D: "#FF6319",
  F: "#FF6319",
  M: "#FF6319",
  G: "#6CBE45",
  J: "#996633",
  Z: "#996633",
  L: "#A7A9AC",
  N: "#FCCC0A",
  Q: "#FCCC0A",
  R: "#FCCC0A",
  W: "#FCCC0A",
  "1": "#EE352E",
  "2": "#EE352E",
  "3": "#EE352E",
  "4": "#00933C",
  "5": "#00933C",
  "6": "#00933C",
  "7": "#B933AD",
  S: "#808183",
  SIR: "#0079C2",
};
export const serviceRoute = (service: string) =>
  ["SF", "SR", "ST"].includes(service)
    ? "S"
    : service.split(" ")[0].replace(/X$/, "");
export const parseCSV = (text: string) => {
  const r = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().replace(/^\uFEFF/, ""),
  });
  if (r.errors.length)
    throw new Error(
      r.errors.map((e) => `Row ${e.row ?? "?"}: ${e.message}`).join("; "),
    );
  return { rows: r.data, fields: r.meta.fields ?? [] };
};
export function matchId(id: string, stations: Station[]) {
  return stations.find((s) => s.id === id.trim());
}
export function parseStations(text: string): Station[] {
  const { rows } = parseCSV(text);
  const grouped = new Map<string, Station>();
  for (const r of rows) {
    const id = (r.station_complex_id ?? r.complex_id ?? "").trim();
    const lat = Number(r.latitude),
      lng = Number(r.longitude);
    const name = r.stop_name ?? r.name;
    if (
      !id ||
      !name ||
      !r.latitude ||
      !r.longitude ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    )
      throw new Error(
        "Invalid station geography: ID, name and WGS84 coordinates required.",
      );
    const routes = (r.daytime_routes ?? r.routes ?? "")
      .trim()
      .split(/[\s,\/]+/)
      .filter(Boolean);
    const existing = grouped.get(id);
    if (existing)
      existing.routes = [...new Set([...existing.routes, ...routes])];
    else
      grouped.set(id, {
        id,
        name,
        lat,
        lng,
        routes,
        borough: boroughNames[r.borough] ?? r.borough,
      });
  }
  return [...grouped.values()];
}
const number = (raw: string | undefined, column: string, row: number) => {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  if (
    !Number.isFinite(n) ||
    (column !== "temperature" && n < 0) ||
    (column === "incidents" && !Number.isInteger(n))
  )
    throw new Error(`Row ${row}: invalid ${column}.`);
  return n;
};
export function validateResearchFields(fields: string[]) {
  for (const column of ["station_complex_id", "date", "incidents", "ridership"])
    if (!fields.includes(column))
      throw new Error(`Missing required column: ${column}`);
}
export function createResearchValidator(stations: Station[]) {
  const seen = new Set<string>();
  const stationIds = new Set(stations.map((s) => s.id));
  return (r: Record<string, string>, i: number): Row => {
    const id = r.station_complex_id.trim(),
      date = r.date.trim();
    if (!stationIds.has(id))
      throw new Error(
        `Row ${i + 2}: unknown station complex ID "${id}" (IDs must match exactly).`,
      );
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new Error(`Row ${i + 2}: date must be a valid YYYY-MM-DD.`);
    const key = id + "|" + date;
    if (seen.has(key))
      throw new Error(
        `Row ${i + 2}: duplicate station/date. Aggregate incident categories upstream; supply ridership once.`,
      );
    seen.add(key);
    return {
      station_complex_id: id,
      date,
      incidents: number(r.incidents, "incidents", i + 2),
      ridership: number(r.ridership, "ridership", i + 2),
      temperature: number(r.temperature, "temperature", i + 2),
      precipitation: number(r.precipitation, "precipitation", i + 2),
    };
  };
}
export function validateResearch(text: string, stations: Station[]): Row[] {
  const { rows, fields } = parseCSV(text);
  validateResearchFields(fields);
  return rows.map(createResearchValidator(stations));
}
export function filterStations(stations: Station[], f: Filters) {
  const q = f.query.toLowerCase().trim();
  return stations.filter(
    (s) =>
      (!f.route || s.routes.includes(f.route)) &&
      (!f.borough || s.borough === f.borough) &&
      (!q ||
        s.name.toLowerCase().includes(q) ||
        s.routes.some((r) => r.toLowerCase() === q)),
  );
}
export function filterRows(rows: Row[], stations: Station[], f: Filters) {
  const ids = new Set(filterStations(stations, f).map((s) => s.id));
  return rows.filter(
    (r) =>
      ids.has(r.station_complex_id) &&
      (!f.start || r.date >= f.start) &&
      (!f.end || r.date <= f.end),
  );
}
export function aggregate(rows: Row[]) {
  const incidents = rows.filter((r) => r.incidents !== null),
    entries = rows.filter((r) => r.ridership !== null),
    paired = rows.filter((r) => r.incidents !== null && r.ridership !== null);
  const sumI = paired.reduce((s, r) => s + r.incidents!, 0),
    sumR = paired.reduce((s, r) => s + r.ridership!, 0);
  return {
    incidents: incidents.length
      ? incidents.reduce((s, r) => s + r.incidents!, 0)
      : null,
    ridership: entries.length
      ? entries.reduce((s, r) => s + r.ridership!, 0)
      : null,
    rate: paired.length && sumR > 0 ? (sumI / sumR) * 1e6 : null,
    paired: paired.length,
    rows: rows.length,
    zeroEntries: paired.filter((r) => r.ridership === 0).length,
    dates: [...new Set(rows.map((r) => r.date))].sort(),
  };
}
export function summarizeStations(rows: Row[]) {
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const bucket = grouped.get(row.station_complex_id);
    if (bucket) bucket.push(row);
    else grouped.set(row.station_complex_id, [row]);
  }
  return new Map([...grouped].map(([id, records]) => [id, aggregate(records)]));
}
export function timeline(
  rows: Row[],
  resolution: "daily" | "weekly" | "monthly" = "monthly",
) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    let key = row.date;
    if (resolution === "monthly") key = key.slice(0, 7);
    if (resolution === "weekly") {
      const d = new Date(row.date + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      key = d.toISOString().slice(0, 10);
    }
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rs]) => ({ date, ...aggregate(rs) }));
}
export function validateModel(value: unknown): Model {
  const m = value as Model;
  if (
    !m ||
    !m.model_name ||
    !m.explanation_method ||
    !m.evaluation_period ||
    !Number.isInteger(m.sample_size) ||
    m.sample_size < 1 ||
    !["global", "station"].includes(m.scope) ||
    (m.scope === "station" && !m.station_complex_id) ||
    !Array.isArray(m.features) ||
    m.features.some(
      (f) => typeof f.name !== "string" || !Number.isFinite(f.importance),
    ) ||
    !m.metrics ||
    Object.values(m.metrics).some((v) => !Number.isFinite(v)) ||
    !Array.isArray(m.interpretation_notes) ||
    !Array.isArray(m.limitations)
  )
    throw new Error("Model JSON does not match the documented schema.");
  return m;
}
export async function localText(name: string) {
  if (import.meta.env.MODE === "single") {
    const { bundled } = await import("./embedded");
    if (!(name in bundled)) throw new Error(`${name} not supplied`);
    return bundled[name];
  }
  const r = await fetch(import.meta.env.BASE_URL + "data/" + name);
  if (!r.ok) throw new Error(`${name} not supplied`);
  const text = await r.text();
  if (text.trimStart().startsWith("<")) throw new Error(`${name} not supplied`);
  return text;
}
export async function loadGeography(): Promise<Geography> {
  const g: Geography = {
    stations: [],
    lines: null,
    boroughs: null,
    issues: [],
  };
  await Promise.all(
    ["stations.csv", "subway_lines.geojson", "boroughs.geojson"].map(
      async (name) => {
        try {
          const text = await localText(name);
          if (name === "stations.csv") g.stations = parseStations(text);
          else {
            const j = JSON.parse(text);
            if (j.type !== "FeatureCollection" || !Array.isArray(j.features))
              throw new Error("Invalid GeoJSON");
            g[name === "subway_lines.geojson" ? "lines" : "boroughs"] = j;
          }
        } catch (e) {
          g.issues.push(`${name}: ${(e as Error).message}`);
        }
      },
    ),
  );
  return g;
}
export function parseResources(text: string): Resource[] {
  return parseCSV(text).rows.map((r) => {
    const lat = Number(r.latitude),
      lng = Number(r.longitude);
    if (
      !r.name ||
      !r.category ||
      !r.source ||
      !r.latitude ||
      !r.longitude ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    )
      throw new Error(
        "Community resources need name, category, valid coordinates and source.",
      );
    return { name: r.name, category: r.category, lat, lng, source: r.source };
  });
}
export function demoRows(stations: Station[]): Row[] {
  return stations.slice(0, 24).flatMap((s, i) =>
    Array.from({ length: 90 }, (_, d) => ({
      station_complex_id: s.id,
      date: new Date(Date.UTC(2026, 0, d + 1)).toISOString().slice(0, 10),
      incidents: (i * 7 + d * 3) % 23 === 0 ? 1 : 0,
      ridership: 1500 + ((i * 131 + d * 719) % 15000),
      temperature: Math.round(2 + 9 * Math.sin(d / 14)),
      precipitation: d % 5 === 0 ? 3 : 0,
    })),
  );
}

/** Cap the sequential map scale at the 95th percentile while retaining exact tooltip values. */
export function scaleCeiling(values: (number | null)[]) {
  const sorted = values
    .filter((n): n is number => n !== null && Number.isFinite(n))
    .sort((a, b) => a - b);
  if (!sorted.length) return 1;
  const p =
    sorted[Math.min(sorted.length - 1, Math.floor(0.95 * (sorted.length - 1)))];
  return p > 0 ? p : Math.max(sorted[sorted.length - 1], 1);
}

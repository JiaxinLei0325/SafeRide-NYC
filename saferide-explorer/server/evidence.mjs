import { readFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { parseResearchStream } from "./stream.mjs";
import { fileURLToPath } from "node:url";
import {
  aggregate,
  filterRows,
  filterStations,
  parseStations,
  timeline,
  validateModel,
  routeColors,
} from "../src/lib/data.ts";

export class ChatError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (message) => {
  throw new ChatError(400, "invalid_request", message);
};
export function validateRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    fail("Send a JSON request.");
  if (
    Object.keys(body).some(
      (k) => !["messages", "stationId", "filters", "source"].includes(k),
    )
  )
    fail(
      "Only questions, station ID, filters, and dataset mode are accepted. Statistics must be computed by the server.",
    );
  if (body.source !== "bundled")
    throw new ChatError(
      422,
      "unsupported_source",
      "Ask SafeRide uses the bundled team research files. Fictional data and local imports are not sent to OpenAI. Restore bundled research data to use chat.",
    );
  if (
    !Array.isArray(body.messages) ||
    !body.messages.length ||
    body.messages.length > 6
  )
    fail("Send between one and six messages.");
  const messages = body.messages.map((m) => {
    if (
      !m ||
      !["user", "assistant"].includes(m.role) ||
      typeof m.content !== "string" ||
      !m.content.trim() ||
      m.content.length > 2000
    )
      fail(
        "Each message must be user or assistant text, up to 2,000 characters.",
      );
    return { role: m.role, content: m.content.trim() };
  });
  if (messages.at(-1).role !== "user")
    fail("The last message must be a question.");
  if (messages.reduce((n, m) => n + m.content.length, 0) > 8000)
    fail("Conversation is too long. Start a new chat.");
  const f = body.filters ?? {};
  if (
    !f ||
    typeof f !== "object" ||
    Array.isArray(f) ||
    Object.keys(f).some(
      (k) => !["query", "route", "borough", "start", "end"].includes(k),
    )
  )
    fail("Invalid filters.");
  const filters = {};
  for (const key of ["query", "route", "borough", "start", "end"]) {
    const value = f[key] ?? "";
    if (typeof value !== "string" || value.length > 120)
      fail("Invalid filter value.");
    filters[key] = value.trim();
  }
  if (filters.route && !Object.hasOwn(routeColors, filters.route))
    fail("Unknown subway route.");
  if (
    filters.borough &&
    !["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"].includes(
      filters.borough,
    )
  )
    fail("Unknown borough.");
  for (const key of ["start", "end"]) {
    const date = filters[key];
    if (
      date &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        Number.isNaN(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)
    )
      fail("Use valid YYYY-MM-DD dates.");
  }
  if (filters.start && filters.end && filters.start > filters.end)
    fail("Start date must not follow end date.");
  const stationId = body.stationId ?? null;
  if (
    stationId !== null &&
    (typeof stationId !== "string" || stationId.length > 30)
  )
    fail("Invalid station ID.");
  return { messages, filters, stationId, source: "bundled" };
}
let datasetPromise;
export function loadDataset() {
  if (!datasetPromise)
    datasetPromise = (async () => {
      const directory = new URL("../public/data/", import.meta.url);
      const stationText = await readFile(
        new URL("stations.csv", directory),
        "utf8",
      );
      const stations = parseStations(stationText);
      const { rows, digest } = await parseResearchStream(
        createReadStream(new URL("station_daily.csv", directory), {
          encoding: "utf8",
        }),
        stations,
      );
      if (!rows.length) throw new Error("No observations supplied");
      let model = null;
      try {
        model = validateModel(
          JSON.parse(
            await readFile(new URL("model_results.json", directory), "utf8"),
          ),
        );
      } catch {
        /* Optional model evidence stays unavailable if missing or invalid. */
      }
      return {
        stations,
        rows,
        model,
        digest,
      };
    })().catch(() => {
      datasetPromise = undefined;
      throw new ChatError(
        503,
        "dataset_unavailable",
        "Bundled research files are unavailable or invalid. The server needs public/data/stations.csv and station_daily.csv.",
      );
    });
  return datasetPromise;
}
export const DATA_DIRECTORY = fileURLToPath(
  new URL("../public/data/", import.meta.url),
);
const fmt = (n) =>
  n === null
    ? "unavailable"
    : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const summary = (rows) => {
  const a = aggregate(rows);
  return {
    incidents: a.incidents,
    estimated_entries: a.ridership,
    incidents_per_million: a.rate,
    paired_records: a.paired,
    available_records: a.rows,
    zero_entry_records: a.zeroEntries,
    start: a.dates[0] ?? null,
    end: a.dates.at(-1) ?? null,
  };
};
export function buildEvidence(data, request) {
  const { stations, rows, model } = data;
  const selected = request.stationId
    ? stations.find((s) => s.id === request.stationId)
    : null;
  if (request.stationId && !selected)
    throw new ChatError(
      400,
      "unknown_station",
      "Station complex ID is not in the official station list.",
    );
  const visibleStations = filterStations(stations, request.filters);
  if (selected && !visibleStations.some((s) => s.id === selected.id))
    throw new ChatError(
      400,
      "station_filtered_out",
      "The selected station is outside the current filters.",
    );
  const filtered = filterRows(rows, stations, request.filters),
    primary = selected
      ? filtered.filter((r) => r.station_complex_id === selected.id)
      : filtered;
  const primarySummary = summary(primary),
    scope = selected
      ? `${selected.name} · complex ${selected.id}`
      : "Supplied observations matching the current filters";
  const period = primarySummary.start
    ? `${primarySummary.start} – ${primarySummary.end}`
    : "No observations in selected period";
  const facts = [
    {
      id: "primary_counts",
      label: "Reported counts and estimated entries",
      text: `${scope}. Reported crimes against riders: ${fmt(primarySummary.incidents)}. Estimated subway entries: ${fmt(primarySummary.estimated_entries)}.`,
      source: "station_daily.csv",
    },
    {
      id: "primary_rate",
      label: "Pooled reported incident rate",
      text: `${scope}: ${fmt(primarySummary.incidents_per_million)} reported incidents per million (1,000,000) estimated entries. Uses only paired station-day observations; individual daily rates are never averaged.`,
      source: "station_daily.csv",
    },
    {
      id: "coverage",
      label: "Observation coverage",
      text: `${period}. ${primarySummary.paired_records} of ${primarySummary.available_records} supplied station-day records have both fields; ${primarySummary.zero_entry_records} paired records have zero entries. Absent records are unknown, not zero.`,
      source: "station_daily.csv",
    },
    {
      id: "methodology",
      label: "Research definitions and limitations",
      text: "The bundled research measures reported crimes against riders, excluding enforcement offenses. Station entries are estimates from 10 sampled MTA weeks scaled to real daily borough totals. Recorded complaints are incomplete, correlations are not causes, and reported rates are not individual passenger risk or live safety predictions.",
      source: "Team research methodology",
    },
    {
      id: "unsupported",
      label: "Unavailable evidence",
      text: "This chat has no live service alerts, route planning, individual passenger risk estimates, independently validated weather associations, or hourly incident source table. It cannot assess whether someone is safe right now.",
      source: "Application data availability",
    },
  ];
  let boroughComparison = null;
  if (selected) {
    const baselineFilters = {
      query: "",
      route: "",
      borough: selected.borough,
      start: request.filters.start,
      end: request.filters.end,
    };
    const b = summary(filterRows(rows, stations, baselineFilters));
    const ratio =
      primarySummary.incidents_per_million !== null &&
      b.incidents_per_million !== null &&
      b.incidents_per_million > 0
        ? primarySummary.incidents_per_million / b.incidents_per_million
        : null;
    boroughComparison = {
      borough: selected.borough,
      ...b,
      station_to_borough_rate_ratio: ratio,
    };
    facts.push({
      id: "borough_comparison",
      label: "Same-period borough comparison",
      text: `${selected.borough} pooled rate: ${fmt(b.incidents_per_million)} reported incidents per million estimated entries. Selected station-to-borough rate ratio: ${fmt(ratio)}. Borough baseline includes all supplied complexes in that borough over the selected dates, independent of the search and route filter; coverage may be incomplete.`,
      source: "station_daily.csv",
    });
  }
  const applicableModel =
    model &&
    (model.scope === "global" ||
      (selected && model.station_complex_id === selected.id))
      ? model
      : null;
  if (applicableModel) {
    facts.push({
      id: "model",
      label:
        applicableModel.scope === "global"
          ? "Global model output — not a station explanation"
          : "Station-specific model output",
      text: `${applicableModel.model_name}. ${applicableModel.explanation_method}. Evaluation: ${applicableModel.evaluation_period}. Sample size: ${applicableModel.sample_size}. Metrics: ${Object.entries(
        applicableModel.metrics,
      )
        .map(([k, v]) => `${k}: ${v}`)
        .join("; ")}. Limitations: ${applicableModel.limitations.join(" ")}`,
      source: "model_results.json",
    });
  } else
    facts.push({
      id: "model_unavailable",
      label: "Model evidence",
      text: "No applicable externally generated model output is available for this scope.",
      source: "Application data availability",
    });
  const trends = timeline(primary, "monthly").map((r) => ({
    month: r.date,
    reported_incidents: r.incidents,
    estimated_entries: r.ridership,
    rate_per_million: r.rate,
    paired_records: r.paired,
  }));
  return {
    scope,
    period,
    dataset_sha256: data.digest,
    filters: request.filters,
    selected_station: selected
      ? {
          id: selected.id,
          name: selected.name,
          borough: selected.borough,
          routes: selected.routes,
        }
      : null,
    summary: primarySummary,
    borough_comparison: boroughComparison,
    monthly_trends: trends,
    model: applicableModel,
    facts,
  };
}

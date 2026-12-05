import { describe, it, expect } from "vitest";
import {
  aggregate,
  filterRows,
  filterStations,
  matchId,
  parseStations,
  parseResources,
  timeline,
  validateModel,
  validateResearch,
} from "./data";
import type { Filters, Row, Station } from "../types/data";
const stations: Station[] = [
  {
    id: "001",
    name: "Test, Central",
    borough: "Manhattan",
    routes: ["A", "C"],
    lat: 40.75,
    lng: -73.98,
  },
  {
    id: "2",
    name: "Other",
    borough: "Queens",
    routes: ["7"],
    lat: 40.7,
    lng: -73.9,
  },
];
const filter: Filters = {
  query: "",
  route: "",
  borough: "",
  start: "",
  end: "",
};
const header = "station_complex_id,date,incidents,ridership";
const csv = header + "\n001,2026-01-01,1,100\n001,2026-01-02,9,9000";
describe("research validation", () => {
  it("keeps IDs as strings and calculates a pooled rate", () => {
    const r = validateResearch(csv, stations);
    expect(r[0].station_complex_id).toBe("001");
    expect(aggregate(r).rate).toBeCloseTo((10 / 9100) * 1e6);
    expect(aggregate(r).rate).not.toBeCloseTo((10000 + 1000) / 2);
  });
  it("requires schema, exact IDs, valid dates, nonnegative finite counts", () => {
    for (const s of [
      "date,incidents\n2026-01-01,1",
      header + "\n1,2026-01-01,1,10",
      header + "\n001,2026-02-30,1,10",
      header + "\n001,2026-01-01,-1,10",
      header + "\n001,2026-01-01,1,Infinity",
      header + "\n001,2026-01-01,1.5,100",
    ])
      expect(() => validateResearch(s, stations)).toThrow();
  });
  it("rejects duplicate category rows to prevent doubled denominators", () =>
    expect(() =>
      validateResearch(csv + "\n001,2026-01-01,2,100", stations),
    ).toThrow(/duplicate/));
  it("preserves missing values and uses matched periods for rates", () => {
    const r = validateResearch(
      header + "\n001,2026-01-01,,100\n001,2026-01-02,2,\n001,2026-01-03,1,500",
      stations,
    );
    expect(r[0].incidents).toBeNull();
    expect(aggregate(r)).toMatchObject({
      incidents: 3,
      ridership: 600,
      rate: 2000,
      paired: 1,
      rows: 3,
    });
  });
  it("handles no records, zero entries, and genuine zero incidents", () => {
    expect(aggregate([]).rate).toBeNull();
    expect(
      aggregate(validateResearch(header + "\n001,2026-01-01,1,0", stations))
        .rate,
    ).toBeNull();
    expect(
      aggregate(validateResearch(header + "\n001,2026-01-01,0,100", stations))
        .rate,
    ).toBe(0);
  });
  it("allows negative temperatures and optional weather blanks", () =>
    expect(
      validateResearch(
        header + ",temperature,precipitation\n001,2026-01-01,1,100,-4,",
        stations,
      )[0],
    ).toMatchObject({ temperature: -4, precipitation: null }));
});
describe("station matching and filters", () => {
  it("matches exact identifiers without removing leading zeros", () => {
    expect(matchId(" 001 ", stations)?.id).toBe("001");
    expect(matchId("1", stations)).toBeUndefined();
  });
  it("combines search, route, borough and inclusive dates", () => {
    expect(
      filterStations(stations, {
        ...filter,
        query: "central",
        route: "A",
        borough: "Manhattan",
      }),
    ).toHaveLength(1);
    expect(filterStations(stations, { ...filter, query: "7" })[0].id).toBe("2");
    expect(
      filterStations(stations, { ...filter, route: "7", borough: "Manhattan" }),
    ).toHaveLength(0);
    expect(
      filterRows(validateResearch(csv, stations), stations, {
        ...filter,
        start: "2026-01-02",
        end: "2026-01-02",
      }),
    ).toHaveLength(1);
  });
  it("parses quoted station names and unions transfer routes", () => {
    const s = parseStations(
      'complex_id,stop_name,borough,daytime_routes,latitude,longitude\n001,"Test, Central",M,A,40.75,-73.98\n001,"Test, Central",M,C,40.75,-73.98',
    );
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({
      id: "001",
      name: "Test, Central",
      routes: ["A", "C"],
      borough: "Manhattan",
    });
  });
  it("rejects invented or malformed geographic records", () =>
    expect(() =>
      parseStations("complex_id,stop_name,latitude,longitude\n1,X,,2"),
    ).toThrow());
});
describe("time and external outputs", () => {
  it("groups months and Monday-start weeks without averaging daily rates", () => {
    const rows = validateResearch(csv, stations);
    expect(timeline(rows)[0].rate).toBeCloseTo(aggregate(rows).rate!);
    expect(timeline(rows, "weekly")[0].date).toBe("2025-12-29");
  });
  it("requires explicit scope and station ID for local explanations", () => {
    const m = {
      model_name: "Test",
      explanation_method: "Documented test method",
      evaluation_period: "2026",
      sample_size: 10,
      scope: "global",
      features: [{ name: "temperature", importance: 0.2 }],
      metrics: { mae: 0.5 },
      interpretation_notes: [],
      limitations: ["Illustrative test fixture"],
    };
    expect(validateModel(m).scope).toBe("global");
    expect(() => validateModel({ ...m, scope: "station" })).toThrow();
    expect(() =>
      validateModel({ ...m, features: [{ name: "x", importance: NaN }] }),
    ).toThrow();
  });
  it("requires resource provenance and valid coordinates", () => {
    expect(
      parseResources(
        "name,category,latitude,longitude,source\nCenter,Support,40.7,-73.9,NYC",
      )[0].name,
    ).toBe("Center");
    expect(() =>
      parseResources(
        "name,category,latitude,longitude,source\nCenter,Support,100,-73.9,NYC",
      ),
    ).toThrow();
  });
});

import stationsCSV from "../../public/data/stations.csv?raw";
import linesJSON from "../../public/data/subway_lines.geojson?raw";
import boroughJSON from "../../public/data/boroughs.geojson?raw";
import { serviceRoute } from "./data";
describe("bundled official geography", () => {
  it("loads one marker per official complex with valid NYC coordinates", () => {
    const s = parseStations(stationsCSV);
    expect(s.length).toBe(445);
    expect(new Set(s.map((x) => x.id)).size).toBe(s.length);
    expect(
      s.every((x) => x.lat > 40 && x.lat < 42 && x.lng > -75 && x.lng < -73),
    ).toBe(true);
    expect(s.some((x) => x.routes.length > 5)).toBe(true);
    expect(s.filter((x) => x.borough === "Brooklyn")).toHaveLength(156);
    expect(
      s.every((x) =>
        ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"].includes(
          x.borough,
        ),
      ),
    ).toBe(true);
  });
  it("has real line and shoreline polygon features in longitude-latitude order", () => {
    const lines = JSON.parse(linesJSON),
      boroughs = JSON.parse(boroughJSON);
    expect(lines.features).toHaveLength(29);
    expect(boroughs.features).toHaveLength(5);
    const point = lines.features[0].geometry.coordinates[0][0];
    expect(point[0]).toBeLessThan(-73);
    expect(point[1]).toBeGreaterThan(40);
    expect(
      boroughs.features.every((f: { geometry: { type: string } }) =>
        ["Polygon", "MultiPolygon"].includes(f.geometry.type),
      ),
    ).toBe(true);
  });
  it("preserves official shuttle colors and peak-service route matching", () => {
    expect(serviceRoute("SF")).toBe("S");
    expect(serviceRoute("ST")).toBe("S");
    expect(serviceRoute("SR")).toBe("S");
    expect(serviceRoute("5 Peak")).toBe("5");
    expect(serviceRoute("SIR")).toBe("SIR");
  });
});

import { summarizeStations } from "./data";
it("indexes large observation sets without mixing station denominators", () => {
  const rows = validateResearch(csv + "\n2,2026-01-01,4,200", stations);
  const grouped = summarizeStations(rows);
  expect(grouped.get("001")?.rate).toBeCloseTo((10 / 9100) * 1e6);
  expect(grouped.get("2")?.rate).toBe(20000);
  expect(grouped.size).toBe(2);
});

import { scaleCeiling } from "./data";
it("caps map colors at the 95th percentile without changing observations", () => {
  const values = [...Array.from({ length: 20 }, (_, i) => i + 1), 10000];
  expect(scaleCeiling(values)).toBe(20);
  expect(values.at(-1)).toBe(10000);
  expect(scaleCeiling([null, 0, 0])).toBe(1);
});

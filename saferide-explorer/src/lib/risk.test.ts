import { describe, expect, it } from "vitest";
import { dayTypeOf, distanceKm, nearestStation, parseRisk, periodOf, riskFor, safestTime } from "./risk";
import { buildReport } from "../components/ReportModal";
import { DICTS, translate } from "./i18n";
import type { Station } from "../types/data";

const csv = `station_complex_id,period,day_type,rate,percentile,level,vs_average
621,late_night,weekend,12.928,99.1,very_high,25.67
621,morning,weekday,1.76,75.1,moderate,3.49
621,midday,weekday,3.847,88.6,high,7.64
001,morning,weekday,0.2,10,low,0.4
bad,noon,weekday,1,1,low,1`;

describe("risk table", () => {
  const table = parseRisk(csv);
  it("parses valid rows, keeps IDs as strings, and skips invalid ones", () => {
    expect(table.get("621")?.length).toBe(3);
    expect(table.has("001")).toBe(true);
    expect(table.has("1")).toBe(false);
    expect(table.has("bad")).toBe(false);
  });
  it("looks up a station, period and day type", () => {
    expect(riskFor(table, "621", "late_night", "weekend")?.level).toBe("very_high");
    expect(riskFor(table, "621", "night", "weekend")).toBeNull();
  });
  it("finds the lowest-risk time", () => {
    expect(safestTime(table, "621")?.period).toBe("morning");
  });
});

describe("time windows match the model", () => {
  const at = (h: number, day = 3) => new Date(2026, 11, day, h, 30); // Dec 2026: 3rd is Thursday, 5th is Saturday
  it("maps hours to periods", () => {
    expect(periodOf(at(2))).toBe("late_night");
    expect(periodOf(at(8))).toBe("morning");
    expect(periodOf(at(12))).toBe("midday");
    expect(periodOf(at(17))).toBe("evening");
    expect(periodOf(at(22))).toBe("night");
  });
  it("detects weekends", () => {
    expect(dayTypeOf(at(12, 3))).toBe("weekday");
    expect(dayTypeOf(at(12, 5))).toBe("weekend");
  });
});

describe("nearest station", () => {
  const stations: Station[] = [
    { id: "a", name: "Times Sq", borough: "Manhattan", routes: [], lat: 40.7557, lng: -73.9871 },
    { id: "b", name: "Broadway Junction", borough: "Brooklyn", routes: [], lat: 40.6789, lng: -73.9035 },
  ];
  it("computes distances", () => {
    expect(distanceKm(40.7557, -73.9871, 40.7557, -73.9871)).toBe(0);
    expect(distanceKm(40.7557, -73.9871, 40.6789, -73.9035)).toBeGreaterThan(10);
  });
  it("picks the closest station", () => {
    expect(nearestStation(stations, 40.68, -73.905)?.station.id).toBe("b");
  });
});

describe("report", () => {
  it("includes the original text when translated", () => {
    const r = buildReport({ category: "Theft", station: "Times Sq, Manhattan", detail: "uptown platform", when: "Dec 5, 2026, 9:00 PM",
      english: "My phone was stolen.", original: "我的手机被偷了。", source: "zh", translated: true });
    expect(r).toContain("Type: Theft");
    expect(r).toContain("Times Sq, Manhattan (uptown platform)");
    expect(r).toContain("My phone was stolen.");
    expect(r).toContain("Original text (zh):");
  });
  it("notes when translation was not available", () => {
    const r = buildReport({ category: "Other", station: "", detail: "", when: "", english: "hola", original: "hola", source: "es", translated: false });
    expect(r).toContain("Location: Not specified");
    expect(r).toContain("automatic translation was not available");
  });
});

describe("translations", () => {
  it("every language has every English key", () => {
    const keys = Object.keys(DICTS.en);
    for (const lang of ["zh", "ko", "es"] as const) {
      expect(keys.filter((k) => !(k in DICTS[lang]))).toEqual([]);
    }
  });
  it("fills placeholders", () => {
    expect(translate("en", "riskVsAverage", { x: "2.0" })).toBe("2.0× the citywide average per rider");
  });
});

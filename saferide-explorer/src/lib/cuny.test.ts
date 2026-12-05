import { describe, expect, it } from "vitest";
import { CAMPUSES, planTrips, suggestFor, summarize, toMinutes, weekdayName } from "./cuny";
import { parseRisk } from "./risk";
import { readFileSync } from "node:fs";

const csv = `station_complex_id,period,day_type,rate,percentile,level,vs_average,riders_per_hour
H,morning,weekday,0.2,10,low,0.4,100
H,midday,weekday,0.2,10,low,0.4,100
H,evening,weekday,0.3,20,low,0.6,100
H,night,weekday,3,90,high,6,100
H,late_night,weekday,8,99,very_high,16,10
C,morning,weekday,0.4,30,low,0.8,100
C,midday,weekday,1,60,moderate,2,100
C,evening,weekday,1,60,moderate,2,100
C,night,weekday,2,82,high,4,100
C,late_night,weekday,5,97,very_high,10,10`;
const table = parseRisk(csv);

describe("CUNY commute", () => {
  it("parses class times", () => {
    expect(toMinutes("18:30")).toBe(1110);
    expect(toMinutes("25:00")).toBeNull();
    expect(toMinutes("")).toBeNull();
  });
  it("rates both trips with the right time periods", () => {
    const trips = planTrips(table, "C", "H", [{ id: "x", days: [2], start: "10:30", end: "21:20" }], 45);
    expect(trips).toHaveLength(2);
    const [to, from] = trips;
    expect(to.stops.map((s) => s.minutes)).toEqual([575, 620]); // leave home 9:35, at campus 10:20
    expect(to.worst?.level).toBe("moderate");
    expect(from.stops.map((s) => s.minutes)).toEqual([1290, 1335]); // campus 21:30, home 22:15
    expect(from.worst?.level).toBe("high");
  });
  it("moves past midnight into the next day", () => {
    const [, from] = planTrips(table, "C", "H", [{ id: "x", days: [5], start: "20:00", end: "23:40" }], 45);
    expect(from.stops[1].day).toBe(6);
    expect(from.stops[1].minutes).toBe(35);
  });
  it("suggests a safer class window for a risky trip", () => {
    const [, from] = planTrips(table, "C", "H", [{ id: "x", days: [2], start: "18:30", end: "21:20" }], 45);
    const s = suggestFor(table, from);
    expect(s?.period).toBe("midday");
    expect(s?.cell.level).toBe("moderate");
    expect(summarize([from]).riskiest).toBe(from);
  });
  it("every campus points at a real station in the bundled data", () => {
    const ids = new Set(readFileSync("public/data/stations.csv", "utf8").split("\n").slice(1).map((l) => l.split(",")[0].replace(/"/g, "")));
    for (const c of CAMPUSES) expect(ids.has(c.stationId), c.name).toBe(true);
  });
  it("names weekdays", () => {
    expect(weekdayName(0, "en", "long")).toBe("Sunday");
    expect(weekdayName(1, "en", "long")).toBe("Monday");
  });
});

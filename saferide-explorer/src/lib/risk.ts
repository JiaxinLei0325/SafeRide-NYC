import Papa from "papaparse";
import type { Station } from "../types/data";

export type Period = "late_night" | "morning" | "midday" | "evening" | "night";
export type DayType = "weekday" | "weekend";
export type Level = "low" | "moderate" | "high" | "very_high";
export type RiskCell = { period: Period; dayType: DayType; rate: number; percentile: number; level: Level; vsAverage: number };
export type RiskTable = Map<string, RiskCell[]>;

export const PERIODS: Period[] = ["morning", "midday", "evening", "night", "late_night"];
const LEVELS: Level[] = ["low", "moderate", "high", "very_high"];

/** Same time windows the model was trained on. */
export function periodOf(d: Date): Period {
  const h = d.getHours();
  if (h < 6) return "late_night";
  if (h < 10) return "morning";
  if (h < 16) return "midday";
  if (h < 20) return "evening";
  return "night";
}

/** Uses New York time so the answer matches the subway, wherever the viewer is. */
export function nycNow(now = new Date()): Date {
  try {
    return new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  } catch {
    return now;
  }
}

export function dayTypeOf(d: Date): DayType {
  const day = d.getDay();
  return day === 0 || day === 6 ? "weekend" : "weekday";
}

export function parseRisk(text: string): RiskTable {
  const parsed = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true });
  const table: RiskTable = new Map();
  for (const r of parsed.data) {
    const id = String(r.station_complex_id ?? "").trim();
    const period = r.period as Period;
    const dayType = r.day_type as DayType;
    const level = r.level as Level;
    const rate = Number(r.rate), percentile = Number(r.percentile), vsAverage = Number(r.vs_average);
    if (!id || !PERIODS.includes(period) || !["weekday", "weekend"].includes(dayType) || !LEVELS.includes(level) ||
        ![rate, percentile, vsAverage].every(Number.isFinite)) continue;
    const list = table.get(id) ?? [];
    list.push({ period, dayType, rate, percentile, level, vsAverage });
    table.set(id, list);
  }
  return table;
}

export function riskFor(table: RiskTable, id: string, period: Period, dayType: DayType) {
  return table.get(id)?.find((c) => c.period === period && c.dayType === dayType) ?? null;
}

export function safestTime(table: RiskTable, id: string) {
  const cells = table.get(id) ?? [];
  return cells.length ? cells.reduce((a, b) => (b.rate < a.rate ? b : a)) : null;
}

/** Great-circle distance in km. */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function nearestStation(stations: Station[], lat: number, lng: number) {
  let best: Station | null = null, bestKm = Infinity;
  for (const s of stations) {
    const km = distanceKm(lat, lng, s.lat, s.lng);
    if (km < bestKm) { best = s; bestKm = km; }
  }
  return best ? { station: best, km: bestKm } : null;
}

export function formatDistance(km: number) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unavailable"));
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}

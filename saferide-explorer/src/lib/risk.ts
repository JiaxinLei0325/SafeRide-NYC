import Papa from "papaparse";
import type { Station } from "../types/data";

export type Period = "late_night" | "morning" | "midday" | "evening" | "night";
export type DayType = "weekday" | "weekend";
export type Level = "low" | "moderate" | "high" | "very_high";
export type RiskCell = { period: Period; dayType: DayType; rate: number; percentile: number; level: Level; vsAverage: number; ridersPerHour: number | null };
export type Crowd = "quiet" | "normal" | "busy";
export type RiskTable = Map<string, RiskCell[]>;

export const PERIODS: Period[] = ["morning", "midday", "evening", "night", "late_night"];
const LEVELS: Level[] = ["low", "moderate", "high", "very_high"];

/** Same time windows the model was trained on. */
export function periodOf(d: Date): Period {
  return periodOfHour(d.getHours());
}

export function periodOfHour(h: number): Period {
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
    const rawRiders = String(r.riders_per_hour ?? "").trim();
    const riders = rawRiders === "" ? NaN : Number(rawRiders);
    const ridersPerHour = Number.isFinite(riders) && riders >= 0 ? riders : null;
    if (!id || !PERIODS.includes(period) || !["weekday", "weekend"].includes(dayType) || !LEVELS.includes(level) ||
        ![rate, percentile, vsAverage].every(Number.isFinite)) continue;
    const list = table.get(id) ?? [];
    list.push({ period, dayType, rate, percentile, level, vsAverage, ridersPerHour });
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

/** How busy this time slot usually is compared with the same station's busiest slot. */
export function crowdOf(table: RiskTable, id: string, cell: RiskCell): Crowd | null {
  if (cell.ridersPerHour == null) return null;
  const peak = Math.max(...(table.get(id) ?? []).map((c) => c.ridersPerHour ?? 0));
  if (!(peak > 0)) return null;
  const share = cell.ridersPerHour / peak;
  return share < 0.25 ? "quiet" : share < 0.6 ? "normal" : "busy";
}

/** Rounds a rider count so it does not look more precise than the estimate is. */
export function roughCount(n: number) {
  if (n < 100) return Math.max(10, Math.round(n / 10) * 10);
  if (n < 1000) return Math.round(n / 50) * 50;
  return Math.round(n / 500) * 500;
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

/** Follows the device location. Returns a function that stops watching. */
export function watchPosition(onPos: (p: GeolocationPosition) => void, onError: (e: unknown) => void): () => void {
  if (!("geolocation" in navigator)) {
    onError(new Error("unavailable"));
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(onPos, onError, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
  return () => navigator.geolocation.clearWatch(id);
}

/** Switch stations only when the new one is clearly closer, so the card does not flicker between two nearby stations. */
export function shouldSwitch(currentKm: number | null, nextKm: number, sameStation: boolean) {
  if (sameStation) return false;
  if (currentKm == null) return true;
  return nextKm < currentKm - 0.05;
}

export function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unavailable"));
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}

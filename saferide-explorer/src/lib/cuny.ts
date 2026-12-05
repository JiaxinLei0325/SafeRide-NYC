import { periodOfHour, riskFor, type DayType, type Level, type Period, type RiskCell, type RiskTable } from "./risk";

/** CUNY campuses and the subway station most students use. busNote = the last leg is usually a bus. */
export type Campus = { id: string; name: string; stationId: string; busNote?: boolean };
export const CAMPUSES: Campus[] = [
  { id: "lagcc", name: "LaGuardia Community College", stationId: "460" },
  { id: "baruch", name: "Baruch College", stationId: "405" },
  { id: "bmcc", name: "Borough of Manhattan CC (BMCC)", stationId: "327" },
  { id: "bcc", name: "Bronx Community College", stationId: "384" },
  { id: "brooklyn", name: "Brooklyn College", stationId: "359" },
  { id: "ccny", name: "City College of New York", stationId: "305" },
  { id: "citytech", name: "City Tech (NYC College of Technology)", stationId: "636" },
  { id: "gc", name: "CUNY Graduate Center", stationId: "607" },
  { id: "law", name: "CUNY School of Law", stationId: "606" },
  { id: "sps", name: "CUNY School of Professional Studies", stationId: "609" },
  { id: "newmark", name: "Craig Newmark Graduate School of Journalism", stationId: "611" },
  { id: "guttman", name: "Guttman Community College", stationId: "609" },
  { id: "hostos", name: "Hostos Community College", stationId: "603" },
  { id: "hunter", name: "Hunter College", stationId: "399" },
  { id: "johnjay", name: "John Jay College of Criminal Justice", stationId: "614" },
  { id: "kbcc", name: "Kingsborough Community College", stationId: "55", busNote: true },
  { id: "lehman", name: "Lehman College", stationId: "380" },
  { id: "macaulay", name: "Macaulay Honors College", stationId: "314" },
  { id: "mec", name: "Medgar Evers College", stationId: "626" },
  { id: "qc", name: "Queens College", stationId: "259", busNote: true },
  { id: "qcc", name: "Queensborough Community College", stationId: "254", busNote: true },
  { id: "york", name: "York College", stationId: "278" },
];

export type ClassSlot = { id: string; days: number[]; start: string; end: string };
export type Stop = { stationId: string; minutes: number; day: number; cell: RiskCell | null };
export type Trip = { kind: "to" | "from"; day: number; slot: ClassSlot; stops: Stop[]; worst: RiskCell | null };
export type Suggestion = { trip: Trip; period: Period; cell: RiskCell };

const LEVEL_RANK: Record<Level, number> = { low: 0, moderate: 1, high: 2, very_high: 3 };
export const levelRank = (l: Level) => LEVEL_RANK[l];

export function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  return h < 24 && mm < 60 ? h * 60 + mm : null;
}

export const dayTypeOfDay = (day: number): DayType => (day === 0 || day === 6 ? "weekend" : "weekday");

/** Minutes may run past midnight or before it; the day moves with them. */
function stopAt(table: RiskTable, stationId: string, day: number, minutes: number): Stop {
  const shift = Math.floor(minutes / 1440);
  const m = minutes - shift * 1440;
  const d = (((day + shift) % 7) + 7) % 7;
  return { stationId, minutes: m, day: d, cell: riskFor(table, stationId, periodOfHour(Math.floor(m / 60)), dayTypeOfDay(d)) };
}

function worstOf(stops: Stop[]) {
  let worst: RiskCell | null = null;
  for (const s of stops) if (s.cell && (!worst || s.cell.percentile > worst.percentile)) worst = s.cell;
  return worst;
}

/** Trips to campus (arrive 10 minutes before class) and home (leave 10 minutes after class). */
export function planTrips(table: RiskTable, campusStation: string, homeStation: string, slots: ClassSlot[], commuteMin: number): Trip[] {
  const trips: Trip[] = [];
  for (const slot of slots) {
    const start = toMinutes(slot.start), end = toMinutes(slot.end);
    if (start == null || end == null) continue;
    for (const day of [...slot.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) {
      const to = [stopAt(table, homeStation, day, start - 10 - commuteMin), stopAt(table, campusStation, day, start - 10)];
      const endM = end > start ? end : end + 1440;
      const from = [stopAt(table, campusStation, day, endM + 10), stopAt(table, homeStation, day, endM + 10 + commuteMin)];
      trips.push({ kind: "to", day, slot, stops: to, worst: worstOf(to) });
      trips.push({ kind: "from", day, slot, stops: from, worst: worstOf(from) });
    }
  }
  const order = (t: Trip) => ((t.day + 6) % 7) * 1440 + (toMinutes(t.kind === "to" ? t.slot.start : t.slot.end) ?? 0) + (t.kind === "from" ? 1 : 0);
  return trips.sort((a, b) => order(a) - order(b));
}

/** For a high-risk trip, the class time window that would make the same trip clearly safer. */
export function suggestFor(table: RiskTable, trip: Trip): Suggestion | null {
  if (!trip.worst || levelRank(trip.worst.level) < 2) return null;
  const dayType = dayTypeOfDay(trip.day);
  let best: Suggestion | null = null;
  const options: Period[] = trip.kind === "to" ? ["morning", "midday", "evening"] : ["midday", "evening", "night"];
  for (const period of options) {
    const cells = trip.stops.map((s) => riskFor(table, s.stationId, period, dayType));
    if (cells.some((c) => !c)) continue;
    const worst = cells.reduce((a, b) => (b!.percentile > a!.percentile ? b : a))!;
    if (levelRank(worst.level) < levelRank(trip.worst.level) && (!best || worst.percentile < best.cell.percentile))
      best = { trip, period, cell: worst };
  }
  return best;
}

export function summarize(trips: Trip[]) {
  const counts: Record<Level, number> = { low: 0, moderate: 0, high: 0, very_high: 0 };
  let riskiest: Trip | null = null;
  for (const t of trips) {
    if (!t.worst) continue;
    counts[t.worst.level]++;
    if (!riskiest || t.worst.percentile > riskiest.worst!.percentile) riskiest = t;
  }
  return { counts, riskiest };
}

export const formatClock = (minutes: number, lang: string) =>
  new Date(2026, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });

export const weekdayName = (day: number, lang: string, style: "short" | "long" = "short") =>
  new Date(2026, 1, 1 + day).toLocaleDateString(lang, { weekday: style }); // Feb 1, 2026 is a Sunday

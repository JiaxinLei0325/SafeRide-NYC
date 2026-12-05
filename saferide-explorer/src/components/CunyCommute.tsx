import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bus, GraduationCap, Lightbulb, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useLang } from "../lib/i18n";
import { CAMPUSES, formatClock, planTrips, suggestFor, summarize, toMinutes, weekdayName, type ClassSlot, type Trip } from "../lib/cuny";
import type { Level, RiskTable } from "../lib/risk";
import type { Station } from "../types/data";

const STORE = "saferide-cuny";
const LEVEL_KEY: Record<Level, string> = { low: "riskLow", moderate: "riskModerate", high: "riskHigh", very_high: "riskVeryHigh" };
const WEEK = [1, 2, 3, 4, 5, 6, 0];
type Saved = { campus: string; home: string; commute: number; slots: ClassSlot[] };
const EXAMPLE: Saved = {
  campus: "lagcc",
  home: "",
  commute: 45,
  slots: [
    { id: "a", days: [1, 3], start: "10:30", end: "12:20" },
    { id: "b", days: [2, 4], start: "18:30", end: "21:20" },
  ],
};
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (s && Array.isArray(s.slots)) return { ...EXAMPLE, ...s };
  } catch { /* storage unavailable */ }
  return EXAMPLE;
}
const newId = () => Math.random().toString(36).slice(2, 9);

export default function CunyCommute({ stations, risk, onOpenStation }: { stations: Station[]; risk: RiskTable | null; onOpenStation: (s: Station) => void }) {
  const { t, lang } = useLang();
  const [state, setState] = useState<Saved>(load);
  const [homeText, setHomeText] = useState("");
  const byId = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);
  const label = (s: Station) => (s.routes.length ? `${s.name} (${s.routes.join(" ")})` : s.name);
  const labels = useMemo(() => stations.map((s) => ({ id: s.id, text: label(s) })).sort((a, b) => a.text.localeCompare(b.text)), [stations]);
  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* ignore */ }
  }, [state]);
  useEffect(() => {
    const s = byId.get(state.home);
    if (s && !homeText) setHomeText(label(s));
  }, [byId, state.home]); // eslint-disable-line react-hooks/exhaustive-deps

  const campus = CAMPUSES.find((c) => c.id === state.campus) ?? CAMPUSES[0];
  const campusStation = byId.get(campus.stationId);
  const home = byId.get(state.home);
  const patch = (p: Partial<Saved>) => setState((s) => ({ ...s, ...p }));
  const setSlot = (id: string, p: Partial<ClassSlot>) => patch({ slots: state.slots.map((s) => (s.id === id ? { ...s, ...p } : s)) });

  function pickHome(text: string) {
    setHomeText(text);
    const q = text.trim().toLowerCase();
    const hit = labels.find((l) => l.text.toLowerCase() === q) ?? (stations.filter((s) => s.name.toLowerCase() === q).length === 1 ? { id: stations.find((s) => s.name.toLowerCase() === q)!.id } : undefined);
    patch({ home: hit ? hit.id : "" });
  }

  const trips = useMemo(
    () => (risk && home && campusStation ? planTrips(risk, campusStation.id, home.id, state.slots, state.commute) : []),
    [risk, home, campusStation, state.slots, state.commute],
  );
  const { counts, riskiest } = summarize(trips);
  const badSlots = state.slots.filter((s) => { const a = toMinutes(s.start), b = toMinutes(s.end); return a == null || b == null || !s.days.length; });

  const levelPill = (l: Level | undefined) => l ? <span className={"lvl lvl-" + l}>{t(LEVEL_KEY[l])}</span> : <span className="lvl">–</span>;
  const tripLabel = (tr: Trip) => (tr.kind === "to" ? t("cunyToCampus") : t("cunyToHome"));
  const stopName = (id: string) => byId.get(id)?.name ?? id;

  return (
    <div className="cuny">
      <div className="eyebrow"><GraduationCap size={14} /> CUNY COMMUTE</div>
      <h1>{t("cunyTitle")}</h1>
      <p className="page-lead">{t("cunyLead")}</p>

      <div className="cuny-grid">
        <section className="cuny-card">
          <h2>{t("cunyYourTrip")}</h2>
          <label className="cuny-field">
            <span>{t("cunyCampus")}</span>
            <select value={campus.id} onChange={(e) => patch({ campus: e.target.value })}>
              {CAMPUSES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {campusStation && (
            <p className="cuny-hint">
              {t("cunyCampusStation")}: <button className="link-button" onClick={() => onOpenStation(campusStation)}>{campusStation.name}</button>
            </p>
          )}
          {campus.busNote && <p className="cuny-hint warn"><Bus size={14} /> {t("cunyBusNote")}</p>}
          <label className="cuny-field">
            <span>{t("cunyHome")}</span>
            <input list="cuny-stations" value={homeText} placeholder={t("cunyHomePlaceholder")} onChange={(e) => pickHome(e.target.value)} />
            <datalist id="cuny-stations">
              {labels.map((l) => <option key={l.id} value={l.text} />)}
            </datalist>
          </label>
          {homeText && !home && <p className="cuny-hint warn">{t("cunyPickFromList")}</p>}
          <label className="cuny-field">
            <span>{t("cunyCommute")}</span>
            <input type="number" min={10} max={150} step={5} value={state.commute}
              onChange={(e) => patch({ commute: Math.min(150, Math.max(10, Number(e.target.value) || 45)) })} />
          </label>
          <p className="cuny-privacy">{t("cunyPrivacy")}</p>
        </section>

        <section className="cuny-card">
          <h2>{t("cunyClasses")}</h2>
          {state.slots.map((s, i) => (
            <div className="cuny-slot" key={s.id}>
              <div className="cuny-slot-top">
                <strong>{t("cunyClassN", { n: i + 1 })}</strong>
                <button className="icon-button" aria-label={t("cunyRemove")} title={t("cunyRemove")} onClick={() => patch({ slots: state.slots.filter((x) => x.id !== s.id) })}>
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="cuny-days" role="group" aria-label={t("cunyDays")}>
                {WEEK.map((d) => (
                  <button key={d} aria-pressed={s.days.includes(d)} className={s.days.includes(d) ? "active" : ""}
                    onClick={() => setSlot(s.id, { days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d] })}>
                    {weekdayName(d, lang)}
                  </button>
                ))}
              </div>
              <div className="cuny-times">
                <label>{t("cunyStart")}<input type="time" value={s.start} onChange={(e) => setSlot(s.id, { start: e.target.value })} /></label>
                <label>{t("cunyEnd")}<input type="time" value={s.end} onChange={(e) => setSlot(s.id, { end: e.target.value })} /></label>
              </div>
            </div>
          ))}
          <button className="secondary-button" onClick={() => patch({ slots: [...state.slots, { id: newId(), days: [], start: "09:00", end: "10:50" }] })}>
            <Plus size={16} /> {t("cunyAdd")}
          </button>
          {badSlots.length > 0 && <p className="cuny-hint warn">{t("cunyFixClasses")}</p>}
        </section>
      </div>

      <section className="cuny-card cuny-results" aria-live="polite">
        <h2>{t("cunyResults")}</h2>
        {!risk ? <p className="muted">{t("riskUnavailable")}</p> : !home ? <p className="muted">{t("cunyNeedHome")}</p> : !trips.length ? <p className="muted">{t("cunyNeedClasses")}</p> : (
          <>
            <div className="cuny-counts">
              {(["very_high", "high", "moderate", "low"] as Level[]).map((l) => (
                <div key={l} className={"cuny-count lvl-" + l}><strong>{counts[l]}</strong><span>{t(LEVEL_KEY[l])}</span></div>
              ))}
              <p className="cuny-hint">{t("cunyTripsWeek", { n: trips.length })}</p>
            </div>
            {riskiest?.worst && (
              <div className={"cuny-callout lvl-border-" + riskiest.worst.level}>
                <AlertTriangle size={18} />
                <div>
                  <strong>{t("cunyRiskiest")}</strong>
                  <p>{t("cunyRiskiestText", {
                    day: weekdayName(riskiest.day, lang, "long"), trip: tripLabel(riskiest),
                    time: formatClock(riskiest.stops[0].minutes, lang), x: riskiest.worst.vsAverage.toFixed(1),
                  })}</p>
                </div>
              </div>
            )}
            <div className="cuny-table-wrap">
              <table className="cuny-table">
                <thead><tr><th>{t("cunyDay")}</th><th>{t("cunyTrip")}</th><th>{t("cunyStops")}</th><th>{t("cunyRisk")}</th></tr></thead>
                <tbody>
                  {trips.map((tr, i) => {
                    const sug = suggestFor(risk, tr);
                    return (
                      <tr key={i} className={tr.worst && tr.worst.level !== "low" && tr.worst.level !== "moderate" ? "risky" : ""}>
                        <td>{weekdayName(tr.day, lang)}</td>
                        <td>{tripLabel(tr)}<small>{formatClock(tr.stops[0].minutes, lang)} → {formatClock(tr.stops[1].minutes, lang)}</small></td>
                        <td>
                          {tr.stops.map((s, j) => (
                            <span key={j} className="cuny-stop">{stopName(s.stationId)} {levelPill(s.cell?.level)}</span>
                          ))}
                          {sug && <span className="cuny-suggest"><Lightbulb size={13} /> {t(tr.kind === "to" ? "cunySuggestStart" : "cunySuggestEnd", { period: t(sug.period), level: t(LEVEL_KEY[sug.cell.level]) })}</span>}
                        </td>
                        <td>{levelPill(tr.worst?.level)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="risk-note">{t("cunyMethod")}</p>
          </>
        )}
      </section>

      <section className="cuny-card cuny-tips">
        <h2><ShieldCheck size={18} /> {t("cunyTipsTitle")}</h2>
        <ul>
          <li>{t("cunyTip1")}</li>
          <li>{t("cunyTip2")}</li>
          <li>{t("cunyTip3")}</li>
          <li>{t("cunyTip4")}</li>
        </ul>
        <p className="cuny-hint">{t("cunyNotAvoid")}</p>
      </section>
    </div>
  );
}

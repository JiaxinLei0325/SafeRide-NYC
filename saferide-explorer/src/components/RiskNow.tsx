import { useEffect, useState } from "react";
import { Clock, Radio, ShieldCheck, Users } from "lucide-react";
import { useLang } from "../lib/i18n";
import {
  PERIODS,
  crowdOf,
  dayTypeOf,
  nycNow,
  periodOf,
  riskFor,
  roughCount,
  safestTime,
  type DayType,
  type Level,
  type Period,
  type RiskTable,
} from "../lib/risk";

const LEVEL_KEY: Record<Level, string> = { low: "riskLow", moderate: "riskModerate", high: "riskHigh", very_high: "riskVeryHigh" };

/** Shows the model's predicted risk for this station now, with a picker to check other times. */
export default function RiskNow({ stationId, table, live = false }: { stationId: string; table: RiskTable | null; live?: boolean }) {
  const { t, lang } = useLang();
  const [now, setNow] = useState(() => nycNow());
  // null means "follow the clock"; a picked time stays until the user taps Now.
  const [picked, setPicked] = useState<{ period: Period; dayType: DayType } | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => setNow(nycNow()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const period = picked?.period ?? periodOf(now);
  const dayType = picked?.dayType ?? dayTypeOf(now);
  const isNow = period === periodOf(now) && dayType === dayTypeOf(now);
  const setPeriod = (p: Period) => setPicked({ period: p, dayType });
  const setDayType = (d: DayType) => setPicked({ period, dayType: d });
  if (!table) return null;
  const cell = riskFor(table, stationId, period, dayType);
  const safest = safestTime(table, stationId);
  if (!cell) return <section className="risk-card"><p className="muted">{t("riskUnavailable")}</p></section>;
  const crowd = crowdOf(table, stationId, cell);
  const riders = cell.ridersPerHour == null ? null : roughCount(cell.ridersPerHour).toLocaleString(lang);
  const levelIndex = ["low", "moderate", "high", "very_high"].indexOf(cell.level);
  return (
    <section className={"risk-card risk-" + cell.level} aria-live="polite">
      <div className="risk-top">
        <span className="risk-eyebrow"><Clock size={13} /> {isNow ? t("riskNow") : t("riskAt")}</span>
        <span className="risk-when">{t(period)} · {t(dayType)}</span>
      </div>
      {live && isNow && <p className="risk-live"><Radio size={13} /> {t("liveUpdating")}</p>}
      <div className="risk-level">
        <strong>{t(LEVEL_KEY[cell.level])}</strong>
        <span className="risk-meter" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <i key={i} className={i <= levelIndex ? "on" : ""} />)}
        </span>
      </div>
      <p className="risk-facts">
        {t("riskVsAverage", { x: cell.vsAverage.toFixed(1) })}
        <br />
        {t("riskPercentile", { p: Math.round(cell.percentile) })}
      </p>
      {riders && (
        <p className={"risk-crowd" + (crowd ? " crowd-" + crowd : "")}>
          <Users size={14} /> {t("ridersTypical", { n: riders })}
          {crowd && <span className="crowd-tag">{t("crowd_" + crowd)}</span>}
        </p>
      )}
      {safest && (
        <p className="risk-safest"><ShieldCheck size={14} /> {t("riskSafest", { period: t(safest.period), day: t(safest.dayType) })}</p>
      )}
      <details className="risk-picker">
        <summary>{t("checkOtherTime")}</summary>
        <div className="risk-chips" role="group" aria-label={t("checkOtherTime")}>
          {(["weekday", "weekend"] as DayType[]).map((d) => (
            <button key={d} className={d === dayType ? "active" : ""} onClick={() => setDayType(d)}>{t(d)}</button>
          ))}
        </div>
        <div className="risk-chips" role="group">
          {PERIODS.map((p) => (
            <button key={p} className={p === period ? "active" : ""} onClick={() => setPeriod(p)}>{t(p)}</button>
          ))}
          {!isNow && (
            <button className="risk-now-button" onClick={() => setPicked(null)}>{t("now")}</button>
          )}
        </div>
      </details>
      <p className="risk-note">{t("riskModelNote")}</p>
    </section>
  );
}

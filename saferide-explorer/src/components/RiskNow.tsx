import { useMemo, useState } from "react";
import { Clock, ShieldCheck } from "lucide-react";
import { useLang } from "../lib/i18n";
import {
  PERIODS,
  dayTypeOf,
  nycNow,
  periodOf,
  riskFor,
  safestTime,
  type DayType,
  type Level,
  type Period,
  type RiskTable,
} from "../lib/risk";

const LEVEL_KEY: Record<Level, string> = { low: "riskLow", moderate: "riskModerate", high: "riskHigh", very_high: "riskVeryHigh" };

/** Shows the model's predicted risk for this station now, with a picker to check other times. */
export default function RiskNow({ stationId, table }: { stationId: string; table: RiskTable | null }) {
  const { t } = useLang();
  const now = useMemo(() => nycNow(), []);
  const [period, setPeriod] = useState<Period>(periodOf(now));
  const [dayType, setDayType] = useState<DayType>(dayTypeOf(now));
  const isNow = period === periodOf(now) && dayType === dayTypeOf(now);
  if (!table) return null;
  const cell = riskFor(table, stationId, period, dayType);
  const safest = safestTime(table, stationId);
  if (!cell) return <section className="risk-card"><p className="muted">{t("riskUnavailable")}</p></section>;
  const levelIndex = ["low", "moderate", "high", "very_high"].indexOf(cell.level);
  return (
    <section className={"risk-card risk-" + cell.level} aria-live="polite">
      <div className="risk-top">
        <span className="risk-eyebrow"><Clock size={13} /> {isNow ? t("riskNow") : t("riskAt")}</span>
        <span className="risk-when">{t(period)} · {t(dayType)}</span>
      </div>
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
            <button className="risk-now-button" onClick={() => { setPeriod(periodOf(now)); setDayType(dayTypeOf(now)); }}>{t("now")}</button>
          )}
        </div>
      </details>
      <p className="risk-note">{t("riskModelNote")}</p>
    </section>
  );
}

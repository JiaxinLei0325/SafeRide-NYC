import { useState } from "react";
import { useReducedMotion } from "framer-motion";
import { AnimatedNumber } from "./Motion";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
} from "recharts";
import { ChartNoAxesCombined, CloudSun, BrainCircuit } from "lucide-react";
import type { Row, Model } from "../types/data";
import { aggregate, timeline } from "../lib/data";
export function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <ChartNoAxesCombined size={25} />
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}
export function Stats({ rows }: { rows: Row[] }) {
  const a = aggregate(rows);
  return (
    <>
      <div className="stats-grid">
        {(
          [
            ["Crimes against riders", a.incidents],
            ["Est. subway entries", a.ridership],
            ["Incidents / 1M entries", a.rate],
          ] as const
        ).map(([l, v]) => (
          <div key={l}>
            <span>{l}</span>
            <AnimatedNumber
              value={v}
              decimals={l === "Incidents / 1M entries" ? 2 : 0}
            />
            <small>
              {v === null
                ? "Awaiting research data"
                : l === "Incidents / 1M entries"
                  ? "Pooled, paired observations"
                  : l === "Est. subway entries"
                    ? "Estimated from MTA ridership"
                    : "Available observations"}
            </small>
          </div>
        ))}
      </div>
      <p className="coverage">
        {a.rows
          ? `${a.paired} of ${a.rows} station-day records have both fields. ${a.zeroEntries} paired records have zero entries. ${a.dates[0]} – ${a.dates.at(-1)}.`
          : "No observation period available."}{" "}
        Missing observations are never counted as zero.
      </p>
    </>
  );
}
export function Trend({ rows }: { rows: Row[] }) {
  const reduced = useReducedMotion();
  const [measure, setMeasure] = useState<"incidents" | "ridership" | "rate">(
    "incidents",
  );
  const [resolution, setResolution] = useState<"daily" | "weekly" | "monthly">(
    "monthly",
  );
  const data = timeline(rows, resolution);
  return (
    <section className="data-section">
      <div className="section-heading">
        <h3>Historical trends</h3>
        <select
          aria-label="Trend resolution"
          value={resolution}
          onChange={(e) => setResolution(e.target.value as typeof resolution)}
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
      <div className="segmented">
        {(["incidents", "ridership", "rate"] as const).map((k) => (
          <button
            key={k}
            className={measure === k ? "active" : ""}
            onClick={() => setMeasure(k)}
          >
            {k === "rate"
              ? "Per 1M entries"
              : k === "incidents"
                ? "Crimes"
                : "Est. entries"}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <Empty title="The story starts with good data">
          Historical trends will appear when validated station observations are
          supplied.
        </Empty>
      ) : (
        <div className="chart">
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={data}>
              <CartesianGrid vertical={false} stroke="#e9edf2" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis width={48} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                dataKey={measure}
                stroke="var(--chart-accent)"
                fill="var(--chart-fill)"
                strokeWidth={2.5}
                connectNulls={false}
                animationDuration={700}
                isAnimationActive={!reduced}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
export function Patterns({ rows }: { rows: Row[] }) {
  const reduced = useReducedMotion();
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const data = days.map((day, i) => ({
    day,
    ...aggregate(
      rows.filter(
        (r) => (new Date(r.date + "T12:00:00Z").getUTCDay() + 6) % 7 === i,
      ),
    ),
  }));
  return (
    <section className="data-section">
      <h3>Temporal patterns</h3>
      {rows.length ? (
        <>
          <ResponsiveContainer width="100%" height={170}>
            <BarChart data={data}>
              <XAxis dataKey="day" tick={{ fontSize: 12 }} />
              <YAxis width={40} />
              <Tooltip />
              <Bar
                dataKey="incidents"
                fill="var(--chart-accent)"
                radius={[5, 5, 0, 0]}
                animationDuration={700}
                isAnimationActive={!reduced}
              />
            </BarChart>
          </ResponsiveContainer>
          <div className="comparison">
            {["Weekday", "Weekend"].map((label, i) => {
              const a = aggregate(
                rows.filter((r) => {
                  const d = new Date(r.date + "T12:00:00Z").getUTCDay();
                  return i ? d === 0 || d === 6 : d > 0 && d < 6;
                }),
              );
              return (
                <span key={label}>
                  {label}
                  <strong>{a.rate?.toFixed(2) ?? "—"}</strong>
                  <small>incidents / 1M entries</small>
                </span>
              );
            })}
          </div>
        </>
      ) : (
        <Empty title="Patterns pending">
          Daily observations support day-of-week analysis. Hourly patterns and
          crime categories require additional source fields.
        </Empty>
      )}
      <p className="muted">
        Time-of-day results come from our hourly analysis: late-night reported
        incident rates (12 to 6am) were about 9 times the morning rush rate. See
        the charts on our project website.
      </p>
    </section>
  );
}
export function Environment({ rows }: { rows: Row[] }) {
  const temp = rows.filter((r) => r.temperature !== null),
    rain = rows.filter((r) => r.precipitation !== null);
  return (
    <section className="data-section">
      <h3>
        <CloudSun size={18} /> Environmental conditions
      </h3>
      {temp.length || rain.length ? (
        <div className="comparison">
          <span>
            Mean temperature
            <strong>
              {temp.length
                ? (
                    temp.reduce((s, r) => s + r.temperature!, 0) / temp.length
                  ).toFixed(1) + " °C"
                : "—"}
            </strong>
          </span>
          <span>
            Mean precipitation
            <strong>
              {rain.length
                ? (
                    rain.reduce((s, r) => s + r.precipitation!, 0) / rain.length
                  ).toFixed(1) + " mm"
                : "—"}
            </strong>
          </span>
        </div>
      ) : (
        <p className="muted">
          Temperature and precipitation have not been supplied.
        </p>
      )}
      <p className="muted">
        Weather associations await externally validated analysis. Descriptive
        means use available station-day observations, not independent weather
        samples.
      </p>
    </section>
  );
}
export function ModelPanel({
  model,
  stationId,
}: {
  model: Model | null;
  stationId?: string;
}) {
  const reduced = useReducedMotion();
  const available =
    model &&
    (stationId
      ? model.scope === "global" || model.station_complex_id === stationId
      : model.scope === "global");
  return (
    <section className="data-section">
      <h3>
        <BrainCircuit size={18} /> Explainable AI
      </h3>
      {available ? (
        <>
          <strong>{model.model_name}</strong>
          <p className="muted">
            {model.explanation_method} · {model.evaluation_period} · n ={" "}
            {model.sample_size.toLocaleString()}
          </p>
          <div className="notice">
            {model.scope === "global"
              ? "Global explanation — these results do not explain an individual station."
              : `Station-specific explanation · complex ${model.station_complex_id}`}
          </div>
          <div className="comparison">
            {Object.entries(model.metrics).map(([k, v]) => (
              <span key={k}>
                {k}
                <strong>{v}</strong>
              </span>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={model.features} layout="vertical">
              <XAxis type="number" />
              <YAxis
                dataKey="name"
                type="category"
                width={100}
                tick={{ fontSize: 11 }}
              />
              <Tooltip />
              <Bar
                dataKey="importance"
                fill="var(--chart-accent)"
                animationDuration={700}
                isAnimationActive={!reduced}
              />
            </BarChart>
          </ResponsiveContainer>
          {model.interpretation_notes.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <h4>Model limitations</h4>
          {model.limitations.map((s, i) => (
            <p className="muted" key={i}>
              {s}
            </p>
          ))}
        </>
      ) : (
        <p className="muted">
          Model evaluation, feature importance, and AIX360 / TreeSHAP
          explanations are pending. Models run in the team's external Python
          pipeline.
        </p>
      )}
    </section>
  );
}

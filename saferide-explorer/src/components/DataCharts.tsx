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
} from "recharts";
import { ChartNoAxesCombined } from "lucide-react";
import type { Row } from "../types/data";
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

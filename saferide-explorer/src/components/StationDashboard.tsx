import { useState } from "react";
import { motion } from "framer-motion";
import { X, MapPin, ChevronUp, ChevronDown } from "lucide-react";
import type { Station, Row, Model } from "../types/data";
import { RouteBadges } from "./SubwayMap";
import { Stats, Trend, Patterns, ModelPanel } from "./DataCharts";
import RiskNow from "./RiskNow";
import type { RiskTable } from "../lib/risk";
import { useLang } from "../lib/i18n";
import { spring } from "./Motion";
export default function StationDashboard({
  station,
  rows,
  model,
  risk,
  live = false,
  onClose,
}: {
  station: Station;
  rows: Row[];
  model: Model | null;
  risk: RiskTable | null;
  live?: boolean;
  onClose: () => void;
}) {
  const { t } = useLang();
  const [size, setSize] = useState<"collapsed" | "medium" | "expanded">(
    "medium",
  );
  return (
    <motion.aside
      role="region"
      aria-label={`${station.name} dashboard`}
      className={"station-dashboard sheet-" + size}
      initial={{ y: 32, opacity: 0, scale: 0.985 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: 20, opacity: 0, scale: 0.985 }}
      transition={spring}
    >
      <motion.div
        className="sheet-handle"
        onPanEnd={(_, info) => {
          if (info.offset.y < -30) setSize("expanded");
          else if (info.offset.y > 30)
            setSize(size === "expanded" ? "medium" : "collapsed");
        }}
      >
        <button
          aria-label="Change bottom sheet size"
          onClick={() =>
            setSize(
              size === "medium"
                ? "expanded"
                : size === "expanded"
                  ? "collapsed"
                  : "medium",
            )
          }
        >
          <span />
        </button>
        <button
          aria-label="Collapse bottom sheet"
          onClick={() => setSize("collapsed")}
        >
          <ChevronDown size={16} />
        </button>
        <button
          aria-label="Expand bottom sheet"
          onClick={() => setSize("expanded")}
        >
          <ChevronUp size={16} />
        </button>
      </motion.div>
      <div className="dashboard-header">
        <div className="eyebrow">{t("stationExplorer")}</div>
        <button
          className="icon-button close"
          onClick={onClose}
          aria-label="Close station dashboard"
        >
          <X size={20} />
        </button>
        <h2>{station.name}</h2>
        <RouteBadges routes={station.routes} />
        <p>
          <MapPin size={14} />
          {station.borough} <span>· Complex {station.id}</span>
        </p>
      </div>
      <div className="dashboard-scroll">
        <RiskNow stationId={station.id} table={risk} live={live} />
        <div className="status-label">
          {rows.length ? "Observations available" : "Research data pending"}
        </div>
        <Stats rows={rows} />
        <Trend rows={rows} />
        <Patterns rows={rows} />
        <ModelPanel model={model} stationId={station.id} />
        <p className="research-note">
          {t("researchNote")}
        </p>
      </div>
    </motion.aside>
  );
}

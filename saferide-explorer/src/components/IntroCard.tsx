import { useId, useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, ChevronUp, MapPin } from "lucide-react";
import { TransitSignature, spring } from "./Motion";
import { storedPreference, savePreference } from "./Theme";
import { useLang } from "../lib/i18n";

export default function IntroCard({
  borough,
  onBorough,
}: {
  borough: string;
  onBorough: (value: string) => void;
}) {
  const { t } = useLang();
  const [collapsed, setCollapsed] = useState(
    () => storedPreference("saferide-intro-collapsed", "false") === "true",
  );
  const contentId = useId();
  function setMinimized(value: boolean) {
    setCollapsed(value);
    savePreference("saferide-intro-collapsed", String(value));
  }
  return (
    <motion.aside
      className={"map-intro" + (collapsed ? " intro-is-collapsed" : "")}
      aria-label="Map introduction"
      initial={false}
      exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
      transition={spring}
    >
      {collapsed ? (
        <button
          className="intro-restore"
          aria-label="Expand introduction"
          aria-expanded={false}
          onClick={() => setMinimized(false)}
        >
          <span className="intro-icon">
            <MapPin size={17} />
          </span>
          <span>Explore NYC</span>
          <ChevronUp size={16} />
        </button>
      ) : (
        <>
          <button
            className="intro-minimize icon-button"
            aria-label="Minimize introduction"
            aria-expanded={true}
            aria-controls={contentId}
            title="Minimize"
            onClick={() => setMinimized(true)}
          >
            <ChevronDown size={17} />
          </button>
          <div id={contentId} className="intro-content">
            <TransitSignature />
            <span className="eyebrow">{t("introEyebrow")}</span>
            <h1>
              {t("introTitle1")}
              <br />
              <span>{t("introTitle2")}</span>
            </h1>
            <p>
              {t("introBody1")}
              <br />
              {t("introBody2")}
            </p>
            <div className="intro-hint">
              <span className="intro-icon">
                <MapPin size={18} />
              </span>
              <small>{t("introHint")}</small>
            </div>
            <div className="borough-chips" aria-label="Quick borough filters">
              {["Manhattan", "Brooklyn", "Queens"].map((b) => (
                <button
                  key={b}
                  className={borough === b ? "active" : ""}
                  onClick={() => onBorough(borough === b ? "" : b)}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </motion.aside>
  );
}

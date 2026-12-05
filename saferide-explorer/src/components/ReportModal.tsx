import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check, Copy, ExternalLink, LocateFixed, MessageSquareText, X } from "lucide-react";
import type { Station } from "../types/data";
import { useLang, type Lang } from "../lib/i18n";
import { formatDistance, getPosition, nearestStation } from "../lib/risk";
import { spring } from "./Motion";

const CATEGORIES = [
  { id: "theft", key: "catTheft", en: "Theft" },
  { id: "harassment", key: "catHarassment", en: "Sexual harassment" },
  { id: "robbery", key: "catRobbery", en: "Robbery" },
  { id: "violence", key: "catViolence", en: "Assault / violence" },
  { id: "other", key: "catOther", en: "Other" },
];

export const LINKS = {
  howTo: "https://www.nyc.gov/site/nypd/services/victim-services/how-to-report-a-crime.page",
  online: "https://www.nypdonline.org/",
  nyc311: "https://portal.311.nyc.gov/",
};

type TranslatorLike = { translate: (s: string) => Promise<string> };
type TranslatorApi = {
  availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
  create: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<TranslatorLike>;
};
type DetectorApi = { create: () => Promise<{ detect: (s: string) => Promise<{ detectedLanguage: string }[]> }> };

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

/** Translate to English with the browser's built-in, on-device Translator API (recent Chrome). No server, no API key.
 *  Every step has a time limit, so a browser that is still downloading a language model falls back to the original text. */
export async function translateToEnglish(text: string, uiLang: Lang): Promise<{ text: string; translated: boolean; source: string }> {
  const g = globalThis as unknown as { Translator?: TranslatorApi; LanguageDetector?: DetectorApi };
  let source: string = uiLang;
  try {
    if (g.LanguageDetector) {
      const d = await withTimeout(g.LanguageDetector.create(), 4000);
      const [top] = await withTimeout(d.detect(text), 3000);
      if (top?.detectedLanguage && top.detectedLanguage !== "und") source = top.detectedLanguage;
    }
  } catch {
    /* keep UI language */
  }
  if (source.startsWith("en")) return { text, translated: false, source: "en" };
  if (!g.Translator) return { text, translated: false, source };
  try {
    const avail = await withTimeout(g.Translator.availability({ sourceLanguage: source, targetLanguage: "en" }), 3000);
    if (avail === "unavailable") return { text, translated: false, source };
    const tr = await withTimeout(g.Translator.create({ sourceLanguage: source, targetLanguage: "en" }), avail === "available" ? 5000 : 15000);
    return { text: await withTimeout(tr.translate(text), 8000), translated: true, source };
  } catch {
    return { text, translated: false, source };
  }
}

export function buildReport(o: { category: string; station: string; detail: string; when: string; english: string; original: string; source: string; translated: boolean }) {
  const lines = [
    "SUBWAY INCIDENT REPORT (prepared with SafeRide NYC)",
    `Type: ${o.category}`,
    `Location: ${o.station || "Not specified"}${o.detail ? ` (${o.detail})` : ""}`,
    `Date and time: ${o.when || "Not specified"}`,
    "",
    "Description:",
    o.english || "(no description)",
  ];
  if (o.translated && o.original.trim() !== o.english.trim()) {
    lines.push("", `Original text (${o.source}):`, o.original);
  } else if (!o.source.startsWith("en") && o.original.trim()) {
    lines.push("", `Note: the description above is in the original language (${o.source}); automatic translation was not available.`);
  }
  return lines.join("\n");
}

/** Short version for a text to 911: what happened, where (station and borough) and when, as NYC Text-to-911 asks. */
export function build911Text(o: { category: string; station: string; detail: string; when: string; english: string }) {
  const parts = [
    `Subway emergency: ${o.category}.`,
    `Location: ${o.station || "subway station not specified"}${o.detail ? `, ${o.detail}` : ""}.`,
    o.when ? `Time: ${o.when}.` : "",
    o.english ? `Details: ${o.english}` : "",
  ];
  return parts.filter(Boolean).join(" ");
}

/** sms: link that opens the phone's messages app addressed to 911 with the text filled in. The user still presses Send. */
export function sms911Href(body: string) {
  return `sms:911?&body=${encodeURIComponent(body)}`;
}

function localDateTime() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export default function ReportModal({ stations, initialStation, onClose }: { stations: Station[]; initialStation: Station | null; onClose: () => void }) {
  const { t, lang } = useLang();
  const sorted = useMemo(() => [...stations].sort((a, b) => a.name.localeCompare(b.name)), [stations]);
  const [stationId, setStationId] = useState(initialStation?.id ?? "");
  const [detail, setDetail] = useState("");
  const [when, setWhen] = useState(localDateTime());
  const [category, setCategory] = useState("");
  const [desc, setDesc] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState("");
  const [smsBody, setSmsBody] = useState("");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const station = sorted.find((s) => s.id === stationId);

  async function useGps() {
    setStatus(t("locating"));
    try {
      const pos = await getPosition();
      const n = nearestStation(stations, pos.coords.latitude, pos.coords.longitude);
      if (n) { setStationId(n.station.id); setStatus(t("locateFound", { name: n.station.name, dist: formatDistance(n.km) })); }
    } catch {
      setStatus(t("locateDenied"));
    }
  }

  async function generate() {
    setBusy(true); setCopied(false);
    const cat = CATEGORIES.find((c) => c.id === category)?.en ?? "Not specified";
    const tr = desc.trim() ? await translateToEnglish(desc.trim(), lang) : { text: "", translated: false, source: "en" };
    const fields = {
      category: cat,
      station: station ? `${station.name}, ${station.borough}` : "",
      detail: detail.trim(),
      when: when ? new Date(when).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "",
      english: tr.text,
    };
    const text = buildReport({ ...fields, original: desc.trim(), source: tr.source, translated: tr.translated });
    setReport(text);
    setSmsBody(build911Text(fields));
    setNote(tr.translated ? t("reportTranslatedBy") : tr.source.startsWith("en") ? "" : t("reportNoTranslator"));
    try {
      const saved = JSON.parse(localStorage.getItem("saferide-reports") ?? "[]");
      saved.push({ at: new Date().toISOString(), report: text });
      localStorage.setItem("saferide-reports", JSON.stringify(saved.slice(-20)));
    } catch {
      /* storage unavailable: nothing is kept */
    }
    setBusy(false);
  }

  async function copy() {
    try { await navigator.clipboard.writeText(report); setCopied(true); } catch { setCopied(false); }
  }

  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.section
        className="data-modal report-modal" role="dialog" aria-modal="true" aria-label={t("reportTitle")}
        initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14 }}
        transition={spring} onClick={(e) => e.stopPropagation()}
      >
        <button className="icon-button close" aria-label={t("close")} onClick={onClose}><X size={21} /></button>
        <h2>{t("reportTitle")}</h2>
        <p className="report-emergency"><MessageSquareText size={16} /> {t("reportEmergency")}</p>
        <p className="report-disclaimer"><AlertTriangle size={14} /> {t("reportNotSent")}</p>

        <label className="report-label">{t("reportLocation")}</label>
        <div className="report-row">
          <select value={stationId} onChange={(e) => setStationId(e.target.value)} aria-label={t("reportStation")}>
            <option value="">{t("reportChooseStation")}</option>
            {sorted.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.borough}</option>)}
          </select>
          <button className="secondary-button report-gps" onClick={useGps}><LocateFixed size={15} /> {t("reportUseGps")}</button>
        </div>
        {status && <p className="report-status">{status}</p>}
        <input className="report-input" placeholder={t("reportPlaceDetail")} value={detail} onChange={(e) => setDetail(e.target.value)} />

        <label className="report-label">{t("reportWhen")}</label>
        <input className="report-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />

        <label className="report-label">{t("reportCategory")}</label>
        <div className="report-chips" role="radiogroup" aria-label={t("reportCategory")}>
          {CATEGORIES.map((c) => (
            <button key={c.id} role="radio" aria-checked={category === c.id} className={category === c.id ? "active" : ""} onClick={() => setCategory(c.id)}>
              {t(c.key)}
            </button>
          ))}
        </div>

        <label className="report-label" htmlFor="report-desc">{t("reportDescription")}</label>
        <textarea id="report-desc" className="report-input" rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <p className="report-hint">{t("reportDescriptionHint")}</p>

        <button className="primary-button" disabled={busy || (!category && !stationId && !desc.trim())} onClick={generate}>
          {busy ? t("reportTranslating") : t("reportGenerate")}
        </button>

        {report && (
          <div className="report-output">
            <div className="report-output-head">
              <strong>{t("reportEnglish")}</strong>
              <button className="text-button" onClick={copy}>{copied ? <><Check size={14} /> {t("reportCopied")}</> : <><Copy size={14} /> {t("reportCopy")}</>}</button>
            </div>
            <pre>{report}</pre>
            {note && <p className="report-hint">{note}</p>}
            <p className="report-hint">{t("reportSaved")}</p>
            <p className="report-label">{t("reportNext")}</p>
            <p className="report-hint">{t("text911Hint")}</p>
            <div className="report-links">
              <a className="report-text911" href={sms911Href(smsBody)}><MessageSquareText size={14} /> {t("call911")}</a>
              <a href={LINKS.howTo} target="_blank" rel="noreferrer"><ExternalLink size={14} /> {t("nypdHowTo")}</a>
              <a href={LINKS.online} target="_blank" rel="noreferrer"><ExternalLink size={14} /> {t("nypdOnline")}</a>
              <a href={LINKS.nyc311} target="_blank" rel="noreferrer"><ExternalLink size={14} /> {t("nyc311")}</a>
            </div>
          </div>
        )}
      </motion.section>
    </motion.div>
  );
}

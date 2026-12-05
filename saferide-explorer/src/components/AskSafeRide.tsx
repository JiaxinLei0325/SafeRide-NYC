import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  CheckCheck,
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { spring } from "./Motion";
import type { Filters, Station } from "../types/data";

type Fact = { id: string; label: string; text: string; source: string };
type Answer = {
  answer: string;
  facts: Fact[];
  followUp: string;
  scope: string;
  period: string;
  datasetSha256: string;
  model: string;
  generatedAt: string;
  cached: boolean;
};
type Message = { role: "user" | "assistant"; content: string; result?: Answer };
type Health = { available: boolean; message: string; code: string };
const endpoint = import.meta.env.VITE_CHAT_API_URL?.trim() || "/api/chat";
export default function AskSafeRide({
  station,
  filters,
  source,
}: {
  station: Station | null;
  filters: Filters;
  source: "bundled" | "local" | "demo" | "none";
}) {
  const [open, setOpen] = useState(false),
    [messages, setMessages] = useState<Message[]>([]),
    [draft, setDraft] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [health, setHealth] = useState<Health | null>(null);
  const heading = useId(),
    input = useRef<HTMLTextAreaElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    request = useRef<AbortController | null>(null),
    launcher = useRef<HTMLButtonElement>(null);
  const context = JSON.stringify({
    stationId: station?.id ?? null,
    filters,
    source,
  });
  useEffect(() => {
    request.current?.abort();
    setMessages([]);
    setDraft("");
    setError("");
    setBusy(false);
  }, [context]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    let active = true;
    const controller = new AbortController();
    setHealth(null);
    fetch(endpoint, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const j = await r.json();
        if (typeof j.available !== "boolean") throw Error();
        if (active) setHealth(j);
      })
      .catch(() => {
        if (active)
          setHealth({
            available: false,
            code: "backend_unavailable",
            message:
              "The AI backend is not connected. Locally, start npm run dev:full. A hosted static site needs a separate backend URL.",
          });
      });
    input.current?.focus();
    return () => {
      active = false;
      controller.abort();
    };
  }, [open]);
  useEffect(() => {
    scroll.current?.scrollTo({
      top: scroll.current.scrollHeight,
      behavior: "instant",
    });
  }, [messages, busy, error]);
  function close() {
    setOpen(false);
    setTimeout(() => launcher.current?.focus(), 0);
  }
  async function send(text = draft) {
    const question = text.trim();
    if (!question || busy || source !== "bundled" || !health?.available) return;
    const history = [
      ...messages,
      { role: "user" as const, content: question },
    ].slice(-5);
    if (history[0]?.role === "assistant") history.shift();
    setMessages(history);
    setDraft("");
    setError("");
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          messages: history.map((m) => ({
            role: m.role,
            content: m.content.slice(0, 2000),
          })),
          stationId: station?.id ?? null,
          filters,
          source,
        }),
      });
      const j = await r.json();
      if (!r.ok)
        throw new Error(
          j.message || "The AI service could not answer. Please retry.",
        );
      if (typeof j.answer !== "string" || !Array.isArray(j.facts))
        throw Error("The server returned an unreadable answer.");
      if (request.current !== controller) return;
      setMessages((m) => [
        ...m,
        { role: "assistant", content: j.answer, result: j },
      ]);
    } catch (e) {
      if ((e as Error).name !== "AbortError" && request.current === controller)
        setError((e as Error).message);
    } finally {
      if (request.current === controller) {
        setBusy(false);
        request.current = null;
      }
    }
  }
  const available = health?.available && source === "bundled";
  const prompts = station
    ? [
        "Explain this station’s numbers.",
        "Compare its reported rate with its borough.",
        "Why are subway entries estimated?",
        "What does the global model tell us?",
      ]
    : [
        "Explain the current research view.",
        "What do these rates measure?",
        "Why are subway entries estimated?",
        "What did the prediction model find?",
      ];
  return (
    <>
      <button
        ref={launcher}
        className={"ask-launcher" + (open ? " ask-launcher-hidden" : "")}
        onClick={() => setOpen(true)}
        aria-label="Open Ask SafeRide chatbot"
        aria-expanded={open}
        aria-controls={heading}
      >
        <MessageCircle size={19} />
        <span>Ask SafeRide</span>
        <Sparkles size={13} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.section
            className="ask-panel"
            role="dialog"
            aria-modal={false}
            aria-labelledby={heading}
            initial={{ y: 18, opacity: 1, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 15, opacity: 0 }}
            transition={spring}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
          >
            <header className="ask-header">
              <span className="ask-avatar">
                <Sparkles size={20} />
              </span>
              <div>
                <h2 id={heading}>Ask SafeRide</h2>
                <small>Research, explained. Powered by OpenAI.</small>
              </div>
              <button
                className="icon-button"
                onClick={close}
                aria-label="Close Ask SafeRide"
              >
                <X size={18} />
              </button>
            </header>
            <div className="ask-context">
              <span />
              {station ? station.name : "Current research view"}
              <small>
                {filters.start || "First observation"} –{" "}
                {filters.end || "Latest observation"}
              </small>
            </div>
            <div
              ref={scroll}
              className="ask-messages"
              role="log"
              aria-label="Research conversation"
              aria-live="polite"
              aria-relevant="additions text"
            >
              {!messages.length && (
                <div className="ask-welcome">
                  <span className="ask-welcome-icon">
                    <MessageCircle size={26} />
                  </span>
                  <h3>
                    A little clarity
                    <br />
                    for your daily ride.
                  </h3>
                  <p>
                    Ask about the selected station, reported rates, estimated
                    entries, or the team’s model. Answers use the bundled
                    research, with exact figures in verified evidence cards.
                  </p>
                  <div className="ask-prompts">
                    {prompts.map((p) => (
                      <button
                        key={p}
                        disabled={!available}
                        onClick={() => send(p)}
                      >
                        {p}
                        <ArrowUp size={14} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={"ask-message ask-message-" + m.role}>
                  <span className="ask-message-label">
                    {m.role === "user"
                      ? "You"
                      : "Ask SafeRide · AI explanation"}
                  </span>
                  <p>{m.content}</p>
                  {m.result && (
                    <>
                      <div className="ask-answer-period">
                        {m.result.scope}
                        <br />
                        {m.result.period}
                      </div>
                      {m.result.facts.length > 0 && (
                        <details className="ask-evidence">
                          <summary>
                            <CheckCheck size={15} />
                            {m.result.facts.length} verified evidence{" "}
                            {m.result.facts.length === 1 ? "card" : "cards"}
                          </summary>
                          {m.result.facts.map((f) => (
                            <div key={f.id}>
                              <strong>{f.label}</strong>
                              <p>{f.text}</p>
                              <small>Source: {f.source}</small>
                            </div>
                          ))}
                          <small>
                            Dataset snapshot:{" "}
                            {m.result.datasetSha256.slice(0, 12)}
                          </small>
                        </details>
                      )}
                      <small className="ask-ai-note">
                        AI-generated wording can be mistaken. Exact evidence
                        above is computed by the server from the team’s files.
                      </small>
                      {m.result.followUp && i === messages.length - 1 && (
                        <button
                          className="ask-followup"
                          disabled={busy}
                          onClick={() => send(m.result!.followUp)}
                        >
                          {m.result.followUp}
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
              {busy && (
                <div className="ask-thinking" role="status">
                  <LoaderCircle size={16} />
                  Reading the research…
                </div>
              )}
              {error && (
                <div className="ask-error" role="alert">
                  {error}
                </div>
              )}
            </div>
            <div className="ask-composer">
              {!health ? (
                <p className="ask-status">
                  <LoaderCircle size={13} />
                  Checking AI connection…
                </p>
              ) : !health.available ? (
                <p className="ask-status ask-setup">{health.message}</p>
              ) : source !== "bundled" ? (
                <p className="ask-status">
                  {source === "demo"
                    ? "Fictional demo mode is active."
                    : "Local or missing research is active."}{" "}
                  Chat uses only bundled team research. Restore it or reload the
                  app to ask a question.
                </p>
              ) : (
                <p className="ask-status">
                  Questions and summarized team research are sent to OpenAI.
                  Local CSV imports are never sent.
                </p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <textarea
                  ref={input}
                  aria-label="Question for Ask SafeRide"
                  placeholder="Ask about the research…"
                  maxLength={1000}
                  rows={2}
                  value={draft}
                  disabled={!available}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <button
                  type="submit"
                  className="ask-send"
                  aria-label="Send question"
                  disabled={!available || busy || !draft.trim()}
                >
                  {busy ? <LoaderCircle size={18} /> : <ArrowUp size={19} />}
                </button>
              </form>
              {messages.length > 0 && (
                <button
                  className="ask-reset"
                  onClick={() => {
                    request.current?.abort();
                    request.current = null;
                    setMessages([]);
                    setDraft("");
                    setError("");
                    setBusy(false);
                    input.current?.focus();
                  }}
                >
                  <RotateCcw size={12} />
                  New conversation
                </button>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}

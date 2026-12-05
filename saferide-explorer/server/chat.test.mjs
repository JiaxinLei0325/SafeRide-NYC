import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { aggregate } from "../src/lib/data.ts";
import { buildEvidence, validateRequest } from "./evidence.mjs";
import { createChatService } from "./chat.mjs";
import { createApp } from "./index.mjs";

// Fictional unit-test fixtures only. Production always reads team-supplied CSV files.
const stations = [
  {
    id: "001",
    name: "Fixture Station",
    borough: "Manhattan",
    routes: ["A"],
    lat: 40.75,
    lng: -73.98,
  },
  {
    id: "2",
    name: "Other Fixture",
    borough: "Manhattan",
    routes: ["C"],
    lat: 40.76,
    lng: -73.97,
  },
];
const row = (id, date, incidents, ridership) => ({
  station_complex_id: id,
  date,
  incidents,
  ridership,
  temperature: null,
  precipitation: null,
});
const data = {
  stations,
  rows: [
    row("001", "2026-01-01", 1, 100),
    row("001", "2026-01-02", 9, 9000),
    row("2", "2026-01-01", 2, 10000),
  ],
  model: null,
  digest: "test-snapshot",
};
const body = {
  source: "bundled",
  stationId: "001",
  filters: {
    query: "Fixture Station",
    route: "",
    borough: "",
    start: "",
    end: "",
  },
  messages: [{ role: "user", content: "Explain this station." }],
};
const answer = {
  answer:
    "These are historical reported incident counts and estimated entries, not an individual prediction.",
  fact_ids: ["primary_counts", "primary_rate", "coverage"],
  follow_up: "Would you like the estimation method explained?",
};
const upstream = (value = answer) =>
  new Response(
    JSON.stringify({
      status: "completed",
      output: [
        { type: "reasoning", content: [] },
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(value) }],
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
const service = (options = {}) =>
  createChatService({
    getKey: () => "test-key-not-a-real-credential",
    loadData: async () => data,
    fetchImpl: vi.fn(async () => upstream()),
    ...options,
  });

describe("authoritative research evidence", () => {
  it("recomputes exact pooled figures from server rows and uses a complete borough baseline", () => {
    const e = buildEvidence(data, validateRequest(body));
    expect(e.summary.incidents).toBe(10);
    expect(e.summary.incidents_per_million).toBeCloseTo((10 / 9100) * 1e6);
    expect(e.borough_comparison.available_records).toBe(3);
    expect(e.borough_comparison.incidents_per_million).toBeCloseTo(
      (12 / 19100) * 1e6,
    );
    expect(e.scope).toContain("001");
    expect(e.model).toBeNull();
  });
  it("preserves missing counts, missing entries, and zero denominators", () => {
    const e = buildEvidence(
      {
        ...data,
        rows: [
          row("001", "2026-01-01", null, 100),
          row("001", "2026-01-02", 2, null),
          row("001", "2026-01-03", 1, 0),
        ],
      },
      validateRequest(body),
    );
    expect(e.summary.incidents_per_million).toBeNull();
    expect(e.summary.paired_records).toBe(1);
    expect(e.summary.zero_entry_records).toBe(1);
    expect(e.facts.find((f) => f.id === "primary_rate").text).toContain(
      "unavailable",
    );
  });
  it("rejects client-supplied statistics, invalid dates, unknown station IDs, and conflicting filters", () => {
    expect(() =>
      validateRequest({ ...body, statistics: { incidents: 999 } }),
    ).toThrow(/computed by the server/);
    expect(() =>
      validateRequest({ ...body, filters: { start: "2026-02-30" } }),
    ).toThrow();
    expect(() =>
      buildEvidence(data, validateRequest({ ...body, stationId: "unknown" })),
    ).toThrow();
    expect(() =>
      buildEvidence(
        data,
        validateRequest({ ...body, filters: { route: "7" } }),
      ),
    ).toThrow();
  });
  it("never combines fictional or local data with team research", () => {
    for (const source of ["demo", "local", "none"])
      expect(() => validateRequest({ ...body, source })).toThrow(
        /bundled team research/,
      );
  });
  it("does not expose station-specific explanations at other stations", () => {
    const model = {
      scope: "station",
      station_complex_id: "2",
      features: [],
      metrics: {},
      limitations: [],
      sample_size: 1,
      model_name: "Fixture model",
      explanation_method: "Fixture",
      evaluation_period: "Fixture",
    };
    const e = buildEvidence({ ...data, model }, validateRequest(body));
    expect(e.model).toBeNull();
    expect(e.facts.some((f) => f.id === "model_unavailable")).toBe(true);
  });
});
describe("OpenAI boundary and response checks", () => {
  it("makes no provider request without a key", async () => {
    const fetchImpl = vi.fn();
    await expect(
      service({ getKey: () => "", fetchImpl }).ask(body),
    ).rejects.toMatchObject({ code: "not_configured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("sends server evidence, disables provider storage, and returns verbatim verified facts", async () => {
    const fetchImpl = vi.fn(async () => upstream());
    const result = await service({ fetchImpl }).ask(body);
    const payload = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(payload.store).toBe(false);
    expect(payload.max_output_tokens).toBe(1000);
    expect(payload.text.format.strict).toBe(true);
    expect(payload.text.format.schema.properties.fact_ids.maxItems).toBe(4);
    expect(payload.input[0].role).toBe("developer");
    expect(payload.input[0].content).toContain("test-snapshot");
    expect(result.facts[0].text).toContain("Estimated subway entries: 9,100");
    expect(result.period).toBe("2026-01-01 – 2026-01-02");
    expect(result.answer).toBe(answer.answer);
  });
  it("rejects unknown source IDs and numeric AI claims instead of showing invented figures", async () => {
    for (const value of [
      { ...answer, fact_ids: ["invented"] },
      { ...answer, answer: "The rate is 999." },
    ])
      await expect(
        service({ fetchImpl: async () => upstream(value) }).ask(body),
      ).rejects.toMatchObject({ code: "ungrounded_response" });
  });
  it("handles refusals, incomplete responses, and provider authentication errors without exposing credentials", async () => {
    for (const [raw, code] of [
      [{ status: "incomplete", output: [] }, "incomplete_response"],
      [
        {
          status: "completed",
          output: [
            {
              type: "message",
              content: [{ type: "refusal", refusal: "Declined" }],
            },
          ],
        },
        "refused",
      ],
    ])
      await expect(
        service({
          fetchImpl: async () => new Response(JSON.stringify(raw)),
        }).ask(body),
      ).rejects.toMatchObject({ code });
    await expect(
      service({
        fetchImpl: async () =>
          new Response("test-key-not-a-real-credential", { status: 401 }),
      }).ask(body),
    ).rejects.toMatchObject({
      code: "provider_auth",
      message: expect.not.stringContaining("test-key"),
    });
  });
  it("caches repeat questions and enforces provider-call budgets", async () => {
    const fetchImpl = vi.fn(async () => upstream());
    const chat = service({ fetchImpl, maxDaily: 1 });
    await chat.ask(body);
    expect((await chat.ask(body)).cached).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(
      chat.ask({
        ...body,
        messages: [{ role: "user", content: "A different question" }],
      }),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });
  it("enforces per-client and concurrent limits", async () => {
    const chat = service({ maxPerWindow: 1 });
    await chat.ask(body, "client");
    await expect(
      chat.ask(
        { ...body, messages: [{ role: "user", content: "Another question" }] },
        "client",
      ),
    ).rejects.toMatchObject({ status: 429 });
    let release;
    const blocked = new Promise((resolve) => {
      release = resolve;
    });
    const concurrent = service({
      maxConcurrent: 1,
      fetchImpl: async () => {
        await blocked;
        return upstream();
      },
    });
    const first = concurrent.ask(body, "one");
    await vi.waitFor(async () => {
      await expect(
        concurrent.ask(
          {
            ...body,
            messages: [{ role: "user", content: "Another question" }],
          },
          "two",
        ),
      ).rejects.toMatchObject({ status: 429 });
    });
    release();
    await first;
  });
});
const servers = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (s) =>
        new Promise((resolve) => {
          s.close(resolve);
          s.closeAllConnections();
        }),
    ),
  );
});
async function start(chat = service()) {
  const server = createServer(createApp({ service: chat, serveStatic: false }));
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}/api/chat`;
}
it("serves non-secret configuration status and blocks unauthorized origins", async () => {
  const url = await start(service({ getKey: () => "" }));
  const health = await fetch(url).then((r) => r.json());
  expect(health.available).toBe(false);
  expect(JSON.stringify(health)).not.toContain("test-key");
  const forbidden = await fetch(url, {
    method: "POST",
    headers: {
      Origin: "https://untrusted.invalid",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  expect(forbidden.status).toBe(403);
});
it("runs the complete HTTP request path with mocked OpenAI and rejects oversized bodies", async () => {
  const url = await start();
  const r = await fetch(url, {
    method: "POST",
    headers: {
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  expect(r.status).toBe(200);
  expect((await r.json()).facts[0].id).toBe("primary_counts");
  const large = await fetch(url, {
    method: "POST",
    headers: {
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: "a".repeat(21000) }),
  });
  expect(large.status).toBe(413);
});

it("accepts exact cited research numbers, including thousands formatting, but rejects uncited figures", async () => {
  const value = {
    ...answer,
    answer:
      "The selected station has 10 reported crimes and 9100 estimated entries.",
    fact_ids: ["primary_counts"],
  };
  const chat = service({ fetchImpl: async () => upstream(value) });
  expect((await chat.ask(body)).answer).toBe(value.answer);
  await expect(
    service({
      fetchImpl: async () => upstream({ ...value, fact_ids: ["methodology"] }),
    }).ask(body),
  ).rejects.toMatchObject({ code: "ungrounded_response" });
  await expect(
    service({
      fetchImpl: async () =>
        upstream({
          ...value,
          answer: "The reported rate is 1098.9.",
          fact_ids: ["primary_counts"],
        }),
    }).ask(body),
  ).rejects.toMatchObject({ code: "ungrounded_response" });
  expect(
    (
      await service({
        fetchImpl: async () =>
          upstream({
            ...value,
            answer: "The reported rate is 1098.9.",
            fact_ids: ["primary_rate"],
          }),
      }).ask(body)
    ).facts[0].id,
  ).toBe("primary_rate");
});

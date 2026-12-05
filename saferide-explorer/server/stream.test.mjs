import { it, expect } from "vitest";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import { parseResearchStream } from "./stream.mjs";
import { validateResearch } from "../src/lib/data.ts";
const stations = [
  {
    id: "001",
    name: "Fixture",
    borough: "Manhattan",
    routes: ["A"],
    lat: 40.75,
    lng: -73.9,
  },
];
const text =
  "station_complex_id,date,incidents,ridership,temperature\n001,2026-01-01,0,100,-4\n001,2026-01-02,,200,\n";
const chunked = (s) => Readable.from([...s].map((char) => char));
it("streaming produces identical validated rows and source digest across chunk boundaries", async () => {
  const result = await parseResearchStream(chunked(text), stations);
  expect(result.rows).toEqual(validateResearch(text, stations));
  expect(result.digest).toBe(createHash("sha256").update(text).digest("hex"));
});
it("streaming still rejects duplicates, missing fields and malformed CSV", async () => {
  for (const bad of [
    text + "001,2026-01-01,1,100,\n",
    "date,incidents\n2026-01-01,1",
    "station_complex_id,date,incidents,ridership\n001,2026-02-30,0,100",
    "station_complex_id,date,incidents,ridership\n001,2026-01-01,0,100,extra",
  ])
    await expect(parseResearchStream(chunked(bad), stations)).rejects.toThrow();
});

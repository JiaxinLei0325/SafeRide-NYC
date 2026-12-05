import Papa from "papaparse";
import { createHash } from "node:crypto";
import {
  createResearchValidator,
  validateResearchFields,
} from "../src/lib/data.ts";

/** Validate incrementally so the backend never retains a second raw CSV record table. */
export function parseResearchStream(stream, stations) {
  return new Promise((resolve, reject) => {
    const rows = [],
      hash = createHash("sha256"),
      validate = createResearchValidator(stations);
    let checked = false,
      settled = false;
    stream.on("data", (chunk) => hash.update(chunk));
    function fail(error) {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(error);
    }
    stream.on("error", fail);
    Papa.parse(stream, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim().replace(/^\uFEFF/, ""),
      step(result, parser) {
        if (settled) return;
        try {
          if (result.errors.length) throw new Error(result.errors[0].message);
          if (!checked) {
            validateResearchFields(result.meta.fields ?? []);
            checked = true;
          }
          rows.push(validate(result.data, rows.length));
        } catch (error) {
          fail(error);
          parser.abort();
        }
      },
      complete() {
        if (settled) return;
        settled = true;
        resolve({ rows, digest: hash.digest("hex") });
      },
      error: fail,
    });
  });
}

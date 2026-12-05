# Connect Ask SafeRide to OpenAI

## Current public deployment

The complete app is hosted at **https://saferide-explorer.onrender.com/**, with the phone presentation at **https://saferide-explorer.onrender.com/showcase/**. The chatbot has been verified with a real OpenAI request against the deployed backend and the bundled Times Square research evidence.

The existing Render service is `saferide-explorer` in `My Workspace` (Virginia, free plan), created with the official CLI using the prepared `render.yaml` settings. It automatically deploys `main`; the YAML remains a deployment template and is not linked to an automatic Blueprint sync. Its build overrides the heap to 2048 MB, while the backend retains the 320 MB heap cap.

The deployed key is stored privately in **Render → saferide-explorer → Environment → Secret Files → `.env`**. That secret file contains only `OPENAI_API_KEY`; it is separate from the local development `.env` and is never committed. To rotate the hosted key, edit the private file in Render and deploy the change. You can alternatively set a private `OPENAI_API_KEY` environment variable, which takes precedence over the file.

## Put your key here

A local **`.env`** file has been created in the **`saferide-explorer/` project folder**, beside `package.json`. It is intentionally ignored by Git. Open that file in your editor and fill in this line:

```dotenv
OPENAI_API_KEY=your_actual_OpenAI_API_key
OPENAI_MODEL=gpt-5.4-mini
```

Do not put the key in the chatbot, `public/`, React source, a `VITE_` variable, or GitHub. `.env.example` documents the settings but must remain free of real keys. The backend reads `.env`; the browser does not. API usage requires an API project with billing/credits and model access; possessing a key alone does not establish either.

Stop any old SafeRide preview/API processes before launching the full stack:

```sh
cd saferide-explorer
npm ci
npm run dev:full
```

This starts the frontend on **http://localhost:5173** and the backend on **http://localhost:8787**. Vite proxies `/api/chat` to the backend. Open the app or `/showcase`, select a station, and press **Ask SafeRide**. Restart the full stack whenever you edit `.env`; close and reopen the chat to refresh its connection status. `npm run dev` alone starts only the frontend.

For separate terminals, use `npm run server` and `npm run dev`. The server uses Node.js 22.18+ native TypeScript stripping to reuse the exact same validation/statistics functions as the frontend.

## What the chatbot does

- Uses the currently selected complex, date range, and research-view filters. Without a selected station it explains the filtered aggregate view.
- The server loads and validates **Jiaxin's bundled `public/data/station_daily.csv`**, official station identifiers, and optional `model_results.json`. Browser-supplied counts are rejected.
- It computes pooled rates, coverage, same-period borough baselines, and monthly summaries in code. Borough comparisons intentionally use all supplied stations in the selected borough over the date filter, independent of the search/route filter; evidence labels explain this difference.
- OpenAI writes short explanations. Exact figures come from **server-generated evidence cards**. The AI may repeat those exact figures when citing the relevant fact; unknown source IDs and figures not present in the cited evidence are rejected. Responses use a strict JSON schema. Numeric matching does not verify the meaning or units of a sentence, so the evidence cards remain the authoritative reference. This reduces numerical hallucinations; it does **not** make generated interpretations infallible. The interface labels AI wording separately and asks readers to check the evidence.
- Each answer includes its scope, actual observation period, file sources, and a truncated dataset SHA-256 identifier. These are data provenance pointers, not claims of independent scientific audit.
- Global model explanations remain explicitly global. The separately added time-of-day risk layer is not evidence for this chatbot; Ask SafeRide focuses on historical counts and the bundled model explanation. Missing evidence is unavailable, not zero. There are no live service alerts, routing, individual risk predictions, or social-service/crime causal claims.
- Fictional demo mode and locally imported CSV/model files are not sent to OpenAI. Chat is disabled for those modes rather than silently mixing data sources. Reload to restore the bundled dataset.
- Changing station or filters clears the conversation and cancels the pending request, so previous answers are not mislabeled with a new station.

Questions, recent conversation text, and summarized public team research are sent to OpenAI **only when a visitor submits a question**. The complete CSV is not uploaded. No external web-search tool is enabled. Requests use `store: false`; that controls Responses API application storage and is not a claim that all provider operational retention is disabled. No chat transcripts or keys are logged by this server.

## Production hosting

**GitHub Pages only serves static files. It cannot execute this Node backend or safely hold your API key.** The `docs/` build includes the chat interface, but live AI answers require a hosted API.

### Option A — Host the complete app on a Node-capable host

Keep the official project introduction on Google Sites. Deploy this `saferide-explorer/` folder as a Node web service:

- Runtime: Node.js 22.18 or newer.
- Install/build: `npm ci --include=dev && NODE_OPTIONS=--max-old-space-size=2048 npm run build`. The build needs a larger heap than the running backend.
- Start: `npm start`.
- Set **`OPENAI_API_KEY` as a private server environment variable/secret in the hosting dashboard**. Render also supports a private secret file named `.env` containing only that key; `npm start` reads it at runtime. Keep the local development `.env` out of Git and never configure the key as a frontend public variable.
- Optional: `OPENAI_MODEL=gpt-5.4-mini`; choose another supported model if your API project requires it.
- The backend now streams CSV validation instead of retaining a second raw record table. A local full-dataset/citywide check with a 320 MB JavaScript heap cap used about 288 MB of process RSS. The supplied Render configuration selects the free 512 MB service; production memory still needs verification on the host.
- The server honors the host's `PORT` and serves the built app, `/showcase/`, data files, and `/api/chat` on the same origin.
- An optional Dockerfile is supplied. Its `.dockerignore` excludes `.env` files. Inject the key at runtime using the hosting provider's secret settings, not a Docker build argument.
- Embed the deployed HTTPS `/showcase/` URL in Google Sites. The framing rules from the main README still apply.

### Option B — Keep the frontend on GitHub Pages

Host the same Node API separately. In that backend's private environment set:

```dotenv
OPENAI_API_KEY=your_actual_key
OPENAI_MODEL=gpt-5.4-mini
ALLOWED_ORIGINS=https://jiaxinlei0325.github.io
CHAT_DAILY_LIMIT=200
```

On your **local build machine**, add only the public endpoint URL to `.env`:

```dotenv
VITE_CHAT_API_URL=https://YOUR_BACKEND_HOST/api/chat
```

That URL is public and will be included in the frontend bundle. It must never contain a key or token. Rebuild with `npm run build`, replace the repo's `docs/` build with the contents of `dist/` (preserve `docs/.nojekyll`), and commit/push the rebuilt site. Include the exact frontend origin in `ALLOWED_ORIGINS`, without a URL path or trailing slash. A Google Sites iframe of the hosted app still calls from the app's origin, not automatically `sites.google.com`.

If `VITE_CHAT_API_URL` is blank, the frontend uses same-origin `/api/chat`. On an unconfigured static host, chat shows an honest connection/setup message; it does not pretend to generate answers.

## Request limits and cost controls

The default backend allows at most twelve uncached provider calls per client in a ten-minute window, three concurrent provider calls, and two hundred total provider calls per process per rolling day. Requests have bounded text/body sizes, a thirty-second upstream timeout, a one-thousand-token output cap, and a five-minute bounded response cache. Cache hits do not use additional OpenAI calls.

`CHAT_DAILY_LIMIT` changes the per-process daily cap. These in-memory counters reset when the process restarts and are not shared across replicas. They are **not a durable financial spending cap**. Use a single backend instance for this small demonstration and monitor your OpenAI project's usage/settings. Before broader public use, add a shared rate/budget store or a provider/gateway with enforced limits.

CORS checks restrict browser origins; CORS is not authentication and non-browser callers can imitate an Origin header. Keep the limits in place. By default the server uses the socket IP for rate limits. Only set `TRUST_PROXY=1` behind a trusted proxy that overwrites `X-Forwarded-For`; otherwise leave it off. Users behind one proxy/NAT can share a limit.

## Verification and troubleshooting

- `npm test`: data tests plus mocked OpenAI/HTTP tests for exact pooled rates, same-period baselines, missing/zero handling, mode isolation, client-stat rejection, unknown IDs/dates, model scope, missing keys, response validation, provider errors/refusals, caching, rate limits, CORS and request size.
- Production and self-contained frontend builds must pass. The single HTML still requires the external backend for AI; it is not an offline AI model.
- `GET /api/chat` reports non-secret connection configuration. It does not verify that the key has billing/model access; the first real question establishes that.
- `not_configured`: fill in `.env` on the backend and restart.
- `backend_unavailable`: start `npm run dev:full`, or configure the hosted endpoint URL.
- `provider_auth`: the backend key or selected model access was rejected.
- `provider_limit`: check OpenAI API credits, billing, and usage limits.
- `ungrounded_response`: the generated wording failed the evidence/numeric check; retry or consult the verified dashboard directly.
- Initial tests used a mocked provider. A live OpenAI request was subsequently verified locally after the owner added the private key: a Times Square explanation passed source and numeric checks. This verifies that account/model connection for that request, not the correctness of every future explanation. No key was committed.

Official references: [Responses API text generation](https://developers.openai.com/api/docs/guides/text), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [API key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety), and the configurable default [GPT-5.4 mini model](https://developers.openai.com/api/docs/models/gpt-5.4-mini).

Final merged verification: all 42 automated tests passed, the normal and single-HTML builds succeeded, and `npm run dev:full` started both local services. The backend validated all 529,576 bundled observations and built a Times Square evidence summary without sending any provider request. Browser interaction testing for the new chat was limited by concurrent user activity; the HTTP flow was tested with a mocked provider and the real missing-key state.

Live-check regression fix: generated prose may quote exact numbers from the specific facts it cites, with comma formatting normalized. Unknown numeric values are rejected. The structured output schema also limits cited facts to four, matching server validation. All 43 tests pass after this update.

Render deployment is prepared in the repository-root `render.yaml`: it deploys the complete app and backend together from `saferide-explorer/`, selects the free web-service tier, and prompts for the server secret. No secret value is stored in that file. The free service can sleep while idle; its first visit may need to wait for startup.

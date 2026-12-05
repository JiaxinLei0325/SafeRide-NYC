import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createChatService } from "./chat.mjs";
import { ChatError } from "./evidence.mjs";
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".css": "text/css",
  ".csv": "text/csv",
  ".json": "application/json",
  ".geojson": "application/geo+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
export function createApp({
  service = createChatService(),
  allowedOrigins = (
    process.env.ALLOWED_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173"
  )
    .split(",")
    .map((s) => s.trim()),
  serveStatic = true,
  staticDir = DIST,
} = {}) {
  const staticRoot = resolve(staticDir);
  return async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/api/chat") {
        const origin = req.headers.origin;
        const ownOrigins = [
          `https://${req.headers.host}`,
          `http://${req.headers.host}`,
        ];
        if (origin && ![...allowedOrigins, ...ownOrigins].includes(origin))
          throw new ChatError(
            403,
            "origin_rejected",
            "This website is not allowed to use the chat backend.",
          );
        if (origin) {
          res.setHeader("Access-Control-Allow-Origin", origin);
          res.setHeader("Vary", "Origin");
        }
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }
        if (req.method === "GET") {
          json(200, {
            available: service.ready(),
            model: service.model,
            code: service.ready() ? "ready" : "not_configured",
            message: service.ready()
              ? "Backend configured"
              : "Set OPENAI_API_KEY in the backend .env file and restart the server.",
          });
          return;
        }
        if (req.method !== "POST") {
          json(405, {
            code: "method_not_allowed",
            message: "Use GET or POST.",
          });
          return;
        }
        if (!origin)
          throw new ChatError(
            403,
            "origin_required",
            "A browser origin is required.",
          );
        if (!req.headers["content-type"]?.startsWith("application/json"))
          throw new ChatError(
            415,
            "unsupported_type",
            "Send application/json.",
          );
        let size = 0,
          chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 20000)
            throw new ChatError(413, "body_too_large", "Question is too long.");
          chunks.push(chunk);
        }
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString());
        } catch {
          throw new ChatError(
            400,
            "invalid_json",
            "Request is not valid JSON.",
          );
        }
        const client =
          process.env.TRUST_PROXY === "1"
            ? String(req.headers["x-forwarded-for"] || req.socket.remoteAddress)
                .split(",")[0]
                .trim()
            : req.socket.remoteAddress;
        json(200, await service.ask(body, client));
        return;
      }
      if (!serveStatic || !["GET", "HEAD"].includes(req.method)) {
        json(404, { code: "not_found", message: "Endpoint not found." });
        return;
      }
      let decoded;
      try {
        decoded = decodeURIComponent(path);
      } catch {
        json(400, { message: "Invalid path." });
        return;
      }
      let file = resolve(staticRoot, "." + decoded);
      if (file !== staticRoot && !file.startsWith(staticRoot + sep)) {
        json(403, { message: "Invalid path." });
        return;
      }
      try {
        if ((await stat(file)).isDirectory())
          file = resolve(file, "index.html");
      } catch {
        if (decoded === "/showcase")
          file = resolve(staticRoot, "showcase/index.html");
        else {
          json(404, {
            message: "Not found. Run npm run build before npm start.",
          });
          return;
        }
      }
      const data = await readFile(file);
      res.writeHead(200, {
        "Content-Type": TYPES[extname(file)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": file.includes(`${sep}assets${sep}`)
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : data);
    } catch (e) {
      if (e instanceof ChatError) {
        if (e.status === 429) res.setHeader("Retry-After", "60");
        json(e.status, { code: e.code, message: e.message });
      } else
        json(500, {
          code: "server_error",
          message: "The server could not complete this request.",
        });
    }
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT) || 8787;
  const server = createServer(createApp());
  server.requestTimeout = 40000;
  server.listen(port, "0.0.0.0", () =>
    console.log(
      `SafeRide API and built app: http://localhost:${port} (OpenAI key ${process.env.OPENAI_API_KEY?.trim() ? "configured" : "not configured"})`,
    ),
  );
}

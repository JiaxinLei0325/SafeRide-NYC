import { afterAll, beforeAll, expect, it } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { createApp } from "./index.mjs";

let directory, server, origin;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "saferide-static-"));
  const root = join(directory, "dist");
  await mkdir(join(root, "showcase"), { recursive: true });
  await mkdir(join(root, "assets"));
  await writeFile(join(root, "index.html"), "<h1>Explorer</h1>");
  await writeFile(join(root, "showcase/index.html"), "<h1>Showcase</h1>");
  await writeFile(join(root, "assets/app.js"), "export const ready = true;");
  await writeFile(join(directory, "private.txt"), "Outside the public root");
  // fileURLToPath(new URL('../dist/', import.meta.url)) includes this trailing separator.
  server = createServer(createApp({ staticDir: root + sep }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  if (server) {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
  if (directory) await rm(directory, { recursive: true, force: true });
});

it("serves the app, showcase, and assets from a root with a trailing separator", async () => {
  for (const [path, content] of [
    ["/", "<h1>Explorer</h1>"],
    ["/showcase/", "<h1>Showcase</h1>"],
    ["/showcase", "<h1>Showcase</h1>"],
    ["/assets/app.js", "export const ready = true;"],
  ]) {
    const response = await fetch(origin + path);
    expect(response.status, path).toBe(200);
    expect(await response.text()).toBe(content);
  }
  const head = await fetch(origin + "/showcase/", { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(head.headers.get("content-type")).toContain("text/html");
  expect(await head.text()).toBe("");
});

it("keeps missing files and encoded path traversal outside the public root", async () => {
  expect((await fetch(origin + "/missing.csv")).status).toBe(404);
  const response = await fetch(origin + "/%2e%2e%2fprivate.txt");
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain("Outside the public root");
});

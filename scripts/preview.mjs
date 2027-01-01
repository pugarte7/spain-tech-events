// Local mirror of the site's web root, data path and /mcp (ops/aws).
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gone } from "../api/_gone.js";
import stars from "../api/stars.js";

// Keep local development and integration tests out of hosted analytics.
delete process.env.POSTHOG_PROJECT_TOKEN;
const { default: mcp } = await import("../api/mcp.js");
const { default: events } = await import("../api/events.js");
const root = fileURLToPath(new URL("../_site/public", import.meta.url));
const types = { ".html":"text/html; charset=utf-8", ".js":"text/javascript", ".css":"text/css", ".png":"image/png",
  ".svg":"image/svg+xml", ".ico":"image/x-icon", ".webmanifest":"application/manifest+json",
  ".jpg":"image/jpeg", ".woff2":"font/woff2", ".json":"application/json", ".txt":"text/plain; charset=utf-8",
  ".xml":"application/xml; charset=utf-8", ".md":"text/markdown; charset=utf-8" };
const server = createServer(async (req, res) => {
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    const { pathname, search } = new URL(req.url, origin);
    const api = { "/mcp": mcp, "/mcp/": mcp, "/api/mcp": mcp, "/api/events": events, "/api/stars": stars }[pathname];
    const path = resolve(root, "." + decodeURIComponent(pathname) + (pathname.endsWith("/") ? "index.html" : ""));
    const answer = api ?? ((!extname(path) || !existsSync(path)) && gone(pathname) ? { fetch: () => gone(pathname) } : null);
    if (answer) {
      const request = new Request(origin + pathname + search, {
        method: req.method, headers: req.headers,
        ...(req.method === "POST" ? { body: req, duplex: "half" } : {}),
      });
      const response = await answer.fetch(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const mime = types[extname(path)];
    if (!mime || !path.startsWith(root + sep)) return res.writeHead(404).end();
    const data = await readFile(path);
    res.writeHead(200, { "Content-Type": mime, "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff",
      ...(pathname.startsWith("/api/v1/") && { "X-Robots-Tag":"noindex" }) });
    res.end(data);
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === "ENOENT" ? 404 : 400);
    res.end();
  }
});
// HOST=0.0.0.0 lets a phone on the same network open it.
server.listen(Number(process.env.PORT ?? 4189), process.env.HOST ?? "127.0.0.1", () => {
  console.log("http://127.0.0.1:" + server.address().port + "/");
});

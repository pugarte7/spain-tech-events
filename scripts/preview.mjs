// Local mirror of the site's web root, data path and /mcp (ops/aws).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import stars from "../api/stars.js";

// Keep local development and integration tests out of hosted analytics.
delete process.env.POSTHOG_PROJECT_TOKEN;
const { default: mcp } = await import("../api/mcp.js");
const root = fileURLToPath(new URL("../_site/public", import.meta.url));
const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".png":"image/png",
  ".jpg":"image/jpeg", ".woff2":"font/woff2", ".json":"application/json", ".txt":"text/plain", ".md":"text/markdown; charset=utf-8" };
const server = createServer(async (req, res) => {
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    const { pathname } = new URL(req.url, origin);
    if (pathname === "/mcp" || pathname === "/mcp/" || pathname === "/api/stars") {
      const request = new Request(origin + pathname, {
        method: req.method, headers: req.headers,
        ...(req.method === "POST" ? { body: req, duplex: "half" } : {}),
      });
      const response = await (pathname === "/api/stars" ? stars : mcp).fetch(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const path = resolve(root, pathname === "/" ? "index.html" : "." + decodeURIComponent(pathname));
    const mime = types[extname(path)];
    if (!mime || !path.startsWith(root + sep)) return res.writeHead(404).end();
    const data = await readFile(path);
    res.writeHead(200, { "Content-Type": mime, "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" });
    res.end(data);
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === "ENOENT" ? 404 : 400);
    res.end();
  }
});
server.listen(Number(process.env.PORT ?? 4189), "127.0.0.1", () => {
  console.log("http://127.0.0.1:" + server.address().port + "/");
});

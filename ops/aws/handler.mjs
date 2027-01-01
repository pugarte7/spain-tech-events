// The site's functions on AWS Lambda: one function behind CloudFront (edge.tf)
// answers /mcp, /api/events, /api/stars and every address the bucket has no file for. Each
// file in api/ exports { fetch(request) } and returns a Response; this turns the
// function URL's event into that Request and the Response back.
//
// The function URL is public, so CloudFront adds a header only the two of them
// know (ORIGIN_SECRET), and a request without it is refused: nobody goes around
// the distribution.
import { timingSafeEqual } from "node:crypto";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { gone } from "../../api/_gone.js";
import events from "../../api/events.js";
import mcp from "../../api/mcp.js";
import stars from "../../api/stars.js";

const text = (status, body) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

function route(request, path) {
  if (/^\/(?:mcp\/?|api\/mcp)$/.test(path)) return mcp.fetch(request);
  if (path === "/api/events") return events.fetch(request);
  if (path === "/api/stars") return stars.fetch(request);
  return gone(path) ?? text(404, "Not found\n");
}

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const HOST = /^[a-z0-9.-]{1,253}$/i;
const EDGE = ["x-origin-secret", "x-ste-host", "host"];

// CloudFront does not compress a reply to a POST, and a tool's answer is tens
// of kilobytes.
function compress(body, accepts, headers) {
  if (body.length < 1024 || !/json|text/.test(headers["content-type"] ?? "")) return body;
  const encoding = /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : null;
  if (!encoding) return body;
  headers["content-encoding"] = encoding;
  headers.vary = "Accept-Encoding";
  return encoding === "gzip" ? gzipSync(body)
    : brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
}

export async function handler(event) {
  const sent = event.headers ?? {}, secret = process.env.ORIGIN_SECRET;
  if (!secret || !same(String(sent["x-origin-secret"] ?? ""), secret))
    return { statusCode: 403, headers: { "content-type": "text/plain; charset=utf-8" }, body: "Forbidden\n" };
  const method = event.requestContext?.http?.method ?? "GET";
  const headers = new Headers(Object.entries(sent).filter(([name]) => !EDGE.includes(name)));
  // CloudFront names itself when the client sent no User-Agent.
  if (headers.get("user-agent") === "Amazon CloudFront") headers.delete("user-agent");
  // CloudFront puts the caller's address in this header. Without it a function URL puts CloudFront's own, which is nobody's.
  if (headers.get("x-forwarded-for") === event.requestContext?.http?.sourceIp) headers.delete("x-forwarded-for");
  // The MCP reads its index from the name it was asked by.
  const [host, stream] = String(sent["x-ste-host"] ?? "").split(" ");
  if (stream === "stream") headers.set("accept", "text/event-stream");
  const url = new URL(`https://${HOST.test(host) ? host : process.env.SITE_HOST}${event.rawPath || "/"}`);
  url.search = event.rawQueryString ?? "";
  const body = method === "GET" || method === "HEAD" || event.body === undefined ? undefined
    : event.isBase64Encoded ? Buffer.from(event.body, "base64") : event.body;
  let response;
  try {
    response = await route(new Request(url, { method, headers, body }), url.pathname);
  } catch (e) {
    console.error(e);
    response = text(500, "Internal error\n");
  }
  const out = { "cache-control": "public, max-age=0, must-revalidate", ...Object.fromEntries(response.headers) };
  let bytes = method === "HEAD" ? Buffer.alloc(0) : Buffer.from(await response.arrayBuffer());
  if (method === "POST") bytes = compress(bytes, String(sent["accept-encoding"] ?? ""), out);
  return { statusCode: response.status, headers: out, body: bytes.toString("base64"), isBase64Encoded: true };
}

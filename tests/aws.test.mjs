// The edge's own answers (ops/aws/viewer-request.js) and the function's routes
// (ops/aws/handler.mjs), with no AWS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { handler } from "../ops/aws/handler.mjs";

const HOST = "spaintechevents.com";
const code = readFileSync("ops/aws/viewer-request.js", "utf8").replace("${site_host}", HOST);
const viewer = new Function(`${code}; return handler;`)();

function ask(address, host = HOST, accept) {
  const url = new URL(address, `https://${host}`);
  const querystring = Object.fromEntries([...url.searchParams].map(([key, value]) => [key, { value }]));
  return viewer({ request: { method: "GET", uri: url.pathname, querystring,
    headers: { host: { value: host }, "x-ste-host": { value: "forged" }, ...(accept && { accept: { value: accept } }) } } });
}

test("the edge gives a page asked for without its last slash the address that has it", () => {
  for (const [address, to] of [["/eventos", "/eventos/"], ["/en", "/en/"], ["/eventos/madrid", "/eventos/madrid/"],
    ["/tarjetas?ciudad=Madrid&agenda=1", "/tarjetas/?ciudad=Madrid&agenda=1"]]) {
    const reply = ask(address);
    assert.deepEqual([reply.statusCode, reply.headers.location?.value], [308, to], address);
  }
  for (const address of ["/mcp", "/api/mcp", "/api/events", "/api/stars", "/style.css", "/eventos/", "/.well-known/skills/index.json", "//example"])
    assert.equal(ask(`https://${HOST}${address}`).statusCode, undefined, address);
});

test("the edge sends www to the bare name, refuses probes and names index.html", () => {
  const www = ask("/mcp?x=1&y=2", `www.${HOST}`);
  assert.deepEqual([www.statusCode, www.headers.location.value], [308, `https://${HOST}/mcp?x=1&y=2`]);
  for (const probe of ["/wp-login.php", "/.env", "/.git/config"]) assert.equal(ask(probe).statusCode, 403, probe);
  for (const [address, uri] of [["/", "/index.html"], ["/?lang=en", "/index.html"], ["/mcp", "/mcp"], ["/mcp/", "/mcp/"],
    ["/api/v1/events.json", "/api/v1/events.json"], ["/.well-known/skills/index.json", "/.well-known/skills/index.json"]])
    assert.equal(ask(address).uri, uri, address);
  assert.equal(ask("/mcp").headers["x-ste-host"].value, HOST);
  assert.equal(ask("/mcp", HOST, "text/html, */*").headers["x-ste-host"].value, HOST);
  assert.equal(ask("/mcp", HOST, "text/event-stream").headers["x-ste-host"].value, `${HOST} stream`);
  assert.equal(ask("/mcp", HOST, "application/json, text/event-stream").headers["x-ste-host"].value, HOST);
});

const call = (path, { method = "GET", body, headers = {} } = {}) => handler({ rawPath: path, rawQueryString: "", body,
  requestContext: { http: { method } }, headers: { "x-origin-secret": "s3cret", "x-ste-host": HOST, ...headers } });
const read = (reply) => Buffer.from(reply.body, "base64");

test("the function answers only the distribution, on its own addresses", async (t) => {
  // The opened page lists the next events when it can read them, and works when it cannot.
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  t.mock.method(console, "error", () => {});
  t.after(() => { delete process.env.ORIGIN_SECRET; });
  assert.equal((await call("/mcp")).statusCode, 403);
  process.env.ORIGIN_SECRET = "s3cret";
  assert.equal((await call("/mcp", { headers: { "x-origin-secret": "guess!" } })).statusCode, 403);
  for (const path of ["/mcp", "/mcp/", "/api/mcp"]) {
    const stream = await call(path, { headers: { "x-ste-host": `${HOST} stream` } });
    assert.deepEqual([stream.statusCode, stream.headers.allow, stream.headers["cache-control"]], [405, "POST, OPTIONS", "no-store"], path);
    const opened = await call(path);
    if (path === "/api/mcp") { assert.deepEqual([opened.statusCode, opened.headers["cache-control"]], [405, "no-store"], "the directories' has no page"); continue; }
    assert.deepEqual([opened.statusCode, opened.headers["cache-control"]], [200, "private, no-store"], path);
    assert.match(opened.headers["content-type"], /^text\/html/);
  }
  assert.equal((await call("/mcp", { method: "OPTIONS" })).statusCode, 204);
  for (const path of ["/", "/missing", "/api/other"]) assert.equal((await call(path)).statusCode, 404, path);
  const gone = await call("/evento/0123456789/index.html");
  assert.deepEqual([gone.statusCode, gone.headers["content-type"]], [404, "text/html; charset=utf-8"]);
});

test("the MCP reads its index from the name it was asked by and compresses a long answer", async (t) => {
  process.env.ORIGIN_SECRET = "s3cret";
  t.after(() => { delete process.env.ORIGIN_SECRET; });
  const { mock } = t.mock.method(globalThis, "fetch", async () => new Response(readFileSync("data/events.json")));
  const msg = (method, params) => JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const headers = { "content-type": "application/json", "accept-encoding": "gzip, br" };
  const list = await call("/mcp", { method: "POST", headers, body: msg("tools/list") });
  assert.equal(list.headers["content-encoding"], "br");
  assert.ok(JSON.parse(brotliDecompressSync(read(list))).result.tools.length);
  const found = await call("/mcp", { method: "POST", headers: { ...headers, "accept-encoding": "identity", "x-ste-host": "edge.example" },
    body: msg("tools/call", { name: "find_events", arguments: { limit: "1" } }) });
  assert.equal(JSON.parse(read(found)).result.isError ?? false, false);
  assert.equal(String(mock.calls[0].arguments[0]), "https://edge.example/api/v1/events.json");
});

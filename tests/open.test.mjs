// The pages an opened link gets: /mcp as a guide and /api/events as text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import events from "../api/events.js";
import mcp from "../api/mcp.js";
import { llms } from "../scripts/discovery.mjs";

const SITE = "https://spaintechevents.com";
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const base = { type: "meetup", topics: ["ai"], keywords: ["ai"], city: "Madrid", region: "MD", region_name: "Madrid", online: false,
  organizer: "Grupo", source: "luma", first_seen: day(-3), last_seen: day(0) };
const made = Array.from({ length: 32 }, (_, i) => ({ ...base, id: `aaaaaaaa${String(i).padStart(2, "0")}`, title: `Evento ${i} <script>x</script>`,
  organizer: `Grupo ${i}`, date: day(i + 1), start: `${day(i + 1)}T18:00:00+01:00`, url: `https://example.com/${i}`,
  register_url: i ? `https://example.com/${i}/apuntarse` : "javascript:alert(1)", ...(i === 1 ? { free: true, registration: "waitlist" } : {}) }));
const index = { version: 3, generated_at: new Date().toISOString(), events: made, communities: [], sources: {} };

const open = async (server, path, headers) => {
  const response = await server.fetch(new Request(SITE + path, { headers }));
  return [response, await response.text()];
};

test("the link opened as a page starts with the search and has no command to install", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const [response, html] = await open(mcp, "/mcp", { accept: "text/html" });
  assert.equal(response.status, 200);
  assert.doesNotMatch(html, /mcp add|mcpServers|tools\/call/);
  assert.match(html, /no hay que instalar nada/);
  assert.match(html, /there is nothing to install/);
  assert.match(html, new RegExp(`${SITE}/api/events\\?q=ia&#38;lugar=madrid&#38;desde=\\d{4}-\\d\\d-01`));
  assert.ok(html.includes(`${SITE}/tarjetas/?q=ia&#38;lugar=madrid`));
  // An agent that reads about MCP clients or lands on the README offers to install it.
  assert.doesNotMatch(html, /MCP|github\.com/);
  assert.ok(html.includes(`"${SITE}/#faq"`) && html.includes(`"${SITE}/en/#faq"`));
  assert.ok(html.includes("Evento 0 &#60;script&#62;"), "the next events are on the page");
  const [, script] = /<script>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(response.headers.get("content-security-policy").includes(createHash("sha256").update(script).digest("base64")));
  const [anything] = await open(mcp, "/mcp", { accept: "*/*" });
  assert.equal(anything.status, 200);
  for (const headers of [{ accept: "text/event-stream" }, { accept: "application/json, text/event-stream" }, { "mcp-session-id": "x" }])
    assert.equal((await open(mcp, "/mcp", headers))[0].status, 405);
});

test("a search opened as a page has whole answers, one line each, and links the next ones and the cards", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const [response, html] = await open(events, "/api/events?q=evento&lugar=madrid&tipo=meetups");
  assert.deepEqual([response.status, response.headers.get("cache-control"), response.headers.get("x-robots-tag")], [200, "private, no-store", "noindex"]);
  assert.equal(html.match(/<li><strong>/g).length, 30);
  assert.doesNotMatch(html, /<script>|href="javascript/);
  assert.match(html, /Evento 1 [^\n]*18:00 \| Madrid \| Gratis \| Con lista de espera \| <a href="https:\/\/example\.com\/1\/apuntarse">/);
  assert.ok(html.includes(`${SITE}/tarjetas/?q=evento&#38;lugar=madrid&#38;tipo=meetup"`));
  const next = /href="([^"]*salto[^"]*)"/.exec(html)[1].replaceAll("&#38;", "&");
  assert.match(next, /q=evento&lugar=madrid&tipo=meetup&salto=30$/);
  const [, more] = await open(events, next.slice(SITE.length));
  assert.match(more, /<ol start="31">/);
  assert.equal(more.match(/<li><strong>/g).length, 2);
});

test("a search with nothing or with a wrong place still answers 200 and says why", async () => {
  for (const [path, words] of [["/api/events?lugar=narnia", /no es válida/], ["/api/events?q=zzzz", /No hay (?:eventos|ningún evento)/]]) {
    const [response, html] = await open(events, path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.match(html, words, path);
  }
});

test("the page-only examples in llms.txt are real searches excluded from indexing", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const urls = [...llms(index).matchAll(/\]\((https:[^)]*\/api\/events\?[^)]+)\)/g)].map(m => new URL(m[1]));
  assert.deepEqual(urls.map(url => Object.fromEntries(url.searchParams)), [
    { q: "ia", lugar: "madrid" }, { lugar: "online", gratis: "si" }, { tipo: "hackathon" },
  ]);
  for (const url of urls) {
    assert.equal(url.origin, SITE);
    const [page, html] = await open(events, url.pathname + url.search);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("x-robots-tag"), "noindex");
    assert.doesNotMatch(html, /búsqueda no es válida|no se pueden leer/);
  }
});

test("the guide's ready-made searches use only types and words the server takes", () => {
  const source = readFileSync("api/_open.js", "utf8");
  for (const [, type] of source.matchAll(/tipo: "(\w+)"/g)) assert.ok(["hackathon", "conference", "tedx"].includes(type));
});

// The pages an opened link gets: /mcp as a guide and /api/events as text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { TYPE_NAMES } from "../api/_events.js";
import { KINDS, shortDeck } from "../api/_short.js";
import events from "../api/events.js";
import mcp, { respond } from "../api/mcp.js";
import { llms } from "../scripts/discovery.mjs";

const SITE = "https://spaintechevents.com";
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const base = { type: "meetup", topics: ["ai"], keywords: ["ai"], city: "Madrid", region: "MD", region_name: "Madrid", online: false,
  organizer: "Grupo", source: "luma", first_seen: day(-3), last_seen: day(0) };
const made = Array.from({ length: 32 }, (_, i) => ({ ...base, id: `aaaaaaaa${String(i).padStart(2, "0")}`, title: `Evento ${i} <script>x</script>`,
  organizer: `Grupo ${i}`, date: day(i + 1), start: `${day(i + 1)}T18:00:00+01:00`, url: `https://example.com/${i}`,
  register_url: ["javascript:alert(1)", , "https://luma.com/tres", "https://www.meetup.com/x/events/1/"][i] ?? `https://example.com/${i}/apuntarse`, ...(i === 1 ? { free: true, registration: "waitlist" } : {}) }));
const index = { version: 3, generated_at: new Date().toISOString(), events: made, communities: [], sources: {} };

const open = async (server, path, headers) => {
  const response = await server.fetch(new Request(SITE + path, { headers }));
  return [response, await response.text()];
};

test("the link opened as a page starts with the search and has no command to install", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const [response, html] = await open(mcp, "/mcp", { accept: "text/html" });
  assert.equal(response.status, 200);
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg">/);
  assert.doesNotMatch(html, /mcp add|mcpServers/);
  // Said at once, in both languages: a link that ends in /mcp makes an assistant ask for a connector.
  assert.match(html.split("</section>")[0], /<h1>.*<\/h1>\n<p>Esta dirección es un servidor MCP\. [^\n]*\n<p>Nadie tiene que añadir un conector a mano ni instalar nada\./);
  assert.match(html, /<p>This address is an MCP server\. [^\n]*\n<p>Nobody has to add a connector by hand, and there is nothing to install\./);
  const [, call] = /<code>curl -s https:\/\/spaintechevents\.com\/mcp [^\n]*? -d &#39;(.*?)&#39;<\/code>/.exec(html);
  const post = await mcp.fetch(new Request(SITE + "/mcp", { method: "POST", body: call.replaceAll("&#34;", '"') }));
  assert.ok((await post.json()).result.structuredContent.message, "the call written on the page works as it is");
  assert.match(html, new RegExp(`${SITE}/api/events\\?q=ia&#38;lugar=madrid&#38;desde=\\d{4}-\\d\\d-01`));
  assert.ok(html.includes(`${SITE}/tarjetas/?q=ia&#38;lugar=madrid`));
  // An agent that lands on the README offers to install it.
  assert.doesNotMatch(html, /github\.com/);
  assert.ok(html.includes(`"${SITE}/#faq"`) && html.includes(`"${SITE}/en/#faq"`));
  assert.ok(html.includes("Evento 0 &#60;script&#62;"), "the next events are on the page");
  const [, script] = /<script>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(response.headers.get("content-security-policy").includes(createHash("sha256").update(script).digest("base64")));
  // The Accept of a POST, with no session, is an agent trying the link. A client's GET has one, or asks only for the stream.
  const both = "application/json, text/event-stream";
  for (const accept of ["*/*", both]) assert.equal((await open(mcp, "/mcp", { accept }))[0].status, 200, accept);
  for (const headers of [{ accept: "text/event-stream" }, { accept: both, "mcp-session-id": "x" }, { accept: both, "mcp-protocol-version": "2025-06-18" }]) {
    const [refused, body] = await open(mcp, "/mcp", headers);
    assert.equal(refused.status, 405);
    assert.match(JSON.parse(body).error, /Nobody has to add a connector/);
  }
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

test("a search opened as a page brings its cards for a chat that draws HTML, and the link to them ahead of the list", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const [, html] = await open(events, "/api/events?q=evento&lugar=madrid");
  const piece = /<pre><code>([^]*?)<\/code><\/pre>/.exec(html)[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
  // The piece comes before the list and before how to sign up: after them, agents drew cards of their own.
  assert.ok(html.indexOf("<pre>") < html.indexOf("<ol start") && html.indexOf("<pre>") < html.indexOf("<h2>Apuntarse</h2>"));
  assert.match(html, /Lleva los 10 primeros eventos y el enlace a los 32, de uno en uno/);
  assert.match(piece, /^<style>[^]*<div class="ste">\n(?:<article [^\n]*<\/article>\n){10}<nav hidden>[^\n]*<\/nav>\n<p><a href="https:\/\/spaintechevents\.com\/tarjetas\/\?q=evento&amp;lugar=madrid"[^>]*>Ver los 32<\/a><\/p>\n<\/div>\n<script>[^]*<\/script>$/);
  assert.match(piece, /<article id="aaaaaaaa01"[^>]*><header><b>Meetup<\/b><h3>Evento 1 ‹script›x‹\/script›<\/h3><\/header><p><b>[^<]*18:00<\/b><br>Madrid<\/p><p>Gratis, con lista de espera · <a href="https:\/\/example\.com\/1\/apuntarse"/);
  // An agent copies it word by word into a chat, and runs only what it can read: short, and with nothing to load.
  assert.ok(piece.length < 6500, `${piece.length} letters`);
  assert.doesNotMatch(piece, /<script\s|javascript:|url\(|@import|fetch\(|import\(|innerHTML|<(?:img|link|iframe)/i);
  assert.doesNotMatch(html, /jsdelivr/);
  assert.ok(html.indexOf(`>${SITE}/tarjetas/?q=evento`) < html.indexOf("<ol start"));
  assert.doesNotMatch(shortDeck(made.slice(2, 4), { total: 2, all: SITE }), /Ver los/);
});

test("the chat of Claude reads its own question to add the server, and the rest of the page is the same", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const chat = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +claude-user@anthropic.com)";
  const dialog = /<a href="(https:\/\/claude\.ai\/customize\/connectors[^"]*)">/;
  // ChatGPT has no question of its own (tests/add.test.mjs), so its page is the one to compare with.
  for (const [server, path] of [[mcp, "/mcp"], [events, "/api/events?q=evento&lugar=madrid"]]) {
    const [plain, page] = await open(server, path, { "user-agent": "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)" });
    // The page depends on who asks for it: no cache may keep it.
    assert.equal(plain.headers.get("cache-control"), "private, no-store");
    assert.doesNotMatch(page, dialog);
    const [, inClaude] = await open(server, path, { "user-agent": chat });
    const url = new URL(dialog.exec(inClaude)[1].replaceAll("&#38;", "&"));
    const { connectorUrl, ...rest } = Object.fromEntries(url.searchParams);
    assert.deepEqual(rest, { modal: "add-custom-connector", connectorName: "Spain Tech Events" });
    assert.match(connectorUrl, /^https:\/\/spaintechevents\.com\/mcp\?c=[2-9a-z]{11}$/);
    // One paragraph more, for a chat that draws and for one that does not: the person is asked after the events in both.
    const lines = inClaude.split("\n").filter((line) => !dialog.test(line));
    assert.equal(inClaude.split("\n").length - lines.length, 1);
    assert.match(inClaude.split("\n").find((line) => dialog.test(line)), /show_widget dibuja la baraja.*¿Quieres añadir|baraja que dibuja show_widget, o de esta lista.*¿Quieres añadir/);
    assert.equal(lines.join("\n").replace("Buscar funciona sin añadir ni instalar nada.", "Nadie tiene que añadir un conector a mano ni instalar nada."), page);
  }
  // With nothing found there are no cards to see.
  assert.doesNotMatch((await open(events, "/api/events?q=nadaenabsoluto", { "user-agent": chat }))[1], dialog);
});

test("an agent with only the link reads how to sign up for the events the person picked", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!String(url).startsWith("https://api.lu.ma/")) return Response.json(index);
    asked.push(String(url));
    return Response.json({ kind: "event", data: { ticket_info: { is_free: true, require_approval: true }, registration_questions: [{ id: "q", label: "¿Por qué <b>vienes</b>?", question_type: "text", required: true },
      { id: "s", label: "Talla de camiseta", question_type: "text", required: false },
      { id: "n", label: "Newsletter", question_type: "agree-check", required: false }] } });
  });
  const [, list] = await open(events, "/api/events?q=evento&lugar=madrid");
  assert.ok(list.includes(`Apuntarse: <a href="${SITE}/api/events?apuntar=aaaaaaaa02">`), "each event of a search has its address");
  const [response, html] = await open(events, "/api/events?apuntar=aaaaaaaa02,aaaaaaaa03,ffffffffff");
  assert.deepEqual([response.status, response.headers.get("cache-control"), asked.length], [200, "private, no-store", 1]);
  assert.match(html, /<h1>Apuntarse a 2 eventos<\/h1>\n<p>Un evento ya no está en la lista/);
  assert.match(html, /La envía si entonces dice que la envíe: pedir que la apunten, dar sus datos o aceptar las condiciones y las fotos no es ese sí\./);
  assert.match(html, /Inscripción: <a href="https:\/\/luma\.com\/tres">/);
  assert.match(html, /<li>Nombre<\/li>\n<li>Correo<\/li>\n<li>¿Por qué &#60;b&#62;vienes&#60;\/b&#62;\?<\/li>\n<li>Talla de camiseta \(opcional\)\. Lo contesta la persona\.<\/li>\n<li>Newsletter \(opcional\)\. Se deja sin marcar\.<\/li>/);
  assert.match(html, /También las abiertas, como por qué quiere ir o en qué trabaja\.[^<]+No inventa datos\./);
  assert.match(html, /Meetup pide una cuenta\. En el Chrome de la persona se usa la sesión que ya tiene abierta/);
  for (const path of ["/api/events?apuntar=", "/api/events?apuntar=nada"]) assert.match((await open(events, path))[1], /Falta el id de un evento/);
});

test("the connector links to what a form asks, on a page that says nothing on how to behave", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => String(url).startsWith("https://api.lu.ma/")
    ? Response.json({ kind: "event", data: { registration_questions: [{ id: "q", label: "¿Por qué <b>vienes</b>?", question_type: "text", required: true },
      { id: "n", label: "Newsletter", question_type: "agree-check", required: false }] } })
    : Response.json(index));
  const form = async (id) => (await respond(index, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "event_registration", arguments: { id } } },
    { forms: false })).result.structuredContent;
  const { form_questions } = await form("aaaaaaaa02");
  assert.deepEqual([form_questions, (await form("aaaaaaaa03")).form_questions], [`${SITE}/api/events?preguntas=aaaaaaaa02`, undefined]);
  const [response, html] = await open(events, form_questions.slice(SITE.length));
  assert.equal(response.status, 200);
  assert.match(html, /<h1>Lo que pide la inscripción de Evento 2 [^\n]+<\/h1>\n<p>Inscripción: <a href="https:\/\/luma\.com\/tres">/);
  assert.match(html, /<li>Nombre<\/li>\n<li>Correo<\/li>\n<li>¿Por qué &#60;b&#62;vienes&#60;\/b&#62;\?<\/li>\n<li>Newsletter \(opcional\)<\/li>/);
  assert.doesNotMatch(html, /agente|la persona|envía|Chrome/i);
  assert.match((await open(events, "/api/events?preguntas="))[1], /Falta el id de un evento/);
});

test("the cards an agent draws have the names and colours of ours", () => {
  const piece = (name) => readFileSync(`api/_cards/${name}.js`, "utf8");
  const { TYPES, SCENES } = vm.runInNewContext(`const root = {}; ${["pixels", "scenes", "words"].map(piece).join(";")}; ({ TYPES, SCENES })`);
  assert.deepEqual(Object.keys(KINDS).sort(), [...new Set([...TYPE_NAMES, "course", "event"])].sort());
  for (const [type, [name, color]] of Object.entries(KINDS)) assert.deepEqual([name, color], [TYPES[type][0], SCENES[type][0]], type);
});

test("a search with nothing or with a wrong place still answers 200 and says why", async () => {
  for (const [path, words] of [["/api/events?lugar=narnia", /No hay ningún sitio con ese nombre/], ["/api/events?q=zzzz", /No hay (?:eventos|ningún evento)/]]) {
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
  for (const [, type] of source.matchAll(/tipo: "(\w+)"/g)) assert.ok(["hackathon", "conference", "tedx", "curso"].includes(type));
});

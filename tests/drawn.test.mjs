// The deck as one file, and what an agent that has only the link reads beside the events.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { drawnFile } from "../api/_drawn.js";
import { batchUrl, byHand, cardsUrl, fileUrl } from "../api/_show.js";
import events from "../api/events.js";
import { handle } from "../api/mcp.js";

const url = "https://spaintechevents.com/tarjetas/?lugar=Bilbao";
const read = (name) => readFileSync(`api/_cards/${name}`, "utf8");
const index = JSON.parse(readFileSync("data/events.json", "utf8"));

test("one file has the whole deck, for a chat that shows files and lets no script in", async () => {
  const [event] = index.events, title = "</script><img src=x onerror=alert(1)>";
  const page = drawnFile([{ ...event, title }], { total: 3, url, near: true });
  const told = (more) => /data-total="1"(.*?)>\n<main>/.exec(drawnFile([event], { total: 1, url, ...more }))[1];
  assert.deepEqual([told({}), told({ read: `l'Hospitalet "a"\n<b>` }), told({ read: "x".repeat(61) }), told({ quiet: 3 }), told({ unread: "pronto", cfp: "open" })], ["", " data-read='l&#39;Hospitalet a &lt;b>'", "", ' data-quiet="3"', " data-unread='pronto' data-cfp"]);
  assert.match(page, /<div id="spain-tech-events" data-total="3" data-near>\n<main>[^]*id="deck"[^]*<\/main>\n<\/div>/);
  assert.doesNotMatch(page, /<(?:script|link|img)[^>]*(?:src|href)=/, "nothing comes from outside");
  assert.match(drawnFile([event], { total: 1, url, read: "$& <Bilbao>" }), /data-total="1" data-read='\$&amp; &lt;Bilbao>'>\n<main>/);
  assert.match(drawnFile([event], { total: 1, url, near: true, missed: "Lorca" }), /data-total="1" data-near='Lorca'>\n<main>/);
  const [given, deck, ...others] = [...page.matchAll(/<script>([^]*?)<\/script>/g)].map((m) => m[1]), box = {};
  assert.equal(others.length, 0);
  vm.runInNewContext(given, { document: { getElementById: () => box } });
  assert.deepEqual([box.found[0].title, box.rest], [title, url]);
  new vm.Script(deck);
  assert.match(deck, /sendPrompt/);
  assert.doesNotMatch(deck, /ui\/initialize/, "no chat answers the file");

  // Its address is the one of the cards in other words, and gives the same events.
  const origin = "https://spaintechevents.com", some = index.events.slice(-3);
  assert.equal(fileUrl(cardsUrl(origin, { lugar: "Bilbao", q: "c++" })), `${origin}/api/events?lugar=Bilbao&q=c%2B%2B&formato=html`);
  assert.equal(fileUrl(cardsUrl(origin)), `${origin}/api/events?formato=html`);
  assert.equal(fileUrl(batchUrl(origin, some)), `${origin}/api/events?ids=${some.map((e) => e.id)}&formato=html`);
  const real = globalThis.fetch;
  globalThis.fetch = async () => Response.json(index);
  try {
    const answer = await events.fetch(new Request(fileUrl(batchUrl(origin, some)))), body = await answer.text();
    assert.equal(answer.headers.get("content-type"), "text/html; charset=utf-8");
    assert.match(answer.headers.get("content-security-policy"), /^default-src 'none';/);
    for (const e of some) assert.ok(body.includes(`"id":"${e.id}"`), e.id);
    // A place in other words, and one that could be several: the page asks which.
    const file = async (search) => (await events.fetch(new Request(fileUrl(cardsUrl(origin, search))))).text();
    assert.match(await file({ lugar: "Bilvao" }), /data-read='Bilbao'>\n<main>/);
    const several = await file({ lugar: "Alcalá" });
    assert.match(several, /Alcalá de Henares/);
    assert.doesNotMatch(several, /id="deck"/);
  } finally { globalThis.fetch = real; }
});

test("the cards are in Spanish, and in English only when the agent says that the person writes in it", async () => {
  const now = new Date(`${index.events[0].date}T00:00:00Z`), some = index.events.slice(0, 2);
  const ask = async (args) => (await handle(index, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: args } }, { now, bare: true })).result.structuredContent;
  for (const args of [{ city: "Madrid" }, { city: "Madrid", language: "es" }]) {
    const out = await ask(args);
    assert.doesNotMatch(JSON.stringify([out.cards_html, out.cards_url, out.cards_file]), /idioma|data-lang/);
    assert.match(out.show_as, /The language of the cards is Spanish, or English with `language`: "en"\./);
  }
  const spanish = await ask({ city: "Madrid" }), out = await ask({ city: "Madrid", language: "en" });
  assert.deepEqual([out.total, out.cards_url, out.cards_file], [spanish.total, "https://spaintechevents.com/tarjetas/?ciudad=Madrid&idioma=en",
    "https://spaintechevents.com/api/events?ciudad=Madrid&idioma=en&formato=html"]);
  assert.doesNotMatch(out.show_as, /`language`/);
  assert.ok(out.message.includes(out.cards_url));
  assert.match(out.cards_html, />See all [\d,]+<\/a>/);
  assert.doesNotMatch(out.cards_html, /Gratis|Desde|De pago|Ver los|Sin precio|<b>(?:Conferencia|Taller|Charla)|Paso|Apúntame/);
  // A search the page cannot say in its address names the events, and says the language too.
  const near = await ask({ city: "Madrid", radius_km: "20", language: "en" });
  assert.match(near.cards_url, /\/tarjetas\/\?idioma=en#[\w-]+$/);
  assert.match(near.cards_file, /\/api\/events\?ids=[\da-f,]+&idioma=en&formato=html$/);

  assert.match(drawnFile(some, { total: 2, url, lang: "en" }), /<div id="spain-tech-events" data-total="2" data-lang="en">/);
  assert.doesNotMatch(read("deck.js") + read("drawn.js"), /navigator\.language/, "the computer may be in another language than its person");
  const real = globalThis.fetch;
  globalThis.fetch = async () => Response.json(index);
  try {
    const [file, page] = await Promise.all(["formato=html", ""].map(async (form) =>
      (await events.fetch(new Request(`https://spaintechevents.com/api/events?idioma=en&${form}`))).text()));
    assert.match(file, /<div id="spain-tech-events"[^>]* data-lang="en">/);
    assert.match(page, /\/tarjetas\/\?idioma=en/);
    assert.doesNotMatch(page, /<p lang="en">/);
    const spanish = await (await events.fetch(new Request("https://spaintechevents.com/api/events?lugar=Madrid"))).text();
    assert.match(spanish, /<p lang="en">[^]*?href="https:\/\/spaintechevents\.com\/api\/events\?lugar=Madrid&#38;idioma=en"[^]*?href="https:\/\/spaintechevents\.com\/tarjetas\/\?lugar=Madrid&#38;idioma=en"/);
  } finally { globalThis.fetch = real; }
});

test("an agent at a shell reads what each part of the answer is, with no orders and nothing from another site", async () => {
  const now = new Date(`${index.events[0].date}T00:00:00Z`);
  const ask = async (args, env) => (await handle(index, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: args } }, { now, ...env })).result;
  const { content, structuredContent: out } = await ask({ city: "Madrid", limit: "3" }, { bare: true });
  const first = JSON.parse(content[0].text);
  assert.deepEqual(Object.keys(first), ["show_as", "cards_url", "cards_file", "total", "more"]);
  assert.deepEqual(Object.keys(out).slice(0, 6), ["show_as", "cards_html", "cards_url", "cards_file", "message", "add_server"]);
  assert.equal(first.show_as, out.show_as);
  for (const field of Object.keys(out).slice(1, 6)) assert.ok(out.show_as.includes(`\`${field}\``), field);
  assert.match(out.show_as, /It has the first 10 events of \d+, one at a time/);
  assert.match(out.show_as, /https:\/\/spaintechevents\.com\/api\/events\?apuntar=ID,ID, with the ids of the events\./);
  // An agent does well to distrust an answer that asks it to load a script of a third party or tells it how to answer.
  assert.match(out.cards_html, /^<style>[^]*<div class="ste">[^]*<\/script>$/, "only the deck, for an agent that saves the field as a page");
  assert.doesNotMatch(out.cards_html, /<script\s|<(?:link|img|iframe)|@import|url\(|fetch\(|import\(/i);
  assert.doesNotMatch(JSON.stringify([content, { ...out, events: [] }]), /jsdelivr|\b(?:must|always|never|do not|don't|only one sentence)\b/i);
  assert.equal(out.returned, 3);
  assert.match(out.message, new RegExp(`^He encontrado ${out.total} eventos`), "the whole search, though the agent asked for three");
  // Claude Code hides an answer of more than 30,000 characters. The usual one is the shortlist.
  const whole = JSON.stringify(await ask({ city: "Madrid", series: "next", view: "summary" }, { bare: true }));
  assert.ok(whole.length < 30_000, `${whole.length} characters`);
  // A client gets the events with their links, and is told that its chat may have drawn them.
  const client = await ask({ city: "Madrid", limit: "3" });
  assert.deepEqual(JSON.parse(client.content[0].text), client.structuredContent);
  assert.match(client.structuredContent.show_as, /A client with MCP Apps draws the deck by itself\.$/);
  for (const [headers, session, shell] of [[{}, null, true], [{ "user-agent": "curl/8.7.1", "mcp-protocol-version": "2025-06-18" }, "x", true],
    [{ "user-agent": "Python-urllib/3.12", "mcp-protocol-version": "2025-06-18" }, null, true], [{ "user-agent": "claude-code/2.1", "mcp-protocol-version": "2025-06-18" }, "x", false],
    [{ "user-agent": "python-httpx/0.28", "mcp-protocol-version": "2025-06-18" }, null, false], [{ "user-agent": "node" }, "x", false]])
    assert.equal(byHand(headers, session), shell, JSON.stringify(headers));
});

test("what the deck says of a place comes in the person's language, and its links keep it", () => {
  const code = read("deck.js"), part = code.slice(code.indexOf("const taken ="), code.indexOf("function savedHtml("));
  const link = /const at = (\(lugar, instead\) => .+);/.exec(readFileSync("web/cards.js", "utf8"))[1];
  const says = (idioma, result, asked = { region: "x" }) => new Function("t", "result", "asked", "esc", "upper", "host", `${part}\nreturn result.events ? above() : nothing();`)(
    (es, en) => (idioma === "en" ? en : es), result, asked, String, String, { at: new Function("location", "search", "idioma", `return ${link};`)({ pathname: "/tarjetas/" }, { lugar: "x" }, idioma) });
  const cases = [[{ events: [], understood: [{ place: "Bilbao" }] }, "Resultados de Bilbao", "Results for Bilbao"],
    [{ events: [], understood: [{ place: "Bilbao" }], price_not_published: 12 }, "Resultados de Bilbao. Hay 12 más que no publican su precio.", "Results for Bilbao. 12 more do not publish their price."],
    [{ events: [], price_not_published: 1 }, "Hay 1 más que no publica su precio.", "1 more does not publish its price."],
    [{ events: [], near: true, no_match: { place: "Lorca", nearest_first: true } }, "No hay ninguno en Lorca. Estos son los más cercanos.", "None in Lorca. These are the nearest."],
    [{ events: [], understood: [{ place: "Bilbao" }], unread_dates: ["pronto"] }, "No entiendo la fecha «pronto»", "I can't read the date “pronto”"],
    [{ reason: "dates" }, "No hay días entre esas fechas", "No days between those dates"],
    [{ reason: "ambiguous", places: ["Alcalá la Real"] }, "¿Cuál de estos?", "Which one?"],
    [{ reason: "unknown", places: ["Bilbao"] }, "¿Buscas alguno de estos?", "Did you mean one of these?"],
    [{ reason: "abroad" }, "Solo hay eventos en España", "Only events in Spain"],
    [{ no_match: { place: "Lorca", without: { region: 9 }, nearest: [{ city: "Murcia" }] } }, "Los más cercanos:", "The nearest:"]];
  for (const [result, spanish, english] of cases) {
    const [es, en] = [says("", result), says("en", result)];
    assert.ok(es.includes(spanish) && !es.includes("idioma="), es);
    assert.ok(en.includes(english) && !en.includes(spanish), en);
    if (en.includes("href=")) assert.match(en, /href="\/tarjetas\/\?lugar=[^"]+&idioma=en"/);
  }
  // In a chat, the file carries both the place and the language.
  assert.match(drawnFile(index.events.slice(0, 2), { total: 2, url, near: true, missed: "Lorca", lang: "en" }), / data-near='Lorca' data-lang="en">/);
});

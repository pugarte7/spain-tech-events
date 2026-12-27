// The deck that an agent with only the link hands to a tool that draws HTML, such as Claude's show_widget.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { DRAWN_MAX, drawnCards, drawnFile } from "../api/_drawn.js";
import { eventDetails } from "../api/_discovery.js";
import { creditsOf } from "../api/_credits.js";
import { batchUrl, byHand, cardsUrl, fileUrl } from "../api/_show.js";
import events from "../api/events.js";
import { handle } from "../api/mcp.js";

const at = "0123456789", url = "https://spaintechevents.com/tarjetas/?lugar=Bilbao";
const read = (name) => readFileSync(`api/_cards/${name}`, "utf8");
const index = JSON.parse(readFileSync("data/events.json", "utf8"));
const ids = (piece) => /data-events='([^']*)'/.exec(piece)[1].split(" ");

test("the piece is a link and a script, short to write, and names each event without doubt", () => {
  const piece = drawnCards(index, index.events, { total: index.events.length, url: `${url}&q='><script>`, at });
  assert.ok(piece.length < 700, `${piece.length} letters`);
  assert.doesNotMatch(piece, /["\n]/, "it travels inside JSON");
  assert.match(piece, /<a href='https:\/\/spaintechevents\.com\/tarjetas\/\?lugar=Bilbao&amp;q=&#39;>&lt;script>' target='_blank'>Ver los \d+ eventos en tarjetas<\/a><\/div><script src='https:\/\/cdn\.jsdelivr\.net\/gh\/pugarte7\/spain-tech-events@0123456789\/api\/_cards\/widget\.js'><\/script>$/);
  assert.equal(ids(piece).length, DRAWN_MAX);
  for (const [i, id] of ids(piece).entries()) assert.deepEqual(index.events.filter((e) => e.id.startsWith(id)).map((e) => e.id), [index.events[i].id]);
  assert.match(drawnCards(index, index.events.slice(0, 1), { total: 1, url, near: true, at }), /data-total='1' data-near data-events='\w+'><a [^>]*>Ver el evento en una tarjeta</);
  // The place a search was taken for, and the one that had nothing.
  const told = (more) => /data-total='2'(.*?) data-events=/.exec(drawnCards(index, index.events.slice(0, 2), { total: 2, url, at, ...more }))[1];
  assert.equal(told({}), "");
  assert.equal(told({ read: "Bilbao" }), " data-read='Bilbao'");
  assert.equal(told({ read: `l'Hospitalet "a"\n<b>` }), " data-read='l&#39;Hospitalet a &lt;b>'");
  assert.equal(told({ read: "x".repeat(61) }), "");
  assert.equal(told({ near: true, missed: "Lorca" }), " data-near='Lorca'");
  // A copy that nobody deployed has no commit to load from.
  assert.match(drawnCards(index, index.events.slice(0, 2), { total: 2, url, at: null }), /^<style>[^]*<div class="ste">/);
});

test("everything the script loads is in the repository, and it says what the server says of an event", () => {
  const code = read("widget.js");
  for (const [, path] of code.matchAll(/(?:get|at)\("([^"$]+)"/g)) assert.ok(existsSync(path), path);
  for (const [, kind, names] of code.matchAll(/pieces\("(\w+)", ([^)]+)\)/g))
    for (const name of names.match(/\w+/g)) assert.ok(existsSync(`api/_cards/${name}.${kind}`), `${name}.${kind}`);
  for (const [, name] of code.matchAll(/\["[\w ]+", "[\d ]+", "([\w-]+)"\]/g)) assert.ok(existsSync(`web/fonts/${name}-latin.woff2`), name);
  // The last of its own files, so the pieces before it are the ones of the view of the chats.
  assert.match(code, /"combo", "deck", "drawn"\)/);
  const full = new Function("e", `return ${/const full = \(e\) => ([^;]+);/.exec(code)[1]}`);
  for (const e of index.events) {
    const told = eventDetails(index, e);
    assert.equal(full(e) ? "full" : e.registration ?? null, told.registration ?? null, e.id);
    assert.deepEqual(creditsOf(e), told.credits ?? []);
  }
});

test("the script puts the deck where the link was, and leaves the link when something fails", async () => {
  const run = async (broken) => {
    const added = [], held = [], wait = { contentDocument: { open: () => held.push("open"), close: () => held.push("close") }, remove: () => held.push("gone") };
    const box = { dataset: { events: "aa bb" }, querySelector: () => ({ href: url }), innerHTML: "link" };
    const files = { "data/events.json": { events: [{ id: "bb00" }, { id: "aa00", spots_left: 0 }] } };
    const world = { URL, Promise, setTimeout: () => {}, console: { error() {} }, FontFace: class {}, fetch: async (address) => {
      const path = address.replace(/^https:\/\/cdn\.test\/r@1\//, "");
      return { ok: path !== broken, json: async () => files[path], text: async () => readFileSync(path, "utf8") };
    }, document: { currentScript: { src: "https://cdn.test/r@1/api/_cards/widget.js" }, getElementById: () => box, fonts: { add: (font) => added.push(["font", font]) },
      createElement: (tag) => (tag === "iframe" ? wait : { tag }), body: { appendChild: (el) => el }, head: { appendChild: (el) => added.push([el.tag, el.textContent]) } } };
    vm.runInNewContext(read("widget.js").replace("import(", "load("), { ...world, load: async () => ({ creditsOf }) });
    for (let i = 0; i < 20; i++) await new Promise(setImmediate);
    return { box, added, held };
  };
  const { box, added, held } = await run();
  assert.deepEqual(held, ["open", "close", "gone"], "whoever looks at the page when it has loaded sees the deck");
  assert.deepEqual([...box.found].map((e) => [e.id, e.registration]), [["aa00", "full"], ["bb00", undefined]], "in the order of the search");
  assert.match(box.innerHTML, /^<main>[^]*id="deck"[^]*<\/main>$/);
  assert.deepEqual(added.map(([tag]) => tag), ["font", "font", "style", "script"]);
  // The page of the tool gives its own look to titles and buttons, by id too: ours weigh more, and only inside the box.
  const css = added[2][1], outside = css.slice(0, css.indexOf("\n#spain-tech-events#spain-tech-events {"));
  assert.doesNotMatch(outside.replace(/:root(?:\.dark)? \{[^}]*\}/g, ""), /\S/);
  new vm.Script(added[3][1]);
  const failed = await run("api/_cards/deck.js");
  assert.deepEqual([failed.box.innerHTML, failed.added.length, failed.held.at(-1)], ["link", 0, "gone"]);
});

test("one file has the whole deck, for a chat that shows files and lets no script in", async () => {
  const [event] = index.events, title = "</script><img src=x onerror=alert(1)>";
  const page = drawnFile([{ ...event, title }], { total: 3, url, near: true });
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
    assert.match(out.show_as, /in Spanish, and the same call with `language`: "en" gives them in English[^.]*\.$/);
  }
  const spanish = await ask({ city: "Madrid" }), out = await ask({ city: "Madrid", language: "en" });
  assert.deepEqual([out.total, out.cards_url, out.cards_file], [spanish.total, "https://spaintechevents.com/tarjetas/?ciudad=Madrid&idioma=en",
    "https://spaintechevents.com/api/events?ciudad=Madrid&idioma=en&formato=html"]);
  assert.doesNotMatch(out.show_as, /`language`/);
  assert.ok(out.message.includes(out.cards_url));
  assert.match(out.cards_plain, /<i>\d+ events<\/i><b>See them all<\/b>/);
  assert.doesNotMatch(out.cards_plain, /Gratis|Desde|De pago|Verlos|Sin precio|<i>\d+\. (?:Conferencia|Taller|Charla)/);
  // A search the page cannot say in its address names the events, and says the language too.
  const near = await ask({ city: "Madrid", radius_km: "20", language: "en" });
  assert.match(near.cards_url, /\/tarjetas\/\?idioma=en#[\w-]+$/);
  assert.match(near.cards_file, /\/api\/events\?ids=[\da-f,]+&idioma=en&formato=html$/);

  const piece = drawnCards(index, some, { total: 2, url, lang: "en", at });
  assert.match(piece, / data-lang='en' data-events='[^']+'><a [^>]*>See the 2 events as cards<\/a>/);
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

test("an agent at a shell reads the deck first, and not the events twice", async () => {
  const now = new Date(`${index.events[0].date}T00:00:00Z`);
  const ask = async (args, env) => (await handle(index, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: args } }, { now, ...env })).result;
  const { content, structuredContent: out } = await ask({ city: "Madrid", limit: "3" }, { bare: true });
  const first = JSON.parse(content[0].text);
  assert.deepEqual(Object.keys(first), ["show_as", "cards_html", "cards_url", "cards_file", "message", "cards_plain", "total"]);
  assert.equal(first.show_as, out.show_as);
  assert.match(out.cards_html, /^<[^]*>$/, "only the deck, for an agent that saves the field as a page");
  assert.ok(out.show_as.includes(`\n\n${out.cards_html}\n\n`));
  assert.match(out.show_as, /^The person sees these events as a deck of cards, where a heart saves an event/);
  assert.match(out.show_as, /widget_code of show_widget and the html of html_render/);
  assert.match(out.show_as, /\n1\. It has a tool that draws HTML[^]*\n2\. [^]*`cards_file` is the whole deck[^]*\n3\. [^]*`open "https:\/\/spaintechevents\.com\/tarjetas\/\?ciudad=Madrid"`[^]*\n4\. [^]*`message` is ready to send/);
  assert.match(out.show_as, /sign them up\. https:\/\/spaintechevents\.com\/api\/events\?apuntar=ID,ID, with their ids/);
  assert.doesNotMatch(out.show_as, /registration_guide|report_registration/, "tools that are gone");
  assert.equal(out.returned, 3);
  assert.match(out.message, new RegExp(`^He encontrado ${out.total} eventos`), "the whole search, though the agent asked for three");
  // A client gets the events with their links, and is told that its chat may have drawn them.
  const client = await ask({ city: "Madrid", limit: "3" });
  assert.deepEqual(JSON.parse(client.content[0].text), client.structuredContent);
  assert.match(client.structuredContent.show_as, /A client with MCP Apps draws the deck by itself\.$/);
  for (const [headers, session, shell] of [[{}, null, true], [{ "user-agent": "curl/8.7.1", "mcp-protocol-version": "2025-06-18" }, "x", true],
    [{ "user-agent": "Python-urllib/3.12", "mcp-protocol-version": "2025-06-18" }, null, true], [{ "user-agent": "claude-code/2.1", "mcp-protocol-version": "2025-06-18" }, "x", false],
    [{ "user-agent": "python-httpx/0.28", "mcp-protocol-version": "2025-06-18" }, null, false], [{ "user-agent": "node" }, "x", false]])
    assert.equal(byHand(headers, session), shell, JSON.stringify(headers));
});

test("the deploy says which commit it is made from, only when its files are there to load", () => {
  const deploy = readFileSync("scripts/deploy_aws.sh", "utf8"), part = /commit=\$\(git[^]*?plain cards"; fi\n/.exec(deploy)[0];
  assert.ok(deploy.indexOf(part) < deploy.indexOf('zip -qr "$zip" api '));
  const dir = execFileSync("mktemp", ["-d"], { encoding: "utf8" }).trim();
  const run = (there) => execFileSync("bash", ["-euc", `mkdir -p api; git() { echo ${at}; }; curl() { ${there}; }; ${part} cat api/_commit 2>/dev/null || true`], { cwd: dir, encoding: "utf8" });
  assert.equal(run("true"), `${at}\n`);
  assert.match(run("false"), /^::warning::0123456789 is not on cdn\.jsdelivr\.net[^\n]*\n$/);
  assert.match(readFileSync(".gitignore", "utf8"), /^api\/_commit$/m);
});

test("what the deck says of a place comes in the person's language, and its links keep it", () => {
  const code = read("deck.js"), part = code.slice(code.indexOf("const taken ="), code.indexOf("function savedHtml("));
  const link = /const at = (\(lugar, instead\) => .+);/.exec(readFileSync("web/cards.js", "utf8"))[1];
  const says = (idioma, result, asked = { region: "x" }) => new Function("t", "result", "asked", "esc", "upper", "host", `${part}\nreturn result.events ? above() : nothing();`)(
    (es, en) => (idioma === "en" ? en : es), result, asked, String, String, { at: new Function("location", "search", "idioma", `return ${link};`)({ pathname: "/tarjetas/" }, { lugar: "x" }, idioma) });
  const cases = [[{ events: [], understood: [{ place: "Bilbao" }] }, "Resultados de Bilbao", "Results for Bilbao"],
    [{ events: [], near: true, no_match: { place: "Lorca", nearest_first: true } }, "No hay ninguno en Lorca. Estos son los más cercanos.", "None in Lorca. These are the nearest."],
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
  // In a chat, the piece carries both the place and the language.
  assert.match(drawnCards(index, index.events.slice(0, 2), { total: 2, url, at, read: "Bilbao", lang: "en" }), / data-read='Bilbao' data-lang='en' data-events=/);
  assert.match(drawnFile(index.events.slice(0, 2), { total: 2, url, near: true, missed: "Lorca", lang: "en" }), / data-near='Lorca' data-lang="en">/);
});

// The cards: who sees them, what the others get, and the page and the view that draw them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { TOPIC_NAMES, TYPE_NAMES } from "../api/_events.js";
import { APP_URI, appHtml } from "../api/_events_app.js";
import { cardsLink, showsCards } from "../api/_show.js";
import { cardStep } from "../api/_steps.js";
import eventsApi from "../api/events.js";
import server, { handle, sessionOf } from "../api/mcp.js";

const env = { now: new Date("2027-04-03T10:00:00Z") };
const UI = "io.modelcontextprotocol/ui", MIME = "text/html;profile=mcp-app", CARDS = "spaintechevents.com/cards";
const event = (n, details = {}) => ({ id: `ab${String(n).padStart(8, "0")}`, title: `Noche de Python ${n}`, date: `2027-04-${10 + n}`,
  start: `2027-04-${10 + n}T18:00:00+02:00`, end: `2027-04-${10 + n}T20:00:00+02:00`, type: "meetup", topics: ["ai"], keywords: ["python"],
  city: "Madrid", region: "MD", online: false, organizer: `Grupo ${n}`, venue: `Sala ${n}`, description: "Charla de Python", source: "luma",
  url: `https://example.com/${n}`, ...details });
const index = { generated_at: "2027-04-03T04:00:00Z", sources: {}, communities: [],
  events: Array.from({ length: 7 }, (_, i) => event(i + 1, i ? {} : { free: true, register_url: "https://example.com/1/form", source: "sarao" })) };
const call = async (args, more = {}, meta) => (await handle(index, { jsonrpc: "2.0", id: 1, method: "tools/call",
  params: { name: "find_events", arguments: args, _meta: meta } }, { ...env, ...more })).result;

test("only the chats known to draw MCP Apps get cards", () => {
  assert.ok(showsCards({ capabilities: { extensions: { [UI]: { mimeTypes: [MIME] } } } }));
  for (const name of ["claude-ai", "openai-mcp"]) assert.ok(showsCards({ name }), name);
  assert.ok(showsCards({ headers: { "user-agent": "openai-mcp/1.0.0" } }));
  for (const name of [undefined, "", "claude-code", "codex-mcp-client", "openai-mcp (Codex)", "hermes", "whatsapp"])
    assert.ok(!showsCards({ name }), String(name));
  assert.ok(!showsCards({ capabilities: { extensions: { [UI]: { mimeTypes: ["text/html"] } } } }));
  // Claude Code reaches the connectors of a Claude account under Claude's own name, and draws nothing.
  for (const [vendor, drawn] of [["ClaudeAI", true], ["Cowork", true], ["ClaudeCode", false]])
    assert.equal(showsCards({ name: "Anthropic/ClaudeAI", headers: { "x-anthropic-client": vendor } }), drawn, vendor);
});

test("a client with no cards gets first the other forms of the events, and a short text with the link to the cards", async () => {
  const { structuredContent: out, _meta } = await call({ query: "python", city: "Madrid", series: "next", view: "summary" });
  assert.deepEqual(Object.keys(out).slice(0, 4), ["show_as", "cards_url", "cards_file", "message"]);
  assert.equal(out.cards_html, undefined, "the deck itself is long, and only an agent with the link and no client asks for it");
  assert.ok(out.message.includes(out.cards_url));
  assert.match(out.message, /^He encontrado 7 eventos\. .*https:\/\/spaintechevents\.com\/tarjetas\/\?q=python&ciudad=Madrid\n/);
  assert.match(out.message, /1\. Noche de Python 1\ndomingo, 11 de abril, 18:00 a 20:00\. Sala 1, Madrid\. Gratis\nhttps:\/\/example\.com\/1\/form/);
  assert.equal(out.message.match(/^\d\. /gm).length, 5);
  assert.match(out.message, /Fuente: Sarao \(https:\/\/saraoia\.com\)/);
  // The client may draw them without saying so: the view gets what it needs all the same.
  assert.equal(_meta[CARDS][out.events[0].id].venue, "Sala 1");
  assert.equal((await call({ query: "python" }, { bare: true }))._meta?.[CARDS], undefined, "a bare POST has nobody to draw");
  const one = await call({ query: "python", from: "2027-04-17" });
  assert.match(one.structuredContent.message, /^He encontrado 1 evento\. Puedes verlo en una tarjeta: https:\/\/spaintechevents\.com\/tarjetas\/\?/);
  assert.doesNotMatch(out.show_as + out.message, /conector|connector|instal|add_server/i, "a client has the server already");
});

test("a recurring event is one card that says how many more dates there are", async () => {
  const weekly = [1, 8, 15].map((n) => event(n, { title: "Café con código", organizer: "Grupo", venue: "Bar" })), data = { ...index, events: [...weekly, event(3), event(4, { title: "Café con código", organizer: "Grupo", venue: "Bar", city: "Vigo", region: "GA" })] };
  const ask = async (args, more) => (await handle(data, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: args } }, { ...env, ...more })).result.structuredContent;
  const out = await ask({ city: "Madrid" }, { bare: true });
  assert.deepEqual([out.total, out.total_occurrences, out.events[0].series.matching_dates], [2, 4, 3]);
  assert.match(out.message, /domingo, 11 de abril, 18:00 a 20:00, y 2 fechas más\. Bar, Madrid/);
  assert.match(out.cards_html, /<b>dom, 11 abr, 18:00 a 20:00, y 2 fechas más<\/b>/);
  assert.equal(out.cards_html.match(/ más<\/b>/g).length, 1);
  assert.match((await ask({ city: "Madrid", to: "2027-04-20", language: "en" }, { bare: true })).cards_html, /, and 1 more date<\/b>/);
  assert.deepEqual([(await ask({ city: "Madrid", series: "all" })).total, (await ask({ city: "Madrid", limit: "1" }, { cards: true })).events[0].series.matching_dates], [4, 3]);
});

test("a chat with cards gets the events and what the view needs, and no text to repeat", async () => {
  for (const [more, meta] of [[{ cards: true }], [{}, { "io.modelcontextprotocol/clientInfo": { name: "claude-ai" } }],
    [{}, { "io.modelcontextprotocol/clientCapabilities": { extensions: { [UI]: { mimeTypes: [MIME] } } } }]]) {
    const { structuredContent: out, _meta } = await call({ query: "python", view: "summary" }, more, meta);
    assert.equal(out.message, undefined);
    assert.match(out.show_as, /^The person sees these events as cards in the chat/);
    assert.equal(_meta[CARDS][out.events[0].id].venue, "Sala 1");
  }
  const none = await call({ query: "zzzz" });
  assert.equal(none.structuredContent.show_as, undefined, "nothing to show");
  // Nothing in Bilbao: the nearest ones are cards too, with the same facts, and the text says what they are.
  const near = await call({ query: "python", city: "Bilbao", view: "summary" }, { cards: true });
  const [first] = near.structuredContent.no_match.suggestions;
  assert.equal(near._meta[CARDS][first.id].venue, "Sala 1");
  const text = (await call({ query: "python", city: "Bilbao", view: "summary" })).structuredContent.message;
  assert.match(text, /^No hay ninguno en Bilbao\. Puedes ver los más cercanos en tarjetas: https:\/\/spaintechevents\.com\/tarjetas\/\?q=python&lugar=Bilbao\n\n1\. Noche de Python 1/);
});

test("a search of free events says how many more do not publish their price", async () => {
  const { structuredContent: out } = await call({ free: "true" });
  assert.deepEqual([out.total, out.price_not_published], [1, 6]);
  assert.match(out.message, /\n\nHay 6 más que no publican su precio\.\n\n/);
  assert.equal((await call({ free: "true", from: "2027-04-17" })).structuredContent.price_not_published, 1, "only the ones that meet the rest");
  const { structuredContent: all } = await call({});
  assert.ok(!("price_not_published" in all));
  assert.doesNotMatch(all.message, /no publica/);
});

test("every search opens as cards: any filter, view, language or client", async () => {
  for (const args of [{ query: "python" }, { query: "python", view: "summary" }, { city: "Madrid", type: "meetup" }, { from: "2027-04-17" }, { free: "true" },
    { query: "tech events in Madrid" }, { query: "python", city: "Bilbao" }])
    for (const meta of [undefined, { "io.modelcontextprotocol/clientInfo": { name: "nobody knows" } }]) {
      const { structuredContent: out, _meta } = await call(args, {}, meta), shown = out.returned ? out.events : out.no_match.suggestions;
      assert.ok(shown.length, JSON.stringify(args));
      // What the answer already says is not sent twice: a chat leaves out the view of a long result.
      for (const e of shown) for (const key of Object.keys(_meta[CARDS][e.id] ?? {})) assert.ok(!(key in e), `${key} twice`);
    }
  // Whole events weigh more, and the rest are one next_offset away.
  const many = { ...index, events: Array.from({ length: 60 }, (_, i) => event(1, { id: `ab${String(i).padStart(8, "0")}` })) };
  for (const [args, returned] of [[{ limit: "50", series: "all" }, 40], [{ limit: "50", series: "all", view: "summary" }, 50]]) {
    const { result } = await handle(many, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: args } }, env);
    assert.deepEqual([result.structuredContent.returned, result.structuredContent.next_offset], [returned, returned]);
  }
  const ask = async (method, params) => (await handle(index, { jsonrpc: "2.0", id: 1, method, params }, env)).result;
  const modern = await ask("server/discover", { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } });
  const legacy = await ask("initialize", { protocolVersion: "2025-11-25" });
  // A client leaves the cards out when the server does not say it has them.
  for (const { capabilities, instructions } of [legacy, modern]) {
    assert.deepEqual(capabilities.extensions, { [UI]: {} });
    assert.match(instructions, /Clients with MCP Apps show each search as cards/);
  }
});

test("the link to the cards says the whole search, or carries these very events", () => {
  const link = (args) => cardsLink("https://x.test", args, index.events.slice(0, 2));
  assert.deepEqual(link({ query: "ia", region: "Madrid", from: "2027-04-01", to: "2027-04-30", type: "hackathon", free: "true", limit: "5" }),
    { url: "https://x.test/tarjetas/?q=ia&lugar=Madrid&desde=2027-04-01&hasta=2027-04-30&tipo=hackathon&gratis=si", all: true });
  assert.deepEqual(link({ cfp: "open", city: "Bilbao" }), { url: "https://x.test/tarjetas/?cfp=open&lugar=Bilbao", all: true });
  for (const args of [{ city: "Bilbao", radius_km: "20" }, { cfp: "listed" }, { free: "false" }, { online: "true", city: "Bilbao" }, { query: "ia", series: "all" }]) {
    const { url, all } = link(args);
    assert.ok(!all, JSON.stringify(args));
    assert.equal(Buffer.from(url.split("#")[1], "base64url").toString("hex"), "ab00000001ab00000002");
  }
});

test("the view is one document with nothing to fetch, in both protocol eras", async () => {
  const ask = async (method, params) => (await handle(index, { jsonrpc: "2.0", id: 1, method, params }, env));
  const { tools } = (await ask("tools/list")).result;
  assert.deepEqual(tools.filter((t) => t._meta?.ui).map((t) => [t.name, t._meta.ui.resourceUri]), [["find_events", APP_URI]]);
  const [listed] = (await ask("resources/list")).result.resources;
  assert.deepEqual([listed.uri, listed.mimeType], [APP_URI, MIME]);
  const [view] = (await ask("resources/read", { uri: APP_URI })).result.contents;
  assert.equal(view.mimeType, MIME);
  const now = Number(APP_URI.match(/v(\d+)/)[1]);
  for (let n = 1; n < now; n++) {
    const [previous] = (await ask("resources/read", { uri: `ui://events/cards-v${n}.html` })).result.contents;
    assert.equal(previous.text, view.text, `a conversation from v${n} can still open the cards`);
  }
  assert.doesNotMatch(view.text, /<(?:script|link|img)[^>]+(?:src|href)="(?!data:)/);
  assert.doesNotMatch(view.text, /__[A-Z_]+__/);
  assert.equal((await ask("resources/read", { uri: "ui://events/other.html" })).error.code, -32002);
  assert.deepEqual((await ask("initialize", { protocolVersion: "2025-11-25" })).result.capabilities.resources, { listChanged: false, subscribe: false });
});

test("the session remembers only that the chat draws cards", async (t) => {
  const hello = (clientInfo, capabilities = {}) => ({ method: "initialize", params: { clientInfo, capabilities } });
  const drawn = sessionOf({}, hello({ name: "claude-ai" })), plain = sessionOf({}, hello({ name: "hermes" }));
  assert.equal(drawn.header, `${drawn.id}-cards`);
  assert.equal(plain.header, plain.id);
  assert.deepEqual(sessionOf({ "mcp-session-id": drawn.header }, {}), { id: drawn.id, minted: false, cards: true });
  assert.deepEqual(sessionOf({ "mcp-session-id": plain.header }, {}), { id: plain.id, minted: false, cards: false });
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const post = (headers) => server.fetch(new Request("https://spaintechevents.com/mcp", { method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }));
  assert.equal((await post({ "mcp-session-id": drawn.header })).status, 200);
});

test("the page of the cards searches in its own words and reads the events of a link", async (t) => {
  const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const now = { ...index, events: index.events.map((e) => ({ ...e, date: soon, start: `${soon}T18:00:00+02:00`, end: undefined })) };
  t.mock.method(globalThis, "fetch", async () => Response.json(now));
  const get = async (query) => {
    const response = await eventsApi.fetch(new Request(`https://spaintechevents.com/api/events?${query}`));
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return response.json();
  };
  const found = (await get("q=python&lugar=madrid&formato=json")).structuredContent;
  assert.deepEqual([found.total, found.message, found.events[0].venue], [7, undefined, "Sala 1"]);
  const chosen = (await get("ids=ab00000003,ab00000001,zz&formato=json")).structuredContent;
  assert.deepEqual(chosen.events.map((e) => e.id).sort(), ["ab00000001", "ab00000003"]);
});

const piece = (name) => readFileSync(`api/_cards/${name}`, "utf8");

test("every type and subject has a name, a drawing and a colour on the card", () => {
  const { types, topics, scenes } = vm.runInNewContext(`const root = {}; ${piece("pixels.js")}; ${piece("scenes.js")}; ${piece("words.js")};
    ({ types: Object.keys(TYPES), topics: Object.keys(TOPICS), scenes: Object.keys(SCENES).filter((k) => /^#[0-9a-f]{6}$/.test(SCENES[k][0]) && SCENES[k][1].length > 5) })`);
  for (const name of [...TYPE_NAMES, "course"]) {
    assert.ok(types.includes(name), `${name} has no name`);
    assert.ok(scenes.includes(name), `${name} has no drawing or colour`);
  }
  for (const name of TOPIC_NAMES) assert.ok(topics.includes(name), `${name} has no name`);
});

test("the effect of a choice can be replaced without touching the deck", () => {
  const uses = new Set(piece("deck.js").match(/combo\.\w+/g));
  assert.deepEqual([...uses].sort(), ["combo.play", "combo.stop"]);
  for (const name of ["deck.css", "card.css"]) assert.doesNotMatch(piece(name), /\.combo\b/, name);
  assert.doesNotMatch(piece("combo.js"), /\b(?:deck|yes|moves|gesture|choose|remaining)\b\s*[.(=[]/);
});

test("the streak counts one by one up to ×10, a new choice replaces the last one, and calm never animates", () => {
  const shown = [], frames = new Map(), timers = new Set();
  let now = 0, asked = 0;
  // A canvas that takes every order and remembers which number was drawn on it.
  const canvas = () => ({ getContext: () => new Proxy({}, { get: (g, name) => g[name] ?? (name === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}) }) });
  const run = vm.runInNewContext(`${piece("pixels.js")}; ${piece("combo.js")}; combo`, {
    performance: { now: () => now }, document: { createElement: canvas,
      querySelector: () => ({ append(node) { shown.push(node); }, replaceChildren() { shown.length = 0; } }) },
    requestAnimationFrame(fn) { frames.set(++asked, fn); return asked; }, cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn) { const id = { fn }; timers.add(id); return id; }, clearTimeout(id) { timers.delete(id); },
  });
  const step = (ms) => { now += ms; const [[id, fn]] = frames; frames.delete(id); fn(); };
  for (let n = 1; n <= 12; n++) {
    run.play(n, { kept: n % 2 === 0, calm: false });
    assert.equal(shown.length, 1, `×${n} is alone`);
    assert.equal(frames.size, 1);
    step(120);
    step(200);
  }
  step(600);
  assert.deepEqual([shown.length, frames.size], [0, 0], "it takes itself away");
  run.play(3, { kept: true, calm: true });
  assert.deepEqual([shown.length, frames.size, timers.size], [1, 0, 1]);
  run.stop();
  assert.deepEqual([shown.length, timers.size], [0, 0]);
});

test("saved events link to their own page and calendar", () => {
  const navigator = {};
  const render = vm.runInNewContext(`${piece("pixels.js")}; ${piece("scenes.js")}; ${piece("words.js")}; ${piece("card.js")};
    (e, site = "", spanish = true) => { es = spanish; return { card: cardHtml(e), saved: savedItem(e, site) }; }`, { URL, navigator });
  const e = event(1, { register_url: "https://example.com/1/form", registration: "restricted", credits: [{ name: "Sarao", license: "CC BY 4.0" }] });
  navigator.doNotTrack = "1";
  assert.match(render(e).saved, /dnt=1/);
  delete navigator.doNotTrack;
  const { saved } = render(e);
  assert.match(saved, /href="https:\/\/example\.com\/1\/form"[^>]+aria-label="Abrir la web, Noche de Python 1">Abrir la web<\/a>/);
  assert.match(saved, /href="\/api\/events\?calendario=ab00000001"[^>]+aria-label="Al calendario, Noche de Python 1">Al calendario<\/a>/);
  assert.match(saved, /Madrid.*11 abr.*18:00 a 20:00/);
  assert.match(saved, /Con requisitos para participar/);
  assert.match(saved, /Datos de Sarao, CC BY 4.0/);
  const chat = render(e, "https://spaintechevents.com", false).saved;
  assert.match(chat, /aria-label="Open page, Noche de Python 1">Open page<\/a>/);
  assert.match(chat, /href="https:\/\/spaintechevents\.com\/api\/events\?calendario=ab00000001"[^>]+aria-label="Add to calendar, Noche de Python 1">Add to calendar<\/a>/);
  for (const register_url of [undefined, "", "javascript:void(0)", "https://user:pass@example.com/"]) {
    const view = render(event(2, { register_url, title: 'Python "en vivo" <b> & más' }));
    assert.match(view.card, /href="https:\/\/example\.com\/2"/, "Web can still use the event page");
    assert.match(view.saved, /data-step="page" href="https:\/\/example\.com\/2"/, "and so can the saved list");
    assert.doesNotMatch(view.saved, /javascript:|user:pass|<b>/);
    assert.match(view.saved, /aria-label="Al calendario, Python &#34;en vivo&#34; &#60;b&#62; &#38; más"/);
    assert.equal(view.saved.match(/<a /g).length, 2);
  }
});

test("the saved list of a chat takes the room there is, and a long one puts its buttons first", () => {
  const vars = {}, list = { offsetHeight: 0 }, moved = [];
  const chat = vm.runInNewContext(`let started = false; ${piece("deck.js").split(/^\/\/ --- Size.*$/m)[1]}; ({ setHigh, raiseButtons })`, {
    root: { style: { setProperty: (name, value) => { vars[name] = value; } } }, list, Promise, document: { fonts: { load: () => new Promise(() => {}) } },
    $: (what) => (what === "h2" ? { after: (node) => moved.push(node) } : what), addEventListener() {}, reduced: { addEventListener() {} },
  });
  const raised = (height) => { moved.length = 0; list.offsetHeight = height; chat.raiseButtons(); return moved.length > 0; };
  assert.ok(!raised(900), "the page of the cards never says its room: its list scrolls by itself");
  chat.setHigh(undefined);
  assert.deepEqual([vars["--room"], vars["--high"]], ["none", undefined], "a chat with no limit shows the whole list and the same card");
  assert.ok(!raised(576));
  assert.ok(raised(900));
  assert.deepEqual(moved, [".actions"]);
  chat.setHigh(900);
  assert.deepEqual([vars["--room"], vars["--high"]], ["824px", undefined]);
  assert.ok(raised(824));
  chat.setHigh(620);
  assert.deepEqual([vars["--room"], vars["--high"]], ["544px", "544px"]);
  assert.ok(!raised(544), "with no more room than a card, the buttons stay in sight at the bottom");
  chat.setHigh(300);
  assert.equal(vars["--room"], "520px");
  assert.match(piece("deck.css"), /#list:has\(ol\) \{[^}]*max-height:var\(--room, var\(--high\)\)/);
});

test("the saved list goes to the agent as a message in the chat, with ids and never a title", async () => {
  const sent = [], listeners = {}, node = () => ({ getBoundingClientRect: () => ({ height: 1 }) });
  const run = (can, more = {}) => {
    sent.length = 0;
    const frame = { postMessage: (m) => sent.push(m) };
    const world = { crypto, URL, Promise, setTimeout, clearTimeout, console, navigator: { clipboard: { writeText: async (words) => sent.push({ copied: words }) } },
      ResizeObserver: class { observe() {} disconnect() {} }, addEventListener: (name, fn) => { listeners[name] = fn; }, window: { parent: frame, ...more } };
    const host = vm.runInNewContext(`const ID = /^[0-9a-f]{10}$/, root = { hasAttribute: () => false }, $ = () => (${node})();
      let es = true, host = {}, asked = {}, context = {}, result = {}, yes = new Set(["ab00000001"]);
      const t = (a, b) => (es ? a : b), render = () => {}, setHigh = () => {}, privacyQuery = () => "", present = () => {}, stop = () => {}, clear = () => {};
      ${piece("chat.js")}; () => host`, world);
    const [hello] = sent.splice(0);
    listeners.message({ origin: "x", data: { jsonrpc: "2.0", id: hello.id, result: { hostCapabilities: can, hostContext: {} } } });
    sent.length = 0;
    return host();
  };
  const answer = (error) => { const { id } = sent.at(-1); listeners.message({ origin: "x", data: { jsonrpc: "2.0", id, ...(error ? { error: {} } : { result: {} }) } }); };
  let host = run({ message: {} });
  const words = host.message(["ab00000001", "ab00000002"]);
  assert.match(words, /^Apúntame a estos eventos de Spain Tech Events: ab00000001, ab00000002\. .*envíala solo cuando te diga que sí\.$/);
  assert.match(host.message(["ab00000001"]), /^Apúntame a este evento /);
  let how = host.hand(words);
  assert.deepEqual(JSON.parse(JSON.stringify([sent[0].method, sent[0].params])), ["ui/message", { role: "user", content: [{ type: "text", text: words }] }]);
  answer();
  assert.equal(await how, "sent");
  how = host.hand(words);
  answer(true);
  await assert.rejects(how, /refused/, "the view then shows the text to copy");
  host = run({}, { openai: { sendFollowUpMessage: async (m) => sent.push(m) } });
  assert.equal(await host.hand(words), "sent");
  assert.equal(sent[0].prompt, words);
  host = run({});
  assert.equal(await host.hand(words), "copied");
  assert.equal(sent[0].copied, words);
  // On the site, and in a deck drawn by a tool, it is an address that any agent can open.
  assert.match(piece("deck.js"), /\/api\/events\?apuntar=\$\{ids\.join\(","\)\}/);
  for (const code of [readFileSync("web/cards.js", "utf8"), piece("drawn.js")]) assert.match(code, /message(?: =|:) \(ids\) => signupWords\(/);
});

test("the text of a search offers the sign-up, and the answer about one says whose yes sends it", async () => {
  const { structuredContent: out } = await call({ query: "python" });
  assert.match(out.message, /Te preparo la inscripción y no envío nada sin tu sí\./);
  // Agents took the person's details, and "I accept the terms", for the yes. The answer they always read says which yes counts.
  const soon = { ...index, events: index.events.map((e) => ({ ...e, register_url: undefined })) };
  const form = (await handle(soon, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "event_registration", arguments: { id: "ab00000002" } } }, env)).result.structuredContent;
  assert.equal(Object.keys(form)[0], "before_sending");
  assert.match(form.before_sending, /^This tool sends nothing\.[^]+Asking to be signed up, answering what a form asks, accepting its terms or photos, or leaving one of the events out is not that yes/);
});

test("the deployed function carries every file the view reads", () => {
  const app = readFileSync("api/_events_app.js", "utf8"), deploy = readFileSync("scripts/deploy_aws.sh", "utf8");
  const [, packed] = /zip -qr "\$zip" (.+)/.exec(deploy);
  for (const [, path] of app.matchAll(/"\.\.\/(web\/[^"$]+)/g))
    assert.ok(packed.split(" ").some((p) => path.startsWith(p)), path);
});

test("an event's calendar file opens on a phone and names nobody else's event", async () => {
  const get = (id) => eventsApi.fetch(new Request(`https://spaintechevents.com/api/events?calendario=${id}`));
  const found = await get("ab00000001"), file = await found.text();
  assert.match(found.headers.get("content-type"), /^text\/calendar/);
  assert.match(found.headers.get("content-disposition"), /^inline; filename="evento-ab00000001\.ics"$/);
  assert.match(found.headers.get("cache-control"), /private/);
  assert.match(file, /^BEGIN:VCALENDAR\r\n[^]*UID:ab00000001@spaintechevents\.com[^]*SUMMARY:.+[^]*DTSTART[^]*END:VCALENDAR\r\n$/);
  assert.doesNotMatch(file, /undefined|null|\[object/);
  for (const id of ["ffffffffff", "zz", ""]) assert.equal((await get(id)).status, 404);
});

test("the calendar file is counted once, and the cards of a chat reach only this site", async (t) => {
  const run = (code) => new Promise((done, fail) => execFile(process.execPath, ["--input-type=module", "-e", code],
    { env: { ...process.env, STE_ENV: "production", POSTHOG_PROJECT_TOKEN: "phc_test" } }, (error, out) => (error ? fail(error) : done(JSON.parse(out)))));
  const seen = await run(`
    const index = ${JSON.stringify(index)}, sent = [];
    globalThis.fetch = async (url, options) => { if (String(url).includes("posthog")) sent.push(...JSON.parse(options.body).batch); return Response.json(index); };
    const { default: events } = await import("./api/events.js"), { appHtml, appResource, cardsPage } = await import("./api/_events_app.js");
    const get = (id, method = "GET") => events.fetch(new Request("https://spaintechevents.com/api/events?calendario=" + id, { method }));
    await get("ab00000001&dnt=1");
    await events.fetch(new Request("https://spaintechevents.com/api/events?formato=json&dnt=1"));
    const states = [(await get("ab00000001")).status, (await get("ab00000001", "HEAD")).status, (await get("ffffffffff")).status];
    const step = async (body, headers = {}) => (await events.fetch(new Request("https://spaintechevents.com/api/events", { method: "POST", headers, body: JSON.stringify(body) }))).status;
    const saved = { view: "view_7", step: "saved", event_type: "talk" };
    states.push(await step(saved, { "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.9", "cloudfront-viewer-country": "ES" }),
      await step({ ...saved, step: "asked", event_id: "ab00000001" }, { "x-ste-internal": "1" }),
      await step(saved, { "sec-gpc": "1" }), await step({ ...saved, step: "other" }));
    console.log(JSON.stringify({ states, sent: sent.map(({ timestamp, ...e }) => (e.event === "card_step" ? e : [e.event, e.properties.event_id, e.properties.$mcp_server_name])),
      reach: appResource._meta.ui.csp.connectDomains, view: /steps = "([^"]*)"/.exec(appHtml())[1], posthog: /posthog|phc_/.test(appHtml()) }));`);
  const step = (step, more) => ({ event: "card_step", distinct_id: "view_7", properties: { step, surface: "chat", $mcp_server_name: "spain-tech-events", event_type: "talk", ...more,
    $geoip_disable: true, $process_person_profile: false } });
  assert.deepEqual(seen, { states: [200, 200, 404, 204, 204, 204, 400], sent: [["calendar_added", "ab00000001", "spain-tech-events"], step("saved"), step("asked", { event_id: "ab00000001", internal: true })],
    reach: ["https://spaintechevents.com"], view: "https://spaintechevents.com/api/events", posthog: false });
  assert.match(appHtml(), /steps = ""/, "outside production the view counts nothing");
});

test("only a step of the cards goes on from its address, and what the view sends is one", () => {
  const good = { view: "view_4294967295", step: "page", event_type: "course", event_id: "ab00000001" };
  assert.equal(cardStep(JSON.stringify(good)).properties.event_id, "ab00000001");
  for (const bad of [{ ...good, email: "a@b.c" }, { ...good, view: "ana" }, { ...good, view: ["view_1"] }, { ...good, step: "toString" }, { ...good, step: undefined }, { ...good, event_type: "party" },
    { ...good, event_id: "x" }, { ...good, event_id: undefined }, { ...good, step: "saved" }, [good], null, 1, "saved", {}]) assert.equal(cardStep(JSON.stringify(bad)), null, JSON.stringify(bad));
  for (const bad of ["", "{", JSON.stringify(good) + " ".repeat(200)]) assert.equal(cardStep(bad), null);

  const posts = [];
  const count = (signal) => vm.runInNewContext(`const root = { hasAttribute: () => false }, $ = () => ({}); let host = {}, context = {}; const privacyQuery = () => "${signal}";
    ${readFileSync("api/_cards/chat.js", "utf8").replace("__STEPS_URL__", "https://spaintechevents.com/api/events").replace("function connect() {", "globalThis.count = count; function connect() {")}; globalThis.count`,
    { crypto, URL, Promise, setTimeout: () => 0, clearTimeout, navigator: {}, ResizeObserver: class { observe() {} disconnect() {} }, addEventListener() {}, window: { parent: { postMessage() {} } },
      fetch: async (url, options) => { posts.push([url, options]); } });
  count("&dnt=1")("saved", { event_type: "talk" });
  assert.equal(posts.length, 0, "a browser that asks not to be tracked sends nothing");
  count("")("signup", { event_type: "hackathon", event_id: "ab00000001" });
  const [[url, { method, mode, credentials, body }]] = posts;
  assert.deepEqual([url, method, mode, credentials], ["https://spaintechevents.com/api/events", "POST", "no-cors", "omit"]);
  const { distinct_id, properties } = cardStep(body);
  assert.match(distinct_id, /^view_\d+$/);
  assert.deepEqual([properties.step, properties.event_type, properties.event_id], ["signup", "hackathon", "ab00000001"]);
});
